import { z } from "zod";
import type { RenderCheck } from "./imageChecks";

export const viewReviewSchema = z.object({
  lockedElementsIntact: z.boolean(),
  geometryMatches: z.boolean(),
  redesignApplied: z.boolean(),
  furnitureMatches: z.boolean(),
  styleMatchesAnchor: z.boolean(),
  correction: z.string().max(600),
});

export type ViewReview = z.infer<typeof viewReviewSchema>;
export type ViewOutcome = "ok" | "approximate" | "reject";
export interface ViewVerdict { outcome: ViewOutcome; correction: string; note: string }

const UNCHANGED_CORRECTION =
  "The previous result is almost identical to image 1. Apply the finishes, remove the listed pieces and place the listed furniture.";
const UNCHANGED_NOTE = "El modelo devolvió la foto casi sin cambios; no la mostramos como propuesta.";
const LOCKS_NOTE = "No pudimos validar esta vista sin alterar puertas o ventanas.";
const STRUCTURE_NOTE = "No pudimos validar esta vista sin alterar puertas, ventanas o muros.";
const FURNITURE_NOTE = "Algunos muebles pueden variar respecto de la lista.";

const pct = (value: number) => Math.round(value * 100);

/** Fail-closed acceptance policy: the first matching rule decides (see spec A10). */
export function decideView(input: { check: RenderCheck | null; review: ViewReview | null; hasAnchor: boolean }): ViewVerdict {
  const { check, review, hasAnchor } = input;

  if (check?.unchanged) return { outcome: "reject", correction: UNCHANGED_CORRECTION, note: UNCHANGED_NOTE };

  const lockCorrection = check && check.failedLocks.length > 0
    ? check.failedLocks
      .map(({ label, box }) =>
        `Restore ${label} exactly as in image 1 at x ${pct(box.x0)}–${pct(box.x1)}%, y ${pct(box.y0)}–${pct(box.y1)}%: fully visible and with nothing in front of it.`)
      .join(" ")
    : "";

  if (!review) {
    if (check && check.failedLocks.length > 0) {
      return { outcome: "reject", correction: lockCorrection, note: LOCKS_NOTE };
    }
    if (check && check.checkedLocks > 0) {
      return { outcome: "approximate", correction: "", note: "Validada por píxeles; la revisión visual no respondió." };
    }
    return { outcome: "reject", correction: "", note: "No pudimos verificar esta vista a tiempo." };
  }

  if (!review.lockedElementsIntact || !review.geometryMatches) {
    return { outcome: "reject", correction: review.correction, note: STRUCTURE_NOTE };
  }

  if (!review.redesignApplied) {
    return { outcome: "reject", correction: review.correction || UNCHANGED_CORRECTION, note: UNCHANGED_NOTE };
  }

  // Translucent glass or small framing shifts can trigger a pixel warning even when Gemini confirms locks intact.
  if (lockCorrection || !review.furnitureMatches || (hasAnchor && !review.styleMatchesAnchor)) {
    return { outcome: "approximate", correction: lockCorrection || review.correction, note: FURNITURE_NOTE };
  }

  return { outcome: "ok", correction: "", note: "" };
}
