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

function pipelineResponse(params: Omit<Parameters<typeof executeSpacePipeline>[0], "emit">) {
  const encoder = new TextEncoder();
  let cancelled = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (message: string) => {
        if (!cancelled) controller.enqueue(encoder.encode(message));
      };
      const emit = (event: AgentProgressEvent) => send(`data: ${JSON.stringify(event)}\n\n`);
      send(": conectado\n\n");
      heartbeat = setInterval(() => send(": ping\n\n"), 10_000);
      void executeSpacePipeline({ ...params, emit }).catch((error: unknown) => {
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
        if (!cancelled) controller.close();
      });
    },
    cancel() {
      cancelled = true;
      clearInterval(heartbeat);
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
  .get("/", ({ userId }) => listUserSpaces(userId))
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
  .post("/:id/run", ({ userId, params }) => pipelineResponse({ userId, projectId: params.id }),
    { params: projectParams },
  )
  .post("/:id/iterate", ({ userId, params, body }) =>
    pipelineResponse({ userId, projectId: params.id, iterationInput: body }),
    { params: projectParams, body: iterateSpaceSchema },
  );

export const spacesRoutes = new Elysia({ name: "spaces-routes", prefix: "/spaces" })
  .get("/demos", () => listPublicDemos())
  .get("/public/:slug", async ({ params, status }) =>
    (await getPublicSpaceBySlug(params.slug)) ?? status(404, { error: "Espacio no encontrado" }),
  )
  .use(privateSpacesRoutes);
