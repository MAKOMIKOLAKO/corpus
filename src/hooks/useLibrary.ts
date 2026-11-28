'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { FlatEntry } from '@/types/entry'

interface LibraryState {
  entries: FlatEntry[]
  total: number
  loading: boolean
  error: string | null
  hasMore: boolean
  page: number
}

interface LibraryFilters {
  q?: string
  readingStatus?: string
  year?: number
  collectionId?: string
  sortBy?: string
  sortOrder?: string
}

export interface LibraryInitialData {
  entries: FlatEntry[]
  total: number
  hasMore: boolean
}

// The Next router cache (30s for dynamic pages, plus back/forward) can remount
// a page with the same server payload object; when that happens the payload may
// predate mutations made since, so it is revalidated on the client.
const seenInitialData = new WeakSet<LibraryInitialData>()

export function useLibrary(filters: LibraryFilters = {}, initialData?: LibraryInitialData) {
  const [state, setState] = useState<LibraryState>(() => initialData
    ? {
        entries: initialData.entries,
        total: initialData.total,
        loading: false,
        error: null,
        hasMore: initialData.hasMore,
        page: 1
      }
    : {
        entries: [],
        total: 0,
        loading: true,
        error: null,
        hasMore: false,
        page: 1
      })

  const requestIdRef = useRef(0)
  const appliedInitialRef = useRef<LibraryInitialData | undefined>(initialData)
  const appliedQueryRef = useRef<string | null>(null)

  const queryBase = useMemo(() => {
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    if (filters.readingStatus) params.set('readingStatus', filters.readingStatus)
    if (filters.year) params.set('year', String(filters.year))
    if (filters.collectionId) params.set('collectionId', filters.collectionId)
    if (filters.sortBy) params.set('sortBy', filters.sortBy)
    if (filters.sortOrder) params.set('sortOrder', filters.sortOrder)
    return params
  }, [
    filters.q,
    filters.readingStatus,
    filters.year,
    filters.collectionId,
    filters.sortBy,
    filters.sortOrder,
  ])

  const fetchEntries = useCallback(async (page = 1, append = false) => {
    const requestId = ++requestIdRef.current
    setState(s => ({ ...s, loading: true, error: null }))

    try {
      const params = new URLSearchParams(queryBase)
      params.set('page', String(page))
      params.set('limit', '20')

      const response = await fetch(`/api/entries?${params}`)
      const data = await response.json()
      if (!response.ok || !Array.isArray(data?.entries)) {
        throw new Error(data?.error || 'Failed to load entries')
      }

      if (requestId !== requestIdRef.current) {
        return
      }

      setState(s => ({
        entries: append ? [...s.entries, ...data.entries] : data.entries,
        total: data.total,
        loading: false,
        error: null,
        hasMore: data.hasMore,
        page
      }))
    } catch (e: any) {
      if (requestId !== requestIdRef.current) {
        return
      }
      setState(s => ({ ...s, loading: false, error: e.message }))
    }
  }, [queryBase])

  useEffect(() => {
    if (!initialData) {
      fetchEntries(1, false)
      return
    }

    // Server-provided first page: skip the client fetch. A new payload for the
    // same query (router.refresh) refreshes loaded rows in place instead of
    // collapsing the list back to page one.
    const queryKey = queryBase.toString()
    if (appliedQueryRef.current === null) {
      appliedQueryRef.current = queryKey
      if (seenInitialData.has(initialData)) {
        fetchEntries(1, false)
      } else {
        seenInitialData.add(initialData)
      }
      return
    }
    if (appliedInitialRef.current === initialData) return
    seenInitialData.add(initialData)

    const isSameQuery = appliedQueryRef.current === queryKey
    appliedInitialRef.current = initialData
    appliedQueryRef.current = queryKey

    if (!isSameQuery) {
      requestIdRef.current++
      setState({
        entries: initialData.entries,
        total: initialData.total,
        loading: false,
        error: null,
        hasMore: initialData.hasMore,
        page: 1
      })
      return
    }

    const fresh = new Map(initialData.entries.map(e => [e.id, e]))
    setState(s => ({
      ...s,
      entries: s.entries.map(e => fresh.get(e.id) ?? e),
      total: initialData.total
    }))
  }, [fetchEntries, queryBase, initialData])

  const loadMore = () => fetchEntries(state.page + 1, true)

  const removeEntry = useCallback((userEntryId: string) => {
    setState(s => ({
      ...s,
      entries: s.entries.filter(e => e.id !== userEntryId),
      total: s.entries.some(e => e.id === userEntryId)
        ? Math.max(s.total - 1, 0)
        : s.total
    }))
  }, [])

  const removeEntries = useCallback((userEntryIds: string[]) => {
    if (userEntryIds.length === 0) return

    const ids = new Set(userEntryIds)
    setState(s => {
      const nextEntries = s.entries.filter(e => !ids.has(e.id))
      const removedCount = s.entries.length - nextEntries.length

      return {
        ...s,
        entries: nextEntries,
        total: Math.max(s.total - removedCount, 0)
      }
    })
  }, [])

  const updateEntry = (userEntryId: string, updates: Partial<FlatEntry>) => {
    setState(s => ({
      ...s,
      entries: s.entries.map(e =>
        e.id === userEntryId ? { ...e, ...updates } : e
      )
    }))
  }

  const highlightDuplicate = (globalEntryId: string) => {
    setState(s => ({
      ...s,
      entries: s.entries.map(e =>
        e.globalEntryId === globalEntryId
          ? { ...e, _highlighted: true }
          : e
      )
    }))
    // Remove highlight after 2 seconds
    setTimeout(() => {
      setState(s => ({
        ...s,
        entries: s.entries.map(e => ({ ...e, _highlighted: false }))
      }))
    }, 2000)
  }

  return {
    ...state,
    refresh: () => fetchEntries(1, false),
    loadMore,
    removeEntry,
    removeEntries,
    updateEntry,
    highlightDuplicate
  }
}
