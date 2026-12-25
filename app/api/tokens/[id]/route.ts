import { revokeApiToken } from "@/lib/apiToken";
import { getCookieSession } from "@/lib/session";
import { tokenIdSchema } from "@/lib/validation/token.schema";
import { NextRequest, NextResponse } from "next/server";

export async function DELETE(_req: NextRequest, {params}: {params: Promise<{id: string}>}){
    // Cookie only: a leaked token must not be able to revoke the user's other tokens
    const session = await getCookieSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});

    // One answer for an invalid ID, someone else's token, a missing one and an already revoked one,
    // so the response never reveals which IDs exist.
    const id = tokenIdSchema.safeParse((await params).id);
    if(!id.success || !await revokeApiToken(session.userId, id.data))
        return NextResponse.json({error: "Token not found"}, {status: 404});

    return new NextResponse(null, {status: 204});
}
