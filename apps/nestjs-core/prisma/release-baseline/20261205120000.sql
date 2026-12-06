-- Frozen empty-database baseline through 20261205120000. Do not regenerate.
-- Generated from the schema at that cutoff; custom SQL objects preserved below.
BEGIN;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('PARENT', 'KID');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING', 'ACTIVE');

-- CreateEnum
CREATE TYPE "RewardStatus" AS ENUM ('PENDING', 'DELIVERED');

-- CreateEnum
CREATE TYPE "CallMediaType" AS ENUM ('AUDIO', 'VIDEO');

-- CreateEnum
CREATE TYPE "CallMode" AS ENUM ('DIRECT', 'GROUP');

-- CreateEnum
CREATE TYPE "CallLogStatus" AS ENUM ('RINGING', 'CONNECTED', 'REJECTED', 'MISSED', 'CANCELLED', 'ENDED', 'FAILED');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('EARN', 'SPEND', 'PENALTY', 'TRANSFER');

-- CreateEnum
CREATE TYPE "ChoreStatus" AS ENUM ('PENDING', 'WAITING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AiChoreType" AS ENUM ('MAKE_BED', 'CLEAN_ROOM', 'FOLD_CLOTHES', 'CLEAN_DESK', 'FEED_PET', 'WASH_DISHES', 'TAKE_OUT_TRASH');

-- CreateEnum
CREATE TYPE "ReviewSource" AS ENUM ('PARENT', 'AI');

-- CreateEnum
CREATE TYPE "TimeOfDay" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING', 'ANYTIME');

-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('REAL_REWARD', 'AVATAR_HEAD', 'AVATAR_FACE', 'AVATAR_BODY', 'AVATAR_BACK', 'AVATAR_AURA');

-- CreateEnum
CREATE TYPE "InsightType" AS ENUM ('WARNING', 'PRAISE', 'SUGGESTION');

-- CreateTable
CREATE TABLE "Family" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "settings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Family_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallLog" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "callerId" TEXT NOT NULL,
    "targetUserIds" TEXT[],
    "acceptedBy" TEXT,
    "participantUserIds" TEXT[],
    "callMode" "CallMode" NOT NULL DEFAULT 'DIRECT',
    "callType" "CallMediaType" NOT NULL,
    "status" "CallLogStatus" NOT NULL DEFAULT 'RINGING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "connectedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "durationSeconds" INTEGER,
    "endReason" TEXT,

    CONSTRAINT "CallLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "familyId" TEXT,
    "role" "Role" NOT NULL,
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING',
    "name" TEXT NOT NULL,
    "parentAlias" TEXT,
    "language" VARCHAR(2),
    "birthday" TIMESTAMP(3),
    "email" TEXT,
    "password" TEXT,
    "avatarUrl" TEXT,
    "pinCode" TEXT,
    "otpCode" TEXT,
    "otpExpiresAt" TIMESTAMP(3),
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "isOwner" BOOLEAN NOT NULL DEFAULT false,
    "isVoiceOver" BOOLEAN NOT NULL DEFAULT false,
    "starBalance" INTEGER NOT NULL DEFAULT 0,
    "totalStarsEarned" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 1,
    "activeDays" INTEGER NOT NULL DEFAULT 0,
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "retroTickets" INTEGER NOT NULL DEFAULT 0,
    "lastActiveAt" TIMESTAMP(3),
    "deviceTokens" TEXT[],
    "pushNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastLocation" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PetStreak" (
    "kidId" TEXT NOT NULL,
    "name" VARCHAR(24),
    "bestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastActivityAt" TIMESTAMP(3),
    "lostAt" TIMESTAMP(3),
    "restoreMonth" TEXT,
    "restoresUsed" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PetStreak_pkey" PRIMARY KEY ("kidId")
);

