import { describe, expect, it } from "bun:test";
import { PHYSICS_RULES } from "@deskathon/shared";
import { isTallFurniture, solveRoomLayout, type FurnitureCandidate } from "./physics";

function cabinet(id: string): FurnitureCandidate {
  return {
    id,
    category: "storage",
    name: id,
    isKept: false,
    widthCm: 150,
    depthCm: 100,
    dimensionsVerified: true,
    price: 0,
    currency: "PEN",
    storeName: null,
    sourceUrl: null,
  };
}

describe("solveRoomLayout", () => {
  it("places a bed and compact desk inside a 320x400 room without collisions", () => {
    const result = solveRoomLayout({
      widthCm: 320,
      lengthCm: 400,
      openings: [{ id: "door-1", kind: "door", wall: "south", offsetCm: 20, widthCm: 85 }],
      candidates: [
        {
          id: "bed",
          category: "cama",
          name: "Cama 2 plazas",
          isKept: true,
          widthCm: 140,
          depthCm: 190,
          dimensionsVerified: true,
          price: 0,
          currency: "PEN",
          storeName: null,
          sourceUrl: null,
        },
        {
          id: "desk",
          category: "escritorio",
          name: "Escritorio compacto 110cm",
          isKept: false,
          widthCm: 110,
          depthCm: 55,
          dimensionsVerified: true,
          price: 399,
          currency: "PEN",
          storeName: "Sodimac",
          sourceUrl: null,
        },
      ],
    });

    expect(result.physics.status).toBe("ok");
    expect(result.physics.collisions).toHaveLength(0);
    expect(result.oversizedItemIds).toHaveLength(0);
    expect(result.items).toHaveLength(2);
    expect(result.physics.minClearanceCm).toBeGreaterThanOrEqual(60);
  });

  it("flags a collision and identifies oversized item when furniture exceeds room capacity", () => {
    const result = solveRoomLayout({
      widthCm: 200,
      lengthCm: 220,
      openings: [{ id: "door-1", kind: "door", wall: "south", offsetCm: 10, widthCm: 80 }],
      candidates: [
        {
          id: "king-bed",
          category: "cama",
          name: "Cama King",
          isKept: true,
          widthCm: 200,
          depthCm: 200,
          dimensionsVerified: true,
          price: 0,
          currency: "PEN",
          storeName: null,
          sourceUrl: null,
        },
        {
          id: "huge-desk",
          category: "escritorio",
          name: "Escritorio gigante 160cm",
          isKept: false,
          widthCm: 160,
          depthCm: 80,
          dimensionsVerified: true,
          price: 700,
          currency: "PEN",
          storeName: "Tienda",
          sourceUrl: null,
        },
      ],
    });

    expect(result.physics.status).toBe("conflict");
    expect(result.oversizedItemIds).toContain("huge-desk");
  });

  it.each([
    [60, "ok"],
    [59, "tight"],
    [45, "tight"],
    [44, "conflict"],
  ] as const)("reports a %i cm gap as %s", (clearance, status) => {
    const result = solveRoomLayout({
      widthCm: 150,
      lengthCm: 200 + clearance,
      openings: [],
      candidates: [cabinet("first"), cabinet("second")],
    });

    expect(result.physics.status).toBe(status);
    expect(result.physics.minClearanceCm).toBe(clearance);
    expect(result.items[1]?.fitStatus).toBe(status);
  });

  it.each([
    ["door", "north", 90 + PHYSICS_RULES.minPassClearanceCm],
    ["door", "south", 90 + PHYSICS_RULES.minPassClearanceCm],
    ["window", "north", 30],
    ["window", "south", 30],
  ] as const)("keeps the %s access strip on the %s wall free", (kind, wall, accessCm) => {
    const result = solveRoomLayout({
      widthCm: 150,
      lengthCm: 230,
      openings: [{ id: "opening", kind, wall, offsetCm: 0, widthCm: 90 }],
      candidates: [{ ...cabinet("cabinet"), depthCm: 230 - accessCm }],
    });

    expect(result.physics.status).toBe("ok");
    expect(result.items[0]?.yCm).toBe(wall === "north" ? accessCm : 0);
  });

  it("projects inferred openings onto the walls and keeps the door swing free when no measurements were entered", () => {
    const result = solveRoomLayout({
      widthCm: 150,
      lengthCm: 240,
      openings: [],
      inferredOpenings: [
        { kind: "door", wall: "north", offsetRatio: 0.1, spanRatio: 0.6 },
        { kind: "window", wall: "west", offsetRatio: 0.25, spanRatio: 0.25 },
      ],
      candidates: [{ ...cabinet("cabinet"), depthCm: 70 }],
    });

    expect(result.openingsEstimated).toBe(true);
    expect(result.openings).toEqual([
      { id: "inferred-1", kind: "door", wall: "north", offsetCm: 15, widthCm: 90 },
      { id: "inferred-2", kind: "window", wall: "west", offsetCm: 60, widthCm: 60 },
    ]);
    expect(result.items[0]).toMatchObject({ xCm: 0, rotationDeg: 0, fitStatus: "ok" });
    expect(result.items[0]!.yCm).toBeGreaterThanOrEqual(90 + PHYSICS_RULES.minPassClearanceCm); // door swing + passage
  });

  it("uses exact openings in preference to inferred openings", () => {
    const door = { id: "manual", kind: "door", wall: "east", offsetCm: 40, widthCm: 95 } as const;
    const result = solveRoomLayout({
      widthCm: 260,
      lengthCm: 160,
      openings: [door],
      inferredOpenings: [{ kind: "door", wall: "west", offsetRatio: 0, spanRatio: 0.6 }],
      candidates: [{ ...cabinet("cabinet"), widthCm: 105, depthCm: 105 }],
    });

    expect(result.openings).toEqual([door]);
    expect(result.openingsEstimated).toBe(false);
    expect(result.items[0]).toMatchObject({ xCm: 0, yCm: 0, rotationDeg: 0, fitStatus: "ok" });
  });

  it("reserves and reports the same footprint for an inferred pillar", () => {
    const result = solveRoomLayout({
      widthCm: 200,
      lengthCm: 160,
      openings: [],
      inferredProjections: [{ label: "Pilar", wall: "west", offsetRatio: 0, spanRatio: 0.25, depthRatio: 0.25 }],
      candidates: [cabinet("cabinet")],
    });

    expect(result.fixedObstacles).toEqual([{ label: "Pilar", xCm: 0, yCm: 0, widthCm: 50, depthCm: 40 }]);
    expect(result.items[0]?.fitStatus).toBe("ok");
    expect(result.items[0]!.xCm >= 50 || result.items[0]!.yCm >= 40).toBe(true);
  });

  it("rotates a piece when its unrotated width exceeds the room", () => {
    const result = solveRoomLayout({
      widthCm: 150,
      lengthCm: 220,
      openings: [],
      candidates: [{ ...cabinet("cabinet"), widthCm: 190 }],
    });

    expect(result.physics.status).toBe("ok");
    expect(result.items[0]?.rotationDeg).toBe(90);
  });
});

