export const APP_NAME = "KovaSpace";

export const MAX_PROMPT_LENGTH = 4000;

export const MAX_SPACE_PHOTOS = 3;

const googleVisionModel = "gemini-2.5-flash";

export const AI_MODELS = {
  system1Gateway: "liquid/d1.2",
  groqFast: "openai/gpt-oss-20b",
  groqReasoning: "openai/gpt-oss-120b",
  groqTools: "qwen/qwen3.8-27b",
  googleVision: googleVisionModel,
  googleVisionLite: "gemini-2.5-flash-lite",
  googleFast: googleVisionModel,
  googleImageEdit: "gemini-2.5-flash-image",
  gatewayImageEdit: "bfl/flux-2-pro",
  gatewayImageFallback: "bfl/flux-kontext-max",
} as const;

export const SPACE_STYLES = [
  { id: "nordico-calido", label: "Nórdico Cálido", swatch: "#E8DFD1", hint: "Madera clara, lino, luz suave" },
  { id: "japandi", label: "Japandi Sereno", swatch: "#D6CFC2", hint: "Líneas bajas, roble, calma" },
  { id: "setup-limpio", label: "Setup Limpio", swatch: "#DCE3E6", hint: "Escritorio ordenado, cables ocultos" },
  { id: "industrial-suave", label: "Industrial Suave", swatch: "#CFCBC4", hint: "Metal negro mate, madera cálida" },
] as const;

export const MAX_SPACE_STYLE_LENGTH = 240;

export type SpaceStylePresetId = typeof SPACE_STYLES[number]["id"];

export function describeSpaceStyle(style: string): {
  presetId: SpaceStylePresetId | null;
  label: string;
  customDetails: string;
  promptSummary: string;
} {
  const text = style.trim();
  const separator = text.indexOf("·");
  const id = separator < 0 ? text : text.slice(0, separator).trim();
  const preset = SPACE_STYLES.find((entry) => entry.id === id);
  if (!preset) {
    return { presetId: null, label: "Estilo personalizado", customDetails: text, promptSummary: text };
  }

  const customDetails = separator < 0 ? "" : text.slice(separator + 1).trim();
  const summary = `${preset.label}: ${preset.hint}`;
  return {
    presetId: preset.id,
    label: preset.label,
    customDetails,
    promptSummary: customDetails ? `${summary}. Detalles prioritarios: ${customDetails}` : summary,
  };
}

export const COUNTRIES = {
  PE: {
    code: "PE",
    label: "Perú (S/)",
    currency: "PEN",
    symbol: "S/",
    defaultBudget: 1500,
    storeDomains: ["sodimac.com.pe", "promart.pe", "falabella.com.pe", "mercadolibre.com.pe"],
  },
  MX: {
    code: "MX",
    label: "México ($ MXN)",
    currency: "MXN",
    symbol: "$",
    defaultBudget: 7000,
    storeDomains: ["ikea.com/mx", "homedepot.com.mx", "liverpool.com.mx", "mercadolibre.com.mx"],
  },
} as const;

export const PHYSICS_RULES = {
  doorSwingCm: 80,
  minPassClearanceCm: 60,
  tightPassClearanceCm: 45,
  windowClearanceCm: 30,
  tallWindowClearanceCm: 120,
  minRoomCm: 150,
  maxRoomCm: 1500,
} as const;
