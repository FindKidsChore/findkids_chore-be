/*
  Warnings:

  - The values [TODO,IN_PROGRESS,PENDING_APPROVAL,COMPLETED] on the enum `ChoreStatus` will be removed. If these variants are still used in the database, this will fail.
  - The values [CHILD] on the enum `Role` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `joinCode` on the `Family` table. All the data in the column will be lost.
  - You are about to drop the column `googleId` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `stars` on the `User` table. All the data in the column will be lost.
  - You are about to drop the `Chore` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `LoginCode` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[inviteCode]` on the table `Family` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('EARN', 'SPEND', 'PENALTY', 'TRANSFER');

-- CreateEnum
CREATE TYPE "TimeOfDay" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING', 'ANYTIME');

-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('REAL_REWARD', 'AVATAR_HEAD', 'AVATAR_FACE', 'AVATAR_BODY', 'AVATAR_BACK', 'AVATAR_AURA');

-- AlterEnum
BEGIN;
CREATE TYPE "ChoreStatus_new" AS ENUM ('PENDING', 'WAITING_APPROVAL', 'APPROVED', 'REJECTED');
ALTER TABLE "Chore" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "AssignedChore" ALTER COLUMN "status" TYPE "ChoreStatus_new" USING ("status"::text::"ChoreStatus_new");
ALTER TYPE "ChoreStatus" RENAME TO "ChoreStatus_old";
ALTER TYPE "ChoreStatus_new" RENAME TO "ChoreStatus";
DROP TYPE "ChoreStatus_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "Role_new" AS ENUM ('PARENT', 'KID');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
ALTER TYPE "Role" RENAME TO "Role_old";
ALTER TYPE "Role_new" RENAME TO "Role";
DROP TYPE "Role_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "Chore" DROP CONSTRAINT "Chore_assigneeId_fkey";

-- DropForeignKey
ALTER TABLE "Chore" DROP CONSTRAINT "Chore_assignerId_fkey";

-- DropForeignKey
ALTER TABLE "Chore" DROP CONSTRAINT "Chore_familyId_fkey";

-- DropForeignKey
ALTER TABLE "LoginCode" DROP CONSTRAINT "LoginCode_userId_fkey";

-- DropIndex
DROP INDEX "Family_joinCode_key";

-- DropIndex
DROP INDEX "User_googleId_key";

-- AlterTable
ALTER TABLE "Family" DROP COLUMN "joinCode",
ADD COLUMN     "inviteCode" TEXT,
ADD COLUMN     "inviteCodeExpiresAt" TIMESTAMP(3),
ADD COLUMN     "settings" JSONB;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "googleId",
DROP COLUMN "stars",
ADD COLUMN     "activeDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "currentStreak" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "deviceTokens" TEXT[],
ADD COLUMN     "lastActiveAt" TIMESTAMP(3),
ADD COLUMN     "level" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "otpCode" TEXT,
ADD COLUMN     "otpExpiresAt" TIMESTAMP(3),
ADD COLUMN     "pinCode" TEXT,
ADD COLUMN     "retroTickets" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "starBalance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "totalStarsEarned" INTEGER NOT NULL DEFAULT 0;

-- DropTable
DROP TABLE "Chore";

-- DropTable
DROP TABLE "LoginCode";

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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignedChore" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "kidId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "starsReward" INTEGER NOT NULL,
    "status" "ChoreStatus" NOT NULL DEFAULT 'PENDING',
    "timeOfDay" "TimeOfDay" NOT NULL DEFAULT 'ANYTIME',
    "alarmTime" TEXT,
    "streakTarget" INTEGER NOT NULL DEFAULT 7,
    "parentFeedback" TEXT,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "requireProof" BOOLEAN NOT NULL DEFAULT false,
    "aiReview" BOOLEAN NOT NULL DEFAULT false,
    "proofImageUrl" TEXT,
    "repeatSchedule" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssignedChore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopItem" (
    "id" TEXT NOT NULL,
    "familyId" TEXT,
    "name" TEXT NOT NULL,
    "type" "ItemType" NOT NULL,
    "priceStars" INTEGER NOT NULL,
    "unlockLevel" INTEGER NOT NULL DEFAULT 1,
    "buffEffect" JSONB,
    "imageUrl" TEXT,

    CONSTRAINT "ShopItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inventory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "isEquipped" BOOLEAN NOT NULL DEFAULT false,
    "isConsumed" BOOLEAN NOT NULL DEFAULT false,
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

-- CreateIndex
CREATE INDEX "Transaction_familyId_idx" ON "Transaction"("familyId");

-- CreateIndex
CREATE INDEX "Transaction_userId_idx" ON "Transaction"("userId");

-- CreateIndex
CREATE INDEX "AssignedChore_familyId_idx" ON "AssignedChore"("familyId");

-- CreateIndex
CREATE INDEX "AssignedChore_kidId_idx" ON "AssignedChore"("kidId");

-- CreateIndex
CREATE INDEX "ShopItem_familyId_idx" ON "ShopItem"("familyId");

-- CreateIndex
CREATE INDEX "Inventory_userId_idx" ON "Inventory"("userId");

-- CreateIndex
CREATE INDEX "Achievement_userId_idx" ON "Achievement"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Family_inviteCode_key" ON "Family"("inviteCode");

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
ALTER TABLE "ShopItem" ADD CONSTRAINT "ShopItem_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inventory" ADD CONSTRAINT "Inventory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inventory" ADD CONSTRAINT "Inventory_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShopItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Achievement" ADD CONSTRAINT "Achievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
