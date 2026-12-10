import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "KovaSpace · Rediseña tu espacio con medidas reales",
  description:
    "Rediseña tu cuarto u oficina a partir de tus fotos, medidas y presupuesto. Recibe una vista del resultado, un plano a escala y una lista de compras.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="es" className={`${plusJakarta.variable} ${jetBrainsMono.variable}`}>
        <body className="min-h-screen bg-[var(--bg-canvas)] font-sans text-[var(--ink-primary)] antialiased">
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
