import { prisma } from "@/lib/prisma";
import { transferLimiter } from "@/lib/ratelimit";
import { getSession, requireScope } from "@/lib/session";
import { transferSchema } from "@/lib/validation/transfer.server.schema";
import { executeTransfer, IdempotencyKeyReusedError, TransferError } from "@/lib/wallet";
import { ApiErrorResponse } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import z from "zod";

// Room for any ordinary key. It is stored with the payment, so it can't be endless.
const MAX_KEY_LENGTH = 255;

export async function POST(req: NextRequest){
    const session = await getSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});
    const denied = requireScope(session, "transfer");
    if(denied)
        return denied;

    const idempotencyKey = req.headers.get("Idempotency-key");
    if(!idempotencyKey)
        return NextResponse.json({error: "Missing idempotency-key header"}, {status: 400});
    if(idempotencyKey.length>MAX_KEY_LENGTH)
        return NextResponse.json({error: "The idempotency-key header is too long"}, {status: 400});

    const {success} = await transferLimiter.limit(String(session.userId));
    if(!success)
        return NextResponse.json({error: "Too many transfer attempts. Please try again after some time"}, {status: 429});

    const body = await req.json();
    const validation = transferSchema.safeParse(body);
    if(!validation.success){
        const flattenedError = z.flattenError(validation.error);
        return NextResponse.json<ApiErrorResponse>({
            error: "Please enter valid details",
            fieldErrors: flattenedError.fieldErrors
        }, {status: 400});
    }

    const recipient = await prisma.user.findUnique({
        where: {
            email:validation.data.recipientMail,
        },
        include: {
            wallet: true,
        },
    });
    if(!recipient || !recipient.wallet)
        return NextResponse.json({error: "No account found for this email"}, {status: 404});
    const sender = await prisma.user.findUnique({
        where: {
            id: session.userId,
        },
        include: {
            wallet: true,
        },
    });
    if(!sender || !sender.wallet)
        return NextResponse.json({error: "Wallet doesn't exist for user"}, {status: 404});
    if(sender.id === recipient.id)
        return NextResponse.json({error: "Self transfer is not allowed"}, {status: 400});

    let transfer;
    try{
        transfer = await executeTransfer(sender.wallet.id, recipient.wallet.id, validation.data.amount, idempotencyKey);
    }
    catch(err){
        if(err instanceof IdempotencyKeyReusedError)
            return NextResponse.json({error: err.message}, {status: 422});
        if(err instanceof TransferError)
            return NextResponse.json({error: err.message}, {status: 400});

        // Outcome unknown: the money may have moved. Repeating the request with the same key is still safe.
        console.error("Transfer failed unexpectedly", err);
        return NextResponse.json({
            error: "We couldn't confirm this transfer. Check your transactions before trying again."
        }, {status: 500});
    }

    return NextResponse.json({success: transfer.balance, transactionId: transfer.transactionId}, {status: 200});
}