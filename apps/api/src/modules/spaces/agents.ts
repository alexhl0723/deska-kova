import type { SpatialAnalysisData, WeekendStep } from "@deskathon/db";
import {
  COUNTRIES, PHYSICS_RULES, SPACE_STYLES, iterationRouteSchema,
  type CountryCode, type KeptItem, type PlacedFurniture,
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
  existingFeatures: z.array(z.string()).max(6),
  recommendedZones: z.array(z.string()).max(4),
});

// Inline uploads need no download. Remote images may only be passed through to a provider
// that supports the URL directly, so this server never requests user-supplied URLs.
const providerImageUrlsOnly: Experimental_DownloadFunction = async (requests) =>
  requests.map(({ isUrlSupportedByModel }) => {
    if (!isUrlSupportedByModel) throw new Error("Envía esta foto como imagen adjunta.");
    return null;
  });

export async function runSpatialVisionAgent(params: {
  photos: string[];
  goal: string;
  widthCm: number | null;
  lengthCm: number | null;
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
}): Promise<FurnitureCandidate | null> {
  if (params.budgetAmount <= 0) return null;
  const { currency } = COUNTRIES[params.country];
  const hits = await searchStoreProducts({
    query: params.searchQuery.slice(0, 120),
    country: params.country,
    maxResults: 5,
  });
  const output = await generateObjectWithFallback({
    schema: productSchema,
    system: spacePrompts.product,
    prompt: JSON.stringify({
      ...params, currency,
      hits: hits.map(({ title, content }, index) => ({ index, title, content: content.slice(0, 800) })),
    }),
  });
  const hit = output.hitIndex === null ? undefined : hits[output.hitIndex];
  const clampedWidth = Math.min(output.widthCm, params.maxWidthCm);
  const clampedDepth = Math.min(output.depthCm, params.maxDepthCm);
  const withinBudget = output.price <= Math.round(params.budgetAmount * 1.25);

  return {
    id: crypto.randomUUID(),
    category: params.category,
    name: output.name,
    isKept: false,
    widthCm: clampedWidth,
    depthCm: clampedDepth,
    dimensionsVerified: Boolean(hit && output.dimensionsVerified),
    price: withinBudget ? output.price : Math.min(output.price, params.budgetAmount),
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
  const shares = output.items.reduce((sum, need) => sum + need.targetBudgetShare, 0);
  const roomShort = Math.min(params.widthCm, params.lengthCm);
  const roomLong = Math.max(params.widthCm, params.lengthCm);
  const settled = await Promise.allSettled(output.items.map((need) => {
    const rotate = need.maxWidthCm < need.maxDepthCm;
    return findProduct({
      ...need,
      maxWidthCm: Math.min(need.maxWidthCm, rotate ? roomShort : roomLong),
      maxDepthCm: Math.min(need.maxDepthCm, rotate ? roomLong : roomShort),
      style: params.style,
      country: params.country,
      instruction: params.instruction,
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

function decodeDataUrlToBytes(photo: string): Uint8Array | string {
  const match = photo.match(/^data:[^;]+;base64,(.+)$/);
  if (!match?.[1]) return photo;
  return Uint8Array.from(Buffer.from(match[1], "base64"));
}

const STYLE_VISUAL_DIRECTIVES: Record<string, string> = {
  "nordico-calido": "Repaint all walls in warm matte alabaster off-white (#F5F2EC), furnish with light natural oak wood, crisp cream linen bedding and textiles, warm minimalist ambient daylight, clean warm wood or smooth light flooring.",
  "japandi": "Repaint all walls in calm warm greige limewash, furnish with low-profile natural oak and ash pieces, neutral sand and charcoal linen textures, serene diffused architectural lighting.",
  "setup-limpio": "Repaint all walls in crisp warm architectural off-white, organize a clean cable-free minimalist desk workstation, matte neutral and light oak finishes, soft indirect warm LED accent glow.",
  "industrial-suave": "Refinish walls in soft warm stone plaster with clean off-white ceiling, combine warm walnut wood with slim matte black steel frames, tailored charcoal and cognac textiles, warm tungsten architectural light.",
};

function buildVisualPrompt(params: DesignContext) {
  const styleMeta = SPACE_STYLES.find((entry) => entry.id === params.style);
  const styleLabel = styleMeta?.label ?? params.style;
  const styleDirective = STYLE_VISUAL_DIRECTIVES[params.style] ?? `Use clean finishes matching ${styleMeta?.hint ?? params.style}.`;
  const fitItems = params.items.filter((item) => item.fitStatus !== "conflict");
  const keptNames = fitItems.filter((item) => item.isKept).map((item) => item.category).join(", ");
  const newNames = fitItems
    .filter((item) => !item.isKept)
    .map((item) => `${item.name} (${item.widthCm}x${item.depthCm}cm)`)
    .join(", ");

  return [
    `Transform and completely remodel this interior room into "${styleLabel}" architectural style for "${params.goal}".`,
    styleDirective,
    "Remove all visual clutter, loose clothes, hanging coats, bags, towels, messy sheets, boxes, and exposed cables.",
    keptNames ? `Keep neatly integrated into the remodeled room: ${keptNames}.` : "",
    newNames ? `Upgrade and furnish proportionally with tidy: ${newNames}.` : "",
    params.instruction ? `Specific adjustment requested: ${params.instruction}.` : "",
    "Preserve only the existing room geometry, door position, window frames, wall corners, ceiling height, and exact camera perspective. Photorealistic architectural photography, no text or watermarks.",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function runVisualRedesignAgent(params: DesignContext & { primaryPhoto: string }): Promise<string | null> {
  const { primaryPhoto, items, ...context } = params;
  const gatewayModels = [getGatewayImageModel(), getGatewayImageFallbackModel()].filter((model) => model !== null);
  if (gatewayModels.length > 0) {
    const promptText = buildVisualPrompt({ ...context, items });
    const imageBytes = decodeDataUrlToBytes(primaryPhoto);
    for (const model of gatewayModels) {
      try {
        const result = await generateImage({
          model,
          prompt: {
            text: promptText,
            images: [imageBytes],
          },
          abortSignal: AbortSignal.timeout(55_000),
          maxRetries: 0,
        });
        const image = result.images[0];
        if (image) return `data:${image.mediaType};base64,${image.base64}`;
      } catch {
        // Fall through to secondary image model before returning null
      }
    }
    return null;
  }

  try {
    const result = await generateText({
      model: getImageEditModel(),
      system: spacePrompts.visual,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: JSON.stringify({ ...context, items: items.filter((item) => item.fitStatus !== "conflict") }) },
          { type: "file", mediaType: "image", data: primaryPhoto },
        ],
      }],
      providerOptions: { google: { responseModalities: ["IMAGE"] } },
      experimental_download: providerImageUrlsOnly,
      abortSignal: AbortSignal.timeout(28_000),
      maxRetries: 0,
    });
    const file = result.files.find(({ mediaType }) => ["image/png", "image/jpeg", "image/webp"].includes(mediaType));
    return file ? `data:${file.mediaType};base64,${file.base64}` : null;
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
