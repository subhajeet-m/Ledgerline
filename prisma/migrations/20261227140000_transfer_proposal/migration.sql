-- CreateEnum
CREATE TYPE "TransferProposalStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateTable
CREATE TABLE "TransferProposal" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "apiTokenId" INTEGER NOT NULL,
    "receiverWalletId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "status" "TransferProposalStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(6),
    "transactionId" INTEGER,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransferProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TransferProposal_transactionId_key" ON "TransferProposal"("transactionId");

-- CreateIndex
CREATE INDEX "TransferProposal_userId_status_idx" ON "TransferProposal"("userId", "status");

-- AddForeignKey
ALTER TABLE "TransferProposal" ADD CONSTRAINT "TransferProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferProposal" ADD CONSTRAINT "TransferProposal_apiTokenId_fkey" FOREIGN KEY ("apiTokenId") REFERENCES "ApiToken"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferProposal" ADD CONSTRAINT "TransferProposal_receiverWalletId_fkey" FOREIGN KEY ("receiverWalletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferProposal" ADD CONSTRAINT "TransferProposal_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

