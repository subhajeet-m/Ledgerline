'use client';

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRightLeft, Clock, House, KeyRound, Receipt } from "lucide-react";

const links = [
    { href: "/dashboard", label: "Home", icon: House },
    { href: "/transfer", label: "Transfer", icon: ArrowRightLeft },
    { href: "/transfer/pending", label: "Pending", icon: Clock },
    { href: "/transactions", label: "Activity", icon: Receipt },
    { href: "/settings/tokens", label: "Tokens", icon: KeyRound },
];

export default function AppNav() {
    const pathname = usePathname();

    return (
        <nav aria-label="Main" className="order-last grid w-full grid-cols-5 gap-1 lg:order-none lg:flex lg:w-auto">
            {links.map(({ href, label, icon: Icon }) => (
                <Link
                    key={href}
                    href={href}
                    aria-current={pathname === href ? "page" : undefined}
                    className="flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:justify-center sm:gap-1.5 sm:px-3 sm:text-sm"
                >
                    <Icon className="size-4" aria-hidden="true" />
                    {label}
                </Link>
            ))}
        </nav>
    );
}
