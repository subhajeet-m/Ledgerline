import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { extractBearerToken, resolveApiToken } from "./apiToken";
import { verifyAccessToken } from "./auth";

// Tokens are only ever issued "read" and "propose". "transfer" moves money, so only website logins have it.
export type Scope = "read" | "propose" | "transfer";

export type CookieSession = {via: "cookie"; userId: number};
export type TokenSession = {via: "token"; userId: number; tokenId: number; scopes: string[]};
export type Session = CookieSession | TokenSession;

// Website login only. Use this where an API token must never work, such as managing API tokens.
export async function getCookieSession(): Promise<CookieSession | null>{
    const accessToken = (await cookies()).get("accessToken")?.value;
    if(!accessToken)
        return null;

    try{
        const {userId} = verifyAccessToken(accessToken) as {userId: number};
        return {via: "cookie", userId};
    }
    catch{
        return null;
    }
}

// The only place that knows what a bearer token is, so OAuth could replace API tokens here later.
async function getTokenSession(authorization: string): Promise<TokenSession | null>{
    const raw = extractBearerToken(authorization);
    if(!raw)
        return null;

    const token = await resolveApiToken(raw);
    return token? {via: "token", ...token}: null;
}

// Accepts an API token or a website login. API routes that use this must also call requireScope.
export async function getSession(): Promise<Session | null>{
    // Any Authorization header decides the login on its own. Falling back to the cookie would hide
    // a bad token and give the request the cookie's full access instead.
    const authorization = (await headers()).get("authorization");
    if(authorization!==null)
        return getTokenSession(authorization);

    return getCookieSession();
}

// Returns the 403 to send back, or null if the session may continue. Website logins have full access.
export function requireScope(session: Session, scope: Scope): NextResponse | null{
    if(session.via==="cookie" || session.scopes.includes(scope))
        return null;

    return NextResponse.json({error: `This token doesn't have the "${scope}" permission`}, {
        status: 403,
        headers: {"WWW-Authenticate": `Bearer error="insufficient_scope", scope="${scope}"`},
    });
}
