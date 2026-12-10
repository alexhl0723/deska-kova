# KovaSpace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir **KovaSpace**, un estudio multi-agente sin chat donde una persona común sube 1–3 fotos de su cuarto/oficina/local, ingresa medidas (opcionales o exactas), estilo y presupuesto, y recibe un **rediseño visual Antes/Después**, un **plano 2D SVG sin colisiones**, una **lista de compras real** dentro del presupuesto y un **plan de armado exportable** con iteración selectiva impulsada por System 1 (`liquid/d1.2`).

**Architecture:** Monorepo Bun en `deska-kova` con `@deskathon/shared` (contratos Zod y tokens), `@deskathon/db` (Drizzle + Neon PostgreSQL), `@deskathon/api` (ElysiaJS + motor físico determinístico 2D + pipeline de 5 agentes por SSE) y `@deskathon/web` (Next.js 16 + Tailwind v4 + Clerk + Eden Treaty con estética arquitectónica minimalista en modo claro cálido).

**Tech Stack:** Bun `1.4.5`, Next.js `16.4.6`, React `19.3.1`, Tailwind CSS v4, ElysiaJS `1.4.32`, Eden Treaty `1.4.9`, Drizzle ORM `0.45.4` + Neon, Clerk, Vercel AI SDK `7.0.185` (`@ai-sdk/groq`, `@ai-sdk/google`, `experimental_decide`, `gateway`, `generateImage`), Tavily Search API.

## Global Constraints

- **Estética obligatoria (UI Design Guide):** Modo claro arquitectónico (`--bg-canvas: #F9F8F5`, `--bg-surface: #FFFFFF`, `--bg-subtle: #F2F0EB`, `--ink-primary: #181715`, `--ink-secondary: #6B6862`, `--border-hairline: #E4E1DA`, `--accent-primary: #244A5A`). Prohibido dark-neon, burbujas de chat y toolbars CAD.
- **Tipografía:** `Plus Jakarta Sans` (UI/Display) + `JetBrains Mono` (`tabular-nums` obligatorio) exclusivamente para medidas (`cm`/`m`/`m²`) y precios.
- **Semáforo físico:** Pass `#1F6B45` (`#EAF5EE`), Tight `#9A5B13` (`#FDF4E6`), Collision `#A62C2B` (`#FBECEB`).
- **Reglas de código del monorepo (`AGENTS.md`):**
  - Todo acceso frontend al backend usa Eden Treaty (`api` / `createAuthedApi(token)` en `apps/web/src/lib/api.ts`), nunca `fetch()` manual a endpoints JSON (excepto lectura del stream SSE cuando Eden no parsee `text/event-stream`).
  - Módulos Elysia aislados en `apps/api/src/modules/<feature>/` con `routes.ts` y `service.ts`.
  - AI SDK v7: usar `generateText` con `Output.object({ schema })`, `tool({ inputSchema, execute })` — nunca `generateObject` ni `parameters`.
  - **Cero URLs inventadas:** si Tavily no devuelve URL real de tienda, `sourceUrl` debe ser `null` y mostrarse como `"Referencia estimada"`.
  - **Motor Físico determinístico:** toda verificación de colisiones, apertura de puerta (`80 cm`) y pasillo (`>= 60 cm` pass, `45–59 cm` tight, `< 45 cm` conflict) corre en TypeScript puro con tests en `bun test`.

---

## Planificación por Sesiones y Orquestación (Hora Perú · UTC−5)

| Sesión | Horario (Perú) | Tareas | Agente / Subagente Responsable |
| :--- | :--- | :--- | :--- |
| **S0 — Smoke Test APIs** | Jue 10 · 3:15 – 4:00 p. m. | Task 1 | Subagente Verificación Backend |
| **S1 — Fundaciones y Motor Físico** | Jue 10 · 4:00 – 6:30 p. m. | Tasks 2, 3, 4 | Subagente Core & TDD *(pausa 5:00 p.m. charla Markos Aguilar)* |
| **S2 — Pipeline Multi-Agente & SSE** | Jue 10 · 6:30 – 9:30 p. m. | Tasks 5, 6, 7 | Subagente AI Backend |
| **S3 — UI Minimalista: Tokens, Landing & Studio** | Vie 11 · 9:00 a. m. – 12:30 p. m. | Tasks 8, 9 | Subagente Frontend (`frontend-design`) |
| **S4 — UI Resultados: Slider, Plano 2D e Iteración** | Vie 11 · 2:00 – 6:00 p. m. | Task 10 | Subagente Frontend (`frontend-design`) |
| **S5 — E2E Real, Pulido y Deploy Railway** | Vie 11 · 7:00 – 10:30 p. m. | Task 11 | Orquestador + Subagente QA |
| **S6 — Video Demo (≤3 min) y Entrega** | Sáb 12 · 9:00 a. m. – 12:30 p. m. | Task 12 | Alex + Revisión Final *(cierre 1:00 p. m. Perú)* |

---

## File Structure Map

```text
packages/shared/src/
  constants.ts              # KovaSpace styles, currencies (PEN/MXN), physics thresholds, AI model IDs
  schemas.ts                # Zod schemas for space projects, openings, kept items, layout, SSE events
packages/db/src/schema/
  spaces.ts                 # spaceProjects, spaceIterations, spaceItems tables
  index.ts                  # Export spaces schema alongside users/workspaces
apps/api/scripts/
  smoke-test.ts             # S0 live API verification (liquid/d1.2, Gemini image edit, Tavily)
apps/api/src/ai/
  provider.ts               # Groq, Google Gemini, AI Gateway System 1 (liquid/d1.2), image model helpers
  tools/tavilySearch.ts     # Tavily REST client with country-scoped store domains & safe fallback
apps/api/src/modules/spaces/
  physics.ts                # Pure deterministic 2D placement, AABB collision & clearance calculator
  physics.test.ts           # Bun unit tests for collision, door swing, tight corridor, compact fit
  agents.ts                 # System 1 router, Spatial Vision agent, Product Finder agent, Image Redesign agent
  demos.ts                  # 2 instant 1-click realistic demo spaces (Lima & CDMX)
  service.ts                # Orchestrates SSE pipeline, DB persistence, selective iteration, item swap
  routes.ts                 # Elysia routes (/spaces, /spaces/:id/run, /spaces/:id/iterate, /spaces/public/:slug)
apps/api/src/index.ts       # Register spacesRoutes
apps/web/src/
  app/layout.tsx            # Plus Jakarta Sans + JetBrains Mono fonts, KovaSpace metadata
  app/globals.css           # Warm architectural alabaster tokens + @media print rules
  app/page.tsx              # Minimalist editorial Landing + 1-click Demo strip
  app/p/[slug]/page.tsx     # Public read-only shared space & instant demo viewer (no auth required)
  app/workspace/page.tsx    # Authenticated KovaSpace Studio container
  components/spaces/
    SpaceStudio.tsx         # Orchestrates Quick Mode, Exact Drawer, Live SSE Stepper, Results View
    QuickInputForm.tsx      # 1-3 photos dropzone/camera, quick dimensions/estimate, style & budget
    ExactMeasuresDrawer.tsx # 380px optional drawer for ceiling height, door/window, kept items
    AgentStepper.tsx        # Clean 4/5-step architectural progress + collapsible System 1 telemetry
    BeforeAfterSlider.tsx   # Interactive split comparison slider
    FloorplanSvg.tsx        # Scaled 2D SVG blueprint with metric dims, door arc, hover sync & badges
    ShoppingListPanel.tsx   # Budget tracker + real store cards + verified/estimated badge + 1-click swap
    IterationDock.tsx       # Floating non-chat bottom dock (quick chips, dimension/budget edits, versions)
```

---

### Task 1 (Sesión S0 · 45 min): Configurar `.env` y Smoke Test de APIs en Vivo

**Files:**
- Modify: `.env.example`
- Create: `apps/api/scripts/smoke-test.ts`

**Interfaces:**
- Consumes: `process.env.GROQ_API_KEY`, `process.env.GOOGLE_GENERATIVE_AI_API_KEY`, `process.env.AI_GATEWAY_API_KEY`, `process.env.TAVILY_API_KEY`
- Produces: Verificación real de latencia y respuesta de `liquid/d1.2` (`experimental_decide` o Gateway), Gemini Vision/Image Edit y Tavily antes de escribir la UI.

- [ ] **Step 1: Actualizar `.env.example` con las variables reales de KovaSpace**

```env
# === Database (Neon PostgreSQL) ===
DATABASE_URL=postgresql://user:password@ep-example.us-east-2.aws.neon.tech/neondb?sslmode=require

# === Auth (Clerk) ===
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_replace_me
CLERK_SECRET_KEY=sk_test_replace_me
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

# === AI (Vercel AI SDK + Groq + Google + Gateway) ===
GROQ_API_KEY=gsk_replace_me
GOOGLE_GENERATIVE_AI_API_KEY=replace_me
AI_GATEWAY_API_KEY=vck_replace_me
TAVILY_API_KEY=tvly_replace_me

# === Networking ===
PORT=3001
CORS_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:3001
```

- [ ] **Step 2: Crear `apps/api/scripts/smoke-test.ts` para validar las 4 piezas críticas**

