import {
  PHYSICS_RULES,
  type FitStatus,
  type FixedObstacle,
  type InferredOpening,
  type InferredProjection,
  type Opening,
  type PhysicalCheck,
  type PlacedFurniture,
} from "@deskathon/shared";

export type FurnitureCandidate = Omit<
  PlacedFurniture,
  "xCm" | "yCm" | "rotationDeg" | "fitStatus" | "fitNote"
>;

export const TALL_FURNITURE_RE = /\b(?:roperos?|armarios?|cl[oó]sets?|closets?|libreros?|estanter[ií]as?|wardrobes?|bookcases?|bookshelves?|shelving)\b/i;

export function isTallFurniture(item: Pick<FurnitureCandidate, "category" | "name">): boolean {
  return TALL_FURNITURE_RE.test(`${item.category} ${item.name}`);
}

interface LayoutInput {
  widthCm: number;
  lengthCm: number;
  openings: Opening[];
  inferredOpenings?: InferredOpening[];
  inferredProjections?: InferredProjection[];
  candidates: FurnitureCandidate[];
}

interface LayoutResult {
  items: PlacedFurniture[];
  physics: PhysicalCheck;
  oversizedItemIds: string[];
  openings: Opening[];
  openingsEstimated: boolean;
  fixedObstacles: FixedObstacle[];
}

interface Rect {
  x: number;
  y: number;
  width: number;
  depth: number;
}

interface Placement {
  rect: Rect;
  rotationDeg: 0 | 90;
  clearance: number;
}

function wallRect(wall: Opening["wall"], offset: number, span: number, access: number, width: number, length: number): Rect {
  switch (wall) {
    case "north":
      return { x: offset, y: 0, width: span, depth: access };
    case "south":
      return { x: offset, y: length - access, width: span, depth: access };
    case "west":
      return { x: 0, y: offset, width: access, depth: span };
    case "east":
      return { x: width - access, y: offset, width: access, depth: span };
  }
}

export function wallSpanCm(wall: Opening["wall"], width: number, length: number) {
  return wall === "north" || wall === "south" ? width : length;
}

function inferredWallSegment(feature: InferredOpening | InferredProjection, wallSpan: number, min: number, max: number) {
  const span = Math.min(wallSpan, max, Math.max(min, Math.round(feature.spanRatio * wallSpan)));
  const offset = Math.min(wallSpan - span, Math.round(feature.offsetRatio * wallSpan));
  return { span, offset };
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.depth &&
    a.y + a.depth > b.y
  );
}

function edgeDistance(a: Rect, b: Rect): number {
  const dx = Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
  const dy = Math.max(0, b.y - (a.y + a.depth), a.y - (b.y + b.depth));
  return Math.floor(Math.hypot(dx, dy));
}

function axisPositions(limit: number, edges: number[]): number[] {
  const positions = new Set([0, limit]);
  for (const edge of edges) {
    if (edge >= 0 && edge <= limit) positions.add(edge);
  }
  for (let position = 10; position < limit; position += 10) {
    positions.add(position);
  }
  return [...positions];
}

function findPlacement(
  item: FurnitureCandidate,
  room: Pick<LayoutInput, "widthCm" | "lengthCm">,
  zones: Rect[],
  placed: Rect[],
): Placement | undefined {
  const obstacles = [...zones, ...placed];
  let best: Placement | undefined;
  for (const rotationDeg of [0, 90] as const) {
    const width = rotationDeg === 0 ? item.widthCm : item.depthCm;
    const depth = rotationDeg === 0 ? item.depthCm : item.widthCm;
    const maxX = room.widthCm - width;
    const maxY = room.lengthCm - depth;
    if (maxX < 0 || maxY < 0) continue;

    const xs = axisPositions(maxX, obstacles.flatMap((r) => [r.x - width, r.x + r.width]));
    const ys = axisPositions(maxY, obstacles.flatMap((r) => [r.y - depth, r.y + r.depth]));
    for (const y of ys) {
      for (const x of xs) {
        const rect = { x, y, width, depth };
        if (obstacles.some((obstacle) => overlaps(rect, obstacle))) continue;
        const clearance = placed.length
          ? Math.min(...placed.map((other) => edgeDistance(rect, other)))
          : Math.max(maxX, maxY);
        if (!best || clearance > best.clearance) {
          best = { rect, rotationDeg, clearance };
        }
      }
    }
  }
  return best;
}

