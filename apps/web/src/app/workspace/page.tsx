import { UserButton } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SpaceStudio } from "@/components/spaces/SpaceStudio";

export default async function WorkspacePage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  return (
    <>
      <header className="no-print border-b border-[var(--border-hairline)] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-8">
          <Link href="/" className="text-lg font-bold tracking-tight">KovaSpace</Link>
          <UserButton />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9 print:p-0">
        <SpaceStudio />
      </main>
    </>
  );
}
