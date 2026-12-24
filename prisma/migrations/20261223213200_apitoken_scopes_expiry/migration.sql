-- Written by hand so "label" is renamed instead of dropped and re-created.

-- RenameColumn
ALTER TABLE "ApiToken" RENAME COLUMN "label" TO "name";

-- AlterTable
-- "prefix" and "expiresAt" are required with no default, so this fails safely if any token already exists.
ALTER TABLE "ApiToken" ADD COLUMN "prefix" TEXT NOT NULL,
ADD COLUMN "scopes" TEXT[],
ADD COLUMN "expiresAt" TIMESTAMPTZ(6) NOT NULL;

-- DropForeignKey
ALTER TABLE "ApiToken" DROP CONSTRAINT "ApiToken_userId_fkey";

-- AddForeignKey
ALTER TABLE "ApiToken" ADD CONSTRAINT "ApiToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
