'use client'

import { useState, useEffect, useRef } from 'react'
import { FlatEntry } from '@/types/entry'

// Same-object remounts come from the Next router cache and may be stale.
const seenInitialEntries = new WeakSet<FlatEntry>()

// Pass `initialEntry` (null when not found) when the server already loaded the
// entry; the client fetch is skipped unless that payload is being reused.
export function useEntry(userEntryId: string, initialEntry?: FlatEntry | null) {
  const hasInitial = initialEntry !== undefined
  const [entry, setEntry] = useState<FlatEntry | null>(initialEntry ?? null)
  const [loading, setLoading] = useState(!hasInitial)
  const [error, setError] = useState<string | null>(hasInitial && !initialEntry ? 'Not found' : null)
  const initialEntryRef = useRef(initialEntry)

  useEffect(() => {
    if (!userEntryId) return

    let cancelled = false

    if (hasInitial) {
      if (initialEntryRef.current !== initialEntry) {
        initialEntryRef.current = initialEntry
        setEntry(initialEntry ?? null)
        setError(initialEntry ? null : 'Not found')
        setLoading(false)
      }
      if (!initialEntry) return
      if (!seenInitialEntries.has(initialEntry)) {
        seenInitialEntries.add(initialEntry)
        return
      }

      fetch(`/api/entries/${userEntryId}`)
        .then(r => r.json())
        .then(data => {
          if (cancelled) return
          if (data.error) {
            setEntry(null)
            setError(data.error)
          } else {
            setEntry(data)
          }
        })
        .catch(() => {})

      return () => { cancelled = true }
    }

    setLoading(true)
    setError(null)
    fetch(`/api/entries/${userEntryId}`)
      .then(r => r.json())
      .then(data => {
        if (data.error) throw new Error(data.error)
        if (!cancelled) setEntry(data)
      })
      .catch(e => { if (!cancelled) setError(e.message) })
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [userEntryId, hasInitial, initialEntry])

  const updateReadingStatus = async (status: string) => {
    if (!entry) return
    const prev = entry.readingStatus
    // Optimistic update
    setEntry(e => e ? { ...e, readingStatus: status as any } : e)
    
    try {
      const response = await fetch(`/api/entries/${userEntryId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ readingStatus: status })
      })
      if (!response.ok) throw new Error('Update failed')
    } catch {
      // Revert on error
      setEntry(e => e ? { ...e, readingStatus: prev as any } : e)
    }
  }

  const updateNote = async (text: string) => {
    const response = await fetch(`/api/entries/${userEntryId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: text })
    })
    if (!response.ok) throw new Error('Failed to save note')
    const updated = await response.json()
    setEntry(e => e ? { ...e, notes: updated.notes ?? [] } : e)
  }

  const deleteEntry = async () => {
    const response = await fetch(`/api/entries/${userEntryId}`, { method: 'DELETE' })
    if (!response.ok) throw new Error('Failed to delete entry')
  }

  return { entry, loading, error, updateReadingStatus, updateNote, deleteEntry }
}
