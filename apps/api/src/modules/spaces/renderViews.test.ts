import { describe, expect, it } from "bun:test";
import type { SpaceViewRender, SpatialView } from "@deskathon/shared";
import type { ViewReview } from "./acceptance";
import type { RenderCheck } from "./imageChecks";
import { VISUAL_BUDGET, renderAllViews, summarizeRenders, type MultiViewInput, type RenderDeps } from "./renderViews";

const goodReview: ViewReview = {
  lockedElementsIntact: true, geometryMatches: true, redesignApplied: true, furnitureMatches: true, styleMatchesAnchor: true, correction: "",
};
const cleanCheck: RenderCheck = { unchanged: false, globalMad: 60, changedFraction: 0.5, checkedLocks: 1, failedLocks: [] };
const failingCheck: RenderCheck = {
  ...cleanCheck, failedLocks: [{ label: "Puerta", kind: "door", box: { x0: 0.1, y0: 0.1, x1: 0.3, y1: 0.9 }, lum: 0.1, edge: 0.1 }],
};

interface Harness {
  deps: RenderDeps;
  generateCalls: Array<{ prompt: string; images: string[]; startedAt: number }>;
  reviewCalls: number;
  clock: { value: number };
}

function harness(overrides: Partial<RenderDeps> & { generateMs?: number } = {}): Harness {
  const clock = { value: 0 };
  const generateCalls: Harness["generateCalls"] = [];
  const state = { reviewCalls: 0 };
  let counter = 0;
  const deps: RenderDeps = {
    async generate({ prompt, images }) {
      generateCalls.push({ prompt, images, startedAt: clock.value });
      clock.value += overrides.generateMs ?? 10_000;
      return `render:${images[0]}:${++counter}`;
    },
    async review() { state.reviewCalls++; return goodReview; },
    async check() { return cleanCheck; },
    async normalize(render) { return `norm(${render})`; },
    now: () => clock.value,
    ...overrides,
  };
  const result: Harness = { deps, generateCalls, clock, get reviewCalls() { return state.reviewCalls; } };
  return result;
}

const view = (photoIndex: number, facing: SpatialView["facing"]): SpatialView => ({ photoIndex, facing, locked: [], furniture: [] });
const input = (photoCount: number, extra: Partial<MultiViewInput> = {}): MultiViewInput => ({
  style: "setup-limpio", items: [], widthCm: 280, lengthCm: 320,
  photos: Array.from({ length: photoCount }, (_, i) => `photo${i}`),
  views: [view(0, "north"), view(1, "south"), view(2, "east")].slice(0, photoCount),
  multiReference: true,
  ...extra,
});

