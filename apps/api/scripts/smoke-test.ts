import { deflateSync } from "node:zlib";
import { groq } from "@ai-sdk/groq";
import { AI_MODELS } from "@deskathon/shared";
import { z } from "zod";
import { APICallError, experimental_decide, gateway, generateImage, generateText, Output, type LanguageModel } from "ai";

function createSolidPng(size: number, rgb: [number, number, number]): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 4, "ascii");
    out.set(data, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < 8 + data.length; i++) crc = crcTable[(crc ^ out[i]!) & 0xff]! ^ (crc >>> 8);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(size * (1 + size * 3));
  for (let y = 0; y < size; y++) {
    const row = y * (1 + size * 3);
    for (let x = 0; x < size; x++) {
      const px = row + 1 + x * 3;
      raw[px] = rgb[0];
      raw[px + 1] = rgb[1];
      raw[px + 2] = rgb[2];
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const testImage = createSolidPng(256, [30, 100, 220]);
const redImage = createSolidPng(256, [220, 40, 30]);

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
    else if (error instanceof Error && error.message) detail = error.message;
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

await check("System 1 (liquid/d1.2 via AI Gateway)", "AI_GATEWAY_API_KEY", async (_, abortSignal) => {
  const { answers } = await experimental_decide({
    model: gateway.decision(AI_MODELS.system1Gateway),
    state: "Room 300x400cm with bed 140x190cm and desk 120x60cm.",
    questions: {
      viable: { type: "boolean", instructions: "True if bed and desk fit physically in the room." },
    },
    abortSignal,
    maxRetries: 0,
  });
  const prob = answers.viable.type === "boolean" ? answers.viable.probability : 0;
  return `viable=${Math.round(prob * 100)}%`;
});

const image = { type: "file", data: testImage, mediaType: "image/png" } as const;

await check("Gemini Vision (via AI Gateway)", "AI_GATEWAY_API_KEY", async (_, abortSignal) => {
  const { text } = await generateText({
    model: gateway(`google/${AI_MODELS.googleVision}`),
    messages: [{
      role: "user",
      content: [image, { type: "text", text: "What color is the image? Reply only with the color in English." }],
    }],
    maxRetries: 0,
    abortSignal,
  });
  if (!/\bblue\b/i.test(text)) throw new CheckFailure(`unexpected color: ${text}`);
  return "identified blue";
});

await check("Flux Kontext Image Edit (via AI Gateway)", "AI_GATEWAY_API_KEY", async (_, abortSignal) => {
  const { images } = await generateImage({
    model: gateway.image(AI_MODELS.gatewayImageEdit),
    prompt: {
      text: "Change the blue background to warm wood texture. Return the edited image.",
      images: [testImage],
    },
    maxRetries: 0,
    abortSignal,
  });
  const edited = images.find((file) => file.mediaType.startsWith("image/") && file.uint8Array.length > 0);
  if (!edited) throw new CheckFailure("no edited image was returned");
  return `${edited.mediaType}, ${edited.uint8Array.length} bytes`;
});

await check("Flux 2 Pro multi-reference (2 images via AI Gateway)", "AI_GATEWAY_API_KEY", async (_, abortSignal) => {
  const { default: sharp } = await import("sharp");
  const { images, warnings } = await generateImage({
    model: gateway.image(AI_MODELS.gatewayImageEdit),
    prompt: {
      text: "Image 1 is the canvas to edit. Image 2 is only a color reference. Repaint all of image 1 with the exact flat color of image 2. Keep the size of image 1.",
      images: [testImage, redImage],
    },
    maxRetries: 0,
    abortSignal,
  });
  const edited = images[0];
  if (!edited) throw new CheckFailure("no edited image was returned");
  const stats = await sharp(Buffer.from(edited.uint8Array)).stats();
  const [r, , b] = stats.channels.map((channel) => channel.mean);
  if (!(r! - b! > 40)) throw new CheckFailure(`image 2 was not used (R mean ${r?.toFixed(0)}, B mean ${b?.toFixed(0)}); warnings: ${JSON.stringify(warnings)}`);
  return `R mean ${r!.toFixed(0)} > B mean ${b!.toFixed(0)}; warnings: ${JSON.stringify(warnings)}`;
});

await check("Flux 2 Pro provider options", "AI_GATEWAY_API_KEY", async (_, abortSignal) => {
  const { images, warnings } = await generateImage({
    model: gateway.image(AI_MODELS.gatewayImageEdit),
    prompt: { text: "Change the blue background to warm wood texture. Return the edited image.", images: [testImage] },
    providerOptions: { blackForestLabs: { promptUpsampling: false } },
    maxRetries: 0,
    abortSignal,
  });
  if (!images[0]) throw new CheckFailure("no edited image was returned");
  return `warnings: ${JSON.stringify(warnings)}`;
});

await check("Gemini review latency", "AI_GATEWAY_API_KEY", async (_, abortSignal) => {
  const started = performance.now();
  const { output } = await generateText({
    model: gateway(`google/${AI_MODELS.googleVision}`),
    output: Output.object({ schema: z.object({ same: z.boolean() }) }),
    messages: [{
      role: "user",
      content: [
        { type: "text", text: "Are these two images the same color? Answer in the schema." },
        image,
        { type: "file", data: redImage, mediaType: "image/png" },
      ],
    }],
    providerOptions: { google: { thinkingConfig: { thinkingBudget: 512 } } },
    maxRetries: 0,
    abortSignal,
  });
  const ms = Math.round(performance.now() - started);
  if (ms >= 12_000) throw new CheckFailure(`review took ${ms} ms (>= 12000)`);
  return `same=${output.same} in ${ms} ms`;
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
