import { describe, expect, it } from "bun:test";
import type { PlacedFurniture, SpatialView } from "@deskathon/shared";
import { buildReviewPrompt, buildViewPrompt, finishesFor } from "./visualPrompt";
import { buildViewFurniturePlan } from "./views";

const room = { widthCm: 280, lengthCm: 320 };
const item = (name: string, category: string, x: number, y: number, w: number, d: number): PlacedFurniture => ({
  id: name, category, name, isKept: false, widthCm: w, depthCm: d, dimensionsVerified: true, price: 0, currency: "PEN",
  storeName: null, sourceUrl: null, xCm: x, yCm: y, rotationDeg: 0, fitStatus: "ok", fitNote: "",
});
const items = [
  item("Cama", "Cama", 90, 0, 190, 140), item("Escritorio", "Escritorio", 0, 240, 100, 50),
  item("Silla", "Silla", 0, 120, 50, 50), item("Ropero", "Ropero", 220, 280, 60, 40),
];
const view: SpatialView = {
  photoIndex: 0, facing: "north",
  locked: [
    { kind: "door", label: "Puerta de aluminio", wall: "far", box: { x0: 0.1, y0: 0.14, x1: 0.31, y1: 0.88 }, coveredByCurtain: false },
    { kind: "switch", label: "Interruptor", wall: "far", box: { x0: 0.336, y0: 0.38, x1: 0.364, y1: 0.43 }, coveredByCurtain: false },
  ],
  furniture: [],
};
const base = (overrides: Partial<Parameters<typeof buildViewPrompt>[0]> = {}) => buildViewPrompt({
  style: "setup-limpio", view, furniture: buildViewFurniturePlan(items, room, view.facing), depthCm: 320, hasAnchor: false, ...overrides,
});

