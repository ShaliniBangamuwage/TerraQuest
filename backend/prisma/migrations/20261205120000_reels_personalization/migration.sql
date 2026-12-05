CREATE TYPE "ReelInteractionType" AS ENUM (
  'IMPRESSION',
  'WATCH_PROGRESS',
  'WATCH_COMPLETE',
  'REPLAY',
  'LIKE',
  'UNLIKE',
  'SAVE',
  'UNSAVE',
  'SHARE',
  'QUICK_SKIP',
  'NOT_INTERESTED',
  'COUNTRY_SEARCH',
  'COUNTRY_DETAIL',
  'FAVOURITE_COUNTRY',
  'ATLAS_REGION'
);

ALTER TABLE "UserPreference"
ADD COLUMN "personalizedRecommendations" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "Reel" (
  "id" UUID NOT NULL,
  "providerId" VARCHAR(40) NOT NULL,
  "videoUrl" VARCHAR(2048) NOT NULL,
  "thumbnailUrl" VARCHAR(2048) NOT NULL,
  "sourceUrl" VARCHAR(2048) NOT NULL,
  "creator" VARCHAR(200) NOT NULL,
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "countryCode" VARCHAR(3),
  "countryName" VARCHAR(100),
  "region" VARCHAR(40),
  "category" VARCHAR(80) NOT NULL,
  "durationSeconds" INTEGER NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "providerPage" INTEGER NOT NULL DEFAULT 1,
  "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Reel_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Reel_providerId_key" ON "Reel"("providerId");
CREATE UNIQUE INDEX "Reel_videoUrl_key" ON "Reel"("videoUrl");
CREATE INDEX "Reel_countryCode_category_idx" ON "Reel"("countryCode", "category");
CREATE INDEX "Reel_region_category_idx" ON "Reel"("region", "category");
CREATE INDEX "Reel_discoveredAt_idx" ON "Reel"("discoveredAt");

CREATE TABLE "FeedSession" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "query" VARCHAR(120) NOT NULL,
  "queryCountryCode" VARCHAR(3),
  "queryRegion" VARCHAR(40),
  "queryCategory" VARCHAR(80),
  "queryReason" VARCHAR(40) NOT NULL,
  "providerPage" INTEGER NOT NULL DEFAULT 1,
  "deliveredCount" INTEGER NOT NULL DEFAULT 0,
  "isRefresh" BOOLEAN NOT NULL DEFAULT false,
  "hasMore" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeedSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FeedSession_userId_createdAt_idx" ON "FeedSession"("userId", "createdAt");
CREATE INDEX "FeedSession_expiresAt_idx" ON "FeedSession"("expiresAt");

CREATE TABLE "ReelImpression" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "reelId" UUID NOT NULL,
  "feedSessionId" UUID NOT NULL,
  "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReelImpression_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReelImpression_userId_reelId_feedSessionId_key" ON "ReelImpression"("userId", "reelId", "feedSessionId");
CREATE INDEX "ReelImpression_userId_deliveredAt_idx" ON "ReelImpression"("userId", "deliveredAt");

CREATE TABLE "ReelInteraction" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "reelId" UUID,
  "event" "ReelInteractionType" NOT NULL,
  "idempotencyKey" VARCHAR(100) NOT NULL,
  "countryCode" VARCHAR(3),
  "countryName" VARCHAR(100),
  "region" VARCHAR(40),
  "category" VARCHAR(80),
  "searchQuery" VARCHAR(80),
  "watchDurationMs" INTEGER,
  "completionPercentage" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReelInteraction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReelInteraction_userId_idempotencyKey_key" ON "ReelInteraction"("userId", "idempotencyKey");
CREATE INDEX "ReelInteraction_userId_event_createdAt_idx" ON "ReelInteraction"("userId", "event", "createdAt");
CREATE INDEX "ReelInteraction_reelId_createdAt_idx" ON "ReelInteraction"("reelId", "createdAt");

CREATE TABLE "ReelWatchHistory" (
  "userId" UUID NOT NULL,
  "reelId" UUID NOT NULL,
  "firstWatchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastWatchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "watchDurationMs" INTEGER NOT NULL DEFAULT 0,
  "completionCount" INTEGER NOT NULL DEFAULT 0,
  "replayCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ReelWatchHistory_pkey" PRIMARY KEY ("userId", "reelId")
);
CREATE INDEX "ReelWatchHistory_userId_lastWatchedAt_idx" ON "ReelWatchHistory"("userId", "lastWatchedAt");

CREATE TABLE "UserCountryInterest" (
  "userId" UUID NOT NULL,
  "countryCode" VARCHAR(3) NOT NULL,
  "countryName" VARCHAR(100),
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "lastInteractionAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserCountryInterest_pkey" PRIMARY KEY ("userId", "countryCode")
);
CREATE INDEX "UserCountryInterest_userId_score_idx" ON "UserCountryInterest"("userId", "score");

CREATE TABLE "UserRegionInterest" (
  "userId" UUID NOT NULL,
  "region" VARCHAR(40) NOT NULL,
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "lastInteractionAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserRegionInterest_pkey" PRIMARY KEY ("userId", "region")
);
CREATE INDEX "UserRegionInterest_userId_score_idx" ON "UserRegionInterest"("userId", "score");

CREATE TABLE "UserCategoryInterest" (
  "userId" UUID NOT NULL,
  "category" VARCHAR(80) NOT NULL,
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "lastInteractionAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserCategoryInterest_pkey" PRIMARY KEY ("userId", "category")
);
CREATE INDEX "UserCategoryInterest_userId_score_idx" ON "UserCategoryInterest"("userId", "score");

CREATE TABLE "UserTravelPreference" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "kind" VARCHAR(24) NOT NULL,
  "value" VARCHAR(100) NOT NULL,
  "weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserTravelPreference_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserTravelPreference_userId_kind_value_key" ON "UserTravelPreference"("userId", "kind", "value");
CREATE INDEX "UserTravelPreference_userId_kind_idx" ON "UserTravelPreference"("userId", "kind");

CREATE TABLE "SavedReel" (
  "userId" UUID NOT NULL,
  "reelId" UUID NOT NULL,
  "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SavedReel_pkey" PRIMARY KEY ("userId", "reelId")
);
CREATE INDEX "SavedReel_userId_savedAt_idx" ON "SavedReel"("userId", "savedAt");

CREATE TABLE "FeedSessionItem" (
  "feedSessionId" UUID NOT NULL,
  "reelId" UUID NOT NULL,
  "page" INTEGER NOT NULL DEFAULT 1,
  "position" INTEGER NOT NULL,
  "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FeedSessionItem_pkey" PRIMARY KEY ("feedSessionId", "reelId")
);
CREATE UNIQUE INDEX "FeedSessionItem_feedSessionId_page_position_key" ON "FeedSessionItem"("feedSessionId", "page", "position");
CREATE INDEX "FeedSessionItem_reelId_idx" ON "FeedSessionItem"("reelId");

ALTER TABLE "FeedSession"
ADD CONSTRAINT "FeedSession_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReelImpression"
ADD CONSTRAINT "ReelImpression_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReelImpression"
ADD CONSTRAINT "ReelImpression_reelId_fkey"
FOREIGN KEY ("reelId") REFERENCES "Reel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReelImpression"
ADD CONSTRAINT "ReelImpression_feedSessionId_fkey"
FOREIGN KEY ("feedSessionId") REFERENCES "FeedSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReelInteraction"
ADD CONSTRAINT "ReelInteraction_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReelInteraction"
ADD CONSTRAINT "ReelInteraction_reelId_fkey"
FOREIGN KEY ("reelId") REFERENCES "Reel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReelWatchHistory"
ADD CONSTRAINT "ReelWatchHistory_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReelWatchHistory"
ADD CONSTRAINT "ReelWatchHistory_reelId_fkey"
FOREIGN KEY ("reelId") REFERENCES "Reel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserCountryInterest"
ADD CONSTRAINT "UserCountryInterest_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserCategoryInterest"
ADD CONSTRAINT "UserCategoryInterest_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserRegionInterest"
ADD CONSTRAINT "UserRegionInterest_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserTravelPreference"
ADD CONSTRAINT "UserTravelPreference_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedReel"
ADD CONSTRAINT "SavedReel_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedReel"
ADD CONSTRAINT "SavedReel_reelId_fkey"
FOREIGN KEY ("reelId") REFERENCES "Reel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedSessionItem"
ADD CONSTRAINT "FeedSessionItem_feedSessionId_fkey"
FOREIGN KEY ("feedSessionId") REFERENCES "FeedSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedSessionItem"
ADD CONSTRAINT "FeedSessionItem_reelId_fkey"
FOREIGN KEY ("reelId") REFERENCES "Reel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
