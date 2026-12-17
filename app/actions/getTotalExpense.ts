'use server';
import { db } from '@/lib/db';
import { auth } from '@clerk/nextjs/server';
import { Record } from '@/types/Record';
import { getSalaryCycleRange, isDateInRange } from '@/lib/monthCycle';

async function getTotalExpenses(monthStartDay = 1): Promise<{
    records?: Record[];
    daily?: Record[];
    monthly?: Record[];
    yearly?: Record[];
    error?: string;
}> {
    const { userId } = await auth();

    if (!userId) {
        return { error: 'User not found' };
    }

    try {
        const records = await db.records.findMany({
            where: { userId, status: 'PAID' },
            orderBy: {
                date: 'desc', // Sort by the `date` field in descending order
            },
        });

        const today = new Date();
        const todayDateStr = today.toDateString();
        const todayYear = today.getFullYear();
        const salaryCycle = getSalaryCycleRange(today, monthStartDay);

        const daily = records.filter(record => new Date(record.date).toDateString() === todayDateStr);

        const monthly = records.filter(record =>
            isDateInRange(record.date, salaryCycle)
        );

        const yearly = records.filter(record => new Date(record.date).getFullYear() === todayYear);

        return { records, daily, monthly, yearly };
    } catch (error) {
        console.error('Error fetching records:', error); // Log the error
        return { error: 'Database error' };
    }
}

export default getTotalExpenses;