```ts
import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { gateway, generateText } from "ai";

async function main() {
  console.log("1) Checking Groq...");
  if (process.env.GROQ_API_KEY) {
    const start = performance.now();
    const res = await generateText({
      model: groq("openai/gpt-oss-20b"),
      prompt: "Responde solo OK",
    });
    console.log("Groq OK:", res.text.trim(), `${Math.round(performance.now() - start)}ms`);
  } else {
    console.log("SKIP: GROQ_API_KEY missing");
  }

  console.log("2) Checking System 1 (liquid/d1.2 via AI Gateway)...");
  if (process.env.AI_GATEWAY_API_KEY) {
    const start = performance.now();
    try {
      const res = await generateText({
        model: gateway("liquid/d1.2"),
        prompt: "Room 300x400cm with bed 140x190cm and desk 120x60cm. Reply ONLY VIABLE or IMPOSSIBLE.",
      });
      console.log("System 1 OK:", res.text.trim(), `${Math.round(performance.now() - start)}ms`);
    } catch (err) {
      console.error("System 1 Gateway failed (fallback to Groq ready):", err);
    }
  } else {
    console.log("SKIP: AI_GATEWAY_API_KEY missing");
  }

  console.log("3) Checking Google Gemini Image model availability...");
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const start = performance.now();
    const res = await generateText({
      model: google("gemini-2.5-flash"),
      prompt: "Reply OK",
    });
    console.log("Gemini Flash OK:", res.text.trim(), `${Math.round(performance.now() - start)}ms`);
  } else {
    console.log("SKIP: GOOGLE_GENERATIVE_AI_API_KEY missing");
  }

  console.log("4) Checking Tavily Search...");
  if (process.env.TAVILY_API_KEY) {
    const start = performance.now();
    const resp = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: process.env.TAVILY_API_KEY,
        query: "escritorio minimalista 120cm precio Peru Sodimac",
        max_results: 3,
      }),
    });
    const data = (await resp.json()) as { results?: Array<{ title: string; url: string }> };
    console.log(
      "Tavily OK:",
      data.results?.length ?? 0,
      "results in",
      `${Math.round(performance.now() - start)}ms`,
    );
  } else {
    console.log("SKIP: TAVILY_API_KEY missing");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 3: Ejecutar smoke test con el `.env` real del usuario**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova\apps\api; bun run scripts/smoke-test.ts`
Expected: Ver latencias reales de Groq, System 1 (`liquid/d1.2`), Gemini y Tavily sin errores de credenciales. (Si `gemini-2.5-flash-image` requiere Gateway vs Google directo, confirmarlo en este paso con una imagen de prueba).

- [ ] **Step 4: Commit**

```bash
git add .env.example apps/api/scripts/smoke-test.ts
git commit -m "chore: add KovaSpace env template and live API smoke test"
```

---

### Task 2 (Sesión S1 · Parte 1): Contratos Compartidos en `@deskathon/shared`

**Files:**
- Modify: `packages/shared/src/constants.ts`
- Modify: `packages/shared/src/schemas.ts`

**Interfaces:**
- Produces: `SPACE_STYLES`, `COUNTRIES`, `PHYSICS_RULES`, `AI_MODELS`, `createSpaceProjectSchema`, `iterateSpaceSchema`, `openingSchema`, `keptItemSchema`, `placedFurnitureSchema`, `physicalCheckSchema`, `floorplanDataSchema`, `agentProgressEventSchema` y sus tipos TypeScript exportados.

- [ ] **Step 1: Actualizar `packages/shared/src/constants.ts`**

```ts
export const APP_NAME = "KovaSpace";

export const MAX_PROMPT_LENGTH = 4000;

export const AI_MODELS = {
  system1Gateway: "liquid/d1.2",
  groqFast: "openai/gpt-oss-20b",
  groqReasoning: "openai/gpt-oss-120b",
  groqTools: "qwen/qwen3.8-27b",
  googleVision: "gemini-2.5-flash",
  googleImageEdit: "gemini-2.5-flash-image",
} as const;

export const SPACE_STYLES = [
  { id: "nordico-calido", label: "Nórdico Cálido", swatch: "#E8DFD1", hint: "Madera clara, lino, luz suave" },
  { id: "japandi", label: "Japandi Sereno", swatch: "#D6CFC2", hint: "Líneas bajas, roble, calma" },
  { id: "setup-limpio", label: "Setup Limpio", swatch: "#DCE3E6", hint: "Escritorio ordenado, cables ocultos" },
  { id: "industrial-suave", label: "Industrial Suave", swatch: "#CFCBC4", hint: "Metal negro mate, madera cálida" },
] as const;

export const COUNTRIES = {
  PE: {
    code: "PE",
    label: "Perú (S/)",
    currency: "PEN",
    symbol: "S/",
    defaultBudget: 1500,
    storeDomains: ["sodimac.com.pe", "promart.pe", "falabella.com.pe", "mercadolibre.com.pe"],
  },
  MX: {
    code: "MX",
    label: "México ($ MXN)",
    currency: "MXN",
    symbol: "$",
    defaultBudget: 7000,
    storeDomains: ["ikea.com/mx", "homedepot.com.mx", "liverpool.com.mx", "mercadolibre.com.mx"],
  },
} as const;

export const PHYSICS_RULES = {
  doorSwingCm: 80,
  minPassClearanceCm: 60,
  tightPassClearanceCm: 45,
  windowClearanceCm: 30,
  minRoomCm: 150,
  maxRoomCm: 1500,
} as const;
```

- [ ] **Step 2: Definir esquemas compartidos en `packages/shared/src/schemas.ts`**

```ts
import { z } from "zod";
import { MAX_PROMPT_LENGTH, PHYSICS_RULES } from "./constants";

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

export const keptItemSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(40),
  widthCm: z.number().int().min(20).max(500),
  depthCm: z.number().int().min(20).max(500),
});

export const createSpaceProjectSchema = z.object({
  title: z.string().trim().min(2, "Ingresa un nombre").max(80),
  goal: z.string().trim().min(2, "Describe el uso del espacio").max(240),
  style: z.string().trim().min(2).max(60),
  country: countryCodeSchema.default("PE"),
  budgetAmount: z.number().int().min(100).max(200000),
  widthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).nullable().optional(),
  lengthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).nullable().optional(),
  heightCm: z.number().int().min(180).max(600).nullable().optional(),
  estimateFromPhoto: z.boolean().default(false),
  openings: z.array(openingSchema).max(6).default([]),
  keptItems: z.array(keptItemSchema).max(12).default([]),
  photos: z.array(z.string().min(10)).min(1, "Sube al menos una foto").max(3),
});

export const iterateSpaceSchema = z.object({
  instruction: z.string().trim().max(MAX_PROMPT_LENGTH).default(""),
  widthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).optional(),
  lengthCm: z.number().int().min(PHYSICS_RULES.minRoomCm).max(PHYSICS_RULES.maxRoomCm).optional(),
  budgetAmount: z.number().int().min(100).max(200000).optional(),
  style: z.string().trim().min(2).max(60).optional(),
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
export type KeptItem = z.infer<typeof keptItemSchema>;
export type CreateSpaceProjectInput = z.infer<typeof createSpaceProjectSchema>;
export type IterateSpaceInput = z.infer<typeof iterateSpaceSchema>;
export type PlacedFurniture = z.infer<typeof placedFurnitureSchema>;
export type PhysicalCheck = z.infer<typeof physicalCheckSchema>;
export type FloorplanData = z.infer<typeof floorplanDataSchema>;
export type AgentProgressEvent = z.infer<typeof agentProgressEventSchema>;
```

- [ ] **Step 3: Verificar tipos de `@deskathon/shared`**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova; bun --filter @deskathon/shared typecheck`
Expected: `Exited with code 0`

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/constants.ts packages/shared/src/schemas.ts
git commit -m "feat(shared): add KovaSpace domain constants and Zod contracts"
```

---

### Task 3 (Sesión S1 · Parte 2): Esquema Drizzle en `@deskathon/db` y Push a Neon

**Files:**
- Create: `packages/db/src/schema/spaces.ts`
- Modify: `packages/db/src/schema/index.ts`

**Interfaces:**
- Consumes: `users` from `./users`, JSON types from `@deskathon/shared`
- Produces: `spaceProjects`, `spaceIterations`, `spaceItems` tables and inferred select/insert types.

- [ ] **Step 1: Crear `packages/db/src/schema/spaces.ts`**

```ts
import type { KeptItem, Opening, PhysicalCheck } from "@deskathon/shared";
import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

export interface SpatialAnalysisData {
  estimatedWidthCm: number;
  estimatedLengthCm: number;
  naturalLightDirection: string;
  existingFeatures: string[];
  recommendedZones: string[];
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
```

- [ ] **Step 2: Exportar `spaces.ts` en `packages/db/src/schema/index.ts`**

```ts
export * from "./spaces";
export * from "./users";
export * from "./workspaces";
```

- [ ] **Step 3: Verificar typecheck y empujar el esquema a Neon (`db:push`)**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova; bun --filter @deskathon/db typecheck; bun run db:push`
Expected: `typecheck` exit code `0` y Drizzle sincroniza `space_projects`, `space_iterations`, `space_items` en Neon.

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/schema/spaces.ts packages/db/src/schema/index.ts
git commit -m "feat(db): add space_projects, space_iterations, and space_items schema"
```

---

### Task 4 (Sesión S1 · Parte 3): Motor Físico Determinístico 2D con TDD

**Files:**
- Create: `apps/api/src/modules/spaces/physics.ts`
- Test: `apps/api/src/modules/spaces/physics.test.ts`

**Interfaces:**
- Consumes: `Opening`, `PlacedFurniture`, `PhysicalCheck`, `PHYSICS_RULES` from `@deskathon/shared`
- Produces: `solveRoomLayout(params)` returning `{ items: PlacedFurniture[]; physics: PhysicalCheck; oversizedItemIds: string[] }`

- [ ] **Step 1: Escribir los tests fallando primero en `apps/api/src/modules/spaces/physics.test.ts`**

