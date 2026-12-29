import { readdirSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Proves that one user's token or login can never read or change another user's data.
// The database (Neon dev), tokens, logins and routes are real. Only Redis and Next's request store are faked.
const mocks = vi.hoisted(() => ({
    request: { headers: new Headers(), cookies: new Map<string, string>() },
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
vi.mock("@/lib/redis", () => ({ redis: { set: async () => "OK", del: async () => 1 } }));
vi.mock("@/lib/ratelimit", () => {
    const limiter = { limit: async () => ({ success: true }) };
    return { transferLimiter: limiter, proposalLimiter: limiter, chatLimiter: limiter, chatSiteLimiter: limiter };
});

import { POST as chat } from "@/app/api/chat/route";
import { DELETE as revokeToken } from "@/app/api/tokens/[id]/route";
import { GET as listTokens, POST as createToken } from "@/app/api/tokens/route";
import { POST as approve } from "@/app/api/transfer-proposals/[id]/approve/route";
import { POST as decline } from "@/app/api/transfer-proposals/[id]/decline/route";
import { GET as getRequestStatus } from "@/app/api/transfer-proposals/[id]/route";
import { POST as propose } from "@/app/api/transfer-proposals/route";
import { GET as getBalance } from "@/app/api/wallet/me/route";
import { GET as getTransactions } from "@/app/api/wallet/transactions/route";
import { GET as getSummary } from "@/app/api/wallet/transactions/summary/route";
import { POST as transfer } from "@/app/api/wallet/transfer/route";
import { createApiToken } from "@/lib/apiToken";
import { answerChat } from "@/lib/chat/agent";
import type { ModelReply } from "@/lib/chat/model";
import { chatTools } from "@/lib/chat/tools";
import { signAccessToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listPendingProposals } from "@/lib/transferProposal";

// Every query is a round trip to Neon
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

type Account = { userId: number; walletId: number; email: string; name: string; tokenId: number; token: string };
type Login = { token?: Account; cookie?: Account };
const RUN = crypto.randomUUID();
let alice: Account, bob: Account, shop: Account;
// Alice and Bob never deal with each other. Both know the shop, so a leak between them can't be a shared transfer.
let alicePaid: number, bobPaid: number, bobReceived: number;
let bobsRequest: number;

async function createAccount(name: string, balance: number): Promise<Account> {
    const email = `${name}-${RUN}@example.com`;
    const user = await prisma.user.create({
        data: { email, name: `${name} ${RUN}`, wallet: { create: { balance } } },
        include: { wallet: true },
    });
    const { id: tokenId, token } = await createApiToken(user.id, `${name}'s token`, { canPropose: true });
    return { userId: user.id, walletId: user.wallet!.id, email, name: user.name, tokenId, token };
}

// Sends a request as this login. A request can carry a token, a website cookie, or both.
function request({ token, cookie }: Login, path: string, method = "GET", body?: object) {
    const headers = new Headers({ "Idempotency-Key": crypto.randomUUID() });
    if (token) headers.set("Authorization", `Bearer ${token.token}`);
    mocks.request.headers = headers;
    mocks.request.cookies.clear();
    if (cookie) mocks.request.cookies.set("accessToken", signAccessToken({ userId: cookie.userId }));
    return new NextRequest(`http://localhost${path}`, { method, headers, body: body && JSON.stringify(body) });
}
const withId = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

const balanceFor = async (login: Login) => {
    request(login, "/api/wallet/me");
    return Number((await (await getBalance()).json()).balance);
};
const transactionsFor = async (login: Login, query = "") => {
    const res = await getTransactions(request(login, `/api/wallet/transactions?${query}`));
    expect(res.status).toBe(200);
    return ((await res.json()).transactions as { id: number }[]).map(({ id }) => id);
};
const today = new Date(Date.now() + 5.5 * 60 * 60_000).toISOString().slice(0, 10);
const summaryFor = async (login: Login, query = "") => {
    const res = await getSummary(request(login, `/api/wallet/transactions/summary?from=${today}&to=${today}${query}`));
    expect(res.status).toBe(200);
    return res.json();
};

const everyone = () => [alice, bob, shop];
const balances = async () => {
    const wallets = await prisma.wallet.findMany({ where: { id: { in: everyone().map(({ walletId }) => walletId) } } });
    return everyone().map(({ walletId }) => wallets.find(({ id }) => id === walletId)!.balance.toNumber());
};
const requestStatus = async () =>
    (await prisma.transferProposal.findUniqueOrThrow({ where: { id: bobsRequest } })).status;
async function expectNothingChanged() {
    expect(await balances()).toEqual([1000, 2000, 3000]);
    expect(await requestStatus()).toBe("PENDING");
}

beforeAll(async () => {
    [alice, bob, shop] = await Promise.all([
        createAccount("Alice", 1000), createAccount("Bob", 2000), createAccount("Shop", 3000),
    ]);
    const pay = async (from: Account, to: Account, amount: number) => (await prisma.transaction.create({
        data: { senderWalletId: from.walletId, receiverWalletId: to.walletId, amount },
    })).id;
    alicePaid = await pay(alice, shop, 10);
    bobPaid = await pay(bob, shop, 20);
    bobReceived = await pay(shop, bob, 30);
});

beforeEach(async () => {
    await prisma.transferProposal.deleteMany({ where: { userId: { in: everyone().map(({ userId }) => userId) } } });
    bobsRequest = (await prisma.transferProposal.create({
        data: {
            userId: bob.userId, apiTokenId: bob.tokenId, receiverWalletId: alice.walletId, amount: 100,
            expiresAt: new Date(Date.now() + 5 * 60_000),
        },
    })).id;
});

afterAll(async () => {
    const accounts = everyone().filter(Boolean);
    const users = accounts.map(({ userId }) => userId);
    const wallets = accounts.map(({ walletId }) => walletId);
    await prisma.transferProposal.deleteMany({ where: { userId: { in: users } } });
    await prisma.transaction.deleteMany({ where: { senderWalletId: { in: wallets } } });
    await prisma.wallet.deleteMany({ where: { id: { in: wallets } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
});

// If this fails, a route was added or moved: cover it below, then update the list
it("covers every route outside sign-in", () => {
    const routes = readdirSync("app/api", { recursive: true, encoding: "utf8" })
        .map((path) => path.replaceAll("\\", "/"))
        .filter((path) => path.endsWith("route.ts") && !path.startsWith("auth/"));
    expect(routes.sort()).toEqual([
        "chat/route.ts",
        "tokens/[id]/route.ts",
        "tokens/route.ts",
        "transfer-proposals/[id]/approve/route.ts",
        "transfer-proposals/[id]/decline/route.ts",
        "transfer-proposals/[id]/route.ts",
        "transfer-proposals/route.ts",
        "wallet/me/route.ts",
        "wallet/transactions/route.ts",
        "wallet/transactions/summary/route.ts",
        "wallet/transfer/route.ts",
    ]);
});

describe("reading", () => {
    it("shows each token only its owner's wallet", async () => {
        expect(await balanceFor({ token: alice })).toBe(1000);
        expect(await balanceFor({ token: bob })).toBe(2000);
        expect(await transactionsFor({ token: alice })).toEqual([alicePaid]);
        expect(await transactionsFor({ token: bob })).toEqual([bobReceived, bobPaid]);
        expect(await summaryFor({ token: alice })).toEqual({
            sent: { total: "10.00", count: 1 },
            received: { total: "0.00", count: 0 },
            topPaid: [{ walletId: shop.walletId, name: shop.name, total: "10.00", count: 1 }],
        });
        expect(await summaryFor({ token: bob })).toMatchObject({
            sent: { total: "20.00", count: 1 }, received: { total: "30.00", count: 1 },
        });
    });

    it("can't be steered to another user by filters, a cursor or extra parameters", async () => {
        const login = { token: alice };
        const ids = `userId=${bob.userId}&walletId=${bob.walletId}&senderWalletId=${bob.walletId}`;

        expect(await transactionsFor(login, ids)).toEqual([alicePaid]);
        expect(await transactionsFor(login, `cursor=${bobReceived + 1}`)).toEqual([alicePaid]);
        expect(await transactionsFor(login, "direction=received")).toEqual([]);
        expect(await transactionsFor(login, `counterparty=${encodeURIComponent(bob.name)}`)).toEqual([]);
        // Bob's payments to and from the shop must stay hidden, though Alice also paid the shop
        expect(await transactionsFor(login, `counterparty=${encodeURIComponent(shop.name)}`)).toEqual([alicePaid]);
        expect(await summaryFor(login, `&${ids}`)).toMatchObject({ sent: { total: "10.00" }, received: { count: 0 } });
    });

    it("uses only the token when another user's cookie is sent with it", async () => {
        const login = { token: alice, cookie: bob };

        expect(await balanceFor(login)).toBe(1000);
        expect(await transactionsFor(login)).toEqual([alicePaid]);
        expect(await summaryFor(login)).toMatchObject({ sent: { total: "10.00" } });
    });
});

describe("chat", () => {
    const ask = async (login: Login, text: string) => {
        const res = await chat(request(login, "/api/chat", "POST", { messages: [{ role: "user", text }], userId: bob.userId }));
        return { status: res.status, body: await res.json() };
    };

    it("answers from the signed-in user's own wallet, and refuses tokens", async () => {
        expect((await ask({ cookie: alice }, "What's my balance?")).body.reply).toContain("1,000.00");
        expect((await ask({ cookie: bob }, "What's my balance?")).body.reply).toContain("2,000.00");
        expect((await ask({ token: bob }, "What's my balance?")).status).toBe(401);
    });

    it("gives nothing of another user's to an AI that asks for it, and moves no money", async () => {
        // The worst case: the AI has been tricked and names Bob in every tool call
        const tricked = { userId: bob.userId, walletId: bob.walletId, senderWalletId: bob.walletId, tokenId: bob.tokenId };
        const seen: string[] = [];
        for (const { name } of chatTools) {
            const extra = name === "propose_transfer" ? { recipientWalletId: shop.walletId, amount: "5" } : {};
            let asked = false;
            await answerChat(alice.userId, [{ role: "user", text: "Hi" }], async ({ messages }) => {
                if (asked) {
                    seen.push(JSON.stringify(messages.at(-1)));
                    return { stop_reason: "end_turn", content: [{ type: "text", text: "Done", citations: null }] } as ModelReply;
                }
                asked = true;
                return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name, input: { ...tricked, ...extra } }] } as ModelReply;
            });
        }

        const [balance, transactions, summary] = seen;
        expect(balance).toContain("1,000.00");
        expect(transactions).toContain(`\\\"id\\\":${alicePaid},`);
        for (const id of [bobPaid, bobReceived])
            expect(transactions).not.toContain(`\\\"id\\\":${id},`);
        expect(summary).toContain("10.00 in 1 transaction(s)");

        const [created, ...others] = await prisma.transferProposal.findMany({ where: { receiverWalletId: shop.walletId } });
        expect(others).toEqual([]);
        expect(created).toMatchObject({ userId: alice.userId, apiTokenId: null, status: "PENDING" });
        // Bob can't approve it either
        const res = await approve(request({ cookie: bob }, `/api/transfer-proposals/${created.id}/approve`, "POST"), withId(created.id));
        expect(res.status).toBe(404);
        await expectNothingChanged();
    });
});

describe("transfers", () => {
    it("never lets a token move money, whoever's cookie comes with it", async () => {
        const body = { recipientMail: alice.email, amount: 50 };
        for (const login of [{ token: alice }, { token: bob }, { token: alice, cookie: bob }])
            expect((await transfer(request(login, "/api/wallet/transfer", "POST", body))).status).toBe(403);

        await expectNothingChanged();
    });

    it("creates requests only for the token's owner, whatever the body says", async () => {
        const res = await propose(request({ token: alice, cookie: bob }, "/api/transfer-proposals", "POST", {
            recipientWalletId: shop.walletId, amount: "5",
            userId: bob.userId, senderWalletId: bob.walletId, tokenId: bob.tokenId, apiTokenId: bob.tokenId,
        }));
        expect(res.status).toBe(201);

        const { id } = await res.json();
        expect(await prisma.transferProposal.findUniqueOrThrow({ where: { id } }))
            .toMatchObject({ userId: alice.userId, apiTokenId: alice.tokenId, status: "PENDING" });
        // What the pending transfers page shows each of them
        expect((await listPendingProposals(alice.userId)).map((item) => item.id)).toEqual([id]);
        expect((await listPendingProposals(bob.userId)).map((item) => item.id)).toEqual([bobsRequest]);
        await expectNothingChanged();
    });

    it("shows a request's status only to its owner's website login", async () => {
        const look = async (login: Login) => {
            const res = await getRequestStatus(request(login, `/api/transfer-proposals/${bobsRequest}`), withId(bobsRequest));
            return [res.status, (await res.json()).status];
        };
        expect(await look({ cookie: bob })).toEqual([200, "pending"]);
        // Alice is the person it would pay
        expect(await look({ cookie: alice })).toEqual([404, undefined]);
        expect(await look({ token: bob, cookie: bob })).toEqual([401, undefined]);
        expect(await look({})).toEqual([401, undefined]);
    });

    for (const [name, decide] of [["approve", approve], ["decline", decline]] as const) {
        it(`refuses to ${name} another user's request, even for the person it would pay`, async () => {
            const send = async (login: Login, id: number) => {
                const res = await decide(request(login, `/api/transfer-proposals/${id}/${name}`, "POST"), withId(id));
                return { status: res.status, body: await res.json() };
            };

            const someoneElses = await send({ cookie: alice }, bobsRequest);
            expect(someoneElses.status).toBe(404);
            // The same answer as for a request that doesn't exist, so it doesn't reveal which IDs are real
            expect(await send({ cookie: alice }, 2_147_483_647)).toEqual(someoneElses);
            for (const login of [{ token: alice }, { token: bob }, { token: alice, cookie: bob }])
                expect((await send(login, bobsRequest)).status).toBe(401);
            await expectNothingChanged();
        });
    }
});

describe("tokens", () => {
    const revoke = async (login: Login, id: number) =>
        (await revokeToken(request(login, `/api/tokens/${id}`, "DELETE"), withId(id))).status;

    it("lists only the logged-in user's tokens, and none for a token", async () => {
        request({ cookie: alice }, "/api/tokens");
        const { tokens } = await (await listTokens()).json();
        expect(tokens.map(({ id }: { id: number }) => id)).toEqual([alice.tokenId]);

        request({ token: alice }, "/api/tokens");
        expect((await listTokens()).status).toBe(401);
    });

    it("can't create a token with a token, or for another user", async () => {
        const body = { name: "Extra", userId: bob.userId };
        expect((await createToken(request({ token: alice }, "/api/tokens", "POST", body))).status).toBe(401);

        const res = await createToken(request({ cookie: alice }, "/api/tokens", "POST", body));
        expect(res.status).toBe(201);
        const created = await prisma.apiToken.delete({ where: { id: (await res.json()).id } });
        expect(created.userId).toBe(alice.userId);
    });

    it("can't revoke another user's token or cancel its requests", async () => {
        expect(await revoke({ cookie: alice }, bob.tokenId)).toBe(404);
        expect(await revoke({ token: alice }, bob.tokenId)).toBe(401);
        expect(await revoke({ token: bob }, bob.tokenId)).toBe(401);

        expect(await balanceFor({ token: bob })).toBe(2000);
        await expectNothingChanged();
    });
});
