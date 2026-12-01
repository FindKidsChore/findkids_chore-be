CREATE TYPE "AiChoreType" AS ENUM ('MAKE_BED', 'CLEAN_ROOM', 'FOLD_CLOTHES', 'CLEAN_DESK', 'FEED_PET', 'WASH_DISHES', 'TAKE_OUT_TRASH');
CREATE TYPE "ReviewSource" AS ENUM ('PARENT', 'AI');
ALTER TABLE "AssignedChore"
  ADD COLUMN "aiChoreType" "AiChoreType",
  ADD COLUMN "reviewSource" "ReviewSource",
  ADD COLUMN "aiConfidence" DOUBLE PRECISION,
  ADD COLUMN "aiDetectedLabel" TEXT,
  ADD COLUMN "aiModelVersion" TEXT,
  ADD COLUMN "aiReviewedAt" TIMESTAMP(3);
ALTER TABLE "AssignedChore" ADD CONSTRAINT "AssignedChore_aiConfidence_range"
  CHECK ("aiConfidence" IS NULL OR ("aiConfidence" >= 0 AND "aiConfidence" <= 1));
-- Existing chores intentionally retain NULL type/source: they require manual review until configured.
