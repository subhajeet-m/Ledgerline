import { redirect } from "next/navigation";
import Heading from "@/components/Heading";
import SubHeading from "@/components/SubHeading";
import TokenHelp from "@/components/TokenHelp";
import TokenManager from "@/components/TokenManager";
import { getApiTokenStatus, listApiTokens } from "@/lib/apiToken";
import { getCookieSession } from "@/lib/session";

export default async function TokensPage(){
    const session = await getCookieSession();
    if(!session)
        redirect("/signin");

    const tokens = await listApiTokens(session.userId);
    const serialized = tokens.map((token)=>({
        id: token.id,
        name: token.name,
        prefix: token.prefix,
        scopes: token.scopes,
        status: getApiTokenStatus(token),
        createdAt: token.createdAt.toISOString(),
        lastUsedAt: token.lastUsedAt?.toISOString()??null,
        expiresAt: token.expiresAt.toISOString(),
    }));

    return (
        <div className="space-y-4">
            <div>
                <Heading title="API Tokens" />
                <SubHeading subheading="Let other apps read your balance and transactions. Tokens can't send money: at most they can ask you to approve a transfer. They expire after 30 days." />
            </div>
            <TokenManager tokens={serialized} />
            <TokenHelp />
        </div>
    )
}
