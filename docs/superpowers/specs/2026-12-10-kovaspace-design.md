# KovaSpace — Especificación de Diseño (Deskathon 2026)

> **Temática oficial:** *Agentes para todos* — Un producto para personas comunes donde un equipo de agentes hace el trabajo completo de principio a fin y entrega un resultado terminado (sin chat genérico).
> **Repo:** `https://github.com/alexhl0723/deska-kova`
> **Stack:** Next.js 16 + Tailwind v4 + Clerk + ElysiaJS (Eden Treaty) + Drizzle ORM + Neon PostgreSQL + Vercel AI SDK v7 (`@ai-sdk/groq`, `@ai-sdk/google`, `experimental_decide`, `gateway`, `generateImage`) + Tavily Search.

---

## 1. Tesis del Producto y Ajuste a Rúbrica (100 pts)

Las apps tradicionales de "rediseño de cuartos con IA" solo pintan una imagen bonita encima de tu foto, inventando muebles que no existen, no caben por la puerta y no tienen precio real.

**KovaSpace** convierte 1–3 fotos de tu espacio (y/o medidas reales) + tu estilo + tu presupuesto en **4 entregables terminados listos para ejecutar**:
1. **Rediseño visual Antes / Después** respetando la estructura física real de tu foto.
2. **Plano 2D SVG a escala real** con cotas en metros/cm y validación física sin colisiones (puerta, ventana, pasillos).
3. **Lista de compras real** dentro de tu presupuesto con medidas, tiendas y enlaces verificados en tu país (`PEN S/` o `MXN $`).
4. **Plan de armado de fin de semana** exportable en PDF/impresión y compartible por enlace público (`/p/[slug]`).

| Criterio (Rúbrica) | Puntos | Cómo lo cumple KovaSpace |
| :--- | :---: | :--- |
| **Funciona** | 30 | Todo corre en vivo sobre Neon + AI SDK + Tavily + Motor físico determinístico con tests en `bun test`. |
| **Uso de agentes** | 25 | 5 agentes coordinados (System 1 Router `liquid/d1.2` + Espacial Visión + Buscador Web + Motor Físico 2D + Diseñador Visual). |
| **Utilidad** | 20 | Resuelve un problema real de mudanza, remodelación, cuarto u oficina con presupuesto y medidas reales. |
| **Originalidad** | 15 | Combina rediseño fotorrealista + validación matemática de colisiones 2D + búsqueda de muebles reales + iteración selectiva. |
| **Presentación** | 10 | UI minimalista de nivel producto (luz cálida arquitectónica, cero ruido) + demos precargados en 1 clic. |

---

## 2. Principios de Diseño Frontend (Minimalista, Claro, Nivel Estudio)

Inspirado en estudios arquitectónicos modernos, **IKEA Kreativ**, **Apple** y **Linear** (en modo claro cálido):
- **Cero estética "IA oscura con neón" y cero burbujas de chat.**
- **Superficies limpias y luminosas:** Fondo cálido tipo papel arquitectónico (`#FAF9F7`), tarjetas blancas (`#FFFFFF`), bordes finos (`#E4E4E7`), tinta principal (`#18181B`), texto secundario (`#52525B`).
- **Acento sobrio:** Negro tinta para acciones primarias (`#18181B`) + acento terracota/salvia cálido (`#C26D4A` / `#2F6F5E`) y semáforo físico claro (`Verde #15803D` cabe holgado, `Ámbar #B45309` paso justo, `Rojo #B91C1C` colisión).
- **Tipografía y números tabulares:** Sans limpia para interfaz (`Plus Jakarta Sans` o `Inter`) + `JetBrains Mono` (`tabular-nums`) para todas las medidas (`3.20 m × 4.00 m`, `75 cm libre`) y precios (`S/ 429`).
- **Foco en el espacio:** El protagonista visual es la foto Antes/Después y el Plano 2D a escala, con mucho aire alrededor.

---

## 3. Flujo de Usuario (Sin Chat)

### 3.1. Inicio / Landing (`/`)
- Propuesta clara en 1 frase + **2 proyectos de ejemplo precargados en 1 clic** (ej. *Dormitorio pequeño en Lima 2.8×3.4m · S/ 1,400* y *Home Office en cuarto compartido 2.4×3.0m · $6,500 MXN*) para que cualquier persona o jurado pruebe sin registrarse ni subir fotos primero.
- Botón principal **"Rediseñar mi espacio"** → lleva al Studio (`/workspace`).

### 3.2. Studio de Entrada (2 Niveles de Precisión)
- **Modo Rápido (15 segundos, por defecto):**
  - Subir o tomar **1 a 3 fotos** del espacio.
  - **Medidas básicas:** Ancho (`m`) × Largo (`m`) o toggle *"Estimar desde la foto"*.
  - **Objetivo y Estilo:** qué uso quieres (*Dormitorio + estudio, Sala, Home Office, Local*) y estilo (*Minimalista Cálido, Nórdico, Setup Limpio, Industrial*).
  - **País/Moneda y Presupuesto:** `Perú (PEN S/)` o `México (MXN $)` + monto tope.
