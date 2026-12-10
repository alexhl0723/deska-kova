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

export async function searchStoreProducts(params: {
  query: string;
  country: CountryCode;
  maxResults?: number;
}): Promise<TavilyProductHit[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return [];

  const stores = COUNTRIES[params.country].storeDomains.map((store) => new URL(`https://${store}`));
  const market = params.country === "PE" ? "Perú soles" : "México MXN";
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `${params.query} precio ${market}`,
        include_domains: stores.map((store) => store.hostname),
        search_depth: "basic",
        max_results: params.maxResults ?? 4,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return [];

    const data = z.object({ results: z.array(z.unknown()) }).safeParse(await response.json());
    if (!data.success) return [];
    return data.data.results.flatMap((raw) => {
      const hit = resultSchema.safeParse(raw);
      if (!hit.success) return [];
      const url = new URL(hit.data.url);
      if (url.protocol !== "https:" || url.username || url.password) return [];
      const store = stores.find(({ hostname, pathname }) =>
        (url.hostname === hostname || url.hostname.endsWith(`.${hostname}`)) &&
        (pathname === "/" || url.pathname.startsWith(`${pathname}/`)),
      );
      return store ? [{ ...hit.data, storeName: url.hostname.replace(/^www\./, "") }] : [];
    });
  } catch {
    return [];
  }
}
