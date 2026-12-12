import { z } from "zod";
import { MAX_PROMPT_LENGTH, MAX_SPACE_PHOTOS, MAX_SPACE_STYLE_LENGTH, PHYSICS_RULES } from "./constants";

export const countryCodeSchema = z.enum(["PE", "MX"]);
export const currencyCodeSchema = z.enum(["PEN", "MXN"]);
export const wallSideSchema = z.enum(["north", "south", "east", "west"]);
export const fitStatusSchema = z.enum(["ok", "tight", "conflict"]);
export const iterationRouteSchema = z.enum([
  "re_search_item",
  "re_layout",
  "re_render",
  "full_pipeline",
]);

export const openingSchema = z.object({
  id: z.string(),
  kind: z.enum(["door", "window"]),
  wall: wallSideSchema,
  offsetCm: z.number().int().min(0).max(1500),
  widthCm: z.number().int().min(40).max(400),
});

export const inferredOpeningSchema = openingSchema.pick({ kind: true, wall: true }).extend({
  offsetRatio: z.number().min(0).max(1),
  spanRatio: z.number().gt(0).max(1),
});

export const inferredProjectionSchema = inferredOpeningSchema.omit({ kind: true }).extend({
  label: z.string().min(1).max(100),
  depthRatio: z.number().gt(0).max(1),
});

export const fixedObstacleSchema = z.object({
  label: z.string(),
  xCm: z.number().int().nonnegative(),
  yCm: z.number().int().nonnegative(),
  widthCm: z.number().int().positive(),
  depthCm: z.number().int().positive(),
});

export const keptItemSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(40),
  widthCm: z.number().int().min(20).max(500),
  depthCm: z.number().int().min(20).max(500),
});

export const viewRelativeWallSchema = z.enum(["far", "left", "right"]);
export const lockedElementKindSchema = z.enum([
  "door", "window", "switch", "outlet", "pillar", "wall_step", "niche", "beam", "radiator", "built_in", "other",
]);
export const normalizedBoxSchema = z.object({
  x0: z.number().min(0).max(1),
  y0: z.number().min(0).max(1),
  x1: z.number().min(0).max(1),
  y1: z.number().min(0).max(1),
});
export const lockedElementSchema = z.object({
  kind: lockedElementKindSchema,
  label: z.string().trim().min(1).max(80),
  wall: viewRelativeWallSchema.nullable(), // null = techo o piso
  box: normalizedBoxSchema, // coordenadas 0..1 de ESA foto
  coveredByCurtain: z.boolean(), // solo puede ser true en ventanas
});
export const viewFurnitureSchema = z.object({
  label: z.string().trim().min(1).max(80),
  box: normalizedBoxSchema,
});
export const spatialViewSchema = z.object({
  photoIndex: z.number().int().min(0).max(MAX_SPACE_PHOTOS - 1),
  facing: wallSideSchema.nullable(), // muro del plano al fondo; la foto 0 siempre "north"
  locked: z.array(lockedElementSchema).max(10),
  furniture: z.array(viewFurnitureSchema).max(10),
});
export const viewRenderStatusSchema = z.enum(["ok", "approximate", "failed"]);
export const spaceViewRenderSchema = z.object({
  photoIndex: z.number().int().min(0).max(MAX_SPACE_PHOTOS - 1),
  facing: wallSideSchema.nullable(),
  image: z.string().nullable(), // data URL del render aceptado; null si failed
  status: viewRenderStatusSchema,
  note: z.string().max(300), // texto en español para la UI ("" si ok)
  attempts: z.number().int().min(0).max(3),
  anchored: z.boolean(), // se usó la Vista 1 como referencia de estilo
});

export const photoDataUrlSchema = z.string()
  .max(3_000_000, "La foto es demasiado grande")
  .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/, "Formato de foto no válido");

export const createSpaceProjectSchema = z.object({
  title: z.string().trim().min(2, "Ingresa un nombre").max(80),
  goal: z.string().trim().min(2, "Describe el uso del espacio").max(240),
  style: z.string().trim().min(2, "Describe el estilo con al menos 2 caracteres").max(MAX_SPACE_STYLE_LENGTH),
  country: countryCodeSchema.default("PE"),
  budgetAmount: z.number().int().min(100).max(200000),
  widthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).nullable().optional(),
  lengthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).nullable().optional(),
  heightCm: z.number().int().min(180).max(600).nullable().optional(),
  estimateFromPhoto: z.boolean().default(false),
  openings: z.array(openingSchema).max(6).default([]),
  keptItems: z.array(keptItemSchema).max(12).default([]),
  photos: z.array(photoDataUrlSchema).min(1, "Sube al menos una foto").max(MAX_SPACE_PHOTOS),
});

