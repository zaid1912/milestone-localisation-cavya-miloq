/*
  Warnings:

  - The values [translation,intermediate] on the enum `FileType` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `metadata` on the `files` table. All the data in the column will be lost.
  - You are about to drop the column `pipelineConfig` on the `projects` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `projects` table. All the data in the column will be lost.
  - You are about to drop the `ai_jobs` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `fileName` to the `files` table without a default value. This is not possible if the table is not empty.
  - Added the required column `fileSize` to the `files` table without a default value. This is not possible if the table is not empty.
  - Added the required column `mimeType` to the `files` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "public"."FileType_new" AS ENUM ('xliff', 'termList', 'styleGuide', 'result');
ALTER TABLE "public"."files" ALTER COLUMN "type" TYPE "public"."FileType_new" USING ("type"::text::"public"."FileType_new");
ALTER TYPE "public"."FileType" RENAME TO "FileType_old";
ALTER TYPE "public"."FileType_new" RENAME TO "FileType";
DROP TYPE "public"."FileType_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "public"."ai_jobs" DROP CONSTRAINT "ai_jobs_projectId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ai_jobs" DROP CONSTRAINT "ai_jobs_resultFileId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ai_jobs" DROP CONSTRAINT "ai_jobs_userId_fkey";

-- AlterTable
ALTER TABLE "public"."files" DROP COLUMN "metadata",
ADD COLUMN     "fileName" TEXT NOT NULL,
ADD COLUMN     "fileSize" INTEGER NOT NULL,
ADD COLUMN     "mimeType" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "public"."projects" DROP COLUMN "pipelineConfig",
DROP COLUMN "status";

-- DropTable
DROP TABLE "public"."ai_jobs";

-- DropEnum
DROP TYPE "public"."JobStatus";

-- DropEnum
DROP TYPE "public"."ProjectStatus";
