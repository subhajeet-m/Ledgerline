// The mark is three lines of a ledger, the last one still being written
export default function Logo(){
    return (
        <span className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
            <svg viewBox="0 0 28 28" className="size-7" aria-hidden="true">
                <rect width="28" height="28" rx="8" className="fill-primary" />
                <path d="M8 9h12M8 14h12M8 19h6" className="stroke-primary-foreground" strokeWidth="2.25" strokeLinecap="round" />
            </svg>
            Ledgerline
        </span>
    );
}
