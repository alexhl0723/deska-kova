import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

const demos = [
  {
    href: "/p/demo-dormitorio-lima",
    title: "Dormitorio con estudio",
    location: "Lima, Perú",
    dimensions: "2.80 × 3.40 m",
    budget: "S/ 1,400",
    image:
      "https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=900&q=80",
  },
  {
    href: "/p/demo-home-office-cdmx",
    title: "Oficina en casa",
    location: "Ciudad de México, México",
    dimensions: "2.40 × 3.10 m",
    budget: "$6,500 MXN",
    image:
      "https://images.unsplash.com/photo-1593062096033-9a26b09da705?auto=format&fit=crop&w=900&q=80",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-12">
      <header className="flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] py-5 sm:py-6">
        <span className="text-lg font-bold tracking-tight">KovaSpace</span>
        <div className="flex items-center gap-3 text-sm font-medium">
          <Suspense fallback={null}>
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button type="button" className="cursor-pointer rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--accent-primary)]">
                  Iniciar sesión
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button type="button" className="cursor-pointer rounded-md bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">
                  Crear cuenta
                </button>
              </SignUpButton>
            </Show>
            <Show when="signed-in">
              <Link href="/workspace" className="text-xs font-semibold text-[var(--accent-primary)] hover:underline">
                Mis proyectos
              </Link>
              <UserButton />
            </Show>
          </Suspense>
        </div>
      </header>

      <main className="pb-16">
        <section aria-labelledby="home-title" className="py-12 sm:py-16">
          <h1
            id="home-title"
            className="max-w-4xl text-4xl leading-[1.08] font-bold tracking-[-0.055em] text-balance sm:text-6xl lg:text-7xl"
          >
            Rediseña tu espacio con medidas reales
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
            Con tus fotos, medidas y presupuesto, recibe una vista del antes y
            después, un plano a escala y una lista de muebles con precios y tiendas.
          </p>
          <Link
            href="/workspace"
            className="mt-7 inline-flex min-h-12 items-center gap-3 rounded-md bg-[var(--accent-primary)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-primary)]"
          >
            Rediseñar mi espacio
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </section>

        <section aria-labelledby="demo-title" className="border-t border-[var(--border-hairline)] pt-7">
          <h2 id="demo-title" className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">
            Proyectos de ejemplo
          </h2>
          <ul className="grid gap-5 sm:grid-cols-2">
            {demos.map((demo) => (
              <li key={demo.href}>
                <Link
                  href={demo.href}
                  className="group block h-full overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--accent-primary)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-primary)]"
                >
                  <div className="relative aspect-[2/1] bg-[var(--bg-subtle)]">
                    <Image
                      src={demo.image}
                      alt=""
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                  <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
                    <div>
                      <p className="text-sm text-[var(--ink-secondary)]">{demo.location}</p>
                      <h3 className="mt-1 text-lg font-bold tracking-tight sm:text-xl">
                        {demo.title}
                      </h3>
                      <p className="font-metric mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--ink-secondary)]">
                        <span>{demo.dimensions}</span>
                        <span aria-hidden="true">·</span>
                        <span>{demo.budget}</span>
                      </p>
                    </div>
                    <ArrowUpRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-[var(--accent-primary)]" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
