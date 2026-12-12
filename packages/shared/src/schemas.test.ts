import { expect, test } from "bun:test";
import { describeSpaceStyle } from "./constants";
import { createSpaceProjectSchema, iterateSpaceSchema, spaceViewRenderSchema, spatialViewSchema } from "./schemas";

test("spaceViewRenderSchema accepts a failed view with a null image", () => {
  expect(spaceViewRenderSchema.parse({ photoIndex: 1, facing: null, image: null, status: "failed", note: "x", attempts: 2, anchored: false }).image).toBeNull();
});

test("spatialViewSchema rejects a fourth photo", () => {
  expect(spatialViewSchema.safeParse({ photoIndex: 3, facing: "north", locked: [], furniture: [] }).success).toBe(false);
});

test("createSpaceProjectSchema accepts image data URLs and rejects other strings", () => {
  const base = { title: "Cuarto", goal: "dormir", style: "japandi", budgetAmount: 1500 };
  expect(createSpaceProjectSchema.safeParse({ ...base, photos: ["data:image/jpeg;base64,AAAA"] }).success).toBe(true);
  expect(createSpaceProjectSchema.safeParse({ ...base, photos: ["javascript:alert(1)"] }).success).toBe(false);
  expect(createSpaceProjectSchema.safeParse({ ...base, photos: Array(4).fill("data:image/png;base64,AAAA") }).success).toBe(false);
});

test("describeSpaceStyle handles presets with and without custom details", () => {
  expect(describeSpaceStyle("nordico-calido")).toEqual({
    presetId: "nordico-calido", label: "Nórdico Cálido", customDetails: "",
    promptSummary: "Nórdico Cálido: Madera clara, lino, luz suave",
  });
  const style = describeSpaceStyle("nordico-calido · paredes beige y detalles negro mate");
  expect(style.presetId).toBe("nordico-calido");
  expect(style.customDetails).toBe("paredes beige y detalles negro mate");
  expect(style.promptSummary).toContain("Detalles prioritarios: paredes beige");
});

test("describeSpaceStyle preserves free text with a middle dot", () => {
  const text = "Minimalista cálido · paredes arena, madera nogal y luz cálida";
  expect(describeSpaceStyle(text)).toEqual({
    presetId: null, label: "Estilo personalizado", customDetails: text, promptSummary: text,
  });
});

test("both space inputs allow a 240-character style and reject longer text", () => {
  const create = { title: "Cuarto", goal: "dormir", budgetAmount: 1500, photos: ["data:image/jpeg;base64,AAAA"] };
  const style = "a".repeat(240);
  expect(createSpaceProjectSchema.safeParse({ ...create, style }).success).toBe(true);
  expect(iterateSpaceSchema.safeParse({ style }).success).toBe(true);
  expect(createSpaceProjectSchema.safeParse({ ...create, style: style + "a" }).success).toBe(false);
  expect(iterateSpaceSchema.safeParse({ style: style + "a" }).success).toBe(false);
});
