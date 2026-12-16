-- NOT VALID preserves pre-existing orphan evidence for a separate reviewed cleanup.
-- New writes and future parent deletes are enforced immediately.
ALTER TABLE "AchievementContribution" ADD CONSTRAINT "AchievementContribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "AchievementNotice" ADD CONSTRAINT "AchievementNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "AchievementNotice" ADD CONSTRAINT "AchievementNotice_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
CREATE TABLE "ProfileDeletion" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "familyId" TEXT NOT NULL,
 "deleteFamily" BOOLEAN NOT NULL DEFAULT false, "manifest" JSONB NOT NULL,
 "steps" JSONB NOT NULL DEFAULT '{}', "status" TEXT NOT NULL DEFAULT 'PENDING',
 "attempts" INTEGER NOT NULL DEFAULT 0, "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "leaseUntil" TIMESTAMP(3), "lastError" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "completedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "ProfileDeletion_userId_key" ON "ProfileDeletion"("userId");
CREATE INDEX "ProfileDeletion_status_nextAttemptAt_idx" ON "ProfileDeletion"("status", "nextAttemptAt");
