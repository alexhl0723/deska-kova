import {
  and, desc, eq, getDb, getTableColumns, inArray, spaceItems, spaceIterations, spaceProjects, sql,
  type SpaceItem, type SpaceProject,
} from "@deskathon/db";
import {
  COUNTRIES, placedFurnitureSchema,
  type AgentProgressEvent, type CreateSpaceProjectInput, type IterateSpaceInput,
} from "@deskathon/shared";
import {
  findCompactReplacement, keptFurniture, runProductFinderAgent, runSpatialVisionAgent,
  runSystem1Precheck, runVisualRedesignAgent, runWeekendPlanAgent,
} from "./agents";
import { DEMO_SPACES } from "./demos";
import { solveRoomLayout, type FurnitureCandidate } from "./physics";

export class SpacePipelineError extends Error {}

const ownedProject = (userId: string, projectId: string) =>
  and(eq(spaceProjects.id, projectId), eq(spaceProjects.userId, userId));

function makeSlug(title: string) {
  const base = title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").slice(0, 32).replace(/^-|-$/g, "");
  return `${base || "espacio"}-${crypto.randomUUID()}`;
}

export function listPublicDemos() {
  return DEMO_SPACES;
}

function projectIterations(projectId: string) {
  return getDb().select().from(spaceIterations)
    .where(eq(spaceIterations.projectId, projectId))
    .orderBy(desc(spaceIterations.version), desc(spaceIterations.createdAt), desc(spaceIterations.id));
}

function iterationItems(iterationId: string) {
  return getDb().select().from(spaceItems).where(eq(spaceItems.iterationId, iterationId));
}

export async function getPublicSpaceBySlug(slug: string) {
  const demo = DEMO_SPACES.find((entry) => entry.slug === slug);
  if (demo) return { kind: "demo" as const, data: demo };

  const { userId: _userId, ...publicColumns } = getTableColumns(spaceProjects);
  const [project] = await getDb().select(publicColumns).from(spaceProjects).where(eq(spaceProjects.slug, slug));
  if (!project) return null;
  const [iteration] = await projectIterations(project.id).limit(1);
  if (!iteration) return null;
  const items = await iterationItems(iteration.id);
  return { kind: "project" as const, project, iteration, items };
}

function projectValues(input: Partial<CreateSpaceProjectInput>): Partial<SpaceProject> {
  return {
    title: input.title,
    goal: input.goal,
    style: input.style,
    country: input.country,
    currency: input.country && COUNTRIES[input.country].currency,
    budgetAmount: input.budgetAmount,
    widthCm: input.estimateFromPhoto ? null : input.widthCm,
    lengthCm: input.estimateFromPhoto ? null : input.lengthCm,
    heightCm: input.heightCm,
    estimateFromPhoto: input.estimateFromPhoto,
    openingsJson: input.openings,
    keptItemsJson: input.keptItems,
    photosJson: input.photos,
  };
}

export async function createSpaceProject(userId: string, input: CreateSpaceProjectInput) {
  const [created] = await getDb().insert(spaceProjects).values({
    ...projectValues(input),
    userId,
    slug: makeSlug(input.title),
    title: input.title,
    goal: input.goal,
    style: input.style,
    budgetAmount: input.budgetAmount,
  }).returning();
  return created;
}

export function listUserSpaces(userId: string, summary?: boolean) {
  const columns = summary ? { id: spaceProjects.id, title: spaceProjects.title } : getTableColumns(spaceProjects);
  return getDb().select(columns).from(spaceProjects)
    .where(eq(spaceProjects.userId, userId))
    .orderBy(desc(spaceProjects.updatedAt));
}

export async function updateSpaceProject(userId: string, projectId: string, input: Partial<CreateSpaceProjectInput>) {
  const [project] = await getDb().update(spaceProjects)
    .set({ ...projectValues(input), updatedAt: new Date() })
    .where(ownedProject(userId, projectId))
    .returning();
  return project;
}

export async function deleteSpaceProject(userId: string, projectId: string) {
  const [project] = await getDb().delete(spaceProjects)
    .where(ownedProject(userId, projectId))
    .returning({ id: spaceProjects.id });
  return project;
}

export async function getUserSpaceDetail(userId: string, projectId: string) {
  const detail = await readSpaceDetail(userId, projectId);
  if (!detail) return null;
  const { revision: _revision, ...publicDetail } = detail;
  return publicDetail;
}

// PostgreSQL changes xmin on every project write, including writes within the same millisecond.
const projectRevision = sql<string>`${sql.identifier("space_projects")}.xmin::text`;

