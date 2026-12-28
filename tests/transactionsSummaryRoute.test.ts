import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The database and login are faked, so these tests never connect to anything.
const mocks = vi.hoisted(() => ({
    getSession: vi.fn(), findWallet: vi.fn(), findWallets: vi.fn(), aggregate: vi.fn(), groupBy: vi.fn(), transaction: vi.fn(),
}));
vi.mock("@/lib/session", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/session")>()),
    getSession: mocks.getSession,
}));
vi.mock("@/lib/prisma", () => ({
    prisma: {
        wallet: { findUnique: mocks.findWallet, findMany: mocks.findWallets },
        transaction: { aggregate: mocks.aggregate, groupBy: mocks.groupBy },
        $transaction: mocks.transaction,
    },
}));

import { GET } from "@/app/api/wallet/transactions/summary/route";
import { Prisma } from "@/app/generated/prisma/client";

const WALLET = 11;
const DECEMBER = "?from=2026-12-01&to=2026-12-31";
const summary = (query = DECEMBER) => GET(new NextRequest(`http://localhost/api/wallet/transactions/summary${query}`));
const sum = (amount: string | null, count: number) => ({
    _sum: { amount: amount === null ? null : new Prisma.Decimal(amount) }, _count: { _all: count },
});

beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue({ via: "cookie", userId: 1 });
    mocks.findWallet.mockResolvedValue({ id: WALLET });
    mocks.transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));
    mocks.aggregate.mockResolvedValue(sum(null, 0));
    mocks.groupBy.mockResolvedValue([]);
});

describe("totals", () => {
    it("returns exact totals and the people paid most, in the database's order", async () => {
        mocks.aggregate.mockImplementation(async ({ where }: { where: { senderWalletId?: number } }) =>
            where.senderWalletId ? sum("12345678901234567.3", 3) : sum("99.99", 1));
        mocks.groupBy.mockResolvedValue([
            { receiverWalletId: 33, ...sum("150000", 1) }, { receiverWalletId: 22, ...sum("0.3", 2) },
        ]);
        mocks.findWallets.mockResolvedValue([{ id: 22, user: { name: "Priya" } }, { id: 33, user: { name: "Priya" } }]);

        const res = await summary();
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            sent: { total: "12345678901234567.30", count: 3 },
            received: { total: "99.99", count: 1 },
            topPaid: [
                { walletId: 33, name: "Priya", total: "150000.00", count: 1 },
                { walletId: 22, name: "Priya", total: "0.30", count: 2 },
            ],
        });
    });

    it("returns zeros when nothing happened", async () => {
        expect(await (await summary()).json()).toEqual({
            sent: { total: "0.00", count: 0 }, received: { total: "0.00", count: 0 }, topPaid: [],
        });
        expect(mocks.findWallets).not.toHaveBeenCalled();
    });

    // Every query must keep the user's own wallet ID, or other people's transactions would leak.
    it("reads only the user's own wallet, for whole days in India", async () => {
        await summary("?from=2026-12-01&to=2026-12-01");

        const createdAt = { gte: new Date("2026-11-30T18:30:00Z"), lt: new Date("2026-12-01T18:30:00Z") };
        expect(mocks.findWallet).toHaveBeenCalledWith({ where: { userId: 1 } });
        expect(mocks.aggregate.mock.calls.map(([query]) => query.where)).toEqual([
            { senderWalletId: WALLET, createdAt }, { receiverWalletId: WALLET, createdAt },
        ]);
        expect(mocks.groupBy.mock.calls[0][0]).toMatchObject({
            by: ["receiverWalletId"], where: { senderWalletId: WALLET, createdAt }, take: 5,
            orderBy: [{ _sum: { amount: "desc" } }, { receiverWalletId: "asc" }],
        });
        expect(mocks.transaction.mock.calls[0][1]).toEqual({ isolationLevel: "RepeatableRead" });
    });
});

describe("period", () => {
    it("accepts a full leap year", async () => {
        expect((await summary("?from=2024-01-01&to=2024-12-31")).status).toBe(200);
    });

    it.each([
        ["?to=2026-12-01", "from"], ["?from=2026-12-01", "to"],
        ["?from=2026-02-30&to=2026-12-01", "from"], ["?from=2026-12-01&to=today", "to"],
        ["?from=2026-12-02&to=2026-12-01", "from"], ["?from=2024-01-01&to=2025-01-01", "from"],
    ])("rejects %s before reading anything", async (query, field) => {
        const res = await summary(query);

        expect(res.status).toBe(400);
        expect(Object.keys((await res.json()).fieldErrors)).toEqual([field]);
        expect(mocks.findWallet).not.toHaveBeenCalled();
    });
});

describe("login", () => {
    it("answers 401 with no login and 403 for a token without the read scope", async () => {
        mocks.getSession.mockResolvedValueOnce(null);
        expect((await summary("?from=x")).status).toBe(401);

        mocks.getSession.mockResolvedValueOnce({ via: "token", userId: 1, tokenId: 5, scopes: [] });
        expect((await summary()).status).toBe(403);
        expect(mocks.findWallet).not.toHaveBeenCalled();
    });

    it("lets a token with the read scope in", async () => {
        mocks.getSession.mockResolvedValue({ via: "token", userId: 1, tokenId: 5, scopes: ["read"] });

        expect((await summary()).status).toBe(200);
    });
});
