import { describe, expect, it } from "bun:test";
import type { InferredOpening, PlacedFurniture, ViewRelativeWall, WallSide } from "@deskathon/shared";
import {
  buildViewFurniturePlan, deriveInferredOpenings, describeViewFurniture, fixedArchitecture, matchesKeptItem,
  normalizeSpatialViews, projectRectToView, toPlanOpening, type RawSpatialView,
} from "./views";

const O = 0.1;
const S = 0.3;
const SAME = O;
const MIRRORED = 1 - O - S;

describe("toPlanOpening", () => {
  const rows: Array<[WallSide, ViewRelativeWall, WallSide, number]> = [
    ["north", "far", "north", SAME], ["north", "left", "west", MIRRORED], ["north", "right", "east", SAME],
    ["south", "far", "south", MIRRORED], ["south", "left", "east", SAME], ["south", "right", "west", MIRRORED],
    ["east", "far", "east", SAME], ["east", "left", "north", SAME], ["east", "right", "south", MIRRORED],
    ["west", "far", "west", MIRRORED], ["west", "left", "south", MIRRORED], ["west", "right", "north", SAME],
  ];
  it.each(rows)("facing %s, %s wall -> plan %s", (facing, relative, wall, offset) => {
    const result = toPlanOpening(facing, relative, O, S);
    expect(result.wall).toBe(wall);
    expect(result.offsetRatio).toBeCloseTo(offset, 8);
    expect(result.spanRatio).toBe(S);
  });

  it("converts the mirrored window of a south-facing photo", () => {
    const result = toPlanOpening("south", "far", 0.14, 0.64);
    expect(result.wall).toBe("south");
    expect(result.offsetRatio).toBeCloseTo(0.22, 5);
    expect(result.spanRatio).toBe(0.64);
  });

  it("clamps the offset to the wall", () => {
    expect(toPlanOpening("north", "far", 0.9, 0.3).offsetRatio).toBeCloseTo(0.7, 8);
  });

  it("clamps ratios that the LLM schema no longer bounds", () => {
    expect(toPlanOpening("north", "far", -0.2, 1.7)).toEqual({ wall: "north", offsetRatio: 0, spanRatio: 1 });
    const tiny = toPlanOpening("south", "far", 0.5, 0);
    expect(tiny.spanRatio).toBeGreaterThan(0);
    expect(tiny.offsetRatio).toBeLessThanOrEqual(1 - tiny.spanRatio);
  });
});