async function readSpaceDetail(userId: string, projectId: string) {
  const [row] = await getDb().select({ project: spaceProjects, revision: projectRevision })
    .from(spaceProjects).where(ownedProject(userId, projectId));
  if (!row) return null;
  const iterations = await projectIterations(projectId);
  const latestIteration = iterations[0] ?? null;
  const allItems = iterations.length
    ? await getDb().select().from(spaceItems).where(inArray(spaceItems.iterationId, iterations.map((i) => i.id)))
    : [];
  const itemsByIteration: Record<string, SpaceItem[]> = {};
  for (const item of allItems) {
    (itemsByIteration[item.iterationId] ??= []).push(item);
  }
  const items = latestIteration ? (itemsByIteration[latestIteration.id] ?? []) : [];
  return { ...row, iterations, latestIteration, items, itemsByIteration };
}

const candidateSchema = placedFurnitureSchema.omit({
  xCm: true, yCm: true, rotationDeg: true, fitStatus: true, fitNote: true,
});

function toCandidate(row: SpaceItem): FurnitureCandidate {
  return candidateSchema.parse(row);
}

export async function executeSpacePipeline(params: {
  userId: string;
  projectId: string;
  iterationInput?: IterateSpaceInput;
  emit: (event: AgentProgressEvent) => void;
  signal?: AbortSignal;
}) {
  const { emit, iterationInput: patch } = params;
  const detail = await readSpaceDetail(params.userId, params.projectId);
  if (!detail) throw new SpacePipelineError("Proyecto no encontrado");

  const previous = detail.latestIteration;
  const project = {
    ...detail.project,
    widthCm: patch?.widthCm ?? detail.project.widthCm,
    lengthCm: patch?.lengthCm ?? detail.project.lengthCm,
    budgetAmount: patch?.budgetAmount ?? detail.project.budgetAmount,
    style: patch?.style ?? detail.project.style,
    keptItemsJson: patch?.keptItems ?? detail.project.keptItemsJson,
    openingsJson: patch?.openings ?? detail.project.openingsJson,
  };
  const isIteration = Boolean(previous && patch);
  const instruction = patch?.instruction || (patch?.targetItemId ? "Buscar un reemplazo compacto." : project.goal);
  const previousItems = detail.items.map(toCandidate);
  const target = patch?.targetItemId === undefined
    ? undefined
    : previousItems.find((item) => item.id === patch.targetItemId && !item.isKept);
  if (patch?.targetItemId !== undefined && !target) {
    throw new SpacePipelineError("El mueble debe pertenecer a la última versión y estar en la lista de compras.");
  }
  // Changes made through PATCH can invalidate the inputs cached in the last iteration.
  const reusePrevious = isIteration && previous && project.updatedAt <= previous.createdAt;
  if (target && !reusePrevious) {
    throw new SpacePipelineError("Ejecuta el diseño con los datos actualizados antes de reemplazar una pieza.");
  }

  emit({ step: "system1", status: "running", summary: "Evaluando viabilidad y seleccionando agentes…" });
  const decision = await runSystem1Precheck({
    isIteration: Boolean(reusePrevious),
    widthCm: project.widthCm ?? previous?.spatialAnalysisJson?.estimatedWidthCm ?? null,
    lengthCm: project.lengthCm ?? previous?.spatialAnalysisJson?.estimatedLengthCm ?? null,
    budgetAmount: project.budgetAmount,
    instruction,
    keptCount: project.keptItemsJson.length,
  });
  const layoutChanged = patch?.widthCm !== undefined || patch?.lengthCm !== undefined ||
    patch?.openings !== undefined || patch?.keptItems !== undefined;
  const budgetExceeded = previousItems.reduce((sum, item) => sum + item.price, 0) > project.budgetAmount;
  let route = decision.route;
  if (target) route = "re_search_item";
  else if (!reusePrevious) route = "full_pipeline";
  else if (patch?.forceRoute) route = patch.forceRoute;
  else if (budgetExceeded || (patch?.style && patch.style !== detail.project.style)) route = "full_pipeline";
  else if (layoutChanged) route = "re_layout";
  if (budgetExceeded && (route === "re_layout" || route === "re_render")) {
    throw new SpacePipelineError("El presupuesto actualizado requiere volver a buscar muebles.");
  }
  emit({
    step: "system1", status: decision.viable ? "done" : "warning",
    summary: `${decision.viable ? decision.reason : decision.warning || decision.reason} (${route})`,
    latencyMs: decision.latencyMs,
  });

  let spatial = reusePrevious ? previous.spatialAnalysisJson : null;
  const productContext = {
    style: project.style,
    country: project.country === "MX" ? "MX" as const : "PE" as const,
    instruction: patch?.instruction,
  };
  const canParallelizeSearch = Boolean(
    project.widthCm &&
    project.lengthCm &&
    (!spatial || route === "full_pipeline") &&
    route === "full_pipeline" &&
    !target,
  );
  let candidates = [
    ...(patch?.keptItems ? keptFurniture(project.keptItemsJson, productContext.country) : previousItems.filter((item) => item.isKept)),
    ...previousItems.filter((item) => !item.isKept),
  ];

  const searchNeeded = route === "full_pipeline" || route === "re_search_item";

  if (canParallelizeSearch && project.widthCm && project.lengthCm) {
    emit({ step: "spatial", status: "running", summary: "Analizando fotos y buscando muebles en paralelo…" });
    emit({ step: "search", status: "running", summary: "Buscando muebles reales dentro del presupuesto…" });
    const tSpatial = performance.now();
    const tSearch = performance.now();
    const [spatialRes, foundCandidates] = await Promise.all([
      runSpatialVisionAgent({
        photos: project.photosJson,
        goal: project.goal,
        widthCm: project.widthCm,
        lengthCm: project.lengthCm,
      }).then((res) => {
        emit({ step: "spatial", status: "done", summary: res.naturalLightDirection, latencyMs: Math.round(performance.now() - tSpatial) });
        return res;
      }),
      runProductFinderAgent({
        ...productContext,
        widthCm: project.widthCm,
        lengthCm: project.lengthCm,
        goal: project.goal,
        budgetAmount: project.budgetAmount,
        keptItems: project.keptItemsJson,
      }).then((res) => {
        const linked = res.filter((item) => item.sourceUrl).length;
        emit({
          step: "search",
          status: linked ? "done" : "warning",
          summary: `${res.length} piezas en el plano, ${linked} con enlace de tienda.`,
          latencyMs: Math.round(performance.now() - tSearch),
        });
        return res;
      }),
    ]);
    spatial = spatialRes;
    candidates = foundCandidates;
  } else {
    if (!spatial || route === "full_pipeline") {
      emit({ step: "spatial", status: "running", summary: "Analizando las fotos y la luz natural…" });
      const started = performance.now();
      spatial = await runSpatialVisionAgent({
        photos: project.photosJson,
        goal: project.goal,
        widthCm: project.widthCm,
        lengthCm: project.lengthCm,
      });
      emit({ step: "spatial", status: "done", summary: spatial.naturalLightDirection, latencyMs: Math.round(performance.now() - started) });
    } else {
      spatial = {
        ...spatial,
        estimatedWidthCm: project.widthCm ?? spatial.estimatedWidthCm,
        estimatedLengthCm: project.lengthCm ?? spatial.estimatedLengthCm,
      };
      emit({ step: "spatial", status: "done", summary: "Análisis espacial reutilizado." });
    }

    const room = {
      widthCm: spatial.estimatedWidthCm,
      lengthCm: spatial.estimatedLengthCm,
      openings: project.openingsJson,
    };

    if (searchNeeded) {
      emit({ step: "search", status: "running", summary: target ? "Buscando un reemplazo compacto…" : "Buscando muebles dentro del presupuesto…" });
      const started = performance.now();
      if (target) {
        const others = candidates.filter((item) => item.id !== target.id);
        const remaining = project.budgetAmount - others.reduce((sum, item) => sum + item.price, 0);
        const replacement = await findCompactReplacement({ ...productContext, target, budgetAmount: remaining });
        if (!replacement) throw new SpacePipelineError("No se encontró un reemplazo compacto compatible con el presupuesto.");
        candidates = [...others, replacement];
      } else {
        candidates = await runProductFinderAgent({
          ...productContext, ...room,
          goal: project.goal,
          budgetAmount: project.budgetAmount,
          keptItems: project.keptItemsJson,
        });
      }
      const linked = candidates.filter((item) => item.sourceUrl).length;
      emit({
        step: "search", status: linked ? "done" : "warning",
        summary: `${candidates.length} piezas en el plano, ${linked} con enlace de tienda.`,
        latencyMs: Math.round(performance.now() - started),
      });
    }
  }

  const room = {
    widthCm: spatial.estimatedWidthCm,
    lengthCm: spatial.estimatedLengthCm,
    openings: project.openingsJson,
  };

  emit({ step: "physics", status: "running", summary: "Calculando plano, colisiones y holguras…" });
  const started = performance.now();
  const priorPhysics = reusePrevious ? previous.physicalChecksJson : null;
  let layout = route === "re_render" && !layoutChanged && priorPhysics
    ? { items: detail.items.map((item) => placedFurnitureSchema.parse(item)), physics: priorPhysics, oversizedItemIds: [] }
    : solveRoomLayout({ ...room, candidates });
  const oversized = new Set(layout.oversizedItemIds);
  const compactTargets = candidates.filter((item) => !item.isKept && oversized.has(item.id));
  if (searchNeeded && !target && compactTargets.length) {
    const compact = await Promise.all(compactTargets.map(async (item) => {
      const replacement = await findCompactReplacement({ ...productContext, target: item, budgetAmount: item.price }).catch(() => null);
      return [item.id, replacement] as const;
    }));
    const replacements = new Map(compact);
    const retry = solveRoomLayout({
      ...room, candidates: candidates.map((item) => replacements.get(item.id) ?? item),
    });
    if (
      retry.oversizedItemIds.length < layout.oversizedItemIds.length ||
      (retry.oversizedItemIds.length === layout.oversizedItemIds.length && retry.physics.minClearanceCm > layout.physics.minClearanceCm)
    ) layout = retry;
  }
  emit({
    step: "physics", status: layout.physics.status === "ok" ? "done" : "warning",
    summary: layout.physics.summary, latencyMs: Math.round(performance.now() - started),
  });

  const design = { ...productContext, goal: project.goal, items: layout.items };
  const reuseImage = route === "re_layout" && !patch?.keptItems && previous?.afterImageData;
  let afterImageData = reuseImage || null;
  const needVisual = !afterImageData;
  const needWeekendPlan = !(reuseImage && previous?.weekendPlanJson.length);

  if (needVisual) {
    emit({ step: "visual", status: "running", summary: "Editando la foto original del espacio…" });
  }
  const visualStarted = performance.now();
  const [renderedImage, weekendPlan] = await Promise.all([
    needVisual
      ? runVisualRedesignAgent({ ...design, primaryPhoto: project.photosJson[0] ?? "" }).then((img) => {
          emit({
            step: "visual",
            status: img ? "done" : "warning",
            summary: img ? "Rediseño visual listo." : "Render no disponible. El plano y la lista de compras siguen disponibles.",
            latencyMs: Math.round(performance.now() - visualStarted),
          });
          return img;
        })
      : Promise.resolve(afterImageData),
    needWeekendPlan
      ? runWeekendPlanAgent(design)
      : Promise.resolve(previous!.weekendPlanJson),
  ]);
  afterImageData = renderedImage;

  params.signal?.throwIfAborted();
  const db = getDb();
  const version = (previous?.version ?? 0) + 1;
  const iterationId = crypto.randomUUID();
  const updated = db.$with("updated_space").as(
    db.update(spaceProjects).set({
      widthCm: project.widthCm,
      lengthCm: project.lengthCm,
      budgetAmount: project.budgetAmount,
      style: project.style,
      keptItemsJson: project.keptItemsJson,
      openingsJson: project.openingsJson,
      updatedAt: sql`now()`,
    }).where(and(ownedProject(params.userId, project.id), eq(projectRevision, detail.revision)))
      .returning({ id: spaceProjects.id }),
  );
  // A stale revision selects NULL for project_id, rolling back the whole batch.
  const insertIteration = db.with(updated).insert(spaceIterations).values({
    id: iterationId,
    projectId: sql`(select id from updated_space)`,
    version,
    triggerAction: patch ? "iterate" : "initial",
    instruction,
    system1Route: route,
    system1LatencyMs: decision.latencyMs,
    system1Reason: decision.reason,
    spatialAnalysisJson: spatial,
    physicalChecksJson: layout.physics,
    afterImageData,
    totalCost: layout.items.reduce((sum, item) => sum + item.price, 0),
    weekendPlanJson: weekendPlan,
    status: afterImageData ? "completed" : "partial",
  }).returning();

  const items = layout.items.map(({ id: _id, ...item }) => ({ ...item, iterationId }));
  try {
    if (items.length) await db.batch([insertIteration, db.insert(spaceItems).values(items)]);
    else await insertIteration;
  } catch (error) {
    const cause = error instanceof Error ? error.cause ?? error : error;
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "23502" &&
      "column" in cause && cause.column === "project_id") {
      throw new SpacePipelineError("El proyecto cambió mientras se generaba el diseño. Vuelve a intentarlo.");
    }
    throw error;
  }
  emit({ step: "complete", status: "done", summary: `Versión ${version} terminada.`, iterationId });
}
