import { describe, expect, it } from "vitest";
import { safeRedirect } from "@/lib/safeRedirect";

const REQUEST = "https://ledgerline.test/api/auth/refresh?redirect=x";

describe("safeRedirect", () => {
    it("keeps a path on this site, with its query", () => {
        expect(safeRedirect("/transactions?page=2", REQUEST).href).toBe("https://ledgerline.test/transactions?page=2");
    });

    for (const path of [
        null, "", "dashboard", "//evil.com", "/\\evil.com", "/\\/evil.com", "/\t/evil.com", "/\n/evil.com",
        "https://evil.com", "javascript:alert(1)", "//", "/\\",
    ]) {
        it(`sends ${JSON.stringify(path)} to the dashboard`, () => {
            expect(safeRedirect(path, REQUEST).href).toBe("https://ledgerline.test/dashboard");
        });
    }
});
