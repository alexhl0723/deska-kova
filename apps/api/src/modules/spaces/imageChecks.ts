import type { LockedElement, LockedElementKind, NormalizedBox } from "@deskathon/shared";

export const RENDER_CHECK = {
  workWidth: 320, // ráster gris para bloqueos (alto proporcional)
  globalWidth: 64, globalHeight: 48, // ráster RGB para "sin cambios"
  unchangedMadMax: 10, // evidencia: copia 3.2 · ediciones ≥ 56.8
  unchangedChangedFractionMax: 0.06, // fracción de píxeles con |Δ| medio > 25
  changedPixelDelta: 25,
  lockInset: 0.08, // recorta 8 % por lado de cada caja
  lockWideInset: 0.2, // cajas anchas incluyen pared repintada alrededor: recorte de 20 % por lado
  wideBoxMaxHeight: 0.9, wideBoxMaxArea: 0.3, wideBoxBorderTouch: 0.01, wideBoxMinBorders: 2,
  lockMinArea: 0.015, lockMaxArea: 0.45,
  lockShift: 0.04, lockShiftStep: 0.02, // desplazamientos −4…+4 % en pasos de 2 % (5×5)
  lockLumNccMin: 0.6, // evidencia: intacta ≥ 0.99 · tapada ≤ 0.474
  lockEdgeNccMin: 0.45, // evidencia sintética: intacta ≥ 0.99 · tapada ≤ 0.414; renders reales intactos 0.55–0.68
  patchWidth: 32, patchMinHeight: 16, patchMaxHeight: 96,
} as const;

export interface GrayRaster { width: number; height: number; data: ArrayLike<number> }
export interface RgbRaster { width: number; height: number; data: ArrayLike<number> } // 3 canales intercalados

export interface LockScore { lum: number; edge: number; dx: number; dy: number; pass: boolean }

export interface RenderCheck {
  unchanged: boolean;
  globalMad: number;
  changedFraction: number;
  checkedLocks: number; // bloqueos elegibles evaluados
  failedLocks: Array<{ label: string; kind: LockedElementKind; box: NormalizedBox; lum: number; edge: number }>;
}

// ---------------------------------------------------------------------------
// Pure helpers (no sharp)
// ---------------------------------------------------------------------------

/** Normalized cross-correlation (Pearson). A flat patch has no structure: equal flats score 1, anything else 0. */
export function ncc(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) { sumA += a[i]!; sumB += b[i]!; }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i]! - meanA;
    const db = b[i]! - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  const flatA = varA < 1e-6 * n;
  const flatB = varB < 1e-6 * n;
  if (flatA || flatB) return flatA && flatB && Math.abs(meanA - meanB) < 8 ? 1 : 0;
  return cov / Math.sqrt(varA * varB);
}

export function gradientMagnitude(data: ArrayLike<number>, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  const at = (x: number, y: number) => data[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]!;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = at(x + 1, y) - at(x - 1, y);
      const gy = at(x, y + 1) - at(x, y - 1);
      out[y * width + x] = Math.hypot(gx, gy);
    }
  }
  return out;
}

/** Bilinear resample of a normalized box into a width × height patch. */
export function sampleBox(raster: GrayRaster, box: NormalizedBox, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  const pixel = (x: number, y: number) =>
    raster.data[Math.min(raster.height - 1, Math.max(0, y)) * raster.width + Math.min(raster.width - 1, Math.max(0, x))]!;
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const px = (box.x0 + ((i + 0.5) / width) * (box.x1 - box.x0)) * raster.width - 0.5;
      const py = (box.y0 + ((j + 0.5) / height) * (box.y1 - box.y0)) * raster.height - 0.5;
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const fx = px - x0;
      const fy = py - y0;
      out[j * width + i] =
        pixel(x0, y0) * (1 - fx) * (1 - fy) + pixel(x0 + 1, y0) * fx * (1 - fy) +
        pixel(x0, y0 + 1) * (1 - fx) * fy + pixel(x0 + 1, y0 + 1) * fx * fy;
    }
  }
  return out;
}

function insetBox(box: NormalizedBox, ratio: number): NormalizedBox {
  const dx = (box.x1 - box.x0) * ratio;
  const dy = (box.y1 - box.y0) * ratio;
  return { x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 - dx, y1: box.y1 - dy };
}

/** A box that touches several image borders, is very tall or is large usually carries repainted wall around the element. */
export function isWideBox(box: NormalizedBox): boolean {
  const touch = RENDER_CHECK.wideBoxBorderTouch;
  const borders = [box.x0 <= touch, box.y0 <= touch, box.x1 >= 1 - touch, box.y1 >= 1 - touch].filter(Boolean).length;
  return borders >= RENDER_CHECK.wideBoxMinBorders
    || box.y1 - box.y0 > RENDER_CHECK.wideBoxMaxHeight
    || (box.x1 - box.x0) * (box.y1 - box.y0) > RENDER_CHECK.wideBoxMaxArea;
}

