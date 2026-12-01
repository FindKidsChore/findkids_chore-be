ALTER TABLE "AssignedChore"
  ADD COLUMN "endDate" TIMESTAMP(3),
  ADD COLUMN "excludedDates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "AssignedChore_baseChoreId_dueDate_idx"
  ON "AssignedChore"("baseChoreId", "dueDate");
