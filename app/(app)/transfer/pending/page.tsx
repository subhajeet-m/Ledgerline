import { redirect } from "next/navigation";
import Heading from "@/components/Heading";
import PendingTransfers from "@/components/PendingTransfers";
import SubHeading from "@/components/SubHeading";
import { getCookieSession } from "@/lib/session";
import { listPendingProposals } from "@/lib/transferProposal";

export default async function PendingTransfersPage(){
    const session = await getCookieSession();
    if(!session)
        redirect("/signin");

    const proposals = (await listPendingProposals(session.userId)).map((proposal)=>({
        id: proposal.id,
        recipientName: proposal.receiverWallet.user.name,
        recipientWalletId: proposal.receiverWalletId,
        amount: proposal.amount.toFixed(2),
        note: proposal.note,
        tokenName: proposal.apiToken?.name??"the Ledgerline chat",
        expiresAt: proposal.expiresAt.toISOString(),
    }));

    return (
        <div className="space-y-4">
            <div>
                <Heading title="Pending Transfers" />
                <SubHeading subheading="Transfers requested in the chat or by apps with your API tokens. No money moves unless you approve." />
            </div>
            <PendingTransfers proposals={proposals} />
        </div>
    )
}
