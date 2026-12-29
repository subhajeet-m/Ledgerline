import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { ReactNode } from "react";
import { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";

export const metadata: Metadata = {
    title: "Sign In / Sign Up — Ledgerline",
    description: "Sign in or create an account on Ledgerline, a concurrency-safe digital wallet.",
};

export default async function AuthLayout({children}:{children:ReactNode}){
    const session = await getSession();
    if(session)
        redirect('/dashboard');

    return (
        <main id="main" tabIndex={-1} className="flex min-h-screen flex-col items-center justify-center px-4 py-10 outline-none">
            <Link href="/" className="mb-6 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><Logo /></Link>
            <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl shadow-primary/5 sm:p-8">
                {children}
            </div>
        </main>
    )
}