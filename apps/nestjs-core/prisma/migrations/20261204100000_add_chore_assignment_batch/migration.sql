CREATE TABLE "ChoreAssignmentBatch" (
    "familyId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "assignedCount" INTEGER NOT NULL,
    CONSTRAINT "ChoreAssignmentBatch_pkey" PRIMARY KEY ("familyId", "parentId", "requestId"),
    CONSTRAINT "ChoreAssignmentBatch_familyId_fkey" FOREIGN KEY ("familyId")
        REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChoreAssignmentBatch_parentId_fkey" FOREIGN KEY ("parentId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ChoreAssignmentBatch_parentId_idx" ON "ChoreAssignmentBatch"("parentId");
