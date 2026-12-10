import type { UIMessage } from "ai";
import { Elysia, t } from "elysia";
import { authPlugin } from "../../plugins/auth";
import { streamAssistantChat } from "./service";

export const aiRoutes = new Elysia({ prefix: "/ai" })
  .use(authPlugin)
  .post(
    "/chat",
    ({ body }) =>
      streamAssistantChat({
        messages: body.messages as UIMessage[],
        workspaceId: body.workspaceId,
      }),
    {
      body: t.Object({
        messages: t.Array(t.Any()),
        workspaceId: t.Optional(t.String()),
      }),
    },
  );