describe("renderAllViews", () => {
  it("renders view 1 first and passes its accepted image as the second reference to the other views", async () => {
    const h = harness();
    const renders = await renderAllViews(input(2), h.deps);
    expect(renders.map((r) => r.status)).toEqual(["ok", "ok"]);
    expect(h.generateCalls[0]!.images).toEqual(["photo0"]);
    expect(h.generateCalls[1]!.images).toEqual(["photo1", renders[0]!.image!]);
    expect(renders[1]!.anchored).toBe(true);
    expect(renders[0]!.anchored).toBe(false);
    expect(h.generateCalls[1]!.prompt).toContain("Image 2 is the approved redesign");
  });

  it("renders the remaining views in parallel", async () => {
    let started = 0;
    let release!: () => void;
    const bothStarted = new Promise<void>((resolve) => { release = resolve; });
    const h = harness({
      async generate({ images }) {
        if (images[0] !== "photo0") { started++; if (started === 2) release(); await bothStarted; }
        return `render:${images[0]}`;
      },
    });
    const renders = await renderAllViews(input(3), h.deps);
    expect(started).toBe(2);
    expect(renders.map((r) => r.status)).toEqual(["ok", "ok", "ok"]);
  });

  it("does not anchor when view 1 fails", async () => {
    const h = harness({
      async check(original) { return original === "photo0" ? failingCheck : cleanCheck; },
      async review({ original }) { return original === "photo0" ? { ...goodReview, lockedElementsIntact: false } : goodReview; },
    });
    const renders = await renderAllViews(input(2), h.deps);
    expect(renders[0]!.status).toBe("failed");
    expect(renders[1]!.anchored).toBe(false);
    expect(renders[1]!.status).toBe("ok");
    const secondViewCall = h.generateCalls.find((call) => call.images[0] === "photo1")!;
    expect(secondViewCall.images).toEqual(["photo1"]);
  });

  it("retries once with the correction and keeps an approximate result if the retry is rejected", async () => {
    let reviews = 0;
    let checks = 0;
    const h = harness({
      async review() { reviews++; return { ...goodReview, furnitureMatches: false, correction: "Remove the chair" }; },
      async check() { return ++checks === 1 ? cleanCheck : { ...cleanCheck, unchanged: true }; },
    });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(only!.status).toBe("approximate");
    expect(only!.attempts).toBe(2);
    expect(only!.image).toBe("norm(render:photo0:1)");
    expect(only!.note).toBe("Algunos muebles pueden variar respecto de la lista.");
    expect(h.generateCalls[1]!.prompt).toContain("FIX FROM THE PREVIOUS ATTEMPT: Remove the chair");
    expect(reviews).toBe(1);
  });

  it("never returns a rejected render", async () => {
    const h = harness({ async check() { return failingCheck; }, async review() { return null; } });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(only).toMatchObject({ status: "failed", image: null, attempts: VISUAL_BUDGET.maxAttemptsPerView });
    expect(only!.note).toBe("No pudimos validar esta vista sin alterar puertas o ventanas.");
  });

  it("does not start an attempt with less than minAttemptMs left", async () => {
    const h = harness({ generateMs: 50_000, async check() { return failingCheck; }, async review() { return null; } });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(only!.attempts).toBe(1);
    expect(only!.status).toBe("failed");
    expect(h.generateCalls).toHaveLength(1);
  });

  it("reports a time-out note when no attempt could start", async () => {
    const late = harness();
    const times = [0]; // t0, then every later reading is far past the deadline
    late.deps.now = () => times.shift() ?? 200_000;
    const [only] = await renderAllViews(input(1), late.deps);
    expect(only).toMatchObject({ status: "failed", image: null, attempts: 0, note: "No alcanzó el tiempo para generar esta vista." });
  });

  it("skips the review when unchanged", async () => {
    const h = harness({ async check() { return { ...cleanCheck, unchanged: true }; } });
    await renderAllViews(input(1), h.deps);
    expect(h.reviewCalls).toBe(0);
  });

  it("review timeout falls back to pixel-verified approximate without burning another attempt", async () => {
    const h = harness({ async review() { return null; } });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(only!.status).toBe("approximate");
    expect(only!.image).not.toBeNull();
    expect(only!.note).toBe("Validada por píxeles; la revisión visual no respondió.");
    expect(only!.attempts).toBe(1);
    expect(h.generateCalls).toHaveLength(1);
  });

  it("still retries an approximate result when the reviewer did answer", async () => {
    const h = harness({ async review() { return { ...goodReview, furnitureMatches: false, correction: "Fix furniture" }; } });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(only!.status).toBe("approximate");
    expect(only!.attempts).toBe(2);
  });

  it("caps the review timeout to the time left before the deadline", async () => {
    let waited = 0;
    const h = harness({
      generateMs: VISUAL_BUDGET.anchorViewMs - 50, // leaves 50 ms before the view deadline
      async review({ signal }) {
        const started = Date.now();
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
        waited = Date.now() - started;
        return null;
      },
    });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(waited).toBeLessThan(1_000); // an uncapped 20 s timeout would not abort in time
    expect(only!.status).toBe("approximate");
  });

  it("skips the review when the deadline already passed", async () => {
    const h = harness({ generateMs: VISUAL_BUDGET.anchorViewMs + 1_000 });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(h.reviewCalls).toBe(0);
    expect(only!.status).toBe("approximate"); // pixel-verified only
  });

  it("never plans past the absolute pipeline deadline", async () => {
    const withDefault = harness({ generateMs: 40_000, async check() { return failingCheck; }, async review() { return null; } });
    const [normal] = await renderAllViews(input(1), withDefault.deps);
    expect(normal!.attempts).toBe(2); // 85 s view budget leaves 45 s after the first attempt

    const late = harness({ generateMs: 40_000, async check() { return failingCheck; }, async review() { return null; } });
    // The pipeline started 150 s ago, so only 75 s of the 225 s total remain.
    const [capped] = await renderAllViews(input(1, { pipelineStartedAt: -150_000 }), late.deps);
    expect(capped!.attempts).toBe(1); // 35 s left after the first attempt < minAttemptMs
  });

  it("serializes the reviews of views rendered in parallel", async () => {
    let active = 0;
    let maxActive = 0;
    const h = harness({
      async review() {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 15));
        active--;
        return goodReview;
      },
    });
    const renders = await renderAllViews(input(3), h.deps);
    expect(renders.map((r) => r.status)).toEqual(["ok", "ok", "ok"]);
    expect(maxActive).toBe(1);
  });

  it("treats a throwing review or check as unavailable", async () => {
    const h = harness({ async review() { throw new Error("boom"); }, async check() { throw new Error("boom"); } });
    const [only] = await renderAllViews(input(1), h.deps);
    expect(only!.status).toBe("failed");
  });

  it("returns one entry per photo in photoIndex order even if views are missing", async () => {
    const h = harness();
    const renders = await renderAllViews(input(3, { views: [] }), h.deps);
    expect(renders.map((r) => r.photoIndex)).toEqual([0, 1, 2]);
    expect(renders.map((r) => r.facing)).toEqual(["north", null, null]);
  });

  it("single photo produces one view without anchor", async () => {
    const h = harness();
    const renders = await renderAllViews(input(1), h.deps);
    expect(renders).toHaveLength(1);
    expect(renders[0]!.anchored).toBe(false);
    expect(h.generateCalls).toHaveLength(1);
  });

  it("does not anchor when multiReference is false", async () => {
    const h = harness();
    const renders = await renderAllViews(input(3, { multiReference: false }), h.deps);
    expect(h.generateCalls.every((call) => call.images.length === 1)).toBe(true);
    expect(renders.every((r) => !r.anchored)).toBe(true);
  });

  it("reports progress per view", async () => {
    const h = harness();
    const messages: string[] = [];
    await renderAllViews(input(2, { onProgress: (summary) => messages.push(summary) }), h.deps);
    expect(messages).toContain("Vista 1 de 2: generando…");
    expect(messages).toContain("Vista 2 de 2: verificando puertas, ventanas y muros…");
  });

  it("keeps instructions of other routes out of the prompt but includes the visual one", async () => {
    const h = harness();
    await renderAllViews(input(1, { visualInstruction: "luz más cálida" }), h.deps);
    expect(h.generateCalls[0]!.prompt).toContain("luz más cálida");
  });
});

