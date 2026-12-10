import type { App } from "@deskathon/api";
import { treaty } from "@elysiajs/eden";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export const api = treaty<App>(API_URL);

export function createAuthedApi(token: string) {
  return treaty<App>(API_URL, {
    headers: {
      authorization: `Bearer ${token}`,
    },
  });
}
