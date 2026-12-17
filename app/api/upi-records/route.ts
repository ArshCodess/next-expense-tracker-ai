import { randomUUID } from 'node:crypto';
import { auth } from '@clerk/nextjs/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { checkUser } from '@/lib/checkUser';
import { expenseCategories } from '@/lib/expenseCategories';
import { db } from '@/lib/db';

type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED';

interface UpsertRecordInput {
  id: string;
  text: string;
  amount: number;
  category: string;
  date: Date;
  status: PaymentStatus;
}

const isPaymentStatus = (value: unknown): value is PaymentStatus =>
  value === 'PENDING' || value === 'PAID' || value === 'FAILED';

const getRecordInput = (
  body: Record<string, unknown>,
  requireId = false
): UpsertRecordInput | null => {
  const { id, text, amount, category, date, status } = body;
  if (
    (requireId && typeof id !== 'string') ||
    (typeof id !== 'undefined' &&
      (typeof id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          id
        ))) ||
    typeof text !== 'string' ||
    text.trim().length === 0 ||
    text.length > 500 ||
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    typeof category !== 'string' ||
    !expenseCategories.some((option) => option.value === category) ||
    typeof date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !isPaymentStatus(status)
  ) {
    return null;
  }

  const recordDate = new Date(`${date}T12:00:00.000Z`);
  if (
    Number.isNaN(recordDate.getTime()) ||
    recordDate.toISOString().slice(0, 10) !== date
  ) {
    return null;
  }

  return {
    id: typeof id === 'string' ? id : randomUUID(),
    text: text.trim(),
    amount,
    category,
    date: recordDate,
    status,
  };
};

const readBody = async (
  request: Request
): Promise<Record<string, unknown> | null> => {
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

const refreshExpenseData = () => {
  revalidateTag('records');
  revalidatePath('/dashboard');
};

const getAuthenticatedUserId = async () => {
  const { userId } = await auth();
  if (!userId) return null;

  const user = await checkUser();
  return user?.clerkUserId === userId ? userId : null;
};

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const body = await readBody(request);
  const input = body && getRecordInput(body);
  if (!input) {
    return NextResponse.json({ error: 'Invalid transaction details' }, { status: 400 });
  }

  try {
    const record = await db.records.create({
      data: {
        ...input,
        userId,
      },
      select: { id: true },
    });

    if (input.status === 'PAID') refreshExpenseData();
    return NextResponse.json({ id: record.id }, { status: 201 });
  } catch (error) {
    console.error('Error creating UPI record:', error);
    return NextResponse.json(
      { error: 'Unable to save the transaction' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const body = await readBody(request);
  const input = body && getRecordInput(body, true);
  if (!input) {
    return NextResponse.json({ error: 'Invalid transaction details' }, { status: 400 });
  }

  try {
    const existing = await db.records.findUnique({
      where: { id: input.id },
    });

    if (existing && existing.userId !== userId) {
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    if (input.status === 'FAILED') {
      if (existing) {
        await db.records.delete({ where: { id: existing.id } });
      } else {
        await db.records.create({
          data: {
            ...input,
            userId,
          },
        });
      }
    } else if (existing) {
      await db.records.update({
        where: { id: existing.id },
        data: { status: input.status },
      });
    } else {
      await db.records.create({
        data: {
          ...input,
          userId,
        },
      });
    }

    refreshExpenseData();
    return NextResponse.json({ id: input.id, status: input.status });
  } catch (error) {
    console.error('Error updating UPI record:', error);
    return NextResponse.json(
      { error: 'Unable to update the transaction' },
      { status: 500 }
    );
  }
}
