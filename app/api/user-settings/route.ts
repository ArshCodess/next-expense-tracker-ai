import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { checkUser } from '@/lib/checkUser';
import { db } from '@/lib/db';

const getAuthenticatedUserId = async () => {
  const { userId } = await auth();
  if (!userId) return null;

  const user = await checkUser();
  return user?.clerkUserId === userId ? userId : null;
};

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const settings = await db.$queryRaw<{ monthStartDay: number }[]>`
      SELECT "monthStartDay"
      FROM "public"."User"
      WHERE "clerkUserId" = ${userId}
      LIMIT 1
    `;
    if (!settings[0]) {
      return NextResponse.json({ error: 'User settings not found' }, { status: 404 });
    }
    return NextResponse.json({ monthStartDay: settings[0].monthStartDay });
  } catch (error) {
    console.error('Error loading user settings:', error);
    return NextResponse.json(
      { error: 'Unable to load user settings' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const body: unknown = await request.json();
    if (
      typeof body !== 'object' ||
      body === null ||
      !('monthStartDay' in body) ||
      typeof body.monthStartDay !== 'number' ||
      !Number.isInteger(body.monthStartDay) ||
      body.monthStartDay < 1 ||
      body.monthStartDay > 31
    ) {
      return NextResponse.json(
        { error: 'monthStartDay must be an integer from 1 to 31' },
        { status: 400 }
      );
    }

    const updated = await db.$queryRaw<{ monthStartDay: number }[]>`
      UPDATE "public"."User"
      SET "monthStartDay" = ${body.monthStartDay}
      WHERE "clerkUserId" = ${userId}
      RETURNING "monthStartDay"
    `;
    if (!updated[0]) {
      return NextResponse.json({ error: 'User settings not found' }, { status: 404 });
    }
    return NextResponse.json({ monthStartDay: updated[0].monthStartDay });
  } catch (error) {
    console.error('Error saving user settings:', error);
    return NextResponse.json(
      { error: 'Unable to save user settings' },
      { status: 500 }
    );
  }
}
