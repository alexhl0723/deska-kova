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
  .onAfterResponse(({ request, set }) => {
    const url = new URL(request.url);
    console.log(`[api] ${request.method} ${url.pathname} -> ${set.status ?? 200}`);
  })
  .get("/health", () => ({
    ok: true,
    service: "deskathon-api",
    timestamp: new Date().toISOString(),
  }))
  .use(workspacesRoutes)
  .use(aiRoutes)
  .use(spacesRoutes)
  .listen(port);

export type App = typeof app;

console.log(`Elysia API running at http://localhost:${port}`);
