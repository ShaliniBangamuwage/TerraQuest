CREATE TABLE "Trip" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "countryCodes" VARCHAR(3)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(3)[],
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "travellers" INTEGER NOT NULL DEFAULT 1,
  "budget" DECIMAL(12,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "accommodation" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "transport" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "notes" TEXT NOT NULL DEFAULT '',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Trip_userId_startDate_idx" ON "Trip"("userId", "startDate");
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TripActivity" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tripId" UUID NOT NULL,
  "day" INTEGER NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "completed" BOOLEAN NOT NULL DEFAULT false,
  "position" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT NOT NULL DEFAULT '',
  CONSTRAINT "TripActivity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TripActivity_tripId_position_key" UNIQUE ("tripId", "position")
);

CREATE INDEX "TripActivity_tripId_day_idx" ON "TripActivity"("tripId", "day");
ALTER TABLE "TripActivity" ADD CONSTRAINT "TripActivity_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Expense" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "tripId" UUID,
  "category" VARCHAR(40) NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "description" VARCHAR(240) NOT NULL,
  "spentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "receiptUrl" VARCHAR(2048),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Expense_userId_spentAt_idx" ON "Expense"("userId", "spentAt");
CREATE INDEX "Expense_tripId_spentAt_idx" ON "Expense"("tripId", "spentAt");
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "SavedPlace" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "category" VARCHAR(40) NOT NULL,
  "address" VARCHAR(320),
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "rating" DOUBLE PRECISION,
  "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SavedPlace_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SavedPlace_userId_name_latitude_longitude_key" UNIQUE ("userId", "name", "latitude", "longitude")
);
CREATE INDEX "SavedPlace_userId_savedAt_idx" ON "SavedPlace"("userId", "savedAt");
ALTER TABLE "SavedPlace" ADD CONSTRAINT "SavedPlace_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EmergencyContact" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "label" VARCHAR(80) NOT NULL,
  "phone" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmergencyContact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmergencyContact_userId_idx" ON "EmergencyContact"("userId");
ALTER TABLE "EmergencyContact" ADD CONSTRAINT "EmergencyContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TranslationHistory" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "sourceLanguage" VARCHAR(16) NOT NULL,
  "targetLanguage" VARCHAR(16) NOT NULL,
  "sourceText" VARCHAR(2000) NOT NULL,
  "translatedText" VARCHAR(4000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "favourite" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "TranslationHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TranslationHistory_userId_createdAt_idx" ON "TranslationHistory"("userId", "createdAt");
ALTER TABLE "TranslationHistory" ADD CONSTRAINT "TranslationHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TravelJournalEntry" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "body" TEXT NOT NULL,
  "countryCode" VARCHAR(3),
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "visitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TravelJournalEntry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TravelJournalEntry_userId_visitedAt_idx" ON "TravelJournalEntry"("userId", "visitedAt");
ALTER TABLE "TravelJournalEntry" ADD CONSTRAINT "TravelJournalEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
