CREATE TABLE "RewardTemplate" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "iconUrl" TEXT NOT NULL,
  "defaultPoints" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RewardTemplate_pkey" PRIMARY KEY ("id")
);
