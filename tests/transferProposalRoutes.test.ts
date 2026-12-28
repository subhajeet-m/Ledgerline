import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Login, Redis and the proposal functions are faked. tests/transferProposal.test.ts covers the database side.
const mocks = vi.hoisted(() => ({
    getSession: vi.fn(), getCookieSession: vi.fn(), proposalLimit: vi.fn(), transferLimit: vi.fn(),
    create: vi.fn(), approve: vi.fn(), decline: vi.fn(),
}));
vi.mock("@/lib/session", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/session")>()),
    getSession: mocks.getSession,
    getCookieSession: mocks.getCookieSession,
}));
vi.mock("@/lib/ratelimit", () => ({
    proposalLimiter: { limit: mocks.proposalLimit }, transferLimiter: { limit: mocks.transferLimit },
}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/transferProposal", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/transferProposal")>()),
    createProposal: mocks.create, approveProposal: mocks.approve, declineProposal: mocks.decline,
}));

import { POST as approve } from "@/app/api/transfer-proposals/[id]/approve/route";
import { POST as decline } from "@/app/api/transfer-proposals/[id]/decline/route";
import { POST as propose } from "@/app/api/transfer-proposals/route";
import { Prisma } from "@/app/generated/prisma/client";
import { ProposalError } from "@/lib/transferProposal";
import { TransferError } from "@/lib/wallet";

const TOKEN_SESSION = { via: "token", userId: 1, tokenId: 5, scopes: ["read", "propose"] };
const BODY = { recipientWalletId: 22, amount: "250.5" };
const send = (body: unknown = BODY) => propose(new NextRequest("http://localhost/api/transfer-proposals", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
}));

beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue(TOKEN_SESSION);
    mocks.getCookieSession.mockResolvedValue({ via: "cookie", userId: 1 });
    mocks.proposalLimit.mockResolvedValue({ success: true });
    mocks.transferLimit.mockResolvedValue({ success: true });
    mocks.create.mockResolvedValue({
        id: 7, recipientName: "Priya", receiverWalletId: 22, amount: new Prisma.Decimal("250.5"), note: null,
        expiresAt: new Date("2026-12-01T10:05:00Z"),
    });
    mocks.approve.mockResolvedValue("9900");
});

describe("POST /api/transfer-proposals", () => {
    it("creates a pending proposal for the token's user", async () => {
        const res = await send({ ...BODY, note: " Lunch " });

        expect(res.status).toBe(201);
        expect(await res.json()).toEqual({
            id: 7, status: "pending", recipientName: "Priya", recipientWalletId: 22, amount: "250.50", note: null,
            expiresAt: "2026-12-01T10:05:00.000Z",
        });
        const [session, data] = mocks.create.mock.calls[0];
        expect(session).toMatchObject({ userId: 1, tokenId: 5 });
        expect({ ...data, amount: data.amount.toString() }).toEqual({ ...BODY, note: "Lunch" });
    });

    it.each([
        ["no login", null, 401],
        ["a read-only token", { ...TOKEN_SESSION, scopes: ["read"] }, 403],
        ["a website login", { via: "cookie", userId: 1 }, 403],
    ])("refuses %s", async (_, session, status) => {
        mocks.getSession.mockResolvedValue(session);

        expect((await send()).status).toBe(status);
        expect(mocks.create).not.toHaveBeenCalled();
    });

    it("answers 429 when a token asks too often", async () => {
        mocks.proposalLimit.mockResolvedValue({ success: false });

        expect((await send()).status).toBe(429);
        expect(mocks.create).not.toHaveBeenCalled();
    });

    it("accepts exactly ₹10,000", async () => {
        expect((await send({ ...BODY, amount: 10000 })).status).toBe(201);
    });

    it.each([
        ["amount", { amount: "10000.01" }], ["amount", { amount: "0" }], ["amount", { amount: "0.005" }],
        ["amount", { amount: undefined }],
        ["recipientName", { recipientWalletId: undefined }], ["recipientName", { recipientName: "Priya" }],
        ["recipientWalletId", { recipientWalletId: "22" }], ["recipientWalletId", { recipientWalletId: 2147483648 }],
        ["note", { note: " " }], ["note", { note: "a".repeat(101) }],
        ["note", { note: "two\nlines" }], ["note", { note: "abc\u202egpj" }],
    ])("rejects a bad %s: %j", async (field, changes) => {
        const res = await send({ ...BODY, ...changes });

        expect(res.status).toBe(400);
        expect(Object.keys((await res.json()).fieldErrors)).toEqual([field]);
        expect(mocks.create).not.toHaveBeenCalled();
    });

    it("answers 400 for a body that isn't JSON", async () => {
        expect((await send("{")).status).toBe(400);
    });

    it("lists the matches when a name isn't unique", async () => {
        const matches = [{ walletId: 22, name: "Priya", paidBefore: true }];
        mocks.create.mockRejectedValue(new ProposalError("More than one", 409, matches));

        const res = await send({ recipientName: "Priya", amount: 1 });
        expect(res.status).toBe(409);
        expect(await res.json()).toEqual({ error: "More than one", matches });
    });
});

describe.each([
    ["approve", approve, mocks.approve, 200],
    ["decline", decline, mocks.decline, 204],
] as const)("POST /api/transfer-proposals/[id]/%s", (action, route, run, success) => {
    const call = (id = "7", headers = {}) => route(
        new NextRequest(`http://localhost/api/transfer-proposals/${id}/${action}`, { method: "POST", headers }),
        { params: Promise.resolve({ id }) },
    );

    it("works for the logged-in website user", async () => {
        expect((await call()).status).toBe(success);
        expect(run).toHaveBeenCalledWith(1, 7);
    });

    it("refuses a token, even next to a valid website login", async () => {
        expect((await call("7", { Authorization: "Bearer llp_x" })).status).toBe(401);

        mocks.getCookieSession.mockResolvedValue(null);
        expect((await call()).status).toBe(401);
        expect(run).not.toHaveBeenCalled();
    });

    it.each(["abc", "0", "1.5", "2147483648"])("answers 404 for the invalid ID %s", async (id) => {
        expect((await call(id)).status).toBe(404);
        expect(run).not.toHaveBeenCalled();
    });

    it("passes on why it was refused", async () => {
        run.mockRejectedValue(new ProposalError("This transfer request has expired", 409));

        const res = await call();
        expect(res.status).toBe(409);
        expect(await res.json()).toEqual({ error: "This transfer request has expired" });
    });
});

describe("approving", () => {
    const call = () => approve(
        new NextRequest("http://localhost/api/transfer-proposals/7/approve", { method: "POST" }),
        { params: Promise.resolve({ id: "7" }) },
    );

    it("answers 400 when the transfer itself is refused", async () => {
        mocks.approve.mockRejectedValue(new TransferError("Insufficient balance"));

        const res = await call();
        expect([res.status, (await res.json()).error]).toEqual([400, "Insufficient balance"]);
    });

    it("hides the details of an unexpected error", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        mocks.approve.mockRejectedValue(new Error("db.internal"));

        const res = await call();
        expect(res.status).toBe(500);
        expect((await res.json()).error).not.toContain("db.internal");
    });

    it("shares the transfer rate limit", async () => {
        mocks.transferLimit.mockResolvedValue({ success: false });

        expect((await call()).status).toBe(429);
        expect(mocks.approve).not.toHaveBeenCalled();
    });
});
