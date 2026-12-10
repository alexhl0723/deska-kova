import { UserButton } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WorkspaceStudio } from "@/components/workspace/WorkspaceStudio";

export default async function WorkspacePage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-50">
      <header className="border-b border-zinc-800 px-6 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="text-sm font-semibold text-zinc-100">
            Deskathon Studio
          </Link>
          <UserButton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <WorkspaceStudio />
      </main>
    </div>
  );
}
