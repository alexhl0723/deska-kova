"use client";

import { useChat } from "@ai-sdk/react";
import { useAuth } from "@clerk/nextjs";
import { DefaultChatTransport } from "ai";
import { Loader2, Plus, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { API_URL, createAuthedApi } from "@/lib/api";

interface WorkspaceItem {
  id: string;
  title: string;
  description: string | null;
}

export function WorkspaceStudio() {
  const { getToken } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [title, setTitle] = useState("");
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `${API_URL}/ai/chat`,
        headers: async (): Promise<Record<string, string>> => {
          const token = await getToken();
          return token ? { authorization: `Bearer ${token}` } : {};
        },
        body: () => ({
          workspaceId: selectedId,
        }),
      }),
    [getToken, selectedId],
  );

  const { messages, sendMessage, status } = useChat({ transport });
  const isBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const token = await getToken();
        if (!token) return;
        const { data, error: apiErr } = await createAuthedApi(token).workspaces.get();
        if (!active) return;
        if (apiErr) {
          setError("No se pudo conectar con apps/api");
          return;
        }
        if (Array.isArray(data)) {
          setWorkspaces(data);
          setSelectedId((prev) => prev ?? data[0]?.id);
        }
      } catch {
        if (active) setError("API offline — levanta apps/api en el puerto 3001");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [getToken]);

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    const token = await getToken();
    if (!token) return;

    const { data, error: apiErr } = await createAuthedApi(token).workspaces.post({
      title: title.trim(),
    });
    if (apiErr || !data) {
      setError("Error creando workspace");
      return;
    }
    setWorkspaces((prev) => [data, ...prev]);
    setSelectedId(data.id);
    setTitle("");
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || isBusy) return;
    setInput("");
    await sendMessage({ text });
  }

  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <aside className="flex flex-col gap-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
        <h2 className="text-sm font-semibold text-zinc-200">Workspaces</h2>

        <form onSubmit={handleCreateWorkspace} className="flex gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nuevo proyecto..."
            className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100 outline-none focus:border-zinc-600"
          />
          <button
            type="submit"
            aria-label="Crear workspace"
            className="inline-flex items-center justify-center rounded-lg bg-zinc-100 px-2.5 text-zinc-950 hover:bg-zinc-200"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>

        <div className="flex flex-col gap-1.5">
          {workspaces.map((ws) => (
            <button
              key={ws.id}
              type="button"
              onClick={() => setSelectedId(ws.id)}
              className={`rounded-lg px-3 py-2 text-left text-sm transition ${
                ws.id === selectedId
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
              }`}
            >
              {ws.title}
            </button>
          ))}
          {workspaces.length === 0 && (
            <p className="text-xs text-zinc-500">Crea tu primer workspace arriba.</p>
          )}
        </div>

        {error && <p className="text-xs text-amber-400">{error}</p>}
      </aside>

      <section className="flex min-h-[520px] flex-col rounded-xl border border-zinc-800 bg-zinc-900/40">
        <div className="border-b border-zinc-800 px-4 py-3 text-sm font-medium text-zinc-200">
          Copiloto IA (Streaming + Tools)
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {messages.length === 0 && (
            <p className="text-sm text-zinc-500">
              Escribe un objetivo o idea para probar el flujo completo Next.js → Clerk → ElysiaJS → Vercel AI SDK.
            </p>
          )}

          {messages.map((message) => (
            <div
              key={message.id}
              className={`rounded-lg px-4 py-3 text-sm ${
                message.role === "user"
                  ? "ml-auto max-w-[80%] bg-zinc-800 text-zinc-100"
                  : "mr-auto max-w-[90%] border border-zinc-800 bg-zinc-950 text-zinc-200"
              }`}
            >
              <div className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">
                {message.role}
              </div>
              <div className="space-y-2 whitespace-pre-wrap">
                {message.parts.map((part, idx) => {
                  if (part.type === "text") {
                    return <p key={idx}>{part.text}</p>;
                  }
                  if (part.type.startsWith("tool-")) {
                    return (
                      <div
                        key={idx}
                        className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-emerald-400"
                      >
                        Herramienta ejecutada: {part.type}
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSend} className="flex gap-2 border-t border-zinc-800 p-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe qué quieres construir..."
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600"
          />
          <button
            type="submit"
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50"
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Enviar
          </button>
        </form>
      </section>
    </div>
  );
}
