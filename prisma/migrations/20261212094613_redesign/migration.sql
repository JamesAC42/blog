-- AlterTable
ALTER TABLE "BlogPost" ADD COLUMN     "category" TEXT,
ADD COLUMN     "draft" JSONB,
ADD COLUMN     "draftUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "readingMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "series" TEXT,
ADD COLUMN     "seriesIndex" INTEGER,
ADD COLUMN     "showOnHome" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "wordCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PostRevision" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "markdown" TEXT NOT NULL,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "alt" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostRevision_postId_createdAt_idx" ON "PostRevision"("postId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_key_key" ON "MediaAsset"("key");

-- CreateIndex
CREATE INDEX "MediaAsset_createdAt_idx" ON "MediaAsset"("createdAt");

-- CreateIndex
CREATE INDEX "BlogPost_category_idx" ON "BlogPost"("category");

-- CreateIndex
CREATE INDEX "BlogPost_series_idx" ON "BlogPost"("series");

-- AddForeignKey
ALTER TABLE "PostRevision" ADD CONSTRAINT "PostRevision_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The redesigned site launches with no content. Posts that were live on the
-- previous site go back to drafts: nothing is deleted, and publishedAt keeps
-- each post's original date, so it can be published again from the admin as is.
--
-- Their ids are written down first, so this step can be undone exactly:
--   UPDATE "BlogPost" SET "status" = 'PUBLISHED' WHERE "id" IN (
--     SELECT jsonb_array_elements_text("value") FROM "SettingsKV" WHERE "key" = 'v2.launch.was-published');
INSERT INTO "SettingsKV" ("key", "value", "updatedAt")
SELECT 'v2.launch.was-published', COALESCE(jsonb_agg("id"), '[]'::jsonb), CURRENT_TIMESTAMP
FROM "BlogPost" WHERE "status" = 'PUBLISHED'
ON CONFLICT ("key") DO NOTHING;

UPDATE "BlogPost" SET "status" = 'DRAFT' WHERE "status" = 'PUBLISHED';
