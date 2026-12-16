ALTER TABLE "AssignedChore" ADD COLUMN "submittedDeadline" TIMESTAMP(3), ADD COLUMN "submittedPeriod" "TimeOfDay";
ALTER TABLE "Achievement" ADD COLUMN "seenAt" TIMESTAMP(3), ADD COLUMN "ruleVersion" INTEGER NOT NULL DEFAULT 1, ADD COLUMN "evidence" JSONB;
-- Keep the earliest historical grant, retaining its ID and timestamp.
DELETE FROM "Achievement" a USING "Achievement" b
WHERE a."userId" = b."userId" AND a."badgeType" = b."badgeType"
AND (a."unlockedAt", a.id) > (b."unlockedAt", b.id);
CREATE UNIQUE INDEX "Achievement_userId_badgeType_key" ON "Achievement"("userId", "badgeType");
CREATE TABLE "AchievementContribution" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "eventKey" TEXT NOT NULL,
 "completed" INTEGER NOT NULL DEFAULT 0, "morning" INTEGER NOT NULL DEFAULT 0,
 "evening" INTEGER NOT NULL DEFAULT 0, "earned" INTEGER NOT NULL DEFAULT 0,
 "purchases" INTEGER NOT NULL DEFAULT 0, "balance" INTEGER NOT NULL DEFAULT 0,
 "evidence" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "AchievementContribution_userId_eventKey_key" ON "AchievementContribution"("userId", "eventKey");
CREATE TABLE "AchievementNotice" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "familyId" TEXT NOT NULL,
 "code" TEXT, "socketSentAt" TIMESTAMP(3), "pushQueuedAt" TIMESTAMP(3),
 "pushAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AchievementNotice_socketSentAt_createdAt_idx" ON "AchievementNotice"("socketSentAt", "createdAt");
CREATE INDEX "AchievementNotice_pushQueuedAt_pushAfter_idx" ON "AchievementNotice"("pushQueuedAt", "pushAfter");
