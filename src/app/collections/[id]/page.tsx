import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/session";
import { getCollectionDetail } from "@/lib/collectionQueries";
import CollectionDetailPageClient, { type Collection } from "./CollectionDetailPageClient";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = 'force-dynamic';

export default async function ServerCollectionDetailPage({ params }: { params: { id: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) {
    redirect('/login');
  }

  const collection = await getCollectionDetail(params.id, userId);
  if (!collection) {
    redirect('/collections');
  }

  const initialCollection: Collection = JSON.parse(JSON.stringify(collection));

  return <CollectionDetailPageClient initialCollection={initialCollection} />;
}
