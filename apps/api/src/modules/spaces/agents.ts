import type { SpatialAnalysisData, WeekendStep } from "@deskathon/db";
import {
  COUNTRIES, PHYSICS_RULES, iterationRouteSchema,
  type CountryCode, type KeptItem, type PlacedFurniture,
} from "@deskathon/shared";
import { generateText, Output, type Experimental_DownloadFunction } from "ai";
import { z } from "zod";
import {
  getFastModel, getImageEditModel, getReasoningModel, getSystem1Model, getVisionModel,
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

export async function runSystem1Precheck(params: {
  isIteration: boolean;
  widthCm: number | null;
  lengthCm: number | null;
  budgetAmount: number;
  instruction: string;
  keptCount: number;
}) {
  const started = performance.now();
  const classify = async (model: ReturnType<typeof getSystem1Model>) => {
    const { output } = await generateText({
      model,
      system: spacePrompts.system1,
      prompt: JSON.stringify(params),
      output: Output.object({ schema: system1DecisionSchema }),
      abortSignal: AbortSignal.timeout(8_000),
      maxRetries: 0,
    });
    return {
      ...output,
      route: params.isIteration ? output.route : "full_pipeline" as const,
      latencyMs: Math.round(performance.now() - started),
    };
  };
  try {
    return await classify(getSystem1Model());
  } catch (error) {
    if (!process.env.AI_GATEWAY_API_KEY) throw error;
    return classify(getFastModel());
  }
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
    abortSignal: AbortSignal.timeout(25_000),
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
  name: z.string().min(1),
  widthCm: furnitureDimension,
  depthCm: furnitureDimension,
  price: z.number().int().min(0),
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
    query: `${params.searchQuery.slice(0, 300)} ${params.maxWidthCm}x${params.maxDepthCm} cm`,
    country: params.country,
  });
  const { output } = await generateText({
    model: getFastModel(),
    system: spacePrompts.product,
    output: Output.object({ schema: productSchema }),
    prompt: JSON.stringify({
      ...params, currency,
      hits: hits.map(({ title, content }, index) => ({ index, title, content: content.slice(0, 800) })),
    }),
    abortSignal: AbortSignal.timeout(20_000),
  });
  if (
    output.price > params.budgetAmount ||
    output.widthCm > params.maxWidthCm ||
    output.depthCm > params.maxDepthCm
  ) return null;

  const hit = output.hitIndex === null ? undefined : hits[output.hitIndex];
  return {
    id: crypto.randomUUID(),
    category: params.category,
    name: output.name,
    isKept: false,
    widthCm: output.widthCm,
    depthCm: output.depthCm,
    dimensionsVerified: Boolean(hit),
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
}

export async function runProductFinderAgent(params: ProductContext & {
  goal: string;
  widthCm: number;
  lengthCm: number;
  keptItems: KeptItem[];
}): Promise<FurnitureCandidate[]> {
  const { output } = await generateText({
    model: getReasoningModel(),
    system: spacePrompts.needs,
    output: Output.object({ schema: needsSchema }),
    prompt: JSON.stringify({ ...params, currency: COUNTRIES[params.country].currency }),
    abortSignal: AbortSignal.timeout(25_000),
  });
  const shares = output.items.reduce((sum, need) => sum + need.targetBudgetShare, 0);
  const roomShort = Math.min(params.widthCm, params.lengthCm);
  const roomLong = Math.max(params.widthCm, params.lengthCm);
  const products = await Promise.all(output.items.map((need) => {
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
  return [...keptFurniture(params.keptItems, params.country), ...products.filter((item) => item !== null)];
}

export function findCompactReplacement(params: ProductContext & { target: FurnitureCandidate }) {
  const { target, ...context } = params;
  const reduceWidth = target.widthCm >= target.depthCm;
  const compactLimit = (dimension: number) => Math.max(1, Math.floor(dimension * 0.85));
  if (target.widthCm === 1 && target.depthCm === 1) return null;
  return findProduct({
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

export async function runVisualRedesignAgent(params: DesignContext & { primaryPhoto: string }): Promise<string | null> {
  const { primaryPhoto, items, ...context } = params;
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
  const { output } = await generateText({
    model: getFastModel(),
    system: spacePrompts.weekend,
    output: Output.object({ schema: weekendPlanSchema }),
    prompt: JSON.stringify(params),
    abortSignal: AbortSignal.timeout(20_000),
  });
  return output.steps.map((step, index) => ({ ...step, order: index + 1 }));
}
