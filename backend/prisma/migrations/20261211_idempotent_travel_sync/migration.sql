ALTER TABLE "Trip"
  ADD COLUMN "clientMutationId" VARCHAR(64);

CREATE UNIQUE INDEX "Trip_userId_clientMutationId_key"
  ON "Trip"("userId", "clientMutationId");

ALTER TABLE "Expense"
  ADD COLUMN "clientMutationId" VARCHAR(64);

CREATE UNIQUE INDEX "Expense_userId_clientMutationId_key"
  ON "Expense"("userId", "clientMutationId");

ALTER TABLE "SavedPlace"
  ADD COLUMN "clientMutationId" VARCHAR(64);

CREATE UNIQUE INDEX "SavedPlace_userId_clientMutationId_key"
  ON "SavedPlace"("userId", "clientMutationId");

ALTER TABLE "TripActivity"
  ADD COLUMN "clientId" VARCHAR(100);

UPDATE "TripActivity"
SET "clientId" = "id"::text
WHERE "clientId" IS NULL;

ALTER TABLE "TripActivity"
  ALTER COLUMN "clientId" SET NOT NULL;

CREATE UNIQUE INDEX "TripActivity_tripId_clientId_key"
  ON "TripActivity"("tripId", "clientId");
