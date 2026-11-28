"use client";

import type { Session } from "next-auth";
import { SessionProvider } from "next-auth/react";

const SESSION_REFETCH_INTERVAL_SECONDS = 5 * 60;

export function NextAuthProvider({
  children,
  session,
}: {
  children: React.ReactNode;
  session?: Session | null;
}) {
  return (
    <SessionProvider session={session} refetchInterval={SESSION_REFETCH_INTERVAL_SECONDS}>
      {children}
    </SessionProvider>
  );
}
