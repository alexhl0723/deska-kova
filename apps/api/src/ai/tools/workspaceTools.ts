import { tool } from "ai";
import { z } from "zod";

export const workspaceTools = {
  breakdownTask: tool({
    description:
      "Divide un objetivo o idea en subtareas accionables con prioridad y tiempo estimado.",
    inputSchema: z.object({
      goal: z.string().describe("Objetivo principal a desglosar"),
      maxSteps: z.number().int().min(2).max(8).default(4),
    }),
    execute: async ({ goal, maxSteps }) => {
      return {
        goal,
        suggestedStepCount: maxSteps,
        note: "Usa estas subtareas para estructurar la respuesta final al usuario.",
      };
    },
  }),
};
