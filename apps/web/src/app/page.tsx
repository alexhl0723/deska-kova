import { APP_NAME } from "@deskathon/shared";
import { ArrowRight, Cpu, Layers, Sparkles } from "lucide-react";
import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <div className="mb-6 inline-flex w-fit items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1 text-xs text-zinc-300">
        <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
        <span>Next.js 16 · ElysiaJS + Eden · Drizzle + Neon · Vercel AI SDK</span>
      </div>

      <h1 className="text-4xl font-bold tracking-tight text-zinc-50 sm:text-5xl">
        {APP_NAME}
      </h1>
      <p className="mt-4 max-w-2xl text-base text-zinc-400 sm:text-lg">
        Esqueleto profesional listo para construir rápido en el hackathon: monorepo tipado de punta a punta con streaming de IA y autenticación lista.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link
          href="/workspace"
          className="inline-flex items-center gap-2 rounded-lg bg-zinc-50 px-5 py-2.5 text-sm font-medium text-zinc-950 transition hover:bg-zinc-200"
        >
          Abrir Workspace
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/sign-in"
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-5 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
        >
          Iniciar sesión
        </Link>
      </div>

      <div className="mt-14 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <Layers className="h-5 w-5 text-emerald-400" />
          <h2 className="mt-3 font-semibold text-zinc-100">Tipado E2E sin fricción</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Eden Treaty conecta ElysiaJS y Next.js con autocompletado automático y Drizzle sobre Neon.
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <Cpu className="h-5 w-5 text-sky-400" />
          <h2 className="mt-3 font-semibold text-zinc-100">Agentes y Tools listos</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Streaming con Vercel AI SDK, prompts separados y tools listas para adaptar a la temática.
          </p>
        </div>
      </div>
    </main>
  );
}