```ts
import { describe, expect, it } from "bun:test";
import { solveRoomLayout } from "./physics";

describe("solveRoomLayout", () => {
  it("places a bed and compact desk inside a 320x400 room without collisions", () => {
    const result = solveRoomLayout({
      widthCm: 320,
      lengthCm: 400,
      openings: [{ id: "door-1", kind: "door", wall: "south", offsetCm: 20, widthCm: 85 }],
      candidates: [
        {
          id: "bed",
          category: "cama",
          name: "Cama 2 plazas",
          isKept: true,
          widthCm: 140,
          depthCm: 190,
          dimensionsVerified: true,
          price: 0,
          currency: "PEN",
          storeName: null,
          sourceUrl: null,
        },
        {
          id: "desk",
          category: "escritorio",
          name: "Escritorio compacto 110cm",
          isKept: false,
          widthCm: 110,
          depthCm: 55,
          dimensionsVerified: true,
          price: 399,
          currency: "PEN",
          storeName: "Sodimac",
          sourceUrl: "https://www.sodimac.com.pe/example",
        },
      ],
    });

    expect(result.physics.status).toBe("ok");
    expect(result.physics.collisions).toHaveLength(0);
    expect(result.oversizedItemIds).toHaveLength(0);
    expect(result.items).toHaveLength(2);
    expect(result.physics.minClearanceCm).toBeGreaterThanOrEqual(60);
  });

  it("flags a collision and identifies oversized item when furniture exceeds room capacity", () => {
    const result = solveRoomLayout({
      widthCm: 200,
      lengthCm: 220,
      openings: [{ id: "door-1", kind: "door", wall: "south", offsetCm: 10, widthCm: 80 }],
      candidates: [
        {
          id: "king-bed",
          category: "cama",
          name: "Cama King",
          isKept: true,
          widthCm: 200,
          depthCm: 200,
          dimensionsVerified: true,
          price: 0,
          currency: "PEN",
          storeName: null,
          sourceUrl: null,
        },
        {
          id: "huge-desk",
          category: "escritorio",
          name: "Escritorio gigante 160cm",
          isKept: false,
          widthCm: 160,
          depthCm: 80,
          dimensionsVerified: true,
          price: 700,
          currency: "PEN",
          storeName: "Tienda",
          sourceUrl: null,
        },
      ],
    });

    expect(result.physics.status).toBe("conflict");
    expect(result.oversizedItemIds).toContain("huge-desk");
  });
});
```

- [ ] **Step 2: Ejecutar `bun test` y confirmar que falla**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova\apps\api; bun test src/modules/spaces/physics.test.ts`
Expected: FAIL (`Cannot find module './physics'`).

- [ ] **Step 3: Implementar `apps/api/src/modules/spaces/physics.ts` (AABB + zonas prohibidas + pasillos)**

```ts
import {
  type CurrencyCode,
  type FitStatus,
  type Opening,
  type PhysicalCheck,
  type PlacedFurniture,
  PHYSICS_RULES,
} from "@deskathon/shared";

export interface FurnitureCandidate {
  id: string;
  category: string;
  name: string;
  isKept: boolean;
  widthCm: number;
  depthCm: number;
  dimensionsVerified: boolean;
  price: number;
  currency: CurrencyCode;
  storeName: string | null;
  sourceUrl: string | null;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlaps(a: Rect, b: Rect, padCm = 0): boolean {
  return (
    a.x < b.x + b.w + padCm &&
    a.x + a.w + padCm > b.x &&
    a.y < b.y + b.h + padCm &&
    a.y + a.h + padCm > b.y
  );
}

function getDoorSwingZone(opening: Opening, roomW: number, roomL: number): Rect {
  const swing = PHYSICS_RULES.doorSwingCm;
  if (opening.wall === "north") {
    return { x: opening.offsetCm, y: 0, w: opening.widthCm, h: swing };
  }
  if (opening.wall === "south") {
    return { x: opening.offsetCm, y: Math.max(0, roomL - swing), w: opening.widthCm, h: swing };
  }
  if (opening.wall === "west") {
    return { x: 0, y: opening.offsetCm, w: swing, h: opening.widthCm };
  }
  return { x: Math.max(0, roomW - swing), y: opening.offsetCm, w: swing, h: opening.widthCm };
}

function minEdgeDistance(a: Rect, b: Rect): number {
  const dx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const dy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.round(Math.hypot(dx, dy));
}

export function solveRoomLayout(params: {
  widthCm: number;
  lengthCm: number;
  openings: Opening[];
  candidates: FurnitureCandidate[];
}): {
  items: PlacedFurniture[];
  physics: PhysicalCheck;
  oversizedItemIds: string[];
} {
  const { widthCm, lengthCm, openings, candidates } = params;
  const doorZones = openings
    .filter((o) => o.kind === "door")
    .map((o) => getDoorSwingZone(o, widthCm, lengthCm));

  // Place kept items first, then largest items to smallest on a 10cm grid
  const ordered = [...candidates].sort((a, b) => {
    if (a.isKept !== b.isKept) return a.isKept ? -1 : 1;
    return b.widthCm * b.depthCm - a.widthCm * a.depthCm;
  });

  const placedRects: Array<{ id: string; rect: Rect }> = [];
  const placedItems: PlacedFurniture[] = [];
  const collisions: string[] = [];
  const warnings: string[] = [];
  const oversizedItemIds: string[] = [];
  const step = 10;

  for (const item of ordered) {
    const orientations: Array<{ w: number; h: number; rot: 0 | 90 }> = [
      { w: item.widthCm, h: item.depthCm, rot: 0 },
      { w: item.depthCm, h: item.widthCm, rot: 90 },
    ];

    let bestPlacement: { x: number; y: number; w: number; h: number; rot: 0 | 90; clearance: number } | null =
      null;

    // Try with full walkway padding first, then tight padding, then zero padding
    for (const pad of [PHYSICS_RULES.minPassClearanceCm, PHYSICS_RULES.tightPassClearanceCm, 0]) {
      if (bestPlacement) break;
      for (const orient of orientations) {
        if (orient.w > widthCm || orient.h > lengthCm) continue;
        for (let y = 0; y <= lengthCm - orient.h; y += step) {
          for (let x = 0; x <= widthCm - orient.w; x += step) {
            const candidateRect: Rect = { x, y, w: orient.w, h: orient.h };
            const hitsDoor = doorZones.some((dz) => overlaps(candidateRect, dz, 0));
            const hitsItem = placedRects.some((p) => overlaps(candidateRect, p.rect, pad));
            if (hitsDoor || hitsItem) continue;

            // Prefer wall-hugging positions for cleaner layouts
            const touchesWall =
              x === 0 || y === 0 || x + orient.w >= widthCm - step || y + orient.h >= lengthCm - step;
            const clearance =
              placedRects.length === 0
                ? Math.max(widthCm - orient.w, lengthCm - orient.h)
                : Math.min(...placedRects.map((p) => minEdgeDistance(candidateRect, p.rect)));

            if (!bestPlacement || (touchesWall && clearance >= bestPlacement.clearance)) {
              bestPlacement = { ...candidateRect, rot: orient.rot, clearance };
              if (touchesWall) break;
            }
          }
          if (bestPlacement && pad === PHYSICS_RULES.minPassClearanceCm) break;
        }
      }
    }

    if (!bestPlacement) {
      oversizedItemIds.push(item.id);
      collisions.push(`"${item.name}" (${item.widthCm}×${item.depthCm} cm) no cabe sin bloquear puerta o muebles.`);
      placedItems.push({
        ...item,
        xCm: 0,
        yCm: 0,
        rotationDeg: 0,
        fitStatus: "conflict",
        fitNote: `Colisión física: excede espacio libre en ${widthCm}×${lengthCm} cm`,
      });
      continue;
    }

    placedRects.push({
      id: item.id,
      rect: { x: bestPlacement.x, y: bestPlacement.y, w: bestPlacement.w, h: bestPlacement.h },
    });

    let fitStatus: FitStatus = "ok";
    let fitNote = `Paso libre ≥ ${bestPlacement.clearance} cm`;
    if (placedRects.length > 1 && bestPlacement.clearance < PHYSICS_RULES.tightPassClearanceCm) {
      fitStatus = "conflict";
      fitNote = `Paso insuficiente (${bestPlacement.clearance} cm < ${PHYSICS_RULES.tightPassClearanceCm} cm)`;
      collisions.push(`"${item.name}" deja paso de ${bestPlacement.clearance} cm.`);
      oversizedItemIds.push(item.id);
    } else if (placedRects.length > 1 && bestPlacement.clearance < PHYSICS_RULES.minPassClearanceCm) {
      fitStatus = "tight";
      fitNote = `Paso justo (${bestPlacement.clearance} cm)`;
      warnings.push(`"${item.name}" queda con paso justo de ${bestPlacement.clearance} cm.`);
    }

    placedItems.push({
      ...item,
      xCm: bestPlacement.x,
      yCm: bestPlacement.y,
      rotationDeg: bestPlacement.rot,
      fitStatus,
      fitNote,
    });
  }

  const minClearanceCm =
    placedRects.length <= 1
      ? Math.min(widthCm, lengthCm)
      : Math.min(
          ...placedItems.map((i) => {
            const match = i.fitNote.match(/(\d+)\s*cm/);
            return match ? Number(match[1]) : PHYSICS_RULES.minPassClearanceCm;
          }),
        );

  const status: FitStatus =
    collisions.length > 0 ? "conflict" : warnings.length > 0 ? "tight" : "ok";

  const summary =
    status === "ok"
      ? `${placedItems.length}/${placedItems.length} piezas encajan · paso mínimo ${minClearanceCm} cm`
      : status === "tight"
        ? `Encaja justo (${warnings.length} alerta) · paso mínimo ${minClearanceCm} cm`
        : `${collisions.length} conflicto(s) físico(s) detectado(s)`;

  return {
    items: placedItems,
    physics: {
      status,
      minClearanceCm,
      collisions,
      warnings,
      summary,
    },
    oversizedItemIds,
  };
}
```

- [ ] **Step 4: Ejecutar tests del motor físico y verificar que pasen**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova\apps\api; bun test src/modules/spaces/physics.test.ts`
Expected: `2 pass, 0 fail`.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/spaces/physics.ts apps/api/src/modules/spaces/physics.test.ts
git commit -m "feat(api): add deterministic 2D room physics engine with TDD tests"
```

---

### Task 5 (Sesión S2 · Parte 1): Providers AI, Tool Tavily y 4 Agentes en `apps/api`

**Files:**
- Modify: `apps/api/src/ai/provider.ts`
- Create: `apps/api/src/ai/tools/tavilySearch.ts`
- Create: `apps/api/src/modules/spaces/agents.ts`

**Interfaces:**
- Consumes: `AI_MODELS`, `COUNTRIES`, schemas from `@deskathon/shared`
- Produces:
  - `classifyIterationWithSystem1(params)` → `{ route, viable, warning, latencyMs, reason }`
  - `analyzeSpacePhotos(params)` → `SpatialAnalysisData`
  - `searchFurnitureForBudget(params)` → `FurnitureCandidate[]`
  - `generateAfterRoomImage(params)` → `string | null` (data URL PNG/JPEG)
  - `buildWeekendPlan(params)` → `WeekendStep[]`

- [ ] **Step 1: Actualizar `apps/api/src/ai/provider.ts` con helpers para System 1, Visión, Razonamiento e Imagen**

```ts
import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { AI_MODELS } from "@deskathon/shared";
import { gateway } from "ai";

export function getFastModel() {
  if (process.env.GROQ_API_KEY) {
    return groq(AI_MODELS.groqFast);
  }
  return google(AI_MODELS.googleVision);
}

export function getReasoningModel() {
  if (process.env.GROQ_API_KEY) {
    return groq(AI_MODELS.groqReasoning);
  }
  return google(AI_MODELS.googleVision);
}

export function getVisionModel() {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return google(AI_MODELS.googleVision);
  }
  return gateway(`google/${AI_MODELS.googleVision}`);
}

