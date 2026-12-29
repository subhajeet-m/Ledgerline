'use client';

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Loader2, MessageCircle, SendHorizontal, XIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { readApiError } from "@/lib/apiError";
import { formatINR } from "@/lib/format";
import { MAX_HISTORY, MAX_QUESTION_LENGTH } from "@/lib/validation/chat.schema";
import { ChatMessage, ChatProposal } from "@/types";

type Item = ChatMessage & {proposals?: ChatProposal[]};

const SUGGESTIONS = ["What's my balance?", "What did I spend this month?", "Show my recent transactions", "Send ₹200 to Demo Shop"];
// The request may have been created even though its reply was lost
const LOST_REPLY = "Couldn't get an answer. Check your connection and try again. If you asked for a transfer, look at the Pending page first.";

// The conversation lives only here, in memory: it survives moving between pages, but not a reload
export default function ChatPanel({isClaude}: {isClaude: boolean}){
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<Item[]>([]);
    const [question, setQuestion] = useState("");
    const [waiting, setWaiting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const end = useRef<HTMLDivElement>(null);

    useEffect(()=>{
        end.current?.scrollIntoView({block: "end"});
    }, [items, waiting, error, open]);

    const ask = async (text: string)=>{
        if(!text || waiting)
            return;
        const asked: Item[] = [...items, {role: "user", text}];
        setItems(asked);
        setQuestion("");
        setError(null);
        setWaiting(true);
        input.current?.focus();

        // A failed question goes back into the box, so it can be sent again
        const fail = (message: string)=>{
            setItems(items);
            setQuestion(text);
            setError(message);
        };
        try{
            const res = await fetch("/api/chat", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({messages: asked.slice(-MAX_HISTORY).map(({role, text})=>({role, text}))}),
            });
            if(!res.ok)
                return fail((await readApiError(res, LOST_REPLY)).error);

            const {reply, proposals}: {reply: string; proposals: ChatProposal[]} = await res.json();
            setItems([...asked, {role: "assistant", text: reply, proposals}]);
            // Shows the new request on the page behind the panel
            if(proposals.length>0)
                router.refresh();
        }
        catch{
            fail(LOST_REPLY);
        }
        finally{
            setWaiting(false);
        }
    };

    const submit = (event: FormEvent)=>{
        event.preventDefault();
        void ask(question.trim());
    };
    const onKeyDown = (event: KeyboardEvent)=>{
        // isComposing: Enter is also used to pick a word when typing in some languages
        if(event.key==="Enter" && !event.shiftKey && !event.nativeEvent.isComposing){
            event.preventDefault();
            void ask(question.trim());
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button variant="outline" />}><MessageCircle aria-hidden="true" />Ask</DialogTrigger>
            <DialogPortal>
                <DialogOverlay />
                <DialogPrimitive.Popup
                    initialFocus={input}
                    className="fixed inset-y-0 right-0 z-50 flex h-dvh w-full flex-col bg-popover text-sm text-popover-foreground outline-none sm:w-105 sm:border-l sm:border-border sm:shadow-lg data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
                >
                    <div className="flex items-start justify-between gap-3 border-b border-border p-4">
                        <div className="space-y-1.5">
                            <DialogTitle>Ask Ledgerline</DialogTitle>
                            <DialogDescription className="text-xs">
                                {isClaude
                                    ? "Answers come from Claude, an AI by Anthropic, and can be wrong. It can request a transfer, but only you can approve it."
                                    : "Demo mode: a script answers a few set questions. It can request a transfer, but only you can approve it."}
                            </DialogDescription>
                        </div>
                        <DialogClose render={<Button variant="ghost" size="icon-sm" />}><XIcon /><span className="sr-only">Close</span></DialogClose>
                    </div>

                    {/* Focusable, so the keyboard can scroll it */}
                    <div role="log" aria-label="Conversation" tabIndex={0} className="flex-1 space-y-3 overflow-y-auto p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                        {items.length===0 && (
                            <div className="space-y-2">
                                <p className="text-muted-foreground">Ask about your balance, your spending or your transactions.</p>
                                <div className="flex flex-col items-start gap-2">
                                    {SUGGESTIONS.map((text)=>
                                        <Button key={text} variant="outline" size="sm" onClick={()=>ask(text)}>{text}</Button>)}
                                </div>
                            </div>
                        )}
                        {items.map((item, index)=>(
                            <div key={index} className={item.role==="user"? "flex justify-end": "space-y-2"}>
                                {/* Plain text on purpose: a link or image in an answer would never be shown as one */}
                                <p className={`w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 ${item.role==="user"? "bg-primary text-primary-foreground": "bg-muted text-foreground"}`}>
                                    <span className="sr-only">{item.role==="user"? "You: ": "Assistant: "}</span>{item.text}
                                </p>
                                {item.proposals?.map((proposal)=>(
                                    <div key={proposal.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="font-semibold break-words">To <bdi>{proposal.recipientName}</bdi></p>
                                                <p className="text-xs text-muted-foreground">Wallet ID {proposal.recipientWalletId}</p>
                                            </div>
                                            <p className="shrink-0 font-bold">{formatINR(proposal.amount)}</p>
                                        </div>
                                        <p className="text-xs text-muted-foreground">No money has moved. This request expires 5 minutes after you asked.</p>
                                        <Link href="/transfer/pending" onClick={()=>setOpen(false)} className={buttonVariants({size: "sm"})}>Review and approve</Link>
                                    </div>
                                ))}
                            </div>
                        ))}
                        {waiting && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Thinking…</p>}
                        {error && <p role="alert" className="text-destructive">{error}</p>}
                        <div ref={end} />
                    </div>

                    <form onSubmit={submit} className="flex items-end gap-2 border-t border-border p-4">
                        <textarea
                            ref={input}
                            aria-label="Your question"
                            placeholder="Ask a question"
                            rows={2}
                            maxLength={MAX_QUESTION_LENGTH}
                            value={question}
                            onChange={(event)=>setQuestion(event.target.value)}
                            onKeyDown={onKeyDown}
                            // 16px on phones: iPhones zoom in on anything smaller
                            className="flex-1 resize-none rounded-lg border border-input bg-card px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
                        />
                        <Button type="submit" size="icon" disabled={waiting || !question.trim()}><SendHorizontal /><span className="sr-only">Send</span></Button>
                    </form>
                </DialogPrimitive.Popup>
            </DialogPortal>
        </Dialog>
    );
}