describe("deriveInferredOpenings", () => {
  it("merges the same window seen from two views and prefers the frontal one", () => {
    const result = deriveInferredOpenings([
      { facing: "north", openings: [{ kind: "window", wall: "right", offsetRatio: 0.3, spanRatio: 0.3 }] },
      { facing: "east", openings: [{ kind: "window", wall: "far", offsetRatio: 0.32, spanRatio: 0.3 }] },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.wall).toBe("east");
    expect(result[0]!.offsetRatio).toBeCloseTo(0.32, 8);
  });

  it("ignores views without facing", () => {
    const result = deriveInferredOpenings([
      { facing: null, openings: [{ kind: "door", wall: "far", offsetRatio: 0.1, spanRatio: 0.2 }] },
    ]);
    expect(result).toEqual([] as InferredOpening[]);
  });

  it("keeps distinct openings on the same wall", () => {
    const result = deriveInferredOpenings([
      { facing: "north", openings: [
        { kind: "door", wall: "far", offsetRatio: 0.05, spanRatio: 0.2 },
        { kind: "door", wall: "far", offsetRatio: 0.6, spanRatio: 0.2 },
      ] },
    ]);
    expect(result).toHaveLength(2);
  });
});

describe("normalizeSpatialViews", () => {
  const box = (xmin: number, ymin: number, xmax: number, ymax: number) => ({ xmin, ymin, xmax, ymax });
  it("forces photo 0 to face north, fills missing views and clamps boxes", () => {
    const raw: RawSpatialView[] = [{
      photoIndex: 0, facing: "east",
      locked: [
        { kind: "door", label: "Puerta", wall: "far", box: box(100, 140, 310, 880), coveredByCurtain: true },
        { kind: "other", label: "Muro entero", wall: "far", box: box(0, 0, 1000, 1000), coveredByCurtain: false },
        { kind: "switch", label: "Degenerado", wall: "far", box: box(500, 400, 500, 450), coveredByCurtain: false },
        { kind: "beam", label: "Viga", wall: "ceiling", box: box(100, 0, 400, 80), coveredByCurtain: false },
      ],
      furniture: [{ label: "Cama", box: box(300, 500, 900, 1200) }, { label: "Invertido", box: box(600, 600, 500, 700) }],
      openings: [],
    }];
    const views = normalizeSpatialViews(raw, 2);
    expect(views).toHaveLength(2);
    expect(views[0]!.facing).toBe("north");
    expect(views[0]!.locked.map((l) => l.label)).toEqual(["Puerta", "Viga"]);
    expect(views[0]!.locked[0]!.coveredByCurtain).toBe(false);
    expect(views[0]!.locked[0]!.box).toEqual({ x0: 0.1, y0: 0.14, x1: 0.31, y1: 0.88 });
    expect(views[0]!.locked[1]!.wall).toBeNull();
    expect(views[0]!.furniture).toEqual([{ label: "Cama", box: { x0: 0.3, y0: 0.5, x1: 0.9, y1: 1 } }]);
    expect(views[1]).toEqual({ photoIndex: 1, facing: null, locked: [], furniture: [] });
  });

  it("enforces the limits the LLM schema no longer carries", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ label: `  Mueble ${i}  `, box: box(100, 100, 300, 300) }));
    const raw: RawSpatialView[] = [{
      photoIndex: 0, facing: "north",
      locked: [
        ...Array.from({ length: 12 }, (_, i) => ({ kind: "door" as const, label: `Puerta ${i}`, wall: "far" as const, box: box(10, 10, 100, 300), coveredByCurtain: false })),
        { kind: "door", label: "   ", wall: "far", box: box(10, 10, 100, 300), coveredByCurtain: false },
        { kind: "window", label: "x".repeat(200), wall: "left", box: box(-50, 10, 1200, 300), coveredByCurtain: false },
      ],
      furniture: many, openings: [],
    }];
    const [view] = normalizeSpatialViews(raw, 1);
    expect(view!.locked).toHaveLength(10);
    expect(view!.locked.every((element) => element.label.trim().length > 0)).toBe(true);
    expect(view!.furniture).toHaveLength(10);
    expect(view!.furniture[0]!.label).toBe("Mueble 0");
    const clipped = normalizeSpatialViews([{ ...raw[0]!, locked: [raw[0]!.locked[13]!] }], 1)[0]!.locked[0]!;
    expect(clipped.label).toHaveLength(80);
    expect(clipped.box).toEqual({ x0: 0, y0: 0.01, x1: 1, y1: 0.3 });
  });

  it("uses the first view of each index and ignores out-of-range ones", () => {
    const base = { locked: [], furniture: [], openings: [] };
    const views = normalizeSpatialViews([
      { photoIndex: 1, facing: "south", ...base },
      { photoIndex: 1, facing: "east", ...base },
      { photoIndex: 2, facing: "west", ...base },
    ], 2);
    expect(views.map((v) => v.facing)).toEqual(["north", "south"]); // photo 0 always defines north
  });
});

const room = { widthCm: 280, lengthCm: 320 };
const item = (name: string, category: string, x: number, y: number, w: number, d: number, rotationDeg: 0 | 90 = 0, extra: Partial<PlacedFurniture> = {}): PlacedFurniture => ({
  id: name, category, name, isKept: false, widthCm: rotationDeg === 0 ? w : d, depthCm: rotationDeg === 0 ? d : w,
  dimensionsVerified: true, price: 0, currency: "PEN", storeName: null, sourceUrl: null,
  xCm: x, yCm: y, rotationDeg, fitStatus: "ok", fitNote: "", ...extra,
});
const evidence = [
  item("Cama", "Cama", 90, 0, 190, 140),
  item("Escritorio", "Escritorio", 0, 240, 100, 50),
  item("Silla", "Silla", 0, 120, 50, 50),
  item("Ropero", "Ropero", 220, 280, 60, 40),
];

describe("projectRectToView", () => {
  const rect = { x: 0, y: 240, width: 100, depth: 50 };
  it("maps a rect for each facing", () => {
    const north = projectRectToView(rect, room, "north");
    expect(north.u0).toBeCloseTo(0, 5); expect(north.u1).toBeCloseTo(100 / 280, 5); expect(north.v0).toBeCloseTo(0.75, 5);
    const south = projectRectToView(rect, room, "south");
    expect(south.u0).toBeCloseTo(1 - 100 / 280, 5); expect(south.u1).toBeCloseTo(1, 5); expect(south.v0).toBeCloseTo(1 - 290 / 320, 5);
    const east = projectRectToView(rect, room, "east");
    expect(east.u0).toBeCloseTo(0.75, 5); expect(east.u1).toBeCloseTo(290 / 320, 5); expect(east.v0).toBeCloseTo(1 - 100 / 280, 5);
    const west = projectRectToView(rect, room, "west");
    expect(west.u0).toBeCloseTo(1 - 290 / 320, 5); expect(west.u1).toBeCloseTo(0.25, 5); expect(west.v0).toBeCloseTo(0, 5);
  });
});

