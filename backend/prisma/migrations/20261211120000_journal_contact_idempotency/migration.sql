ALTER TABLE "EmergencyContact"
ADD COLUMN "clientMutationId" VARCHAR(64);

CREATE UNIQUE INDEX "EmergencyContact_userId_clientMutationId_key"
ON "EmergencyContact"("userId", "clientMutationId");

ALTER TABLE "TravelJournalEntry"
ADD COLUMN "clientMutationId" VARCHAR(64);

CREATE UNIQUE INDEX "TravelJournalEntry_userId_clientMutationId_key"
ON "TravelJournalEntry"("userId", "clientMutationId");
