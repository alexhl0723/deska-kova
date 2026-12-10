"use client";

import { useId } from "react";
import type { FloorplanData, Opening } from "@deskathon/shared";

interface FloorplanSvgProps {
  floorplan: FloorplanData;
  hoveredItemId: string | null;
  onHoverItem: (id: string | null) => void;
}

function openingTransform(opening: Opening, width: number, length: number) {
  const { wall, offsetCm } = opening;
  switch (wall) {
    case "north": return `translate(${offsetCm} 0)`;
    case "south": return `translate(${offsetCm} ${length}) scale(1 -1)`;
    case "west": return `translate(0 ${offsetCm}) matrix(0 1 1 0 0 0)`;
    case "east": return `translate(${width} ${offsetCm}) rotate(90)`;
  }
}

const itemColors = {
  ok: "var(--check-pass-border)",
  tight: "var(--check-tight-border)",
  conflict: "var(--check-conflict-border)",
};

export function FloorplanSvg({ floorplan, hoveredItemId, onHoverItem }: FloorplanSvgProps) {
  const id = useId();
  const { widthCm: width, lengthCm: length, items, openings, physics } = floorplan;
  const unit = Math.max(width, length) / 38;
  const margin = unit * 4;

  return (
    <figure className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[#F2F0EB]">
      <svg
        viewBox={`${-margin} ${-margin} ${width + margin * 2} ${length + margin * 2}`}
        aria-labelledby={`${id}-title`}
        className="block max-h-[32rem] w-full"
      >
        <title id={`${id}-title`}>Plano a escala de {width} × {length} cm</title>
        <defs>
          <pattern id={`${id}-grid`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke="#F2F0EB" vectorEffect="non-scaling-stroke" />
          </pattern>
        </defs>
        <rect width={width} height={length} fill="#fff" />
        <rect width={width} height={length} fill={`url(#${id}-grid)`} />

        {items.map((item) => {
          const rotated = item.rotationDeg === 90 || item.rotationDeg === 270;
          const itemWidth = rotated ? item.depthCm : item.widthCm;
          const itemDepth = rotated ? item.widthCm : item.depthCm;
          const active = hoveredItemId === item.id;
          const fontSize = Math.min(unit, itemDepth / 4, itemWidth / 9);
          return (
            <g
              key={item.id}
              transform={`translate(${item.xCm} ${item.yCm})`}
              tabIndex={0}
              aria-label={`${item.name}, ${item.widthCm} × ${item.depthCm} cm. ${item.fitNote}`}
              onPointerEnter={() => onHoverItem(item.id)}
              onPointerLeave={() => onHoverItem(null)}
              onFocus={() => onHoverItem(item.id)}
              onBlur={() => onHoverItem(null)}
              className="outline-none"
            >
              <title>{item.name}</title>
              <rect
                width={itemWidth}
                height={itemDepth}
                fill={active ? "var(--accent-soft)" : itemColors[item.fitStatus]}
                stroke={active ? "var(--accent-primary)" : "#6B6862"}
                strokeWidth={active ? 2.5 : 1}
                vectorEffect="non-scaling-stroke"
              />
              <text x={itemWidth / 2} y={itemDepth / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fontSize} className="font-metric" fill="#181715" pointerEvents="none">
                {itemWidth}×{itemDepth}
              </text>
            </g>
          );
        })}

        <rect width={width} height={length} fill="none" stroke="#181715" strokeWidth="3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        {openings.map((opening) => {
          const span = opening.widthCm;
          const inset = unit / 3;
          return (
            <g key={opening.id} transform={openingTransform(opening, width, length)} fill="none" pointerEvents="none">
              <title>{opening.kind === "door" ? "Puerta" : "Ventana"} de {span} cm</title>
              <path d={`M0 0H${span}`} stroke="#F2F0EB" strokeWidth="4" vectorEffect="non-scaling-stroke" />
              {opening.kind === "door" ? (
                <path d={`M0 0V${span} A${span} ${span} 0 0 0 ${span} 0`} stroke="#6B6862" vectorEffect="non-scaling-stroke" />
              ) : (
                <path d={`M0 ${-inset}H${span}V${inset}H0Z M0 0H${span}`} stroke="#244A5A" vectorEffect="non-scaling-stroke" />
              )}
            </g>
          );
        })}

        <g stroke="#6B6862" strokeWidth={unit / 12} fill="none">
          <path d={`M0 ${-unit}V${-unit * 2.5} M${width} ${-unit}V${-unit * 2.5} M0 ${-unit * 2}H${width}`} />
          <path d={`M${-unit} 0H${-unit * 2.5} M${-unit} ${length}H${-unit * 2.5} M${-unit * 2} 0V${length}`} />
        </g>
        <g className="font-metric" fill="#181715" fontSize={unit * 1.2} textAnchor="middle">
          <text x={width / 2} y={-unit * 2.65}>{width} cm</text>
          <text transform={`translate(${-unit * 2.6} ${length / 2}) rotate(-90)`}>{length} cm</text>
        </g>
      </svg>
      <figcaption className="border-t border-[var(--border-hairline)] px-4 py-3 text-sm">
        <span className="font-semibold">{physics.summary}</span>
        <span className="ml-2 text-[var(--ink-secondary)]">Paso mínimo <span className="font-metric">{physics.minClearanceCm} cm</span></span>
      </figcaption>
    </figure>
  );
}
