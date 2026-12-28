import { expect, it } from "vitest";
import { MCP_PATH_PLACEHOLDER, mcpSetup } from "@/lib/mcpSetup";

it("gives Claude Desktop everything the MCP server needs", () => {
    const setup = JSON.parse(mcpSetup("https://ledgerline.test", "llp_example"));

    // The variable names must match src/config.ts in ledgerline-mcp
    expect(setup.mcpServers.ledgerline).toEqual({
        command: "node",
        args: [MCP_PATH_PLACEHOLDER],
        env: { LEDGERLINE_URL: "https://ledgerline.test", LEDGERLINE_API_TOKEN: "llp_example" },
    });
});
