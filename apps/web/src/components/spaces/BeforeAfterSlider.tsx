"use client";

import { useState, type PointerEvent } from "react";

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
        {image && <img src={image} alt={label} className="aspect-[4/3] w-full object-cover sm:aspect-[16/10]" />}
        <figcaption className="p-3 text-sm text-[var(--ink-secondary)]">
          {image ? (afterImage ? "Propuesta" : "Original · Propuesta pendiente") : "Vista del espacio pendiente"}
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="relative overflow-hidden rounded-xl bg-[var(--bg-subtle)]">
      <div
        className="relative aspect-[4/3] cursor-ew-resize touch-pan-y select-none focus-within:ring-2 focus-within:ring-inset focus-within:ring-white sm:aspect-[16/10]"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          moveDivider(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) moveDivider(event);
        }}
      >
        <img src={afterImage} alt="Propuesta" draggable={false} className="pointer-events-none absolute inset-0 size-full object-cover" />
        <img
          src={beforeImage}
          alt="Original"
          draggable={false}
          className="pointer-events-none absolute inset-0 size-full object-cover"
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
