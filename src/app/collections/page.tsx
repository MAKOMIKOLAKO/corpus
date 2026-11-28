import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/session";
import { getCollectionsForUser, getPendingCollectionInvites } from "@/lib/collectionQueries";
import CollectionsPageClient from "./CollectionsPageClient";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = 'force-dynamic';

export default async function ServerCollectionsPage() {
  const userId = await getCurrentUserId();
  if (!userId) {
    redirect('/login');
  }

  const [collections, invites] = await Promise.all([
    getCollectionsForUser(userId).catch((error) => {
      console.error('Failed to load collections:', error);
      return null;
    }),
    getPendingCollectionInvites(userId).catch((error) => {
      console.error('Failed to load invites:', error);
      return null;
    }),
  ]);

  return (
    <CollectionsPageClient
      initialCollections={collections ? JSON.parse(JSON.stringify(collections)) : null}
      initialInvites={invites ? JSON.parse(JSON.stringify(invites)) : null}
    />
  );
}