- **Modo Medidas Exactas (desplegable opcional):**
  - Altura del techo (`m`).
  - Ubicación de **Puerta** (pared Norte/Sur/Este/Oeste + ancho en `cm` + sentido de apertura) y **Ventana** (pared + ancho en `cm`).
  - **Muebles que ya tengo y conservo:** lista rápida (`nombre`, `ancho cm`, `fondo cm`) para que el motor físico los respete en el plano y no los reemplace.

### 3.3. Progreso en Vivo del Equipo de Agentes
Al pulsar **"Diseñar mi espacio"**, la pantalla muestra un **stepper limpio en tiempo real (vía SSE)**:
1. **System 1 (`liquid/d1.2`):** Validación física instantánea (~350 ms) y clasificación del alcance.
2. **Agente Espacial:** Análisis de fotos, luz natural, paredes libres y cruce con medidas.
3. **Agente Buscador:** Búsqueda de muebles reales en tiendas del país respetando ancho máximo y presupuesto.
4. **Motor Físico 2D:** Posicionamiento y verificación matemática de colisiones, puerta y pasillos.
5. **Agente Visual:** Generación del render **Antes / Después** preservando la geometría de tu foto.

*(Incluye una barra colapsable discreta **"Telemetría de Agentes"** para el jurado con latencia de System 1, modelo usado y ruta elegida).*

### 3.4. Resultado Terminado e Iteración Selectiva
1. **Comparador Antes / Después:** Slider deslizable interactivo sobre la foto original del usuario.
2. **Plano 2D SVG a Escala:** Vista superior limpia con cotas en `m`/`cm`, arco de apertura de puerta, ventana y cada mueble ubicado con su etiqueta y badge físico (`✓ 78 cm de paso libre`).
3. **Lista de Compras Real & Presupuesto:**
   - Barra de presupuesto usado vs disponible.
   - Tarjetas por mueble con: foto/ícono, título real, medidas (`Ancho × Fondo cm` con badge `Medida verificada` o `Estimada`), precio, enlace a tienda y botón **"Cambiar por otro / más compacto"**.
4. **Barra de Iteración (No Chat):**
   - Controles directos para editar **Ancho/Largo**, **Presupuesto**, **Estilo**, activar/desactivar **Muebles conservados**, o pedir un ajuste puntual (ej. *"Cambia el escritorio por uno de máximo 100 cm"*).
   - **System 1 (`liquid/d1.2`)** decide qué re-ejecutar:
     - `re_search_item` (solo cambia 1 mueble + recalcula plano en ~2s),
     - `re_layout` (reubica muebles con nuevas medidas sin re-buscar todo),
     - `re_render` (regenera solo la imagen visual),
     - `full_pipeline` (cambio mayor de estilo o habitación).
5. **Entregables Finales:**
   - **Plan de Fin de Semana:** Checklist ordenado (vaciar zona → pintar/iluminar → armar pieza grande → colocar detalles).
   - **Compartir (`/p/[slug]`):** Vista pública limpia de solo lectura.
   - **Exportar PDF / Imprimir:** Hoja de especificaciones limpia vía `@media print`.

---

## 4. Arquitectura Técnica y Blindaje

### 4.1. Esquema de Base de Datos (`packages/db/src/schema/spaces.ts`)
- `space_projects`:
  - `id` (uuid PK), `userId` (text FK -> `users.id`), `slug` (text unique para `/p/[slug]`), `title` (text), `goal` (text), `style` (text), `country` (`PE` | `MX`), `currency` (`PEN` | `MXN`), `budgetAmount` (integer), `widthCm` (integer nullable), `lengthCm` (integer nullable), `heightCm` (integer nullable), `estimateFromPhoto` (boolean), `openingsJson` (jsonb: puerta/ventana), `photosJson` (jsonb: referencias/dataURLs optimizadas), `keptItemsJson` (jsonb), `createdAt`, `updatedAt`.
- `space_iterations`:
  - `id` (uuid PK), `projectId` (uuid FK -> `space_projects.id`), `version` (integer), `triggerAction` (text: `initial` | `iterate`), `system1Route` (text), `system1LatencyMs` (integer), `system1Reason` (text), `spatialAnalysisJson` (jsonb), `floorplanJson` (jsonb), `physicalChecksJson` (jsonb), `afterImageData` (text nullable), `totalCost` (integer), `weekendPlanJson` (jsonb), `status` (`running` | `completed` | `partial` | `failed`), `createdAt`.
- `space_items`:
  - `id` (uuid PK), `iterationId` (uuid FK -> `space_iterations.id`), `category` (text), `name` (text), `isKept` (boolean), `widthCm` (integer), `depthCm` (integer), `dimensionsVerified` (boolean), `price` (integer), `currency` (text), `storeName` (text nullable), `sourceUrl` (text nullable), `xCm` (integer), `yCm` (integer), `rotationDeg` (integer), `fitStatus` (`ok` | `tight` | `conflict`), `fitNote` (text).

