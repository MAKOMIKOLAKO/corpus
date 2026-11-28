import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { getPendingCollectionInvites } from '@/lib/collectionQueries';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const invites = await getPendingCollectionInvites(session.user.id);

    return NextResponse.json(invites);
  } catch (error) {
    console.error('Error fetching invites:', error);
    // Ensure we always return JSON, never HTML
    return NextResponse.json(
      { error: 'Failed to fetch invites' },
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json'
        }
      }
    );
  }
}
