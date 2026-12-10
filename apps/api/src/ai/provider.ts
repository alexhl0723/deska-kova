import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { AI_MODELS } from "@deskathon/shared";
import { gateway } from "ai";

function getGoogleModel(model: string) {
  return process.env.GOOGLE_GENERATIVE_AI_API_KEY || !process.env.AI_GATEWAY_API_KEY
    ? google(model)
    : gateway(`google/${model}`);
}

export function getFastModel() {
  if (process.env.GROQ_API_KEY) {
    return groq(AI_MODELS.groqFast);
  }
  return getGoogleModel(AI_MODELS.googleFast);
}

export function getReasoningModel() {
  if (process.env.GROQ_API_KEY) {
    return groq(AI_MODELS.groqReasoning);
  }
  return getGoogleModel(AI_MODELS.googleFast);
}

export function getSystem1Model() {
  return process.env.AI_GATEWAY_API_KEY ? gateway(AI_MODELS.system1Gateway) : getFastModel();
}

export function getVisionModel() {
  return getGoogleModel(AI_MODELS.googleVision);
}

export function getImageEditModel() {
  return getGoogleModel(AI_MODELS.googleImageEdit);
}

export function getActiveModelName() {
  return process.env.GROQ_API_KEY ? AI_MODELS.groqFast : AI_MODELS.googleFast;
}
