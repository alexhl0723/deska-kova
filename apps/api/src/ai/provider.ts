import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { AI_MODELS } from "@deskathon/shared";
import { gateway } from "ai";

function getGoogleModel(model: string) {
  return process.env.AI_GATEWAY_API_KEY
    ? gateway(`google/${model}`)
    : google(model);
}

export function getGoogleFastModel() {
  return getGoogleModel(AI_MODELS.googleFast);
}

export function getGroqFastModel() {
  return process.env.GROQ_API_KEY ? groq(AI_MODELS.groqFast) : null;
}

export function getFastModel() {
  if (process.env.AI_GATEWAY_API_KEY) {
    return getGoogleFastModel();
  }
  return getGroqFastModel() ?? getGoogleFastModel();
}

export function getReasoningModel() {
  if (process.env.AI_GATEWAY_API_KEY) {
    return getGoogleFastModel();
  }
  if (process.env.GROQ_API_KEY) {
    return groq(AI_MODELS.groqReasoning);
  }
  return getGoogleFastModel();
}

export function getSystem1DecisionModel() {
  return process.env.AI_GATEWAY_API_KEY ? gateway.decision(AI_MODELS.system1Gateway) : null;
}

export function getVisionModel() {
  return getGoogleModel(AI_MODELS.googleVision);
}

/** Lighter vision model for quota or transient failures of the main one (verified: images + structured output). */
export function getVisionFallbackModel() {
  return getGoogleModel(AI_MODELS.googleVisionLite);
}

export function getGatewayImageModel() {
  return process.env.AI_GATEWAY_API_KEY ? gateway.image(AI_MODELS.gatewayImageEdit) : null;
}

export function getGatewayImageFallbackModel() {
  return process.env.AI_GATEWAY_API_KEY ? gateway.image(AI_MODELS.gatewayImageFallback) : null;
}

export function getImageEditModel() {
  return google(AI_MODELS.googleImageEdit);
}

export function getActiveModelName() {
  return process.env.AI_GATEWAY_API_KEY ? AI_MODELS.googleFast : AI_MODELS.groqFast;
}
