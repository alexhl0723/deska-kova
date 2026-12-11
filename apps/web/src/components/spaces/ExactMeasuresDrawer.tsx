"use client";

import { keptItemSchema, openingSchema, type KeptItem, type Opening, type WallSide } from "@deskathon/shared";
import { Plus, Trash2, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";

type ExactMeasures = { heightCm: number | null; openings: Opening[]; keptItems: KeptItem[] };

const walls: Record<WallSide, string> = { north: "Norte", east: "Este", south: "Sur", west: "Oeste" };
const fieldClass = "mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]";
const cardClass = "space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3";
const actionClass = "inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm font-semibold hover:bg-[var(--accent-soft)] disabled:opacity-50";

function MetricInput({ label, name, value, min, max, optional = false }: {
  label: string;
  name: string;
  value: number | null;
  min: number;
  max: number;
  optional?: boolean;
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input name={name} defaultValue={value ?? ""} type="number" min={min} max={max} required={!optional} className={`${fieldClass} font-metric`} />
    </label>
  );
}

export function ExactMeasuresDrawer({ open, onClose, heightCm, openings, keptItems, onApply }: {
  open: boolean;
  onClose: () => void;
  heightCm: number | null;
  openings: Opening[];
  keptItems: KeptItem[];
  onApply: (v: { heightCm: number | null; openings: Opening[]; keptItems: KeptItem[] }) => void;
}) {
  if (!open) return null;

  return <MeasuresDialog initial={{ heightCm, openings, keptItems }} onClose={onClose} onApply={onApply} />;
}

function MeasuresDialog({ initial, onClose, onApply }: {
  initial: ExactMeasures;
  onClose: () => void;
  onApply: (value: ExactMeasures) => void;
}) {
  const [openings, setOpenings] = useState(initial.openings);
  const [keptItems, setKeptItems] = useState(initial.keptItems);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function applyMeasures(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const parsedOpenings = openingSchema.array().max(6).safeParse(openings.map(({ id }) => ({
      id,
      kind: fields.get(`${id}-kind`),
      wall: fields.get(`${id}-wall`),
      offsetCm: Number(fields.get(`${id}-offset`)),
      widthCm: Number(fields.get(`${id}-width`)),
    })));
    const parsedItems = keptItemSchema.array().max(12).safeParse(keptItems.map(({ id }) => ({
      id,
      name: fields.get(`${id}-name`),
      category: fields.get(`${id}-category`),
      widthCm: Number(fields.get(`${id}-item-width`)),
      depthCm: Number(fields.get(`${id}-depth`)),
    })));
    if (!parsedOpenings.success || !parsedItems.success) {
      setError("Revisa las medidas, el nombre y la categoría de cada mueble.");
      return;
    }

    const height = fields.get("heightCm");
    onApply({
      heightCm: height ? Number(height) : null,
      openings: parsedOpenings.data,
      keptItems: parsedItems.data,
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[380px] max-w-full border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0 text-[var(--ink-primary)] shadow-xl backdrop:bg-black/30"
    >
      <form onSubmit={applyMeasures} className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4">
          <h2 id={titleId} className="text-lg font-semibold">Medidas exactas</h2>
          <button type="button" aria-label="Cerrar medidas exactas" onClick={onClose} className="rounded-md p-2 hover:bg-[var(--bg-subtle)]">
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5">
          <MetricInput name="heightCm" label="Altura del techo (cm, opcional)" value={initial.heightCm} min={180} max={600} optional />

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Puertas y ventanas</h3>
              <button type="button" className={actionClass} disabled={openings.length >= 6} onClick={() => setOpenings((current) => [
                ...current, { id: crypto.randomUUID(), kind: "door", wall: "north", offsetCm: 0, widthCm: 80 },
              ])}>
                <Plus aria-hidden="true" size={15} /> Añadir abertura
              </button>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">Usa la primera foto como referencia. Norte es el fondo, sur el frente, oeste la izquierda y este la derecha. Mide desde el extremo oeste en los muros norte y sur, y desde el extremo norte en los muros este y oeste.</p>
            {openings.map((opening, index) => (
              <fieldset key={opening.id} aria-label={`Abertura ${index + 1}`} className={cardClass}>
                <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  <label className="text-sm font-medium">Tipo
                    <select name={`${opening.id}-kind`} defaultValue={opening.kind} className={fieldClass}>
                      <option value="door">Puerta</option>
                      <option value="window">Ventana</option>
                    </select>
                  </label>
                  <label className="text-sm font-medium">Pared
                    <select name={`${opening.id}-wall`} defaultValue={opening.wall} className={fieldClass}>
                      {Object.entries(walls).map(([wall, label]) => <option key={wall} value={wall}>{label}</option>)}
                    </select>
                  </label>
                  <button type="button" aria-label={`Quitar abertura ${index + 1}`} className="rounded-md p-2.5 hover:bg-[var(--bg-subtle)]" onClick={() => setOpenings((current) => current.filter(({ id }) => id !== opening.id))}>
                    <Trash2 aria-hidden="true" size={16} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <MetricInput name={`${opening.id}-offset`} label="Desde la esquina (cm)" value={opening.offsetCm} min={0} max={1500} />
                  <MetricInput name={`${opening.id}-width`} label="Ancho (cm)" value={opening.widthCm} min={40} max={400} />
                </div>
              </fieldset>
            ))}
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Muebles que conservarás</h3>
              <button type="button" className={actionClass} disabled={keptItems.length >= 12} onClick={() => setKeptItems((current) => [
                ...current, { id: crypto.randomUUID(), name: "", category: "", widthCm: 60, depthCm: 40 },
              ])}>
                <Plus aria-hidden="true" size={15} /> Añadir mueble
              </button>
            </div>
            {keptItems.map((item, index) => (
              <fieldset key={item.id} aria-label={`Mueble ${index + 1}`} className={cardClass}>
                <div className="flex items-end gap-2">
                  <label className="min-w-0 flex-1 text-sm font-medium">Nombre
                    <input name={`${item.id}-name`} defaultValue={item.name} placeholder="Mi escritorio" required maxLength={80} className={fieldClass} />
                  </label>
                  <button type="button" aria-label={`Quitar mueble ${index + 1}`} className="rounded-md p-2.5 hover:bg-[var(--bg-subtle)]" onClick={() => setKeptItems((current) => current.filter(({ id }) => id !== item.id))}>
                    <Trash2 aria-hidden="true" size={16} />
                  </button>
                </div>
                <label className="block text-sm font-medium">Categoría
                  <input name={`${item.id}-category`} defaultValue={item.category} placeholder="Escritorio" required maxLength={40} className={fieldClass} />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <MetricInput name={`${item.id}-item-width`} label="Ancho (cm)" value={item.widthCm} min={20} max={500} />
                  <MetricInput name={`${item.id}-depth`} label="Fondo (cm)" value={item.depthCm} min={20} max={500} />
                </div>
              </fieldset>
            ))}
          </section>
        </div>

        <footer className="shrink-0 space-y-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          {error && <p role="alert" className="text-sm text-[var(--check-conflict)]">{error}</p>}
          <button type="submit" className="w-full rounded-md bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]">
            Aplicar medidas
          </button>
        </footer>
      </form>
    </dialog>
  );
}
