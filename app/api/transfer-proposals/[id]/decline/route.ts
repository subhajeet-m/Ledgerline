import { getCookieSession } from "@/lib/session";
import { declineProposal, ProposalError } from "@/lib/transferProposal";
import { idParamSchema } from "@/lib/validation/id.schema";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest, {params}: {params: Promise<{id: string}>}){
    // Cookie only, like approving: the user decides, not the token
    const session = req.headers.has("authorization")? null: await getCookieSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});

    const id = idParamSchema.safeParse((await params).id);
    if(!id.success)
        return NextResponse.json({error: "Transfer request not found"}, {status: 404});

    try{
        await declineProposal(session.userId, id.data);
        return new NextResponse(null, {status: 204});
    }
    catch(err){
        if(err instanceof ProposalError)
            return NextResponse.json({error: err.message}, {status: err.status});
        throw err;
    }
}
