import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "@/app/generated/prisma/client";
import { revokeApiToken } from "@/lib/apiToken";
import { prisma } from "@/lib/prisma";
import { approveProposal, createProposal, declineProposal, getProposalStatus, listPendingProposals, MAX_PENDING_PROPOSALS } from "@/lib/transferProposal";

// Uses the real dev database: row locks and rollbacks are what keep a request from being paid twice.
// Every query is a round trip to Neon, so these need more than Vitest's 5 seconds.
const TIMEOUT = 60_000;
const NAME = `Proposal Test ${crypto.randomUUID()}`;
type Account = { userId: number; walletId: number };
let sender: Account, first: Account, second: Account;
let tokenId: number;

async function createAccount(name: string): Promise<Account> {
    const { id, wallet } = await prisma.user.create({
        data: { email: `${crypto.randomUUID()}@example.com`, name, wallet: { create: { balance: 1000 } } },
        include: { wallet: true },
    });
    return { userId: id, walletId: wallet!.id };
}
const insert = (changes = {}) => prisma.transferProposal.create({
    data: {
        userId: sender.userId, apiTokenId: tokenId, receiverWalletId: first.walletId, amount: 100,
        expiresAt: new Date(Date.now() + 5 * 60_000), ...changes,
    },
});
const propose = (recipient: { recipientName?: string; recipientWalletId?: number }) =>
    createProposal({ userId: sender.userId, tokenId }, { ...recipient, amount: new Prisma.Decimal("99.5"), note: "Lunch" });
const balanceOf = async ({ walletId }: Account) =>
    (await prisma.wallet.findUniqueOrThrow({ where: { id: walletId } })).balance.toNumber();
const statusOf = async (id: number) => (await prisma.transferProposal.findUniqueOrThrow({ where: { id } })).status;
// Runs the action while a revoke of the token is unfinished, so the action has to wait for it
async function duringRevoke(action: () => Promise<unknown>) {
    let result!: Promise<PromiseSettledResult<unknown>[]>;
    let finished = false;
    await prisma.$transaction(async (tx) => {
        await tx.apiToken.update({ where: { id: tokenId }, data: { revokedAt: new Date() } });
        result = Promise.allSettled([action().finally(() => { finished = true; })]);
        await new Promise((resolve) => setTimeout(resolve, 5_000));
        expect(finished).toBe(false);
    }, { maxWait: 10_000, timeout: 20_000 });
    return (await result)[0];
}
const wallets = () => [sender, first, second].map(({ walletId }) => walletId);

beforeAll(async () => {
    [sender, first, second] = await Promise.all([createAccount(`${NAME} sender`), createAccount(NAME), createAccount(NAME)]);
    tokenId = (await prisma.apiToken.create({
        data: {
            userId: sender.userId, name: "Test", prefix: "llp_test", tokenHash: crypto.randomUUID(),
            scopes: ["read", "propose"], expiresAt: new Date(Date.now() + 60 * 60_000),
        },
    })).id;
}, TIMEOUT);

beforeEach(async () => {
    await prisma.transferProposal.deleteMany({ where: { userId: sender.userId } });
    await prisma.wallet.updateMany({ where: { id: { in: wallets() } }, data: { balance: 1000 } });
    await prisma.apiToken.update({ where: { id: tokenId }, data: { revokedAt: null, expiresAt: new Date(Date.now() + 60 * 60_000) } });
}, TIMEOUT);

