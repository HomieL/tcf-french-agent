import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";

import { getDb, type Db } from "@/lib/db/client";
import { authAccounts, authRateLimits, authSessions, authUsers, authVerifications } from "@/lib/db/schema";
import { deleteLearnerData, transferLearnerData } from "@/lib/services/accounts";

function socialProviders() {
  const providers: Record<string, { clientId: string; clientSecret: string }> = {};
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.google = { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET };
  }
  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    providers.github = { clientId: process.env.GITHUB_CLIENT_ID, clientSecret: process.env.GITHUB_CLIENT_SECRET };
  }
  return providers;
}

/** Which social sign-in buttons to show (no secrets leave the server). */
export function enabledSocialProviders(): ("google" | "github")[] {
  return Object.keys(socialProviders()) as ("google" | "github")[];
}

export function buildAuth(db: Db) {
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        rateLimit: authRateLimits,
      },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    user: {
      // Learners can delete their account (design doc privacy rule). Email users confirm with their
      // password; guests, who have none, need a fresh session.
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          await db.transaction((tx) => deleteLearnerData(tx, user.id));
        },
      },
    },
    socialProviders: socialProviders(),
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    rateLimit: {
      enabled: process.env.AUTH_RATE_LIMIT !== "off",
      storage: "database",
      window: 60,
      max: 60,
      // Each guest gets its own model budget, so guest creation itself must be throttled.
      customRules: { "/sign-in/anonymous": { window: 60 * 60, max: 5 } },
    },
    plugins: [
      anonymous({
        emailDomainName: "guest.tcf-coach.invalid",
        generateName: () => "Guest",
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          await transferLearnerData(db, anonymousUser.user.id, newUser.user.id);
        },
      }),
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof buildAuth>;

const globalForAuth = globalThis as unknown as { __tcfAuth?: Promise<Auth> };

export function getAuth(): Promise<Auth> {
  if (!globalForAuth.__tcfAuth) {
    globalForAuth.__tcfAuth = getDb()
      .then(buildAuth)
      .catch((err) => {
        globalForAuth.__tcfAuth = undefined;
        throw err;
      });
  }
  return globalForAuth.__tcfAuth;
}

export interface CurrentUser {
  id: string;
  name: string;
  email: string | null;
  isGuest: boolean;
}

/** Resolve the signed-in (or guest) user from request headers, or null when there is no session. */
export async function getCurrentUser(headers: Headers): Promise<CurrentUser | null> {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  const isGuest = Boolean(session.user.isAnonymous);
  return { id: session.user.id, name: session.user.name, email: isGuest ? null : session.user.email, isGuest };
}
