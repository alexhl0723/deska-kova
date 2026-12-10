import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ProjectSpaceResultView,
  SpaceResultView,
} from "@/components/spaces/SpaceResultView";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function PublicSpacePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]+$/i.test(slug)) notFound();

  const { data, error, status } = await api.spaces.public({ slug }).get();
  if (status === 404) notFound();
  if (error || !data) throw new Error("No se pudo cargar el espacio compartido.");

  return (
    <>
      <header className="no-print border-b border-[var(--border-hairline)] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Link href="/" className="text-lg font-bold tracking-tight">KovaSpace</Link>
          <Link href="/workspace" className="rounded-md border border-[var(--border-strong)] px-3 py-2 text-sm font-semibold text-[var(--accent-primary)] hover:border-[var(--accent-primary)]">
            Diseña tu espacio
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9 print:p-0">
        {data.kind === "demo" ? (
          <SpaceResultView result={data.data} />
        ) : (
          <ProjectSpaceResultView
            project={{
              title: data.project.title,
              goal: data.project.goal,
              currency: data.project.currency,
              budgetAmount: data.project.budgetAmount,
              widthCm: data.project.widthCm,
              lengthCm: data.project.lengthCm,
              openingsJson: data.project.openingsJson,
              originalImage: data.project.photosJson[0],
            }}
            iteration={data.iteration}
            items={data.items}
          />
        )}
      </main>
    </>
  );
}
