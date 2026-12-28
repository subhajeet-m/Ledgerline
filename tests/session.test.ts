import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The database, Redis and Next's request store are faked. Session, token and JWT code is real.
const mocks = vi.hoisted(() => ({
    request: { headers: new Headers(), cookies: new Map<string, string>() },
    apiToken: { count: vi.fn(), create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    findWallet: vi.fn(),
    findTransactions: vi.fn(),
    findUser: vi.fn(),
    transaction: vi.fn(),
    cancelProposals: vi.fn(),
    limit: vi.fn(),
    redisSet: vi.fn(),
}));

vi.mock("next/headers", () => ({
    headers: async () => mocks.request.headers,
    cookies: async () => ({
        get: (name: string) => {
            const value = mocks.request.cookies.get(name);
            return value === undefined ? undefined : { name, value };
        },
    }),
}));
vi.mock("@/lib/prisma", () => ({
    prisma: {
        apiToken: mocks.apiToken,
        wallet: { findUnique: mocks.findWallet },
        transaction: { findMany: mocks.findTransactions },
        user: { findUnique: mocks.findUser },
        $transaction: mocks.transaction,
    },
}));
vi.mock("@/lib/redis", () => ({ redis: { set: mocks.redisSet, del: vi.fn() } }));
vi.mock("@/lib/ratelimit", () => ({ transferLimiter: { limit: mocks.limit } }));

import { DELETE as revokeToken } from "@/app/api/tokens/[id]/route";
import { GET as listTokens, POST as createToken } from "@/app/api/tokens/route";
import { GET as getBalance } from "@/app/api/wallet/me/route";
import { GET as getTransactions } from "@/app/api/wallet/transactions/route";
import { POST as transfer } from "@/app/api/wallet/transfer/route";
import { generateApiToken, hashApiToken, MAX_ACTIVE_TOKENS } from "@/lib/apiToken";
import { signAccessToken } from "@/lib/auth";
import { getSession, requireScope } from "@/lib/session";

const COOKIE_USER = 1;
const TOKEN_USER = 2;
const DAY = 24 * 60 * 60_000;
const { token } = generateApiToken();

const row = (changes = {}) => ({
    id: 5, userId: TOKEN_USER, scopes: ["read"], revokedAt: null, lastUsedAt: new Date(),
    expiresAt: new Date(Date.now() + DAY), ...changes,
});

const useCookie = () => mocks.request.cookies.set("accessToken", signAccessToken({ userId: COOKIE_USER }));
const useHeader = (value: string) => mocks.request.headers.set("Authorization", value);

const post = (path: string, body: unknown) => new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "key-1" },
    body: JSON.stringify(body),
});
const listRequest = () => new NextRequest("http://localhost/api/wallet/transactions");

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("JWT_ACCESS_SECRET", "test-secret");
    mocks.request.headers = new Headers();
    mocks.request.cookies.clear();
    mocks.apiToken.findUnique.mockImplementation(async ({ where }: { where: { tokenHash: string } }) =>
        where.tokenHash === hashApiToken(token) ? row() : null);
    mocks.apiToken.count.mockResolvedValue(0);
    mocks.findWallet.mockResolvedValue({ id: 11, balance: "100.00" });
    mocks.findTransactions.mockResolvedValue([]);
});

describe("getSession", () => {
    it("returns null with no login at all", async () => {
        expect(await getSession()).toBeNull();
    });

    it("accepts the website cookie without a token lookup", async () => {
        useCookie();

        expect(await getSession()).toEqual({ via: "cookie", userId: COOKIE_USER });
        expect(mocks.apiToken.findUnique).not.toHaveBeenCalled();
    });

    it("rejects an invalid cookie", async () => {
        mocks.request.cookies.set("accessToken", "not-a-jwt");

        expect(await getSession()).toBeNull();
    });

    it("accepts a valid token", async () => {
        useHeader(`Bearer ${token}`);

        expect(await getSession()).toEqual({ via: "token", userId: TOKEN_USER, tokenId: 5, scopes: ["read"] });
    });

    it("uses the token, not the cookie, when both are sent", async () => {
        useCookie();
        useHeader(`Bearer ${token}`);

        expect(await getSession()).toMatchObject({ via: "token", userId: TOKEN_USER });
    });

    it.each([
        ["unknown token", `Bearer ${generateApiToken().token}`],
        ["malformed token", "Bearer nope"],
        ["missing token", "Bearer"],
        ["empty header", ""],
        ["other scheme", "Basic dXNlcjpwYXNz"],
        ["token without a scheme", token],
    ])("never falls back to a valid cookie: %s", async (_, header) => {
        useCookie();
        useHeader(header);

        expect(await getSession()).toBeNull();
    });

    it.each([
        ["revoked", { revokedAt: new Date() }],
        ["expired", { expiresAt: new Date(Date.now() - 1) }],
    ])("never falls back to a valid cookie: %s token", async (_, changes) => {
        mocks.apiToken.findUnique.mockResolvedValue(row(changes));
        useCookie();
        useHeader(`Bearer ${token}`);

        expect(await getSession()).toBeNull();
    });
});

