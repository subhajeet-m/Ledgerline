'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, Loader2 } from "lucide-react";
import FormButton from "@/components/FormButton";
import InputBox from "@/components/InputBox";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { mcpSetup } from "@/lib/mcpSetup";
import { createTokenSchema, CreateTokenType } from "@/lib/validation/token.schema";
import { ApiErrorResponse, ApiTokenItem } from "@/types";

const SESSION_EXPIRED = "Your session has expired. Reload the page and try again.";
const CONNECTION_FAILED = "Couldn't reach Ledgerline. Check your connection and try again.";

// The fixed time zone keeps server and browser output identical, which React needs when it hydrates
const formatDate = (iso: string)=>
    new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
    });

const statusStyles: Record<ApiTokenItem["status"], string> = {
    active: "bg-green-100 text-green-700",
    expired: "bg-muted text-muted-foreground",
    revoked: "bg-red-100 text-red-700",
};

export default function TokenManager({tokens}: {tokens: ApiTokenItem[]}){
    const router = useRouter();
    const {
        register,
        handleSubmit,
        reset,
        setError,
        formState: {errors, isSubmitting}
    } = useForm<CreateTokenType>({
        resolver: zodResolver(createTokenSchema),
        defaultValues: {name: "", canPropose: false},
    });

    const [formError, setFormError] = useState<string | null>(null);
    // The only place the full token exists in the browser. It's gone after Done, a reload or leaving the page.
    const [newToken, setNewToken] = useState<{name: string; token: string; scopes: string[]} | null>(null);
    const [copied, setCopied] = useState<"token" | "setup" | null>(null);
    const [pendingRevoke, setPendingRevoke] = useState<ApiTokenItem | null>(null);
    const [isRevoking, setIsRevoking] = useState(false);

    const onCreate = async (data: CreateTokenType)=>{
        setFormError(null);

        let res;
        try{
            res = await fetch('/api/tokens', {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(data),
            });
        }
        catch{
            setFormError(CONNECTION_FAILED);
            return;
        }

        if(!res.ok){
            if(res.status===401){
                setFormError(SESSION_EXPIRED);
                return;
            }
            // An unexpected server error may not have a JSON body
            const body: ApiErrorResponse | null = await res.json().catch(()=>null);
            const nameError = body?.fieldErrors?.name?.[0];
            if(nameError)
                setError("name", {type: "server", message: nameError});
            else
                setFormError(body?.error??"Couldn't create the token. Please try again.");
            return;
        }

        const created: {name: string; token: string; scopes: string[]} = await res.json();
        setNewToken({name: created.name, token: created.token, scopes: created.scopes});
        setCopied(null);
        reset();
        router.refresh();
    };

    const copy = async (what: "token" | "setup", text: string)=>{
        try{
            await navigator.clipboard.writeText(text);
            setCopied(what);
        }
        catch{
            toast.add({title: "Couldn't copy. Select the text and copy it yourself.", type: "error"});
        }
    };

    const confirmRevoke = async ()=>{
        if(!pendingRevoke) return;
        setIsRevoking(true);

        try{
            const res = await fetch(`/api/tokens/${pendingRevoke.id}`, {method: "DELETE"});
            if(res.ok)
                toast.add({title: "Token revoked", type: "success"});
            else if(res.status===401)
                toast.add({title: SESSION_EXPIRED, type: "error"});
            else if(res.status===404)
                toast.add({title: "This token was already revoked", type: "info"});
            else
                toast.add({title: "Couldn't revoke the token. Please try again.", type: "error"});

            if(res.ok || res.status===404)
                router.refresh();
        }
        catch{
            toast.add({title: CONNECTION_FAILED, type: "error"});
        }
        finally{
            setPendingRevoke(null);
            setIsRevoking(false);
        }
    };

    // newToken only exists after a click, so this never runs on the server, where window is missing
    const setup = newToken && mcpSetup(window.location.origin, newToken.token);

    return (
        <>
        {newToken && setup? (
            <div className="rounded-xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-3">
                <p role="status" className="text-sm text-foreground">
                    <strong>{newToken.name}</strong> is ready. Copy the token now: you won&apos;t see it again.
                </p>
                <code className="block break-all select-all rounded-sm bg-muted p-3 text-sm text-foreground">{newToken.token}</code>
                <p className="text-xs text-muted-foreground">Treat it like a password. Anyone who has it can read your balance and transactions{newToken.scopes.includes("propose") && ", and ask you to approve transfers"}.</p>
                <div className="space-y-1.5 border-t border-border pt-3">
                    <h2 className="text-sm font-medium">Setup for Claude Desktop</h2>
                    <p className="text-xs text-muted-foreground">Your token is already in it. Change the path to where you put the MCP server. On Windows, write it with / or \\.</p>
                    <pre tabIndex={0} aria-label="Setup for Claude Desktop" className="overflow-x-auto rounded-lg bg-muted p-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><code>{setup}</code></pre>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button onClick={()=>copy("setup", setup)}>
                        {copied==="setup"? <Check />:<Copy />}
                        {copied==="setup"? "Copied":"Copy setup"}
                    </Button>
                    <Button variant="outline" onClick={()=>copy("token", newToken.token)}>
                        {copied==="token"? <Check />:<Copy />}
                        {copied==="token"? "Copied":"Copy token"}
                    </Button>
                    <Button variant="outline" onClick={()=>setNewToken(null)}>Done</Button>
                </div>
            </div>
        ):(
            <form onSubmit={handleSubmit(onCreate)} className="rounded-xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-3.5">
                {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
                <InputBox
                label="Token name"
                id="name"
                error={errors.name?.message}
                placeholder="For example, MCP server"
                disabled={isSubmitting}
                {...register("name")} />
                <label className="flex items-start gap-2 text-sm text-foreground">
                    <input type="checkbox" className="mt-0.5" disabled={isSubmitting} {...register("canPropose")} />
                    Let it request transfers. Nothing is sent until you approve it on the Pending page.
                </label>
                <FormButton buttonText="Create token" disabled={isSubmitting} />
            </form>
        )}

        {tokens.length===0? (
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm text-center text-sm text-muted-foreground">
                No tokens yet
            </div>
        ):(
            <ul className="rounded-xl border border-border bg-card shadow-sm divide-y divide-border">
                {tokens.map((token)=>(
                    <li key={token.id} className="flex items-center justify-between gap-3 p-3 sm:p-4">
                        <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-foreground truncate">{token.name}</p>
                                <span className={`shrink-0 text-xs rounded-full px-2 py-0.5 capitalize ${statusStyles[token.status]}`}>{token.status}</span>
                            </div>
                            <p className="text-xs text-muted-foreground"><code>{token.prefix}…</code> · Access: {token.scopes.join(", ")}</p>
                            <p className="text-xs text-muted-foreground">
                                Created {formatDate(token.createdAt)}
                                {" · "}{token.lastUsedAt? `Last used ${formatDate(token.lastUsedAt)}`:"Never used"}
                                {token.status!=="revoked" && ` · ${token.status==="expired"? "Expired":"Expires"} ${formatDate(token.expiresAt)}`}
                            </p>
                        </div>
                        {token.status==="active" && (
                            <Button variant="destructive" aria-label={`Revoke ${token.name}`} onClick={()=>setPendingRevoke(token)}>Revoke</Button>
                        )}
                    </li>
                ))}
            </ul>
        )}

        <AlertDialog open={pendingRevoke !== null} onOpenChange={(open)=>{ if(!open && !isRevoking) setPendingRevoke(null); }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Revoke token?</AlertDialogTitle>
                    <AlertDialogDescription>
                        {pendingRevoke && (
                            <>Any app using <strong>{pendingRevoke.name}</strong> will lose access right away.{pendingRevoke.scopes.includes("propose") && " Transfers it asked for that are still waiting will be cancelled."} This can&apos;t be undone.</>
                        )}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isRevoking}>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={confirmRevoke} disabled={isRevoking}>
                        {isRevoking && <Loader2 className="w-4 h-4 animate-spin" />}
                        Revoke
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    )
}
