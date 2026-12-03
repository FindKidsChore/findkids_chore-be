ALTER TABLE "AssignedChore" ADD COLUMN "petSubmittedDay" TEXT;

CREATE TABLE "PetStreak" (
    "kidId" TEXT NOT NULL,
    "bestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastActivityAt" TIMESTAMP(3),
    "lostAt" TIMESTAMP(3),
    "restoreMonth" TEXT,
    "restoresUsed" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PetStreak_pkey" PRIMARY KEY ("kidId"),
    CONSTRAINT "PetStreak_kidId_fkey" FOREIGN KEY ("kidId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "PetStreakDay" (
    "kidId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    CONSTRAINT "PetStreakDay_pkey" PRIMARY KEY ("kidId", "day"),
    CONSTRAINT "PetStreakDay_kidId_fkey" FOREIGN KEY ("kidId") REFERENCES "PetStreak"("kidId") ON DELETE CASCADE ON UPDATE CASCADE
);
