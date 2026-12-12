import { describe, expect, it } from "bun:test";
import type { LockedElement, NormalizedBox } from "@deskathon/shared";
import {
  RENDER_CHECK, compareRender, gradientMagnitude, isPixelCheckable, isUnchanged, isWideBox, lockScore, ncc,
  normalizeRenderForStorage, sampleBox, type GrayRaster, type RgbRaster,
} from "./imageChecks";

const DOOR: NormalizedBox = { x0: 0.1, y0: 0.15, x1: 0.3, y1: 0.85 };

/** Synthetic room: flat wall, a striped "door" and a darker floor band. Coordinates are normalized so any resolution renders the same scene. */
function sceneValue(u: number, v: number, wall: number, shiftU = 0, block = false) {
  const inDoor = u >= DOOR.x0 + shiftU && u <= DOOR.x1 + shiftU && v >= DOOR.y0 && v <= DOOR.y1;
  if (inDoor) {
    if (block) return 230;
    return Math.floor(((u - shiftU - DOOR.x0) / (DOOR.x1 - DOOR.x0)) * 10) % 2 === 0 ? 60 : 200;
  }
  return v > 0.9 ? wall * 0.6 : wall;
}
function gray(width: number, height: number, wall = 120, shiftU = 0, block = false): GrayRaster {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = sceneValue((x + 0.5) / width, (y + 0.5) / height, wall, shiftU, block);
  return { width, height, data };
}
function rgbRaster(width: number, height: number, fn: (x: number, y: number) => number): RgbRaster {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.fill(fn(x, y), (y * width + x) * 3, (y * width + x) * 3 + 3);
  return { width, height, data };
}
async function pngDataUrl(width: number, height: number, wall: number, shiftU = 0, block = false) {
  const { default: sharp } = await import("sharp");
  const raster = gray(width, height, wall, shiftU, block);
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raster.data.length; i++) rgb.fill(raster.data[i]!, i * 3, i * 3 + 3);
  const png = await sharp(rgb, { raw: { width, height, channels: 3 } }).png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}
const lock = (overrides: Partial<LockedElement> = {}): LockedElement => ({
  kind: "door", label: "Puerta", wall: "far", box: DOOR, coveredByCurtain: false, ...overrides,
});

describe("pure helpers", () => {
  it("ncc is 1 for identical data and -1 for inverted data", () => {
    const a = [1, 5, 2, 8, 3, 9];
    expect(ncc(a, a)).toBeCloseTo(1, 8);
    expect(ncc(a, a.map((v) => 10 - v))).toBeCloseTo(-1, 8);
  });

  it("ncc is 0 for a flat candidate against a textured patch", () => {
    expect(ncc([1, 5, 2, 8], [3, 3, 3, 3])).toBe(0);
  });

  it("gradientMagnitude is zero on flat data and positive on an edge", () => {
    const flat = gradientMagnitude(new Float32Array(16).fill(5), 4, 4);
    expect(Math.max(...flat)).toBe(0);
    const edge = gradientMagnitude(Float32Array.from([0, 0, 9, 9, 0, 0, 9, 9, 0, 0, 9, 9, 0, 0, 9, 9]), 4, 4);
    expect(Math.max(...edge)).toBeGreaterThan(0);
  });

  it("sampleBox returns a patch of the requested size from the right region", () => {
    const patch = sampleBox(gray(320, 240), DOOR, 8, 8);
    expect(patch).toHaveLength(64);
    expect(Math.max(...patch)).toBeGreaterThan(150);
  });

  it("isUnchanged flags a near copy and not a repainted image", () => {
    let seed = 7;
    const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed % 5) - 2; };
    const base = rgbRaster(64, 48, (x, y) => 60 + x + y);
    const copy = rgbRaster(64, 48, (x, y) => 60 + x + y + noise());
    expect(isUnchanged(base, copy).unchanged).toBe(true);
    const repainted = rgbRaster(64, 48, () => 230);
    const result = isUnchanged(base, repainted);
    expect(result.unchanged).toBe(false);
    expect(result.globalMad).toBeGreaterThan(RENDER_CHECK.unchangedMadMax);
  });

  it("isPixelCheckable only accepts doors and bare windows of a sane size", () => {
    expect(isPixelCheckable(lock())).toBe(true);
    expect(isPixelCheckable(lock({ kind: "window" }))).toBe(true);
    expect(isPixelCheckable(lock({ kind: "window", coveredByCurtain: true }))).toBe(false);
    expect(isPixelCheckable(lock({ kind: "switch", box: { x0: 0.336, y0: 0.38, x1: 0.364, y1: 0.43 } }))).toBe(false);
    expect(isPixelCheckable(lock({ box: { x0: 0, y0: 0, x1: 0.9, y1: 0.9 } }))).toBe(false);
    expect(isPixelCheckable(lock({ box: { x0: 0.1, y0: 0.1, x1: 0.15, y1: 0.15 } }))).toBe(false);
  });
});

