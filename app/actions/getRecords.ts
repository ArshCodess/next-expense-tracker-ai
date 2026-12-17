'use server';
import { db } from '@/lib/db';
import { auth } from '@clerk/nextjs/server';
import { unstable_cache } from 'next/cache';
import { Record } from '@/types/Record';

const getCachedRecords = unstable_cache(
  async (userId: string, limit: number | null) =>
    db.records.findMany({
      where: { userId, status: 'PAID' },
      orderBy: {
        date: 'desc',
      },
      ...(limit === null ? {} : { take: limit }),
    }),
  ['records'],
  { tags: ['records'], revalidate: 3600 }
);

async function getRecords(limit: number | null = 10): Promise<{
  records?: Record[];
  error?: string;
}> {
  const { userId } = await auth();

  if (!userId) {
    return { error: 'User not found' };
  }

  try {
    const records = await getCachedRecords(userId, limit);
    return { records };
  } catch (error) {
    console.error('Error fetching records:', error); // Log the error
    return { error: 'Database error' };
  }
}

export default getRecords;
