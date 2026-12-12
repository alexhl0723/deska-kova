import { expect, test } from "bun:test";
import { createSpaceProjectSchema, spaceViewRenderSchema, spatialViewSchema } from "./schemas";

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
