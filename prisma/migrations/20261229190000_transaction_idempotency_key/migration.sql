-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_senderWalletId_idempotencyKey_key" ON "Transaction"("senderWalletId", "idempotencyKey");
