import type { SpatialAnalysisData, WeekendStep } from "@deskathon/db";
import { COUNTRIES, type CountryCode, type FloorplanData, type IterationRoute } from "@deskathon/shared";
import { solveRoomLayout, type FurnitureCandidate } from "./physics";

export interface DemoSpaceFixture {
  slug: string;
  title: string;
  subtitle: string;
  goal: string;
  style: string;
  country: CountryCode;
  currency: "PEN" | "MXN";
  budgetAmount: number;
  totalCost: number;
  beforeImage: string;
  afterImage: string;
  system1: { route: IterationRoute; latencyMs: number; reason: string };
  spatial: SpatialAnalysisData;
  floorplan: FloorplanData;
  weekendPlan: WeekendStep[];
}

type DemoItem = Pick<FurnitureCandidate, "id" | "category" | "name" | "widthCm" | "depthCm" | "price"> & {
  isKept?: boolean;
};

function makeDemo(input: Omit<DemoSpaceFixture, "currency" | "totalCost" | "floorplan"> & {
  openings: FloorplanData["openings"];
  furniture: DemoItem[];
}): DemoSpaceFixture {
  const { openings, furniture, ...demo } = input;
  const { currency } = COUNTRIES[demo.country];
  const candidates = furniture.map((item) => ({
    ...item,
    isKept: item.isKept ?? false,
    dimensionsVerified: item.isKept ?? false,
    currency,
    storeName: item.isKept ? "Ya lo tienes" : "Referencia estimada",
    sourceUrl: null,
  }));
  const room = {
    widthCm: demo.spatial.estimatedWidthCm,
    lengthCm: demo.spatial.estimatedLengthCm,
    openings,
  };
  const { items, physics } = solveRoomLayout({ ...room, candidates });
  return {
    ...demo,
    currency,
    totalCost: items.reduce((total, item) => total + item.price, 0),
    floorplan: { ...room, items, physics },
  };
}

export const DEMO_SPACES = [
  makeDemo({
    slug: "demo-dormitorio-lima",
    title: "Dormitorio + Estudio Compacto",
    subtitle: "Lima · 2.80 × 3.40 m · S/ 1,400",
    goal: "Dormitorio luminoso con zona para estudiar sin tapar la ventana",
    style: "Nórdico Cálido",
    country: "PE",
    budgetAmount: 1400,
    beforeImage: "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1200&q=80",
    afterImage: "https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=1200&q=80",
    system1: { route: "full_pipeline", latencyMs: 318, reason: "Un escritorio compacto permite conservar la cama y despejar la ventana." },
    spatial: {
      estimatedWidthCm: 280,
      estimatedLengthCm: 340,
      naturalLightDirection: "Ventana al norte",
      existingFeatures: ["Piso laminado claro", "Puerta al sur de 85 cm"],
      recommendedZones: ["Área de descanso", "Área de estudio con acceso a luz natural"],
    },
    openings: [
      { id: "d1", kind: "door", wall: "south", offsetCm: 175, widthCm: 85 },
      { id: "w1", kind: "window", wall: "north", offsetCm: 70, widthCm: 140 },
    ],
    furniture: [
      { id: "kept-bed", category: "cama", name: "Cama de dos plazas", widthCm: 140, depthCm: 190, price: 0, isKept: true },
      { id: "new-desk", category: "escritorio", name: "Escritorio compacto de roble claro", widthCm: 85, depthCm: 40, price: 429 },
      { id: "new-chair", category: "silla", name: "Silla de malla gris", widthCm: 50, depthCm: 52, price: 369 },
      { id: "new-shelf", category: "almacenaje", name: "Estante vertical", widthCm: 45, depthCm: 30, price: 389 },
    ],
    weekendPlan: [
      { order: 1, title: "Preparar el dormitorio", detail: "Despeja el piso y marca la zona de apertura de la puerta y la ventana.", estimatedMinutes: 30 },
      { order: 2, title: "Colocar la cama y armar el escritorio", detail: "Sigue el plano y revisa el paso antes de instalar el estante.", estimatedMinutes: 90 },
      { order: 3, title: "Ordenar el espacio de estudio", detail: "Coloca la silla y agrupa los cables bajo el tablero.", estimatedMinutes: 25 },
    ],
  }),
  makeDemo({
    slug: "demo-home-office-cdmx",
    title: "Home Office en Recámara Estrecha",
    subtitle: "CDMX · 2.40 × 3.10 m · $6,500 MXN",
    goal: "Setup limpio para videollamadas con buen fondo y paso cómodo",
    style: "Setup Limpio",
    country: "MX",
    budgetAmount: 6500,
    beforeImage: "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80",
    afterImage: "https://images.unsplash.com/photo-1593062096033-9a26b09da705?auto=format&fit=crop&w=1200&q=80",
    system1: { route: "full_pipeline", latencyMs: 294, reason: "Un escritorio de 50 cm de fondo deja margen para la silla y el almacenaje." },
    spatial: {
      estimatedWidthCm: 240,
      estimatedLengthCm: 310,
      naturalLightDirection: "Ventana lateral al este",
      existingFeatures: ["Muro largo al oeste", "Puerta al norte de 80 cm"],
      recommendedZones: ["Estación de trabajo", "Almacenaje accesible desde la silla"],
    },
    openings: [
      { id: "d1", kind: "door", wall: "north", offsetCm: 145, widthCm: 80 },
      { id: "w1", kind: "window", wall: "east", offsetCm: 90, widthCm: 110 },
    ],
    furniture: [
      { id: "new-desk", category: "escritorio", name: "Escritorio estrecho blanco y madera", widthCm: 120, depthCm: 50, price: 2690 },
      { id: "new-chair", category: "silla", name: "Silla compacta sin descansabrazos fijos", widthCm: 56, depthCm: 56, price: 2150 },
      { id: "new-cabinet", category: "almacenaje", name: "Cajonera con ruedas", widthCm: 36, depthCm: 50, price: 1050 },
    ],
    weekendPlan: [
      { order: 1, title: "Marcar la zona de trabajo", detail: "Mide el escritorio sobre el piso y comprueba que la puerta abra por completo.", estimatedMinutes: 25 },
      { order: 2, title: "Montar el escritorio y la cajonera", detail: "Deja libre el acceso a la ventana al ubicar ambas piezas.", estimatedMinutes: 60 },
      { order: 3, title: "Probar cámara e iluminación", detail: "Ajusta la silla y la orientación de la pantalla con la luz lateral disponible.", estimatedMinutes: 25 },
    ],
  }),
];
