import { describe, expect, it } from "bun:test";
import { solveRoomLayout, type FurnitureCandidate } from "./physics";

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
    ["door", "north", 80],
    ["door", "south", 80],
    ["window", "north", 30],
    ["window", "south", 30],
  ] as const)("keeps the %s access strip on the %s wall free", (kind, wall, accessCm) => {
    const result = solveRoomLayout({
      widthCm: 150,
      lengthCm: 160,
      openings: [{ id: "opening", kind, wall, offsetCm: 0, widthCm: 90 }],
      candidates: [{ ...cabinet("cabinet"), depthCm: 160 - accessCm }],
    });

    expect(result.physics.status).toBe("ok");
    expect(result.items[0]?.yCm).toBe(wall === "north" ? accessCm : 0);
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
