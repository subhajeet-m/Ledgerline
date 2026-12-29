'use client';

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { formatINR } from "@/lib/format";
import { ChatProposal, ProposalStatus } from "@/types";

const CHECK_MS = 10_000;

const OUTCOMES: Record<ProposalStatus, string> = {
    pending: "No money has moved. This request expires 5 minutes after you asked.",
    approved: "Approved. The money was sent.",
    declined: "You declined this. No money moved.",
    expired: "This request expired. No money moved.",
    cancelled: "This request was cancelled. No money moved.",
};

// The user decides on another page or in another tab, so the card asks the server what happened.
// It checks when the panel opens, and then every few seconds while the request is still waiting.
export default function ChatProposalCard({proposal, onReview}: {proposal: ChatProposal; onReview: ()=> void}){
    const [status, setStatus] = useState<ProposalStatus | null>(null);
    const {id} = proposal;
    const decided = status!==null && status!=="pending";

    useEffect(()=>{
        if(decided)
            return;
        let closed = false;
        const check = async ()=>{
            try{
                const res = await fetch(`/api/transfer-proposals/${id}`);
                if(res.ok && !closed)
                    setStatus((await res.json()).status);
            }
            catch{
                // Offline: the next check tries again
            }
        };
        void check();
        const timer = setInterval(()=>{ if(!document.hidden) void check(); }, CHECK_MS);
        return ()=>{
            closed = true;
            clearInterval(timer);
        };
    }, [id, decided]);

    return (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-semibold break-words">To <bdi>{proposal.recipientName}</bdi></p>
                    <p className="text-xs text-muted-foreground">Wallet ID {proposal.recipientWalletId}</p>
                </div>
                <p className="shrink-0 font-bold">{formatINR(proposal.amount)}</p>
            </div>
            {/* Until the first check it doesn't claim either way: the request may already be decided */}
            <p className="text-xs text-muted-foreground">{status? OUTCOMES[status]: "Checking this request…"}</p>
            {!decided && <Link href="/transfer/pending" onClick={onReview} className={buttonVariants({size: "sm"})}>Review and approve</Link>}
        </div>
    );
}
