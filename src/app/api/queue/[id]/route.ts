import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prismaWithRetry';
import { getCurrentUserId } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const item = await prisma.queueItem.findUnique({
      where: { id: params.id }
    });

    if (!item || item.userId !== userId) {
      return NextResponse.json({ error: 'Queue item not found' }, { status: 404 });
    }

    return NextResponse.json(item);

  } catch (error: any) {
    console.error('Queue item GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch queue item' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const item = await prisma.queueItem.findUnique({
      where: { id: params.id },
      select: { userId: true, status: true }
    });

    if (!item || item.userId !== userId) {
      return NextResponse.json({ error: 'Queue item not found' }, { status: 404 });
    }

    if (item.status === 'PROCESSING') {
      return NextResponse.json(
        { error: 'Cannot remove an item while it is being processed' },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.queueItem.delete({
        where: { id: params.id },
      });

      // Renumber remaining PENDING items in one statement instead of one UPDATE per row.
      await tx.$executeRaw`
        UPDATE "QueueItem" AS q
        SET "position" = r.rn
        FROM (
          SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "id" ASC)::int AS rn
          FROM "QueueItem"
          WHERE "userId" = ${userId} AND "status" = 'PENDING'
        ) AS r
        WHERE q."id" = r."id" AND q."position" IS DISTINCT FROM r.rn
      `;
    });

    return NextResponse.json({ success: true });

  } catch (error: any) {
    console.error('Queue item DELETE error:', error);
    return NextResponse.json({ error: 'Failed to delete queue item' }, { status: 500 });
  }
}
