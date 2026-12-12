"use client";

import {
  COUNTRIES,
  MAX_SPACE_PHOTOS,
  MAX_SPACE_STYLE_LENGTH,
  PHYSICS_RULES,
  SPACE_STYLES,
  createSpaceProjectSchema,
  type CountryCode,
  type CreateSpaceProjectInput,
  type KeptItem,
  type Opening,
} from "@deskathon/shared";
import { Camera, ImagePlus, Plus, X } from "lucide-react";
import Image from "next/image";
import { useRef, useState, type FormEvent } from "react";
import { ExactMeasuresDrawer } from "./ExactMeasuresDrawer";

const MAX_PHOTO_SIDE = 1024;
const fieldClass = "mt-1.5 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm text-[var(--ink-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]";
const secondaryClass = "inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm font-semibold hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-50";
const styleCardClass = "flex h-full flex-col gap-2 rounded-lg border border-[var(--border-strong)] p-2.5 peer-checked:border-[var(--accent-primary)] peer-checked:bg-[var(--accent-soft)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-primary)]";
const styleOptions = [...SPACE_STYLES, { id: "custom", label: "Tu estilo", swatch: null, hint: "Describe lo que tienes en mente" }];

async function compressPhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = url;
    await image.decode();

    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("No se pudo preparar la foto.");

    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function QuickInputForm({ onSubmit, isSubmitting }: {
  onSubmit: (input: CreateSpaceProjectInput) => Promise<void> | void;
  isSubmitting: boolean;
}) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [country, setCountry] = useState<CountryCode>("PE");
  const [budget, setBudget] = useState(String(COUNTRIES.PE.defaultBudget));
  const [styleId, setStyleId] = useState<string>(SPACE_STYLES[0].id);
  const [estimateFromPhoto, setEstimateFromPhoto] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [measures, setMeasures] = useState<{
    heightCm: number | null;
    openings: Opening[];
    keptItems: KeptItem[];
  }>({ heightCm: null, openings: [], keptItems: [] });
  const [isPreparing, setIsPreparing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const preparing = useRef(false);
  const sending = useRef(false);
  const busy = isSubmitting || isSending;
  const isCustomStyle = styleId === "custom";
  const stylePrefix = isCustomStyle ? "" : `${styleId} · `;
  const canAddPhotos = !busy && !isPreparing && photos.length < MAX_SPACE_PHOTOS;

  async function addPhotos(files: FileList) {
    const slots = MAX_SPACE_PHOTOS - photos.length;
    if (!slots || !files.length || busy || sending.current || preparing.current) return;

    const queuedFiles = Array.from(files);
    preparing.current = true;
    setIsPreparing(true);
    setSubmitError(null);
    setPhotoNotice(null);
    try {
      const selected: string[] = [];
      let failed = false;
      let reachedLimit = false;
      for (const file of queuedFiles) {
        if (selected.length === slots) {
          reachedLimit = true;
          break;
        }
        try {
          selected.push(await compressPhoto(file));
        } catch {
          failed = true;
        }
      }
      setPhotos((current) => [...current, ...selected]);
      const notices = [];
      if (failed) notices.push("Algunos archivos no se pudieron leer. Usa fotos JPG, PNG o WebP.");
      if (reachedLimit) notices.push(`Puedes añadir hasta ${MAX_SPACE_PHOTOS} fotos.`);
      if (notices.length) setPhotoNotice(notices.join(" "));
    } finally {
      preparing.current = false;
      setIsPreparing(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || sending.current || preparing.current) return;

    const fields = new FormData(event.currentTarget);
    const styleDetails = String(fields.get("styleDetails") ?? "").trim();
    const parsed = createSpaceProjectSchema.safeParse({
      title: fields.get("title"),
      goal: fields.get("goal"),
      style: isCustomStyle || styleDetails ? `${stylePrefix}${styleDetails}` : styleId,
      country,
      budgetAmount: Number(budget),
      widthCm: estimateFromPhoto ? null : Number(fields.get("widthCm")),
      lengthCm: estimateFromPhoto ? null : Number(fields.get("lengthCm")),
      estimateFromPhoto,
      photos,
      ...measures,
    });
    if (!parsed.success) {
      setSubmitError(parsed.error.issues[0]?.message ?? "Revisa los datos del espacio.");
      return;
    }

    sending.current = true;
    setIsSending(true);
    setSubmitError(null);
    try {
      await onSubmit(parsed.data);
    } catch (error) {
      setSubmitError(error instanceof Error && error.message ? error.message : "No se pudo enviar el espacio. Intenta de nuevo.");
    } finally {
      sending.current = false;
      setIsSending(false);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} aria-busy={busy} className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]">
        <fieldset disabled={busy} className="min-w-0 divide-y divide-[var(--border-hairline)]">
          <section className="space-y-3 p-5 sm:p-6">
            <h2 className="text-base font-semibold">Fotos del espacio</h2>
            <div
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = canAddPhotos ? "copy" : "none";
                setIsDragging(canAddPhotos);
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                  setIsDragging(false);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                void addPhotos(event.dataTransfer.files);
              }}
              className={`rounded-lg border border-dashed px-4 py-5 text-center ${isDragging ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]" : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"}`}
            >
              <p className="mb-3 text-sm text-[var(--ink-secondary)]">Arrastra tus fotos aquí.</p>
              <p className="mb-3 text-xs text-[var(--ink-secondary)]">Sube de 1 a {MAX_SPACE_PHOTOS} fotos del mismo cuarto, cada una mirando a un muro distinto. La foto 1 define el norte del plano.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" disabled={!canAddPhotos} className={secondaryClass} onClick={() => fileInput.current?.click()}>
                  <ImagePlus aria-hidden="true" size={16} /> Elegir fotos
                </button>
                <button type="button" disabled={!canAddPhotos} className={secondaryClass} onClick={() => cameraInput.current?.click()}>
                  <Camera aria-hidden="true" size={16} /> Tomar foto
                </button>
              </div>
              <input ref={fileInput} hidden type="file" accept="image/*" multiple onChange={(event) => {
                if (event.currentTarget.files) void addPhotos(event.currentTarget.files);
                event.currentTarget.value = "";
              }} />
              <input ref={cameraInput} hidden type="file" accept="image/*" capture="environment" onChange={(event) => {
                if (event.currentTarget.files) void addPhotos(event.currentTarget.files);
                event.currentTarget.value = "";
              }} />
            </div>
            {photos.length > 0 && (
              <ul className="grid grid-cols-3 gap-2 sm:gap-3">
                {photos.map((photo, index) => (
                  <li key={index} className="relative aspect-[4/3] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    <Image src={photo} alt={`Foto ${index + 1} del espacio`} fill unoptimized className="object-cover" />
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-2 py-0.5 text-xs font-semibold text-white">Vista {index + 1}</span>
                    <button type="button" aria-label={`Quitar foto ${index + 1}`} className="absolute right-1.5 top-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 hover:bg-[var(--bg-subtle)]" onClick={() => setPhotos((current) => current.filter((_, position) => position !== index))}>
                      <X aria-hidden="true" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {isPreparing && <p role="status" className="text-sm text-[var(--ink-secondary)]">Preparando fotos…</p>}
            {photoNotice && <p role="status" className="text-sm text-[var(--check-tight)]">{photoNotice}</p>}
          </section>

          <section className="space-y-4 p-5 sm:p-6">
            <h2 className="text-base font-semibold">Espacio y medidas</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Nombre del espacio
                <input name="title" required minLength={2} maxLength={80} placeholder="Dormitorio" className={fieldClass} />
              </label>
              <label className="text-sm font-medium">¿Cómo quieres usarlo?
                <input name="goal" required minLength={2} maxLength={240} placeholder="Dormir y trabajar con luz natural" className={fieldClass} />
              </label>
              <label className="text-sm font-medium">Ancho (cm)
                <input name="widthCm" type="number" required={!estimateFromPhoto} disabled={estimateFromPhoto} min={PHYSICS_RULES.minRoomCm} max={PHYSICS_RULES.maxRoomCm} placeholder="300" className={`${fieldClass} font-metric disabled:bg-[var(--bg-subtle)] disabled:opacity-60`} />
              </label>
              <label className="text-sm font-medium">Largo (cm)
                <input name="lengthCm" type="number" required={!estimateFromPhoto} disabled={estimateFromPhoto} min={PHYSICS_RULES.minRoomCm} max={PHYSICS_RULES.maxRoomCm} placeholder="400" className={`${fieldClass} font-metric disabled:bg-[var(--bg-subtle)] disabled:opacity-60`} />
              </label>
            </div>
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={estimateFromPhoto} onChange={(event) => setEstimateFromPhoto(event.currentTarget.checked)} className="size-4 accent-[var(--accent-primary)]" />
              Estimar desde foto
            </label>
          </section>

          <section className="space-y-5 p-5 sm:p-6">
            <fieldset className="min-w-0">
              <legend className="mb-3 text-base font-semibold">Estilo</legend>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
                {styleOptions.map((style) => (
                  <label key={style.id} className="cursor-pointer">
                    <input type="radio" name="style" value={style.id} checked={styleId === style.id} onChange={() => setStyleId(style.id)} className="peer sr-only" />
                    <span className={styleCardClass}>
                      {style.swatch && <span aria-hidden="true" className="h-7 rounded-sm border border-black/10" style={{ backgroundColor: style.swatch }} />}
                      <span className="text-sm font-semibold">{style.label}</span>
                      <span className="text-xs leading-relaxed text-[var(--ink-secondary)]">{style.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              <label className="mt-3 block text-sm font-medium">
                Describe o ajusta el estilo a tu gusto
                <textarea
                  name="styleDetails"
                  rows={2}
                  required={isCustomStyle}
                  minLength={isCustomStyle ? 2 : undefined}
                  maxLength={MAX_SPACE_STYLE_LENGTH - stylePrefix.length}
                  placeholder="Ej: Paredes blanco hueso, madera de nogal, detalles negro mate, ambiente cálido"
                  className={fieldClass}
                />
              </label>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">País
                <select className={fieldClass} value={country} onChange={(event) => {
                  const next = event.currentTarget.value as CountryCode;
                  setCountry(next);
                  setBudget(String(COUNTRIES[next].defaultBudget));
                }}>
                  {Object.values(COUNTRIES).map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Presupuesto ({COUNTRIES[country].currency})
                <input type="number" value={budget} onChange={(event) => setBudget(event.currentTarget.value)} required min={100} max={200000} className={`${fieldClass} font-metric`} />
              </label>
            </div>
          </section>

          <div className="space-y-3 rounded-b-xl bg-[var(--bg-canvas)] p-5 sm:p-6">
            {submitError && <p role="alert" className="text-sm text-[var(--check-conflict)]">{submitError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" aria-haspopup="dialog" onClick={() => setDrawerOpen(true)} className={secondaryClass}>
                  <Plus aria-hidden="true" size={16} /> Medidas exactas
                </button>
                {(measures.heightCm !== null || measures.openings.length > 0 || measures.keptItems.length > 0) && (
                  <span className="font-metric rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--ink-secondary)]">
                    {[
                      measures.openings.length ? `${measures.openings.length} abert.` : null,
                      measures.keptItems.length ? `${measures.keptItems.length} conserv.` : null,
                      measures.heightCm !== null ? `H ${measures.heightCm} cm` : null,
                    ].filter(Boolean).join(" · ")}
                  </span>
                )}
              </div>
              <button type="submit" disabled={isPreparing || busy} className="rounded-md bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60">
                {busy ? "Rediseñando…" : "Rediseñar espacio"}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
      <ExactMeasuresDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} {...measures} onApply={(value) => {
        setMeasures(value);
        setDrawerOpen(false);
      }} />
    </>
  );
}
