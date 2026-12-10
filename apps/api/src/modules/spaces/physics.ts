import {
  PHYSICS_RULES,
  type FitStatus,
  type Opening,
  type PhysicalCheck,
  type PlacedFurniture,
} from "@deskathon/shared";

export type FurnitureCandidate = Omit<
  PlacedFurniture,
  "xCm" | "yCm" | "rotationDeg" | "fitStatus" | "fitNote"
>;

interface LayoutInput {
  widthCm: number;
  lengthCm: number;
  openings: Opening[];
  candidates: FurnitureCandidate[];
}

interface LayoutResult {
  items: PlacedFurniture[];
  physics: PhysicalCheck;
  oversizedItemIds: string[];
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

function openingZone(opening: Opening, width: number, length: number): Rect {
  const access = opening.kind === "door" ? PHYSICS_RULES.doorSwingCm : PHYSICS_RULES.windowClearanceCm;
  const { offsetCm, widthCm } = opening;
  switch (opening.wall) {
    case "north":
      return { x: offsetCm, y: 0, width: widthCm, depth: access };
    case "south":
      return { x: offsetCm, y: length - access, width: widthCm, depth: access };
    case "west":
      return { x: 0, y: offsetCm, width: access, depth: widthCm };
    case "east":
      return { x: width - access, y: offsetCm, width: access, depth: widthCm };
  }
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
  const { widthCm, lengthCm, openings, candidates } = params;
  const zones = openings.map((opening) => openingZone(opening, widthCm, lengthCm));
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
    const placement = blockedByKeptItem ? undefined : findPlacement(item, params, zones, placed);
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

    placed.push(rect);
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
  };
}
