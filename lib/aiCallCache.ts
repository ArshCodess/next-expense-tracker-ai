import { createHash } from 'node:crypto';
import { db } from '@/lib/db';

export type AICallType =
  | 'expense-insights'
  | 'insight-answer'
  | 'category-suggestion';

const inFlightCalls = new Map<string, Promise<string>>();

export async function getOrCreateLastAICall<T>(
  userId: string,
  callType: AICallType,
  requestSignature: unknown,
  generate: () => Promise<T>,
  decode: (value: unknown) => T | null,
  shouldCache: (value: T) => boolean = () => true
): Promise<T> {
  const serializedSignature = JSON.stringify(requestSignature);
  if (typeof serializedSignature !== 'string') {
    throw new Error('AI request signature could not be serialized.');
  }
  const requestHash = createHash('sha256')
    .update(serializedSignature)
    .digest('hex');
  const inFlightKey = `${userId}:${callType}:${requestHash}`;

  let pendingCall = inFlightCalls.get(inFlightKey);
  if (!pendingCall) {
    pendingCall = (async () => {
      const cachedRows = await db.$queryRaw<
        { requestHash: string; response: string }[]
      >`
        SELECT "requestHash", "response"
        FROM "public"."AICallCache"
        WHERE "userId" = ${userId} AND "callType" = ${callType}
        LIMIT 1
      `;
      const cached = cachedRows[0];
      if (cached?.requestHash === requestHash) {
        try {
          if (decode(JSON.parse(cached.response)) !== null) {
            return cached.response;
          }
        } catch (error) {
          console.error('Unable to decode cached AI response:', error);
        }
      }

      const result = await generate();
      const serialized = JSON.stringify(result);
      if (typeof serialized !== 'string') {
        throw new Error('AI response could not be serialized for caching.');
      }

      if (shouldCache(result)) {
        await db.$executeRaw`
          INSERT INTO "public"."AICallCache"
            ("userId", "callType", "requestHash", "response", "updatedAt")
          VALUES
            (${userId}, ${callType}, ${requestHash}, ${serialized}, CURRENT_TIMESTAMP)
          ON CONFLICT ("userId", "callType")
          DO UPDATE SET
            "requestHash" = EXCLUDED."requestHash",
            "response" = EXCLUDED."response",
            "updatedAt" = CURRENT_TIMESTAMP
        `;
      }

      return serialized;
    })();
    inFlightCalls.set(inFlightKey, pendingCall);
  }

  try {
    const result = decode(JSON.parse(await pendingCall));
    if (result === null) {
      throw new Error('AI response did not match the expected format.');
    }
    return result;
  } finally {
    if (inFlightCalls.get(inFlightKey) === pendingCall) {
      inFlightCalls.delete(inFlightKey);
    }
  }
}
