import { expect, test } from "bun:test";
import { isDirectProductUrl, scoreProductUrl } from "./tavilySearch";

test("scores direct product links above category and ambiguous pages", () => {
  const direct = [
    "https://www.falabella.com.pe/falabella-pe/product/123456789/escritorio",
    "https://www.promart.pe/silla-roble/p/12345",
    "https://articulo.mercadolibre.com.mx/MLM-12345-silla",
    "https://www.ikea.com/mx/es/p/escritorio-SKU12345/",
    "https://www.homedepot.com.mx/escritorio/123456?color=roble",
    "https://www.liverpool.com.mx/pdp/escritorio/123456",
    "https://www.promart.pe/-/A-12345",
  ];
  for (const url of direct) {
    expect(isDirectProductUrl(url)).toBe(true);
    expect(scoreProductUrl(new URL(url))).toBe(2);
  }
  expect(scoreProductUrl(new URL("https://www.promart.pe/escritorio-roble"))).toBe(1);
});

test("penalizes category and search URLs even with product-like IDs", () => {
  for (const path of ["/b/muebles", "/cat123-muebles/123456", "/categorias/sillas", "/marca", "/listado/12345", "/p/12345?q=silla", "/12345?Ntt=silla", "/?s=silla"]) {
    const url = new URL(path, "https://www.liverpool.com.mx");
    expect(scoreProductUrl(url)).toBe(0);
    expect(isDirectProductUrl(url.href)).toBe(false);
  }
});

test("rejects invalid and non-HTTPS URLs", () => {
  expect(isDirectProductUrl("not a URL")).toBe(false);
  expect(isDirectProductUrl("http://www.promart.pe/silla/p/12345")).toBe(false);
  expect(isDirectProductUrl("https://user@www.promart.pe/silla/p/12345")).toBe(false);
});
