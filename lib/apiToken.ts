import crypto from "crypto";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "./prisma";

const TOKEN_PREFIX = "llp_";
const TOKEN_BYTES = 32;
const TOKEN_LENGTH = TOKEN_PREFIX.length+Math.ceil(TOKEN_BYTES*4/3);
const STALE_MS = 60_000;
const TOKEN_TTL_MS = 30*24*60*60*1000;
// Stored and listed so users can tell their tokens apart. Too short to help anyone guess the rest.
const DISPLAY_PREFIX_LENGTH = 8;
export const MAX_ACTIVE_TOKENS = 10;
// Revoking may have to wait for an approval that is moving money, so Prisma's defaults (2s and 5s) are too tight
const TRANSACTION_LIMITS = {maxWait: 10_000, timeout: 20_000};

// Same hashing as hashRefreshToken in lib/auth.ts, kept separate on purpose
export function hashApiToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateApiToken(): {token: string, tokenHash: string}{
    const token = TOKEN_PREFIX+crypto.randomBytes(TOKEN_BYTES).toString("base64url");
    const tokenHash = hashApiToken(token);
    return {token, tokenHash};
}

export function extractBearerToken(header: string | null): string | null{
    if(header!=null){
        const match = /^Bearer\s+(\S+)$/i.exec(header);
        return match?.[1]??null;
    }
    return null;
}

export async function resolveApiToken(raw: string): Promise<{userId: number; tokenId: number; scopes: string[]} | null>{
    if(!raw.startsWith(TOKEN_PREFIX) || raw.length!==TOKEN_LENGTH)
        return null;

    const row = await prisma.apiToken.findUnique({
        where: {
            tokenHash: hashApiToken(raw),
        },
    });
    if(!row || row.revokedAt!=null || row.expiresAt.getTime()<=Date.now())
        return null;

    if(!row.lastUsedAt || Date.now()-row.lastUsedAt.getTime()>STALE_MS){
        try{
            await prisma.apiToken.update({
                where: {
                    id: row.id,
                },
                data: {
                    lastUsedAt: new Date(),
                },
            });
        }
        catch(err){
            console.error("lastUsedAt update failed", err);
        }
    }

    return {userId: row.userId, tokenId: row.id, scopes: row.scopes};
}

export function getApiTokenStatus(token: {revokedAt: Date | null; expiresAt: Date}): "active" | "expired" | "revoked"{
    if(token.revokedAt)
        return "revoked";
    return token.expiresAt.getTime()<=Date.now()? "expired": "active";
}

// Checks that the token still works, and makes a revoke wait until this transaction ends.
// Lock the token before any of its proposals: revokeApiToken uses the same order, so the two can't deadlock.
export async function lockActiveApiToken(tx: Prisma.TransactionClient, tokenId: number): Promise<boolean>{
    const [token] = await tx.$queryRaw<{revokedAt: Date | null; expiresAt: Date}[]>`
        SELECT "revokedAt", "expiresAt" FROM "ApiToken" WHERE id=${tokenId} FOR SHARE`;
    return token!==undefined && getApiTokenStatus(token)==="active";
}

// Active means the token still works: not revoked and not expired
export async function countActiveApiTokens(userId: number): Promise<number>{
    return prisma.apiToken.count({
        where: {
            userId,
            revokedAt: null,
            expiresAt: {gt: new Date()},
        },
    });
}

export async function createApiToken(userId: number, name: string, {canPropose = false} = {}){
    const {token, tokenHash} = generateApiToken();
    // select keeps tokenHash out of the return value; the raw token is added after, so it only exists here
    const row = await prisma.apiToken.create({
        data: {
            userId,
            name,
            prefix: token.slice(0, DISPLAY_PREFIX_LENGTH),
            tokenHash,
            // "transfer" is deliberately never issued: a token can ask for a transfer, but only the user can approve it
            scopes: canPropose? ["read", "propose"]: ["read"],
            expiresAt: new Date(Date.now()+TOKEN_TTL_MS),
        },
        select: {
            id: true,
            name: true,
            prefix: true,
            scopes: true,
            expiresAt: true,
            createdAt: true,
        },
    });
    return {...row, token};
}

export async function listApiTokens(userId: number){
    return prisma.apiToken.findMany({
        where: {
            userId,
        },
        orderBy: {
            createdAt: "desc",
        },
        select: {
            id: true,
            name: true,
            prefix: true,
            scopes: true,
            expiresAt: true,
            createdAt: true,
            lastUsedAt: true,
            revokedAt: true,
        },
    });
}

// userId in the where clause is the authorization check: a user can only revoke their own tokens.
// false covers "not yours", "doesn't exist" and "already revoked" alike, so the route can answer 404 for all three.
// Transfers the token asked for are cancelled in the same transaction, so none can be approved afterwards.
export async function revokeApiToken(userId: number, tokenId: number): Promise<boolean>{
    return prisma.$transaction(async (tx)=>{
        const now = new Date();
        const {count} = await tx.apiToken.updateMany({
            where: {
                id: tokenId,
                userId,
                revokedAt: null,
            },
            data: {
                revokedAt: now,
            },
        });
        if(count===0)
            return false;

        await tx.transferProposal.updateMany({
            where: {
                apiTokenId: tokenId,
                status: "PENDING",
                expiresAt: {gt: now},
            },
            data: {
                status: "CANCELLED",
                resolvedAt: now,
            },
        });
        return true;
    }, TRANSACTION_LIMITS);
}