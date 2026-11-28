export interface LibraryFilterInput {
  search?: string | null;
  q?: string | null;
  readingStatus?: string | null;
  year?: string | null;
  collectionId?: string | null;
  sortBy?: string | null;
}

export function resolveLibraryFilters(input: LibraryFilterInput) {
  const sortBy = input.sortBy;
  return {
    q: input.search || input.q || undefined,
    readingStatus: input.readingStatus || undefined,
    year: input.year ? parseInt(input.year) : undefined,
    collectionId: input.collectionId || undefined,
    sortBy: sortBy === 'newest' ? 'createdAt' :
      sortBy === 'oldest' ? 'createdAt' :
        sortBy === 'title' ? 'title' :
          sortBy === 'title-desc' ? 'title' :
            sortBy === 'most-saved' ? 'saveCount' :
              'createdAt',
    sortOrder: sortBy === 'oldest' || sortBy === 'title' ? 'asc' : 'desc',
  };
}