afterAll(async () => {
    const users = [sender, first, second].map(({ userId }) => userId);
    await prisma.transferProposal.deleteMany({ where: { userId: { in: users } } });
    await prisma.transaction.deleteMany({ where: { senderWalletId: { in: wallets() } } });
    await prisma.wallet.deleteMany({ where: { id: { in: wallets() } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
}, TIMEOUT);

describe("createProposal", () => {
    it("saves a 5 minute request without moving money", async () => {
        const proposal = await propose({ recipientWalletId: first.walletId });

        expect(proposal).toMatchObject({ status: "PENDING", receiverWalletId: first.walletId, recipientName: NAME, note: "Lunch" });
        expect(proposal.expiresAt.getTime() - Date.now()).toBeGreaterThan(4 * 60_000);
        expect(proposal.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(5 * 60_000);
        expect(await balanceOf(sender)).toBe(1000);
        expect((await listPendingProposals(sender.userId)).map(({ id }) => id)).toEqual([proposal.id]);
        expect(await listPendingProposals(first.userId)).toEqual([]);
    }, TIMEOUT);

    it("finds a unique name, and refuses a shared, unknown or own one", async () => {
        const unique = await createProposal(
            { userId: first.userId, tokenId }, { recipientName: `${NAME} sender`, amount: new Prisma.Decimal(1) },
        );
        expect(unique.receiverWalletId).toBe(sender.walletId);
        await prisma.transferProposal.delete({ where: { id: unique.id } });

        await expect(propose({ recipientName: NAME })).rejects.toMatchObject({
            status: 409, matches: [first, second].sort((a, b) => a.walletId - b.walletId)
                .map(({ walletId }) => ({ walletId, name: NAME, paidBefore: false })),
        });
        await expect(propose({ recipientName: NAME.toUpperCase() })).rejects.toMatchObject({ status: 404, message: expect.stringContaining("wallet ID") });
        await expect(propose({ recipientWalletId: 2_147_483_647 })).rejects.toMatchObject({ status: 404, message: expect.stringContaining("no wallet with this ID") });
        await expect(propose({ recipientWalletId: sender.walletId })).rejects.toMatchObject({ status: 400 });
        expect(await listPendingProposals(sender.userId)).toEqual([]);
    }, TIMEOUT);

    it("never goes over the limit, even with requests at the same moment", async () => {
        await Promise.all(Array.from({ length: MAX_PENDING_PROPOSALS - 1 }, () => insert()));
        // Neither of these counts
        await Promise.all([insert({ expiresAt: new Date() }), insert({ status: "DECLINED" })]);

        const results = await Promise.allSettled([1, 2, 3].map(() => propose({ recipientWalletId: first.walletId })));

        expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
        expect(await listPendingProposals(sender.userId)).toHaveLength(MAX_PENDING_PROPOSALS);
    }, TIMEOUT);
});

describe("approveProposal", () => {
    it("moves the money once and links the transfer, however many approvals arrive together", async () => {
        const { id } = await insert();

        const results = await Promise.allSettled([1, 2, 3].map(() => approveProposal(sender.userId, id)));

        expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
        for(const result of results)
            if(result.status === "rejected")
                expect(result.reason).toMatchObject({ status: 409, message: "This transfer request was already approved" });
        expect([await balanceOf(sender), await balanceOf(first)]).toEqual([900, 1100]);
        const saved = await prisma.transferProposal.findUniqueOrThrow({ where: { id }, include: { transaction: true } });
        expect(saved.transaction).toMatchObject({ senderWalletId: sender.walletId, receiverWalletId: first.walletId });
        expect(saved.transaction?.amount.toNumber()).toBe(100);
    }, TIMEOUT);

    it("only ever does one of approve and decline", async () => {
        const { id } = await insert();

        const [approved, declined] = await Promise.allSettled([approveProposal(sender.userId, id), declineProposal(sender.userId, id)]);

        expect(approved.status).not.toBe(declined.status);
        expect(await balanceOf(sender)).toBe(approved.status === "fulfilled" ? 900 : 1000);
    }, TIMEOUT);

    it("stays pending when the balance is too low", async () => {
        const { id } = await insert({ amount: 1000.01 });

        await expect(approveProposal(sender.userId, id)).rejects.toThrow("Insufficient balance");
        expect((await listPendingProposals(sender.userId)).map((proposal) => proposal.id)).toEqual([id]);
        expect(await balanceOf(first)).toBe(1000);
    }, TIMEOUT);

    it("refuses expired, declined and other people's requests", async () => {
        const [expired, declined, pending] = await Promise.all([
            insert({ expiresAt: new Date(Date.now() - 1) }), insert(), insert(),
        ]);
        await declineProposal(sender.userId, declined.id);

        await expect(approveProposal(sender.userId, expired.id)).rejects.toMatchObject({ status: 409, message: "This transfer request has expired" });
        await expect(approveProposal(sender.userId, declined.id)).rejects.toMatchObject({ status: 409, message: "This transfer request was already declined" });
        await expect(approveProposal(first.userId, pending.id)).rejects.toMatchObject({ status: 404 });
        await expect(declineProposal(first.userId, pending.id)).rejects.toMatchObject({ status: 404 });
        expect([await balanceOf(sender), await balanceOf(first)]).toEqual([1000, 1000]);
    }, TIMEOUT);
});

describe("revoking the token", () => {
    it("cancels only that token's waiting requests", async () => {
        const other = await prisma.apiToken.create({
            data: {
                userId: sender.userId, name: "Other", prefix: "llp_test", tokenHash: crypto.randomUUID(),
                scopes: ["read", "propose"], expiresAt: new Date(Date.now() + 60 * 60_000),
            },
        });
        const [waiting, declined, expired, others] = await Promise.all([
            insert(), insert({ status: "DECLINED" }), insert({ expiresAt: new Date(Date.now() - 1) }), insert({ apiTokenId: other.id }),
        ]);

        expect(await revokeApiToken(first.userId, tokenId)).toBe(false);
        expect(await statusOf(waiting.id)).toBe("PENDING");
        expect(await revokeApiToken(sender.userId, tokenId)).toBe(true);
        expect(await revokeApiToken(sender.userId, tokenId)).toBe(false);

        expect(await Promise.all([waiting, declined, expired, others].map(({ id }) => statusOf(id))))
            .toEqual(["CANCELLED", "DECLINED", "PENDING", "PENDING"]);
        expect((await listPendingProposals(sender.userId)).map(({ id }) => id)).toEqual([others.id]);
        await expect(approveProposal(sender.userId, waiting.id)).rejects.toMatchObject({
            status: 409, message: "This transfer request was cancelled because its token was revoked",
        });
        expect(await balanceOf(sender)).toBe(1000);
    }, TIMEOUT);

    it.each([
        ["revoked", () => ({ revokedAt: new Date() })],
        ["expired", () => ({ expiresAt: new Date(Date.now() - 1) })],
    ])("a request that is still pending can't be approved once its token is %s", async (_, change) => {
        const { id } = await insert();
        await prisma.apiToken.update({ where: { id: tokenId }, data: change() });

        await expect(approveProposal(sender.userId, id)).rejects.toMatchObject({
            status: 409, message: "The token that made this transfer request no longer works",
        });
        expect(await listPendingProposals(sender.userId)).toEqual([]);
        expect(await statusOf(id)).toBe("PENDING");
        expect(await balanceOf(sender)).toBe(1000);
    }, TIMEOUT);

    it("makes a new request wait for an unfinished revoke, then refuses it", async () => {
        const result = await duringRevoke(() => propose({ recipientWalletId: first.walletId }));

        expect(result).toMatchObject({ status: "rejected", reason: { status: 401 } });
        expect(await prisma.transferProposal.count({ where: { userId: sender.userId } })).toBe(0);
    }, TIMEOUT);

    it("makes an approval wait for an unfinished revoke, then refuses it", async () => {
        const { id } = await insert();

        const result = await duringRevoke(() => approveProposal(sender.userId, id));

        expect(result).toMatchObject({ status: "rejected", reason: { status: 409 } });
        expect(await balanceOf(sender)).toBe(1000);
    }, TIMEOUT);

    it("ends as either paid or cancelled when it meets an approval", async () => {
        const { id } = await insert();

        const [approved, revoked] = await Promise.allSettled([approveProposal(sender.userId, id), revokeApiToken(sender.userId, tokenId)]);

        expect(revoked).toEqual({ status: "fulfilled", value: true });
        const paid = approved.status === "fulfilled";
        expect(await statusOf(id)).toBe(paid ? "APPROVED" : "CANCELLED");
        expect(await balanceOf(sender)).toBe(paid ? 900 : 1000);
    }, TIMEOUT);
});

describe("a request from the website's chat", () => {
    const fromChat = () => createProposal({ userId: sender.userId, tokenId: null }, { recipientWalletId: first.walletId, amount: new Prisma.Decimal(100) });

    it("needs no token, waits with the others and moves money only when approved", async () => {
        const { id } = await fromChat();
        expect(await listPendingProposals(sender.userId)).toMatchObject([{ id, apiToken: null }]);
        expect(await balanceOf(sender)).toBe(1000);

        // Revoking a token must not touch it
        await revokeApiToken(sender.userId, tokenId);
        expect(await statusOf(id)).toBe("PENDING");

        await approveProposal(sender.userId, id);
        expect([await balanceOf(sender), await balanceOf(first)]).toEqual([900, 1100]);
        await expect(approveProposal(sender.userId, id)).rejects.toThrow();
        expect(await balanceOf(sender)).toBe(900);
    }, TIMEOUT);

    it("counts towards the same limit as requests from tokens", async () => {
        await Promise.all(Array.from({ length: MAX_PENDING_PROPOSALS - 1 }, () => insert()));
        await fromChat();
        await expect(fromChat()).rejects.toThrow();
    }, TIMEOUT);
});

it("tells the owner what became of a request", async () => {
    const waiting = await insert();
    const expired = await insert({ expiresAt: new Date(Date.now() - 1) });
    const declined = await insert({ status: "DECLINED" });
    const cancelled = await insert({ status: "CANCELLED" });
    const look = (id: number, userId = sender.userId) => getProposalStatus(userId, id);

    expect(await look(waiting.id)).toBe("pending");
    await approveProposal(sender.userId, waiting.id);
    expect(await look(waiting.id)).toBe("approved");
    expect([await look(expired.id), await look(declined.id), await look(cancelled.id)]).toEqual(["expired", "declined", "cancelled"]);
    expect(await look(waiting.id, first.userId)).toBeNull();
}, TIMEOUT);