export function lockScore(original: GrayRaster, render: GrayRaster, box: NormalizedBox): LockScore {
  const inner = insetBox(box, isWideBox(box) ? RENDER_CHECK.lockWideInset : RENDER_CHECK.lockInset);
  const widthPx = Math.max(1, (inner.x1 - inner.x0) * original.width);
  const heightPx = Math.max(1, (inner.y1 - inner.y0) * original.height);
  const patchW = RENDER_CHECK.patchWidth;
  const patchH = Math.min(
    RENDER_CHECK.patchMaxHeight,
    Math.max(RENDER_CHECK.patchMinHeight, Math.round((patchW * heightPx) / widthPx)),
  );
  const reference = sampleBox(original, inner, patchW, patchH);
  const referenceEdges = gradientMagnitude(reference, patchW, patchH);

  let best = { lum: -Infinity, edge: -Infinity, dx: 0, dy: 0 };
  const steps = Math.round(RENDER_CHECK.lockShift / RENDER_CHECK.lockShiftStep);
  for (let sy = -steps; sy <= steps; sy++) {
    for (let sx = -steps; sx <= steps; sx++) {
      const dx = sx * RENDER_CHECK.lockShiftStep;
      const dy = sy * RENDER_CHECK.lockShiftStep;
      const candidate = sampleBox(render, { x0: inner.x0 + dx, y0: inner.y0 + dy, x1: inner.x1 + dx, y1: inner.y1 + dy }, patchW, patchH);
      const lum = ncc(reference, candidate);
      const edge = ncc(referenceEdges, gradientMagnitude(candidate, patchW, patchH));
      if (lum > best.lum + 1e-9 || (Math.abs(lum - best.lum) <= 1e-9 && edge > best.edge)) best = { lum, edge, dx, dy };
    }
  }
  return { ...best, pass: best.lum >= RENDER_CHECK.lockLumNccMin && best.edge >= RENDER_CHECK.lockEdgeNccMin };
}

export function isUnchanged(original: RgbRaster, render: RgbRaster): { unchanged: boolean; globalMad: number; changedFraction: number } {
  const pixels = Math.min(original.data.length, render.data.length) / 3;
  if (pixels === 0) return { unchanged: false, globalMad: 0, changedFraction: 0 };
  let total = 0;
  let changed = 0;
  for (let p = 0; p < pixels; p++) {
    const delta =
      (Math.abs(original.data[p * 3]! - render.data[p * 3]!) +
        Math.abs(original.data[p * 3 + 1]! - render.data[p * 3 + 1]!) +
        Math.abs(original.data[p * 3 + 2]! - render.data[p * 3 + 2]!)) / 3;
    total += delta;
    if (delta > RENDER_CHECK.changedPixelDelta) changed++;
  }
  const globalMad = total / pixels;
  const changedFraction = changed / pixels;
  return {
    unchanged: globalMad < RENDER_CHECK.unchangedMadMax && changedFraction < RENDER_CHECK.unchangedChangedFractionMax,
    globalMad,
    changedFraction,
  };
}

/** Only large structured elements are validated by pixels; small or curtained ones are left to the reviewer. */
export function isPixelCheckable(lock: Pick<LockedElement, "kind" | "box" | "coveredByCurtain">): boolean {
  if (lock.kind !== "door" && !(lock.kind === "window" && !lock.coveredByCurtain)) return false;
  const area = (lock.box.x1 - lock.box.x0) * (lock.box.y1 - lock.box.y0);
  return area >= RENDER_CHECK.lockMinArea && area <= RENDER_CHECK.lockMaxArea;
}

// ---------------------------------------------------------------------------
// sharp-backed checks (lazy; degrade to null instead of throwing)
// ---------------------------------------------------------------------------

type Sharp = typeof import("sharp").default;
let sharpPromise: Promise<Sharp | null> | undefined;

function loadSharp(): Promise<Sharp | null> {
  sharpPromise ??= import("sharp").then((module) => module.default).catch((error) => {
    console.warn("[visual] sharp no está disponible; se omiten los checks de píxeles.", error instanceof Error ? error.message : "");
    return null;
  });
  return sharpPromise;
}

function dataUrlToBuffer(dataUrl: string): Buffer {
  const match = dataUrl.match(/^data:[^;]+;base64,(.+)$/);
  if (!match?.[1]) throw new Error("not a base64 data URL");
  return Buffer.from(match[1], "base64");
}

export async function compareRender(original: string, render: string, locks: LockedElement[]): Promise<RenderCheck | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const decode = async (dataUrl: string) => {
      const input = dataUrlToBuffer(dataUrl);
      const grayResult = await sharp(input).removeAlpha().greyscale().resize({ width: RENDER_CHECK.workWidth }).raw().toBuffer({ resolveWithObject: true });
      const rgbResult = await sharp(input).removeAlpha().resize(RENDER_CHECK.globalWidth, RENDER_CHECK.globalHeight, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
      return {
        gray: { width: grayResult.info.width, height: grayResult.info.height, data: grayResult.data } satisfies GrayRaster,
        rgb: { width: rgbResult.info.width, height: rgbResult.info.height, data: rgbResult.data } satisfies RgbRaster,
      };
    };
    const [before, after] = await Promise.all([decode(original), decode(render)]);
    const global = isUnchanged(before.rgb, after.rgb);
    const eligible = locks.filter(isPixelCheckable);
    const failedLocks: RenderCheck["failedLocks"] = [];
    for (const lock of eligible) {
      const score = lockScore(before.gray, after.gray, lock.box);
      if (!score.pass) failedLocks.push({ label: lock.label, kind: lock.kind, box: lock.box, lum: score.lum, edge: score.edge });
    }
    return { ...global, checkedLocks: eligible.length, failedLocks };
  } catch {
    return null;
  }
}

/** Re-encodes to JPEG q85 at the original photo's exact size so the slider lines up and the DB row stays small. */
export async function normalizeRenderForStorage(render: string, original: string): Promise<string> {
  const sharp = await loadSharp();
  if (!sharp) return render;
  try {
    const { width, height } = await sharp(dataUrlToBuffer(original)).metadata();
    if (!width || !height) return render;
    const jpeg = await sharp(dataUrlToBuffer(render)).removeAlpha().resize(width, height, { fit: "fill" }).jpeg({ quality: 85 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return render;
  }
}
