import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The database and login are faked, so these tests never connect to anything.
const mocks = vi.hoisted(() => ({ getSession: vi.fn(), findWallet: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/session", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/session")>()),
    getSession: mocks.getSession,
}));
vi.mock("@/lib/prisma", () => ({
    prisma: { wallet: { findUnique: mocks.findWallet }, transaction: { findMany: mocks.findMany } },
}));

import { GET } from "@/app/api/wallet/transactions/route";

const WALLET = 11;
const list = (query = "") => GET(new NextRequest(`http://localhost/api/wallet/transactions${query}`));
const lastQuery = () => mocks.findMany.mock.calls[0][0];

const makeRows = (count: number) => Array.from({ length: count }, (_, i) => ({
    id: 100 - i, senderWalletId: WALLET, receiverWalletId: 22, amount: "5.00",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    senderWallet: { user: { name: "Me" } }, receiverWallet: { user: { name: "Priya" } },
}));

beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue({ via: "cookie", userId: 1 });
    mocks.findWallet.mockResolvedValue({ id: WALLET });
    mocks.findMany.mockResolvedValue([]);
});

describe("without filters", () => {
    it("returns the user's latest 15, newest first", async () => {
        mocks.findMany.mockResolvedValue(makeRows(15));

        const res = await list();
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.transactions[0]).toEqual({
            id: 100, direction: "sent", senderWalletId: WALLET, receiverWalletId: 22, amount: "5.00",
            createdAt: "2026-12-01T10:00:00.000Z", senderName: "Me", receiverName: "Priya",
        });
        expect(body.nextCursor).toBe(86);

        const { where, take, orderBy } = lastQuery();
        expect(where).toEqual({
            OR: [{ senderWalletId: WALLET }, { receiverWalletId: WALLET }], id: {}, createdAt: {},
        });
        expect([take, orderBy]).toEqual([15, { id: "desc" }]);
    });
});

describe("direction in the response", () => {
    it("is received when the money came from another wallet", async () => {
        mocks.findMany.mockResolvedValue([{ ...makeRows(1)[0], senderWalletId: 22, receiverWalletId: WALLET }]);

        expect((await (await list()).json()).transactions[0].direction).toBe("received");
    });
});

describe("filters", () => {
    const name = { user: { name: { contains: "priya", mode: "insensitive" } } };
    const sent = { senderWalletId: WALLET, receiverWallet: name };
    const received = { receiverWalletId: WALLET, senderWallet: name };

    // Every branch must keep the user's own wallet ID, or other people's transactions would leak.
    it.each([
        ["?direction=sent", [{ senderWalletId: WALLET }]],
        ["?direction=received", [{ receiverWalletId: WALLET }]],
        ["?counterparty=%20priya%20", [sent, received]],
        ["?counterparty=priya&direction=sent", [sent]],
        ["?counterparty=priya&direction=received", [received]],
    ])("%s matches the right side of the transaction", async (query, expected) => {
        expect((await list(query)).status).toBe(200);
        expect(lastQuery().where.OR).toEqual(expected);
    });

    it("covers whole days in India, including both end dates", async () => {
        await list("?from=2026-12-01&to=2026-12-01");

        expect(lastQuery().where.createdAt).toEqual({
            gte: new Date("2026-11-30T18:30:00Z"), lt: new Date("2026-12-01T18:30:00Z"),
        });
    });

    it("pages with a custom limit alongside the other filters", async () => {
        mocks.findMany.mockResolvedValueOnce(makeRows(2)).mockResolvedValueOnce(makeRows(1));

        expect((await (await list("?limit=2&cursor=101&direction=sent")).json()).nextCursor).toBe(99);
        expect(lastQuery()).toMatchObject({ take: 2, where: { id: { lt: 101 }, OR: [{ senderWalletId: WALLET }] } });
        expect((await (await list("?limit=2")).json()).nextCursor).toBeNull();
    });

    it("allows up to 50 results", async () => {
        expect((await list("?limit=50")).status).toBe(200);
        expect(lastQuery().take).toBe(50);
    });

    it.each([
        ["limit", "0"], ["limit", "51"], ["limit", "1.5"], ["limit", "abc"], ["limit", ""],
        ["cursor", "abc"], ["cursor", "0"], ["cursor", "2147483648"],
        ["direction", "both"],
        ["counterparty", "%20"], ["counterparty", "a".repeat(101)],
        ["from", "2026-02-30"], ["from", "01/12/2026"], ["to", "yesterday"],
        ["from", "2026-12-02&to=2026-12-01"],
    ])("rejects %s=%s before reading anything", async (field, value) => {
        const res = await list(`?${field}=${value}`);

        expect(res.status).toBe(400);
        expect(Object.keys((await res.json()).fieldErrors)).toEqual([field]);
        expect(mocks.findWallet).not.toHaveBeenCalled();
    });
});

describe("login", () => {
    it("answers 401 with no login and 403 for a token without the read scope", async () => {
        mocks.getSession.mockResolvedValueOnce(null);
        expect((await list("?limit=abc")).status).toBe(401);

        mocks.getSession.mockResolvedValueOnce({ via: "token", userId: 1, tokenId: 5, scopes: [] });
        expect((await list()).status).toBe(403);
        expect(mocks.findWallet).not.toHaveBeenCalled();
    });
});
