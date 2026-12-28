import { Decimal } from "@prisma/client/runtime/client";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "./prisma";

// Prisma's defaults (2s to connect, 5s to finish) are too tight for this many steps on a distant database
export const TRANSACTION_LIMITS = {maxWait: 10_000, timeout: 20_000};

// Play money every new account starts with, so visitors can try a transfer. No real money is involved.
export const DEMO_BALANCE = 10_000;

// Thrown only when a transfer was refused and no money moved. Any other error from
// executeTransfer (e.g. the connection dropping during commit) leaves the outcome unknown.
export class TransferError extends Error {
    name = "TransferError";
}

// Runs inside the caller's transaction, so other changes can succeed or fail together with the transfer
export async function moveMoney(tx: Prisma.TransactionClient, senderWalletId: number, receiverWalletId: number, amount: Decimal){
    if(senderWalletId === receiverWalletId)
        throw new TransferError("Sending to yourself is not allowed");
    if(amount.lte(0))
        throw new TransferError("Transfer amount needs to be more than 0");

    const [fromId, toId] = [senderWalletId, receiverWalletId].sort((a, b)=>a-b);

    await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id=${fromId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id=${toId} FOR UPDATE`;

    const sender = await tx.wallet.findUniqueOrThrow({where: {id: senderWalletId}});

    if(sender.balance.lt(amount))
        throw new TransferError("Insufficient balance");

    await tx.wallet.update({
        where: {id: senderWalletId},
        data: {
            balance: {
                decrement: amount
            }
        }
    });
    await tx.wallet.update({
        where: {id: receiverWalletId},
        data: {
            balance: {
                increment: amount
            }
        }
    });

    const transaction = await tx.transaction.create({
        data: {
            senderWalletId: senderWalletId,
            receiverWalletId: receiverWalletId,
            amount: amount
        }
    });

    const newBalance = await tx.wallet.findUniqueOrThrow({where: {id: senderWalletId}});

    return {balance: newBalance.balance, transactionId: transaction.id};
}

export async function executeTransfer(senderWalletId: number, receiverWalletId: number, amount: Decimal){
    const {balance} = await prisma.$transaction((tx)=> moveMoney(tx, senderWalletId, receiverWalletId, amount), TRANSACTION_LIMITS);
    return balance;
}
