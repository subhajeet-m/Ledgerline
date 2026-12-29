import { z } from "zod";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "./prisma";
import { summaryQuerySchema, transactionsQuerySchema } from "./validation/transactions.schema";

// What a user can read about their own wallet. The API routes and the chat both use these, so a fix or an
// ownership check covers both. userId must come from the login, never from a request body or an AI.
// Each returns null if the user has no wallet.

const TOP_PEOPLE = 5;

// The database adds up exact decimals. toFixed keeps them as text, so no total passes through a floating point number.
// A sum over no rows is null.
const formatTotal = (sum: Prisma.Decimal | null)=> (sum??new Prisma.Decimal(0)).toFixed(2);

const findWallet = (userId: number)=> prisma.wallet.findUnique({where: {userId}});

export async function getBalance(userId: number){
    return (await findWallet(userId))?.balance??null;
}

export async function listTransactions(userId: number, filters: z.output<typeof transactionsQuerySchema>){
    const {cursor, limit, direction, counterparty, from, to} = filters;

    const wallet = await findWallet(userId);
    if(!wallet)
        return null;

    // The name is matched on the other side only, so searching for your own name doesn't return everything
    const otherWallet = counterparty? {user: {name: {contains: counterparty, mode: "insensitive" as const}}}: undefined;
    const sent = {senderWalletId: wallet.id, receiverWallet: otherWallet};
    const received = {receiverWalletId: wallet.id, senderWallet: otherWallet};

    const transactions = await prisma.transaction.findMany({
        where: {
            OR: direction==="sent"? [sent]: direction==="received"? [received]: [sent, received],
            id: {lt: cursor},
            createdAt: {gte: from, lt: to},
        },
        orderBy: {id: "desc"},
        take: limit,
        include: {
            senderWallet: { include: { user: { select: { name: true } } } },
            receiverWallet: { include: { user: { select: { name: true } } } },
        },
    });

    return {
        transactions: transactions.map((tx) => ({
            id: tx.id,
            // Saves API clients from having to know the user's own wallet ID
            direction: tx.senderWalletId===wallet.id? "sent" as const: "received" as const,
            senderWalletId: tx.senderWalletId,
            receiverWalletId: tx.receiverWalletId,
            amount: tx.amount.toString(),
            createdAt: tx.createdAt.toISOString(),
            senderName: tx.senderWallet.user.name,
            receiverName: tx.receiverWallet.user.name,
        })),
        nextCursor: transactions.length === limit? transactions[transactions.length-1].id : null,
    };
}

export async function summarizeTransactions(userId: number, {from, to}: z.output<typeof summaryQuerySchema>){
    const wallet = await findWallet(userId);
    if(!wallet)
        return null;

    const createdAt = {gte: from, lt: to};
    // Grouped by wallet, because two people can have the same name. Runs in the transaction below, not here.
    const topPaidQuery = prisma.transaction.groupBy({
        by: ["receiverWalletId"],
        where: {senderWalletId: wallet.id, createdAt},
        _sum: {amount: true},
        _count: {_all: true},
        orderBy: [{_sum: {amount: "desc"}}, {receiverWalletId: "asc"}],
        take: TOP_PEOPLE,
    });
    // One snapshot for all three, so a transfer made in between can't make the totals disagree
    const [sent, received, topPaid] = await prisma.$transaction([
        prisma.transaction.aggregate({
            where: {senderWalletId: wallet.id, createdAt},
            _sum: {amount: true},
            _count: {_all: true},
        }),
        prisma.transaction.aggregate({
            where: {receiverWalletId: wallet.id, createdAt},
            _sum: {amount: true},
            _count: {_all: true},
        }),
        topPaidQuery,
    ], {isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead});

    const people = topPaid.length===0? []: await prisma.wallet.findMany({
        where: {
            id: {in: topPaid.map((person)=> person.receiverWalletId)},
        },
        select: {
            id: true,
            user: {select: {name: true}},
        },
    });
    const names = new Map(people.map((person)=> [person.id, person.user.name]));

    return {
        sent: {total: formatTotal(sent._sum.amount), count: sent._count._all},
        received: {total: formatTotal(received._sum.amount), count: received._count._all},
        topPaid: topPaid.map((person)=>({
            walletId: person.receiverWalletId,
            name: names.get(person.receiverWalletId)??"",
            total: formatTotal(person._sum.amount),
            count: person._count._all,
        })),
    };
}
