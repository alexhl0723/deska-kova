import { COUNTRIES, type CountryCode } from "@deskathon/shared";
import { z } from "zod";

const resultSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
  content: z.string().default(""),
});

export interface TavilyProductHit extends z.infer<typeof resultSchema> {
  storeName: string;
}

const CATEGORY_PATH_RE = /\/(?:[bcs](?=\/|$)|(?:cat\d*|category|categories|categoria|categorias|lista|listado|departamento|collection|collections|shop|search|buscar|lsc|marca)\b)/i;
const PRODUCT_PATH_RE = /\/(product|producto|p|pdp|dp|articulo|item)\/[^/]+|[-/](MPE|MLM|SKU)-?\d+|\/-\/A-\d+|\/\d{5,}(?:\/|$)/i;

export function scoreProductUrl(url: URL) {
  if (url.protocol !== "https:" || url.username || url.password) return 0;
  if (url.searchParams.has("Ntt") || url.searchParams.has("q") || url.searchParams.has("s")) return 0;
  if (CATEGORY_PATH_RE.test(url.pathname)) return 0;
  if (PRODUCT_PATH_RE.test(url.pathname)) return 2;
  return 1;
}

export function isDirectProductUrl(url: string): boolean {
  const parsed = URL.parse(url);
  return parsed !== null && scoreProductUrl(parsed) === 2;
}

export async function searchStoreProducts(params: {
  query: string;
  country: CountryCode;
  maxResults?: number;
}): Promise<TavilyProductHit[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return [];

  const stores = COUNTRIES[params.country].storeDomains.map((store) => new URL(`https://${store}`));
  const market = params.country === "PE" ? "Perú soles" : "México MXN";
  const maxResults = params.maxResults ?? 6;
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `${params.query} comprar precio ${market}`,
        include_domains: stores.map((store) => store.hostname),
        search_depth: "basic",
        max_results: Math.min(10, Math.max(8, maxResults + 4)),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return [];

    const data = z.object({ results: z.array(z.unknown()) }).safeParse(await response.json());
    if (!data.success) return [];
    const hits = data.data.results.flatMap((raw) => {
      const hit = resultSchema.safeParse(raw);
      if (!hit.success) return [];
      const url = new URL(hit.data.url);
      if (url.protocol !== "https:" || url.username || url.password) return [];
      const store = stores.find(({ hostname, pathname }) =>
        (url.hostname === hostname || url.hostname.endsWith(`.${hostname}`)) &&
        (pathname === "/" || url.pathname.startsWith(`${pathname}/`)),
      );
      return store ? [{ ...hit.data, storeName: url.hostname.replace(/^www\./, ""), _score: scoreProductUrl(url) }] : [];
    });
    return hits
      .filter((hit) => hit._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, maxResults)
      .map(({ _score, ...hit }) => hit);
  } catch {
    return [];
  }
}
