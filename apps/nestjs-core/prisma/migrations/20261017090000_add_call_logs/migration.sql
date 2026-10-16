CREATE TYPE "CallMediaType" AS ENUM ('AUDIO', 'VIDEO');
CREATE TYPE "CallLogStatus" AS ENUM ('RINGING', 'CONNECTED', 'REJECTED', 'MISSED', 'CANCELLED', 'ENDED', 'FAILED');

CREATE TABLE "CallLog" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "callerId" TEXT NOT NULL,
    "targetUserIds" TEXT[] NOT NULL,
    "acceptedBy" TEXT,
    "callType" "CallMediaType" NOT NULL,
    "status" "CallLogStatus" NOT NULL DEFAULT 'RINGING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "connectedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "durationSeconds" INTEGER,
    "endReason" TEXT,
    CONSTRAINT "CallLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CallLog_callId_key" ON "CallLog"("callId");
CREATE INDEX "CallLog_familyId_startedAt_idx" ON "CallLog"("familyId", "startedAt");
CREATE INDEX "CallLog_callerId_startedAt_idx" ON "CallLog"("callerId", "startedAt");
ALTER TABLE "CallLog" ADD CONSTRAINT "CallLog_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;
