import { verifyToken } from "@clerk/backend";
import { TokenVerificationError } from "@clerk/backend/errors";
import { getDb, users } from "@deskathon/db";
import { Elysia } from "elysia";

/**
 * Verifies the Clerk Bearer JWT and ensures the user row exists in Neon
 * via a lazy upsert (avoids needing Clerk webhooks during a hackathon).
 */
export const authPlugin = new Elysia({ name: "auth-plugin" }).derive(
  { as: "scoped" },
  async ({ request, set }) => {
    const authHeader = request.headers.get("authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

    if (!token) {
      set.status = 401;
      throw new Error("Missing authorization token");
    }

    const secretKey = process.env.CLERK_SECRET_KEY;
    if (!secretKey) {
      set.status = 500;
      throw new Error("CLERK_SECRET_KEY is not configured");
    }

    const verified = await verifyToken(token, { secretKey }).catch((error: unknown) => {
      if (error instanceof TokenVerificationError && error.reason.startsWith("token-")) {
        set.status = 401;
        throw new Error("Invalid session token");
      }
      throw error;
    });
    const userId = verified.sub;

    if (!userId) {
      set.status = 401;
      throw new Error("Invalid session token");
    }

    await getDb()
      .insert(users)
      .values({ id: userId })
      .onConflictDoNothing({ target: users.id });

    return { userId };
  },
);
