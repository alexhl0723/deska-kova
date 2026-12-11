import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPSTREAM_HEADER_TIMEOUT_MS = 30_000;

function resolveUpstreamBase() {
  const raw = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001";
  return raw.replace("://localhost:", "://127.0.0.1:").replace(/\/$/, "");
}

async function forward(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const target = new URL(`${resolveUpstreamBase()}/${path.join("/")}`);
  target.search = req.nextUrl.search;

  const headers = new Headers();
  const auth = req.headers.get("authorization");
  const contentType = req.headers.get("content-type");
  const accept = req.headers.get("accept");
  if (auth) headers.set("authorization", auth);
  if (contentType) headers.set("content-type", contentType);
  if (accept) headers.set("accept", accept);

  const deadline = new AbortController();
  const timeout = setTimeout(() => deadline.abort(), UPSTREAM_HEADER_TIMEOUT_MS);
  let upstream: Response;
  try {
    const options: RequestInit & { duplex?: "half" } = {
      method: req.method,
      headers,
      cache: "no-store",
      signal: AbortSignal.any([req.signal, deadline.signal]),
    };
    if (req.body && req.method !== "GET" && req.method !== "HEAD") {
      options.body = req.body;
      options.duplex = "half";
    }
    upstream = await fetch(target, options);
  } catch {
    return Response.json(
      { error: deadline.signal.aborted ? "La API tardó demasiado en responder." : "No se pudo conectar con la API." },
      { status: deadline.signal.aborted ? 504 : 502 },
    );
  } finally {
    clearTimeout(timeout);
  }

  const outHeaders = new Headers();
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType) outHeaders.set("content-type", upstreamType);
  if (upstreamType?.includes("text/event-stream")) {
    outHeaders.set("cache-control", "no-cache, no-transform");
    outHeaders.set("x-accel-buffering", "no");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forward(req, context);
}

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forward(req, context);
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forward(req, context);
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forward(req, context);
}
