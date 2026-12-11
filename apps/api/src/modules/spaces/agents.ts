import type { SpatialAnalysisData, WeekendStep } from "@deskathon/db";
import {
  COUNTRIES, PHYSICS_RULES, SPACE_STYLES, inferredOpeningSchema, inferredProjectionSchema, iterationRouteSchema,
  type CountryCode, type FixedObstacle, type KeptItem, type Opening, type PlacedFurniture,
} from "@deskathon/shared";
import { experimental_decide, generateImage, generateText, Output, type Experimental_DownloadFunction } from "ai";
import { z } from "zod";
import {
  getFastModel, getGatewayImageFallbackModel, getGatewayImageModel, getGoogleFastModel, getGroqFastModel,
  getImageEditModel, getSystem1DecisionModel, getVisionModel,
} from "../../ai/provider";
import { spacePrompts } from "../../ai/prompts/spaces";
import { searchStoreProducts } from "../../ai/tools/tavilySearch";
import type { FurnitureCandidate } from "./physics";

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
const spatialSchema = z.object({
  estimatedWidthCm: roomDimension,
  estimatedLengthCm: roomDimension,
  naturalLightDirection: z.string(),
  existingFeatures: z.array(z.string()).max(12),
  recommendedZones: z.array(z.string()).max(4),
  inferredOpenings: z.array(inferredOpeningSchema).max(6),
  inferredProjections: z.array(inferredProjectionSchema).max(6),
});

// Inline uploads need no download. Remote images may only be passed through to a provider
// that supports the URL directly, so this server never requests user-supplied URLs.
const providerImageUrlsOnly: Experimental_DownloadFunction = async (requests) =>
  requests.map(({ isUrlSupportedByModel }) => {
    if (!isUrlSupportedByModel) throw new Error("Envía esta foto como imagen adjunta.");
    return null;
  });

// Architectural projections only; standalone furniture belongs in keptItems rather than fixed floor obstacles.
const MOVABLE_FURNITURE_RE = /\b(?:armarios?|roperos?|closets?|clósets?|estanter[ií]as?|libreros?|repisas?|camas?|literas?|camarotes?|escritorios?|mesas?|sillas?|sillones?|sof[aá]s?|veladores?|c[oó]modas?|muebles?|wardrobes?|closets?|shelves?|bookcases?|desks?|beds?|chairs?|nightstands?)\b/i;

export async function runSpatialVisionAgent(params: {
  photos: string[];
  goal: string;
  widthCm: number | null;
  lengthCm: number | null;
  openings: Opening[];
}): Promise<SpatialAnalysisData> {
  const { photos, ...context } = params;
  const { output } = await generateText({
    model: getVisionModel(),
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
    abortSignal: AbortSignal.timeout(45_000),
    maxRetries: 0,
  });
  return {
    ...output,
    inferredProjections: output.inferredProjections.filter(({ label }) => !MOVABLE_FURNITURE_RE.test(label)),
    estimatedWidthCm: params.widthCm ?? output.estimatedWidthCm,
    estimatedLengthCm: params.lengthCm ?? output.estimatedLengthCm,
  };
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
}): Promise<FurnitureCandidate | null> {
  if (params.budgetAmount <= 0) return null;
  const { currency } = COUNTRIES[params.country];
  const hits = (await searchStoreProducts({
    query: params.searchQuery.slice(0, 120),
    country: params.country,
    maxResults: 5,
  })).filter(({ title }) => !isUnrequestedBunkBed(title, params.allowBunkBed));
  const output = await generateObjectWithFallback({
    schema: productSchema,
    system: spacePrompts.product,
    prompt: JSON.stringify({
      ...params, currency,
      hits: hits.map(({ title, content }, index) => ({ index, title, content: content.slice(0, 800) })),
    }),
  });
  const hit = output.hitIndex === null ? undefined : hits[output.hitIndex];
  if (
    isUnrequestedBunkBed(output.name, params.allowBunkBed) ||
    output.widthCm > params.maxWidthCm || output.depthCm > params.maxDepthCm ||
    output.price > params.budgetAmount || (output.hitIndex !== null && !hit)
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
    prompt: JSON.stringify({ ...params, currency: COUNTRIES[params.country].currency }),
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
  if (products.length === 0 && kept.length === 0) {
    const rejected = settled.find((entry): entry is PromiseRejectedResult => entry.status === "rejected");
    if (rejected) throw rejected.reason;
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
    searchQuery: `${target.category} compacto ${context.style}`,
    maxWidthCm: reduceWidth ? compactLimit(target.widthCm) : target.widthCm,
    maxDepthCm: reduceWidth ? target.depthCm : compactLimit(target.depthCm),
  });
}

