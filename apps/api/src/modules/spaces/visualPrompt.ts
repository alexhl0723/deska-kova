import { describeSpaceStyle, type NormalizedBox, type PlacedFurniture, type SpatialView } from "@deskathon/shared";
import { LOCK_RULES, STYLE_FINISHES, type StyleFinishes } from "../../ai/prompts/spaces";
import { VIEW_FRAMES, describeViewFurniture, matchesKeptItem, type ViewPlacement } from "./views";

export type { StyleFinishes };

export interface ViewPromptInput {
  style: string;
  view: SpatialView;
  furniture: { visible: ViewPlacement[]; hidden: PlacedFurniture[] };
  depthCm: number; // profundidad de la vista, para las frases "cm deep into the room"
  hasAnchor: boolean;
  correction?: string;
  visualInstruction?: string; // solo en la ruta re_render
  keptItems?: Array<Pick<PlacedFurniture, "name" | "category">>; // muebles que el usuario conserva
}

export function finishesFor(style: string): StyleFinishes & { styleRequest?: string } {
  const { presetId, customDetails } = describeSpaceStyle(style);
  const finishes = presetId ? STYLE_FINISHES[presetId] : {
    walls: "apply the requested color and material uniformly over the previous finish",
    floor: "follow the requested color and material or keep the existing finish if unspecified",
    textiles: "follow the requested fabrics, colors and textures on bedding and upholstery",
    lighting: "match the requested atmosphere using existing light sources, no new ceiling fixtures",
    accents: "match the requested furniture finishes while preserving the specified pieces",
  };
  return customDetails
    ? { ...finishes, styleRequest: `User style request (prioritize these colors, materials and mood): ${customDetails}` }
    : finishes;
}

const pct = (value: number) => Math.round(value * 100);
const area = ({ x0, x1, y0, y1 }: NormalizedBox) => `x ${pct(x0)}–${pct(x1)}%, y ${pct(y0)}–${pct(y1)}%`;

