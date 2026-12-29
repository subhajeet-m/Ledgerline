'use client';

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

type Props = {error: unknown; retry: () => void};

// Shown by the error pages. The error's own text stays out of the page, because it can hold internal details.
export default function ErrorMessage({error, retry}: Props){
    useEffect(()=>{
        console.error(error);
    }, [error]);

    const digest = error instanceof Error && "digest" in error? String(error.digest): null;

    return (
        <div role="alert" className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center sm:p-8">
            <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
            <p className="mt-2 text-pretty text-muted-foreground">This page couldn&apos;t be loaded. Please try again in a moment.</p>
            <Button size="lg" className="mt-6" onClick={()=>retry()}>Try again</Button>
            {digest && <p className="mt-6 text-xs text-muted-foreground">Error code: {digest}</p>}
        </div>
    );
}
