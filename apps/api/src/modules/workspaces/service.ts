import { and, desc, eq, getDb, runs, workspaces } from "@deskathon/db";
import type { CreateWorkspaceInput } from "@deskathon/shared";

export async function listUserWorkspaces(userId: string) {
  return getDb()
    .select()
    .from(workspaces)
    .where(eq(workspaces.userId, userId))
    .orderBy(desc(workspaces.createdAt));
}

export async function createUserWorkspace(userId: string, input: CreateWorkspaceInput) {
  const [created] = await getDb()
    .insert(workspaces)
    .values({
      userId,
      title: input.title,
      description: input.description ?? null,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create workspace");
  }

  return created;
}

export async function getWorkspaceWithRuns(userId: string, workspaceId: string) {
  const db = getDb();
  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .limit(1);

  if (!workspace) return null;

  const history = await db
    .select()
    .from(runs)
    .where(eq(runs.workspaceId, workspace.id))
    .orderBy(desc(runs.createdAt));

  return { workspace, runs: history };
}