interface DesignContext {
  goal: string;
  style: string;
  items: PlacedFurniture[];
  instruction?: string;
}

interface VisualContext extends DesignContext {
  widthCm: number;
  lengthCm: number;
  heightCm: number | null;
  openings: Opening[];
  fixedObstacles: FixedObstacle[];
  existingFeatures: string[];
}

function decodeDataUrlToBytes(photo: string): Uint8Array | string {
  const match = photo.match(/^data:[^;]+;base64,(.+)$/);
  if (!match?.[1]) return photo;
  return Uint8Array.from(Buffer.from(match[1], "base64"));
}

const STYLE_VISUAL_DIRECTIVES: Record<string, string> = {
  "nordico-calido": "Warm matte alabaster off-white (#F5F2EC) wall finish and warm ambient daylight.",
  "japandi": "Calm warm greige limewash wall finish and diffused architectural lighting.",
  "setup-limpio": "Crisp warm off-white wall finish, discreet cable management and soft ambient light.",
  "industrial-suave": "Soft warm stone plaster wall finish, clean off-white ceiling finish and warm architectural lighting.",
};

export function buildVisualPrompt(params: VisualContext) {
  const styleMeta = SPACE_STYLES.find((entry) => entry.id === params.style);
  const styleLabel = styleMeta?.label ?? params.style;
  const styleDirective = STYLE_VISUAL_DIRECTIVES[params.style] ?? `Use clean finishes matching ${styleMeta?.hint ?? params.style}.`;
  const furniture = params.items.filter((item) => item.fitStatus !== "conflict").map((item) => {
    const rotated = item.rotationDeg === 90 || item.rotationDeg === 270;
    const width = rotated ? item.depthCm : item.widthCm;
    const depth = rotated ? item.widthCm : item.depthCm;
    return `- ${item.name} (${item.category}, ${item.isKept ? "keep original piece" : "selected purchase"}), footprint ${width} cm west–east × ${depth} cm north–south. Top-left corner ${item.xCm} cm from west and ${item.yCm} cm from north. Near edges ${params.widthCm - item.xCm - width} cm from east and ${params.lengthCm - item.yCm - depth} cm from south.`;
  });
  const wallNames = { north: "far", south: "near", west: "left", east: "right" };
  const openings = params.openings.map(({ kind, wall, offsetCm, widthCm }) => {
    const corner = wall === "north" || wall === "south" ? "west end" : "north end";
    return `- ${kind} on ${wall} (${wallNames[wall]}) wall, ${offsetCm} cm from its ${corner}, ${widthCm} cm wide.`;
  });
  const obstacles = params.fixedObstacles.map(({ label, xCm, yCm, widthCm, depthCm }) =>
    `- ${label}, ${widthCm} × ${depthCm} cm footprint, ${xCm} cm from west and ${yCm} cm from north.`);

  return [
    spacePrompts.visual,
    `Room plan: ${params.widthCm} cm wide × ${params.lengthCm} cm long${params.heightCm ? ` × ${params.heightCm} cm tall` : ""}. North is the far wall in the original photograph, west is the left wall, east is the right wall and south is the near wall. The origin is the northwest corner.`,
    ...(openings.length ? ["Openings to preserve and keep accessible. The plan coordinates are for locating them; the visible photo edges determine their exact appearance and placement:", ...openings] : []),
    ...(params.existingFeatures.length ? ["Fixed features visible in the reference:", ...params.existingFeatures] : []),
    ...(obstacles.length ? ["Fixed floor projections:", ...obstacles] : []),
    "Furniture manifest:",
    ...(furniture.length ? furniture : ["No freestanding furniture to place."]),
    `Apply ${styleLabel} only to architectural finishes and ambient light. ${styleDirective} Preserve every listed furniture material and color.`,
    "Remove all visual clutter, loose clothes, hanging coats, bags, towels, messy sheets, boxes, and exposed cables.",
    params.instruction ? `Apply this adjustment only within the furniture manifest and locked geometry: ${params.instruction}.` : "",
    "Keep visible architectural edges recognizable and all door access paths clear. Add a chair, lamp, shelf or other freestanding piece only if it is explicitly listed in the manifest.",
  ]
    .filter(Boolean)
    .join("\n");
}

