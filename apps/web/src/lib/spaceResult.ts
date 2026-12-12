import {
  floorplanDataSchema,
  type CurrencyCode,
  type FixedObstacle,
  type FloorplanData,
  type KeptItem,
  type Opening,
  type PhysicalCheck,
  type SpaceViewRender,
} from "@deskathon/shared";

export interface WeekendStep {
  order: number;
  title: string;
  detail: string;
  estimatedMinutes: number;
}

export interface ResultView {
  photoIndex: number;
  label: string; // "Vista 1"
  before: string | null;
  after: string | null;
  status: "ok" | "approximate" | "failed" | "pending";
  note: string | null;
}

export interface SpaceResult {
  title: string;
  goal: string;
  currency: CurrencyCode;
  budgetAmount?: number;
  totalCost: number;
  beforeImage?: string | null;
  afterImage?: string | null;
  views?: ResultView[];
  floorplan?: FloorplanData;
  weekendPlan: WeekendStep[];
  version?: number;
}

export interface SpaceProject {
  id: string;
  slug: string;
  title: string;
  goal: string;
  style: string;
  currency: string;
  budgetAmount: number;
  widthCm: number | null;
  lengthCm: number | null;
  heightCm: number | null;
  openingsJson: Opening[];
  keptItemsJson: KeptItem[];
  photosJson: string[];
}

export interface SpaceIteration {
  id: string;
  version: number;
  afterImageData: string | null;
  afterImagesJson?: SpaceViewRender[] | null;
  totalCost: number;
  weekendPlanJson: WeekendStep[];
  physicalChecksJson: PhysicalCheck | null;
  spatialAnalysisJson: {
    estimatedWidthCm: number;
    estimatedLengthCm: number;
    effectiveOpenings?: Opening[];
    openingsEstimated?: boolean;
    dimensionsEstimated?: boolean;
    fixedObstacles?: FixedObstacle[];
  } | null;
}

export type ResultProject = Pick<SpaceProject, "title" | "goal" | "currency" | "budgetAmount" | "widthCm" | "lengthCm" | "openingsJson"> & {
  photos?: string[];
};

const APPROXIMATE_NOTE = "Algunos muebles pueden variar respecto de la lista.";
const LEGACY_NOTE = "Esta versión se generó antes del rediseño multivista.";

/** One entry per photo. Iterations saved before the multi-view pipeline (empty `afterImagesJson`) only know view 1. */
export function buildResultViews(
  photos: string[],
  iteration: Pick<SpaceIteration, "afterImageData" | "afterImagesJson">,
): ResultView[] {
  const renders = iteration.afterImagesJson ?? [];
  return photos.map((before, photoIndex): ResultView => {
    const label = `Vista ${photoIndex + 1}`;
    if (renders.length === 0) {
      if (photoIndex === 0) {
        return { photoIndex, label, before, after: iteration.afterImageData, status: iteration.afterImageData ? "ok" : "pending", note: null };
      }
      return { photoIndex, label, before, after: null, status: "pending", note: LEGACY_NOTE };
    }
    const render = renders.find((entry) => entry.photoIndex === photoIndex);
    if (!render) return { photoIndex, label, before, after: null, status: "pending", note: null };
    return {
      photoIndex, label, before, after: render.image, status: render.status,
      note: render.status === "approximate" ? APPROXIMATE_NOTE : render.status === "failed" ? render.note : null,
    };
  });
}

export function makeSpaceResult(project: ResultProject, iteration: SpaceIteration, items?: unknown[]): SpaceResult {
  const spatial = iteration.spatialAnalysisJson;
  const floorplan = items && floorplanDataSchema.safeParse({
    widthCm: spatial?.estimatedWidthCm ?? project.widthCm,
    lengthCm: spatial?.estimatedLengthCm ?? project.lengthCm,
    openings: spatial?.effectiveOpenings ?? project.openingsJson,
    openingsEstimated: spatial?.openingsEstimated,
    dimensionsEstimated: spatial?.dimensionsEstimated ?? (project.widthCm === null || project.lengthCm === null),
    fixedObstacles: spatial?.fixedObstacles,
    items,
    physics: iteration.physicalChecksJson,
  });
  const views = buildResultViews(project.photos ?? [], iteration);

  return {
    title: project.title,
    goal: project.goal,
    currency: project.currency === "MXN" ? "MXN" : "PEN",
    budgetAmount: project.budgetAmount,
    totalCost: floorplan && floorplan.success
      ? floorplan.data.items.reduce((sum, item) => sum + (item.fitStatus === "conflict" ? 0 : item.price), 0)
      : iteration.totalCost,
    beforeImage: views[0]?.before,
    afterImage: views.length ? views[0]!.after : iteration.afterImageData,
    views,
    floorplan: floorplan && floorplan.success ? floorplan.data : undefined,
    weekendPlan: iteration.weekendPlanJson,
    version: iteration.version,
  };
}
