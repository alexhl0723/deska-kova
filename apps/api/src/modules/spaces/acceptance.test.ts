import { describe, expect, it } from "bun:test";
import { decideView, type ViewReview } from "./acceptance";
import type { RenderCheck } from "./imageChecks";

const allTrue: ViewReview = {
  lockedElementsIntact: true, geometryMatches: true, redesignApplied: true,
  furnitureMatches: true, styleMatchesAnchor: true, correction: "",
};
const cleanCheck: RenderCheck = { unchanged: false, globalMad: 60, changedFraction: 0.5, checkedLocks: 1, failedLocks: [] };

describe("decideView", () => {
  it("rejects an unchanged render even when the review passes", () => {
    const verdict = decideView({ check: { ...cleanCheck, unchanged: true, globalMad: 3 }, review: allTrue, hasAnchor: false });
    expect(verdict.outcome).toBe("reject");
    expect(verdict.correction).toContain("almost identical");
    expect(verdict.note).toBe("El modelo devolvió la foto casi sin cambios; no la mostramos como propuesta.");
  });

  it("rejects when a locked door fails the pixel check and review is unavailable", () => {
    const verdict = decideView({
      check: {
        ...cleanCheck,
        failedLocks: [{ label: "Puerta de aluminio", kind: "door", box: { x0: 0.1, y0: 0.14, x1: 0.31, y1: 0.88 }, lum: 0.4, edge: 0 }],
      },
      review: null,
      hasAnchor: false,
    });
    expect(verdict.outcome).toBe("reject");
    expect(verdict.correction).toContain("Puerta de aluminio");
    expect(verdict.correction).toContain("x 10–31%");
    expect(verdict.correction).toContain("y 14–88%");
    expect(verdict.note).toBe("No pudimos validar esta vista sin alterar puertas o ventanas.");
  });

  it("returns approximate when a locked door fails pixels but Gemini confirms geometry and locks intact", () => {
    const verdict = decideView({
      check: {
        ...cleanCheck,
        failedLocks: [{ label: "Puerta de aluminio", kind: "door", box: { x0: 0.1, y0: 0.14, x1: 0.31, y1: 0.88 }, lum: 0.4, edge: 0.2 }],
      },
      review: allTrue,
      hasAnchor: false,
    });
    expect(verdict.outcome).toBe("approximate");
    expect(verdict.correction).toContain("Puerta de aluminio");
  });

  it("accepts as approximate when the review is unavailable but locks were pixel-checked", () => {
    const verdict = decideView({ check: cleanCheck, review: null, hasAnchor: false });
    expect(verdict.outcome).toBe("approximate");
    expect(verdict.note).toBe("Validada por píxeles; la revisión visual no respondió.");
  });

  it("rejects when the review is unavailable and nothing was pixel-checked", () => {
    expect(decideView({ check: null, review: null, hasAnchor: false }).outcome).toBe("reject");
    const verdict = decideView({ check: { ...cleanCheck, checkedLocks: 0 }, review: null, hasAnchor: false });
    expect(verdict.outcome).toBe("reject");
    expect(verdict.note).toBe("No pudimos verificar esta vista a tiempo.");
  });

  it("rejects locked or geometry failures reported by the review", () => {
    const locked = decideView({ check: cleanCheck, review: { ...allTrue, lockedElementsIntact: false, correction: "Restore the door" }, hasAnchor: false });
    expect(locked.outcome).toBe("reject");
    expect(locked.correction).toBe("Restore the door");
    expect(locked.note).toBe("No pudimos validar esta vista sin alterar puertas, ventanas o muros.");
    const geometry = decideView({ check: cleanCheck, review: { ...allTrue, geometryMatches: false, correction: "Fix the wall" }, hasAnchor: false });
    expect(geometry.outcome).toBe("reject");
  });

  it("rejects when the review says the redesign was not applied", () => {
    const withText = decideView({ check: cleanCheck, review: { ...allTrue, redesignApplied: false, correction: "Repaint walls" }, hasAnchor: false });
    expect(withText.outcome).toBe("reject");
    expect(withText.correction).toBe("Repaint walls");
    const empty = decideView({ check: cleanCheck, review: { ...allTrue, redesignApplied: false }, hasAnchor: false });
    expect(empty.correction).toContain("almost identical");
    expect(empty.note).toBe("El modelo devolvió la foto casi sin cambios; no la mostramos como propuesta.");
  });

  it("returns approximate for furniture mismatches", () => {
    const verdict = decideView({ check: cleanCheck, review: { ...allTrue, furnitureMatches: false, correction: "Remove the chair" }, hasAnchor: false });
    expect(verdict.outcome).toBe("approximate");
    expect(verdict.correction).toBe("Remove the chair");
    expect(verdict.note).toBe("Algunos muebles pueden variar respecto de la lista.");
  });

  it("returns approximate for style mismatches only when an anchor exists", () => {
    const review = { ...allTrue, styleMatchesAnchor: false, correction: "Match anchor" };
    expect(decideView({ check: cleanCheck, review, hasAnchor: true }).outcome).toBe("approximate");
    expect(decideView({ check: cleanCheck, review, hasAnchor: false }).outcome).toBe("ok");
  });

  it("returns ok when every check passes", () => {
    expect(decideView({ check: cleanCheck, review: allTrue, hasAnchor: true })).toEqual({ outcome: "ok", correction: "", note: "" });
  });
});
