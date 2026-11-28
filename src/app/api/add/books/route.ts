import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/session';

export const dynamic = 'force-dynamic';

// Open Library data is public and changes rarely, so identical lookups are served
// from the Next data cache instead of re-hitting the API (only 200s are cached).
const SEARCH_REVALIDATE_SECONDS = 60 * 60;
const WORK_REVALIDATE_SECONDS = 60 * 60 * 24;

export async function GET(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q');

    if (!q || q.length < 2) {
      return NextResponse.json({ error: 'Search query too short' }, { status: 400 });
    }

    const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=key,title,author_name,first_publish_year,isbn,publisher,number_of_pages_median,cover_i&limit=8`;

    const response = await fetch(olUrl, {
      signal: AbortSignal.timeout(10000),
      next: { revalidate: SEARCH_REVALIDATE_SECONDS },
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Open Library API error' }, { status: response.status });
    }

    const data = await response.json();
    const docs = data.docs || [];

    // Fetch details for each book to get the description
    const detailedDocs = await Promise.allSettled(
      docs.map((doc: any) => 
        doc.key
          ? fetch(`https://openlibrary.org${doc.key}.json`, {
              signal: AbortSignal.timeout(5000),
              next: { revalidate: WORK_REVALIDATE_SECONDS },
            }).then(r => (r.ok ? r.json() : null))
          : Promise.resolve(null)
      )
    );

    const results = docs.map((doc: any, index: number) => {
      const detailsResult = detailedDocs[index];
      const details = detailsResult.status === 'fulfilled' ? detailsResult.value : null;
      
      let description = null;
      if (details?.description) {
        if (typeof details.description === 'string') {
          description = details.description;
        } else if (details.description.value) {
          description = details.description.value;
        }
      }

      if (description && description.length > 500) {
        description = description.slice(0, 497) + '...';
      }

      return {
        openLibraryKey: doc.key,
        title: doc.title,
        authors: doc.author_name || [],
        year: doc.first_publish_year || null,
        isbn: doc.isbn?.[0] || null,
        publisher: doc.publisher?.[0] || null,
        pages: doc.number_of_pages_median || null,
        coverUrl: doc.cover_i 
          ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` 
          : null,
        description: description
      };
    });

    return NextResponse.json({ results });

  } catch (error: any) {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') {
      return NextResponse.json({ error: 'Search timed out. Please try again.' }, { status: 408 });
    }
    console.error('Book search error:', error);
    return NextResponse.json({ error: 'Failed to search books' }, { status: 500 });
  }
}
