import Link from "next/link";

export default function NotFound() {
    return (
        <main className="min-h-screen flex flex-col items-center justify-center text-center px-6 bg-card">
            <h1 className="text-4xl font-bold text-foreground">404</h1>
            <p className="mt-2 text-muted-foreground">This page doesn&apos;t exist.</p>
            <Link href="/" className="mt-6 text-primary-foreground bg-primary hover:bg-primary/90 rounded-md px-6 py-3 font-medium">
                Back to Ledgerline
            </Link>
        </main>
    );
}
