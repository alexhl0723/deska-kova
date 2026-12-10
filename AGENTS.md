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
