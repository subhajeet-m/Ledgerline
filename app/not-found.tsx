import Link from "next/link";
import Logo from "@/components/Logo";

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export default function NotFound() {
    return (
        <main id="main" tabIndex={-1} className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-10 outline-none">
            <Link href="/" className={`rounded-lg ${focusRing}`}><Logo /></Link>
            <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center sm:p-8">
                <p className="text-sm font-medium text-primary">404</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">Page not found</h1>
                <p className="mt-2 text-pretty text-muted-foreground">The address may be wrong, or the page may have moved.</p>
                <Link href="/" className={`mt-6 inline-flex rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 ${focusRing}`}>
                    Back to Ledgerline
                </Link>
            </div>
        </main>
    );
}
