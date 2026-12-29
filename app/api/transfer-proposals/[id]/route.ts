import { getCookieSession } from "@/lib/session";
import { getProposalStatus } from "@/lib/transferProposal";
import { idParamSchema } from "@/lib/validation/id.schema";
import { NextRequest, NextResponse } from "next/server";

// Lets the chat's card show what became of its request
export async function GET(req: NextRequest, {params}: {params: Promise<{id: string}>}){
    // Cookie only, so a token can't find out whether the user approved
    const session = req.headers.has("authorization")? null: await getCookieSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});

    const id = idParamSchema.safeParse((await params).id);
    const status = id.success? await getProposalStatus(session.userId, id.data): null;
    if(!status)
        return NextResponse.json({error: "Transfer request not found"}, {status: 404});
    return NextResponse.json({status});
}