describe("buildViewPrompt", () => {
  it("puts locked elements before any furniture instruction", () => {
    const prompt = base();
    expect(prompt.indexOf("LOCKED ELEMENTS")).toBeLessThan(prompt.indexOf("PLACE IN THIS VIEW"));
    expect(prompt.slice(0, 200)).toContain("Image 1 is the photograph to edit");
  });

  it("describes each locked element with image percentages", () => {
    const prompt = base();
    expect(prompt).toContain('door "Puerta de aluminio" at x 10–31%, y 14–88% of image 1');
    expect(prompt).toContain("keep the door leaf, frame and handle exactly as they are");
    expect(prompt).toContain("keep it visible at the same spot");
  });

  it("uses the curtain rule only for curtained windows", () => {
    const curtained: SpatialView = { ...view, locked: [{ kind: "window", label: "Ventana", wall: "far", box: { x0: 0.5, y0: 0.1, x1: 0.9, y1: 0.6 }, coveredByCurtain: true }] };
    expect(base({ view: curtained })).toContain("keep the window opening and curtain rod in place");
    const bare: SpatialView = { ...curtained, locked: [{ ...curtained.locked[0]!, coveredByCurtain: false }] };
    expect(base({ view: bare })).toContain("keep the frame and glass exactly as they are");
    expect(base({ view: bare })).toContain("Only restyle curtains over an existing locked window");
  });

  it("forbids new windows and curtains and keeps Nordic finishes free of curtain instructions", () => {
    const prompt = base({ style: "nordico-calido" });
    const finishes = prompt.slice(prompt.indexOf("FINISHES"), prompt.indexOf("OUTPUT"));
    expect(finishes).not.toMatch(/curtains|blinds|curtain rods/i);
    expect(finishes).toContain("fully covering the previous paint");
    expect(prompt).toContain("Do not add any new windows, curtains, blinds, or curtain rods on solid walls");
  });

  it("locks a side pillar and wall step with their floor-to-ceiling relief", () => {
    const box = { x0: 0, y0: 0, x1: 0.1, y1: 1 };
    const prompt = base({ view: { ...view, locked: [
      { kind: "pillar", label: "Pilar izquierdo", wall: "left", box, coveredByCurtain: false },
      { kind: "wall_step", label: "Mocheta", wall: "right", box, coveredByCurtain: false },
    ] } });
    expect(prompt).toContain('pillar "Pilar izquierdo" at x 0–10%, y 0–100% of image 1: preserve its exact vertical edges, width and 3D relief from floor to ceiling');
    expect(prompt).toContain('wall_step "Mocheta" at x 0–10%, y 0–100% of image 1: preserve its exact vertical edges, width and 3D relief from floor to ceiling');
  });

  it("lists hidden pieces only under NOT IN THIS VIEW", () => {
    const prompt = base();
    const place = prompt.indexOf("PLACE IN THIS VIEW");
    const notIn = prompt.indexOf("NOT IN THIS VIEW");
    expect(place).toBeGreaterThan(-1);
    expect(notIn).toBeGreaterThan(place);
    expect(prompt.slice(place, notIn)).not.toContain("Ropero");
    expect(prompt.slice(notIn)).toContain("Ropero");
  });

  it("mentions image 2 only when an anchor exists", () => {
    expect(base()).not.toContain("Image 2");
    expect(base({ hasAnchor: true })).toContain("Image 2 is the approved redesign");
  });

  it("uses identical finishes for every view of the same style", () => {
    const line = (prompt: string) => prompt.split("\n").find((l) => l.startsWith("Walls:"));
    const other: SpatialView = { photoIndex: 1, facing: "south", locked: [], furniture: [] };
    const second = base({ view: other, furniture: buildViewFurniturePlan(items, room, "south"), hasAnchor: true });
    expect(line(base())).toBeDefined();
    expect(line(base())).toBe(line(second));
  });

  it("never includes product-search text or plan coordinates of openings", () => {
    const prompt = base();
    expect(prompt).not.toContain("Busca");
    expect(prompt).not.toContain("cm from its");
  });

  it("adds the visual instruction only when provided", () => {
    expect(base({ visualInstruction: "más luz cálida" })).toContain("Visual adjustment requested (overrides FINISHES where specified and must respect locked elements): más luz cálida");
    expect(base()).not.toContain("Visual adjustment requested");
  });

  it("falls back to a generic lock sentence when the view has no locked elements", () => {
    const prompt = base({ view: { ...view, locked: [] } });
    expect(prompt).toContain("Every door, window, light switch, wall step and pillar visible in image 1 stays exactly where it is");
  });

  it("keeps existing furniture when the facing is unknown", () => {
    const prompt = base({ view: { ...view, facing: null }, furniture: { visible: [], hidden: [] } });
    expect(prompt).toContain("Keep the existing furniture where it is");
    expect(prompt).not.toContain("PLACE IN THIS VIEW");
    expect(prompt).toContain("The camera direction of this photo is unknown.");
  });

  it("states that no new freestanding furniture is visible when nothing falls in frame", () => {
    expect(base({ furniture: { visible: [], hidden: [] } })).toContain("No new freestanding furniture is visible in this view.");
  });

  it("lists detected loose pieces to remove with image percentages", () => {
    const withLoose: SpatialView = { ...view, furniture: [{ label: "Ropero oscuro", box: { x0: 0.5, y0: 0.2, x1: 0.8, y1: 0.9 } }] };
    expect(base({ view: withLoose })).toContain("Ropero oscuro (x 50–80%, y 20–90%)");
  });

  it("describes the camera orientation", () => {
    expect(base()).toContain("The camera faces the north wall of the floor plan. Image left is the west wall and image right is the east wall; the south wall is behind the camera.");
  });

  it("appends the correction before the output block", () => {
    const prompt = base({ correction: "Restore the door" });
    expect(prompt).toContain("FIX FROM THE PREVIOUS ATTEMPT: Restore the door");
    expect(prompt.indexOf("FIX FROM THE PREVIOUS ATTEMPT")).toBeLessThan(prompt.indexOf("OUTPUT"));
  });
});

