import 'server-only';

/**
 * Google OAuth Setup Instructions:
 * 1. Go to console.cloud.google.com
 * 2. Create a new project
 * 3. Enable the Google+ API
 * 4. Create OAuth credentials (Web application type)
 * 5. Add http://localhost:3000/api/auth/callback/google as an authorized redirect URI for development
 * 6. Add https://usecorpus.app/api/auth/callback/google for production
 * 7. Copy the client ID and secret into GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET env vars
 */

import { NextAuthOptions } from "next-auth";
import type { JWT } from "next-auth/jwt";
import type { Prisma } from "@prisma/client";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma, withRetry } from "@/lib/prismaWithRetry";
import { sendVerificationEmail } from "@/lib/email";
import crypto from "crypto";

// getServerSession() in server components and route handlers cannot persist the
// re-encoded token, so the jwt callback runs against the cookie's copy on every
// call. Caching user data in the token (instead of querying in the session
// callback) bounds DB reads to one per interval per cookie refresh; the client
// SessionProvider re-issues the cookie on focus/poll, and update() forces a refresh.
const TOKEN_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const sessionUserSelect = {
  id: true,
  plan: true,
  subscriptionStatus: true,
  subscriptionEndsAt: true,
  username: true,
  emailVerified: true,
  passwordHash: true,
  entriesCount: true,
  personalCollectionsCount: true,
  timezone: true,
} satisfies Prisma.UserSelect;

type SessionUser = Prisma.UserGetPayload<{ select: typeof sessionUserSelect }>;

async function applyUserToToken(token: JWT, dbUser: SessionUser) {
  let plan = dbUser.plan || 'FREE';
  // Server-side expiry check as safety net for missed webhook events
  if (
    plan === 'PRO' &&
    dbUser.subscriptionEndsAt &&
    dbUser.subscriptionEndsAt < new Date() &&
    dbUser.subscriptionStatus !== 'active'
  ) {
    try {
      await withRetry(() => prisma.user.update({
        where: { id: dbUser.id },
        data: { plan: 'FREE' }
      }));
      plan = 'FREE';
    } catch (error) {
      console.error('Error downgrading expired subscription:', error);
    }
  }

  (token as any).userId = dbUser.id;
  (token as any).plan = plan;
  (token as any).subscriptionStatus = dbUser.subscriptionStatus ?? null;
  (token as any).subscriptionEndsAt = dbUser.subscriptionEndsAt ? dbUser.subscriptionEndsAt.toISOString() : null;
  (token as any).username = dbUser.username ?? null;
  (token as any).emailVerified = dbUser.emailVerified;
  // Google-only users (no password) are treated as verified
  (token as any).needsEmailVerification = Boolean(dbUser.passwordHash) && !dbUser.emailVerified;
  (token as any).entriesCount = dbUser.entriesCount || 0;
  (token as any).personalCollectionsCount = dbUser.personalCollectionsCount || 0;
  (token as any).timezone = dbUser.timezone ?? 'UTC';
  (token as any).refreshedAt = Date.now();
}

async function refreshUserToken(token: JWT) {
  const userId = (token as any).userId as string;
  const dbUser = await withRetry(() => prisma.user.findUnique({
    where: { id: userId },
    select: sessionUserSelect,
  }));
  if (dbUser) {
    await applyUserToToken(token, dbUser);
  } else {
    (token as any).refreshedAt = Date.now();
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        name: { label: "Name (optional)", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const bcrypt = require("bcryptjs");
        const saltRounds = 12;

        // Try to find existing user
        const existingUser = await withRetry(() => prisma.user.findUnique({
          where: { email: credentials.email },
        }));

        if (existingUser) {
          // Sign-in: verify password
          if (!existingUser.passwordHash) return null; // OAuth user without password
          const isValid = await bcrypt.compare(credentials.password, existingUser.passwordHash);
          if (!isValid) return null;
          return { id: existingUser.id, name: existingUser.name, email: existingUser.email };
        } else {
          // Sign-up: only allow if name is provided
          if (!credentials.name) return null;
          const passwordHash = await bcrypt.hash(credentials.password, saltRounds);
          const user = await withRetry(() => prisma.user.create({
            data: {
              email: credentials.email,
              name: credentials.name,
              passwordHash,
              username: `user_${Math.random().toString(36).substring(2, 10)}`, // Random username
            },
          }));

          // Send verification email asynchronously — do not block sign-up
          (async () => {
            try {
              // SECURITY AUDIT: 64-char hex from 32 bytes (not Math.random).
              const token = crypto.randomBytes(32).toString("hex");
              const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
              await prisma.emailVerificationToken.create({
                data: { token, userId: user.id, expiresAt },
              });
              await sendVerificationEmail(user.email, token, user.name || "");
            } catch (err) {
              console.error("Failed to send verification email:", err);
            }
          })();

          return { id: user.id, name: user.name, email: user.email };
        }
      },
    }),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === "google") {
        // Validate email is present; actual user creation happens in jwt callback
        if (!profile?.email) return false;
      }
      return true;
    },
    async jwt({ token, account, profile, user, trigger }) {
      if (!token.jti) {
        token.jti = crypto.randomUUID();
      }
      if (account?.provider === "google") {
        const email = (profile?.email ?? token.email) as string | undefined;
        if (email && typeof (token as any).userId !== "string") {
          // Upsert so creation and read are atomic — avoids race with signIn callback
          const dbUser = await withRetry(() => prisma.user.upsert({
            where: { email },
            update: { name: (profile?.name ?? token.name ?? undefined) as string | undefined },
            create: {
              email,
              name: (profile?.name ?? token.name ?? null) as string | null,
              username: `user_${Math.random().toString(36).substring(2, 10)}`, // Random username
            },
            select: sessionUserSelect,
          }));
          await applyUserToToken(token, dbUser);
        }
      } else if (user?.id) {
        (token as any).userId = user.id;
        try {
          await refreshUserToken(token);
        } catch (error) {
          console.error('Error fetching user plan:', error);
          (token as any).plan = 'FREE';
        }
      } else if (typeof (token as any).userId === "string") {
        const refreshedAt = (token as any).refreshedAt;
        const isStale =
          typeof refreshedAt !== "number" ||
          Date.now() - refreshedAt > TOKEN_REFRESH_INTERVAL_MS;
        if (trigger === 'update' || isStale) {
          try {
            await refreshUserToken(token);
          } catch (error) {
            console.error('Error refreshing session data:', error);
          }
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && typeof (token as any).userId === "string") {
        (session.user as any).id = (token as any).userId;
        (session.user as any).plan = (token as any).plan || 'FREE';
        (session.user as any).subscriptionStatus = (token as any).subscriptionStatus ?? null;
        (session.user as any).subscriptionEndsAt = (token as any).subscriptionEndsAt ?? null;
        (session.user as any).emailVerified = (token as any).emailVerified;
        (session.user as any).needsEmailVerification = Boolean((token as any).needsEmailVerification);
        (session.user as any).username = (token as any).username || null;
        (session.user as any).entriesCount = (token as any).entriesCount || 0;
        (session.user as any).personalCollectionsCount = (token as any).personalCollectionsCount || 0;
        (session.user as any).timezone = (token as any).timezone ?? 'UTC';
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
    updateAge: 24 * 60 * 60, // refresh session token every 24h
  },
  secret: process.env.NEXTAUTH_SECRET,
};

