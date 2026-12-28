import { countActiveApiTokens, createApiToken, listApiTokens, MAX_ACTIVE_TOKENS } from "@/lib/apiToken";
import { getCookieSession } from "@/lib/session";
import { createTokenSchema } from "@/lib/validation/token.schema";
import { ApiErrorResponse } from "@/types";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export async function GET(){
    // Cookie only: tokens can't be used to look up other tokens
    const session = await getCookieSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});

    return NextResponse.json({tokens: await listApiTokens(session.userId)});
}

export async function POST(req: NextRequest){
    // Cookie only: a leaked token must not be able to create more tokens
    const session = await getCookieSession();
    if(!session)
        return NextResponse.json({error: "Unauthorized session"}, {status: 401});

    let body;
    try{
        body = await req.json();
    }
    catch{
        return NextResponse.json({error: "Invalid request body"}, {status: 400});
    }

    const validation = createTokenSchema.safeParse(body);
    if(!validation.success){
        const flattenedError = z.flattenError(validation.error);
        return NextResponse.json<ApiErrorResponse>({
            error: "Please enter valid details",
            fieldErrors: flattenedError.fieldErrors
        }, {status: 400});
    }

    // Soft limit: two requests at the same moment could both pass this check, which is harmless here
    if(await countActiveApiTokens(session.userId)>=MAX_ACTIVE_TOKENS)
        return NextResponse.json({error: `You have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.`}, {status: 409});

    const created = await createApiToken(session.userId, validation.data.name, {canPropose: validation.data.canPropose});

    // no-store: this response carries the raw token, which is shown once and must never be cached
    return NextResponse.json(created, {status: 201, headers: {"Cache-Control": "no-store"}});
}