export function solveRoomLayout(params: LayoutInput): LayoutResult {
  const { widthCm, lengthCm, candidates } = params;
  const openings = params.openings.length ? params.openings : (params.inferredOpenings ?? []).map((opening, index): Opening => {
    const { span, offset } = inferredWallSegment(opening, wallSpanCm(opening.wall, widthCm, lengthCm), 40, 400);
    return { id: `inferred-${index + 1}`, kind: opening.kind, wall: opening.wall, offsetCm: offset, widthCm: span };
  });
  const fixedObstacles = (params.inferredProjections ?? []).map((projection) => {
    const wallSpan = wallSpanCm(projection.wall, widthCm, lengthCm);
    const { span, offset } = inferredWallSegment(projection, wallSpan, 1, wallSpan);
    const perpendicularSpan = widthCm + lengthCm - wallSpan;
    const access = Math.max(1, Math.round(projection.depthRatio * perpendicularSpan));
    const { x, y, width, depth } = wallRect(projection.wall, offset, span, access, widthCm, lengthCm);
    return { label: projection.label, xCm: x, yCm: y, widthCm: width, depthCm: depth };
  });
  // Tall storage would hide a window, so windows reserve a deeper strip for it than for low furniture.
  const buildZones = (tall: boolean) => {
    const zones = openings.map(({ wall, offsetCm, widthCm: span, kind }) => {
      const windowAccess = tall ? PHYSICS_RULES.tallWindowClearanceCm : PHYSICS_RULES.windowClearanceCm;
      // A door needs its swing plus a walkable passage in front of it, or furniture ends up blocking the leaf.
      const access = kind === "door" ? Math.max(PHYSICS_RULES.doorSwingCm, span) + PHYSICS_RULES.minPassClearanceCm : windowAccess;
      return wallRect(wall, offsetCm, span, access, widthCm, lengthCm);
    });
    zones.push(...fixedObstacles.map(({ xCm, yCm, widthCm, depthCm }) => ({ x: xCm, y: yCm, width: widthCm, depth: depthCm })));
    return zones;
  };
  const lowZones = buildZones(false);
  const tallZones = buildZones(true);
  const ordered = [...candidates].sort((a, b) => {
    if (a.isKept !== b.isKept) return a.isKept ? -1 : 1;
    return b.widthCm * b.depthCm - a.widthCm * a.depthCm;
  });

  const placed: Rect[] = [];
  const items: PlacedFurniture[] = [];
  const collisions: string[] = [];
  const warnings: string[] = [];
  const oversizedItemIds: string[] = [];
  let unresolvedKeptItem = false;
  let smallestGap: number | undefined;

  for (const item of ordered) {
    const blockedByKeptItem = !item.isKept && unresolvedKeptItem;
    const placement = blockedByKeptItem ? undefined : findPlacement(item, params, isTallFurniture(item) && !item.isKept ? tallZones : lowZones, placed);
    if (!placement) {
      const fitNote = blockedByKeptItem
        ? "No se pudo validar junto con los muebles conservados."
        : `No cabe (${item.widthCm}×${item.depthCm} cm) sin invadir aberturas u otros muebles.`;
      unresolvedKeptItem ||= item.isKept;
      smallestGap = 0;
      collisions.push(`"${item.name}": ${fitNote}`);
      oversizedItemIds.push(item.id);
      items.push({ ...item, xCm: 0, yCm: 0, rotationDeg: 0, fitStatus: "conflict", fitNote });
      continue;
    }

    const { rect, rotationDeg, clearance } = placement;
    let fitStatus: FitStatus = "ok";
    let fitNote = "Ubicado con las aberturas libres.";
    if (placed.length > 0) {
      smallestGap = Math.min(smallestGap ?? clearance, clearance);
      fitNote = `Paso libre de ${clearance} cm.`;
      if (clearance < PHYSICS_RULES.tightPassClearanceCm) {
        fitStatus = "conflict";
        fitNote = `Paso insuficiente de ${clearance} cm.`;
        collisions.push(`"${item.name}": ${fitNote}`);
        oversizedItemIds.push(item.id);
      } else if (clearance < PHYSICS_RULES.minPassClearanceCm) {
        fitStatus = "tight";
        fitNote = `Paso justo de ${clearance} cm.`;
        warnings.push(`"${item.name}": ${fitNote}`);
      }
    }

    if (fitStatus === "conflict") unresolvedKeptItem ||= item.isKept;
    else placed.push(rect);
    items.push({ ...item, xCm: rect.x, yCm: rect.y, rotationDeg, fitStatus, fitNote });
  }

  const minClearanceCm = smallestGap ?? Math.min(widthCm, lengthCm);
  const status: FitStatus = collisions.length ? "conflict" : warnings.length ? "tight" : "ok";
  const summary = status === "conflict"
    ? `${collisions.length} conflicto(s) físico(s) detectado(s)`
    : status === "tight"
      ? `Paso justo de ${minClearanceCm} cm`
      : `${items.length}/${items.length} piezas encajan`;

  return {
    items,
    physics: { status, minClearanceCm, collisions, warnings, summary },
    oversizedItemIds,
    openings,
    openingsEstimated: !params.openings.length && openings.length > 0,
    fixedObstacles,
  };
}