describe("kept furniture", () => {
  const keptWardrobe = { ...item("Ropero oscuro", "Ropero", 220, 280, 60, 40), isKept: true };
  const withLoose: SpatialView = {
    ...view,
    furniture: [
      { label: "Ropero oscuro", box: { x0: 0.5, y0: 0.2, x1: 0.8, y1: 0.9 } },
      { label: "Silla negra", box: { x0: 0.1, y0: 0.6, x1: 0.2, y1: 0.9 } },
    ],
  };

  it("does not list a kept piece under REMOVE FROM IMAGE 1 but keeps removing other loose pieces", () => {
    const prompt = base({ view: withLoose, keptItems: [keptWardrobe] });
    const remove = prompt.slice(prompt.indexOf("REMOVE FROM IMAGE 1"), prompt.indexOf("KEEP FROM IMAGE 1"));
    const keep = prompt.slice(prompt.indexOf("KEEP FROM IMAGE 1"), prompt.indexOf("PLACE IN THIS VIEW"));
    expect(remove).not.toContain("Ropero oscuro");
    expect(remove).toContain("Silla negra (x 10–20%, y 60–90%)");
    expect(keep).toContain("Ropero oscuro (x 50–80%, y 20–90%)");
    expect(keep).toContain("exactly as they are");
    expect(keep).not.toContain("Silla negra");
  });

  it("keeps removing every loose piece when nothing is kept", () => {
    const prompt = base({ view: withLoose });
    expect(prompt).toContain("Ropero oscuro (x 50–80%, y 20–90%)");
    expect(prompt).not.toContain("KEEP FROM IMAGE 1");
  });

  it("describes a visible kept piece as already existing, not as a new purchase", () => {
    const visibleKept = { ...item("Cama", "Cama", 90, 0, 190, 140), isKept: true };
    const plan = buildViewFurniturePlan([visibleKept], room, "north");
    const prompt = base({ furniture: plan, keptItems: [visibleKept] });
    expect(prompt).toContain("the user's existing piece, keep it exactly as in image 1");
  });
});

describe("buildReviewPrompt", () => {
  it("tells the reviewer which image is which before the editor instructions", () => {
    const prompt = buildReviewPrompt(base({ hasAnchor: true }), true);
    expect(prompt.indexOf("Image 1 is the original photo")).toBeLessThan(prompt.indexOf("IMAGE ROLES"));
    expect(prompt).toContain("Image 2 is the generated render to validate");
    expect(prompt).toContain("Image 3 is the approved style anchor");
    expect(prompt).toContain("Instructions given to the image editor; there image 2 means the style anchor, which is image 3 here");
    expect(prompt).toContain("LOCKED ELEMENTS");
  });

  it("omits the anchor image when there is none", () => {
    const prompt = buildReviewPrompt(base(), false);
    expect(prompt).not.toContain("Image 3");
    expect(prompt).toContain("Instructions given to the image editor");
  });
});

describe("finishesFor", () => {
  it("returns the fixed sheet for known styles and a generic one otherwise", () => {
    expect(finishesFor("japandi").walls).toContain("#D6CFC2");
    expect(finishesFor("estilo-raro").styleRequest).toContain("estilo-raro");
  });

  it("carries the preset palette and prioritizes the user's custom details", () => {
    const prompt = base({ style: "japandi · paredes terracota, estantería nogal" });
    expect(prompt).toContain("#D6CFC2");
    expect(prompt).toContain("User style request (prioritize these colors, materials and mood): paredes terracota, estantería nogal");
  });

  it("uses the free-text materials and lighting without prescribing preset finishes", () => {
    const prompt = base({ style: "Paredes arena, baldosa de barro, lino verde y luz cálida" });
    expect(prompt).toContain("Paredes arena, baldosa de barro, lino verde y luz cálida");
    expect(prompt).toContain("no new ceiling fixtures");
    expect(prompt).not.toMatch(/clean light paint|light wood planks|#[A-F0-9]{6}/i);
  });
});