export function getSystem1Model() {
  if (process.env.AI_GATEWAY_API_KEY) {
    return gateway(AI_MODELS.system1Gateway);
  }
  return getFastModel();
}

export function getImageEditModel() {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return google(AI_MODELS.googleImageEdit);
  }
  return gateway(`google/${AI_MODELS.googleImageEdit}`);
}

export function getActiveModelName() {
  return process.env.GROQ_API_KEY ? AI_MODELS.groqFast : AI_MODELS.googleVision;
}
```

- [ ] **Step 2: Crear `apps/api/src/ai/tools/tavilySearch.ts`**

```ts
import { COUNTRIES, type CountryCode } from "@deskathon/shared";

export interface TavilyProductHit {
  title: string;
  url: string;
  content: string;
  storeName: string;
}

export async function searchStoreProducts(params: {
  query: string;
  country: CountryCode;
  maxResults?: number;
}): Promise<TavilyProductHit[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return [];

  const countryCfg = COUNTRIES[params.country];
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query: `${params.query} precio ${countryCfg.code === "PE" ? "Peru soles" : "Mexico MXN"}`,
      include_domains: [...countryCfg.storeDomains],
      search_depth: "basic",
      max_results: params.maxResults ?? 4,
    }),
  });

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };

  return (data.results ?? [])
    .filter((r): r is { title: string; url: string; content: string } => Boolean(r.title && r.url))
    .map((r) => {
      let storeName = "Tienda web";
      try {
        storeName = new URL(r.url).hostname.replace(/^www\./, "");
      } catch {
        // Keep default store label if URL parsing fails
      }
      return {
        title: r.title,
        url: r.url,
        content: r.content ?? "",
        storeName,
      };
    });
}
```

- [ ] **Step 3: Crear `apps/api/src/modules/spaces/agents.ts` (los 4 agentes + System 1 con fallback seguro)**

```ts
import type { SpatialAnalysisData, WeekendStep } from "@deskathon/db";
import {
  COUNTRIES,
  type CountryCode,
  type IterationRoute,
  type KeptItem,
  type PlacedFurniture,
  iterationRouteSchema,
} from "@deskathon/shared";
import { Output, generateText } from "ai";
import { z } from "zod";
import {
  getFastModel,
  getImageEditModel,
  getReasoningModel,
  getSystem1Model,
  getVisionModel,
} from "../../ai/provider";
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
  widthCm: number;
  lengthCm: number;
  budgetAmount: number;
  instruction: string;
  keptCount: number;
}): Promise<{
  viable: boolean;
  route: IterationRoute;
  warning: string;
  reason: string;
  latencyMs: number;
}> {
  const started = performance.now();
  const prompt = [
    `Room: ${params.widthCm}x${params.lengthCm} cm, budget: ${params.budgetAmount}, kept items: ${params.keptCount}.`,
    `Mode: ${params.isIteration ? "iteration" : "initial"}. Instruction: "${params.instruction}".`,
    "Decide if physically viable and select route: re_search_item (single item swap), re_layout (dimension/arrangement tweak), re_render (visual tweak), or full_pipeline (initial or major style/room overhaul).",
  ].join("\n");

  try {
    const res = await generateText({
      model: getSystem1Model(),
      output: Output.object({ schema: system1DecisionSchema }),
      prompt,
    });
    return {
      ...res.output,
      route: params.isIteration ? res.output.route : "full_pipeline",
      latencyMs: Math.round(performance.now() - started),
    };
  } catch {
    const fallback = await generateText({
      model: getFastModel(),
      output: Output.object({ schema: system1DecisionSchema }),
      prompt,
    });
    return {
      ...fallback.output,
      route: params.isIteration ? fallback.output.route : "full_pipeline",
      latencyMs: Math.round(performance.now() - started),
    };
  }
}

const spatialSchema = z.object({
  estimatedWidthCm: z.number().int().min(180).max(1200),
  estimatedLengthCm: z.number().int().min(180).max(1200),
  naturalLightDirection: z.string(),
  existingFeatures: z.array(z.string()).max(6),
  recommendedZones: z.array(z.string()).max(4),
});

export async function runSpatialVisionAgent(params: {
  photos: string[];
  goal: string;
  widthCm?: number | null;
  lengthCm?: number | null;
}): Promise<SpatialAnalysisData> {
  const content: Array<{ type: "text"; text: string } | { type: "image"; image: string }> = [
    {
      type: "text",
      text: `Analiza estas fotos del espacio para el objetivo: "${params.goal}". ${
        params.widthCm && params.lengthCm
          ? `El usuario midió exactamente ${params.widthCm}x${params.lengthCm} cm.`
          : "Estima ancho y largo realistas en centímetros desde las proporciones de la foto."
      } Identifica luz natural, elementos fijos existentes y zonas funcionales recomendadas.`,
    },
    ...params.photos.slice(0, 3).map((img) => ({ type: "image" as const, image: img })),
  ];

  const res = await generateText({
    model: getVisionModel(),
    output: Output.object({ schema: spatialSchema }),
    messages: [{ role: "user", content }],
  });

  return {
    ...res.output,
    estimatedWidthCm: params.widthCm ?? res.output.estimatedWidthCm,
    estimatedLengthCm: params.lengthCm ?? res.output.estimatedLengthCm,
  };
}

const plannedNeedSchema = z.object({
  items: z
    .array(
      z.object({
        category: z.string(),
        searchQuery: z.string(),
        maxWidthCm: z.number().int().min(30).max(300),
        maxDepthCm: z.number().int().min(25).max(220),
        targetBudgetShare: z.number().min(0.05).max(0.6),
      }),
    )
    .min(2)
    .max(5),
});

const extractedProductSchema = z.object({
  name: z.string(),
  widthCm: z.number().int().min(25).max(300),
  depthCm: z.number().int().min(20).max(220),
  dimensionsVerified: z.boolean(),
  price: z.number().int().min(20),
  selectedUrl: z.string().nullable(),
  storeName: z.string().nullable(),
});

export async function runProductFinderAgent(params: {
  goal: string;
  style: string;
  country: CountryCode;
  budgetAmount: number;
  widthCm: number;
  lengthCm: number;
  keptItems: KeptItem[];
  compactInstruction?: string;
}): Promise<FurnitureCandidate[]> {
  const countryCfg = COUNTRIES[params.country];

  const planRes = await generateText({
    model: getReasoningModel(),
    output: Output.object({ schema: plannedNeedSchema }),
    prompt: [
      `Planifica de 3 a 4 muebles/elementos clave para: "${params.goal}", estilo "${params.style}".`,
      `Habitación: ${params.widthCm}x${params.lengthCm} cm. Presupuesto máximo total: ${countryCfg.symbol} ${params.budgetAmount} (${countryCfg.currency}).`,
      `Muebles que el usuario YA conserva (NO repetir): ${params.keptItems.map((k) => `${k.name} (${k.widthCm}x${k.depthCm}cm)`).join(", ") || "ninguno"}.`,
      params.compactInstruction ? `Restricción adicional obligatoria: ${params.compactInstruction}` : "",
    ].join("\n"),
  });

  const candidates: FurnitureCandidate[] = params.keptItems.map((k) => ({
    id: k.id,
    category: k.category,
    name: k.name,
    isKept: true,
    widthCm: k.widthCm,
    depthCm: k.depthCm,
    dimensionsVerified: true,
    price: 0,
    currency: countryCfg.currency,
    storeName: "Ya lo tienes",
    sourceUrl: null,
  }));

  const searchResults = await Promise.all(
    planRes.output.items.map(async (need, idx) => {
      const hits = await searchStoreProducts({
        query: `${need.searchQuery} ${need.maxWidthCm}cm`,
        country: params.country,
        maxResults: 4,
      });
      const maxItemBudget = Math.round(params.budgetAmount * need.targetBudgetShare);
      const validUrls = new Set(hits.map((h) => h.url));

      const picked = await generateText({
        model: getFastModel(),
        output: Output.object({ schema: extractedProductSchema }),
        prompt: [
          `Elige o estima el mejor producto para "${need.category}" estilo "${params.style}".`,
          `Debe medir máximo ${need.maxWidthCm}x${need.maxDepthCm} cm y costar máximo ${countryCfg.symbol} ${maxItemBudget}.`,
          hits.length > 0
            ? `Resultados reales encontrados:\n${hits
                .map((h, i) => `[${i + 1}] ${h.title} | ${h.url} | ${h.content.slice(0, 220)}`)
                .join("\n")}\nREGLA ESTRICTA: selectedUrl solo puede ser exactamente una URL de la lista anterior o null si ninguna calza.`
            : "No hubo resultados web; pon selectedUrl: null, storeName: null y dimensionsVerified: false.",
        ].join("\n"),
      });

      const safeUrl =
        picked.output.selectedUrl && validUrls.has(picked.output.selectedUrl)
          ? picked.output.selectedUrl
          : null;

      return {
        id: `new-${idx + 1}`,
        category: need.category,
        name: picked.output.name,
        isKept: false,
        widthCm: Math.min(picked.output.widthCm, need.maxWidthCm),
        depthCm: Math.min(picked.output.depthCm, need.maxDepthCm),
        dimensionsVerified: safeUrl ? picked.output.dimensionsVerified : false,
        price: picked.output.price,
        currency: countryCfg.currency,
        storeName: safeUrl ? picked.output.storeName : "Referencia estimada",
        sourceUrl: safeUrl,
      } satisfies FurnitureCandidate;
    }),
  );

  return [...candidates, ...searchResults];
}

