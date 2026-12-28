import { ShieldCheck } from "lucide-react";
import ActivityRow from "@/components/ActivityRow";

// A still picture of the app for the landing page, built from the same parts. Nothing in it can be clicked.
export default function ProductPreview(){
    return (
        <div
            role="img"
            aria-label="Example wallet with a balance of ₹8,340.50, recent payments, and an AI assistant's request to send ₹1,250 waiting for approval"
            className="relative mx-auto w-full max-w-md select-none pb-28 sm:pb-24 lg:mx-0 lg:ml-auto"
        >
            <div aria-hidden="true" className="rounded-2xl border border-border bg-card p-5 shadow-xl shadow-primary/5 sm:p-6">
                <p className="text-sm text-muted-foreground">Available balance</p>
                <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">₹8,340.50</p>
                <ul className="mt-5 divide-y divide-border border-t border-border">
                    <ActivityRow name="Rohan Mehta" detail="Today, 6:12 pm" amount="₹640.00" received />
                    <ActivityRow name="Priya Nair" detail="Today, 1:05 pm" amount="₹299.50" received={false} />
                    <ActivityRow name="Meera Iyer" detail="Yesterday, 8:40 pm" amount="₹2,000.00" received={false} />
                </ul>
            </div>
            <div aria-hidden="true" className="absolute inset-x-4 bottom-0 rounded-2xl border border-border bg-card p-4 shadow-2xl shadow-primary/15 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 sm:inset-x-auto sm:-right-4 sm:w-80 lg:-right-6">
                <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                    <ShieldCheck className="size-4" />
                    Your AI assistant is asking
                </p>
                <div className="mt-2 flex items-baseline justify-between gap-3">
                    <p className="text-sm">Send to <span className="font-medium">Priya Nair</span></p>
                    <p className="font-semibold tabular-nums">₹1,250.00</p>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-center text-sm font-medium">
                    <span className="rounded-lg bg-primary py-2 text-primary-foreground">Approve</span>
                    <span className="rounded-lg border border-border py-2">Decline</span>
                </div>
            </div>
        </div>
    );
}
