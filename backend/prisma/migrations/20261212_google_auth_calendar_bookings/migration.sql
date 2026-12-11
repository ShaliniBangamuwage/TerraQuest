ALTER TABLE "GoogleOAuthState"
  DROP CONSTRAINT "GoogleOAuthState_userId_fkey",
  ALTER COLUMN "userId" DROP NOT NULL,
  ADD COLUMN "flow" VARCHAR(16) NOT NULL DEFAULT 'link',
  ADD COLUMN "nativeClient" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "encryptedNonce" TEXT,
  ADD COLUMN "completionHash" CHAR(64),
  ALTER COLUMN "integration" DROP NOT NULL,
  ADD CONSTRAINT "GoogleOAuthState_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "GoogleIdentity" (
  "googleSub" VARCHAR(255) NOT NULL,
  "userId" UUID NOT NULL,
  "googleEmail" VARCHAR(320) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GoogleIdentity_pkey" PRIMARY KEY ("googleSub"),
  CONSTRAINT "GoogleIdentity_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GoogleIdentity_userId_key" ON "GoogleIdentity"("userId");
CREATE INDEX "GoogleIdentity_googleEmail_idx" ON "GoogleIdentity"("googleEmail");

CREATE TABLE "GoogleAuthCompletion" (
  "tokenHash" CHAR(64) NOT NULL,
  "encryptedPayload" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" UUID NOT NULL,
  CONSTRAINT "GoogleAuthCompletion_pkey" PRIMARY KEY ("tokenHash"),
  CONSTRAINT "GoogleAuthCompletion_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "GoogleAuthCompletion_expiresAt_idx" ON "GoogleAuthCompletion"("expiresAt");
CREATE INDEX "GoogleAuthCompletion_userId_createdAt_idx" ON "GoogleAuthCompletion"("userId", "createdAt");

CREATE TABLE "GoogleCalendarWrite" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "tripId" UUID NOT NULL,
  "idempotencyKey" VARCHAR(64) NOT NULL,
  "requestHash" CHAR(64) NOT NULL,
  "googleEventId" VARCHAR(128) NOT NULL,
  "summary" VARCHAR(160) NOT NULL,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3) NOT NULL,
  "location" VARCHAR(300),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GoogleCalendarWrite_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GoogleCalendarWrite_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GoogleCalendarWrite_tripId_fkey" FOREIGN KEY ("tripId")
    REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GoogleCalendarWrite_userId_idempotencyKey_key"
  ON "GoogleCalendarWrite"("userId", "idempotencyKey");
CREATE UNIQUE INDEX "GoogleCalendarWrite_userId_googleEventId_key"
  ON "GoogleCalendarWrite"("userId", "googleEventId");
CREATE INDEX "GoogleCalendarWrite_tripId_startAt_idx" ON "GoogleCalendarWrite"("tripId", "startAt");

CREATE TABLE "GmailBookingRecord" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "tripId" UUID NOT NULL,
  "gmailMessageId" VARCHAR(256) NOT NULL,
  "subject" VARCHAR(500) NOT NULL,
  "from" VARCHAR(500) NOT NULL,
  "messageDate" VARCHAR(100) NOT NULL,
  "snippet" VARCHAR(1000) NOT NULL,
  "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GmailBookingRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GmailBookingRecord_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GmailBookingRecord_tripId_fkey" FOREIGN KEY ("tripId")
    REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GmailBookingRecord_userId_gmailMessageId_key"
  ON "GmailBookingRecord"("userId", "gmailMessageId");
CREATE INDEX "GmailBookingRecord_userId_tripId_reviewedAt_idx"
  ON "GmailBookingRecord"("userId", "tripId", "reviewedAt");
