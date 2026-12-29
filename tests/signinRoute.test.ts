import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The database, rate limit and password comparison are faked
const mocks = vi.hoisted(() => ({ findUser: vi.fn(), createRefreshToken: vi.fn(), compare: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
    prisma: { user: { findUnique: mocks.findUser }, refreshToken: { create: mocks.createRefreshToken } },
}));
vi.mock("@/lib/ratelimit", () => ({ signinLimiter: { limit: async () => ({ success: true }) } }));
vi.mock("bcrypt", () => ({ default: { hashSync: () => "dummy-hash", compare: mocks.compare } }));

import { POST as signin } from "@/app/api/auth/signin/route";

const send = () => signin(new NextRequest("http://localhost/api/auth/signin", {
    method: "POST",
    body: JSON.stringify({ email: "demo-shop@ledgerline.example", password: "Abcd@1234" }),
}));

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("JWT_ACCESS_SECRET", "test-secret");
    vi.stubEnv("JWT_REFRESH_SECRET", "other-test-secret");
});

it("never signs in to an account without a password, even if the dummy password is guessed", async () => {
    mocks.findUser.mockResolvedValue({ id: 1, email: "demo-shop@ledgerline.example", password: null });
    mocks.compare.mockResolvedValue(true);

    const res = await send();
    expect(res.status).toBe(401);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(mocks.createRefreshToken).not.toHaveBeenCalled();
});

it("signs in with the right password", async () => {
    mocks.findUser.mockResolvedValue({ id: 1, email: "priya@example.com", password: "real-hash" });
    mocks.compare.mockResolvedValue(true);

    expect((await send()).status).toBe(200);
    expect(mocks.compare).toHaveBeenCalledWith("Abcd@1234", "real-hash");
});
