/**
 * Local evaluation of the multi-view redesign with real photos.
 *   bun scripts/eval-views.ts <foto1> [foto2] [foto3] --style setup-limpio --width 280 --length 320
 * Everything is written under os.tmpdir()/kova-eval-<timestamp>/ — never inside the repository.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { MAX_SPACE_PHOTOS, type PlacedFurniture } from "@deskathon/shared";
import { realRenderDeps, runSpatialVisionAgent } from "../src/modules/spaces/agents";
import type { RenderCheck } from "../src/modules/spaces/imageChecks";
import { solveRoomLayout, type FurnitureCandidate } from "../src/modules/spaces/physics";
import { renderAllViews, summarizeRenders, type RenderDeps } from "../src/modules/spaces/renderViews";

const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

function parseArgs(argv: string[]) {
  const files: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) flags[arg.slice(2)] = argv[++i] ?? "";
    else files.push(arg);
  }
  return { files, style: flags.style ?? "setup-limpio", width: Number(flags.width) || null, length: Number(flags.length) || null };
}

const { files, style, width, length } = parseArgs(process.argv.slice(2));
if (files.length === 0 || files.length > MAX_SPACE_PHOTOS) {
  console.error(`Uso: bun scripts/eval-views.ts <foto1> [foto2] [foto3] --style setup-limpio --width 280 --length 320 (1 a ${MAX_SPACE_PHOTOS} fotos)`);
  process.exit(1);
}

const photos = files.map((file) => {
  const mime = MIME[extname(file).toLowerCase()];
  if (!mime) throw new Error(`Formato no soportado: ${file}`);
  return `data:${mime};base64,${readFileSync(resolve(file)).toString("base64")}`;
});

const outDir = join(tmpdir(), `kova-eval-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(outDir, { recursive: true });
console.log(`Salida: ${outDir}`);

const piece = (id: string, category: string, name: string, widthCm: number, depthCm: number): FurnitureCandidate => ({
  id, category, name, isKept: false, widthCm, depthCm, dimensionsVerified: true, price: 0, currency: "PEN", storeName: null, sourceUrl: null,
});
const candidates = [
  piece("bed", "Cama", "Cama 2 plazas", 140, 190),
  piece("desk", "Escritorio", "Escritorio", 100, 50),
  piece("chair", "Silla", "Silla de escritorio", 50, 50),
  piece("wardrobe", "Ropero", "Ropero de 2 puertas", 80, 45),
];

const started = performance.now();
const spatial = await runSpatialVisionAgent({ photos, goal: "Dormitorio", widthCm: width, lengthCm: length, openings: [] });
const spatialMs = Math.round(performance.now() - started);
const layout = solveRoomLayout({
  widthCm: spatial.estimatedWidthCm, lengthCm: spatial.estimatedLengthCm, openings: [],
  inferredOpenings: spatial.inferredOpenings, inferredProjections: spatial.inferredProjections, candidates,
});
const items: PlacedFurniture[] = layout.items;

interface CallTrace { view: number; attempt: number; promptFile: string; imageFile: string | null; imageCount: number; ms: number; check: RenderCheck | null; accepted: boolean }
const trace: CallTrace[] = [];
const attemptsPerView = new Map<number, number>();
const rendersByCall = new Map<CallTrace, string>();
const deps: RenderDeps = {
  ...realRenderDeps,
  async generate(input) {
    const view = photos.indexOf(input.images[0]!);
    const attempt = (attemptsPerView.get(view) ?? 0) + 1;
    attemptsPerView.set(view, attempt);
    const promptFile = `prompt-view${view + 1}-attempt${attempt}.txt`;
    writeFileSync(join(outDir, promptFile), input.prompt);
    const t = performance.now();
    const result = await realRenderDeps.generate(input);
    const entry: CallTrace = { view, attempt, promptFile, imageFile: null, imageCount: input.images.length, ms: Math.round(performance.now() - t), check: null, accepted: false };
    trace.push(entry);
    if (result) rendersByCall.set(entry, result);
    return result;
  },
  async check(original, render, locks) {
    const result = await realRenderDeps.check(original, render, locks);
    const entry = [...rendersByCall].find(([, image]) => image === render)?.[0];
    if (entry) entry.check = result;
    return result;
  },
  // normalize only runs for the render that is finally stored (ok or approximate)
  async normalize(render, original) {
    const entry = [...rendersByCall].find(([, image]) => image === render)?.[0];
    if (entry) entry.accepted = true;
    return realRenderDeps.normalize(render, original);
  },
};

const visualStarted = performance.now();
const renders = await renderAllViews({
  style, items, widthCm: spatial.estimatedWidthCm, lengthCm: spatial.estimatedLengthCm, photos, views: spatial.views ?? [],
  onProgress: (summary) => console.log(summary),
}, deps);
const summary = summarizeRenders(renders);

// Keep every generated attempt so rejected renders can be inspected by eye.
for (const [entry, image] of rendersByCall) {
  const [, data] = image.split(",");
  entry.imageFile = `view${entry.view + 1}-attempt${entry.attempt}-${entry.accepted ? "accepted" : "rejected"}.jpg`;
  writeFileSync(join(outDir, entry.imageFile), Buffer.from(data!, "base64"));
}
renders.forEach((render) => {
  if (!render.image) return;
  const [, data] = render.image.split(",");
  writeFileSync(join(outDir, `view${render.photoIndex + 1}-${render.status}.jpg`), Buffer.from(data!, "base64"));
});
writeFileSync(join(outDir, "report.json"), JSON.stringify({
  style, photos: photos.length, spatialMs, visualMs: Math.round(performance.now() - visualStarted),
  summary: summary.summary, status: summary.status,
  views: spatial.views, inferredOpenings: spatial.inferredOpenings,
  renders: renders.map(({ image, ...rest }) => ({ ...rest, hasImage: Boolean(image) })),
  calls: trace,
}, null, 2));
console.log(summary.summary);
console.log(`Informe: ${join(outDir, "report.json")}`);