describe("tall furniture and windows", () => {
  const piece = (category: string, name: string, widthCm: number, depthCm: number): FurnitureCandidate => ({
    id: name, category, name, isKept: false, widthCm, depthCm, dimensionsVerified: true, price: 0,
    currency: "PEN", storeName: null, sourceUrl: null,
  });
  const windowRoom = {
    widthCm: 150, lengthCm: 150, openings: [{ id: "w1", kind: "window" as const, wall: "south" as const, offsetCm: 0, widthCm: 150 }],
  };

  it("keeps tall storage out of the 120 cm band in front of a window", () => {
    const result = solveRoomLayout({ ...windowRoom, candidates: [piece("Ropero", "Ropero de 2 puertas", 80, 45)] });
    expect(result.items[0]!.fitStatus).toBe("conflict");
  });

  it("still lets a desk stand near the window", () => {
    const result = solveRoomLayout({ ...windowRoom, candidates: [piece("Escritorio", "Escritorio", 100, 50)] });
    const [desk] = result.items;
    expect(desk!.fitStatus).not.toBe("conflict");
    expect(desk!.yCm + (desk!.rotationDeg === 0 ? desk!.depthCm : desk!.widthCm)).toBeLessThanOrEqual(120);
  });

  it("does not apply the window strip to tall furniture the user already owns", () => {
    const kept = { ...piece("Ropero", "Ropero oscuro", 80, 45), isKept: true };
    const result = solveRoomLayout({ ...windowRoom, candidates: [kept] });
    expect(result.items[0]!.fitStatus).not.toBe("conflict");
  });

  it("isTallFurniture recognizes storage and ignores desks", () => {
    for (const name of ["Ropero", "Librero", "Estantería"]) expect(isTallFurniture(piece(name, name, 80, 40))).toBe(true);
    for (const name of ["Escritorio", "Silla", "Cama"]) expect(isTallFurniture(piece(name, name, 80, 40))).toBe(false);
  });
});

describe("door clearance", () => {
  const desk: FurnitureCandidate = {
    id: "desk", category: "Escritorio", name: "Escritorio", isKept: false, widthCm: 100, depthCm: 50,
    dimensionsVerified: true, price: 0, currency: "PEN", storeName: null, sourceUrl: null,
  };
  const fullWidthDoor = { id: "d1", kind: "door" as const, wall: "south" as const, offsetCm: 0, widthCm: 150 };

  it("reserves the door swing plus a passage in front of it", () => {
    // 200 cm deep room: swing (150) leaves a 50 cm strip that fits the desk, swing + passage (210) leaves none.
    const result = solveRoomLayout({ widthCm: 150, lengthCm: 200, openings: [fullWidthDoor], candidates: [desk] });
    expect(result.items[0]!.fitStatus).toBe("conflict");
  });

  it("keeps the desk when the room is deep enough for swing plus passage", () => {
    const result = solveRoomLayout({ widthCm: 150, lengthCm: 300, openings: [fullWidthDoor], candidates: [desk] });
    const [placed] = result.items;
    expect(placed!.fitStatus).not.toBe("conflict");
    const depth = placed!.rotationDeg === 0 ? placed!.depthCm : placed!.widthCm;
    expect(placed!.yCm + depth).toBeLessThanOrEqual(300 - (150 + PHYSICS_RULES.minPassClearanceCm));
  });
});