-- CreateTable
CREATE TABLE "PetStreakDay" (
    "kidId" TEXT NOT NULL,
    "day" TEXT NOT NULL,

    CONSTRAINT "PetStreakDay_pkey" PRIMARY KEY ("kidId","day")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "TransactionType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "description" TEXT,
    "referenceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskTemplate" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "recommendedStars" INTEGER NOT NULL,
    "category" TEXT,
    "aiChoreType" "AiChoreType",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "iconUrl" TEXT NOT NULL,
    "defaultPoints" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignedChore" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "kidId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "catalogTemplateId" TEXT,
    "starsReward" INTEGER NOT NULL,
    "status" "ChoreStatus" NOT NULL DEFAULT 'PENDING',
    "timeOfDay" "TimeOfDay" NOT NULL DEFAULT 'ANYTIME',
    "alarmTime" TEXT,
    "reminderOffset" INTEGER NOT NULL DEFAULT 10,
    "streakTarget" INTEGER NOT NULL DEFAULT 7,
    "parentFeedback" TEXT,
    "description" TEXT,
    "imageUrl" TEXT,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "requireProof" BOOLEAN NOT NULL DEFAULT false,
    "aiReview" BOOLEAN NOT NULL DEFAULT false,
    "aiChoreType" "AiChoreType",
    "reviewSource" "ReviewSource",
    "aiConfidence" DOUBLE PRECISION,
    "aiDetectedLabel" TEXT,
    "aiModelVersion" TEXT,
    "aiReviewedAt" TIMESTAMP(3),
    "aiAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "aiSubmissionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aiFeedback" TEXT,
    "aiRoute" TEXT,
    "proofImageUrl" TEXT,
    "petSubmittedDay" TEXT,
    "repeatSchedule" JSONB,
    "baseChoreId" TEXT,
    "endDate" TIMESTAMP(3),
    "excludedDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssignedChore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChoreAssignmentBatch" (
    "familyId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "assignedCount" INTEGER NOT NULL,

    CONSTRAINT "ChoreAssignmentBatch_pkey" PRIMARY KEY ("familyId","parentId","requestId")
);

-- CreateTable
CREATE TABLE "ArchivedChoreOccurrence" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "kidId" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "imageUrl" TEXT,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArchivedChoreOccurrence_pkey" PRIMARY KEY ("id","dueDate")
);

