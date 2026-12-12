"use client";

import { useState, type PointerEvent } from "react";
import type { ResultView } from "@/lib/spaceResult";

interface BeforeAfterSliderProps {
  beforeImage?: string | null;
  afterImage?: string | null;
}

export function BeforeAfterSlider({ beforeImage, afterImage }: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(50);

  function moveDivider(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    setPosition(Math.min(100, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * 100)));
  }

  if (!beforeImage || !afterImage) {
    const image = afterImage || beforeImage;
    const label = afterImage ? "Propuesta" : "Original";

    return (
      <figure className="relative overflow-hidden rounded-xl bg-[var(--bg-subtle)]">
        {image && <img src={image} alt={label} className="block max-h-[36rem] w-full object-contain" />}
        <figcaption className="p-3 text-sm text-[var(--ink-secondary)]">
          {image ? (afterImage ? "Propuesta" : "Original · Propuesta pendiente") : "Vista del espacio pendiente"}
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="relative overflow-hidden rounded-xl bg-[var(--bg-subtle)]">
      <div
        className="relative cursor-ew-resize touch-pan-y select-none focus-within:ring-2 focus-within:ring-inset focus-within:ring-white"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          moveDivider(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) moveDivider(event);
        }}
      >
        <img src={afterImage} alt="Propuesta" draggable={false} className="pointer-events-none absolute inset-0 size-full object-contain" />
        <img
          src={beforeImage}
          alt="Original"
          draggable={false}
          className="pointer-events-none relative block max-h-[36rem] w-full object-contain"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        />
        <span className="pointer-events-none absolute left-3 top-3 rounded bg-black/65 px-3 py-1.5 text-xs font-semibold text-white">Original</span>
        <span className="pointer-events-none absolute right-3 top-3 rounded bg-black/65 px-3 py-1.5 text-xs font-semibold text-white">Propuesta</span>
        <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white" style={{ left: `${position}%` }}>
          <span className="absolute left-1/2 top-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-lg text-[var(--ink-primary)] shadow">↔</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(position)}
          onChange={(event) => setPosition(event.currentTarget.valueAsNumber)}
          aria-label="Comparar Original y Propuesta"
          aria-valuetext={`${Math.round(position)} % de la imagen original`}
          className="sr-only"
        />
      </div>
    </figure>
  );
}

const STATUS_DOT: Record<ResultView["status"], string> = {
  ok: "var(--check-pass)",
  approximate: "var(--check-tight)",
  failed: "var(--ink-secondary)",
  pending: "var(--ink-secondary)",
};
const STATUS_LABEL: Record<ResultView["status"], string> = {
  ok: "validada",
  approximate: "con observaciones",
  failed: "sin propuesta validada",
  pending: "pendiente",
};

export function ViewComparer({ views }: { views: ResultView[] }) {
  const [selected, setSelected] = useState(0);
  const current = views[Math.min(selected, Math.max(0, views.length - 1))];

  if (views.length <= 1) {
    return (
      <div className="space-y-2">
        <BeforeAfterSlider beforeImage={current?.before} afterImage={current?.after} />
        {current?.note && <p role="status" className="text-sm text-[var(--ink-secondary)]">{current.note}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Vistas del espacio" className="flex flex-wrap gap-2">
        {views.map((view, index) => (
          <button
            key={view.photoIndex}
            type="button"
            aria-pressed={selected === index}
            onClick={() => setSelected(index)}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold ${selected === index ? "border-[var(--accent-primary)] bg-white shadow-sm" : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"}`}
          >
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: STATUS_DOT[view.status] }} />
            {view.label}
            <span className="sr-only"> ({STATUS_LABEL[view.status]})</span>
          </button>
        ))}
      </div>
      <BeforeAfterSlider key={selected} beforeImage={current?.before} afterImage={current?.after} />
      {current?.note && <p role="status" className="text-sm text-[var(--ink-secondary)]">{current.note}</p>}
    </div>
  );
}

export function PrintViewGallery({ views }: { views: ResultView[] }) {
  if (!views.some((view) => view.before || view.after)) return null;
  return (
    <div className="hidden space-y-4 print:block">
      {views.map((view) => (
        <figure key={view.photoIndex} className="break-inside-avoid">
          <div className="grid grid-cols-2 gap-3">
            {view.before ? <img src={view.before} alt={`${view.label}: antes`} className="w-full rounded object-contain" /> : <div />}
            {view.after
              ? <img src={view.after} alt={`${view.label}: después`} className="w-full rounded object-contain" />
              : <p className="grid place-items-center rounded bg-[var(--bg-subtle)] p-4 text-sm text-[var(--ink-secondary)]">Sin propuesta validada</p>}
          </div>
          <figcaption className="mt-1 text-xs text-[var(--ink-secondary)]">
            {view.label} · Antes | Después{view.note ? ` · ${view.note}` : ""}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