describe("buildViewFurniturePlan", () => {
  it("hides pieces near the camera wall (evidence v2, facing north)", () => {
    const { visible, hidden } = buildViewFurniturePlan(evidence, room, "north");
    expect(hidden.map((h) => h.name).sort()).toEqual(["Escritorio", "Ropero"]);
    const bed = visible.find((p) => p.item.name === "Cama")!;
    expect(bed.anchor).toBe("far");
    expect(bed.rect.u0).toBeCloseTo(90 / 280, 3);
    expect(visible.find((p) => p.item.name === "Silla")!.anchor).toBe("left");
  });

  it("shows the bed partially and the chair on the right wall when facing south", () => {
    const { visible } = buildViewFurniturePlan(evidence, room, "south");
    const byName = (n: string) => visible.find((p) => p.item.name === n)!;
    expect(byName("Cama").partial).toBe(true);
    expect(byName("Silla").anchor).toBe("right");
    expect(byName("Ropero").anchor).toBe("far");
    expect(byName("Ropero").rect.u1).toBeCloseTo(0.214, 2);
    expect(byName("Escritorio").anchor).toBe("far");
  });

  it("keeps far-wall pieces visible in a 180 cm deep room", () => {
    const { visible, hidden } = buildViewFurniturePlan([item("Cama", "Cama", 0, 0, 140, 190)], { widthCm: 150, lengthCm: 180 }, "north");
    expect(hidden).toHaveLength(0);
    expect(visible).toHaveLength(1);
  });

  it("excludes conflicted items from every view", () => {
    const conflicted = item("Mesa", "Mesa", 0, 0, 100, 50, 0, { fitStatus: "conflict" });
    for (const facing of ["north", "south", "east", "west"] as const) {
      const plan = buildViewFurniturePlan([conflicted], room, facing);
      expect(plan.visible).toHaveLength(0);
      expect(plan.hidden).toHaveLength(0);
    }
  });

  it("returns no plan for a null facing", () => {
    expect(buildViewFurniturePlan(evidence, room, null)).toEqual({ visible: [], hidden: [] });
  });
});

describe("describeViewFurniture", () => {
  it("describes far, side and free placements", () => {
    const { visible } = buildViewFurniturePlan(evidence, room, "south");
    const bed = describeViewFurniture(visible.find((p) => p.item.name === "Cama")!, 320);
    expect(bed).toContain("Cama (Cama)");
    expect(bed).toContain("it continues out of frame toward the camera");
    const chair = describeViewFurniture(visible.find((p) => p.item.name === "Silla")!, 320);
    expect(chair).toContain("along the right wall");
    const desk = describeViewFurniture(visible.find((p) => p.item.name === "Escritorio")!, 320);
    expect(desk).toContain("against the far wall, right part");
    const free = describeViewFurniture({ item: evidence[0]!, rect: { u0: 0.3, u1: 0.5, v0: 0.4, v1: 0.6 }, anchor: "free", partial: false }, 320);
    expect(free).toContain("free-standing, centered 40% from the left and 50% of the depth from the far wall");
  });
});

describe("fixedArchitecture", () => {
  it("drops movable furniture", () => {
    expect(fixedArchitecture(["Armario de madera en pared north", "Interruptor de luz (foto 1)"])).toEqual(["Interruptor de luz (foto 1)"]);
  });
});

describe("matchesKeptItem", () => {
  const kept = [{ name: "Ropero de 2 puertas batientes de melamina", category: "Ropero" }];
  it("matches a detected label to a kept item by category or main noun", () => {
    expect(matchesKeptItem("Ropero oscuro", kept)).toBe(true);
    expect(matchesKeptItem("ROPEROS de madera", kept)).toBe(true);
    expect(matchesKeptItem("Armario de madera", [{ name: "Armario blanco", category: "Closet" }])).toBe(true);
  });
  it("does not match unrelated pieces or generic words", () => {
    expect(matchesKeptItem("Silla negra", kept)).toBe(false);
    expect(matchesKeptItem("Escritorio de madera", [{ name: "Cama de madera", category: "Cama" }])).toBe(false);
    expect(matchesKeptItem("Silla", [])).toBe(false);
  });
});
