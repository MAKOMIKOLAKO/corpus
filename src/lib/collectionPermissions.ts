import type { CollectionMember } from '@prisma/client';

type MemberAccess = Pick<CollectionMember, 'userId' | 'status' | 'role'>;

type CollectionWithMembers = {
  userId: string | null;
  members?: MemberAccess[];
};

export function canViewCollection(
  userId: string,
  collection: CollectionWithMembers,
  members?: MemberAccess[]
): boolean {
  if (collection.userId === userId) return true;

  const membersList = members || collection.members || [];
  return membersList.some(
    (m) => m.userId === userId && m.status === 'ACCEPTED'
  );
}

export function canAddEntries(
  userId: string,
  collection: CollectionWithMembers,
  members?: MemberAccess[]
): boolean {
  if (collection.userId === userId) return true;

  const membersList = members || collection.members || [];
  return membersList.some(
    (m) =>
      m.userId === userId &&
      m.status === 'ACCEPTED' &&
      (m.role === 'CONTRIBUTOR' || m.role === 'ADMIN')
  );
}

export function canManageCollection(
  userId: string,
  collection: CollectionWithMembers,
  members?: MemberAccess[]
): boolean {
  if (collection.userId === userId) return true;

  const membersList = members || collection.members || [];
  return membersList.some(
    (m) => m.userId === userId && m.status === 'ACCEPTED' && m.role === 'ADMIN'
  );
}

export function memberAccessSelect(userId: string) {
  return {
    where: { userId },
    select: { userId: true, status: true, role: true },
  } as const;
}
