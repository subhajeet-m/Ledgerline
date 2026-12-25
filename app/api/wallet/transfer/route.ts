import { claimIdempotencyKey, releaseIdempotencyKey } from "@/lib/idempotency";
import { prisma } from "@/lib/prisma";
import { transferLimiter } from "@/lib/ratelimit";
import { getSession, requireScope } from "@/lib/session";
import { transferSchema } from "@/lib/validation/transfer.server.schema";
import { executeTransfer, TransferError } from "@/lib/wallet";
import { ApiErrorResponse } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import z from "zod";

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
    const claimKey = `transfer:${session.userId}:${idempotencyKey}`;

    // Only for failures after this request has claimed the key. Before that, the key may belong
    // to an earlier request that already moved money, and releasing it would let a retry pay twice.
    const releaseAndFail = async (error: string, status: number)=>{
        await releaseIdempotencyKey(claimKey);
        return NextResponse.json({error}, {status});
    }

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

    const keyClaimed = await claimIdempotencyKey(claimKey);
    if(!keyClaimed)
        return NextResponse.json({error: "Duplicate request"}, {status: 409});

    const recipient = await prisma.user.findUnique({
        where: {
            email:validation.data.recipientMail,
        },
        include: {
            wallet: true,
        },
    });
    if(!recipient || !recipient.wallet)
        return await releaseAndFail("No account found for this email", 404);
    const sender = await prisma.user.findUnique({
        where: {
            id: session.userId,
        },
        include: {
            wallet: true,
        },
    });
    if(!sender || !sender.wallet)
        return await releaseAndFail("Wallet doesn't exist for user", 404);
    if(sender.id === recipient.id)
        return await releaseAndFail("Self transfer is not allowed", 400);

    let transfer;
    try{
        transfer = await executeTransfer(sender.wallet.id, recipient.wallet.id, validation.data.amount);
    }
    catch(err){
        if(err instanceof TransferError)
            return await releaseAndFail(err.message, 400);

        // Outcome unknown: the money may have moved, so the key stays claimed to block a retry.
        console.error("Transfer failed unexpectedly", err);
        return NextResponse.json({
            error: "We couldn't confirm this transfer. Check your transactions before trying again."
        }, {status: 500});
    }

    return NextResponse.json({success: transfer}, {status: 200});
}