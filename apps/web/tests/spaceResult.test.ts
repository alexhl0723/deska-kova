import { describe, expect, test } from "bun:test";
import type { SpaceViewRender } from "@deskathon/shared";
import { buildResultViews, makeSpaceResult, type SpaceIteration } from "../src/lib/spaceResult";

const render = (photoIndex: number, image: string | null, status: SpaceViewRender["status"] = "ok", note = ""): SpaceViewRender => ({
  photoIndex, facing: null, image, status, note, attempts: 1, anchored: photoIndex > 0,
});

describe("buildResultViews", () => {
  test("maps each photo to its view render in photoIndex order", () => {
    const views = buildResultViews(["p0", "p1"], { afterImageData: "a0", afterImagesJson: [render(1, "a1"), render(0, "a0")] });
    expect(views.map((view) => [view.label, view.before, view.after, view.status])).toEqual([
      ["Vista 1", "p0", "a0", "ok"],
      ["Vista 2", "p1", "a1", "ok"],
    ]);
  });

  test("falls back to the legacy single image for old iterations", () => {
    for (const afterImagesJson of [[], undefined, null]) {
      const views = buildResultViews(["p0", "p1"], { afterImageData: "a", afterImagesJson });
      expect(views[0]).toMatchObject({ after: "a", status: "ok", note: null });
      expect(views[1]).toMatchObject({ after: null, status: "pending", note: "Esta versión se generó antes del rediseño multivista." });
    }
  });

  test("legacy iterations without an image are pending", () => {
    expect(buildResultViews(["p0"], { afterImageData: null, afterImagesJson: [] })[0]).toMatchObject({ after: null, status: "pending" });
  });

  test("keeps failed views with the original photo and the server note", () => {
    const [, second] = buildResultViews(["p0", "p1"], {
      afterImageData: "a0",
      afterImagesJson: [render(0, "a0"), render(1, null, "failed", "No pudimos validar esta vista sin alterar puertas o ventanas.")],
    });
    expect(second).toMatchObject({
      before: "p1", after: null, status: "failed", note: "No pudimos validar esta vista sin alterar puertas o ventanas.",
    });
  });

  test("labels approximate views with the furniture note", () => {
    const [view] = buildResultViews(["p0"], { afterImageData: "a0", afterImagesJson: [render(0, "a0", "approximate", "x")] });
    expect(view).toMatchObject({ status: "approximate", note: "Algunos muebles pueden variar respecto de la lista." });
  });

  test("marks photos without an entry as pending", () => {
    const views = buildResultViews(["p0", "p1"], { afterImageData: "a0", afterImagesJson: [render(0, "a0")] });
    expect(views[1]).toMatchObject({ after: null, status: "pending", note: null });
  });

  test("returns no views without photos", () => {
    expect(buildResultViews([], { afterImageData: "a", afterImagesJson: [render(0, "a")] })).toEqual([]);
  });
});

describe("makeSpaceResult", () => {
  const project = { title: "Cuarto", goal: "dormir", currency: "PEN", budgetAmount: 1500, widthCm: 280, lengthCm: 320, openingsJson: [] };
  const iteration: SpaceIteration = {
    id: "i", version: 2, afterImageData: "a0", afterImagesJson: [render(0, "a0"), render(1, "a1")], totalCost: 10,
    weekendPlanJson: [], physicalChecksJson: null, spatialAnalysisJson: null,
  };

  test("keeps beforeImage and afterImage as view 1 for compatibility", () => {
    const result = makeSpaceResult({ ...project, photos: ["p0", "p1"] }, iteration);
    expect(result.beforeImage).toBe("p0");
    expect(result.afterImage).toBe("a0");
    expect(result.views).toHaveLength(2);
    expect(result.version).toBe(2);
  });

  test("works without photos", () => {
    const result = makeSpaceResult(project, iteration);
    expect(result.views).toEqual([]);
    expect(result.beforeImage).toBeUndefined();
  });
});
