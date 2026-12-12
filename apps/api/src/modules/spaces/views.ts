import type {
  InferredOpening, LockedElementKind, NormalizedBox, PlacedFurniture, SpatialView, ViewRelativeWall, WallSide,
} from "@deskathon/shared";

export const VIEW_CAMERA_BAND_CM = 100;
export const VIEW_CAMERA_BAND_MAX_RATIO = 0.4;
export const VIEW_WALL_TOLERANCE_CM = 35;

// Architectural projections only; standalone furniture belongs in keptItems rather than fixed floor obstacles.
export const MOVABLE_FURNITURE_RE = /\b(?:armarios?|roperos?|closets?|clósets?|estanter[ií]as?|libreros?|repisas?|camas?|literas?|camarotes?|escritorios?|mesas?|sillas?|sillones?|sof[aá]s?|veladores?|c[oó]modas?|muebles?|wardrobes?|closets?|shelves?|bookcases?|desks?|beds?|chairs?|nightstands?)\b/i;

const GENERIC_FURNITURE_WORDS = new Set(["mueble", "muebles", "pieza", "piezas", "item", "items", "storage"]);

function furnitureTokens(text: string): string[] {
  return text
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .split(/[^a-z]+/)
    .filter((token) => token.length >= 4)
    .map((token) => (token.endsWith("s") ? token.slice(0, -1) : token));
}

/** Does a piece detected in a photo (free-text Spanish label) correspond to one of the pieces the user keeps? */
export function matchesKeptItem(label: string, kept: Array<{ name: string; category: string }>): boolean {
  const detected = new Set(furnitureTokens(label));
  return kept.some(({ name, category }) => {
    const keys = [...furnitureTokens(category), ...furnitureTokens(name).slice(0, 1)]
      .filter((key) => !GENERIC_FURNITURE_WORDS.has(key));
    return keys.some((key) => detected.has(key));
  });
}

export function fixedArchitecture(features: string[]): string[] {
  return features.filter((feature) => !MOVABLE_FURNITURE_RE.test(feature));
}

// ---------------------------------------------------------------------------
// Raw (LLM) shapes: boxes use 0..1000 and walls are relative to each photo.
// ---------------------------------------------------------------------------

export interface Box1000 { ymin: number; xmin: number; ymax: number; xmax: number }
export interface RawViewOpening {
  kind: "door" | "window";
  wall: ViewRelativeWall;
  offsetRatio: number;
  spanRatio: number;
}
export interface RawSpatialView {
  photoIndex: number;
  facing: WallSide;
  locked: Array<{
    kind: LockedElementKind;
    label: string;
    wall: ViewRelativeWall | "ceiling" | "floor";
    box: Box1000;
    coveredByCurtain: boolean;
  }>;
  furniture: Array<{ label: string; box: Box1000 }>;
  openings: RawViewOpening[];
}