export async function runVisualRedesignAgent(params: {
  primaryPhoto: string;
  style: string;
  goal: string;
  items: PlacedFurniture[];
}): Promise<string | null> {
  const itemList = params.items.map((i) => `${i.name} (${i.widthCm}x${i.depthCm}cm)`).join(", ");
  const prompt = [
    "Redesign this exact room photo into a calm, realistic architectural interior.",
    "STRICT: Keep the exact walls, ceiling, window position, door frame, floor perspective and camera angle from the input image.",
    `Style: ${params.style}. Purpose: ${params.goal}.`,
    `Include naturally arranged furniture matching these proportions: ${itemList}.`,
    "Photorealistic daylight, tidy cables, zero text overlays, no watermarks.",
  ].join(" ");

  try {
    const res = await generateText({
      model: getImageEditModel(),
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image", image: params.primaryPhoto },
          ],
        },
      ],
      abortSignal: AbortSignal.timeout(28_000),
    });

    const imageFile = res.files?.find((f) => f.mediaType.startsWith("image/"));
    if (!imageFile) return null;
    return `data:${imageFile.mediaType};base64,${imageFile.base64}`;
  } catch {
    return null;
  }
}

const weekendPlanSchema = z.object({
  steps: z
    .array(
      z.object({
        order: z.number().int().min(1),
        title: z.string(),
        detail: z.string(),
        estimatedMinutes: z.number().int().min(10).max(240),
      }),
    )
    .min(3)
    .max(6),
});

export async function runWeekendPlanAgent(params: {
  goal: string;
  style: string;
  items: PlacedFurniture[];
}): Promise<WeekendStep[]> {
  const res = await generateText({
    model: getFastModel(),
    output: Output.object({ schema: weekendPlanSchema }),
    prompt: `Crea un plan de armado de fin de semana en 4 pasos claros para "${params.goal}" (${params.style}) con estos muebles: ${params.items.map((i) => i.name).join(", ")}.`,
  });
  return res.output.steps;
}
```

- [ ] **Step 4: Verificar typecheck en `@deskathon/api`**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova; bun --filter @deskathon/api typecheck`
Expected: `Exited with code 0`

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ai/provider.ts apps/api/src/ai/tools/tavilySearch.ts apps/api/src/modules/spaces/agents.ts
git commit -m "feat(api): add System 1 router, Tavily search, spatial vision, and image agents"
```

---

### Task 6 (Sesión S2 · Parte 2): Servicio Orquestador, Demos 1-Clic e Iteración Selectiva

**Files:**
- Create: `apps/api/src/modules/spaces/demos.ts`
- Create: `apps/api/src/modules/spaces/service.ts`

**Interfaces:**
- Consumes: `@deskathon/db`, `physics.ts`, `agents.ts`
- Produces: `listPublicDemos()`, `getPublicSpaceBySlug(slug)`, `createSpaceProject(userId, input)`, `listUserSpaces(userId)`, `getUserSpace(userId, projectId)`, `runSpacePipeline(params)`, `iterateSpacePipeline(params)`, `swapSingleItem(params)`

- [ ] **Step 1: Crear `apps/api/src/modules/spaces/demos.ts` con 2 espacios demo realistas precargados (Lima & CDMX)**

```ts
import type { FloorplanData } from "@deskathon/shared";
import type { SpatialAnalysisData, WeekendStep } from "@deskathon/db";

export interface DemoSpaceFixture {
  slug: string;
  title: string;
  subtitle: string;
  goal: string;
  style: string;
  country: "PE" | "MX";
  currency: "PEN" | "MXN";
  budgetAmount: number;
  totalCost: number;
  beforeImage: string;
  afterImage: string;
  system1: { route: string; latencyMs: number; reason: string };
  spatial: SpatialAnalysisData;
  floorplan: FloorplanData;
  weekendPlan: WeekendStep[];
}

export const DEMO_SPACES: DemoSpaceFixture[] = [
  {
    slug: "demo-dormitorio-lima",
    title: "Dormitorio + Estudio Compacto",
    subtitle: "Lima · 2.80 × 3.40 m · S/ 1,400",
    goal: "Dormitorio luminoso con zona para estudiar sin tapar la ventana",
    style: "Nórdico Cálido",
    country: "PE",
    currency: "PEN",
    budgetAmount: 1400,
    totalCost: 1187,
    beforeImage:
      "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1200&q=80",
    afterImage:
      "https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=1200&q=80",
    system1: {
      route: "full_pipeline",
      latencyMs: 318,
      reason: "Cama conservada de 140×190 cm deja zona norte libre de 140×150 cm; escritorio compacto ≤110 cm viable.",
    },
    spatial: {
      estimatedWidthCm: 280,
      estimatedLengthCm: 340,
      naturalLightDirection: "Ventana principal en muro norte (luz de mañana)",
      existingFeatures: ["Piso laminado claro", "Ventana amplia norte", "Puerta sur de 85 cm"],
      recommendedZones: ["Zona descanso junto a muro oeste", "Zona estudio junto a luz natural norte"],
    },
    floorplan: {
      widthCm: 280,
      lengthCm: 340,
      openings: [
        { id: "d1", kind: "door", wall: "south", offsetCm: 175, widthCm: 85 },
        { id: "w1", kind: "window", wall: "north", offsetCm: 70, widthCm: 140 },
      ],
      items: [
        {
          id: "kept-bed",
          category: "cama",
          name: "Cama 2 plazas (conservada)",
          isKept: true,
          widthCm: 140,
          depthCm: 190,
          dimensionsVerified: true,
          price: 0,
          currency: "PEN",
          storeName: "Ya lo tienes",
          sourceUrl: null,
          xCm: 0,
          yCm: 140,
          rotationDeg: 0,
          fitStatus: "ok",
          fitNote: "Paso libre ≥ 75 cm",
        },
        {
          id: "new-desk",
          category: "escritorio",
          name: "Escritorio Melamina Roble 110×55 cm",
          isKept: false,
          widthCm: 110,
          depthCm: 55,
          dimensionsVerified: true,
          price: 429,
          currency: "PEN",
          storeName: "sodimac.com.pe",
          sourceUrl: "https://www.sodimac.com.pe",
          xCm: 165,
          yCm: 10,
          rotationDeg: 0,
          fitStatus: "ok",
          fitNote: "Paso libre ≥ 85 cm",
        },
        {
          id: "new-chair",
          category: "silla",
          name: "Silla Ergonómica Malla Gris",
          isKept: false,
          widthCm: 60,
          depthCm: 60,
          dimensionsVerified: true,
          price: 369,
          currency: "PEN",
          storeName: "promart.pe",
          sourceUrl: "https://www.promart.pe",
          xCm: 190,
          yCm: 75,
          rotationDeg: 0,
          fitStatus: "ok",
          fitNote: "Paso libre ≥ 72 cm",
        },
        {
          id: "new-shelf",
          category: "almacenaje",
          name: "Estante Vertical 5 Niveles 60×35 cm",
          isKept: false,
          widthCm: 60,
          depthCm: 35,
          dimensionsVerified: true,
          price: 389,
          currency: "PEN",
          storeName: "falabella.com.pe",
          sourceUrl: "https://www.falabella.com.pe",
          xCm: 10,
          yCm: 10,
          rotationDeg: 0,
          fitStatus: "ok",
          fitNote: "Paso libre ≥ 90 cm",
        },
      ],
      physics: {
        status: "ok",
        minClearanceCm: 72,
        collisions: [],
        warnings: [],
        summary: "4/4 piezas encajan · paso mínimo 72 cm",
      },
    },
    weekendPlan: [
      { order: 1, title: "Despejar muro norte y pintar retoques", detail: "Retira objetos junto a la ventana para aprovechar la luz natural en el escritorio.", estimatedMinutes: 60 },
      { order: 2, title: "Ubicar cama conservada en esquina oeste", detail: "Alinea la cabecera dejando 75 cm libres hacia la puerta sur.", estimatedMinutes: 30 },
      { order: 3, title: "Armar escritorio compacto y estante vertical", detail: "Arma primero el estante de 60×35 cm en esquina noroeste y luego el escritorio.", estimatedMinutes: 90 },
      { order: 4, title: "Ordenar cables y colocar iluminación cálida", detail: "Pasa cables por canaleta adhesiva bajo el tablero y suma lámpara cálida 2700K.", estimatedMinutes: 35 },
    ],
  },
  {
    slug: "demo-home-office-cdmx",
    title: "Home Office en Recámara Estrecha",
    subtitle: "CDMX · 2.40 × 3.10 m · $6,500 MXN",
    goal: "Setup limpio para videollamadas con buen fondo y paso cómodo",
    style: "Setup Limpio",
    country: "MX",
    currency: "MXN",
    budgetAmount: 6500,
    totalCost: 5890,
    beforeImage:
      "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80",
    afterImage:
      "https://images.unsplash.com/photo-1593062096033-9a26b09da705?auto=format&fit=crop&w=1200&q=80",
    system1: {
      route: "full_pipeline",
      latencyMs: 294,
      reason: "Ancho estrecho de 240 cm requiere escritorio fondo ≤50 cm para conservar paso mínimo de 55 cm.",
    },
    spatial: {
      estimatedWidthCm: 240,
      estimatedLengthCm: 310,
      naturalLightDirection: "Ventana lateral este; iluminación frontal recomendada para cámara",
      existingFeatures: ["Muro largo oeste ideal para escritorio", "Puerta norte de 80 cm"],
      recommendedZones: ["Estación de trabajo en muro oeste", "Repisa flotante trasera para fondo limpio"],
    },
    floorplan: {
      widthCm: 240,
      lengthCm: 310,
      openings: [
        { id: "d1", kind: "door", wall: "north", offsetCm: 145, widthCm: 80 },
        { id: "w1", kind: "window", wall: "east", offsetCm: 90, widthCm: 110 },
      ],
      items: [
        {
          id: "new-desk",
          category: "escritorio",
          name: "Escritorio Estrecho 120×50 cm Blanco/Madera",
          isKept: false,
          widthCm: 120,
          depthCm: 50,
          dimensionsVerified: true,
          price: 2690,
          currency: "MXN",
          storeName: "ikea.com/mx",
          sourceUrl: "https://www.ikea.com/mx/es/",
          xCm: 0,
          yCm: 110,
          rotationDeg: 0,
          fitStatus: "tight",
          fitNote: "Paso justo (56 cm)",
        },
        {
          id: "new-chair",
          category: "silla",
          name: "Silla Compacta Sin Descansabrazos Fijos",
          isKept: false,
          widthCm: 56,
          depthCm: 56,
          dimensionsVerified: true,
          price: 2150,
          currency: "MXN",
          storeName: "mercadolibre.com.mx",
          sourceUrl: "https://www.mercadolibre.com.mx",
          xCm: 60,
          yCm: 140,
          rotationDeg: 0,
          fitStatus: "tight",
          fitNote: "Paso justo (56 cm)",
        },
        {
          id: "new-cabinet",
          category: "almacenaje",
          name: "Cajonera Angosta 36×50 cm con Ruedas",
          isKept: false,
          widthCm: 36,
          depthCm: 50,
          dimensionsVerified: true,
          price: 1050,
          currency: "MXN",
          storeName: "homedepot.com.mx",
          sourceUrl: "https://www.homedepot.com.mx",
          xCm: 0,
          yCm: 245,
          rotationDeg: 0,
          fitStatus: "ok",
          fitNote: "Paso libre ≥ 74 cm",
        },
      ],
      physics: {
        status: "tight",
        minClearanceCm: 56,
        collisions: [],
        warnings: ["Zona frente al escritorio queda con paso justo de 56 cm; evita sillas muy profundas."],
        summary: "Encaja justo (1 alerta) · paso mínimo 56 cm",
      },
    },
    weekendPlan: [
      { order: 1, title: "Medir y marcar muro oeste", detail: "Marca los 120 cm del escritorio dejando libre el abatimiento de la puerta norte.", estimatedMinutes: 25 },
      { order: 2, title: "Armar escritorio de fondo angosto (50 cm)", detail: "Fija bandeja ocultacables debajo antes de acercarlo al muro.", estimatedMinutes: 60 },
      { order: 3, title: "Instalar luz frontal suave", detail: "Coloca lámpara de escritorio orientada hacia el muro para evitar sombras en cámara.", estimatedMinutes: 25 },
    ],
  },
];
```

- [ ] **Step 2: Crear `apps/api/src/modules/spaces/service.ts` con orquestación SSE, guardado en Neon e iteración selectiva**

```ts
import {
  and,
  desc,
  eq,
  getDb,
  spaceItems,
  spaceIterations,
  spaceProjects,
  type SpaceProject,
} from "@deskathon/db";
import {
  COUNTRIES,
  type AgentProgressEvent,
  type CountryCode,
  type CreateSpaceProjectInput,
  type IterateSpaceInput,
  type PlacedFurniture,
} from "@deskathon/shared";
import {
  runProductFinderAgent,
  runSpatialVisionAgent,
  runSystem1Precheck,
  runVisualRedesignAgent,
  runWeekendPlanAgent,
} from "./agents";
import { DEMO_SPACES } from "./demos";
import { solveRoomLayout, type FurnitureCandidate } from "./physics";

function makeSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || "espacio"}-${suffix}`;
}

export function listPublicDemos() {
  return DEMO_SPACES;
}

export async function getPublicSpaceBySlug(slug: string) {
  const demo = DEMO_SPACES.find((d) => d.slug === slug);
  if (demo) {
    return { kind: "demo" as const, data: demo };
  }

  const db = getDb();
  const [project] = await db.select().from(spaceProjects).where(eq(spaceProjects.slug, slug));
  if (!project) return null;

  const [latest] = await db
    .select()
    .from(spaceIterations)
    .where(eq(spaceIterations.projectId, project.id))
    .orderBy(desc(spaceIterations.version))
    .limit(1);

  if (!latest) return null;

  const items = await db
    .select()
    .from(spaceItems)
    .where(eq(spaceItems.iterationId, latest.id));

  return { kind: "project" as const, project, iteration: latest, items };
}

export async function createSpaceProject(userId: string, input: CreateSpaceProjectInput) {
  const db = getDb();
  const countryCfg = COUNTRIES[input.country];
  const [created] = await db
    .insert(spaceProjects)
    .values({
      userId,
      slug: makeSlug(input.title),
      title: input.title,
      goal: input.goal,
      style: input.style,
      country: input.country,
      currency: countryCfg.currency,
      budgetAmount: input.budgetAmount,
      widthCm: input.estimateFromPhoto ? null : (input.widthCm ?? null),
      lengthCm: input.estimateFromPhoto ? null : (input.lengthCm ?? null),
      heightCm: input.heightCm ?? null,
      estimateFromPhoto: input.estimateFromPhoto,
      openingsJson: input.openings,
      keptItemsJson: input.keptItems,
      photosJson: input.photos,
    })
    .returning();

  return created;
}

export async function listUserSpaces(userId: string) {
  const db = getDb();
  return db
    .select()
    .from(spaceProjects)
    .where(eq(spaceProjects.userId, userId))
    .orderBy(desc(spaceProjects.updatedAt));
}

export async function getUserSpaceDetail(userId: string, projectId: string) {
  const db = getDb();
  const [project] = await db
    .select()
    .from(spaceProjects)
    .where(and(eq(spaceProjects.id, projectId), eq(spaceProjects.userId, userId)));
  if (!project) return null;

  const iterations = await db
    .select()
    .from(spaceIterations)
    .where(eq(spaceIterations.projectId, project.id))
    .orderBy(desc(spaceIterations.version));

  const latest = iterations[0] ?? null;
  const items = latest
    ? await db.select().from(spaceItems).where(eq(spaceItems.iterationId, latest.id))
    : [];

  return { project, iterations, latestIteration: latest, items };
}

export async function executeSpacePipeline(params: {
  userId: string;
  projectId: string;
  iterationInput?: IterateSpaceInput;
  emit: (event: AgentProgressEvent) => void;
}) {
  const db = getDb();
  const detail = await getUserSpaceDetail(params.userId, params.projectId);
  if (!detail) {
    throw new Error("Proyecto no encontrado");
  }

  let project: SpaceProject = detail.project;
  const prevIteration = detail.latestIteration;
  const isIteration = Boolean(prevIteration && params.iterationInput);

  if (params.iterationInput) {
    const patch = params.iterationInput;
    const [updated] = await db
      .update(spaceProjects)
      .set({
        widthCm: patch.widthCm ?? project.widthCm,
        lengthCm: patch.lengthCm ?? project.lengthCm,
        budgetAmount: patch.budgetAmount ?? project.budgetAmount,
        style: patch.style ?? project.style,
        keptItemsJson: patch.keptItems ?? project.keptItemsJson,
        openingsJson: patch.openings ?? project.openingsJson,
        updatedAt: new Date(),
      })
      .where(eq(spaceProjects.id, project.id))
      .returning();
    if (updated) project = updated;
  }

  const activeW = project.widthCm ?? 300;
  const activeL = project.lengthCm ?? 360;
  const instruction = params.iterationInput?.instruction ?? project.goal;

  // Step 1: System 1 Precheck & Routing
  params.emit({
    step: "system1",
    status: "running",
    summary: "Evaluando viabilidad física y ruta óptima de agentes...",
  });

  const s1 = await runSystem1Precheck({
    isIteration,
    widthCm: activeW,
    lengthCm: activeL,
    budgetAmount: project.budgetAmount,
    instruction,
    keptCount: project.keptItemsJson.length,
  });

  const route = params.iterationInput?.forceRoute ?? s1.route;
  params.emit({
    step: "system1",
    status: s1.viable ? "done" : "warning",
    summary: `${s1.reason} (ruta: ${route})`,
    latencyMs: s1.latencyMs,
  });

  // Step 2: Spatial Vision (skip if selective iteration already has spatial analysis & same room)
  let spatial = prevIteration?.spatialAnalysisJson ?? null;
  if (!spatial || route === "full_pipeline") {
    params.emit({
      step: "spatial",
      status: "running",
      summary: "Analizando luz natural, paredes y proporciones en tus fotos...",
    });
    const t0 = performance.now();
    spatial = await runSpatialVisionAgent({
      photos: project.photosJson,
      goal: project.goal,
      widthCm: project.widthCm,
      lengthCm: project.lengthCm,
    });
    params.emit({
      step: "spatial",
      status: "done",
      summary: `Espacio ${spatial.estimatedWidthCm}×${spatial.estimatedLengthCm} cm · ${spatial.naturalLightDirection}`,
      latencyMs: Math.round(performance.now() - t0),
    });
  } else {
    params.emit({
      step: "spatial",
      status: "done",
      summary: `Reutilizando geometría base (${spatial.estimatedWidthCm}×${spatial.estimatedLengthCm} cm)`,
    });
  }

  const roomWidthCm = project.widthCm ?? spatial.estimatedWidthCm;
  const roomLengthCm = project.lengthCm ?? spatial.estimatedLengthCm;

  // Step 3 & 4: Product Search + Deterministic 2D Physics (up to 1 compact retry on collision)
  let candidates: FurnitureCandidate[] = detail.items.map((item) => ({
    id: item.id,
    category: item.category,
    name: item.name,
    isKept: item.isKept,
    widthCm: item.widthCm,
    depthCm: item.depthCm,
    dimensionsVerified: item.dimensionsVerified,
    price: item.price,
    currency: (item.currency === "MXN" ? "MXN" : "PEN") as "PEN" | "MXN",
    storeName: item.storeName,
    sourceUrl: item.sourceUrl,
  }));

  if (candidates.length === 0 || route === "full_pipeline" || route === "re_search_item") {
    params.emit({
      step: "search",
      status: "running",
      summary: "Buscando muebles reales compatibles con tus medidas y presupuesto...",
    });
    const t0 = performance.now();
    candidates = await runProductFinderAgent({
      goal: project.goal,
      style: project.style,
      country: (project.country === "MX" ? "MX" : "PE") as CountryCode,
      budgetAmount: project.budgetAmount,
      widthCm: roomWidthCm,
      lengthCm: roomLengthCm,
      keptItems: project.keptItemsJson,
      compactInstruction: isIteration ? instruction : undefined,
    });
    params.emit({
      step: "search",
      status: "done",
      summary: `${candidates.length} piezas seleccionadas dentro de presupuesto`,
      latencyMs: Math.round(performance.now() - t0),
    });
  }

  params.emit({
    step: "physics",
    status: "running",
    summary: "Calculando plano 2D, colisiones y holguras de paso...",
  });
  const tPhys = performance.now();
  let layout = solveRoomLayout({
    widthCm: roomWidthCm,
    lengthCm: roomLengthCm,
    openings: project.openingsJson,
    candidates,
  });

  // Auto-retry once with compact constraint if new items caused collision
  if (layout.oversizedItemIds.length > 0 && route !== "re_layout") {
    const compactCandidates = await runProductFinderAgent({
      goal: project.goal,
      style: project.style,
      country: (project.country === "MX" ? "MX" : "PE") as CountryCode,
      budgetAmount: project.budgetAmount,
      widthCm: roomWidthCm,
      lengthCm: roomLengthCm,
      keptItems: project.keptItemsJson,
      compactInstruction: `Las piezas anteriores chocaban en ${roomWidthCm}×${roomLengthCm} cm. Usa muebles más angostos y compactos (máximo 100×50 cm para escritorio).`,
    });
    layout = solveRoomLayout({
      widthCm: roomWidthCm,
      lengthCm: roomLengthCm,
      openings: project.openingsJson,
      candidates: compactCandidates,
    });
  }

  params.emit({
    step: "physics",
    status: layout.physics.status === "conflict" ? "warning" : "done",
    summary: layout.physics.summary,
    latencyMs: Math.round(performance.now() - tPhys),
  });

  // Step 5: Visual Redesign Render
  let afterImageData = prevIteration?.afterImageData ?? null;
  if (!afterImageData || route === "full_pipeline" || route === "re_render") {
    params.emit({
      step: "visual",
      status: "running",
      summary: "Generando rediseño visual Antes/Después respetando tu espacio...",
    });
    const tVis = performance.now();
    const generated = await runVisualRedesignAgent({
      primaryPhoto: project.photosJson[0] ?? "",
      style: project.style,
      goal: project.goal,
      items: layout.items,
    });
    if (generated) afterImageData = generated;
    params.emit({
      step: "visual",
      status: generated ? "done" : "warning",
      summary: generated
        ? "Render visual completado manteniendo paredes y aberturas"
        : "Render visual no disponible; plano 2D y lista de compras listos",
      latencyMs: Math.round(performance.now() - tVis),
    });
  }

  const weekendPlan =
    prevIteration?.weekendPlanJson.length && route === "re_layout"
      ? prevIteration.weekendPlanJson
      : await runWeekendPlanAgent({
          goal: project.goal,
          style: project.style,
          items: layout.items,
        });

  const totalCost = layout.items.reduce((sum, item) => sum + item.price, 0);
  const nextVersion = (prevIteration?.version ?? 0) + 1;

  const [savedIteration] = await db
    .insert(spaceIterations)
    .values({
      projectId: project.id,
      version: nextVersion,
      triggerAction: isIteration ? "iterate" : "initial",
      instruction,
      system1Route: route,
      system1LatencyMs: s1.latencyMs,
      system1Reason: s1.reason,
      spatialAnalysisJson: spatial,
      physicalChecksJson: layout.physics,
      afterImageData,
      totalCost,
      weekendPlanJson: weekendPlan,
      status: afterImageData ? "completed" : "partial",
    })
    .returning();

  if (layout.items.length > 0 && savedIteration) {
    await db.insert(spaceItems).values(
      layout.items.map((item: PlacedFurniture) => ({
        iterationId: savedIteration.id,
        category: item.category,
        name: item.name,
        isKept: item.isKept,
        widthCm: item.widthCm,
        depthCm: item.depthCm,
        dimensionsVerified: item.dimensionsVerified,
        price: item.price,
        currency: item.currency,
        storeName: item.storeName,
        sourceUrl: item.sourceUrl,
        xCm: item.xCm,
        yCm: item.yCm,
        rotationDeg: item.rotationDeg,
        fitStatus: item.fitStatus,
        fitNote: item.fitNote,
      })),
    );
  }

  params.emit({
    step: "complete",
    status: "done",
    summary: `Versión v${nextVersion} terminada`,
    iterationId: savedIteration?.id,
  });

  return savedIteration;
}
```

