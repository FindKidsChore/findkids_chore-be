ALTER TYPE "ChoreStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TABLE "AssignedChore"
  ADD COLUMN "deadlineTime" TEXT,
  ADD COLUMN "penaltyEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "penaltyVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "retryDueDate" TIMESTAMP(3),
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "submissionProcessingUntil" TIMESTAMP(3),
  ADD COLUMN "reminderCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastReminderAt" TIMESTAMP(3),
  ADD COLUMN "nextReminderAt" TIMESTAMP(3),
  ADD COLUMN "penaltyEligibleAt" TIMESTAMP(3),
  ADD COLUMN "notificationBlockedAt" TIMESTAMP(3),
  ADD COLUMN "penalizedAt" TIMESTAMP(3),
  ADD COLUMN "penaltyPlanned" INTEGER,
  ADD COLUMN "penaltyActual" INTEGER;
CREATE INDEX "AssignedChore_penaltyEnabled_status_nextReminderAt_idx" ON "AssignedChore"("penaltyEnabled", "status", "nextReminderAt");
CREATE TABLE "ChoreReminderDelivery" (
  "choreId" TEXT NOT NULL, "version" INTEGER NOT NULL, "sequence" INTEGER NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("choreId", "version", "sequence")
);
CREATE TABLE "ChoreOverdueNotice" (
  "id" TEXT PRIMARY KEY, "familyId" TEXT NOT NULL, "userId" TEXT NOT NULL,
  "payload" JSONB NOT NULL, "notBefore" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0, "deliveredAt" TIMESTAMP(3)
);
CREATE INDEX "ChoreOverdueNotice_deliveredAt_notBefore_idx" ON "ChoreOverdueNotice"("deliveredAt", "notBefore");
ALTER TABLE "AssignedChore" ADD CONSTRAINT "AssignedChore_penalty_amounts_check"
  CHECK (("penaltyActual" IS NULL OR "penaltyActual" >= 0) AND ("penaltyPlanned" IS NULL OR "penaltyPlanned" >= COALESCE("penaltyActual", 0)));
