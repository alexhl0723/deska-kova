import type { SpatialAnalysisData, WeekendStep } from "@deskathon/db";
import {
  COUNTRIES, PHYSICS_RULES, describeSpaceStyle, inferredProjectionSchema, iterationRouteSchema,
  lockedElementKindSchema, viewRelativeWallSchema, wallSideSchema,
  type CountryCode, type KeptItem, type Opening, type PlacedFurniture, type SpaceViewRender,
} from "@deskathon/shared";
import { experimental_decide, generateImage, generateText, Output, type Experimental_DownloadFunction } from "ai";
import { z } from "zod";
import {
  getFastModel, getGatewayImageModel, getGoogleFastModel, getGroqFastModel,
  getImageEditModel, getSystem1DecisionModel, getVisionFallbackModel, getVisionModel,
} from "../../ai/provider";
import { spacePrompts } from "../../ai/prompts/spaces";
import { isDirectProductUrl, searchStoreProducts } from "../../ai/tools/tavilySearch";
import { viewReviewSchema, type ViewReview } from "./acceptance";
import { compareRender, normalizeRenderForStorage } from "./imageChecks";
import type { FurnitureCandidate } from "./physics";
import { MULTI_REFERENCE_ENABLED, renderAllViews, type MultiViewInput, type RenderDeps } from "./renderViews";
import { buildReviewPrompt } from "./visualPrompt";
import { withVisionFallback } from "./visionFallback";
import {
  MOVABLE_FURNITURE_RE, deriveInferredOpenings, fixedArchitecture, normalizeMisclassifiedFrontalOpenings, normalizeSpatialViews, type RawSpatialView,
} from "./views";

const system1DecisionSchema = z.object({
  viable: z.boolean(),
  route: iterationRouteSchema,
  warning: z.string(),
  reason: z.string(),
});

async function generateObjectWithFallback<T>(params: {
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  primaryTimeoutMs?: number;
  fallbackTimeoutMs?: number;
}): Promise<T> {
  const useGatewayPrimary = Boolean(process.env.AI_GATEWAY_API_KEY);
  const primary = getFastModel();
  const fallback = useGatewayPrimary ? getGroqFastModel() : getGoogleFastModel();
  try {
    const { output } = await generateText({
      model: primary,
      system: params.system,
      output: Output.object({ schema: params.schema }),
      prompt: params.prompt,
      abortSignal: AbortSignal.timeout(params.primaryTimeoutMs ?? 25_000),
      maxRetries: 0,
    });
    return output;
  } catch (primaryError) {
    if (!fallback || (!useGatewayPrimary && !process.env.AI_GATEWAY_API_KEY)) throw primaryError;
    const { output } = await generateText({
      model: fallback,
      system: params.system,
      output: Output.object({ schema: params.schema }),
      prompt: params.prompt,
      abortSignal: AbortSignal.timeout(params.fallbackTimeoutMs ?? 20_000),
      maxRetries: 0,
    });
    return output;
  }
}

export async function runSystem1Precheck(params: {
  isIteration: boolean;
  widthCm: number | null;
  lengthCm: number | null;
  budgetAmount: number;
  instruction: string;
  keptCount: number;
}) {
  const started = performance.now();
  const decisionModel = getSystem1DecisionModel();

  if (decisionModel) {
    try {
      const { answers } = await experimental_decide({
        model: decisionModel,
        state: JSON.stringify(params),
        questions: {
          viable: {
            type: "boolean",
            instructions: "True if requested furniture can physically fit in the room dimensions and budget.",
          },
          route: {
            type: "choice",
            instructions: "Choose the minimal pipeline route needed for this instruction.",
            criteria: {
              re_search_item: "Only one furniture item needs replacement or resizing",
              re_layout: "Dimensions or openings changed without searching new items",
              re_render: "Only visual style or lighting image needs regeneration",
              full_pipeline: "Initial space design or complete room style overhaul",
            },
          },
        },
        abortSignal: AbortSignal.timeout(8_000),
        maxRetries: 0,
      });

      const viableProb = answers.viable.type === "boolean" ? answers.viable.probability : 0.8;
      const route =
        params.isIteration && answers.route.type === "choice"
          ? iterationRouteSchema.parse(answers.route.choice)
          : ("full_pipeline" as const);
      const routeProb =
        answers.route.type === "choice" ? (answers.route.probabilities?.[route] ?? 0) : 1;

      return {
        viable: viableProb >= 0.35,
        route,
        warning:
          viableProb < 0.35
            ? "Espacio muy justo para las piezas solicitadas; validando medidas exactas."
            : "",
        reason: `System 1 (${Math.round(viableProb * 100)}% viable · ruta ${route} ${Math.round(routeProb * 100)}%)`,
        latencyMs: Math.round(performance.now() - started),
      };
    } catch {
      // Fallback transparently to fast Groq structured check
    }
  }

  const { output } = await generateText({
    model: getFastModel(),
    system: spacePrompts.system1,
    prompt: JSON.stringify(params),
    output: Output.object({ schema: system1DecisionSchema }),
    abortSignal: AbortSignal.timeout(8_000),
    maxRetries: 0,
  });
  return {
    ...output,
    route: params.isIteration ? output.route : ("full_pipeline" as const),
    latencyMs: Math.round(performance.now() - started),
  };
}

