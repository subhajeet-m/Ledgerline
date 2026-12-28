import { MCP_REPO_URL } from "@/lib/mcpSetup";

const code = "rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground break-words";

export default function TokenHelp(){
    return (
        <section aria-labelledby="token-help" className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <h2 id="token-help" className="font-medium">How to use a token</h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground text-pretty">
                A token is a limited key you give to an app, so you never share your password. With one, an AI assistant such as Claude
                can answer questions about your wallet. It can&apos;t send money or approve a transfer.
            </p>
            <ol className="mt-4 max-w-prose list-decimal space-y-3 pl-5 text-sm marker:font-medium marker:text-primary">
                <li>
                    Download the <a href={MCP_REPO_URL} className="font-medium text-primary underline underline-offset-4">Ledgerline MCP server</a>, which
                    connects the AI to Ledgerline. In its folder, run <code className={code}>npm install</code> and then <code className={code}>npm run build</code>.
                </li>
                <li>Create a token on this page, then choose <strong className="font-medium">Copy setup</strong>.</li>
                <li>
                    In Claude Desktop, open Settings, Developer, Edit Config. Paste the setup, and change the path in it to where
                    you put the server. If the file already has other servers, add only the <code className={code}>ledgerline</code> part.
                </li>
                <li>Quit Claude Desktop completely and open it again. Then ask &ldquo;What&apos;s my Ledgerline balance?&rdquo;</li>
            </ol>
        </section>
    );
}