const visualReviewSchema = z.object({
  geometryMatches: z.boolean(),
  furnitureMatches: z.boolean(),
  correction: z.string().max(500),
});

async function reviewVisualDesign(original: string, edited: string, prompt: string, signal: AbortSignal) {
  const { output } = await generateText({
    model: getVisionModel(),
    system: spacePrompts.visualReview,
    output: Output.object({ schema: visualReviewSchema }),
    experimental_download: providerImageUrlsOnly,
    messages: [{ role: "user", content: [
      { type: "text", text: prompt },
      { type: "file", mediaType: "image", data: original },
      { type: "file", mediaType: "image", data: edited },
    ] }],
    abortSignal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    maxRetries: 0,
  });
  return output;
}

export async function runVisualRedesignAgent(params: VisualContext & { primaryPhoto: string; signal?: AbortSignal }): Promise<string | null> {
  const { primaryPhoto } = params;
  const promptText = buildVisualPrompt(params);
  const deadline = AbortSignal.timeout(70_000);
  const signal = params.signal ? AbortSignal.any([params.signal, deadline]) : deadline;
  const gatewayModels = [getGatewayImageModel(), getGatewayImageFallbackModel()].filter((model) => model !== null);
  if (gatewayModels.length > 0) {
    const imageBytes = decodeDataUrlToBytes(primaryPhoto);
    let correction = "";
    let bestGeometryCandidate: string | null = null;
    for (const model of gatewayModels) {
      try {
        const result = await generateImage({
          model,
          prompt: {
            text: correction ? `${promptText}\nAvoid these deviations from an earlier attempt: ${correction}` : promptText,
            images: [imageBytes],
          },
          abortSignal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
          maxRetries: 0,
        });
        const image = result.images[0];
        if (image) {
          const edited = `data:${image.mediaType};base64,${image.base64}`;
          const review = await reviewVisualDesign(primaryPhoto, edited, promptText, signal).catch(() => null);
          if (!review) {
            bestGeometryCandidate ??= edited;
            continue;
          }
          if (review.geometryMatches && review.furnitureMatches) return edited;
          if (review.geometryMatches && !/\bidentical\b/i.test(review.correction)) {
            bestGeometryCandidate ??= edited;
          }
          correction = review.correction;
        }
      } catch {
        // Fall through to secondary image model before falling back to best geometry-valid candidate
      }
    }
    return bestGeometryCandidate;
  }

  try {
    const result = await generateText({
      model: getImageEditModel(),
      messages: [{
        role: "user",
        content: [
          { type: "text", text: promptText },
          { type: "file", mediaType: "image", data: primaryPhoto },
        ],
      }],
      providerOptions: { google: { responseModalities: ["IMAGE"] } },
      experimental_download: providerImageUrlsOnly,
      abortSignal: AbortSignal.any([signal, AbortSignal.timeout(28_000)]),
      maxRetries: 0,
    });
    const file = result.files.find(({ mediaType }) => ["image/png", "image/jpeg", "image/webp"].includes(mediaType));
    if (!file) return null;
    const edited = `data:${file.mediaType};base64,${file.base64}`;
    const review = await reviewVisualDesign(primaryPhoto, edited, promptText, signal);
    return review.geometryMatches && review.furnitureMatches ? edited : null;
  } catch {
    return null;
  }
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
    prompt: JSON.stringify(params),
  });
  return output.steps.map((step, index) => ({ ...step, order: index + 1 }));
}
