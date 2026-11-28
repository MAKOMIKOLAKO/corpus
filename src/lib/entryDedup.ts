import crypto from 'crypto'

/**
 * Normalize a title for deduplication comparison.
 * Removes punctuation, lowercases, collapses whitespace.
 */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500) // cap length for DB storage
}

/**
 * Normalize an author name for deduplication comparison.
 * Extracts last name only for robustness.
 */
export function normalizeFirstAuthor(authors: string[]): string | null {
  if (!authors || authors.length === 0) return null
  const first = authors[0]
  if (!first) return null
  // Extract last name: "John Smith" → "smith", "Smith, J" → "smith"
  const parts = first.split(/[,\s]+/).filter(Boolean)
  return parts[parts.length - 1]?.toLowerCase().replace(/[^\w]/g, '') ?? null
}

/**
 * Normalize a URL for deduplication.
 * Removes tracking params, trailing slashes, normalizes protocol.
 */
export function normalizeUrl(url: string): string | null {
  try {
    const u = new URL(url)
    // Remove common tracking parameters
    const trackingParams = [
      'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
      'ref', 'source', 'via', 'fbclid', 'gclid', 'mc_cid', 'mc_eid',
      'si', 'feature'
    ]
    trackingParams.forEach(p => u.searchParams.delete(p))
    // Normalize: lowercase hostname, remove trailing slash from path
    const normalized = `${u.protocol}//${u.hostname.toLowerCase()}${
      u.pathname.replace(/\/$/, '') || '/'
    }${u.search}`
    return normalized
  } catch {
    return null
  }
}

/**
 * Normalize a DOI string.
 * Strips prefixes and lowercases.
 */
export function normalizeDoi(doi: string): string {
  return doi
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:/i, '')
    .trim()
    .toLowerCase()
}

/**
 * Generate a content hash for a GlobalEntry.
 * Priority: DOI > ISBN > (normalizedTitle + normalizedFirstAuthor + year) > canonicalUrl
 */
export function generateContentHash(params: {
  doi?: string | null
  isbn?: string | null
  normalizedTitle?: string | null
  normalizedFirstAuthor?: string | null
  publicationYear?: number | null
  canonicalUrl?: string | null
}): string | null {
  let key: string | null = null

  if (params.doi) {
    key = `doi:${normalizeDoi(params.doi)}` 
  } else if (params.isbn) {
    key = `isbn:${params.isbn.replace(/[-\s]/g, '')}` 
  } else if (params.normalizedTitle && params.normalizedFirstAuthor) {
    key = `title:${params.normalizedTitle}|author:${params.normalizedFirstAuthor}|year:${params.publicationYear ?? 'unknown'}` 
  } else if (params.canonicalUrl) {
    key = `url:${params.canonicalUrl}` 
  }

  if (!key) return null
  return crypto.createHash('sha256').update(key).digest('hex')
}

/**
 * Find deduplication lookup keys for an existing Entry record.
 * Returns the keys in priority order.
 */
export function getDeduplicationKeys(entry: {
  doi?: string | null
  isbn?: string | null
  title: string
  authors: string[]
  year?: number | null
  url?: string | null
}): {
  doi: string | null
  isbn: string | null
  normalizedTitle: string | null
  normalizedFirstAuthor: string | null
  publicationYear: number | null
  canonicalUrl: string | null
  contentHash: string | null
} {
  const doi = entry.doi ? normalizeDoi(entry.doi) : null
  const isbn = entry.isbn 
    ? entry.isbn.replace(/[-\s]/g, '') 
    : null
  const normalizedTitle = entry.title ? normalizeTitle(entry.title) : null
  const normalizedFirstAuthor = normalizeFirstAuthor(entry.authors)
  const publicationYear = entry.year ?? null
  const canonicalUrl = entry.url ? normalizeUrl(entry.url) : null
  const contentHash = generateContentHash({
    doi,
    isbn,
    normalizedTitle,
    normalizedFirstAuthor,
    publicationYear,
    canonicalUrl
  })

  return {
    doi,
    isbn,
    normalizedTitle,
    normalizedFirstAuthor,
    publicationYear,
    canonicalUrl,
    contentHash
  }
}

/**
 * Find an existing GlobalEntry using the deduplication priority chain.
 * Returns the GlobalEntry id if found, null if not found.
 */
export async function findExistingGlobalEntry(
  prisma: any,
  keys: ReturnType<typeof getDeduplicationKeys>,
  opts?: { identifiersOnly?: boolean }
): Promise<string | null> {
  // identifiersOnly: only trust explicit identifiers (DOI/ISBN). Skip the fuzzy
  // title+author+year content hash and URL matching — used for hand-typed manual
  // entries, where a fuzzy match would silently merge a distinct work into an
  // unrelated existing entry.
  const fuzzy = !opts?.identifiersOnly
  const conditions: Array<Record<string, string>> = []
  if (keys.doi) conditions.push({ doi: keys.doi })
  if (keys.isbn) conditions.push({ isbn: keys.isbn })
  if (fuzzy && keys.contentHash) conditions.push({ contentHash: keys.contentHash })
  if (fuzzy && keys.canonicalUrl) conditions.push({ canonicalUrl: keys.canonicalUrl })
  if (conditions.length === 0) return null

  // Single round-trip instead of one findUnique per key. Every key column is
  // unique, so at most one row matches each condition; the DOI > ISBN >
  // contentHash > canonicalUrl priority is then applied in memory.
  const candidates: Array<{
    id: string
    doi: string | null
    isbn: string | null
    contentHash: string | null
    canonicalUrl: string | null
  }> = await prisma.globalEntry.findMany({
    where: { OR: conditions },
    select: { id: true, doi: true, isbn: true, contentHash: true, canonicalUrl: true },
    take: conditions.length,
  })

  const match =
    (keys.doi ? candidates.find((c) => c.doi === keys.doi) : undefined) ??
    (keys.isbn ? candidates.find((c) => c.isbn === keys.isbn) : undefined) ??
    (fuzzy && keys.contentHash ? candidates.find((c) => c.contentHash === keys.contentHash) : undefined) ??
    (fuzzy && keys.canonicalUrl ? candidates.find((c) => c.canonicalUrl === keys.canonicalUrl) : undefined)

  return match?.id ?? null
}
