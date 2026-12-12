import type { LockedElement, PlacedFurniture, SpaceViewRender, SpatialView, WallSide } from "@deskathon/shared";
import { decideView, type ViewReview } from "./acceptance";
import type { RenderCheck } from "./imageChecks";
import { buildViewPrompt } from "./visualPrompt";
import { buildViewFurniturePlan } from "./views";

export const VISUAL_BUDGET = {
  stageMs: 150_000, // toda la etapa visual
  anchorViewMs: 85_000, // la Vista 1 debe terminar antes de esto
  imageCallMs: 45_000, // cada llamada a Flux
  reviewMs: 20_000, // cada revisión Gemini
  minAttemptMs: 40_000, // no empezar un intento con menos tiempo restante
  maxAttemptsPerView: 2,
  pipelineMs: 225_000, // tope absoluto desde el inicio del pipeline (el SSE de la API corta a los 240 s)
} as const;

// La referencia cruzada en Flux tiende a filtrar puertas/muebles entre vistas opuestas; solo opt-in con KOVA_MULTI_REFERENCE=1.
// La simetría de estilo entre vistas se mantiene por el bloque compartido FINISHES en buildViewPrompt.
export const MULTI_REFERENCE_ENABLED = process.env.KOVA_MULTI_REFERENCE === "1";

export interface RenderDeps {
  generate(input: { prompt: string; images: string[]; seed: number; signal: AbortSignal }): Promise<string | null>; // data URL
  review(input: { prompt: string; original: string; render: string; anchor: string | null; signal: AbortSignal }): Promise<ViewReview | null>;
  check(original: string, render: string, locks: LockedElement[]): Promise<RenderCheck | null>;
  normalize(render: string, original: string): Promise<string>;
  now(): number;
}