### 4.2. Motor Físico 2D Determinístico (`apps/api/src/modules/spaces/physics.ts`)
- Representa la habitación en centímetros (`0..widthCm`, `0..lengthCm`).
- Define zonas prohibidas:
  - Zona de barrido de puerta (`80 cm × 80 cm` frente a la puerta configurada).
  - Franja de luz/acceso frente a ventana (no poner muebles altos frente a ventana baja).
- Algoritmo de colocación y validación:
  - Coloca muebles conservados y nuevos respetando orientación contra pared o centro según categoría.
  - Verifica intersecciones AABB (Axis-Aligned Bounding Box) entre muebles y con la zona de puerta.
  - Calcula el pasillo mínimo libre (`clearanceCm`) entre zonas funcionales.
  - Devuelve `fitStatus` (`ok` si `>= 60 cm`, `tight` si `45–59 cm`, `conflict` si hay choque o `< 45 cm`).
  - Si detecta `conflict`, el orquestador pide al Agente Buscador un ítem más compacto (hasta 2 reintentos automáticos) o reporta el conflicto exacto en centímetros al usuario.

### 4.3. Estrategia de Proveedores de IA y Fallbacks
- **System 1 (`liquid/d1.2`):** Via `experimental_decide` / AI Gateway (`AI_GATEWAY_API_KEY`). Si falta la key o falla la red, fallback automático a Groq (`openai/gpt-oss-20b`) registrando el fallback en telemetría.
- **Visión Espacial:** `@ai-sdk/google` (`gemini-2.5-flash`) recibiendo hasta 3 fotos del espacio.
- **Búsqueda Real de Muebles:** API de **Tavily** (`TAVILY_API_KEY`) con consultas acotadas por país (`PE`: Sodimac, Promart, Falabella, IKEA, MercadoLibre Perú; `MX`: IKEA México, Home Depot, Liverpool, MercadoLibre México) + extracción estructurada con Groq (`qwen/qwen3.8-27b` / `openai/gpt-oss-120b`). Regla estricta: **nunca inventar URLs**; si no hay URL de resultado real, `sourceUrl = null` y se muestra como `"Referencia estimada"`.
- **Render Visual Antes/Después:** `gemini-2.5-flash-image` vía `@ai-sdk/google` o AI Gateway enviando la foto principal del usuario como entrada multimodal para preservar paredes/ventana/ángulo. Si el render falla o excede timeout (`25s`), la iteración termina con estado `partial` entregando Plano 2D + Lista Real + Presupuesto y un botón *"Reintentar vista visual"*.

---

## 5. Planificación por Sesiones con Horarios (Jueves 10 → Sábado 12)

> **Hora de referencia:** Perú (`UTC−5`). Entrega oficial: **sábado 12 · 1:00 p. m. Perú** (*12:00 p. m. México*).

| Sesión | Horario (Perú) | Foco y Entregable | Orquestación |
| :--- | :--- | :--- | :--- |
| **S0 — Smoke Test de APIs** | Jue 10 · 3:15 – 4:00 p. m. | Probar en vivo `liquid/d1.2`, Gemini Image Edit (sobre foto real de cuarto) y Tavily API con `.env` real antes de construir UI. | Agente Backend / Verificación |
| **S1 — Fundaciones y Motor Físico** | Jue 10 · 4:00 – 6:30 p. m. | Esquemas Zod (`@deskathon/shared`), tablas Drizzle (`@deskathon/db` + `db:push`), y **Motor Físico 2D** probado con `bun test` (TDD). *(Pausa 5:00 p.m. para charla de Markos Aguilar).* | Subagente Core / TDD |
| **S2 — Pipeline Multi-Agente Backend** | Jue 10 · 6:30 – 9:30 p. m. | Módulo `apps/api/src/modules/spaces/`: System 1 Router, Agente Espacial, Agente Buscador Tavily, Agente Visual Gemini Image y endpoint SSE `/spaces/:id/run` + `/iterate`. | Subagente AI Pipeline |
| **S3 — UI Minimalista: Landing + Studio Entrada** | Vie 11 · 9:00 a. m. – 12:30 p. m. | Sistema visual claro arquitectónico en `apps/web`, Landing con 2 demos precargados en 1 clic, Studio de entrada (Modo Rápido + Modo Medidas Exactas) y stepper SSE en vivo. | Subagente Frontend |
| **S4 — UI Resultados: Slider, Plano 2D SVG e Iteración** | Vie 11 · 2:00 – 6:00 p. m. | Comparador Antes/Después, renderizador SVG interactivo a escala con cotas y semáforo físico, tarjetas de compra reales, barra de iteración System 1 y vista `/p/[slug]` + `@media print`. | Subagente Frontend |
| **S5 — Integración E2E, Pulido y Deploy** | Vie 11 · 7:00 – 10:30 p. m. | Pruebas reales con fotos de habitaciones reales (Perú y México), ajuste de prompts de imagen, deploy en Railway (`api` + `web`) y validación en producción. | Orquestador + QA |
| **S6 — Video Demo (≤3 min) y Entrega** | Sáb 12 · 9:00 a. m. – 12:30 p. m. | Grabar demo real sin cortes falsos, revisar README y descripción del repo, subir entrega antes de la 1:00 p. m. Perú. | Alex + Revisión Final |
