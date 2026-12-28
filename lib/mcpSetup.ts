export const MCP_REPO_URL = "https://github.com/subhajeet-m/Ledgerline-MCP";
export const MCP_PATH_PLACEHOLDER = "/path/to/Ledgerline-MCP/build/index.js";

// The text for Claude Desktop's config file. It contains the token, so treat it as a secret too.
export function mcpSetup(siteUrl: string, token: string): string{
    return JSON.stringify({
        mcpServers: {
            ledgerline: {
                command: "node",
                args: [MCP_PATH_PLACEHOLDER],
                env: {LEDGERLINE_URL: siteUrl, LEDGERLINE_API_TOKEN: token},
            },
        },
    }, null, 2);
}
