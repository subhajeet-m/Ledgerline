import { describe, expect, it } from "vitest";
import { readApiError } from "@/lib/apiError";

describe("readApiError", () => {
    it("passes on the server's message and field errors", async () => {
        const body = { error: "Please enter valid details", fieldErrors: { email: ["Invalid email"] } };
        expect(await readApiError(Response.json(body, { status: 400 }))).toEqual(body);
    });

    for (const [name, body] of [
        ["an empty reply", null], ["an HTML page", "<html>Error</html>"], ["JSON null", "null"],
        ["JSON without an error", "{}"], ["an error that isn't text", '{"error":{"code":1}}'],
    ] as const) {
        it(`uses the fallback for ${name}`, async () => {
            expect(await readApiError(new Response(body, { status: 500 }), "Try later")).toEqual({ error: "Try later" });
        });
    }
});