const roomDimension = z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm);
// Vertex rejects structured-output schemas with too many states ("invalid argument"): nested maxItems and integer
// ranges trip it. This schema therefore carries no numeric bounds or string/array limits; views.ts clamps and trims.
const box1000Schema = z.object({ ymin: z.number(), xmin: z.number(), ymax: z.number(), xmax: z.number() });
const rawSpatialViewSchema = z.object({
  photoIndex: z.number().int(),
  facing: wallSideSchema,
  locked: z.array(z.object({
    kind: lockedElementKindSchema,
    label: z.string(),
    wall: z.enum(["far", "left", "right", "ceiling", "floor"]),
    box: box1000Schema,
    coveredByCurtain: z.boolean(),
  })),
  furniture: z.array(z.object({ label: z.string(), box: box1000Schema })),
  openings: z.array(z.object({
    kind: z.enum(["door", "window"]),
    wall: viewRelativeWallSchema,
    offsetRatio: z.number(),
    spanRatio: z.number(),
  })),
});
const spatialSchema = z.object({
  estimatedWidthCm: roomDimension,
  estimatedLengthCm: roomDimension,
  naturalLightDirection: z.string(),
  existingFeatures: z.array(z.string()).max(12),
  recommendedZones: z.array(z.string()).max(4),
  inferredProjections: z.array(inferredProjectionSchema).max(6),
  views: z.array(rawSpatialViewSchema),
});

// Inline uploads need no download. Remote images may only be passed through to a provider
// that supports the URL directly, so this server never requests user-supplied URLs.
const providerImageUrlsOnly: Experimental_DownloadFunction = async (requests) =>
  requests.map(({ isUrlSupportedByModel }) => {
    if (!isUrlSupportedByModel) throw new Error("Envía esta foto como imagen adjunta.");
    return null;
  });

export function finalizeSpatialAnalysis(
  output: z.infer<typeof spatialSchema>,
  params: { photoCount: number; widthCm: number | null; lengthCm: number | null },
): SpatialAnalysisData {
  const views = normalizeSpatialViews(output.views as RawSpatialView[], params.photoCount);
  // Same rule as normalizeSpatialViews: only the first raw view of each valid photo index counts.
  const firstRawViews = views.flatMap(({ photoIndex, facing, locked }) => {
    const raw = output.views.find((candidate) => candidate.photoIndex === photoIndex);
    return raw ? [{ facing, openings: normalizeMisclassifiedFrontalOpenings(locked, raw.openings) }] : [];
  });
  const { views: _rawViews, ...rest } = output;
  return {
    ...rest,
    views,
    inferredOpenings: deriveInferredOpenings(firstRawViews),
    inferredProjections: output.inferredProjections.filter(({ label }) => !MOVABLE_FURNITURE_RE.test(label)),
    existingFeatures: fixedArchitecture(output.existingFeatures),
    estimatedWidthCm: params.widthCm ?? output.estimatedWidthCm,
    estimatedLengthCm: params.lengthCm ?? output.estimatedLengthCm,
  };
}

