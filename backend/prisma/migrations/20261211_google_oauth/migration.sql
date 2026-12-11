CREATE TABLE "GoogleConnection" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "integration" VARCHAR(16) NOT NULL,
  "googleSub" VARCHAR(255) NOT NULL,
  "googleEmail" VARCHAR(320) NOT NULL,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "encryptedAccessToken" TEXT NOT NULL,
  "encryptedRefreshToken" TEXT,
  "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GoogleConnection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GoogleConnection_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GoogleConnection_userId_integration_key"
  ON "GoogleConnection"("userId", "integration");
CREATE INDEX "GoogleConnection_userId_googleSub_idx"
  ON "GoogleConnection"("userId", "googleSub");

CREATE TABLE "GoogleOAuthState" (
  "stateHash" CHAR(64) NOT NULL,
  "userId" UUID NOT NULL,
  "integration" VARCHAR(16) NOT NULL,
  "encryptedVerifier" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GoogleOAuthState_pkey" PRIMARY KEY ("stateHash"),
  CONSTRAINT "GoogleOAuthState_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "GoogleOAuthState_expiresAt_idx" ON "GoogleOAuthState"("expiresAt");
CREATE INDEX "GoogleOAuthState_userId_createdAt_idx"
  ON "GoogleOAuthState"("userId", "createdAt");
