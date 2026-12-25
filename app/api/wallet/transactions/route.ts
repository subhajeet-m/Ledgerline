import { prisma } from "@/lib/prisma";
import { getSession, requireScope } from "@/lib/session";
import { transactionsQuerySchema } from "@/lib/validation/transactions.schema";
import { ApiErrorResponse } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export async function GET(req: NextRequest){
    const session = await getSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});
    const denied = requireScope(session, "read");
    if(denied)
        return denied;

    const validation = transactionsQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if(!validation.success){
        const flattenedError = z.flattenError(validation.error);
        return NextResponse.json<ApiErrorResponse>({
            error: "Please use valid filters",
            fieldErrors: flattenedError.fieldErrors
        }, {status: 400});
    }
    const {cursor, limit, direction, counterparty, from, to} = validation.data;

    const wallet = await prisma.wallet.findUnique({
        where: {
            userId: session.userId,
        },
    });
    if(!wallet)
        return NextResponse.json({error: "Wallet doesn't exist for user"}, {status: 500});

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

    const serialized = transactions.map((tx) => ({
        id: tx.id,
        // Saves API clients from having to know the user's own wallet ID
        direction: tx.senderWalletId===wallet.id? "sent": "received",
        senderWalletId: tx.senderWalletId,
        receiverWalletId: tx.receiverWalletId,
        amount: tx.amount.toString(),
        createdAt: tx.createdAt.toISOString(),
        senderName: tx.senderWallet.user.name,
        receiverName: tx.receiverWallet.user.name,
    }));

    const nextCursor = transactions.length === limit? transactions[transactions.length-1].id : null;

    return NextResponse.json({transactions: serialized, nextCursor});
}