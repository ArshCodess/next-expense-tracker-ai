CREATE TABLE "public"."AICallCache" (
    "userId" TEXT NOT NULL,
    "callType" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AICallCache_pkey" PRIMARY KEY ("userId", "callType")
);

ALTER TABLE "public"."AICallCache"
ADD CONSTRAINT "AICallCache_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "public"."User"("clerkUserId")
ON DELETE CASCADE ON UPDATE CASCADE;
