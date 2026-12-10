import { ClerkProvider } from "@clerk/nextjs";
import { APP_NAME } from "@deskathon/shared";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Hackathon starter with Next.js, Clerk, ElysiaJS, Drizzle, Neon & AI SDK",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="es">
        <body className="min-h-screen antialiased">{children}</body>
      </html>
    </ClerkProvider>
  );
}
