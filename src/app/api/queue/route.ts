import { NextRequest, NextResponse } from 'next/server';
import type { ReadingStatus } from '@prisma/client';
import { prisma } from '@/lib/prismaWithRetry';
import { getCurrentUserId } from '@/lib/session';
import { recoverStaleQueueItems, triggerQueueProcessing } from '@/lib/queueProcessor';
import { queueItemSchema } from '@/lib/validation';
import { canAddEntry, getUserLimits } from '@/lib/plans';
import { saveEntryForUser } from '@/lib/globalEntryService';

export const dynamic = 'force-dynamic';

const READING_STATUSES: ReadingStatus[] = ['UNREAD', 'READING', 'READ', 'DROPPED'];
const CONTENT_TYPE_VALUES = [
  'PAPER',
  'BOOK',
  'ARTICLE',
  'BLOG',
  'ESSAY',
  'POLICY_REPORT',
  'OTHER',
] as const;

function normalizeContentType(value: string | undefined) {
  if (!value) return 'OTHER';
  return CONTENT_TYPE_VALUES.includes(value as (typeof CONTENT_TYPE_VALUES)[number])
    ? (value as (typeof CONTENT_TYPE_VALUES)[number])
    : 'OTHER';
}

function normalizeNotes(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  return raw;
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = queueItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const { inputType, input, payload } = parsed.data;

    const [activeCount, user] = await Promise.all([
      prisma.queueItem.count({
        where: {
          userId,
          status: { in: ['PENDING', 'PROCESSING'] },
        },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { plan: true, entriesCount: true }
      }),
    ]);

    const position = activeCount + 1;

    if (inputType === 'PAPER' || inputType === 'BOOK') {
      if (!payload || typeof payload !== 'object') {
        return NextResponse.json({ error: 'payload is required for PAPER and BOOK' }, { status: 400 });
      }

      if (!user) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }

      const { allowed, reason } = canAddEntry(user.plan, user.entriesCount);
      if (!allowed) {
        return NextResponse.json(
          { error: reason, limit: 50, current: user.entriesCount },
          { status: 403 }
        );
      }

      const p = payload as Record<string, unknown>;
      const readingRaw = p.readingStatus as string | undefined;
      const readingStatus: ReadingStatus =
        readingRaw && READING_STATUSES.includes(readingRaw as ReadingStatus)
          ? (readingRaw as ReadingStatus)
          : 'UNREAD';

      const yearVal = p.year;
      const year =
        yearVal !== null && yearVal !== undefined && yearVal !== ''
          ? parseInt(String(yearVal), 10)
          : null;

      const meta = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as Record<
        string,
        unknown
      >;
      const pagesRaw = meta.pages;
      const numberOfPages =
        pagesRaw !== null && pagesRaw !== undefined && pagesRaw !== ''
          ? parseInt(String(pagesRaw), 10)
          : null;

      const notesArr = normalizeNotes(p.notes);

      const result = await saveEntryForUser(
        userId,
        {
          title: String(p.title || ''),
          authors: Array.isArray(p.authors) ? (p.authors as string[]) : [],
          year: year !== null && !Number.isNaN(year) ? year : null,
          abstract: (p.abstract as string) || null,
          source: (p.source as string) || (meta.source as string) || null,
          url: (p.url as string) || null,
          doi: (p.doi as string) || null,
          isbn: p.isbn ? [String(p.isbn)] : [],
          rawContentType: normalizeContentType((p.contentType as string | undefined) || inputType),
          metadata: {
            ...(p.metadata && typeof p.metadata === 'object' ? (p.metadata as Record<string, unknown>) : {}),
            pages: numberOfPages !== null && !Number.isNaN(numberOfPages) ? numberOfPages : null,
            coverUrl: (meta.coverUrl as string) || null,
            source: (p.source as string) || (meta.source as string) || null,
            notes: notesArr,
          },
        },
        {
          readingStatus,
          addedVia: 'manual',
          notes: notesArr.length > 0 ? JSON.stringify(notesArr) : null,
          // Hand-typed entries: never fuzzy-merge into an existing record.
          dedupMode: p.manualEntry === true ? 'identifiers-only' : 'full',
        }
      );

      if (result.isDuplicate) {
        return NextResponse.json(
          {
            error: 'ALREADY_EXISTS',
            message: 'This entry is already in your library.',
          },
          { status: 409 }
        );
      }

      const queueItem = await prisma.queueItem.create({
        select: { id: true, status: true, position: true, inputType: true, input: true },
        data: {
          userId,
          status: 'COMPLETED',
          inputType: inputType as 'PAPER' | 'BOOK',
          input,
          payload: payload as object,
          result: payload as object,
          entryId: result.userEntryId,
          globalEntryId: result.globalEntryId,
          completedAt: new Date(),
          position,
        },
      });

      return NextResponse.json({
        queueItem: {
          id: queueItem.id,
          status: queueItem.status,
          position: queueItem.position,
          inputType: queueItem.inputType,
          input: queueItem.input,
          entryId: result.userEntryId,
        },
      });
    }

    if (inputType !== 'URL') {
      return NextResponse.json({ error: 'Invalid inputType' }, { status: 400 });
    }

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const { allowed, reason } = canAddEntry(user.plan, user.entriesCount);
    if (!allowed) {
      return NextResponse.json(
        { error: reason, limit: 50, current: user.entriesCount },
        { status: 403 }
      );
    }

    const limits = getUserLimits(user.plan);
    const priority = limits.queuePriority === 'priority' ? 1 : 0;

    const queueItem = await prisma.queueItem.create({
      select: { id: true, status: true, position: true, inputType: true, input: true },
      data: {
        userId,
        status: 'PENDING',
        inputType: 'URL',
        input,
        position,
        priority,
      },
    });

    triggerQueueProcessing(userId).catch(console.error);

    return NextResponse.json({
      queueItem: {
        id: queueItem.id,
        status: queueItem.status,
        position: queueItem.position,
        inputType: queueItem.inputType,
        input: queueItem.input,
      },
    });
  } catch (error: unknown) {
    console.error('Queue POST error:', error);
    return NextResponse.json({ error: 'Failed to add to queue' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await recoverStaleQueueItems(userId);

    const items = await prisma.queueItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        inputType: true,
        input: true,
        position: true,
        entryId: true,
        errorMessage: true,
        createdAt: true,
        startedAt: true,
        completedAt: true,
      },
    });

    // Counts derived from the full (unpaginated) list instead of two extra COUNT queries.
    let processingCount = 0;
    let pendingCount = 0;
    for (const item of items) {
      if (item.status === 'PROCESSING') processingCount++;
      else if (item.status === 'PENDING') pendingCount++;
    }

    // Single trigger: stale recovery only frees the slot, so this also covers the
    // post-recovery case without firing two concurrent processors.
    if (pendingCount > 0 && processingCount === 0) {
      triggerQueueProcessing(userId).catch(console.error);
    }

    return NextResponse.json({
      items,
      processingCount,
      pendingCount,
    });
  } catch (error: unknown) {
    console.error('Queue GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch queue' }, { status: 500 });
  }
}