- [ ] **Step 3: Verificar typecheck de `@deskathon/api`**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova; bun --filter @deskathon/api typecheck`
Expected: `Exited with code 0`

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/spaces/demos.ts apps/api/src/modules/spaces/service.ts
git commit -m "feat(api): add demo spaces and SSE multi-agent orchestration service"
```

---

### Task 7 (Sesión S2 · Parte 3): Rutas ElysiaJS de `/spaces` y Registro en `apps/api`

**Files:**
- Create: `apps/api/src/modules/spaces/routes.ts`
- Modify: `apps/api/src/index.ts`

**Interfaces:**
- Produces: Rutas públicas (`GET /spaces/demos`, `GET /spaces/public/:slug`) y autenticadas (`GET /spaces`, `POST /spaces`, `GET /spaces/:id`, `POST /spaces/:id/run`, `POST /spaces/:id/iterate`).

- [ ] **Step 1: Crear `apps/api/src/modules/spaces/routes.ts`**

```ts
import { createSpaceProjectSchema, iterateSpaceSchema, type AgentProgressEvent } from "@deskathon/shared";
import { Elysia, t } from "elysia";
import { authPlugin } from "../../plugins/auth";
import {
  createSpaceProject,
  executeSpacePipeline,
  getPublicSpaceBySlug,
  getUserSpaceDetail,
  listPublicDemos,
  listUserSpaces,
} from "./service";

function createSseResponse(
  executor: (emit: (event: AgentProgressEvent) => void) => Promise<void>,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: AgentProgressEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        await executor(emit);
      } catch (err) {
        emit({
          step: "error",
          status: "error",
          summary: err instanceof Error ? err.message : "Error inesperado en el pipeline",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

export const spacesRoutes = new Elysia({ prefix: "/spaces" })
  .get("/demos", () => listPublicDemos())
  .get(
    "/public/:slug",
    async ({ params, set }) => {
      const result = await getPublicSpaceBySlug(params.slug);
      if (!result) {
        set.status = 404;
        return { error: "Espacio no encontrado" };
      }
      return result;
    },
    { params: t.Object({ slug: t.String() }) },
  )
  .use(authPlugin)
  .get("/", ({ userId }) => listUserSpaces(userId))
  .post(
    "/",
    ({ userId, body }) => createSpaceProject(userId, body),
    { body: createSpaceProjectSchema },
  )
  .get(
    "/:id",
    async ({ userId, params, set }) => {
      const detail = await getUserSpaceDetail(userId, params.id);
      if (!detail) {
        set.status = 404;
        return { error: "Proyecto no encontrado" };
      }
      return detail;
    },
    { params: t.Object({ id: t.String() }) },
  )
  .post(
    "/:id/run",
    ({ userId, params }) =>
      createSseResponse(async (emit) => {
        await executeSpacePipeline({ userId, projectId: params.id, emit });
      }),
    { params: t.Object({ id: t.String() }) },
  )
  .post(
    "/:id/iterate",
    ({ userId, params, body }) =>
      createSseResponse(async (emit) => {
        await executeSpacePipeline({
          userId,
          projectId: params.id,
          iterationInput: body,
          emit,
        });
      }),
    {
      params: t.Object({ id: t.String() }),
      body: iterateSpaceSchema,
    },
  );
```

- [ ] **Step 2: Registrar `spacesRoutes` en `apps/api/src/index.ts`**

```ts
import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { aiRoutes } from "./modules/ai/routes";
import { spacesRoutes } from "./modules/spaces/routes";
import { workspacesRoutes } from "./modules/workspaces/routes";

const port = Number(process.env.PORT ?? 3001);
const corsOrigin = process.env.CORS_ORIGIN ?? "http://localhost:3000";

export const app = new Elysia()
  .use(
    cors({
      origin: corsOrigin.split(",").map((origin) => origin.trim()),
      credentials: true,
    }),
  )
  .get("/health", () => ({
    ok: true,
    service: "kovaspace-api",
    timestamp: new Date().toISOString(),
  }))
  .use(workspacesRoutes)
  .use(aiRoutes)
  .use(spacesRoutes)
  .listen(port);

export type App = typeof app;

console.log(`Elysia API running at http://localhost:${port}`);
```

- [ ] **Step 3: Verificar typecheck completo del monorepo**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova; bun run typecheck`
Expected: 4/4 paquetes con código `0`.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/spaces/routes.ts apps/api/src/index.ts
git commit -m "feat(api): expose KovaSpace public, CRUD, and SSE pipeline routes"
```

---

### Task 8 (Sesión S3 · Parte 1): Sistema Visual Minimalista en `apps/web` (`layout.tsx` + `globals.css`)

**Files:**
- Modify: `apps/web/src/app/layout.tsx`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**
- Produces: Tokens CSS `--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--ink-primary`, `--ink-secondary`, `--border-hairline`, `--accent-primary`, fuentes `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`), y reglas `@media print`.

- [ ] **Step 1: Actualizar `apps/web/src/app/layout.tsx` con `next/font/google` (`Plus_Jakarta_Sans` y `JetBrains_Mono`)**

```tsx
import { ClerkProvider } from "@clerk/nextjs";
import { APP_NAME } from "@deskathon/shared";
import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: `${APP_NAME} · Rediseña tu espacio con medidas reales`,
  description:
    "Sube una foto de tu cuarto u oficina, agrega medidas y presupuesto, y recibe rediseño visual, plano 2D sin colisiones y lista real de muebles.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="es" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
        <body className="min-h-screen bg-[var(--bg-canvas)] font-sans text-[var(--ink-primary)] antialiased">
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
```

- [ ] **Step 2: Actualizar `apps/web/src/app/globals.css` con la paleta arquitectónica cálida y `@media print`**

```css
@import "tailwindcss";

