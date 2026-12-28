import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession, requireScope } from "@/lib/session";
import { summaryQuerySchema } from "@/lib/validation/transactions.schema";
import { ApiErrorResponse } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const TOP_PEOPLE = 5;

// The database adds up exact decimals. toFixed keeps them as text, so no total passes through a floating point number.
// A sum over no rows is null.
const formatTotal = (sum: Prisma.Decimal | null)=> (sum??new Prisma.Decimal(0)).toFixed(2);

export async function GET(req: NextRequest){
    const session = await getSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});
    const denied = requireScope(session, "read");
    if(denied)
        return denied;

    const validation = summaryQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if(!validation.success){
        const flattenedError = z.flattenError(validation.error);
        return NextResponse.json<ApiErrorResponse>({
            error: "Please use a valid period",
            fieldErrors: flattenedError.fieldErrors
        }, {status: 400});
    }
    const {from, to} = validation.data;

    const wallet = await prisma.wallet.findUnique({
        where: {
            userId: session.userId,
        },
    });
    if(!wallet)
        return NextResponse.json({error: "Wallet doesn't exist for user"}, {status: 500});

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

    return NextResponse.json({
        sent: {total: formatTotal(sent._sum.amount), count: sent._count._all},
        received: {total: formatTotal(received._sum.amount), count: received._count._all},
        topPaid: topPaid.map((person)=>({
            walletId: person.receiverWalletId,
            name: names.get(person.receiverWalletId)??"",
            total: formatTotal(person._sum.amount),
            count: person._count._all,
        })),
    });
}