describe("requireScope", () => {
    const tokenWith = (scopes: string[]) => ({ via: "token" as const, userId: TOKEN_USER, tokenId: 5, scopes });

    it("gives website logins full access", () => {
        expect(requireScope({ via: "cookie", userId: COOKIE_USER }, "read")).toBeNull();
        expect(requireScope({ via: "cookie", userId: COOKIE_USER }, "transfer")).toBeNull();
    });

    it("allows a token only the scopes it has", () => {
        expect(requireScope(tokenWith(["read"]), "read")).toBeNull();

        const denied = requireScope(tokenWith(["read"]), "transfer");
        expect(denied?.status).toBe(403);
        expect(denied?.headers.get("WWW-Authenticate")).toContain("insufficient_scope");
        expect(requireScope(tokenWith([]), "read")?.status).toBe(403);
    });
});

describe("routes with a token", () => {
    it("reads the token owner's balance and transactions", async () => {
        useHeader(`Bearer ${token}`);

        expect((await getBalance()).status).toBe(200);
        expect((await getTransactions(listRequest())).status).toBe(200);
        expect(mocks.findWallet.mock.calls).toEqual([
            [{ where: { userId: TOKEN_USER } }],
            [{ where: { userId: TOKEN_USER } }],
        ]);
    });

    it("answers 401 for a bad token and reads nothing", async () => {
        useHeader("Bearer nope");

        expect((await getBalance()).status).toBe(401);
        expect((await getTransactions(listRequest())).status).toBe(401);
        expect(mocks.findWallet).not.toHaveBeenCalled();
    });

    it("answers 403 for a token without the read scope and reads nothing", async () => {
        mocks.apiToken.findUnique.mockResolvedValue(row({ scopes: [] }));
        useHeader(`Bearer ${token}`);

        expect((await getBalance()).status).toBe(403);
        expect((await getTransactions(listRequest())).status).toBe(403);
        expect(mocks.findWallet).not.toHaveBeenCalled();
    });

    it("cannot transfer, even alongside a valid cookie", async () => {
        useCookie();
        useHeader(`Bearer ${token}`);

        const res = await transfer(post("/api/wallet/transfer", { recipientMail: "a@example.com", amount: 1 }));
        expect(res.status).toBe(403);
        expect(mocks.limit).not.toHaveBeenCalled();
        expect(mocks.redisSet).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });
});

describe("POST /api/tokens", () => {
    it("refuses a valid token", async () => {
        useHeader(`Bearer ${token}`);

        expect((await createToken(post("/api/tokens", { name: "Another" }))).status).toBe(401);
        expect(mocks.apiToken.create).not.toHaveBeenCalled();
    });

    it("creates a token for the logged-in website user", async () => {
        useCookie();
        mocks.apiToken.create.mockResolvedValue({ id: 9 });

        const res = await createToken(post("/api/tokens", { name: "Laptop" }));
        expect(res.status).toBe(201);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        expect(mocks.apiToken.create.mock.calls[0][0].data.userId).toBe(COOKIE_USER);
    });

    it("lets a token request transfers only when the user ticks it", async () => {
        useCookie();
        mocks.apiToken.create.mockResolvedValue({ id: 9 });

        await createToken(post("/api/tokens", { name: "Laptop", scopes: ["transfer"] }));
        await createToken(post("/api/tokens", { name: "Laptop", canPropose: true }));
        expect(mocks.apiToken.create.mock.calls.map(([{ data }]) => data.scopes)).toEqual([["read"], ["read", "propose"]]);
    });

    describe("active token limit", () => {
        // Applies the route's own filter to these rows, so dropping a condition from it fails a test.
        type Row = ReturnType<typeof row>;
        type Where = { userId: number; revokedAt: null; expiresAt: { gt: Date } };
        const storeTokens = (rows: Row[]) => mocks.apiToken.count.mockImplementation(
            async ({ where }: { where: Partial<Where> }) => rows.filter((r) =>
                (where.userId === undefined || r.userId === where.userId)
                && (where.revokedAt === undefined || r.revokedAt === where.revokedAt)
                && (where.expiresAt === undefined || r.expiresAt > where.expiresAt.gt)).length);
        const rows = (count: number, changes = {}) =>
            Array.from({ length: count }, () => row({ userId: COOKIE_USER, ...changes }));

        beforeEach(() => {
            useCookie();
            mocks.apiToken.create.mockResolvedValue({ id: 9 });
        });

        it("refuses another token at the limit", async () => {
            storeTokens(rows(MAX_ACTIVE_TOKENS));

            const res = await createToken(post("/api/tokens", { name: "One too many" }));
            expect(res.status).toBe(409);
            expect((await res.json()).error).toBe("You have 10 active tokens. Revoke one first.");
            expect(mocks.apiToken.create).not.toHaveBeenCalled();
        });

        it("ignores revoked and expired tokens, and other users' tokens", async () => {
            storeTokens([
                ...rows(MAX_ACTIVE_TOKENS - 1),
                ...rows(MAX_ACTIVE_TOKENS, { revokedAt: new Date() }),
                ...rows(MAX_ACTIVE_TOKENS, { expiresAt: new Date(Date.now() - 1) }),
                ...rows(MAX_ACTIVE_TOKENS, { userId: TOKEN_USER }),
            ]);

            expect((await createToken(post("/api/tokens", { name: "Tenth" }))).status).toBe(201);
        });
    });
});

