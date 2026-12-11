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
};

export function FloorplanSvg({ floorplan, hoveredItemId, onHoverItem }: FloorplanSvgProps) {
  const id = useId();
  const { widthCm: width, lengthCm: length, items, openings, openingsEstimated, fixedObstacles, physics } = floorplan;
  const placedItems = items.filter((item) => item.fitStatus !== "conflict");
  const unit = Math.max(width, length) / 38;
  const margin = unit * 4;
  const canvas = Math.max(width, length) + margin * 2;

  return (
    <figure className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[#F2F0EB]">
      <svg
        viewBox={`${(width - canvas) / 2} ${(length - canvas) / 2} ${canvas} ${canvas}`}
        preserveAspectRatio="xMidYMid meet"
        aria-labelledby={`${id}-title`}
        className="mx-auto block aspect-square w-full max-w-[32rem]"
      >
        <title id={`${id}-title`}>{`Plano a escala de ${width} × ${length} cm`}</title>
        <defs>
          <pattern id={`${id}-grid`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke="#F2F0EB" vectorEffect="non-scaling-stroke" />
          </pattern>
        </defs>
        <rect width={width} height={length} fill="#fff" />
        <rect width={width} height={length} fill={`url(#${id}-grid)`} />

        {fixedObstacles?.map(({ label, xCm, yCm, widthCm, depthCm }, index) => (
          <rect key={index} x={xCm} y={yCm} width={widthCm} height={depthCm} fill="#BDB8AC" stroke="#6B6862" vectorEffect="non-scaling-stroke">
            <title>{`${label} · posición estimada`}</title>
          </rect>
        ))}

        {placedItems.map((item) => {
          const rotated = item.rotationDeg === 90 || item.rotationDeg === 270;
          const itemWidth = rotated ? item.depthCm : item.widthCm;
          const itemDepth = rotated ? item.widthCm : item.depthCm;
          const active = hoveredItemId === item.id;
          const fontSize = Math.max(5, Math.min(unit, itemDepth / 4.2, itemWidth / 9.5));
          const maxChars = Math.max(4, Math.floor(itemWidth / (fontSize * 0.72)));
          const shortLabel = item.name.length > maxChars ? `${item.name.slice(0, maxChars - 1)}…` : item.name;
          const showTwoLines = itemDepth >= fontSize * 3.2 && itemWidth >= fontSize * 4.5;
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
              className="cursor-pointer outline-none"
            >
              <title>{item.name}</title>
              <rect
                width={itemWidth}
                height={itemDepth}
                fill={active ? "var(--accent-soft)" : item.fitStatus === "tight" ? itemColors.tight : itemColors.ok}
                stroke={active ? "var(--accent-primary)" : "#6B6862"}
                strokeWidth={active ? 2.5 : 1}
                strokeDasharray={item.isKept ? "4 3" : undefined}
                vectorEffect="non-scaling-stroke"
              />
              {showTwoLines ? (
                <text x={itemWidth / 2} y={itemDepth / 2} textAnchor="middle" fill="#181715" pointerEvents="none">
                  <tspan x={itemWidth / 2} dy={-fontSize * 0.35} fontSize={fontSize * 0.92} fontWeight={600}>
                    {shortLabel}
                  </tspan>
                  <tspan x={itemWidth / 2} dy={fontSize * 1.2} fontSize={fontSize * 0.85} className="font-metric" fill="#6B6862">
                    {itemWidth}×{itemDepth}
                  </tspan>
                </text>
              ) : (
                <text x={itemWidth / 2} y={itemDepth / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fontSize} className="font-metric" fill="#181715" pointerEvents="none">
                  {itemWidth}×{itemDepth}
                </text>
              )}
            </g>
          );
        })}

        <rect width={width} height={length} fill="none" stroke="#181715" strokeWidth="3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        {openings.map((opening) => {
          const span = opening.widthCm;
          const inset = unit / 3;
          const swing = Math.min(span, opening.wall === "north" || opening.wall === "south" ? length : width);
          return (
            <g key={opening.id} transform={openingTransform(opening, width, length)} fill="none" pointerEvents="none">
              <title>{`${opening.kind === "door" ? "Puerta" : "Ventana"} de ${span} cm${openingsEstimated ? " (estimada)" : ""}`}</title>
              <path d={`M0 0H${span}`} stroke="#F2F0EB" strokeWidth="5" vectorEffect="non-scaling-stroke" />
              {opening.kind === "door" ? (
                <path d={`M0 0V${swing} A${swing} ${swing} 0 0 0 ${swing} 0`} stroke="#6B4A30" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
              ) : (
                <path d={`M0 ${-inset}H${span}V${inset}H0Z M0 0H${span}`} stroke="#244A5A" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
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
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-4 py-3 text-sm">
        <div>
          <span className="font-semibold">{physics.summary}</span>
          {physics.status !== "conflict" && placedItems.length > 1 && <span className="ml-2 text-[var(--ink-secondary)]">Paso mínimo <span className="font-metric">{physics.minClearanceCm} cm</span></span>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-xs border border-[#6B6862] bg-[var(--check-pass-border)]" />Encaja</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-xs border border-[#6B6862] bg-[var(--check-tight-border)]" />Justo</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-xs border border-dashed border-[#6B6862] bg-white" />Conservado</span>
          {openings.some(({ kind }) => kind === "door") && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-3 border-t border-dashed border-[#6B4A30]" />Puerta{openingsEstimated ? " estimada" : ""}</span>}
          {openings.some(({ kind }) => kind === "window") && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-3 border-t-2 border-[#244A5A]" />Ventana{openingsEstimated ? " estimada" : ""}</span>}
          {!!fixedObstacles?.length && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-xs border border-[#6B6862] bg-[#BDB8AC]" />Saliente estimado</span>}
        </div>
      </figcaption>
    </figure>
  );
}
