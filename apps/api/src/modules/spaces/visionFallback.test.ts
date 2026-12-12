import { describe, expect, it } from "bun:test";
import { shouldFallBack, withVisionFallback } from "./visionFallback";

const error = (props: Record<string, unknown>) => Object.assign(new Error("boom"), props);

describe("shouldFallBack", () => {
  it("falls back on quota, transient and unknown errors", () => {
    expect(shouldFallBack(error({ statusCode: 429 }))).toBe(true);
    expect(shouldFallBack(error({ statusCode: 503 }))).toBe(true);
    expect(shouldFallBack(error({ statusCode: 408 }))).toBe(true);
    expect(shouldFallBack(new Error("network down"))).toBe(true);
  });

  it("does not fall back on client errors, timeouts or aborts", () => {
    expect(shouldFallBack(error({ statusCode: 400 }))).toBe(false);
    expect(shouldFallBack(error({ statusCode: 401 }))).toBe(false);
    expect(shouldFallBack(error({ name: "TimeoutError" }))).toBe(false);
    expect(shouldFallBack(error({ name: "AbortError" }))).toBe(false);
  });
});

describe("withVisionFallback", () => {
  it("returns the primary result without touching the fallback", async () => {
    const calls: string[] = [];
    const result = await withVisionFallback(async (model) => { calls.push(model); return "ok"; }, { primary: "flash", fallback: "lite" });
    expect(result).toBe("ok");
    expect(calls).toEqual(["flash"]);
  });

  it("retries once with the fallback model after a 429", async () => {
    const calls: Array<[string, boolean]> = [];
    const result = await withVisionFallback(async (model, isFallback) => {
      calls.push([model, isFallback]);
      if (!isFallback) throw error({ statusCode: 429 });
      return "from-lite";
    }, { primary: "flash", fallback: "lite" });
    expect(result).toBe("from-lite");
    expect(calls).toEqual([["flash", false], ["lite", true]]);
  });

  it("rethrows the fallback error when both fail", async () => {
    const run = async (_model: string, isFallback: boolean) => { throw error({ statusCode: 429, message: isFallback ? "second" : "first" }); };
    await expect(withVisionFallback(run, { primary: "a", fallback: "b" })).rejects.toThrow("second");
  });

  it("does not fall back when the caller already aborted or the error is not transient", async () => {
    const controller = new AbortController();
    controller.abort();
    let calls = 0;
    await expect(withVisionFallback(async () => { calls++; throw error({ statusCode: 429 }); }, { primary: "a", fallback: "b" }, { signal: controller.signal })).rejects.toThrow();
    await expect(withVisionFallback(async () => { calls++; throw error({ statusCode: 400 }); }, { primary: "a", fallback: "b" })).rejects.toThrow();
    expect(calls).toBe(2);
  });

  it("has no fallback when none is configured", async () => {
    let calls = 0;
    await expect(withVisionFallback(async () => { calls++; throw error({ statusCode: 429 }); }, { primary: "a", fallback: null })).rejects.toThrow();
    expect(calls).toBe(1);
  });
});
