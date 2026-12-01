ALTER TABLE "AssignedChore"
  ADD COLUMN "aiAttemptCount" INTEGER NOT NULL DEFAULT 0 CHECK ("aiAttemptCount" BETWEEN 0 AND 3),
  ADD COLUMN "aiSubmissionIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "aiFeedback" TEXT,
  ADD COLUMN "aiRoute" TEXT;

CREATE TABLE "ChoreReviewNotice" (
  "id" TEXT PRIMARY KEY,
  "choreId" TEXT NOT NULL REFERENCES "AssignedChore"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ChoreReviewNotice_createdAt_idx" ON "ChoreReviewNotice"("createdAt");