export async function runSpatialVisionAgent(params: {
  photos: string[];
  goal: string;
  widthCm: number | null;
  lengthCm: number | null;
  openings: Opening[];
}): Promise<SpatialAnalysisData> {
  const { photos, ...context } = params;
  const models = { primary: getVisionModel(), fallback: getVisionFallbackModel() };
  const { output } = await withVisionFallback((model, isFallback) => generateText({
    model,
    system: spacePrompts.spatial,
    output: Output.object({ schema: spatialSchema }),
    experimental_download: providerImageUrlsOnly,
    messages: [{
      role: "user",
      content: [
        { type: "text", text: JSON.stringify(context) },
        ...photos.map((data) => ({ type: "file" as const, mediaType: "image", data })),
      ],
    }],
    providerOptions: { google: { thinkingConfig: { thinkingBudget: 1024 } } },
    temperature: 0,
    abortSignal: AbortSignal.timeout(isFallback ? 30_000 : 45_000),
    maxRetries: 0,
  }), models);
  return finalizeSpatialAnalysis(output, { photoCount: photos.length, widthCm: params.widthCm, lengthCm: params.lengthCm });
}

const furnitureDimension = z.number().int().min(1).max(500);
const needSchema = z.object({
  category: z.string().min(1),
  searchQuery: z.string().trim().min(1).max(300),
  maxWidthCm: furnitureDimension,
  maxDepthCm: furnitureDimension,
  targetBudgetShare: z.number().min(0.05).max(0.6),
});
const needsSchema = z.object({ items: z.array(needSchema).min(2).max(5) });
const bunkBed = /\b(?:literas?|camarotes?|cuchetas?|camas? (?:altas?|de dos pisos|loft|superpuestas?)|bunk(?: beds?)?|loft beds?)\b/i;

export function isUnrequestedBunkBed(label: string, allowBunkBed: boolean) {
  return !allowBunkBed && bunkBed.test(label);
}

export function bunkBedPreference(intent?: string) {
  const clauses = (intent ?? "").split(/[.!?;,]/).filter((clause) => bunkBed.test(clause));
  if (!clauses.length) return undefined;
  return !clauses.some((clause) => /\b(?:no|sin|evita|evitar|quita|quitar|descarta)\b/i.test(clause));
}
const productSchema = z.object({
  name: z.string().min(2),
  widthCm: furnitureDimension,
  depthCm: furnitureDimension,
  dimensionsVerified: z.boolean(),
  price: z.number().int().min(30),
  hitIndex: z.number().int().nonnegative().nullable(),
});

export function keptFurniture(items: KeptItem[], country: CountryCode): FurnitureCandidate[] {
  return items.map((item) => ({
    ...item,
    isKept: true,
    dimensionsVerified: true,
    price: 0,
    currency: COUNTRIES[country].currency,
    storeName: "Ya lo tienes",
    sourceUrl: null,
  }));
}

function shortProductStyle(style: ReturnType<typeof describeSpaceStyle>) {
  return style.presetId ? style.label : style.customDetails.split(/\s+/).slice(0, 4).join(" ");
}

async function findProduct(params: {
  category: string;
  searchQuery: string;
  maxWidthCm: number;
  maxDepthCm: number;
  budgetAmount: number;
  country: CountryCode;
  style: string;
  instruction?: string;
  allowBunkBed: boolean;
  strictPriceCap?: boolean;
}): Promise<FurnitureCandidate | null> {
  if (params.budgetAmount <= 0) return null;
  const { currency } = COUNTRIES[params.country];
  const style = describeSpaceStyle(params.style);
  const search = async (query: string) => (await searchStoreProducts({
    query: query.slice(0, 120), country: params.country, maxResults: 5,
  })).filter(({ title }) => !isUnrequestedBunkBed(title, params.allowBunkBed));
  const firstHits = await search(params.searchQuery);
  const fallbackQuery = `${params.category} ${shortProductStyle(style)}`.trim();
  const hits = firstHits.length || fallbackQuery === params.searchQuery ? firstHits : await search(fallbackQuery);
  const maxLinkedPrice = params.strictPriceCap ? params.budgetAmount : Math.round(params.budgetAmount * 1.35);
  const output = await generateObjectWithFallback({
    schema: productSchema,
    system: spacePrompts.product,
    prompt: JSON.stringify({
      ...params, style: style.promptSummary, currency, maxLinkedPrice,
      hits: hits.map(({ title, url, content }, index) => ({
        index, title, url, isDirectProduct: isDirectProductUrl(url), content: content.slice(0, 800),
      })),
    }),
  });
  const hit = output.hitIndex === null ? undefined : hits[output.hitIndex];
  const priceCap = hit ? maxLinkedPrice : params.budgetAmount;
  if (
    isUnrequestedBunkBed(output.name, params.allowBunkBed) ||
    output.widthCm > params.maxWidthCm || output.depthCm > params.maxDepthCm ||
    output.price > priceCap || (output.hitIndex !== null && !hit)
  ) return null;

  return {
    id: crypto.randomUUID(),
    category: params.category,
    name: output.name,
    isKept: false,
    widthCm: output.widthCm,
    depthCm: output.depthCm,
    dimensionsVerified: Boolean(hit && output.dimensionsVerified),
    price: output.price,
    currency,
    storeName: hit?.storeName ?? "Referencia estimada",
    sourceUrl: hit?.url ?? null,
  };
}

