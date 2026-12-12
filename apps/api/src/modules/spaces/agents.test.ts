import { describe, expect, it } from "bun:test";
import { spacePrompts } from "../../ai/prompts/spaces";
import { finalizeSpatialAnalysis } from "./agents";

const box = (xmin: number, ymin: number, xmax: number, ymax: number) => ({ xmin, ymin, xmax, ymax });

describe("finalizeSpatialAnalysis", () => {
  it("derives openings from views and keeps user dimensions", () => {
    const analysis = finalizeSpatialAnalysis({
      estimatedWidthCm: 250,
      estimatedLengthCm: 310,
      naturalLightDirection: "Luz desde el sur",
      existingFeatures: ["Armario de madera en pared north", "Interruptor de luz (foto 1)"],
      recommendedZones: ["Zona de descanso"],
      inferredProjections: [
        { wall: "west", offsetRatio: 0, spanRatio: 0.1, label: "Pilar adosado", depthRatio: 0.1 },
        { wall: "west", offsetRatio: 0.5, spanRatio: 0.1, label: "Ropero grande", depthRatio: 0.1 },
      ],
      views: [
        {
          photoIndex: 0, facing: "north", locked: [{ kind: "door", label: "Puerta", wall: "far", box: box(100, 140, 310, 880), coveredByCurtain: false }],
          furniture: [], openings: [{ kind: "door", wall: "far", offsetRatio: 0.05, spanRatio: 0.25 }],
        },
        {
          photoIndex: 1, facing: "south", locked: [], furniture: [],
          openings: [{ kind: "window", wall: "far", offsetRatio: 0.14, spanRatio: 0.64 }],
        },
      ],
    }, { photoCount: 2, widthCm: 300, lengthCm: null });

    expect(analysis.inferredOpenings).toContainEqual({ kind: "door", wall: "north", offsetRatio: 0.05, spanRatio: 0.25 });
    const window = analysis.inferredOpenings!.find((opening) => opening.kind === "window")!;
    expect(window.wall).toBe("south");
    expect(window.offsetRatio).toBeCloseTo(0.22, 5);
    expect(analysis.views).toHaveLength(2);
    expect(analysis.views![0]!.locked).toHaveLength(1);
    expect(analysis.estimatedWidthCm).toBe(300);
    expect(analysis.estimatedLengthCm).toBe(310);
    expect(analysis.existingFeatures).toEqual(["Interruptor de luz (foto 1)"]);
    expect(analysis.inferredProjections!.map((p) => p.label)).toEqual(["Pilar adosado"]);
  });

  it("ignores duplicated or out-of-range raw views when deriving openings", () => {
    const base = { locked: [], furniture: [] };
    const analysis = finalizeSpatialAnalysis({
      estimatedWidthCm: 250, estimatedLengthCm: 310, naturalLightDirection: "", existingFeatures: [], recommendedZones: [],
      inferredProjections: [],
      views: [
        { photoIndex: 0, facing: "north", ...base, openings: [{ kind: "door", wall: "far", offsetRatio: 0.1, spanRatio: 0.2 }] },
        { photoIndex: 0, facing: "south", ...base, openings: [{ kind: "window", wall: "far", offsetRatio: 0.1, spanRatio: 0.2 }] },
        { photoIndex: 2, facing: "east", ...base, openings: [{ kind: "window", wall: "far", offsetRatio: 0.1, spanRatio: 0.2 }] },
      ],
    }, { photoCount: 1, widthCm: null, lengthCm: null });
    expect(analysis.inferredOpenings).toHaveLength(1);
    expect(analysis.inferredOpenings![0]!.kind).toBe("door");
  });
  it("upgrades a frontal far-wall door mislabeled as left wall using its locked box", () => {
    const analysis = finalizeSpatialAnalysis({
      estimatedWidthCm: 280, estimatedLengthCm: 320, naturalLightDirection: "", existingFeatures: [], recommendedZones: [],
      inferredProjections: [],
      views: [
        {
          photoIndex: 0, facing: "north",
          locked: [{ kind: "door", label: "Puerta", wall: "left", box: box(0, 100, 300, 900), coveredByCurtain: false }],
          furniture: [],
          openings: [{ kind: "door", wall: "left", offsetRatio: 0, spanRatio: 0.3 }],
        },
      ],
    }, { photoCount: 1, widthCm: 280, lengthCm: 320 });
    expect(analysis.inferredOpenings).toEqual([{ kind: "door", wall: "north", offsetRatio: 0, spanRatio: 0.3 }]);
  });
});

describe("spatial prompt", () => {
  it("asks for boxes that fit only the leaf and frame of doors and windows", () => {
    expect(spacePrompts.spatial).toContain("exclusivamente a la hoja y el marco");
    expect(spacePrompts.spatial).toContain("sin incluir pared pintada alrededor, techo ni piso");
  });
});