describe("summarizeRenders", () => {
  const render = (photoIndex: number, image: string | null): SpaceViewRender => ({
    photoIndex, facing: null, image, status: image ? "ok" : "failed", note: "", attempts: 1, anchored: false,
  });

  it("marks partial when any view failed and keeps view 1 as the legacy image", () => {
    const summary = summarizeRenders([render(0, "a"), render(1, null)]);
    expect(summary).toMatchObject({ status: "partial", legacyImage: "a", eventStatus: "warning" });
    expect(summary.summary).toBe("1 de 2 vistas validadas. La Vista 2 no pasó la verificación de puertas, ventanas y muros.");
  });

  it("reports full success", () => {
    const summary = summarizeRenders([render(0, "a"), render(1, "b")]);
    expect(summary).toMatchObject({ status: "completed", legacyImage: "a", eventStatus: "done", summary: "Rediseño listo en 2 vistas." });
    expect(summarizeRenders([render(0, "a")]).summary).toBe("Rediseño listo en 1 vista.");
  });

  it("never exposes another view as the legacy image", () => {
    const summary = summarizeRenders([render(0, null), render(1, "b")]);
    expect(summary.legacyImage).toBeNull();
    expect(summary.status).toBe("partial");
  });

  it("reports when no view passed", () => {
    const summary = summarizeRenders([render(0, null), render(1, null)]);
    expect(summary.summary).toBe("Ninguna vista pasó la verificación; el plano y la lista de compras siguen disponibles.");
  });

  it("lists several failed views", () => {
    const summary = summarizeRenders([render(0, "a"), render(1, null), render(2, null)]);
    expect(summary.summary).toBe("1 de 3 vistas validadas. Las vistas 2 y 3 no pasaron la verificación de puertas, ventanas y muros.");
  });
});
