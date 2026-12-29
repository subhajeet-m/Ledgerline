import { afterEach, expect, it, vi } from "vitest";
import nextConfig from "@/next.config";

afterEach(() => vi.unstubAllEnvs());

async function load(env: "production" | "development") {
    vi.stubEnv("NODE_ENV", env);
    const [rule] = await nextConfig.headers!();
    const headers = Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]));
    const csp = Object.fromEntries(headers["Content-Security-Policy"].split("; ").map((part) => {
        const [name, ...sources] = part.split(" ");
        return [name, sources];
    }));
    return { source: rule.source, headers, csp };
}

it("covers every path", async () => {
    expect((await load("production")).source).toBe("/(.*)");
});

it("lets no other site embed the app or supply its scripts in production", async () => {
    const { headers, csp } = await load("production");

    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(csp["script-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp["connect-src"]).toEqual(["'self'"]);
    expect(csp["object-src"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
    expect(csp["form-action"]).toEqual(["'self'"]);
});

it("sends the other security headers", async () => {
    const { headers } = await load("production");

    expect(headers["Strict-Transport-Security"]).toMatch(/^max-age=63072000/);
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
});

it("allows eval only in development, where React needs it", async () => {
    expect((await load("development")).csp["script-src"]).toContain("'unsafe-eval'");
    expect((await load("production")).csp["script-src"]).not.toContain("'unsafe-eval'");
});
