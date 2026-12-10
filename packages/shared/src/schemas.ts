import { z } from "zod";
import { MAX_PROMPT_LENGTH } from "./constants";

export const createWorkspaceSchema = z.object({
  title: z.string().trim().min(2, "Mínimo 2 caracteres").max(80),
  description: z.string().trim().max(400).optional(),
});

export const aiAnalyzeSchema = z.object({
  workspaceId: z.string().uuid().optional(),
  prompt: z.string().trim().min(1, "Escribe un prompt").max(MAX_PROMPT_LENGTH),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type AiAnalyzeInput = z.infer<typeof aiAnalyzeSchema>;
