ALTER TABLE "User" ADD COLUMN "avatarUrl" VARCHAR(2048);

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
