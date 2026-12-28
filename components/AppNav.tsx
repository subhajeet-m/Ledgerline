'use client';

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRightLeft, Clock, KeyRound, Receipt } from "lucide-react";

export default function AppNav() {
    const pathname = usePathname();
    const linkClass = (href: string) =>
        `flex items-center gap-1.5 text-sm hover:underline transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-1 rounded-sm ${pathname === href ? "text-indigo-600 font-medium" : "text-gray-600"}`;

    return (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Link href="/transfer" className={linkClass("/transfer")}>
                <ArrowRightLeft className="w-4 h-4" />
                Transfer
            </Link>
            <Link href="/transfer/pending" className={linkClass("/transfer/pending")}>
                <Clock className="w-4 h-4" />
                Pending
            </Link>
            <Link href="/transactions" className={linkClass("/transactions")}>
                <Receipt className="w-4 h-4" />
                Transactions
            </Link>
            <Link href="/settings/tokens" className={linkClass("/settings/tokens")}>
                <KeyRound className="w-4 h-4" />
                API Tokens
            </Link>
        </div>
    );
}
