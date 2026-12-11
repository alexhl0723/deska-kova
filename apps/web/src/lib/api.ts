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

export function createAuthedApi(token: string, signal?: AbortSignal) {
  return treaty<App>(getClientBaseUrl(), {
    headers: {
      authorization: `Bearer ${token}`,
    },
    fetch: { signal },
  });
}

export async function getAuthedApi(getToken: () => Promise<string | null>, signal: AbortSignal) {
  signal.throwIfAborted();
  const deadline = AbortSignal.timeout(10_000);
  const waiting = AbortSignal.any([signal, deadline]);
  let abort: () => void = () => {};
  let token: string | null;
  try {
    const aborted = new Promise<never>((_, reject) => {
      abort = () => reject(deadline.aborted ? new Error("La sesión tardó demasiado en responder.") : signal.reason);
      waiting.addEventListener("abort", abort, { once: true });
    });
    token = await Promise.race([getToken(), aborted]);
  } finally {
    waiting.removeEventListener("abort", abort);
  }
  signal.throwIfAborted();
  if (!token) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");

  // Nested Eden proxies expose a dynamic "then". Only return the root client from async functions.
  return createAuthedApi(token, signal);
}
