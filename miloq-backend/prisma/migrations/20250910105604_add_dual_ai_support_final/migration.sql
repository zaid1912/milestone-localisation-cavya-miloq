/*
  Warnings:

  - A unique constraint covering the columns `[title,userId]` on the table `projects` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `clientName` to the `projects` table without a default value. This is not possible if the table is not empty.
  - Added the required column `creator` to the `projects` table without a default value. This is not possible if the table is not empty.
  - Added the required column `domain` to the `projects` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sourceLanguage` to the `projects` table without a default value. This is not possible if the table is not empty.
  - Added the required column `targetLanguage` to the `projects` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "public"."ProjectStatus" AS ENUM ('draft', 'inProgress', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "public"."AIProvider" AS ENUM ('claude', 'gemini');

-- CreateEnum
CREATE TYPE "public"."SegmentStatus" AS ENUM ('YES', 'NO', 'SKIPPED', 'NOT_SURE');

-- AlterTable
ALTER TABLE "public"."projects" ADD COLUMN     "clientName" TEXT NOT NULL,
ADD COLUMN     "creator" TEXT NOT NULL,
ADD COLUMN     "domain" TEXT NOT NULL,
ADD COLUMN     "progress" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sourceLanguage" TEXT NOT NULL,
ADD COLUMN     "status" "public"."ProjectStatus" NOT NULL DEFAULT 'draft',
ADD COLUMN     "targetLanguage" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "public"."qa_analyses" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "aiProvider" TEXT NOT NULL DEFAULT 'dual',
    "styleGuide" TEXT,
    "toneInstruction" TEXT,
    "status" TEXT NOT NULL DEFAULT 'processing',
    "totalSegments" INTEGER NOT NULL,
    "confirmedSegments" INTEGER NOT NULL DEFAULT 0,
    "issuesFound" INTEGER NOT NULL DEFAULT 0,
    "notSureCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qa_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."segment_results" (
    "id" TEXT NOT NULL,
    "qaAnalysisId" TEXT NOT NULL,
    "segmentId" TEXT NOT NULL,
    "sourceText" TEXT NOT NULL,
    "targetText" TEXT NOT NULL,
    "result" "public"."SegmentStatus" NOT NULL,
    "reasons" TEXT,
    "suggestedFix" TEXT,
    "claudeResult" JSONB,
    "geminiResult" JSONB,
    "isConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "segment_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "segment_results_qaAnalysisId_segmentId_key" ON "public"."segment_results"("qaAnalysisId", "segmentId");

-- CreateIndex
CREATE UNIQUE INDEX "projects_title_userId_key" ON "public"."projects"("title", "userId");

-- AddForeignKey
ALTER TABLE "public"."qa_analyses" ADD CONSTRAINT "qa_analyses_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "public"."projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."qa_analyses" ADD CONSTRAINT "qa_analyses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."segment_results" ADD CONSTRAINT "segment_results_qaAnalysisId_fkey" FOREIGN KEY ("qaAnalysisId") REFERENCES "public"."qa_analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
