-- CreateTable
CREATE TABLE "clients" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "company" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- Add clientId to projects table (nullable first for migration)
ALTER TABLE "projects" ADD COLUMN "clientId" TEXT;

-- Create a default client for existing projects that have clientName
INSERT INTO "clients" ("id", "userId", "name", "createdAt", "updatedAt")
SELECT 
    gen_random_uuid()::text,
    p."userId",
    p."clientName",
    NOW(),
    NOW()
FROM "projects" p
WHERE p."clientName" IS NOT NULL
GROUP BY p."userId", p."clientName";

-- Update projects to reference the new client records
UPDATE "projects" p
SET "clientId" = c."id"
FROM "clients" c
WHERE c."userId" = p."userId" AND c."name" = p."clientName";

-- Make clientId NOT NULL after migration
ALTER TABLE "projects" ALTER COLUMN "clientId" SET NOT NULL;

-- Remove old clientName column
ALTER TABLE "projects" DROP COLUMN "clientName";

-- CreateIndex
CREATE UNIQUE INDEX "clients_name_userId_key" ON "clients"("name", "userId");

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;