CREATE TABLE "ArchivedChoreOccurrence" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "kidId" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "imageUrl" TEXT,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArchivedChoreOccurrence_pkey" PRIMARY KEY ("id", "dueDate"),
    CONSTRAINT "ArchivedChoreOccurrence_kidId_fkey" FOREIGN KEY ("kidId")
      REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ArchivedChoreOccurrence_kidId_dueDate_idx"
    ON "ArchivedChoreOccurrence"("kidId", "dueDate");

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
