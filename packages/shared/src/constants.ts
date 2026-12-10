export const APP_NAME = "Deskathon App";

export const MAX_PROMPT_LENGTH = 4000;

export const AI_MODELS = {
  groqFast: "openai/gpt-oss-20b",
  groqReasoning: "openai/gpt-oss-120b",
  groqTools: "qwen/qwen3.8-27b",
  googleFast: "gemini-2.5-flash",
} as const;
