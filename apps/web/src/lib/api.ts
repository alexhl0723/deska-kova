import type { App } from "@deskathon/api";
import { treaty } from "@elysiajs/eden";

export const API_URL = (
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:3001"
).replace("://localhost:", "://127.0.0.1:");

function getClientBaseUrl() {
  if (typeof window !== "undefined") {
    return `${window.location.origin}/api/backend`;
  }
  return API_URL;
}

export const api = treaty<App>(getClientBaseUrl());

export function createAuthedApi(token: string) {
  return treaty<App>(getClientBaseUrl(), {
    headers: {
      authorization: `Bearer ${token}`,
    },
  });
}
