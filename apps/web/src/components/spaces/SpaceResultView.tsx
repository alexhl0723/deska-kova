"use client";

import { useId, useState } from "react";
import type { PlacedFurniture } from "@deskathon/shared";
import { makeSpaceResult, type ResultProject, type ResultView, type SpaceIteration, type SpaceResult } from "@/lib/spaceResult";
import { PrintViewGallery, ViewComparer } from "./BeforeAfterSlider";
import { FloorplanSvg } from "./FloorplanSvg";
import { ShoppingListPanel } from "./ShoppingListPanel";

// Kept for existing imports; the types and the mapping live in lib/spaceResult.ts.
export { makeSpaceResult };
export type { SpaceIteration, SpaceProject, SpaceResult } from "@/lib/spaceResult";

export function ProjectSpaceResultView({ project, iteration, items }: {
  project: ResultProject;
  iteration: SpaceIteration;
  items: unknown[];
}) {
  return <SpaceResultView result={makeSpaceResult(project, iteration, items)} />;
}

interface SpaceResultViewProps {
  result: SpaceResult;
  onCompact?: (item: PlacedFurniture) => void;
  busy?: boolean;
}

export function SpaceResultView({ result, onCompact, busy }: SpaceResultViewProps) {
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"design" | "shopping">("design");
  const id = useId();
  const { title, goal, version, beforeImage, afterImage, floorplan, weekendPlan } = result;
  const views: ResultView[] = result.views?.length
    ? result.views
    : [{ photoIndex: 0, label: "Vista 1", before: beforeImage ?? null, after: afterImage ?? null, status: afterImage ? "ok" : "pending", note: null }];

  return (
    <article className="space-y-6">
      <header className="border-b border-[var(--border-hairline)] pb-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
            {version !== undefined && <span className="font-metric text-sm text-[var(--ink-secondary)]">v{version}</span>}
          </div>
          {floorplan && (
            <span className="font-metric rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-secondary)]">
              {floorplan.dimensionsEstimated ? "Medidas estimadas · " : ""}{(floorplan.widthCm / 100).toFixed(2)} × {(floorplan.lengthCm / 100).toFixed(2)} m
            </span>
          )}
        </div>
        {goal && <p className="mt-2 max-w-prose text-sm leading-relaxed text-[var(--ink-secondary)]">{goal}</p>}
      </header>
      <div role="group" aria-label="Vista del resultado" className="no-print grid grid-cols-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1 md:hidden">
        {(["design", "shopping"] as const).map((view) => (
          <button
            key={view}
            type="button"
            aria-controls={`${id}-${view}`}
            aria-pressed={mobileView === view}
            onClick={() => setMobileView(view)}
            className={`rounded-md px-3 py-2 text-sm font-semibold ${mobileView === view ? "bg-white shadow-sm" : "text-[var(--ink-secondary)]"}`}
          >
            {view === "design" ? "Diseño y plano" : "Compras"}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] print:block">
        <div id={`${id}-design`} className={`min-w-0 space-y-6 md:block print:block ${mobileView === "design" ? "block" : "hidden"}`}>
          <div className="no-print"><ViewComparer views={views} /></div>
          <PrintViewGallery views={views} />
          <section className="break-inside-avoid space-y-3 print:mb-5">
            <h2 className="text-lg font-bold tracking-tight">Plano de distribución</h2>
            {floorplan ? (
              <FloorplanSvg floorplan={floorplan} hoveredItemId={hoveredItemId} onHoverItem={setHoveredItemId} />
            ) : (
              <p className="rounded-xl bg-[var(--bg-subtle)] p-4 text-sm text-[var(--ink-secondary)]">El plano de esta versión no está disponible.</p>
            )}
          </section>
        </div>
        <div id={`${id}-shopping`} className={`min-w-0 md:block print:block ${mobileView === "shopping" ? "block" : "hidden"}`}>
          <ShoppingListPanel
            items={floorplan?.items}
            budgetAmount={result.budgetAmount}
            currency={result.currency}
            totalCost={result.totalCost}
            hoveredItemId={hoveredItemId}
            onHoverItem={setHoveredItemId}
            onCompact={onCompact}
            busy={busy}
          />
        </div>
      </div>
      <section className="border-t border-[var(--border-hairline)] pt-5 print:mt-6">
        <h2 className="text-lg font-bold tracking-tight">Plan de fin de semana</h2>
        {weekendPlan.length ? (
          <ol className="mt-3 divide-y divide-[var(--border-hairline)]">
            {[...weekendPlan].sort((a, b) => a.order - b.order).map((step, index) => (
              <li key={index} className="grid break-inside-avoid grid-cols-[2rem_1fr] gap-3 py-3">
                <span aria-hidden className="font-metric text-sm font-semibold text-[var(--accent-primary)]">{index + 1}.</span>
                <div>
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <h3 className="text-sm font-bold">{step.title}</h3>
                    <span className="font-metric text-xs text-[var(--ink-secondary)]">{step.estimatedMinutes} min</span>
                  </div>
                  <p className="mt-1 max-w-prose text-sm leading-relaxed text-[var(--ink-secondary)]">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">El plan de esta versión no está disponible.</p>
        )}
      </section>
    </article>
  );
}
