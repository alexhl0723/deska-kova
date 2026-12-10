import { AI_MODELS, type AgentProgressEvent } from "@deskathon/shared";
import { AlertCircle, AlertTriangle, Check, ChevronDown, Circle, ClipboardCheck, LoaderCircle, Minus, ScanLine, Search, SlidersHorizontal, Sun } from "lucide-react";

const milestones = [
  { step: "system1", label: "Evaluación inicial", icon: SlidersHorizontal },
  { step: "spatial", label: "Lectura del espacio", icon: ScanLine },
  { step: "search", label: "Selección de mobiliario", icon: Search },
  { step: "physics", label: "Verificación del plano", icon: ClipboardCheck },
  { step: "visual", label: "Rediseño visual", icon: Sun },
] as const;

const statusDetails = {
  pending: { label: "Pendiente", icon: Circle, color: "text-[var(--ink-secondary)]" },
  skipped: { label: "Omitido", icon: Minus, color: "text-[var(--ink-secondary)]" },
  running: { label: "En curso", icon: LoaderCircle, color: "text-[var(--accent-primary)]" },
  done: { label: "Listo", icon: Check, color: "text-[var(--check-pass)]" },
  warning: { label: "Con observaciones", icon: AlertTriangle, color: "text-[var(--check-tight)]" },
  error: { label: "Interrumpido", icon: AlertCircle, color: "text-[var(--check-conflict)]" },
};

export function AgentStepper({ events, errorMessage }: {
  events: AgentProgressEvent[];
  errorMessage?: string | null;
}) {
  const latest = new Map(events.map((event) => [event.step, event]));
  const complete = latest.get("complete");
  const failure = errorMessage || latest.get("error")?.summary;
  const hasError = Boolean(failure || latest.has("error"));
  const lastReached = milestones.findLastIndex(({ step }) => latest.has(step));
  const telemetry = events.filter(({ step }) => step === "system1");

  return (
    <section aria-label="Progreso del rediseño" className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold">Progreso del rediseño</h2>
      </header>
      <div className="px-5 sm:px-6" aria-live="polite">
        <ol className="divide-y divide-[var(--border-hairline)]">
          {milestones.map(({ step, label, icon: Icon }, index) => {
            const event = latest.get(step);
            const unseenStatus = complete?.status === "done" || index < lastReached ? "skipped" : "pending";
            const status = hasError && event?.status === "running" ? "error" : event?.status ?? unseenStatus;
            const { label: statusLabel, icon: StatusIcon, color } = statusDetails[status];

            return (
              <li key={step} aria-current={status === "running" ? "step" : undefined} className="flex items-start gap-3 py-3.5 sm:gap-4">
                <span className={`grid size-9 shrink-0 place-items-center rounded-md border ${status === "running" ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]" : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"}`}>
                  <Icon aria-hidden="true" size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold">{label}</h3>
                  {step !== "system1" && event?.summary && status !== "error" && (
                    <p className="mt-0.5 wrap-break-word text-xs leading-relaxed text-[var(--ink-secondary)]">{event.summary}</p>
                  )}
                  {event?.status === "error" && event.summary && (
                    <p className="mt-0.5 wrap-break-word text-xs leading-relaxed text-[var(--check-conflict)]">{event.summary}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${color}`}>
                    <StatusIcon aria-hidden="true" size={14} className={status === "running" ? "motion-safe:animate-spin" : undefined} />
                    {statusLabel}
                  </span>
                  {event?.latencyMs !== undefined && (
                    <span className="font-metric rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--ink-secondary)]">{event.latencyMs} ms</span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {complete?.status === "done" && complete.summary && (
          <p className="border-t border-[var(--border-hairline)] py-3 text-sm font-medium text-[var(--check-pass)]">{complete.summary}</p>
        )}
      </div>
      {hasError && (
        <p role="alert" className="border-t border-[var(--check-conflict-border)] bg-[var(--check-conflict-bg)] px-5 py-3 text-sm text-[var(--check-conflict)] sm:px-6">
          {failure || "El rediseño se interrumpió."}
        </p>
      )}
      <details className="group border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-5 sm:px-6">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-3.5 text-sm font-semibold text-[var(--accent-primary)] [&::-webkit-details-marker]:hidden">
          Telemetría System 1
          <ChevronDown aria-hidden="true" size={16} className="group-open:rotate-180" />
        </summary>
        <div className="space-y-2 pb-4 text-xs text-[var(--ink-secondary)]">
          <p className="font-metric">{AI_MODELS.system1Gateway}</p>
          {telemetry.length === 0 ? <p>A la espera de la evaluación inicial.</p> : (
            <ul className="space-y-2">
              {telemetry.map((event, index) => (
                <li key={index} className="flex items-baseline justify-between gap-3 border-t border-[var(--border-hairline)] pt-2">
                  <span className="min-w-0 wrap-break-word">{event.summary}</span>
                  {event.latencyMs !== undefined && <span className="font-metric shrink-0">{event.latencyMs} ms</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </section>
  );
}
