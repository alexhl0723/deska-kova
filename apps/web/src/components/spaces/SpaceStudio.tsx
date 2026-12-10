"use client";

import { useAuth } from "@clerk/nextjs";
import {
  agentProgressEventSchema,
  type AgentProgressEvent,
  type CreateSpaceProjectInput,
  type IterateSpaceInput,
  type KeptItem,
  type Opening,
} from "@deskathon/shared";
import { useEffect, useRef, useState } from "react";
import { createAuthedApi } from "@/lib/api";
import { AgentStepper } from "./AgentStepper";
import { ExactMeasuresDrawer } from "./ExactMeasuresDrawer";
import { IterationDock } from "./IterationDock";
import { QuickInputForm } from "./QuickInputForm";
import {
  makeSpaceResult,
  SpaceResultView,
  type SpaceResult,
} from "./SpaceResultView";

type SpacesClient = ReturnType<typeof createAuthedApi>["spaces"];
type SpaceDetail = NonNullable<Awaited<ReturnType<ReturnType<SpacesClient>["get"]>>["data"]>;
type SpaceProject = SpaceDetail["project"];
type ProjectSummary = Pick<SpaceProject, "id" | "title">;

function unwrap<T>({ data, error }: { data: T | null; error: unknown }, message: string): NonNullable<T> {
  if (error || data == null) throw new Error(message);
  return data;
}

function isEventStream(data: unknown): data is AsyncIterable<{ data: unknown }> {
  return data !== null && typeof data === "object" && Symbol.asyncIterator in data;
}

async function authenticatedClient(getToken: () => Promise<string | null>) {
  const token = await getToken();
  if (!token) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");
  return createAuthedApi(token).spaces;
}

const secondaryButton = "rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm font-semibold enabled:hover:border-[var(--accent-primary)] disabled:opacity-50";

export function SpaceStudio() {
  const { isLoaded, userId, getToken } = useAuth();
  if (!isLoaded) return <p role="status">Cargando sesión…</p>;
  if (!userId) return <p>Inicia sesión para acceder a tus proyectos.</p>;

  return <ProjectStudio key={userId} getToken={getToken} />;
}

