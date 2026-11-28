import EntryDetailClient from '@/components/EntryDetailClient';
import { ContentRenderer } from '@/components/ui/content-renderer';
import { getCurrentUserId } from '@/lib/session';
import prisma from '@/lib/prisma';
import { userEntryWithGlobal, flattenUserEntry } from '@/lib/entryQueries';
import type { FlatEntry } from '@/types/entry';
import { redirect } from 'next/navigation';
import { Metadata } from 'next';

export const metadata: Metadata = {
    robots: {
        index: false,
        follow: false,
    },
};

export const dynamic = 'force-dynamic';

async function loadEntry(userId: string, userEntryId: string): Promise<FlatEntry | null> {
    try {
        const userEntry = await prisma.userEntry.findFirst({
            where: { id: userEntryId, userId },
            select: userEntryWithGlobal
        });
        if (!userEntry) return null;

        prisma.userEntry.update({
            where: { id: userEntryId },
            data: { lastViewedAt: new Date() }
        }).catch(console.error);

        return JSON.parse(JSON.stringify(flattenUserEntry(userEntry))) as FlatEntry;
    } catch (error) {
        console.error('[entries/[id] page]', error);
        return null;
    }
}

export default async function EntryDetailPage({ params }: { params: { id: string } }) {
    const userId = await getCurrentUserId();
    if (!userId) {
        redirect('/login');
    }

    const entry = await loadEntry(userId, params.id);

    // Rendered here so react-markdown/KaTeX stay out of the client bundle.
    const abstract = entry?.abstract ? (
        <ContentRenderer
            text={entry.abstract}
            className="font-serif text-base leading-[1.70] text-foreground"
            style={{ textWrap: 'pretty' as any }}
        />
    ) : null;

    return (
        <div className="max-w-4xl mx-auto">
            <EntryDetailClient userEntryId={params.id} initialEntry={entry} abstract={abstract} />
        </div>
    );
}
