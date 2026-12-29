import { getSession, requireScope } from "@/lib/session";
import { getBalance } from "@/lib/walletQueries";
import { NextResponse } from "next/server";

export async function GET(){
    const session = await getSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized"}, {status: 401});
    const denied = requireScope(session, "read");
    if(denied)
        return denied;

    const balance = await getBalance(session.userId);
    if(balance===null)
        return NextResponse.json({error: "Wallet doesn't exist for user"}, {status: 500});

    return NextResponse.json({balance});
}
