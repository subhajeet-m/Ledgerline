export default function PageLoading() {
    return (
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm animate-pulse space-y-3">
            <div className="h-4 w-24 bg-muted rounded"></div>
            <div className="h-3 w-32 bg-muted rounded"></div>
            <div className="h-8 w-40 bg-muted rounded mt-2"></div>
        </div>
    );
}
