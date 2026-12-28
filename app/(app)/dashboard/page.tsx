import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session"
import { notFound } from "next/navigation";
import { formatINR } from "@/lib/format";
import Link from "next/link";
import { ArrowRight, ArrowRightLeft, Clock } from "lucide-react";
import ActivityRow from "@/components/ActivityRow";
import Heading from "@/components/Heading";
import { listPendingProposals } from "@/lib/transferProposal";

const RECENT = 5;
const TIME_ZONE = "Asia/Kolkata";
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

// Months start at midnight in India, the same as the date filters in the API
function startOfMonth(now: Date){
    const [year, month] = new Intl.DateTimeFormat("en-CA", {timeZone: TIME_ZONE, year: "numeric", month: "2-digit"})
        .format(now).split("-");
    return new Date(`${year}-${month}-01T00:00:00+05:30`);
}

const formatTime = (date: Date)=> date.toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE,
});

export default async function DashboardPage(){
    const session = await getSession();
    if(!session)
        throw new Error("Unauthorized");

    const wallet = await prisma.wallet.findUnique({
        where: {
            userId: session.userId
        },
        include: {
            user: {
                select: {
                    name: true
                }
            }
        }
    });

    if(!wallet){
        notFound();
    }

    const createdAt = {gte: startOfMonth(new Date())};
    const otherPerson = {select: {user: {select: {name: true}}}};
    const [recent, sent, received, waiting] = await Promise.all([
        prisma.transaction.findMany({
            where: {OR: [{senderWalletId: wallet.id}, {receiverWalletId: wallet.id}]},
            orderBy: {id: "desc"},
            take: RECENT,
            include: {senderWallet: otherPerson, receiverWallet: otherPerson},
        }),
        prisma.transaction.aggregate({where: {senderWalletId: wallet.id, createdAt}, _sum: {amount: true}}),
        prisma.transaction.aggregate({where: {receiverWalletId: wallet.id, createdAt}, _sum: {amount: true}}),
        listPendingProposals(session.userId),
    ]);
    const thisMonth = [
        {label: "Sent this month", total: sent._sum.amount??0},
        {label: "Received this month", total: received._sum.amount??0},
    ];

    return (
        <div className="space-y-6">
            <Heading title={wallet.user.name? `Hello, ${wallet.user.name}`: "Hello"} />

            {waiting.length>0 && (
                <Link href="/transfer/pending" className={`flex items-center gap-3 rounded-xl border border-primary/25 bg-accent px-4 py-3 text-sm font-medium text-accent-foreground transition-colors hover:border-primary/50 ${focusRing}`}>
                    <Clock className="size-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{waiting.length===1? "1 transfer is": `${waiting.length} transfers are`} waiting for your approval</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
            )}

            <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.15fr]">
                <section aria-label="Balance" className="rounded-2xl bg-primary p-6 text-primary-foreground shadow-lg shadow-primary/15">
                    <div className="flex items-center justify-between gap-3">
                        <h2 className="text-sm font-medium">Available balance</h2>
                        <span className="rounded-full border border-primary-foreground/30 px-2.5 py-0.5 text-xs font-medium">Demo money</span>
                    </div>
                    <p className="mt-2 break-words text-4xl font-semibold tracking-tight tabular-nums">{formatINR(wallet.balance)}</p>
                    <p className="mt-1 text-sm">Wallet ID {wallet.id}</p>
                    <Link href="/transfer" className="mt-6 flex items-center justify-center gap-2 rounded-lg bg-card px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-card/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-primary">
                        <ArrowRightLeft className="size-4" aria-hidden="true" />
                        Send money
                    </Link>
                    <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-primary-foreground/20 pt-4">
                        {thisMonth.map(({label, total})=>(
                            <div key={label}>
                                <dt className="text-xs">{label}</dt>
                                <dd className="mt-0.5 break-words font-medium tabular-nums">{formatINR(total)}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                <section aria-labelledby="recent" className="rounded-2xl border border-border bg-card px-5 pb-2 pt-5 sm:px-6">
                    <div className="flex items-center justify-between gap-3">
                        <h2 id="recent" className="font-medium">Recent activity</h2>
                        {recent.length>0 && <Link href="/transactions" className={`rounded-sm text-sm font-medium text-primary hover:underline ${focusRing}`}>See all</Link>}
                    </div>
                    {recent.length===0? (
                        <p className="py-10 text-center text-sm text-muted-foreground text-pretty">
                            Nothing here yet. Send some demo money to another account and it will show up here.
                        </p>
                    ):(
                        <ul className="mt-2 divide-y divide-border">
                            {recent.map((tx)=>{
                                const isReceived = tx.receiverWalletId===wallet.id;
                                return (
                                    <ActivityRow
                                        key={tx.id}
                                        name={(isReceived? tx.senderWallet: tx.receiverWallet).user.name}
                                        detail={`${isReceived? "Received": "Sent"} ${formatTime(tx.createdAt)}`}
                                        amount={formatINR(tx.amount)}
                                        received={isReceived}
                                    />
                                );
                            })}
                        </ul>
                    )}
                </section>
            </div>
        </div>
    )
}
