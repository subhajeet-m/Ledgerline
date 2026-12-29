'use client';

import ErrorMessage from "@/components/ErrorMessage";
import Logo from "@/components/Logo";
import "./globals.css";

// Used only when the root layout itself fails. It replaces that layout, so it brings its own html, body and styles.
export default function GlobalError(props: {error: unknown; retry: () => void}){
    return (
        <html lang="en" className="h-full antialiased">
            <body>
                <title>Something went wrong | Ledgerline</title>
                <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-10">
                    <Logo />
                    <ErrorMessage {...props} />
                </main>
            </body>
        </html>
    );
}
