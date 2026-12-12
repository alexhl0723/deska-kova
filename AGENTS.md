# AGENTS.md — Deskathon Monorepo

Monorepo en Bun Workspaces diseñado para desarrollo rápido en hackathon con **Next.js 16 + Clerk + ElysiaJS (Eden Treaty) + Drizzle ORM + Neon PostgreSQL + Vercel AI SDK**.

## Estructura

- `packages/db`: Esquema Drizzle y cliente Neon (`@deskathon/db`). Única fuente de verdad de la DB.
- `packages/shared`: Constantes y esquemas Zod compartidos (`@deskathon/shared`).
- `apps/api`: Backend ElysiaJS en Bun (`@deskathon/api`). Exporta `export type App = typeof app`.
- `apps/web`: Frontend Next.js 16 App Router + Tailwind v4 + Clerk (`@deskathon/web`).

## Comandos principales

```bash
bun install
bun run dev          # Levanta api (3001) y web (3000)
bun run typecheck    # Verifica tipos en todo el monorepo
bun run db:push      # Empuja cambios de packages/db directo a Neon (sin migraciones)
```

## Reglas para agentes IA (obligatorias)

1. **Tipado E2E con Eden Treaty:** Nunca escribas `fetch()` manual hacia el backend en `apps/web`. Usa siempre el cliente tipado en `apps/web/src/lib/api.ts` (`api` / `createAuthedApi(token)`).
2. **Módulos aislados por feature:** Todo feature nuevo en `apps/api/src/modules/<feature>/` lleva `routes.ts` y `service.ts`. Regístralo en `apps/api/src/index.ts`.
3. **Auth sin webhooks:** Clerk valida la sesión en `apps/web` (`proxy.ts`) y envía `Authorization: Bearer <token>` a `apps/api`. `apps/api/src/plugins/auth.ts` verifica el JWT con `@clerk/backend` y hace upsert lazy en `users` de Neon.
4. **IA en `apps/api/src/ai/`:** Modelos en `provider.ts`, prompts en `prompts/`, tools en `tools/`. Usa Vercel AI SDK (`streamText`, `generateText` con `Output.object()`, `tool({ inputSchema, execute })` — nunca `parameters`, `generateObject` ni `toDataStreamResponse`).
5. **UI moderna AI SDK:** En React usa `useChat` con `DefaultChatTransport`, `sendMessage({ text })`, `status`, y renderiza `message.parts` (no `message.content` ni `isLoading`).
6. **Verifica antes de cerrar:** Ejecuta `typecheck` después de editar múltiples paquetes.

## Pipeline de rediseño multivista (KovaSpace)

- **1 foto = 1 vista.** `space_projects.photos_json[i]` ↔ `space_iterations.after_images_json[photoIndex = i]` (máx. 3, `MAX_SPACE_PHOTOS`). `after_image_data` es solo la Vista 1 (compatibilidad con demos, historial y clientes antiguos); nunca guardes ahí la imagen de otra vista.
- **Nunca devuelvas un render sin validar.** Todo render pasa por `decideView` (`apps/api/src/modules/spaces/acceptance.ts`): checks deterministas (`imageChecks.ts`) + revisor Gemini. Las copias sin editar y los renders con puertas o ventanas tapadas se rechazan; está prohibido "aceptar por si acaso" cuando la revisión falla.
- **Prompts de imagen:** los elementos bloqueados van primero y en coordenadas de imagen (`spatialAnalysisJson.views[i].locked`); los muebles se describen por vista (`views.ts`). No pases al prompt de imagen instrucciones de búsqueda de productos, coordenadas de plano de aberturas ni `existingFeatures`.
- **Orientación:** la foto 0 define el norte. El LLM mide relativo a cada foto; la conversión al plano es determinista (`toPlanOpening`). No pidas al LLM que espeje coordenadas.
- **Tiempos (no cambies uno sin los demás):** SSE de la API 240 s (`routes.ts`), `STREAM_TIMEOUT_MS` web 255 s (`SpaceStudio.tsx`), cabeceras del proxy 30 s (`app/api/backend/[...path]/route.ts`), etapa visual 150 s, llamada a Flux 45 s y revisión 20 s (`VISUAL_BUDGET`).
- **Eden Treaty:** `afterImagesJson` y `spatialAnalysisJson.views` llegan tipados a `apps/web` vía `App`; el único mapeo manual permitido está en `apps/web/src/lib/spaceResult.ts`.
- **Privacidad:** no subas fotos reales de usuarios al repositorio, ni siquiera como fixtures. Los tests de imagen usan rásters sintéticos y `scripts/eval-views.ts` escribe fuera del repo.
- **BD:** solo cambios aditivos con default; aplícalos con `bun run db:push` y verifícalos con una consulta de solo lectura.
