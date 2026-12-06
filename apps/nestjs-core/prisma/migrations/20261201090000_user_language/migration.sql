ALTER TABLE "User"
  ADD COLUMN "language" VARCHAR(2),
  ADD CONSTRAINT "User_language_check" CHECK ("language" IN ('vi', 'en'));

ALTER TABLE "AssignedChore" ADD COLUMN "catalogTemplateId" TEXT;
