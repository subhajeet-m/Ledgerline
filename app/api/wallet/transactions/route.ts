import { getSession, requireScope } from "@/lib/session";
import { transactionsQuerySchema } from "@/lib/validation/transactions.schema";
import { listTransactions } from "@/lib/walletQueries";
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

    const found = await listTransactions(session.userId, validation.data);
    if(!found)
        return NextResponse.json({error: "Wallet doesn't exist for user"}, {status: 500});

    return NextResponse.json(found);
}