:root {
  --bg-canvas: #f9f8f5;
  --bg-surface: #ffffff;
  --bg-subtle: #f2f0eb;
  --ink-primary: #181715;
  --ink-secondary: #6b6862;
  --ink-muted: #9e9a92;
  --border-hairline: #e4e1da;
  --border-strong: #ccc7bd;
  --accent-primary: #244a5a;
  --accent-hover: #1b3845;
  --accent-soft: #eaf0f2;

  --check-pass: #1f6b45;
  --check-pass-bg: #eaf5ee;
  --check-pass-border: #bfe2cc;

  --check-tight: #9a5b13;
  --check-tight-bg: #fdf4e6;
  --check-tight-border: #f1d4a6;

  --check-conflict: #a62c2b;
  --check-conflict-bg: #fbeceb;
  --check-conflict-border: #ecc2c0;
}

@theme inline {
  --font-sans: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-mono), ui-monospace, monospace;
}

.font-metric {
  font-family: var(--font-mono), ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
}

@media print {
  body {
    background: #ffffff !important;
  }
  .no-print {
    display: none !important;
  }
}
```

- [ ] **Step 3: Verificar typecheck de `@deskathon/web`**

Run: `Set-Location C:\Users\alexr\Videos\Me\webadas\deska-kova; bun --filter @deskathon/web typecheck`
Expected: `Exited with code 0`

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/layout.tsx apps/web/src/app/globals.css
git commit -m "feat(web): apply warm architectural alabaster design system and tabular fonts"
```

---

### Task 9 (Sesión S3 · Parte 2): Landing Minimalista + Entrada Quick/Exact + Live Stepper

**Files:**
- Modify: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/components/spaces/QuickInputForm.tsx`
- Create: `apps/web/src/components/spaces/ExactMeasuresDrawer.tsx`
- Create: `apps/web/src/components/spaces/AgentStepper.tsx`

**Interfaces:**
- Consumes: `SPACE_STYLES`, `COUNTRIES`, `CreateSpaceProjectInput`, `AgentProgressEvent` from `@deskathon/shared`, `api` from `@/lib/api`
- Produces:
  - `/` con Hero limpio + 2 demos en 1 clic hacia `/p/demo-dormitorio-lima` y `/p/demo-home-office-cdmx`.
  - `QuickInputForm`: subida de 1–3 fotos (compresión ligera en canvas a max 1200px JPEG), medidas rápidas (`widthCm`, `lengthCm`, o `estimateFromPhoto`), estilo visual, país/moneda, presupuesto y botón `+ Medidas exactas`.
  - `ExactMeasuresDrawer`: panel lateral `380px` para `heightCm`, puerta/ventana (`wall`, `widthCm`, `offsetCm`) y muebles conservados (`keptItems`).
  - `AgentStepper`: stepper lineal de 5 hitos SSE + panel colapsable *"Telemetría System 1 (`liquid/d1.2`)"*.

- [ ] **Step 1: Diseñar e implementar `apps/web/src/app/page.tsx`** (hero editorial claro, cero relleno, tira de Demos en 1 Clic con foto real y medidas en `font-metric`, CTA único hacia `/workspace`).
- [ ] **Step 2: Implementar `QuickInputForm.tsx` con helper de redimensionado de fotos en navegador (`<= 1024px`) para payloads rápidos a Vision/Image Edit.**
- [ ] **Step 3: Implementar `ExactMeasuresDrawer.tsx` (380px, inputs `font-metric`, agregar/quitar aberturas y muebles que ya tienes).**
- [ ] **Step 4: Implementar `AgentStepper.tsx` (hitos `system1`, `spatial`, `search`, `physics`, `visual`, sin chat ni emojis infantiles, con badge de latencia en ms).**
- [ ] **Step 5: Verificar `bun --filter @deskathon/web typecheck` y Commit.**

```bash
git add apps/web/src/app/page.tsx apps/web/src/components/spaces/QuickInputForm.tsx apps/web/src/components/spaces/ExactMeasuresDrawer.tsx apps/web/src/components/spaces/AgentStepper.tsx
git commit -m "feat(web): build minimalist landing, 2-tier space input, and live agent stepper"
```

---

### Task 10 (Sesión S4): Estudio de Resultados — Slider Antes/Después, Plano 2D SVG, Compras e Iteración

**Files:**
- Create: `apps/web/src/components/spaces/BeforeAfterSlider.tsx`
- Create: `apps/web/src/components/spaces/FloorplanSvg.tsx`
- Create: `apps/web/src/components/spaces/ShoppingListPanel.tsx`
- Create: `apps/web/src/components/spaces/IterationDock.tsx`
- Create: `apps/web/src/components/spaces/SpaceResultView.tsx`
- Create: `apps/web/src/components/spaces/SpaceStudio.tsx`
- Create: `apps/web/src/app/p/[slug]/page.tsx`
- Modify: `apps/web/src/app/workspace/page.tsx`

**Interfaces:**
- Consumes: `FloorplanData`, `PlacedFurniture`, `IterateSpaceInput`, `createAuthedApi`
- Produces:
  - `BeforeAfterSlider`: drag pointer fluido + etiquetas `Original` / `Propuesta`.
  - `FloorplanSvg`: SVG a escala real con retícula sutil `#F2F0EB`, muros `#181715`, arco de puerta, ventana, rectángulos de muebles con dimensiones en `font-metric`, resaltado bidireccional `hoveredItemId` sincronizado con `ShoppingListPanel`.
  - `ShoppingListPanel`: barra de presupuesto total, cards con enlace verificado o badge `"Referencia estimada"`, badge físico (`Encaja`, `Paso justo`, `Colisión`) y acción `"Más compacto"` (dispara iteración `re_search_item`).
  - `IterationDock`: dock flotante inferior (chips de variación rápida, ajuste inline de ancho/largo/presupuesto, selector de versiones `v1 · v2...`, botón `Imprimir / PDF` y copiar link `/p/[slug]`).
  - `/p/[slug]`: página pública sin login para probar los 2 demos o cualquier proyecto compartido.

- [ ] **Step 1: Implementar `BeforeAfterSlider.tsx` y `FloorplanSvg.tsx` (sincronizados vía `hoveredItemId`).**
- [ ] **Step 2: Implementar `ShoppingListPanel.tsx` y `IterationDock.tsx` (sin caja de chat; controles directos).**
- [ ] **Step 3: Ensamblar `SpaceResultView.tsx` (layout 62% / 38% en desktop, tabs limpios en móvil) y conectar `SpaceStudio.tsx` + `/workspace/page.tsx` + `/p/[slug]/page.tsx`.**
- [ ] **Step 4: Verificar `bun run typecheck` y `bun --filter @deskathon/web build`.**
- [ ] **Step 5: Commit.**

```bash
git add apps/web/src/components/spaces apps/web/src/app/p apps/web/src/app/workspace/page.tsx
git commit -m "feat(web): complete KovaSpace results studio, 2D SVG floorplan, and public viewer"
```

---

### Task 11 (Sesión S5): Pruebas E2E con Fotos Reales, Pulido UI y Deploy en Railway

- [ ] **Step 1: Probar flujo completo local con 2 fotos reales** (habitación pequeña + oficina) verificando:
  - Pre-check System 1 (`liquid/d1.2`) y latencia real
  - Visión + Tavily con URLs reales
  - Motor Físico 2D (`bun test`) + Plano SVG sin solapamientos
  - Render Antes/Después manteniendo ventana/pared
  - Iteración selectiva cambiando ancho o pidiendo escritorio más angosto
  - Link público `/p/[slug]` y vista `@media print`
- [ ] **Step 2: Configurar variables de entorno en Railway (`@deskathon/api` y `@deskathon/web`) y desplegar ambos servicios con `railway.json` + `Dockerfile`.**
- [ ] **Step 3: Verificar healthcheck `/health`, flujo completo en producción y correr `bun run typecheck` + `bun test`.**

---

### Task 12 (Sesión S6): Video Demo (≤ 3 min) y Entrega Final

- [ ] **Step 1: Grabar video ≤ 2:45 min mostrando:**
  - 0:00–0:20: Problema ("las apps de IA inventan muebles que no caben ni existen; KovaSpace valida medidas reales, busca precios reales y entrega el plan completo").
  - 0:20–1:15: Demo en vivo subiendo foto real + medidas exactas + mueble conservado → ver los 5 agentes corriendo en vivo.
  - 1:15–2:10: Slider Antes/Después + Plano 2D SVG interactivo + Lista de compras real + iteración rápida cambiando una medida con System 1 (`liquid/d1.2`).
  - 2:10–2:45: Link público compartido + plan de fin de semana imprimible + arquitectura en GitHub.
- [ ] **Step 2: Actualizar `README.md` de `deska-kova` con capturas, arquitectura y guía rápida.**
- [ ] **Step 3: Enviar entrega oficial antes del sábado 12 · 1:00 p. m. Perú (12:00 p. m. México).**
