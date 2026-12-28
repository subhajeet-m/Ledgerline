import { proposalLimiter } from "@/lib/ratelimit";
import { getSession, requireScope } from "@/lib/session";
import { createProposal, ProposalError } from "@/lib/transferProposal";
import { createProposalSchema } from "@/lib/validation/proposal.schema";
import { ApiErrorResponse } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

// Drafts a transfer for the user to approve on the website. Never moves money.
export async function POST(req: NextRequest){
    const session = await getSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});
    const denied = requireScope(session, "propose");
    if(denied)
        return denied;
    // Every request shows which token made it. Website users can transfer directly instead.
    if(session.via!=="token")
        return NextResponse.json({error: "Only an API token can request a transfer"}, {status: 403});

    // Also slows down a token that tries many names to see who has an account
    const {success} = await proposalLimiter.limit(String(session.userId));
    if(!success)
        return NextResponse.json({error: "Too many transfer requests. Please try again after some time"}, {status: 429});

    let body;
    try{
        body = await req.json();
    }
    catch{
        return NextResponse.json({error: "Invalid request body"}, {status: 400});
    }
    const validation = createProposalSchema.safeParse(body);
    if(!validation.success){
        const flattenedError = z.flattenError(validation.error);
        return NextResponse.json<ApiErrorResponse>({
            error: "Please enter valid details",
            fieldErrors: flattenedError.fieldErrors
        }, {status: 400});
    }

    try{
        const proposal = await createProposal(session, validation.data);
        return NextResponse.json({
            id: proposal.id,
            status: "pending",
            recipientName: proposal.recipientName,
            recipientWalletId: proposal.receiverWalletId,
            amount: proposal.amount.toFixed(2),
            note: proposal.note,
            expiresAt: proposal.expiresAt.toISOString(),
        }, {status: 201});
    }
    catch(err){
        if(err instanceof ProposalError)
            return NextResponse.json({error: err.message, matches: err.matches}, {status: err.status});
        throw err;
    }
}