describe("lockScore", () => {
  it("passes when only the surrounding wall changes color", () => {
    const score = lockScore(gray(320, 240, 120), gray(320, 240, 200), DOOR);
    expect(score.lum).toBeGreaterThanOrEqual(RENDER_CHECK.lockLumNccMin);
    expect(score.edge).toBeGreaterThanOrEqual(RENDER_CHECK.lockEdgeNccMin);
    expect(score.pass).toBe(true);
  });

  it("fails when a flat block covers the door", () => {
    const score = lockScore(gray(320, 240, 120), gray(320, 240, 120, 0, true), DOOR);
    expect(score.pass).toBe(false);
  });

  it("tolerates a 2% shift", () => {
    const score = lockScore(gray(320, 240, 120), gray(320, 240, 200, 0.02), DOOR);
    expect(score.pass).toBe(true);
    expect(score.dx).toBeCloseTo(0.02, 5);
  });
});

describe("wide lock boxes", () => {
  const WIDE: NormalizedBox = { x0: 0, y0: 0.05, x1: 0.42, y1: 0.95 }; // door plus a lot of repainted wall around it

  it("isWideBox flags boxes touching two borders, taller than 0.9 or larger than 0.30 of the image", () => {
    expect(isWideBox({ x0: 0, y0: 0, x1: 0.2, y1: 0.5 })).toBe(true); // two borders
    expect(isWideBox({ x0: 0.1, y0: 0.02, x1: 0.2, y1: 0.95 })).toBe(true); // taller than 0.9
    expect(isWideBox({ x0: 0.1, y0: 0.1, x1: 0.6, y1: 0.8 })).toBe(true); // area 0.35 > 0.30
    expect(isWideBox(DOOR)).toBe(false);
    expect(isWideBox({ x0: 0, y0: 0.2, x1: 0.2, y1: 0.7 })).toBe(false); // a single border
  });

  it("uses a stricter inset so repainted wall around the door does not fail an intact door", () => {
    const score = lockScore(gray(320, 240, 120), gray(320, 240, 240), WIDE);
    expect(score.pass).toBe(true);
    expect(score.lum).toBeGreaterThanOrEqual(RENDER_CHECK.lockLumNccMin);
  });

  it("still rejects a covered door inside a wide box", () => {
    const score = lockScore(gray(320, 240, 120), gray(320, 240, 120, 0, true), WIDE);
    expect(score.pass).toBe(false);
  });

  it("keeps the calibrated thresholds", () => {
    expect(RENDER_CHECK.lockEdgeNccMin).toBe(0.45);
    expect(RENDER_CHECK.lockLumNccMin).toBe(0.6);
    expect(RENDER_CHECK.lockWideInset).toBe(0.2);
    expect(RENDER_CHECK.lockInset).toBe(0.08);
  });
});

describe("compareRender", () => {
  it("skips small boxes, curtained windows and switches", async () => {
    const original = await pngDataUrl(320, 240, 120);
    const render = await pngDataUrl(320, 240, 200);
    const check = await compareRender(original, render, [
      lock(),
      lock({ kind: "switch", label: "Interruptor", box: { x0: 0.336, y0: 0.38, x1: 0.364, y1: 0.43 } }),
      lock({ kind: "window", label: "Ventana", coveredByCurtain: true, box: { x0: 0.5, y0: 0.2, x1: 0.8, y1: 0.6 } }),
    ]);
    expect(check).not.toBeNull();
    expect(check!.checkedLocks).toBe(1);
    expect(check!.failedLocks).toEqual([]);
    expect(check!.unchanged).toBe(false);
  });

  it("compares renders of a different resolution", async () => {
    const original = await pngDataUrl(1024, 768, 120);
    const render = await pngDataUrl(1184, 880, 200);
    const check = await compareRender(original, render, [lock()]);
    expect(check!.checkedLocks).toBe(1);
    expect(check!.failedLocks).toEqual([]);
  });

  it("reports a covered door and an unchanged copy", async () => {
    const original = await pngDataUrl(320, 240, 120);
    const covered = await compareRender(original, await pngDataUrl(320, 240, 200, 0, true), [lock()]);
    expect(covered!.failedLocks.map((f) => f.label)).toEqual(["Puerta"]);
    const copy = await compareRender(original, original, [lock()]);
    expect(copy!.unchanged).toBe(true);
  });

  it("returns null for undecodable input", async () => {
    expect(await compareRender("data:image/png;base64,AAAA", "data:image/png;base64,AAAA", [lock()])).toBeNull();
  });
});

describe("normalizeRenderForStorage", () => {
  it("returns a JPEG with the original size", async () => {
    const { default: sharp } = await import("sharp");
    const out = await normalizeRenderForStorage(await pngDataUrl(500, 375, 200), await pngDataUrl(400, 300, 120));
    expect(out.startsWith("data:image/jpeg;base64,")).toBe(true);
    const meta = await sharp(Buffer.from(out.split(",")[1]!, "base64")).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([400, 300, "jpeg"]);
  });

  it("returns the render unchanged when it cannot be decoded", async () => {
    expect(await normalizeRenderForStorage("data:image/png;base64,AAAA", "data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
  });
});