interface ProductContext {
  style: string;
  country: CountryCode;
  budgetAmount: number;
  instruction?: string;
  allowBunkBed: boolean;
}

export async function runProductFinderAgent(params: ProductContext & {
  goal: string;
  widthCm: number;
  lengthCm: number;
  keptItems: KeptItem[];
}): Promise<FurnitureCandidate[]> {
  const output = await generateObjectWithFallback({
    schema: needsSchema,
    system: spacePrompts.needs,
    prompt: JSON.stringify({
      ...params, style: describeSpaceStyle(params.style).promptSummary, currency: COUNTRIES[params.country].currency,
    }),
  });
  const needs = output.items.filter((need) => !isUnrequestedBunkBed(`${need.category} ${need.searchQuery}`, params.allowBunkBed));
  const shares = needs.reduce((sum, need) => sum + need.targetBudgetShare, 0);
  const roomShort = Math.min(params.widthCm, params.lengthCm);
  const roomLong = Math.max(params.widthCm, params.lengthCm);
  const settled = await Promise.allSettled(needs.map((need) => {
    const rotate = need.maxWidthCm < need.maxDepthCm;
    return findProduct({
      ...need,
      maxWidthCm: Math.min(need.maxWidthCm, rotate ? roomShort : roomLong),
      maxDepthCm: Math.min(need.maxDepthCm, rotate ? roomLong : roomShort),
      style: params.style,
      country: params.country,
      instruction: params.instruction,
      allowBunkBed: params.allowBunkBed,
      budgetAmount: Math.floor(params.budgetAmount * need.targetBudgetShare / shares),
    });
  }));
  const products = settled
    .filter((entry): entry is PromiseFulfilledResult<FurnitureCandidate | null> => entry.status === "fulfilled")
    .map((entry) => entry.value)
    .filter((item) => item !== null);
  const kept = keptFurniture(params.keptItems, params.country);
  if (products.length === 0 && (kept.length === 0 || needs.length > 0)) {
    const rejected = settled.find((entry): entry is PromiseRejectedResult => entry.status === "rejected");
    if (rejected) throw rejected.reason;
    if (needs.length > 0) {
      throw new Error("No se encontraron muebles compatibles con el presupuesto y las medidas del espacio.");
    }
  }
  return [...kept, ...products];
}

export async function findCompactReplacement(params: ProductContext & { target: FurnitureCandidate }) {
  const { target, ...context } = params;
  const reduceWidth = target.widthCm >= target.depthCm;
  const compactLimit = (dimension: number) => Math.max(1, Math.floor(dimension * 0.85));
  if (target.widthCm === 1 && target.depthCm === 1) return null;
  return await findProduct({
    ...context,
    category: target.category,
    searchQuery: `${target.category} compacto ${shortProductStyle(describeSpaceStyle(context.style))}`,
    maxWidthCm: reduceWidth ? compactLimit(target.widthCm) : target.widthCm,
    maxDepthCm: reduceWidth ? target.depthCm : compactLimit(target.depthCm),
    strictPriceCap: true,
  });
}

interface DesignContext {
  goal: string;
  style: string;
  items: PlacedFurniture[];
  instruction?: string;
}

function decodeDataUrlToBytes(photo: string): Uint8Array | string {
  const match = photo.match(/^data:[^;]+;base64,(.+)$/);
  if (!match?.[1]) return photo;
  return Uint8Array.from(Buffer.from(match[1], "base64"));
}

