import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type {
  FixedObstacle, InferredOpening, InferredProjection, KeptItem, Opening, PhysicalCheck, SpaceViewRender, SpatialView,
} from "../../../shared/src";
import { users } from "./users";

export interface SpatialAnalysisData {
  estimatedWidthCm: number;
  estimatedLengthCm: number;
  naturalLightDirection: string;
  existingFeatures: string[];
  recommendedZones: string[];
  inferredOpenings?: InferredOpening[];
  inferredProjections?: InferredProjection[];
  effectiveOpenings?: Opening[];
  openingsEstimated?: boolean;
  dimensionsEstimated?: boolean;
  allowBunkBed?: boolean;
  fixedObstacles?: FixedObstacle[];
  views?: SpatialView[];
}

export interface WeekendStep {
  order: number;
  title: string;
  detail: string;
  estimatedMinutes: number;
}

export const spaceProjects = pgTable("space_projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  goal: text("goal").notNull(),
  style: text("style").notNull(),
  country: text("country").notNull().default("PE"),
  currency: text("currency").notNull().default("PEN"),
  budgetAmount: integer("budget_amount").notNull(),
  widthCm: integer("width_cm"),
  lengthCm: integer("length_cm"),
  heightCm: integer("height_cm"),
  estimateFromPhoto: boolean("estimate_from_photo").notNull().default(false),
  openingsJson: jsonb("openings_json").$type<Opening[]>().notNull().default([]),
  keptItemsJson: jsonb("kept_items_json").$type<KeptItem[]>().notNull().default([]),
  photosJson: jsonb("photos_json").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const spaceIterations = pgTable("space_iterations", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => spaceProjects.id, { onDelete: "cascade" }),
  version: integer("version").notNull().default(1),
  triggerAction: text("trigger_action").notNull().default("initial"),
  instruction: text("instruction").notNull().default(""),
  system1Route: text("system1_route").notNull(),
  system1LatencyMs: integer("system1_latency_ms").notNull().default(0),
  system1Reason: text("system1_reason").notNull(),
  spatialAnalysisJson: jsonb("spatial_analysis_json").$type<SpatialAnalysisData | null>(),
  physicalChecksJson: jsonb("physical_checks_json").$type<PhysicalCheck | null>(),
  afterImageData: text("after_image_data"),
  afterImagesJson: jsonb("after_images_json").$type<SpaceViewRender[]>().notNull().default([]),
  totalCost: integer("total_cost").notNull().default(0),
  weekendPlanJson: jsonb("weekend_plan_json").$type<WeekendStep[]>().notNull().default([]),
  status: text("status").notNull().default("running"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const spaceItems = pgTable("space_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  iterationId: uuid("iteration_id")
    .notNull()
    .references(() => spaceIterations.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  name: text("name").notNull(),
  isKept: boolean("is_kept").notNull().default(false),
  widthCm: integer("width_cm").notNull(),
  depthCm: integer("depth_cm").notNull(),
  dimensionsVerified: boolean("dimensions_verified").notNull().default(false),
  price: integer("price").notNull().default(0),
  currency: text("currency").notNull().default("PEN"),
  storeName: text("store_name"),
  sourceUrl: text("source_url"),
  xCm: integer("x_cm").notNull().default(0),
  yCm: integer("y_cm").notNull().default(0),
  rotationDeg: integer("rotation_deg").notNull().default(0),
  fitStatus: text("fit_status").notNull().default("ok"),
  fitNote: text("fit_note").notNull().default(""),
});

export type SpaceProject = typeof spaceProjects.$inferSelect;
export type SpaceIteration = typeof spaceIterations.$inferSelect;
export type SpaceItem = typeof spaceItems.$inferSelect;
export type NewSpaceProject = typeof spaceProjects.$inferInsert;
export type NewSpaceIteration = typeof spaceIterations.$inferInsert;
export type NewSpaceItem = typeof spaceItems.$inferInsert;
