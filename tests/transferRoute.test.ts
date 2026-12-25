import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Everything outside the route is faked, so these tests never touch the real
// database or Redis. The idempotency helpers and the Zod schema are the real ones.
const mocks = vi.hoisted(() => ({
    redisStore: new Map<string, string>(),
    getSession: vi.fn(),
    limit: vi.fn(),
    findUser: vi.fn(),
    executeTransfer: vi.fn(),
    transaction: vi.fn(),
}));

vi.mock("@/lib/redis", () => ({
    redis: {
        // Same behaviour as Redis SET with NX: only succeeds if the key is not there yet.
        set: async (key: string, value: string) => {
            if(mocks.redisStore.has(key))
                return null;
            mocks.redisStore.set(key, value);
            return "OK";
        },
        del: async (key: string) => (mocks.redisStore.delete(key) ? 1 : 0),
    },
}));
vi.mock("@/lib/session", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/session")>()),
    getSession: mocks.getSession,
}));
vi.mock("@/lib/ratelimit", () => ({ transferLimiter: { limit: mocks.limit } }));
vi.mock("@/lib/prisma", () => ({
    prisma: { user: { findUnique: mocks.findUser }, $transaction: mocks.transaction },
}));
vi.mock("@/lib/wallet", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/wallet")>()),
    executeTransfer: mocks.executeTransfer,
}));

import { POST } from "@/app/api/wallet/transfer/route";
import { Prisma } from "@/app/generated/prisma/client";
import { TransferError } from "@/lib/wallet";

const SENDER = { id: 1, email: "sender@example.com", wallet: { id: 11 } };
const RECIPIENT = { id: 2, email: "recipient@example.com", wallet: { id: 22 } };

function send({ key = "key-1", amount = 100 }: { key?: string | null; amount?: unknown } = {}) {
    const headers = new Headers({ "Content-Type": "application/json" });
    if(key !== null)
        headers.set("Idempotency-Key", key);

    return POST(new NextRequest("http://localhost/api/wallet/transfer", {
        method: "POST",
        headers,
        body: JSON.stringify({ recipientMail: RECIPIENT.email, amount }),
    }));
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.redisStore.clear();
    mocks.getSession.mockResolvedValue({ via: "cookie", userId: SENDER.id });
    mocks.limit.mockResolvedValue({ success: true });
    mocks.findUser.mockImplementation(async ({ where }: { where: { id?: number; email?: string } }) =>
        [SENDER, RECIPIENT].find((u) => u.id === where.id || u.email === where.email) ?? null);
    mocks.executeTransfer.mockResolvedValue("9900");
});

describe("idempotency key", () => {
    it("moves money once, however many times the same request is repeated", async () => {
        expect((await send()).status).toBe(200);
        expect((await send()).status).toBe(409);
        expect((await send()).status).toBe(409);

        expect(mocks.executeTransfer).toHaveBeenCalledTimes(1);
    });

    it("survives a rate-limited retry", async () => {
        expect((await send()).status).toBe(200);

        mocks.limit.mockResolvedValueOnce({ success: false });
        expect((await send()).status).toBe(429);

        expect((await send()).status).toBe(409);
        expect(mocks.executeTransfer).toHaveBeenCalledTimes(1);
    });

    it("is not used up by a request that was rate limited before it started", async () => {
        mocks.limit.mockResolvedValueOnce({ success: false });
        expect((await send()).status).toBe(429);

        expect((await send()).status).toBe(200);
    });

    it("is released when no money moved, so the user can try again", async () => {
        mocks.executeTransfer.mockRejectedValueOnce(new TransferError("Insufficient balance"));
        const res = await send();
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe("Insufficient balance");

        expect((await send()).status).toBe(200);
    });

    it("is kept after an unexpected error, because the money may have moved", async () => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        mocks.executeTransfer.mockRejectedValueOnce(new Error("Connection terminated: db.internal"));
        const res = await send();
        expect(res.status).toBe(500);

        const { error } = await res.json();
        expect(error).toContain("Check your transactions");
        expect(error).not.toContain("db.internal");
        expect(log).toHaveBeenCalled();

        expect((await send()).status).toBe(409);
        expect(mocks.executeTransfer).toHaveBeenCalledTimes(1);
    });
});

// The route relies on the real executeTransfer using TransferError for refusals and nothing else.
describe("executeTransfer errors", () => {
    async function runReal(from: number, to: number, amount: number) {
        const { executeTransfer } = await vi.importActual<typeof import("@/lib/wallet")>("@/lib/wallet");
        return executeTransfer(from, to, new Prisma.Decimal(amount)).catch((err: unknown) => err);
    }

    it("uses TransferError when it refuses a transfer", async () => {
        const update = vi.fn();
        mocks.transaction.mockImplementation(async (run: (tx: unknown) => unknown) => run({
            $queryRaw: vi.fn(),
            wallet: { findUniqueOrThrow: async () => ({ balance: new Prisma.Decimal(5) }), update },
        }));

        expect(await runReal(11, 11, 10)).toBeInstanceOf(TransferError);
        expect(await runReal(11, 22, 0)).toBeInstanceOf(TransferError);
        expect(await runReal(11, 22, 10)).toBeInstanceOf(TransferError);
        expect(update).not.toHaveBeenCalled();
    });

    it("does not use TransferError when the database fails", async () => {
        const dropped = new Error("Connection terminated");
        mocks.transaction.mockRejectedValue(dropped);

        const err = await runReal(11, 22, 10);
        expect(err).toBe(dropped);
        expect(err).not.toBeInstanceOf(TransferError);
    });
});

describe("amount", () => {
    it.each([
        "abc", "NaN", "Infinity", "", " ", "-5", -5, "0", 0, "0.00",
        "0.005", 0.005, "10.001", "1e3", "0x10", "10000000000", null, true,
    ])("rejects %j with a 400 on the amount field", async (amount) => {
        const res = await send({ amount });

        expect(res.status).toBe(400);
        expect((await res.json()).fieldErrors.amount).toHaveLength(1);
        expect(mocks.executeTransfer).not.toHaveBeenCalled();
    });

    it.each([
        [100, "100"],
        [10.1, "10.1"],
        ["0.01", "0.01"],
        ["100.50", "100.5"],
        ["9999999999.99", "9999999999.99"],
    ])("accepts %j", async (amount, expected) => {
        expect((await send({ amount })).status).toBe(200);

        const [from, to, sent] = mocks.executeTransfer.mock.calls[0];
        expect([from, to, sent.toString()]).toEqual([SENDER.wallet.id, RECIPIENT.wallet.id, expected]);
    });
});

describe("API tokens", () => {
    it("refuses a read-only token before touching the rate limit, idempotency key or money", async () => {
        mocks.getSession.mockResolvedValue({ via: "token", userId: SENDER.id, tokenId: 1, scopes: ["read"] });

        expect((await send()).status).toBe(403);
        expect(mocks.limit).not.toHaveBeenCalled();
        expect(mocks.redisStore.size).toBe(0);
        expect(mocks.executeTransfer).not.toHaveBeenCalled();
    });
});

describe("order of checks", () => {
    it("answers 401 when not logged in, even if the idempotency header is missing too", async () => {
        mocks.getSession.mockResolvedValue(null);

        expect((await send({ key: null })).status).toBe(401);
        expect(mocks.limit).not.toHaveBeenCalled();
    });

    it("answers 400 when logged in but the idempotency header is missing", async () => {
        expect((await send({ key: null })).status).toBe(400);
        expect(mocks.executeTransfer).not.toHaveBeenCalled();
    });
});
