import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The database is faked. Validation, password hashing and tokens are real.
const mocks = vi.hoisted(() => ({ createUser: vi.fn(), createRefreshToken: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
    prisma: { user: { create: mocks.createUser }, refreshToken: { create: mocks.createRefreshToken } },
}));

import { POST as signup } from "@/app/api/auth/signup/route";
import { DEMO_BALANCE } from "@/lib/wallet";

it("starts a new wallet with the demo money, whatever the request says", async () => {
    vi.stubEnv("JWT_ACCESS_SECRET", "test-secret");
    vi.stubEnv("JWT_REFRESH_SECRET", "other-test-secret");
    mocks.createUser.mockResolvedValue({ id: 1, email: "priya@example.com" });

    const res = await signup(new NextRequest("http://localhost/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
            name: "Priya", email: "priya@example.com", password: "Abcd@1234", confirmPassword: "Abcd@1234",
            balance: 999_999, wallet: { create: { balance: 999_999 } },
        }),
    }));

    expect(res.status).toBe(201);
    expect(DEMO_BALANCE).toBe(10_000);
    expect(mocks.createUser.mock.calls[0][0].data.wallet).toEqual({ create: { balance: DEMO_BALANCE } });
});
