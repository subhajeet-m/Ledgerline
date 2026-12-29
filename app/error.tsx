'use client';

import Link from "next/link";
import ErrorMessage from "@/components/ErrorMessage";
import Logo from "@/components/Logo";

export default function RootError(props: {error: unknown; retry: () => void}){
    return (
        <main id="main" tabIndex={-1} className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-10 outline-none">
            <Link href="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><Logo /></Link>
            <ErrorMessage {...props} />
        </main>
    );
}
