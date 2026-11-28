import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prismaWithRetry';
import { getCurrentUserId } from '@/lib/session';
import { canAddEntries, memberAccessSelect } from '@/lib/collectionPermissions';
import { userEntryWithGlobal, flattenUserEntry } from '@/lib/entryQueries';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json();
    // Accept userEntryId (new) or entryId (legacy backward compat)
    let userEntryId = body.userEntryId;

    if (!userEntryId && body.entryId) {
      // Legacy: find UserEntry by old Entry id
      const userEntry = await prisma.userEntry.findFirst({
        where: {
          userId,
          globalEntry: {
            // Match by any deduplication key we can find
            OR: [
              { doi: body.entryId }, // unlikely but safe
            ]
          }
        },
        select: { id: true }
      });
      if (userEntry) userEntryId = userEntry.id;
    }

    if (!userEntryId) {
      return NextResponse.json(
        { error: 'userEntryId is required' },
        { status: 400 }
      );
    }

    const [collection, userEntry] = await Promise.all([
      prisma.collection.findUnique({
        where: { id: params.id },
        select: {
          userId: true,
          name: true,
          isShared: true,
          isPublic: true,
          members: memberAccessSelect(userId),
        },
      }),
      prisma.userEntry.findFirst({
        where: { id: userEntryId, userId },
        select: { id: true, globalEntryId: true }
      }),
    ]);

    if (!collection) {
      return NextResponse.json(
        { error: 'Not found' },
        { status: 404 }
      );
    }

    if (!canAddEntries(userId, collection, collection.members)) {
      return NextResponse.json(
        { error: 'Not found' },
        { status: 404 }
      );
    }

    // Verify UserEntry belongs to current user
    if (!userEntry) {
      return NextResponse.json(
        { error: 'Entry not found' },
        { status: 404 }
      );
    }

    // Create UserEntryCollection link
    const link = await prisma.userEntryCollection.upsert({
      where: {
        userEntryId_collectionId: {
          userEntryId,
          collectionId: params.id
        }
      },
      update: {},
      create: { userEntryId, collectionId: params.id },
      select: {
        userEntry: {
          select: userEntryWithGlobal
        },
      }
    });

    // Emit activity event (fire and forget)
    try {
      const ownerId = collection.userId;
      if (ownerId) {
        prisma.signal
          .create({
            data: {
              userId: ownerId,
              type: 'ENTRY_ADDED_TO_COLLECTION',
              globalEntryId: userEntry.globalEntryId,
              collectionId: params.id,
              metadata: {
                entryTitle: link.userEntry.globalEntry.title,
                collectionName: collection.name,
                collectionIsShared: collection.isShared || false,
                collectionIsPublic: collection.isPublic || false,
              },
            },
          })
          .catch((err) => console.error('Failed to create signal:', err));
      }
    } catch (error) {
      console.error('Failed to create signal:', error);
    }

    return NextResponse.json(flattenUserEntry(link.userEntry), {
      status: 201,
    });
  } catch (error: unknown) {
    console.error('[api/collections/[id]/entries POST]', error);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return NextResponse.json(
          { error: 'A record with that value already exists.' },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: 'Database error. Please try again.' },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: 'An unexpected error occurred. Please try again.' },
      { status: 500 }
    );
  }
}
