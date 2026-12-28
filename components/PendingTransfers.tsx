'use client';

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { formatINR } from "@/lib/format";
import { ApiErrorResponse, TransferProposalItem } from "@/types";

const REFRESH_MS = 10_000;

function formatTimeLeft(ms: number){
    const seconds = Math.ceil(ms/1000);
    return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2, "0")}`;
}

export default function PendingTransfers({proposals}: {proposals: TransferProposalItem[]}){
    const router = useRouter();
    // Empty until the page runs in the browser, because the server's clock would give different HTML
    const [now, setNow] = useState<number | null>(null);
    const [busy, setBusy] = useState<{id: number; action: "approve" | "decline"} | null>(null);

    useEffect(()=>{
        const clock = setInterval(()=>setNow(Date.now()), 1000);
        // Picks up requests that arrive while the page is open
        const refresh = setInterval(()=>{ if(!document.hidden) router.refresh(); }, REFRESH_MS);
        return ()=>{
            clearInterval(clock);
            clearInterval(refresh);
        };
    }, [router]);

    const resolve = async (proposal: TransferProposalItem, action: "approve" | "decline")=>{
        setBusy({id: proposal.id, action});
        try{
            const res = await fetch(`/api/transfer-proposals/${proposal.id}/${action}`, {method: "POST"});
            if(res.ok)
                toast.add(action==="approve"
                    ? {title: `Sent ${formatINR(proposal.amount)} to ${proposal.recipientName}`, type: "success"}
                    : {title: "Transfer declined. No money moved.", type: "info"});
            else if(res.status===401)
                toast.add({title: "Your session has expired. Reload the page and try again.", type: "error"});
            else{
                // An unexpected server error may not have a JSON body
                const body: ApiErrorResponse | null = await res.json().catch(()=>null);
                toast.add({title: body?.error??"Something went wrong. Please try again.", type: "error"});
            }
        }
        catch{
            toast.add({title: "Couldn't reach Ledgerline. Check your connection and try again.", type: "error"});
        }
        finally{
            setBusy(null);
            router.refresh();
        }
    };

    if(proposals.length===0)
        return (
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm text-center text-sm text-muted-foreground">
                Nothing is waiting for your approval
            </div>
        );

    return (
        <ul className="space-y-3">
            {proposals.map((proposal)=>{
                const timeLeft = now===null? null: Date.parse(proposal.expiresAt)-now;
                const expired = timeLeft!==null && timeLeft<=0;
                return (
                    <li key={proposal.id} className="rounded-xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-base font-semibold text-foreground break-words">To <bdi>{proposal.recipientName}</bdi></p>
                                <p className="text-sm text-muted-foreground">Wallet ID {proposal.recipientWalletId}</p>
                            </div>
                            <p className="shrink-0 text-lg font-bold text-foreground">{formatINR(proposal.amount)}</p>
                        </div>
                        {proposal.note && <p className="text-sm text-foreground break-words">Note: <bdi>{proposal.note}</bdi></p>}
                        <p className="text-xs text-muted-foreground break-words">
                            Requested by <bdi>{proposal.tokenName}</bdi>
                            {timeLeft!==null && ` · ${expired? "Expired": `Expires in ${formatTimeLeft(timeLeft)}`}`}
                        </p>
                        <div className="flex gap-2">
                            <Button disabled={busy!==null || expired} onClick={()=>resolve(proposal, "approve")}>
                                {busy?.id===proposal.id && busy.action==="approve" && <Loader2 className="animate-spin" />}
                                Approve
                            </Button>
                            <Button variant="outline" disabled={busy!==null || expired} onClick={()=>resolve(proposal, "decline")}>
                                {busy?.id===proposal.id && busy.action==="decline" && <Loader2 className="animate-spin" />}
                                Decline
                            </Button>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