export function buildViewPrompt(input: ViewPromptInput): string {
  const { style, view, furniture, depthCm, hasAnchor, correction, visualInstruction, keptItems = [] } = input;
  const { facing } = view;
  const hasWindow = view.locked.some((element) => element.kind === "window");
  const finishes = finishesFor(style);
  const lines: string[] = [];

  lines.push(
    "IMAGE ROLES",
    "Image 1 is the photograph to edit. Keep its exact camera, crop, lens perspective, walls, corners, ceiling lines and every opening.",
    "Keep the exact vertical edges, width and 3D relief of every structural column, pillar and wall step from floor to ceiling, especially those near the outer left/right edges (0-25% or 75-100%) or beside windows and doors. Repaint them with the wall finish; NEVER flatten a stepped corner into a straight two-wall 90-degree corner.",
  );
  if (hasAnchor) {
    lines.push("Image 2 is the approved redesign of the SAME room seen from another camera. Copy only its wall paint, floor material, textiles, furniture finishes and lighting mood. Never copy its geometry, camera, openings or furniture positions into image 1.");
  }

  lines.push("", "LOCKED ELEMENTS (highest priority; they override every other instruction)");
  if (view.locked.length) {
    for (const element of view.locked) {
      const rule = element.kind === "window" && element.coveredByCurtain ? LOCK_RULES.window_curtained : LOCK_RULES[element.kind];
      lines.push(`- ${element.kind} "${element.label}" at ${area(element.box)} of image 1: ${rule}`);
    }
  } else {
    lines.push("- Every door, window, light switch, wall step and pillar visible in image 1 stays exactly where it is, fully visible and uncovered.");
  }
  if (!view.locked.some((element) => element.kind === "pillar" || element.kind === "wall_step")) {
    lines.push("- Preserve any vertical projecting corner column or wall step visible near the left or right image borders from floor to ceiling; place nearby desks or furniture cleanly beside its step without flattening it.");
  }
  lines.push("If a piece of furniture would overlap a locked element or the floor in front of a door, shift it along its wall or leave it out of this view. Never add, remove or move doors, windows or openings.");
  lines.push(hasWindow
    ? "Only restyle curtains over an existing locked window; never add curtains, blinds, rods, or windows on any solid wall."
    : "Do not add any new windows, curtains, blinds, or curtain rods on solid walls; keep existing walls solid painted masonry unless an edge window is already present in image 1.");

  lines.push("", "THIS VIEW");
  if (facing) {
    const frame = VIEW_FRAMES[facing];
    lines.push(`The camera faces the ${facing} wall of the floor plan. Image left is the ${frame.left} wall and image right is the ${frame.right} wall; the ${frame.behind} wall is behind the camera.`);
  } else {
    lines.push("The camera direction of this photo is unknown.");
  }

  lines.push("", "REMOVE FROM IMAGE 1");
  const detected = facing ? view.furniture : [];
  const isKeptPiece = ({ label }: { label: string }) => matchesKeptItem(label, keptItems);
  const loose = detected.filter((piece) => !isKeptPiece(piece)).map(({ label, box }) => `${label} (${area(box)})`);
  const preserved = detected.filter(isKeptPiece).map(({ label, box }) => `${label} (${area(box)})`);
  lines.push(
    `Loose clutter, clothes, bags, boxes and exposed cables${loose.length ? `, and these existing loose pieces: ${loose.join("; ")}` : ""}. Where no new piece is placed, show clean empty wall and floor with the new finishes.`,
  );
  if (preserved.length) {
    lines.push("", "KEEP FROM IMAGE 1", `These existing pieces belong to the user and stay exactly as they are, in place and untouched: ${preserved.join("; ")}.`);
  }

  if (facing) {
    lines.push("", "PLACE IN THIS VIEW (only these freestanding pieces)");
    if (furniture.visible.length) lines.push(...furniture.visible.map((placement) => describeViewFurniture(placement, depthCm)));
    else lines.push("No new freestanding furniture is visible in this view.");
    if (furniture.hidden.length) {
      lines.push(`NOT IN THIS VIEW (behind the camera, do not draw): ${furniture.hidden.map(({ name }) => name).join("; ")}.`);
    }
  } else {
    lines.push("", "FURNITURE", "Keep the existing furniture where it is and only restyle it with the finishes below.");
  }

  if (finishes.styleRequest) lines.push("", finishes.styleRequest);
  lines.push(
    "",
    "FINISHES (identical in every view of this room)",
    `Walls: ${finishes.walls}. Floor: ${finishes.floor}. Textiles: ${finishes.textiles}. Lighting: ${finishes.lighting}. Furniture finishes: ${finishes.accents}.`,
  );

  if (correction) lines.push("", `FIX FROM THE PREVIOUS ATTEMPT: ${correction}`);
  if (visualInstruction) lines.push("", `Visual adjustment requested (overrides FINISHES where specified and must respect locked elements): ${visualInstruction}`);

  lines.push("", "OUTPUT", "A photorealistic interior photograph with exactly the framing of image 1. No text, labels or watermarks.");
  return lines.join("\n");
}

/**
 * The image editor prompt names "image 2" as the style anchor, but the reviewer receives the generated render second.
 * Prepend the reviewer's own image numbering and keep the editor instructions as context.
 */
export function buildReviewPrompt(editorPrompt: string, hasAnchor: boolean): string {
  return [
    "REVIEW CONTEXT",
    "Image 1 is the original photo to preserve. Image 2 is the generated render to validate.",
    ...(hasAnchor ? ["Image 3 is the approved style anchor (the redesign of another view of this room)."] : []),
    `Instructions given to the image editor; there image 2 means the style anchor, which is ${hasAnchor ? "image 3 here" : "absent here"}. Judge the render against them. In your correction, call the generated render "the previous result" and the original photo "image 1".`,
    "",
    editorPrompt,
  ].join("\n");
}
