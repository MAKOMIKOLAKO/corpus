import { Prisma, ReadingStatus } from '@prisma/client';
import { prisma } from '@/lib/prismaWithRetry';
import { userEntryWithGlobal, flattenUserEntry, buildSearchWhere } from '@/lib/entryQueries';

// List views only render card fields, so the (potentially large) abstract and
// metadata blobs are left out of paginated library responses.
const userEntryListSelect = {
  ...userEntryWithGlobal,
  globalEntry: {
    select: {
      title: true,
      authors: true,
      year: true,
      source: true,
      url: true,
      doi: true,
      isbn: true,
      saveCount: true,
    },
  },
} satisfies Prisma.UserEntrySelect;

const READING_STATUS_VALUES = new Set<string>(Object.values(ReadingStatus));

export interface LibraryQueryParams {
  q?: string;
  readingStatus?: string;
  year?: number;
  collectionId?: string;
  sortBy?: string;
  sortOrder?: string;
  page?: number;
  limit?: number;
}

export interface LibraryPage {
  entries: ReturnType<typeof flattenUserEntry>[];
  total: number;
  page: number;
  totalPages: number;
  hasMore: boolean;
}

function positiveInt(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

export async function queryLibraryEntries(userId: string, params: LibraryQueryParams): Promise<LibraryPage> {
  const page = positiveInt(params.page, 1);
  const limit = Math.min(positiveInt(params.limit, 20), 100);
  const skip = (page - 1) * limit;
  const sortOrder: Prisma.SortOrder = params.sortOrder === 'asc' ? 'asc' : 'desc';

  const where = buildSearchWhere(userId, {
    q: params.q || undefined,
    readingStatus: params.readingStatus && READING_STATUS_VALUES.has(params.readingStatus)
      ? params.readingStatus
      : undefined,
    year: params.year,
    collectionId: params.collectionId || undefined,
  });

  let primaryOrder: Prisma.UserEntryOrderByWithRelationInput = { createdAt: sortOrder };
  if (params.sortBy === 'title') {
    primaryOrder = { globalEntry: { title: sortOrder } };
  } else if (params.sortBy === 'year') {
    primaryOrder = { globalEntry: { year: sortOrder } };
  } else if (params.sortBy === 'saveCount') {
    primaryOrder = { globalEntry: { saveCount: sortOrder } };
  }

  const [userEntries, total] = await Promise.all([
    prisma.userEntry.findMany({
      where,
      select: userEntryListSelect,
      orderBy: [primaryOrder, { id: sortOrder }],
      skip,
      take: limit,
    }),
    prisma.userEntry.count({ where }),
  ]);

  return {
    entries: userEntries.map((ue) =>
      flattenUserEntry({ ...ue, globalEntry: { ...ue.globalEntry, abstract: null, metadata: null } })
    ),
    total,
    page,
    totalPages: Math.ceil(total / limit),
    hasMore: skip + limit < total,
  };
}