describe("GET /api/tokens", () => {
    it.each([
        ["no login", () => {}],
        ["a valid token", () => useHeader(`Bearer ${token}`)],
    ])("refuses %s", async (_, login) => {
        login();

        expect((await listTokens()).status).toBe(401);
        expect(mocks.apiToken.findMany).not.toHaveBeenCalled();
    });

    it("lists only the user's own tokens and never asks for the hash", async () => {
        useCookie();
        mocks.apiToken.findMany.mockResolvedValue([{ id: 5, name: "Laptop", prefix: "llp_abcd" }]);

        const res = await listTokens();
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ tokens: [{ id: 5, name: "Laptop", prefix: "llp_abcd" }] });

        const { where, select } = mocks.apiToken.findMany.mock.calls[0][0];
        expect(where).toEqual({ userId: COOKIE_USER });
        expect(Object.keys(select).sort()).toEqual([
            "createdAt", "expiresAt", "id", "lastUsedAt", "name", "prefix", "revokedAt", "scopes",
        ]);
    });
});

describe("DELETE /api/tokens/[id]", () => {
    const revoke = (id: string) => revokeToken(
        new NextRequest(`http://localhost/api/tokens/${id}`, { method: "DELETE" }),
        { params: Promise.resolve({ id }) },
    );
    let rows: { id: number; userId: number; revokedAt: Date | null }[];

    beforeEach(() => {
        rows = [
            { id: 5, userId: COOKIE_USER, revokedAt: null },
            { id: 6, userId: TOKEN_USER, revokedAt: null },
        ];
        // Updates every row that matches the filter it is given, like the database would.
        mocks.apiToken.updateMany.mockImplementation(async ({ where, data }: {
            where: Partial<(typeof rows)[number]>; data: { revokedAt: Date };
        }) => {
            const matches = rows.filter((r) =>
                (where.id === undefined || r.id === where.id)
                && (where.userId === undefined || r.userId === where.userId)
                && (where.revokedAt === undefined || r.revokedAt === where.revokedAt));
            matches.forEach((r) => Object.assign(r, data));
            return { count: matches.length };
        });
        mocks.transaction.mockImplementation(async (run: (tx: unknown) => unknown) =>
            run({ apiToken: mocks.apiToken, transferProposal: { updateMany: mocks.cancelProposals } }));
    });

    it.each([
        ["no login", () => {}],
        ["a valid token", () => useHeader(`Bearer ${token}`)],
    ])("refuses %s", async (_, login) => {
        login();

        expect((await revoke("5")).status).toBe(401);
        expect(mocks.apiToken.updateMany).not.toHaveBeenCalled();
    });

    it("revokes the user's own token, and a second try changes nothing", async () => {
        useCookie();

        expect((await revoke("5")).status).toBe(204);
        const { revokedAt } = rows[0];
        expect(revokedAt).toBeInstanceOf(Date);

        expect((await revoke("5")).status).toBe(404);
        expect(rows[0].revokedAt).toBe(revokedAt);
        expect(mocks.cancelProposals).toHaveBeenCalledTimes(1);
        expect(mocks.cancelProposals.mock.calls[0][0].where).toMatchObject({ apiTokenId: 5, status: "PENDING" });
    });

    it("answers the same for another user's token as for a missing one", async () => {
        useCookie();

        const [other, missing] = [await revoke("6"), await revoke("999")];
        expect([other.status, missing.status]).toEqual([404, 404]);
        expect(await other.json()).toEqual(await missing.json());
        expect(rows.every((r) => r.revokedAt === null)).toBe(true);
        expect(mocks.cancelProposals).not.toHaveBeenCalled();
    });

    it.each(["abc", "0", "-5", "1.5", "5e0", "2147483648"])("answers 404 for the invalid ID %s without a query", async (id) => {
        useCookie();

        expect((await revoke(id)).status).toBe(404);
        expect(mocks.apiToken.updateMany).not.toHaveBeenCalled();
    });
});