// Verified in smoke-test (Task 0): bfl/flux-2-pro accepts the option via AI Gateway without warnings.
export const FLUX_PROVIDER_OPTIONS = { blackForestLabs: { promptUpsampling: false } };

const GEMINI_REVIEW_PROVIDER_OPTIONS = { google: { thinkingConfig: { thinkingBudget: 1024 } } };

async function generateViewImage(input: { prompt: string; images: string[]; seed: number; signal: AbortSignal }): Promise<string | null> {
  const gatewayImageModel = getGatewayImageModel();
  try {
    if (gatewayImageModel) {
      const result = await generateImage({
        model: gatewayImageModel,
        prompt: { text: input.prompt, images: input.images.map(decodeDataUrlToBytes) },
        seed: input.seed,
        providerOptions: FLUX_PROVIDER_OPTIONS,
        abortSignal: input.signal,
        maxRetries: 0,
      });
      const image = result.images[0];
      return image ? `data:${image.mediaType};base64,${image.base64}` : null;
    }
    // Without the Gateway only the Gemini image editor is available: it edits the photo alone (no style anchor).
    const result = await generateText({
      model: getImageEditModel(),
      messages: [{
        role: "user",
        content: [
          { type: "text", text: input.prompt },
          { type: "file", mediaType: "image", data: input.images[0]! },
        ],
      }],
      providerOptions: { google: { responseModalities: ["IMAGE"] } },
      experimental_download: providerImageUrlsOnly,
      abortSignal: input.signal,
      maxRetries: 0,
    });
    const file = result.files.find(({ mediaType }) => ["image/png", "image/jpeg", "image/webp"].includes(mediaType));
    return file ? `data:${file.mediaType};base64,${file.base64}` : null;
  } catch (error) {
    console.warn("[visual] la generación de imagen falló:", error instanceof Error ? error.message.slice(0, 200) : "error");
    return null;
  }
}

async function reviewViewImage(input: {
  prompt: string; original: string; render: string; anchor: string | null; signal: AbortSignal;
}): Promise<ViewReview | null> {
  try {
    const prompt = buildReviewPrompt(input.prompt, input.anchor !== null);
    const { output } = await withVisionFallback((model) => generateText({
      model,
      system: spacePrompts.viewReview,
      output: Output.object({ schema: viewReviewSchema }),
      experimental_download: providerImageUrlsOnly,
      messages: [{ role: "user", content: [
        { type: "text", text: prompt },
        { type: "file", mediaType: "image", data: input.original },
        { type: "file", mediaType: "image", data: input.render },
        ...(input.anchor ? [{ type: "file" as const, mediaType: "image", data: input.anchor }] : []),
      ] }],
      providerOptions: GEMINI_REVIEW_PROVIDER_OPTIONS,
      temperature: 0,
      abortSignal: input.signal, // already capped to the time left before the view deadline
      maxRetries: 0,
    }), { primary: getVisionModel(), fallback: getVisionFallbackModel() }, { signal: input.signal });
    return output;
  } catch {
    return null;
  }
}

export const realRenderDeps: RenderDeps = {
  generate: generateViewImage,
  review: reviewViewImage,
  check: compareRender,
  normalize: normalizeRenderForStorage,
  now: Date.now,
};

export function runMultiViewRedesign(input: MultiViewInput): Promise<SpaceViewRender[]> {
  // The style anchor travels as a second reference image, which only the Gateway image model accepts.
  const multiReference = input.multiReference ?? (Boolean(getGatewayImageModel()) && MULTI_REFERENCE_ENABLED);
  return renderAllViews({ ...input, multiReference }, realRenderDeps);
}

const weekendPlanSchema = z.object({
  steps: z.array(z.object({
    title: z.string(),
    detail: z.string(),
    estimatedMinutes: z.number().int().min(10).max(240),
  })).min(3).max(6),
});

export async function runWeekendPlanAgent(params: DesignContext): Promise<WeekendStep[]> {
  const output = await generateObjectWithFallback({
    schema: weekendPlanSchema,
    system: spacePrompts.weekend,
    prompt: JSON.stringify({ ...params, style: describeSpaceStyle(params.style).promptSummary }),
  });
  return output.steps.map((step, index) => ({ ...step, order: index + 1 }));
}
