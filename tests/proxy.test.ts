import { describe, expect, it } from "vitest";
import { config } from "@/proxy";

// Next.js runs the login check only on paths that match this pattern
const needsLogin = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

describe("login check", () => {
    // Link previews, browser tabs and analytics load these without a login
    for (const path of ["/", "/signin", "/signup", "/opengraph-image", "/icon", "/_vercel/insights/script.js", "/robots.txt"]) {
        it(`leaves ${path} public`, () => expect(needsLogin(path)).toBe(false));
    }

    for (const path of ["/dashboard", "/transfer", "/transfer/pending", "/transactions", "/settings/tokens"]) {
        it(`protects ${path}`, () => expect(needsLogin(path)).toBe(true));
    }
});
