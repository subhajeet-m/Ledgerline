import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Fingerprint, KeyRound, Layers, RefreshCcw } from "lucide-react";
import Logo from "@/components/Logo";
import ProductPreview from "@/components/ProductPreview";
import { formatINR } from "@/lib/format";
import { DEMO_BALANCE } from "@/lib/wallet";

const REPO_URL = "https://github.com/subhajeet-m/Ledgerline";
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const primaryLink = `inline-flex items-center justify-center gap-2 rounded-lg bg-primary font-medium text-primary-foreground transition-colors hover:bg-primary/90 ${focusRing}`;
const footerLink = `rounded-sm hover:text-foreground hover:underline ${focusRing}`;

const steps = [
    {title: "Your assistant asks", body: "It can look up a balance, add up a month of spending, or draft a transfer. It holds a token that can't send money."},
    {title: "You see exactly what it wants", body: "The person, the amount and the note appear on your Pending page, next to the name of the app that asked."},
    {title: "Only you can approve", body: "Approving needs your own login. Leave a request alone and it expires after five minutes."},
];

const engineering = [
    {icon: Layers, title: "Simultaneous transfers stay correct", body: "Both wallets are locked in a fixed order inside one Postgres transaction. Tests fire real concurrent transfers at a real database."},
    {icon: RefreshCcw, title: "Double clicks don't pay twice", body: "Each transfer carries a one-time key, and each approval can be used once, so repeating a request doesn't repeat the payment."},
    {icon: KeyRound, title: "Tokens with narrow powers", body: "API tokens are stored only as hashes, expire after 30 days, and stop working the moment you revoke them."},
    {icon: Fingerprint, title: "Your wallet stays yours", body: "Tests try to reach one user's money with another user's login or token, through every wallet and token route."},
];

export default async function Home(){
    const session = await getSession();
    if(session)
        redirect("/dashboard");

    return (
        <div className="flex min-h-screen flex-col">
            <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
                <Logo />
                <nav aria-label="Account" className="flex items-center gap-2 sm:gap-4">
                    <Link href="/signin" className={`rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-muted ${focusRing}`}>Sign in</Link>
                    <Link href="/signup" className={`${primaryLink} px-4 py-2 text-sm`}>Sign up</Link>
                </nav>
            </header>

            <main id="main" tabIndex={-1} className="outline-none">
                <section className="mx-auto grid w-full max-w-6xl items-center gap-14 px-5 pb-20 pt-12 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:pb-28 lg:pt-20">
                    <div>
                        <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                            Let AI help with your money. Keep the final say.
                        </h1>
                        <p className="mt-5 max-w-xl text-pretty text-lg text-muted-foreground">
                            Ledgerline is a wallet your AI assistant can read and draft transfers from. Nothing it drafts is sent until you approve it.
                        </p>
                        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                            <Link href="/signup" className={`${primaryLink} px-5 py-3`}>
                                Try it with {formatINR(DEMO_BALANCE).replace(".00", "")} of demo money
                                <ArrowRight className="size-4" />
                            </Link>
                            <a href={REPO_URL} className={`inline-flex items-center justify-center rounded-lg border border-input bg-card px-5 py-3 font-medium transition-colors hover:bg-muted ${focusRing}`}>
                                Read the code
                            </a>
                        </div>
                        <p className="mt-4 text-sm text-muted-foreground">A portfolio project. No real money, no card needed.</p>
                    </div>
                    <ProductPreview />
                </section>

                <section className="border-y border-border bg-card">
                    <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
                        <h2 className="max-w-xl text-balance text-2xl font-semibold tracking-tight sm:text-3xl">How a transfer gets approved</h2>
                        <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
                            {steps.map((step, index)=>(
                                <li key={step.title} className="border-t-2 border-primary pt-4">
                                    <p className="text-sm font-medium tabular-nums text-primary">Step {index+1}</p>
                                    <h3 className="mt-1 text-lg font-medium">{step.title}</h3>
                                    <p className="mt-2 text-pretty text-muted-foreground">{step.body}</p>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
                    <h2 className="max-w-xl text-balance text-2xl font-semibold tracking-tight sm:text-3xl">Built like the money was real</h2>
                    <ul className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
                        {engineering.map(({icon: Icon, title, body})=>(
                            <li key={title} className="flex gap-4">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                                    <Icon className="size-5" aria-hidden="true" />
                                </span>
                                <div>
                                    <h3 className="font-medium">{title}</h3>
                                    <p className="mt-1 text-pretty text-muted-foreground">{body}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            </main>

            <footer className="mt-auto border-t border-border">
                <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-muted-foreground sm:px-8 md:flex-row md:items-center md:justify-between">
                    <p>Ledgerline is a portfolio project, not a real financial service.</p>
                    <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
                        <a href="mailto:therealsm954@gmail.com" className={footerLink}>Email</a>
                        <a href="https://github.com/subhajeet-m" className={footerLink}>GitHub</a>
                        <a href="https://linkedin.com/in/subhajeet-mukherjee-45492a200" className={footerLink}>LinkedIn</a>
                        <Link href="/terms" className={footerLink}>Terms</Link>
                        <Link href="/privacy" className={footerLink}>Privacy</Link>
                    </nav>
                </div>
            </footer>
        </div>
    );
}
