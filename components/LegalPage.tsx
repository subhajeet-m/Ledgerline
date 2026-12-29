import { ReactNode } from "react";

export default function LegalPage({ title, children }: { title: string; children: ReactNode }) {
    return (
        <main id="main" tabIndex={-1} className="max-w-2xl mx-auto px-6 py-12 space-y-4 text-foreground/80 outline-none">
            <h1 className="text-2xl font-bold text-foreground">{title}</h1>
            {children}
        </main>
    );
}
