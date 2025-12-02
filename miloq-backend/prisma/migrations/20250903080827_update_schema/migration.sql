/*
  Warnings:

  - You are about to drop the column `description` on the `files` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "public"."ProjectStatus" AS ENUM ('draft', 'processing', 'completed', 'archived');

-- CreateEnum
CREATE TYPE "public"."JobStatus" AS ENUM ('queued', 'active', 'completed', 'failed', 'cancelled');

-- AlterEnum
ALTER TYPE "public"."FileType" ADD VALUE 'intermediate';

-- AlterTable
ALTER TABLE "public"."files" DROP COLUMN "description",
ADD COLUMN     "metadata" JSONB;

-- AlterTable
ALTER TABLE "public"."projects" ADD COLUMN     "pipelineConfig" JSONB,
ADD COLUMN     "status" "public"."ProjectStatus" NOT NULL DEFAULT 'draft';

-- CreateTable
CREATE TABLE "public"."ai_jobs" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "public"."JobStatus" NOT NULL DEFAULT 'queued',
    "prompt" TEXT NOT NULL,
    "aiProvider" TEXT NOT NULL,
    "options" JSONB,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "resultFileId" TEXT,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_jobs_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "public"."ai_jobs" ADD CONSTRAINT "ai_jobs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "public"."projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ai_jobs" ADD CONSTRAINT "ai_jobs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ai_jobs" ADD CONSTRAINT "ai_jobs_resultFileId_fkey" FOREIGN KEY ("resultFileId") REFERENCES "public"."files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
