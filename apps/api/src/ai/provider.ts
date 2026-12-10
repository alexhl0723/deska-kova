import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { AI_MODELS } from "@deskathon/shared";

export function getFastModel() {
  if (process.env.GROQ_API_KEY) {
    return groq(AI_MODELS.groqFast);
  }
  return google(AI_MODELS.googleFast);
}

export function getReasoningModel() {
  if (process.env.GROQ_API_KEY) {
    return groq(AI_MODELS.groqReasoning);
  }
  return google(AI_MODELS.googleFast);
}

export function getActiveModelName() {
  return process.env.GROQ_API_KEY ? AI_MODELS.groqFast : AI_MODELS.googleFast;
}
