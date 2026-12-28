import { beforeEach, describe, expect, it, vi } from "vitest";

// The database is faked, so these tests never connect to anything.
const db = vi.hoisted(() => ({ create: vi.fn(), findUnique: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { apiToken: db } }));

import { createApiToken, generateApiToken, getApiTokenStatus, hashApiToken, resolveApiToken } from "@/lib/apiToken";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

beforeEach(() => {
    vi.resetAllMocks();
});

describe("createApiToken", () => {
    it("stores the hash, never the plain token, with read-only scope and a 30-day expiry", async () => {
        db.create.mockResolvedValue({ id: 1 });
        const before = Date.now();
        const { token } = await createApiToken(7, "My laptop");
        const after = Date.now();

        expect(token).toMatch(/^llp_[A-Za-z0-9_-]{43}$/);

        const { data, select } = db.create.mock.calls[0][0];
        expect(data).toMatchObject({
            userId: 7,
            name: "My laptop",
            prefix: token.slice(0, 8),
            tokenHash: hashApiToken(token),
            scopes: ["read"],
        });
        expect(JSON.stringify(data)).not.toContain(token);
        expect(data.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 30 * DAY);
        expect(data.expiresAt.getTime()).toBeLessThanOrEqual(after + 30 * DAY);
        expect(select.tokenHash).toBeUndefined();
    });

    // "transfer" would let a token move money without the user
    it("adds the propose scope only when asked, and never transfer", async () => {
        db.create.mockResolvedValue({ id: 1 });
        await createApiToken(7, "Claude", { canPropose: true });

        expect(db.create.mock.calls[0][0].data.scopes).toEqual(["read", "propose"]);
    });
});

describe("getApiTokenStatus", () => {
    const past = new Date(Date.now() - MINUTE);
    const future = new Date(Date.now() + MINUTE);

    it.each([
        ["active", { revokedAt: null, expiresAt: future }],
        ["expired", { revokedAt: null, expiresAt: past }],
        ["revoked", { revokedAt: past, expiresAt: future }],
        ["revoked", { revokedAt: past, expiresAt: past }],
    ])("is %s for %j", (status, token) => {
        expect(getApiTokenStatus(token)).toBe(status);
    });
});

describe("resolveApiToken", () => {
    const { token } = generateApiToken();
    const row = (changes = {}) => ({
        id: 1, userId: 7, scopes: ["read"], revokedAt: null, lastUsedAt: new Date(),
        expiresAt: new Date(Date.now() + DAY), ...changes,
    });

    it("returns the owner and scopes for a valid token, looked up by hash", async () => {
        db.findUnique.mockResolvedValue(row());

        expect(await resolveApiToken(token)).toEqual({ userId: 7, tokenId: 1, scopes: ["read"] });
        expect(db.findUnique).toHaveBeenCalledWith({ where: { tokenHash: hashApiToken(token) } });
    });

    it.each([
        ["unknown", null],
        ["revoked", row({ revokedAt: new Date() })],
        ["expired", row({ expiresAt: new Date(Date.now() - 1) })],
    ])("rejects an %s token without marking it as used", async (_, found) => {
        db.findUnique.mockResolvedValue(found);

        expect(await resolveApiToken(token)).toBeNull();
        expect(db.update).not.toHaveBeenCalled();
    });

    it("rejects the old llk_ prefix without a database lookup", async () => {
        expect(await resolveApiToken(token.replace("llp_", "llk_"))).toBeNull();
        expect(db.findUnique).not.toHaveBeenCalled();
    });

    it("updates lastUsedAt at most once a minute", async () => {
        db.findUnique.mockResolvedValueOnce(row({ lastUsedAt: new Date(Date.now() - MINUTE / 2) }));
        await resolveApiToken(token);
        expect(db.update).not.toHaveBeenCalled();

        db.findUnique.mockResolvedValueOnce(row({ lastUsedAt: new Date(Date.now() - 2 * MINUTE) }));
        await resolveApiToken(token);
        expect(db.update).toHaveBeenCalledTimes(1);
    });
});
