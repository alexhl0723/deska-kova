import { getDb, runs } from "@deskathon/db";
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { ASSISTANT_SYSTEM_PROMPT } from "../../ai/prompts/assistant";
import { getActiveModelName, getFastModel } from "../../ai/provider";
import { workspaceTools } from "../../ai/tools/workspaceTools";

export async function streamAssistantChat(params: {
  messages: UIMessage[];
  workspaceId?: string;
}) {
  const modelMessages = await convertToModelMessages(params.messages);
  const lastUserMessage = [...params.messages].reverse().find((m) => m.role === "user");
  const promptText =
    lastUserMessage?.parts
      .filter((part): part is Extract<typeof part, { type: "text" }> => part.type === "text")
      .map((part) => part.text)
      .join("\n") ?? "";

  const result = streamText({
    model: getFastModel(),
    system: ASSISTANT_SYSTEM_PROMPT,
    messages: modelMessages,
    tools: workspaceTools,
    stopWhen: stepCountIs(4),
    onFinish: async ({ text }) => {
      if (params.workspaceId && promptText && text) {
        await getDb().insert(runs).values({
          workspaceId: params.workspaceId,
          prompt: promptText,
          result: text,
          model: getActiveModelName(),
        });
      }
    },
  });

  return result.toUIMessageStreamResponse();
}
