import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prismaWithRetry';
import { canViewCollection, memberAccessSelect } from '@/lib/collectionPermissions';
import { userEntryWithGlobal, flattenUserEntry } from '@/lib/entryQueries';

const collectionSummarySelect = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
  userId: true,
  isShared: true,
  _count: {
    select: {
      userEntryCollections: true,
      members: { where: { status: 'ACCEPTED' } },
    },
  },
} satisfies Prisma.CollectionSelect;

type CollectionSummaryRow = Prisma.CollectionGetPayload<{ select: typeof collectionSummarySelect }>;

function normalizeCollectionSummary(collection: CollectionSummaryRow) {
  return {
    ...collection,
    entryCount: collection._count.userEntryCollections,
    memberCount: collection._count.members,
  };
}

export async function getCollectionsForUser(userId: string) {
  const [owned, member] = await Promise.all([
    prisma.collection.findMany({
      where: { userId },
      select: collectionSummarySelect,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.collection.findMany({
      where: { members: { some: { userId, status: 'ACCEPTED' } } },
      select: collectionSummarySelect,
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return {
    owned: owned.map(normalizeCollectionSummary),
    member: member.map(normalizeCollectionSummary),
  };
}

export async function getPendingCollectionInvites(userId: string) {
  return prisma.collectionMember.findMany({
    where: {
      userId,
      status: 'PENDING',
    },
    select: {
      id: true,
      role: true,
      invitedAt: true,
      collection: {
        select: {
          id: true,
          name: true,
          description: true,
        },
      },
      inviter: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: {
      invitedAt: 'desc',
    },
  });
}

export async function getCollectionDetail(collectionId: string, userId: string) {
  const collection = await prisma.collection.findUnique({
    where: { id: collectionId },
    select: {
      id: true,
      name: true,
      description: true,
      createdAt: true,
      userId: true,
      isShared: true,
      members: memberAccessSelect(userId),
      userEntryCollections: {
        select: {
          addedAt: true,
          userEntry: { select: userEntryWithGlobal },
        },
        orderBy: { addedAt: 'desc' },
      },
    },
  });

  if (!collection || !canViewCollection(userId, collection)) {
    return null;
  }

  const { userEntryCollections } = collection;

  return {
    id: collection.id,
    name: collection.name,
    description: collection.description,
    createdAt: collection.createdAt,
    userId: collection.userId,
    isShared: collection.isShared,
    _count: {
      entries: userEntryCollections.length,
      userEntryCollections: userEntryCollections.length,
    },
    entries: userEntryCollections.map((uec) => ({
      ...flattenUserEntry(uec.userEntry),
      addedAt: uec.addedAt,
    })),
  };
}
