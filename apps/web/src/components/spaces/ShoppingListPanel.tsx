"use client";

import type { CurrencyCode, FitStatus, PlacedFurniture } from "@deskathon/shared";

const fitLabels: Record<FitStatus, { label: string; colors: string }> = {
  ok: { label: "Encaja", colors: "bg-[var(--check-pass-bg)] text-[var(--check-pass)]" },
  tight: { label: "Paso justo", colors: "bg-[var(--check-tight-bg)] text-[var(--check-tight)]" },
  conflict: { label: "Fuera de la propuesta", colors: "bg-[var(--check-conflict-bg)] text-[var(--check-conflict)]" },
};

export function formatMoney(amount: number, currency: CurrencyCode) {
  return new Intl.NumberFormat(currency === "MXN" ? "es-MX" : "es-PE", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    maximumFractionDigits: 0,
  }).format(amount);
}

interface ShoppingListPanelProps {
  items?: PlacedFurniture[];
  budgetAmount?: number;
  currency: CurrencyCode;
  totalCost: number;
  hoveredItemId: string | null;
  onHoverItem: (id: string | null) => void;
  onCompact?: (item: PlacedFurniture) => void;
  busy?: boolean;
}

export function ShoppingListPanel({
  items, budgetAmount, currency, totalCost, hoveredItemId, onHoverItem, onCompact, busy,
}: ShoppingListPanelProps) {
  const remaining = budgetAmount === undefined ? null : budgetAmount - totalCost;
  const overBudget = remaining !== null && remaining < 0;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight">Lista de compras</h2>
        <div className="mt-3 rounded-xl bg-[var(--bg-subtle)] px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <strong className="font-metric text-lg">{formatMoney(totalCost, currency)}</strong>
            {budgetAmount !== undefined && <span className="text-xs text-[var(--ink-secondary)]">Presupuesto <span className="font-metric">{formatMoney(budgetAmount, currency)}</span></span>}
          </div>
          {budgetAmount !== undefined && <progress
            aria-label="Presupuesto utilizado"
            value={Math.min(totalCost, budgetAmount)}
            max={budgetAmount}
            className={`mt-2 block h-2 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[var(--border-hairline)] ${overBudget ? "[&::-moz-progress-bar]:bg-[var(--check-conflict)] [&::-webkit-progress-value]:bg-[var(--check-conflict)]" : "[&::-moz-progress-bar]:bg-[var(--accent-primary)] [&::-webkit-progress-value]:bg-[var(--accent-primary)]"}`}
          />}
          {remaining !== null && <p className={`mt-2 text-xs ${overBudget ? "text-[var(--check-conflict)]" : "text-[var(--ink-secondary)]"}`}>
            {formatMoney(Math.abs(remaining), currency)} {overBudget ? "por encima del presupuesto" : "disponibles"}
          </p>}
        </div>
      </div>
      {items?.length ? (
        <ul className="space-y-2.5">
          {items.map((item) => {
            const fit = fitLabels[item.fitStatus];
            const storeLink = item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) ? item.sourceUrl : null;
            const store = item.storeName === "Referencia estimada" ? null : item.storeName;
            return (
              <li
                key={item.id}
                tabIndex={0}
                onPointerEnter={() => onHoverItem(item.id)}
                onPointerLeave={() => onHoverItem(null)}
                onFocus={() => onHoverItem(item.id)}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) onHoverItem(null);
                }}
                className={`break-inside-avoid rounded-xl border p-3.5 outline-offset-2 ${hoveredItemId === item.id ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]" : "border-[var(--border-hairline)] bg-white"}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h3 className="text-sm font-bold">{item.name}</h3>
                  {!item.isKept && item.fitStatus !== "conflict" && <span className="font-metric text-sm font-semibold">{formatMoney(item.price, item.currency)}</span>}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-metric text-[var(--ink-secondary)]">{item.widthCm} × {item.depthCm} cm</span>
                  <span className={`rounded-full px-2 py-0.5 font-semibold ${fit.colors}`}>{fit.label}</span>
                  {!item.isKept && !item.dimensionsVerified && (
                    <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                      Medida estándar
                    </span>
                  )}
                </div>
                {item.fitNote && <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">{item.fitNote}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {item.fitStatus === "conflict" ? null : item.isKept ? (
                    <span className="text-[var(--ink-secondary)]">Mueble conservado</span>
                  ) : storeLink ? (
                    <a href={storeLink} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent-primary)] underline underline-offset-4">
                      {store ? `Ver producto en ${store}` : "Ver producto en tienda"} ↗
                    </a>
                  ) : (
                    <span className="rounded bg-[var(--bg-subtle)] px-2 py-1 text-[var(--ink-secondary)]">
                      {store ? `${store} · ` : ""}Referencia estimada
                    </span>
                  )}
                  {onCompact && !item.isKept && (
                    <button type="button" disabled={busy} onClick={() => onCompact(item)} className="no-print rounded-md border border-[var(--border-strong)] px-2.5 py-1.5 font-semibold hover:border-[var(--accent-primary)] disabled:opacity-50">
                      Más compacto
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-[var(--ink-secondary)]">{items ? "Esta versión no requiere compras adicionales." : "La lista de compras de esta versión no está disponible."}</p>
      )}
    </section>
  );
}
