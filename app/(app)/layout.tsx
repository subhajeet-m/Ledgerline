import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { ReactNode } from "react";
import Link from "next/link";
import { Metadata } from "next";
import QueryProvider from "@/components/QueryProvider";
import SignOutButton from "@/components/SignOutButton";
import AppNav from "@/components/AppNav";
import ChatPanel from "@/components/ChatPanel";
import { usesClaude } from "@/lib/chat/model";
import Logo from "@/components/Logo";

export const metadata: Metadata = {
    title: "Ledgerline",
    description: "Your Ledgerline wallet — balance, transfers, and transaction history.",
};

export default async function dashboardLayout({children}:{children:ReactNode}){
    const session = await getSession();
    if(!session)
        redirect("/signin");

    return (
        <div className="flex min-h-screen flex-col">
            <header className="border-b border-border bg-card">
                <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:flex-nowrap">
                    <Link href="/dashboard" className="flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><Logo /></Link>
                    <AppNav />
                    <div className="flex items-center gap-2">
                        {/* The key drops the conversation if someone else signs in */}
                        <ChatPanel key={session.userId} isClaude={usesClaude()} />
                        <SignOutButton></SignOutButton>
                    </div>
                </div>
            </header>
            <QueryProvider><main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 outline-none">{children}</main></QueryProvider>
            <footer className="px-4 pb-6 text-center text-xs text-muted-foreground">Portfolio project. All balances are demo money.</footer>
        </div>
    )
}