-- CreateTable
CREATE TABLE "ChoreReviewNotice" (
    "id" TEXT NOT NULL,
    "choreId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChoreReviewNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopItem" (
    "id" TEXT NOT NULL,
    "familyId" TEXT,
    "targetKidId" TEXT,
    "name" TEXT NOT NULL,
    "type" "ItemType" NOT NULL,
    "priceStars" INTEGER NOT NULL,
    "unlockLevel" INTEGER NOT NULL DEFAULT 1,
    "buffEffect" JSONB,
    "metadata" JSONB,
    "imageUrl" TEXT,
    "renewalType" TEXT DEFAULT 'ANYTIME',
    "customRenewalDays" INTEGER,

    CONSTRAINT "ShopItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inventory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "isEquipped" BOOLEAN NOT NULL DEFAULT false,
    "rewardStatus" "RewardStatus" DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "badgeType" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Insight" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "type" "InsightType" NOT NULL,
    "message" TEXT NOT NULL,
    "relatedChoreId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Insight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InviteCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InviteCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallLog_callId_key" ON "CallLog"("callId");

-- CreateIndex
CREATE INDEX "CallLog_familyId_startedAt_idx" ON "CallLog"("familyId", "startedAt");

-- CreateIndex
CREATE INDEX "CallLog_callerId_startedAt_idx" ON "CallLog"("callerId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_familyId_idx" ON "User"("familyId");

-- CreateIndex
CREATE INDEX "Transaction_familyId_idx" ON "Transaction"("familyId");

-- CreateIndex
CREATE INDEX "Transaction_userId_idx" ON "Transaction"("userId");

-- CreateIndex
CREATE INDEX "AssignedChore_familyId_idx" ON "AssignedChore"("familyId");

-- CreateIndex
CREATE INDEX "AssignedChore_kidId_idx" ON "AssignedChore"("kidId");

-- CreateIndex
CREATE INDEX "AssignedChore_baseChoreId_dueDate_idx" ON "AssignedChore"("baseChoreId", "dueDate");

-- CreateIndex
CREATE INDEX "ChoreAssignmentBatch_parentId_idx" ON "ChoreAssignmentBatch"("parentId");

-- CreateIndex
CREATE INDEX "ArchivedChoreOccurrence_kidId_dueDate_idx" ON "ArchivedChoreOccurrence"("kidId", "dueDate");

-- CreateIndex
CREATE INDEX "ChoreReviewNotice_createdAt_idx" ON "ChoreReviewNotice"("createdAt");

-- CreateIndex
CREATE INDEX "ShopItem_familyId_idx" ON "ShopItem"("familyId");

-- CreateIndex
CREATE INDEX "Inventory_userId_idx" ON "Inventory"("userId");

-- CreateIndex
CREATE INDEX "Achievement_userId_idx" ON "Achievement"("userId");

-- CreateIndex
CREATE INDEX "Insight_familyId_idx" ON "Insight"("familyId");

-- CreateIndex
CREATE INDEX "Insight_childId_idx" ON "Insight"("childId");

-- CreateIndex
CREATE UNIQUE INDEX "InviteCode_code_key" ON "InviteCode"("code");

-- CreateIndex
CREATE UNIQUE INDEX "InviteCode_userId_key" ON "InviteCode"("userId");

-- AddForeignKey
ALTER TABLE "CallLog" ADD CONSTRAINT "CallLog_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PetStreak" ADD CONSTRAINT "PetStreak_kidId_fkey" FOREIGN KEY ("kidId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PetStreakDay" ADD CONSTRAINT "PetStreakDay_kidId_fkey" FOREIGN KEY ("kidId") REFERENCES "PetStreak"("kidId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignedChore" ADD CONSTRAINT "AssignedChore_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignedChore" ADD CONSTRAINT "AssignedChore_kidId_fkey" FOREIGN KEY ("kidId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignedChore" ADD CONSTRAINT "AssignedChore_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChoreAssignmentBatch" ADD CONSTRAINT "ChoreAssignmentBatch_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChoreAssignmentBatch" ADD CONSTRAINT "ChoreAssignmentBatch_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArchivedChoreOccurrence" ADD CONSTRAINT "ArchivedChoreOccurrence_kidId_fkey" FOREIGN KEY ("kidId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChoreReviewNotice" ADD CONSTRAINT "ChoreReviewNotice_choreId_fkey" FOREIGN KEY ("choreId") REFERENCES "AssignedChore"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopItem" ADD CONSTRAINT "ShopItem_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopItem" ADD CONSTRAINT "ShopItem_targetKidId_fkey" FOREIGN KEY ("targetKidId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inventory" ADD CONSTRAINT "Inventory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inventory" ADD CONSTRAINT "Inventory_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShopItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Achievement" ADD CONSTRAINT "Achievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Insight" ADD CONSTRAINT "Insight_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Insight" ADD CONSTRAINT "Insight_childId_fkey" FOREIGN KEY ("childId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InviteCode" ADD CONSTRAINT "InviteCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Custom constraint and archive trigger from the original migrations.
ALTER TABLE "User" ADD CONSTRAINT "User_language_check" CHECK ("language" IN ('vi', 'en'));

CREATE FUNCTION archive_overdue_chore_occurrence() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW."dueDate" IS NOT DISTINCT FROM OLD."dueDate" THEN
        RETURN NEW;
    END IF;

    -- A family/child cascade must never create new history.
    IF pg_trigger_depth() = 1
        AND EXISTS (SELECT 1 FROM "Family" WHERE "id" = OLD."familyId")
        AND EXISTS (SELECT 1 FROM "User" WHERE "id" = OLD."kidId")
        AND EXISTS (SELECT 1 FROM "User" WHERE "id" = OLD."parentId")
        AND OLD."status" IN ('PENDING', 'REJECTED')
        AND OLD."dueDate" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        AND (CASE WHEN jsonb_typeof(OLD."repeatSchedule") = 'array'
                  THEN jsonb_array_length(OLD."repeatSchedule") = 0
                  ELSE TRUE END)
    THEN
        INSERT INTO "ArchivedChoreOccurrence"
            ("id", "familyId", "kidId", "seriesId", "title", "imageUrl", "dueDate")
        VALUES
            (OLD."id", OLD."familyId", OLD."kidId",
             COALESCE(OLD."baseChoreId", OLD."id"), OLD."title", OLD."imageUrl", OLD."dueDate")
        ON CONFLICT ("id", "dueDate") DO NOTHING;
    END IF;
    RETURN OLD;
END;
$$;

CREATE TRIGGER assigned_chore_archive_overdue
AFTER DELETE OR UPDATE OF "dueDate" ON "AssignedChore"
FOR EACH ROW EXECUTE FUNCTION archive_overdue_chore_occurrence();

COMMIT;
