import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { AI_MODELS } from "@deskathon/shared";
import { APICallError, gateway, generateText, type LanguageModel } from "ai";

// A synthetic 128×128 PNG with a blue square on a white background.
const testImage = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAGcSURBVHhe7dIxEYBAAAPBt4YcZKMEegxskduZNKnvvJl2/ke2FMC4AhhXAOMKYFwBjCuAcQUwrgDGFcC4AhhXAOMKYFwBjCuAcQUwrgDGFcC4AhhXAOMKYFwBjCuAcQUwrgDGFcC4AhhXAOMKYFwBjCuAcTyA636mpxUAnlYAeFoB4GkFgKcVAJ5WAHhaAeBpBYCnFQCeVgB4WgHgaQWApxUAnlYAeFoB4GkFgKcVAJ5WAHhaAeBpBYCnFQCeVgB4WgHgaQWApxUAnlYAeFoB4GkFgKcVAJ5WAHhaAeBpBYCnFQCeVgB4WgHgaQWApxUAnlYAeFoB4GkFgKcVAJ5WAHhaAeBpBYCnFQCeVgB4WgHgaQWApxUAnlYAeFoB4Gk8gFgFMK4AxhXAuAIYVwDjCmBcAYwrgHEFMK4AxhXAuAIYVwDjCmBcAYwrgHEFMK4AxhXAuAIYVwDjCmBcAYwrgHEFMK4AxhXAuAIYVwDjCmBcAYz7AEru7YrLw82tAAAAAElFTkSuQmCC",
  "base64",
);

class CheckFailure extends Error {}

async function check(
  name: string,
  envName: string,
  run: (key: string, signal: AbortSignal) => Promise<string>,
) {
  const key = process.env[envName]?.trim();
  if (!key || key.endsWith("replace_me")) {
    console.log(`SKIP ${name}: configure ${envName}`);
    return;
  }

  const start = performance.now();
  const signal = AbortSignal.timeout(30_000);
  try {
    const result = await run(key, signal);
    console.log(`OK ${name} (${Math.round(performance.now() - start)} ms): ${result}`);
  } catch (error) {
    let detail = "request failed";
    if (signal.aborted) detail = "request timed out";
    else if (error instanceof CheckFailure) detail = error.message;
    else if (APICallError.isInstance(error) && error.statusCode) detail = `HTTP ${error.statusCode}`;
    console.error(`FAIL ${name} (${Math.round(performance.now() - start)} ms): ${detail}`);
    process.exitCode = 1;
  }
}

async function checkText(
  model: LanguageModel,
  prompt: string,
  expected: RegExp,
  abortSignal: AbortSignal,
): Promise<string> {
  const { text } = await generateText({ model, prompt, maxRetries: 0, abortSignal });
  const answer = text.trim();
  if (!expected.test(answer)) throw new CheckFailure("unexpected text response");
  return answer;
}

await check("Groq", "GROQ_API_KEY", (_, signal) =>
  checkText(groq(AI_MODELS.groqFast), "Reply with only OK.", /^OK[.!]?$/i, signal),
);

await check("System 1 via AI Gateway", "AI_GATEWAY_API_KEY", (_, signal) =>
  checkText(
    gateway(AI_MODELS.system1Gateway),
    "Room 300x400cm with bed 140x190cm and desk 120x60cm. Reply only VIABLE or IMPOSSIBLE.",
    /^(VIABLE|IMPOSSIBLE)[.!]?$/i,
    signal,
  ),
);

const image = { type: "image", image: testImage, mediaType: "image/png" } as const;

await check("Gemini Vision", "GOOGLE_GENERATIVE_AI_API_KEY", async (_, abortSignal) => {
  const { text } = await generateText({
    model: google(AI_MODELS.googleVision),
    messages: [{
      role: "user",
      content: [image, { type: "text", text: "What color is the square? Reply only with the color in English." }],
    }],
    maxRetries: 0,
    abortSignal,
  });
  if (!/\bblue\b/i.test(text)) throw new CheckFailure("the model did not identify the blue square");
  return "identified the blue square";
});

await check("Gemini Image Edit", "GOOGLE_GENERATIVE_AI_API_KEY", async (_, abortSignal) => {
  const { files } = await generateText({
    model: google(AI_MODELS.googleImageEdit),
    messages: [{
      role: "user",
      content: [image, { type: "text", text: "Change the blue square to red. Return the edited image." }],
    }],
    providerOptions: { google: { responseModalities: ["IMAGE"] } },
    maxRetries: 0,
    abortSignal,
  });
  const edited = files.find((file) => file.mediaType.startsWith("image/") && file.uint8Array.length > 0);
  if (!edited) throw new CheckFailure("no edited image was returned");
  return `${edited.mediaType}, ${edited.uint8Array.length} bytes`;
});

await check("Tavily Search", "TAVILY_API_KEY", async (key, signal) => {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: "escritorio minimalista 120cm precio Peru Sodimac", max_results: 3 }),
    signal,
  });
  if (!response.ok) throw new CheckFailure(`HTTP ${response.status}`);
  const data = (await response.json()) as { results?: unknown };
  if (!Array.isArray(data?.results)) throw new CheckFailure("response is missing the results array");
  return `${data.results.length} results`;
});