export interface MultiViewInput {
  style: string;
  items: PlacedFurniture[];
  widthCm: number;
  lengthCm: number;
  photos: string[]; // data URLs en orden; photos.length = número de vistas
  views: SpatialView[]; // puede faltar alguna; se completa con facing null
  visualInstruction?: string;
  multiReference?: boolean; // default MULTI_REFERENCE_ENABLED; los tests lo fijan explícitamente
  pipelineStartedAt?: number; // `deps.now()` al arrancar todo el pipeline; sin él, el inicio de la etapa visual
  signal?: AbortSignal;
  onProgress?: (summary: string) => void;
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

export async function renderAllViews(input: MultiViewInput, deps: RenderDeps): Promise<SpaceViewRender[]> {
  const t0 = deps.now();
  // The stage budgets are relative to t0, but the SSE stream dies at a fixed point after the pipeline started.
  const pipelineDeadline = (input.pipelineStartedAt ?? t0) + VISUAL_BUDGET.pipelineMs;
  const total = input.photos.length;
  const signal = input.signal ?? new AbortController().signal;
  const room = { widthCm: input.widthCm, lengthCm: input.lengthCm };
  const viewFor = (index: number): SpatialView =>
    input.views.find((view) => view.photoIndex === index)
    ?? { photoIndex: index, facing: index === 0 ? "north" : null, locked: [], furniture: [] };

  // Reviews are rate limited upstream: run them one at a time even when views render in parallel.
  let reviewTail: Promise<unknown> = Promise.resolve();
  const serialize = <T,>(task: () => Promise<T>): Promise<T> => {
    const run = reviewTail.then(task, task);
    reviewTail = run.catch(() => undefined);
    return run;
  };

  async function renderView(index: number, anchor: string | null, deadline: number): Promise<SpaceViewRender> {
    const view = viewFor(index);
    const photo = input.photos[index]!;
    const facing: WallSide | null = view.facing;
    const depthCm = facing === "east" || facing === "west" ? input.widthCm : input.lengthCm;
    const furniture = buildViewFurniturePlan(input.items, room, facing);
    const label = `Vista ${index + 1} de ${total}`;

    let correction: string | undefined;
    let attempts = 0;
    let lastNote = "";
    let best: { render: string; note: string } | null = null;

    while (attempts < VISUAL_BUDGET.maxAttemptsPerView && deadline - deps.now() >= VISUAL_BUDGET.minAttemptMs) {
      attempts++;
      const prompt = buildViewPrompt({
        style: input.style, view, furniture, depthCm, hasAnchor: anchor !== null, correction,
        visualInstruction: input.visualInstruction,
        keptItems: input.items.filter((piece) => piece.isKept),
      });
      input.onProgress?.(`${label}: generando…`);
      const callMs = Math.max(1, Math.min(VISUAL_BUDGET.imageCallMs, deadline - deps.now()));
      const render = await deps.generate({
        prompt,
        images: anchor ? [photo, anchor] : [photo],
        seed: randomSeed(),
        signal: AbortSignal.any([signal, AbortSignal.timeout(callMs)]),
      }).catch(() => null);
      if (!render) {
        lastNote = "No pudimos generar esta vista.";
        continue;
      }

      input.onProgress?.(`${label}: verificando puertas, ventanas y muros…`);
      const check = await deps.check(photo, render, view.locked).catch(() => null);
      const review = check?.unchanged
        ? null
        : await serialize(async () => {
          const remaining = deadline - deps.now();
          if (remaining <= 0) return null;
          return deps.review({
            prompt, original: photo, render, anchor,
            signal: AbortSignal.any([signal, AbortSignal.timeout(Math.min(VISUAL_BUDGET.reviewMs, remaining))]),
          });
        }).catch(() => null);

      const verdict = decideView({ check, review, hasAnchor: anchor !== null });
      lastNote = verdict.note;
      console.info("[visual]", {
        view: index, outcome: verdict.outcome, attempts, globalMad: check?.globalMad ?? null,
        failedLocks: check?.failedLocks.length ?? 0,
        review: review ? {
          locked: review.lockedElementsIntact, geometry: review.geometryMatches, redesign: review.redesignApplied,
          furniture: review.furnitureMatches, style: review.styleMatchesAnchor,
        } : null,
      });

      if (verdict.outcome === "ok") {
        return {
          photoIndex: index, facing, image: await deps.normalize(render, photo), status: "ok", note: "", attempts, anchored: anchor !== null,
        };
      }
      if (verdict.outcome === "approximate") {
        best = { render, note: verdict.note };
        // Approved by pixels alone because the reviewer did not answer: another attempt would only burn quota and time.
        if (!review) break;
      }
      correction = verdict.correction || undefined;
    }

    if (best) {
      return {
        photoIndex: index, facing, image: await deps.normalize(best.render, photo), status: "approximate",
        note: best.note, attempts, anchored: anchor !== null,
      };
    }
    return {
      photoIndex: index, facing, image: null, status: "failed",
      note: attempts === 0 ? "No alcanzó el tiempo para generar esta vista." : lastNote,
      attempts, anchored: anchor !== null,
    };
  }

  const first = await renderView(0, null, Math.min(t0 + VISUAL_BUDGET.anchorViewMs, pipelineDeadline));
  const useAnchor = input.multiReference ?? MULTI_REFERENCE_ENABLED;
  const anchor = useAnchor && first.image ? first.image : null;
  const rest = await Promise.all(
    Array.from({ length: total - 1 }, (_, offset) => renderView(offset + 1, anchor, Math.min(t0 + VISUAL_BUDGET.stageMs, pipelineDeadline))),
  );
  return [first, ...rest].sort((a, b) => a.photoIndex - b.photoIndex);
}

export function summarizeRenders(renders: SpaceViewRender[]): {
  status: "completed" | "partial"; legacyImage: string | null; eventStatus: "done" | "warning"; summary: string;
} {
  const valid = renders.filter((render) => render.image).length;
  const failed = renders.filter((render) => !render.image).map((render) => render.photoIndex + 1);
  const legacyImage = renders.find((render) => render.photoIndex === 0)?.image ?? null;
  if (failed.length === 0) {
    return {
      status: "completed", legacyImage, eventStatus: "done",
      summary: `Rediseño listo en ${renders.length} ${renders.length === 1 ? "vista" : "vistas"}.`,
    };
  }
  if (valid === 0) {
    return {
      status: "partial", legacyImage, eventStatus: "warning",
      summary: "Ninguna vista pasó la verificación; el plano y la lista de compras siguen disponibles.",
    };
  }
  const failedText = failed.length === 1
    ? `La Vista ${failed[0]} no pasó`
    : `Las vistas ${failed.slice(0, -1).join(", ")} y ${failed.at(-1)} no pasaron`;
  return {
    status: "partial", legacyImage, eventStatus: "warning",
    summary: `${valid} de ${renders.length} vistas validadas. ${failedText} la verificación de puertas, ventanas y muros.`,
  };
}
