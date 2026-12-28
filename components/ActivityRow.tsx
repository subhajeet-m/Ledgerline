type Props = {name: string; detail: string; amount: string; received: boolean};

// One line of money in or out. Shared by the dashboard and the preview on the landing page.
export default function ActivityRow({name, detail, amount, received}: Props){
    return (
        <li className="flex items-center gap-3 py-3">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-medium text-accent-foreground">
                {Array.from(name.trim())[0]?.toUpperCase()??"?"}
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground"><bdi>{name}</bdi></p>
                <p className="truncate text-xs text-muted-foreground">{detail}</p>
            </div>
            <p className={`shrink-0 text-sm font-medium tabular-nums ${received? "text-positive": "text-foreground"}`}>
                {received? "+": "−"}{amount}
            </p>
        </li>
    );
}
