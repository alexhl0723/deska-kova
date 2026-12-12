import { createSpaceProjectSchema, iterateSpaceSchema, type AgentProgressEvent } from "@deskathon/shared";
import { Elysia, t } from "elysia";
import { z } from "zod";
import { authPlugin } from "../../plugins/auth";
import {
  createSpaceProject, deleteSpaceProject, executeSpacePipeline, getPublicSpaceBySlug,
  getUserSpaceDetail, listPublicDemos, listUserSpaces, SpacePipelineError, updateSpaceProject,
} from "./service";

const projectParams = t.Object({ id: t.String({ format: "uuid" }) });
const { country, estimateFromPhoto, openings, keptItems } = createSpaceProjectSchema.shape;
const updateSpaceSchema = createSpaceProjectSchema.omit({
  country: true, estimateFromPhoto: true, openings: true, keptItems: true,
}).partial().extend({
  country: country.removeDefault().optional(),
  estimateFromPhoto: estimateFromPhoto.removeDefault().optional(),
  openings: openings.removeDefault().optional(),
  keptItems: keptItems.removeDefault().optional(),
}).refine((patch) => Object.keys(patch).length > 0, "Envía al menos un campo para actualizar.");

function pipelineResponse(params: Omit<Parameters<typeof executeSpacePipeline>[0], "emit" | "signal">) {
  const encoder = new TextEncoder();
  const operation = new AbortController();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (message: string) => {
        if (!operation.signal.aborted) controller.enqueue(encoder.encode(message));
      };
      const emit = (event: AgentProgressEvent) => send(`data: ${JSON.stringify(event)}\n\n`);
      send(": conectado\n\n");
      heartbeat = setInterval(() => send(": ping\n\n"), 10_000);
      timeout = setTimeout(() => {
        emit({ step: "error", status: "error", summary: "El rediseño tardó demasiado en completarse." });
        operation.abort();
        clearInterval(heartbeat);
        controller.close();
      }, 240_000);
      void executeSpacePipeline({ ...params, emit, signal: operation.signal }).catch((error: unknown) => {
        if (operation.signal.aborted) return;
        if (!(error instanceof SpacePipelineError)) {
          // Provider and database errors can include photos, credentials, or query parameters.
          console.error("Space pipeline failed", error instanceof Error ? error.name : "UnknownError");
        }
        emit({
          step: "error",
          status: "error",
          summary: error instanceof SpacePipelineError ? error.message : "No se pudo completar el diseño. Vuelve a intentarlo.",
        });
      }).finally(() => {
        clearInterval(heartbeat);
        clearTimeout(timeout);
        if (!operation.signal.aborted) controller.close();
      });
    },
    cancel() {
      operation.abort();
      clearInterval(heartbeat);
      clearTimeout(timeout);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

const privateSpacesRoutes = new Elysia({ name: "private-spaces-routes" })
  .use(authPlugin)
  .get("/", ({ userId, query }) => listUserSpaces(userId, query.summary === "true"), {
    query: t.Object({ summary: t.Optional(t.Literal("true")) }),
  })
  .post("/", ({ userId, body }) => createSpaceProject(userId, body), { body: createSpaceProjectSchema })
  .get("/:id", async ({ userId, params, status }) =>
    (await getUserSpaceDetail(userId, params.id)) ?? status(404, { error: "Proyecto no encontrado" }),
    { params: projectParams },
  )
  .patch("/:id", async ({ userId, params, body, status }) =>
    (await updateSpaceProject(userId, params.id, body)) ?? status(404, { error: "Proyecto no encontrado" }),
    { params: projectParams, body: updateSpaceSchema },
  )
  .delete("/:id", async ({ userId, params, status }) =>
    (await deleteSpaceProject(userId, params.id)) ?? status(404, { error: "Proyecto no encontrado" }),
    { params: projectParams },
  )
  .post("/:id/run", ({ userId, params, request, server }) => {
    server?.timeout(request, 0);
    return pipelineResponse({ userId, projectId: params.id });
  },
    { params: projectParams },
  )
  .post("/:id/iterate", ({ userId, params, body, request, server }) => {
    server?.timeout(request, 0);
    return pipelineResponse({ userId, projectId: params.id, iterationInput: body });
  },
    { params: projectParams, body: iterateSpaceSchema },
  );

export const spacesRoutes = new Elysia({ name: "spaces-routes", prefix: "/spaces" })
  .get("/demos", () => listPublicDemos())
  .get("/public/:slug", async ({ params, status }) =>
    (await getPublicSpaceBySlug(params.slug)) ?? status(404, { error: "Espacio no encontrado" }),
  )
  .use(privateSpacesRoutes);