export const iterateSpaceSchema = z.object({
  instruction: z.string().trim().max(MAX_PROMPT_LENGTH).default(""),
  widthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).optional(),
  lengthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).optional(),
  budgetAmount: z.number().int().min(100).max(200000).optional(),
  style: z.string().trim().min(2).max(MAX_SPACE_STYLE_LENGTH).optional(),
  keptItems: z.array(keptItemSchema).max(12).optional(),
  openings: z.array(openingSchema).max(6).optional(),
  targetItemId: z.string().optional(),
  forceRoute: iterationRouteSchema.optional(),
});

export const placedFurnitureSchema = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string(),
  isKept: z.boolean(),
  widthCm: z.number().int().positive(),
  depthCm: z.number().int().positive(),
  dimensionsVerified: z.boolean(),
  price: z.number().int().min(0),
  currency: currencyCodeSchema,
  storeName: z.string().nullable(),
  sourceUrl: z.string().url().nullable(),
  xCm: z.number().int().min(0),
  yCm: z.number().int().min(0),
  rotationDeg: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  fitStatus: fitStatusSchema,
  fitNote: z.string(),
});

export const physicalCheckSchema = z.object({
  status: fitStatusSchema,
  minClearanceCm: z.number().int().min(0),
  collisions: z.array(z.string()),
  warnings: z.array(z.string()),
  summary: z.string(),
});

export const floorplanDataSchema = z.object({
  widthCm: z.number().int().positive(),
  lengthCm: z.number().int().positive(),
  openings: z.array(openingSchema),
  openingsEstimated: z.boolean().optional(),
  dimensionsEstimated: z.boolean().optional(),
  fixedObstacles: z.array(fixedObstacleSchema).optional(),
  items: z.array(placedFurnitureSchema),
  physics: physicalCheckSchema,
});

export const agentStepNameSchema = z.enum([
  "system1",
  "spatial",
  "search",
  "physics",
  "visual",
  "complete",
  "error",
]);

export const agentProgressEventSchema = z.object({
  step: agentStepNameSchema,
  status: z.enum(["running", "done", "warning", "error"]),
  summary: z.string(),
  latencyMs: z.number().int().nonnegative().optional(),
  iterationId: z.string().uuid().optional(),
});

export type CountryCode = z.infer<typeof countryCodeSchema>;
export type CurrencyCode = z.infer<typeof currencyCodeSchema>;
export type WallSide = z.infer<typeof wallSideSchema>;
export type FitStatus = z.infer<typeof fitStatusSchema>;
export type IterationRoute = z.infer<typeof iterationRouteSchema>;
export type Opening = z.infer<typeof openingSchema>;
export type InferredOpening = z.infer<typeof inferredOpeningSchema>;
export type InferredProjection = z.infer<typeof inferredProjectionSchema>;
export type FixedObstacle = z.infer<typeof fixedObstacleSchema>;
export type KeptItem = z.infer<typeof keptItemSchema>;
export type CreateSpaceProjectInput = z.infer<typeof createSpaceProjectSchema>;
export type IterateSpaceInput = z.infer<typeof iterateSpaceSchema>;
export type PlacedFurniture = z.infer<typeof placedFurnitureSchema>;
export type PhysicalCheck = z.infer<typeof physicalCheckSchema>;
export type FloorplanData = z.infer<typeof floorplanDataSchema>;
export type ViewRelativeWall = z.infer<typeof viewRelativeWallSchema>;
export type LockedElementKind = z.infer<typeof lockedElementKindSchema>;
export type NormalizedBox = z.infer<typeof normalizedBoxSchema>;
export type LockedElement = z.infer<typeof lockedElementSchema>;
export type ViewFurniture = z.infer<typeof viewFurnitureSchema>;
export type SpatialView = z.infer<typeof spatialViewSchema>;
export type ViewRenderStatus = z.infer<typeof viewRenderStatusSchema>;
export type SpaceViewRender = z.infer<typeof spaceViewRenderSchema>;
export type AgentProgressEvent = z.infer<typeof agentProgressEventSchema>;

export const createWorkspaceSchema = z.object({
  title: z.string().trim().min(2, "Mínimo 2 caracteres").max(80),
  description: z.string().trim().max(400).optional(),
});

export const aiAnalyzeSchema = z.object({
  workspaceId: z.string().uuid().optional(),
  prompt: z.string().trim().min(1, "Escribe un prompt").max(MAX_PROMPT_LENGTH),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type AiAnalyzeInput = z.infer<typeof aiAnalyzeSchema>;
