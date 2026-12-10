import { createWorkspaceSchema } from "@deskathon/shared";
import { Elysia, t } from "elysia";
import { authPlugin } from "../../plugins/auth";
import {
  createUserWorkspace,
  getWorkspaceWithRuns,
  listUserWorkspaces,
} from "./service";

export const workspacesRoutes = new Elysia({ prefix: "/workspaces" })
  .use(authPlugin)
  .get("/", ({ userId }) => listUserWorkspaces(userId))
  .post(
    "/",
    ({ userId, body, status }) => {
      const parsed = createWorkspaceSchema.safeParse(body);
      if (!parsed.success) {
        return status(400, { error: parsed.error.issues[0]?.message ?? "Invalid payload" });
      }
      return createUserWorkspace(userId, parsed.data);
    },
    {
      body: t.Object({
        title: t.String(),
        description: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/:id",
    async ({ userId, params, status }) => {
      const data = await getWorkspaceWithRuns(userId, params.id);
      if (!data) {
        return status(404, { error: "Workspace not found" });
      }
      return data;
    },
    {
      params: t.Object({ id: t.String() }),
    },
  );