function ProjectStudio({ getToken }: { getToken: () => Promise<string | null> }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "ready" | "error">("loading");
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [detail, setDetail] = useState<SpaceDetail | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [snapshots, setSnapshots] = useState<Record<string, SpaceResult>>({});
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<AgentProgressEvent[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const locked = useRef(false);

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      try {
        const client = await authenticatedClient(getToken);
        const data = unwrap(await client.get(), "No se pudieron cargar tus proyectos.").map(({ id, title }) => ({ id, title }));
        if (active) {
          setProjects((current) => [...current, ...data.filter((project) => !current.some(({ id }) => id === project.id))]);
          setHistoryStatus("ready");
        }
      } catch {
        if (active) setHistoryStatus("error");
      }
    }

    void loadHistory();
    return () => { active = false; };
  }, [getToken, historyAttempt]);

  function rememberProject({ id, title }: ProjectSummary) {
    setProjects((current) => [{ id, title }, ...current.filter((project) => project.id !== id)]);
  }

  function showDetail(next: SpaceDetail) {
    setDetail(next);
    setSelectedVersion(next.latestIteration?.version ?? null);
    const hydrated: Record<string, SpaceResult> = {};
    for (const iter of next.iterations) {
      const iterItems = next.itemsByIteration?.[iter.id] ?? (iter.id === next.latestIteration?.id ? next.items : undefined);
      if (iterItems) {
        hydrated[iter.id] = makeSpaceResult({ ...next.project, originalImage: next.project.photosJson[0] }, iter, iterItems);
      }
    }
    setSnapshots((current) => ({ ...current, ...hydrated }));
  }

  async function loadDetail(client: SpacesClient, projectId: string) {
    return unwrap(await client({ id: projectId }).get(), "No se pudo abrir el proyecto.");
  }

  async function runPipeline(client: SpacesClient, projectId: string, input?: IterateSpaceInput) {
    const endpoint = client({ id: projectId });
    // Eden decodes text/event-stream into an async iterator of SSE envelopes.
    const stream = unwrap(await (input ? endpoint.iterate.post(input) : endpoint.run.post()), "No se pudo iniciar el rediseño.");
    if (!isEventStream(stream)) throw new Error("El servidor no devolvió el progreso del rediseño.");

    let completed = false;
    for await (const envelope of stream) {
      const parsed = agentProgressEventSchema.safeParse(envelope.data);
      if (!parsed.success) continue;
      const event = parsed.data;
      setEvents((current) => [...current, event]);
      if (event.step === "error" || event.status === "error") throw new Error(event.summary);
      if (event.step === "complete" && event.status === "done") completed = true;
    }

    const next = await loadDetail(await authenticatedClient(getToken), projectId);
    showDetail(next);
    rememberProject(next.project);
    if (!completed) throw new Error("Se interrumpió la transmisión de progreso.");
  }

  async function perform(action: (client: SpacesClient) => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setErrorMessage(null);
    setEvents([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
    try {
      await action(await authenticatedClient(getToken));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "No se pudo completar la operación.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function startProject(input: CreateSpaceProjectInput) {
    return perform(async (client) => {
      const created = unwrap(await client.post(input), "No se pudo guardar el proyecto.");
      if (typeof created !== "object" || !("id" in created) || typeof created.id !== "string") {
        throw new Error("El servidor no devolvió el identificador del proyecto.");
      }
      rememberProject({ id: created.id, title: input.title });
      showDetail(await loadDetail(client, created.id));
      await runPipeline(client, created.id);
    });
  }

  function openProject(projectId: string) {
    return perform(async (client) => showDetail(await loadDetail(client, projectId)));
  }

  function iterate(input: IterateSpaceInput) {
    if (!detail || selectedVersion !== detail.latestIteration?.version) return;
    const projectId = detail.project.id;
    return perform((client) => runPipeline(client, projectId, input));
  }

  function applyExactMeasures(values: { heightCm: number | null; openings: Opening[]; keptItems: KeptItem[] }) {
    if (!detail) return;
    const { project } = detail;
    setDrawerOpen(false);
    void perform(async (client) => {
      if (values.heightCm !== project.heightCm) {
        const updated = unwrap(await client({ id: project.id }).patch({ heightCm: values.heightCm }), "No se pudo guardar la altura.");
        setDetail({ ...detail, project: updated });
        rememberProject(updated);
      }
      await runPipeline(client, project.id, {
        instruction: "Actualiza la distribución para conservar los muebles y dejar libres las aberturas.",
        openings: values.openings,
        keptItems: values.keptItems,
        forceRoute: "full_pipeline",
      });
    });
  }

  const iteration = detail?.iterations.find(({ version }) => version === selectedVersion);
  const result = detail && iteration
    ? snapshots[iteration.id] ?? {
      ...makeSpaceResult({ ...detail.project, originalImage: detail.project.photosJson[0] }, iteration),
      budgetAmount: undefined,
    }
    : null;
  const isLatest = selectedVersion !== null && selectedVersion === detail?.latestIteration?.version;

  return (
    <div className={result ? "pb-44 sm:pb-36 print:pb-0" : ""}>
      <div className="no-print mb-7 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs font-semibold text-[var(--ink-secondary)]">
            Mis proyectos
            <select
              value={detail?.project.id ?? ""}
              disabled={busy}
              onChange={(event) => { if (event.currentTarget.value) void openProject(event.currentTarget.value); }}
              className={secondaryButton}
            >
              <option value="" disabled>{historyStatus === "loading" ? "Cargando proyectos…" : "Selecciona un proyecto"}</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
            </select>
          </label>
          {historyStatus === "error" && (
            <button type="button" onClick={() => { setHistoryStatus("loading"); setHistoryAttempt((attempt) => attempt + 1); }} className={secondaryButton}>Recargar historial</button>
          )}
        </div>
        {detail && (
          <button type="button" disabled={busy} onClick={() => {
            setDetail(null);
            setSelectedVersion(null);
            setEvents([]);
            setErrorMessage(null);
          }} className={secondaryButton}>Nuevo proyecto</button>
        )}
      </div>

      {(events.length > 0 || errorMessage) && (
        <div className="no-print mb-6"><AgentStepper events={events} errorMessage={errorMessage} /></div>
      )}
      {busy && !events.length && !errorMessage && <p role="status" className="no-print mb-5 text-sm">Cargando espacio…</p>}

      {!detail && (
        <div className="mx-auto max-w-3xl">
          <h1 className="mb-5 text-3xl font-bold tracking-tight">Rediseña tu espacio</h1>
          <QuickInputForm onSubmit={startProject} isSubmitting={busy} />
        </div>
      )}
      {detail && !result && (
        <section className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight">{detail.project.title}</h1>
          {!busy && (
            <button type="button" className={secondaryButton} onClick={() => void perform((client) => runPipeline(client, detail.project.id))}>
              Generar propuesta
            </button>
          )}
        </section>
      )}
      {detail && result && iteration && (
        <>
          <SpaceResultView
            key={iteration.id}
            result={result}
            busy={busy}
            onCompact={isLatest ? (item) => void iterate({
              instruction: `Busca una alternativa más compacta para ${item.name} (${item.widthCm} × ${item.depthCm} cm).`,
              targetItemId: item.id,
              forceRoute: "re_search_item",
            }) : undefined}
          />
          {isLatest && (
            <div className="no-print mt-5">
              <button type="button" disabled={busy} className={secondaryButton} aria-haspopup="dialog" onClick={() => setDrawerOpen(true)}>
                Ajustar medidas exactas
              </button>
              <ExactMeasuresDrawer
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                heightCm={detail.project.heightCm}
                openings={detail.project.openingsJson}
                keptItems={detail.project.keptItemsJson}
                onApply={applyExactMeasures}
              />
            </div>
          )}
          <IterationDock
            key={`${detail.project.id}-${detail.latestIteration?.id}`}
            slug={detail.project.slug}
            versions={detail.iterations.map(({ version }) => version)}
            selectedVersion={iteration.version}
            onVersionChange={setSelectedVersion}
            widthCm={result.floorplan?.widthCm ?? detail.project.widthCm}
            lengthCm={result.floorplan?.lengthCm ?? detail.project.lengthCm}
            budgetAmount={detail.project.budgetAmount}
            style={detail.project.style}
            busy={busy}
            onIterate={(input) => void iterate(input)}
          />
        </>
      )}
    </div>
  );
}
