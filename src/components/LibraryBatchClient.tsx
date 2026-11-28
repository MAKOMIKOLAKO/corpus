'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Trash2,
  CheckSquare,
  Square,
  MoreHorizontal,
  FolderPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Plan } from '@prisma/client';

const BibliographyGenerateDialog = dynamic(() => import('./BibliographyGenerateDialog'), { ssr: false });

interface LibraryBatchClientProps {
  user: {
    plan: Plan;
    entriesCount: number;
    personalCollectionsCount: number;
  };
  allEntryIds?: string[];
  onBatchDelete?: (deletedIds: string[]) => void;
  children: (props: {
    isSelectionMode: boolean;
    selectedIds: string[];
    toggleSelection: (id: string) => void;
  }) => React.ReactNode;
}

export default function LibraryBatchClient({ user, allEntryIds = [], onBatchDelete, children }: LibraryBatchClientProps) {
  const router = useRouter();
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showBibliographyDialog, setShowBibliographyDialog] = useState(false);
  const [hasOpenedBibliographyDialog, setHasOpenedBibliographyDialog] = useState(false);
  const [visibleEntriesCount, setVisibleEntriesCount] = useState(Math.max(user.entriesCount, 0));

  useEffect(() => {
    setVisibleEntriesCount(Math.max(user.entriesCount, 0));
  }, [user.entriesCount]);

  const toggleSelectionMode = () => {
    setIsSelectionMode(!isSelectionMode);
    setSelectedIds([]);
  };

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  }, []);

  const selectAllVisible = () => {
    if (allEntryIds.length === 0) return;
    setSelectedIds(allEntryIds);
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  useEffect(() => {
    setSelectedIds(prev => {
      const next = prev.filter(id => allEntryIds.includes(id));
      return next.length === prev.length ? prev : next;
    });
  }, [allEntryIds]);

  const allVisibleSelected = allEntryIds.length > 0 && allEntryIds.every(id => selectedIds.includes(id));
  const hasValidBibliographySelection = selectedIds.length >= 2 && selectedIds.length <= 200;

  const openBibliographyDialog = () => {
    if (!hasValidBibliographySelection) {
      return;
    }
    setHasOpenedBibliographyDialog(true);
    setShowBibliographyDialog(true);
  };

  const handleBatchAction = async (action: string, value?: any) => {
    if (selectedIds.length === 0) return;

    const idsToProcess = [...selectedIds];
    setIsProcessing(true);
    try {
      const res = await fetch('/api/entries/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userEntryIds: selectedIds, action, payload: { value } }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));

        if (action === 'DELETE' || action === 'delete') {
          const deletedIds = Array.isArray(data.deletedIds) && data.deletedIds.length > 0
            ? data.deletedIds
            : idsToProcess;
          const affected = deletedIds.length;
          setVisibleEntriesCount(prev => Math.max(prev - affected, 0));
          onBatchDelete?.(deletedIds);
        }

        setIsSelectionMode(false);
        setSelectedIds([]);
        router.refresh();
      } else {
        const data = await res.json();
        alert(data.error || 'Batch action failed');
      }
    } catch (error) {
      console.error('Batch action error:', error);
      alert('An unexpected error occurred');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6" id="library-bibliography-actions">
      {/* Batch Controls */}
      <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between bg-muted/20 border border-border/50 rounded-xl p-4">
        <div className="flex items-center gap-2">
          {isSelectionMode ? (
            <>
              <span className="text-xs font-medium mr-2">
                {selectedIds.length} entries selected
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={selectAllVisible}
                disabled={allEntryIds.length === 0 || allVisibleSelected || isProcessing}
              >
                Select all
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearSelection}
                disabled={selectedIds.length === 0 || isProcessing}
              >
                Clear all
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleBatchAction('UPDATE_STATUS', 'COMPLETED')}
                disabled={selectedIds.length === 0 || isProcessing}
              >
                Mark Read
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={openBibliographyDialog}
                disabled={!hasValidBibliographySelection || isProcessing}
                title={selectedIds.length < 2 ? 'Select at least 2 entries' : undefined}
              >
                Generate Bibliography
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  if (confirm(`Delete ${selectedIds.length} entries?`)) {
                    handleBatchAction('DELETE');
                  }
                }}
                disabled={selectedIds.length === 0 || isProcessing}
                className="gap-1.5"
              >
                <Trash2 size={14} />
                Delete
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsSelectionMode(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={toggleSelectionMode}
                className="gap-2"
              >
                <CheckSquare size={16} />
                Batch Select
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsSelectionMode(true)}
              >
                Bibliography
              </Button>
            </>
          )}
        </div>
      </div>

      {hasOpenedBibliographyDialog && (
        <BibliographyGenerateDialog
          isOpen={showBibliographyDialog}
          onClose={() => setShowBibliographyDialog(false)}
          userEntryIds={selectedIds}
        />
      )}

      {children({ isSelectionMode, selectedIds, toggleSelection })}
    </div>
  );
}
