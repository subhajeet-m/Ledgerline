import { transferLimiter } from "@/lib/ratelimit";
import { getCookieSession } from "@/lib/session";
import { approveProposal, ProposalError } from "@/lib/transferProposal";
import { idParamSchema } from "@/lib/validation/id.schema";
import { TransferError } from "@/lib/wallet";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest, {params}: {params: Promise<{id: string}>}){
    // Cookie only: a token must never be able to approve what it proposed.
    // An Authorization header is refused even next to a valid cookie, the same as in getSession.
    const session = req.headers.has("authorization")? null: await getCookieSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});

    const id = idParamSchema.safeParse((await params).id);
    if(!id.success)
        return NextResponse.json({error: "Transfer request not found"}, {status: 404});

    const {success} = await transferLimiter.limit(String(session.userId));
    if(!success)
        return NextResponse.json({error: "Too many transfer attempts. Please try again after some time"}, {status: 429});

    try{
        return NextResponse.json({balance: await approveProposal(session.userId, id.data)});
    }
    catch(err){
        if(err instanceof ProposalError)
            return NextResponse.json({error: err.message}, {status: err.status});
        if(err instanceof TransferError)
            return NextResponse.json({error: err.message}, {status: 400});

        // The money may have moved. Trying again is safe, because an approved request can't be approved twice.
        console.error("Approving a transfer request failed unexpectedly", err);
        return NextResponse.json({
            error: "We couldn't confirm this transfer. You can safely approve it again: it can't be paid twice."
        }, {status: 500});
    }
}
