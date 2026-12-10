"use client";

import { useState, type FormEvent } from "react";
import { iterateSpaceSchema, PHYSICS_RULES, SPACE_STYLES, type IterateSpaceInput } from "@deskathon/shared";

interface IterationDockProps {
  slug: string;
  versions: number[];
  selectedVersion: number;
  onVersionChange: (version: number) => void;
  widthCm: number | null;
  lengthCm: number | null;
  budgetAmount: number;
  style: string;
  busy: boolean;
  onIterate: (input: IterateSpaceInput) => void;
}

const control = "rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-xs font-semibold enabled:hover:border-[var(--accent-primary)] disabled:opacity-50";

export function IterationDock({
  slug, versions, selectedVersion, onVersionChange, widthCm, lengthCm, budgetAmount, style, busy, onIterate,
}: IterationDockProps) {
  const [feedback, setFeedback] = useState("");
  const [formError, setFormError] = useState("");
  const currentStyle = SPACE_STYLES.findIndex((entry) => entry.id === style);
  const alternateStyle = SPACE_STYLES[currentStyle + 1] ?? SPACE_STYLES[0];

  function applySettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const width = Number(fields.get("width"));
    const length = Number(fields.get("length"));
    const budget = Number(fields.get("budget"));
    const parsed = iterateSpaceSchema.safeParse({
      instruction: "Ajusta la propuesta a las medidas y al presupuesto indicados.",
      widthCm: width && width !== widthCm ? width : undefined,
      lengthCm: length && length !== lengthCm ? length : undefined,
      budgetAmount: budget !== budgetAmount ? budget : undefined,
      forceRoute: budget !== budgetAmount ? "full_pipeline" : "re_layout",
    });

    if (!parsed.success) {
      setFormError("Revisa las medidas y el presupuesto.");
      return;
    }
    if (parsed.data.widthCm === undefined && parsed.data.lengthCm === undefined && parsed.data.budgetAmount === undefined) {
      setFormError("Cambia una medida o el presupuesto para aplicar el ajuste.");
      return;
    }
    setFormError("");
    onIterate(parsed.data);
  }

  async function copyLink() {
    const link = new URL(`/p/${encodeURIComponent(slug)}`, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(link);
      setFeedback("Enlace público copiado");
    } catch {
      setFeedback(link);
    }
  }

  const editingPastVersion = selectedVersion !== Math.max(...versions);
  const editsDisabled = busy || editingPastVersion;

  return (
    <aside aria-label="Controles de iteración" className="no-print fixed inset-x-0 bottom-0 z-20 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
      <div className="mx-auto max-h-[55dvh] max-w-6xl overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-white p-3 shadow-[0_8px_36px_#18171524]">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Versión de la propuesta" value={selectedVersion} onChange={(event) => onVersionChange(Number(event.currentTarget.value))} className={control}>
            {versions.map((version) => <option key={version} value={version}>v{version}</option>)}
          </select>
          <button type="button" disabled={editsDisabled} onClick={() => onIterate({ instruction: "Busca muebles más compactos y deja más espacio para circular.", forceRoute: "re_search_item" })} className={control}>Más espacio libre</button>
          <button type="button" disabled={editsDisabled} onClick={() => onIterate({ instruction: `Reinterpreta la propuesta en estilo ${alternateStyle.label}.`, style: alternateStyle.id, forceRoute: "re_render" })} className={control}>{alternateStyle.label}</button>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <button type="button" onClick={() => window.print()} className={control}>Imprimir / PDF</button>
            <button type="button" onClick={copyLink} className={control}>Copiar enlace</button>
          </div>
        </div>
        {editingPastVersion ? (
          <p className="mt-2 text-xs text-[var(--ink-secondary)]">Selecciona la última versión para hacer ajustes.</p>
        ) : (
          <details className="mt-2">
            <summary className="w-fit cursor-pointer text-xs font-semibold text-[var(--accent-primary)]">Ajustar medidas o presupuesto</summary>
            <form onSubmit={applySettings} className="mt-2 flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs">Ancho (cm)
                <input type="number" name="width" defaultValue={widthCm ?? ""} min={PHYSICS_RULES.minRoomCm} max={PHYSICS_RULES.maxRoomCm} disabled={busy} className={`${control} font-metric w-24`} />
              </label>
              <label className="grid gap-1 text-xs">Largo (cm)
                <input type="number" name="length" defaultValue={lengthCm ?? ""} min={PHYSICS_RULES.minRoomCm} max={PHYSICS_RULES.maxRoomCm} disabled={busy} className={`${control} font-metric w-24`} />
              </label>
              <label className="grid gap-1 text-xs">Presupuesto
                <input type="number" name="budget" defaultValue={budgetAmount} min={100} max={200000} required disabled={busy} className={`${control} font-metric w-28`} />
              </label>
              <button type="submit" disabled={busy} className="rounded-md bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Aplicar</button>
              {formError && <p role="alert" className="w-full text-xs text-[var(--check-conflict)]">{formError}</p>}
            </form>
          </details>
        )}
        <p role="status" className="break-all text-xs text-[var(--accent-primary)]">{feedback}</p>
      </div>
    </aside>
  );
}