/** For each camera facing: which plan wall is at the far end, left, right and behind the camera. */
export const VIEW_FRAMES: Record<WallSide, { far: WallSide; left: WallSide; right: WallSide; behind: WallSide }> = {
  north: { far: "north", left: "west", right: "east", behind: "south" },
  south: { far: "south", left: "east", right: "west", behind: "north" },
  east: { far: "east", left: "north", right: "south", behind: "west" },
  west: { far: "west", left: "south", right: "north", behind: "east" },
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const MIN_OPENING_SPAN = 0.01;
const MAX_LOCKED_ELEMENTS = 10;
const MAX_VIEW_FURNITURE = 10;
const MAX_LABEL_LENGTH = 80;

/** Rows of the spec's table (A5.4): true when the photo's left-to-right runs against the plan's offset direction. */
const MIRRORED_OFFSET: Record<WallSide, Record<ViewRelativeWall, boolean>> = {
  north: { far: false, left: true, right: false },
  south: { far: true, left: false, right: true },
  east: { far: false, left: false, right: true },
  west: { far: true, left: true, right: false },
};

/**
 * Plan offsets are measured from the west end (north/south walls) or the north end (east/west walls).
 * A photo measures left-to-right, so the offset is mirrored whenever that direction runs against the plan's.
 */
export function toPlanOpening(
  facing: WallSide, relative: ViewRelativeWall, offsetRatio: number, spanRatio: number,
): { wall: WallSide; offsetRatio: number; spanRatio: number } {
  const wall = VIEW_FRAMES[facing][relative];
  // The LLM schema carries no numeric bounds (Vertex rejects overly constrained schemas), so clamp here.
  const span = Math.min(1, Math.max(MIN_OPENING_SPAN, spanRatio));
  const offset = MIRRORED_OFFSET[facing][relative] ? 1 - offsetRatio - span : offsetRatio;
  return { wall, offsetRatio: Math.min(1 - span, Math.max(0, offset)), spanRatio: span };
}

const MERGE_OVERLAP_RATIO = 0.3;
const MAX_INFERRED_OPENINGS = 6;

/**
 * Fix a common vision error where a frontal door/window near the left/right edge of the far wall
 * gets labeled "left"/"right" simply because it sits on the left/right half of the image frame.
 */
export function normalizeMisclassifiedFrontalOpenings(
  locked: SpatialView["locked"],
  openings: RawViewOpening[],
): RawViewOpening[] {
  const frontalBoxes = openings.filter((item) => item.wall === "far");
  return openings.map((opening) => {
    if (opening.wall === "far") return opening;
    const match = locked.find((el) => el.kind === opening.kind && el.wall === opening.wall);
    if (!match) return opening;
    const { x0, x1, y1 } = match.box;
    const boxWidth = x1 - x0;
    const isLeftCornerFrontal = opening.wall === "left" && x1 <= 0.48 && opening.offsetRatio <= 0.25;
    const isRightCornerFrontal = opening.wall === "right" && x0 >= 0.52 && opening.offsetRatio + opening.spanRatio >= 0.75;
    if (y1 >= 0.96 || boxWidth < 0.18 || (!isLeftCornerFrontal && !isRightCornerFrontal)) return opening;
    const alreadyOnFar = frontalBoxes.some((farOpening) => {
      if (farOpening.kind !== opening.kind) return false;
      const overlap = Math.min(farOpening.offsetRatio + farOpening.spanRatio, x1) - Math.max(farOpening.offsetRatio, x0);
      return overlap >= MERGE_OVERLAP_RATIO * Math.min(farOpening.spanRatio, boxWidth);
    });
    return alreadyOnFar ? opening : { ...opening, wall: "far", offsetRatio: x0, spanRatio: boxWidth };
  });
}

export function deriveInferredOpenings(
  views: Array<{ facing: WallSide | null; openings: RawViewOpening[] }>,
): InferredOpening[] {
  const merged: Array<InferredOpening & { frontal: boolean }> = [];
  for (const { facing, openings } of views) {
    if (!facing) continue;
    for (const opening of openings) {
      const { wall, offsetRatio, spanRatio } = toPlanOpening(facing, opening.wall, opening.offsetRatio, opening.spanRatio);
      const candidate = { kind: opening.kind, wall, offsetRatio, spanRatio, frontal: opening.wall === "far" };
      const index = merged.findIndex((existing) => {
        if (existing.kind !== candidate.kind || existing.wall !== candidate.wall) return false;
        const overlap = Math.min(existing.offsetRatio + existing.spanRatio, offsetRatio + spanRatio) - Math.max(existing.offsetRatio, offsetRatio);
        return overlap >= MERGE_OVERLAP_RATIO * Math.min(existing.spanRatio, spanRatio);
      });
      if (index === -1) merged.push(candidate);
      else if (candidate.frontal && !merged[index]!.frontal) merged[index] = candidate;
    }
  }
  return merged.slice(0, MAX_INFERRED_OPENINGS).map(({ kind, wall, offsetRatio, spanRatio }) => ({ kind, wall, offsetRatio, spanRatio }));
}

const MIN_BOX_SIDE = 0.01;
const MAX_LOCKED_AREA = 0.6;

function cleanLabel(label: string): string {
  return label.trim().slice(0, MAX_LABEL_LENGTH).trim();
}

function normalizeBox(box: Box1000): NormalizedBox | null {
  const normalized = {
    x0: clamp01(box.xmin / 1000), y0: clamp01(box.ymin / 1000),
    x1: clamp01(box.xmax / 1000), y1: clamp01(box.ymax / 1000),
  };
  if (normalized.x1 - normalized.x0 < MIN_BOX_SIDE || normalized.y1 - normalized.y0 < MIN_BOX_SIDE) return null;
  return normalized;
}

export function normalizeSpatialViews(raw: RawSpatialView[], photoCount: number): SpatialView[] {
  return Array.from({ length: photoCount }, (_, photoIndex): SpatialView => {
    const view = raw.find((candidate) => candidate.photoIndex === photoIndex);
    if (!view) return { photoIndex, facing: photoIndex === 0 ? "north" : null, locked: [], furniture: [] };
    const locked = view.locked.flatMap((element): SpatialView["locked"] => {
      const box = normalizeBox(element.box);
      const label = cleanLabel(element.label);
      if (!box || !label || (box.x1 - box.x0) * (box.y1 - box.y0) > MAX_LOCKED_AREA) return [];
      return [{
        kind: element.kind,
        label,
        wall: element.wall === "ceiling" || element.wall === "floor" ? null : element.wall,
        box,
        coveredByCurtain: element.kind === "window" && element.coveredByCurtain,
      }];
    });
    const furniture = view.furniture.flatMap(({ label, box }): SpatialView["furniture"] => {
      const normalized = normalizeBox(box);
      const clean = cleanLabel(label);
      return normalized && clean ? [{ label: clean, box: normalized }] : [];
    });
    return {
      photoIndex,
      facing: photoIndex === 0 ? "north" : view.facing,
      locked: locked.slice(0, MAX_LOCKED_ELEMENTS),
      furniture: furniture.slice(0, MAX_VIEW_FURNITURE),
    };
  });
}

// ---------------------------------------------------------------------------
// Furniture visibility per view
// ---------------------------------------------------------------------------

export interface ViewRect { u0: number; u1: number; v0: number; v1: number }
export interface ViewPlacement { item: PlacedFurniture; rect: ViewRect; anchor: "far" | "left" | "right" | "free"; partial: boolean }

interface Footprint { x: number; y: number; width: number; depth: number }
type RoomSize = { widthCm: number; lengthCm: number };

function viewAxes(room: RoomSize, facing: WallSide) {
  const horizontal = facing === "east" || facing === "west";
  return { lateralCm: horizontal ? room.lengthCm : room.widthCm, depthCm: horizontal ? room.widthCm : room.lengthCm };
}

export function projectRectToView(rect: Footprint, room: RoomSize, facing: WallSide): ViewRect {
  const { x, y, width, depth } = rect;
  const W = room.widthCm;
  const L = room.lengthCm;
  const range = (a: number, b: number): Pick<ViewRect, "u0" | "u1"> => ({ u0: clamp01(a), u1: clamp01(b) });
  switch (facing) {
    case "north":
      return { ...range(x / W, (x + width) / W), v0: clamp01(y / L), v1: clamp01((y + depth) / L) };
    case "south":
      return { ...range(1 - (x + width) / W, 1 - x / W), v0: clamp01(1 - (y + depth) / L), v1: clamp01(1 - y / L) };
    case "east":
      return { ...range(y / L, (y + depth) / L), v0: clamp01(1 - (x + width) / W), v1: clamp01(1 - x / W) };
    case "west":
      return { ...range(1 - (y + depth) / L, 1 - y / L), v0: clamp01(x / W), v1: clamp01((x + width) / W) };
  }
}

export function buildViewFurniturePlan(
  items: PlacedFurniture[], room: RoomSize, facing: WallSide | null,
): { visible: ViewPlacement[]; hidden: PlacedFurniture[] } {
  const visible: ViewPlacement[] = [];
  const hidden: PlacedFurniture[] = [];
  if (!facing) return { visible, hidden };
  const { lateralCm, depthCm } = viewAxes(room, facing);
  const band = Math.min(VIEW_CAMERA_BAND_CM, VIEW_CAMERA_BAND_MAX_RATIO * depthCm);

  for (const item of items) {
    if (item.fitStatus === "conflict") continue;
    const quarterTurn = item.rotationDeg === 90 || item.rotationDeg === 270;
    const footprint = {
      x: item.xCm, y: item.yCm,
      width: quarterTurn ? item.depthCm : item.widthCm,
      depth: quarterTurn ? item.widthCm : item.depthCm,
    };
    const rect = projectRectToView(footprint, room, facing);
    if (rect.v0 * depthCm >= depthCm - band) {
      hidden.push(item);
      continue;
    }
    const partial = rect.v1 * depthCm > depthCm - band;
    const anchor = rect.v0 * depthCm <= VIEW_WALL_TOLERANCE_CM ? "far"
      : rect.u0 * lateralCm <= VIEW_WALL_TOLERANCE_CM ? "left"
        : (1 - rect.u1) * lateralCm <= VIEW_WALL_TOLERANCE_CM ? "right"
          : "free";
    visible.push({ item, rect, anchor, partial });
  }
  return { visible, hidden };
}

const percent = (value: number) => Math.round(value * 100);

export function describeViewFurniture(placement: ViewPlacement, depthCm: number): string {
  const { item, rect, anchor, partial } = placement;
  const head = `- ${item.name} (${item.category}):`;
  const tail = [
    partial ? "; it continues out of frame toward the camera" : "",
    item.isKept ? "; the user's existing piece, keep it exactly as in image 1 (do not draw a new one)" : "",
  ].join("");
  if (anchor === "far") {
    const center = (rect.u0 + rect.u1) / 2;
    const position = center < 0.33 ? "left part" : center > 0.67 ? "right part" : "center";
    const reach = Math.round((rect.v1 - rect.v0) * depthCm);
    return `${head} against the far wall, ${position} (${percent(rect.u0)}–${percent(rect.u1)}% of its width from the left), about ${reach} cm deep into the room${tail}.`;
  }
  if (anchor === "left" || anchor === "right") {
    return `${head} along the ${anchor} wall, ${percent(rect.v0)}–${percent(rect.v1)}% of the room depth from the far wall${tail}.`;
  }
  return `${head} free-standing, centered ${percent((rect.u0 + rect.u1) / 2)}% from the left and ${percent((rect.v0 + rect.v1) / 2)}% of the depth from the far wall${tail}.`;
}
