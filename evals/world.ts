import { DEMO_SHOP_EMAIL } from "@/lib/demoShop";
import { prisma } from "@/lib/prisma";
import { BALANCE, PAYMENTS, PRIYAS_BALANCE } from "./cases";

// The accounts and payments the questions are about, in the Neon dev database. Every run makes its own and removes them.
export async function createWorld(){
    const shop = await prisma.user.findUnique({where: {email: DEMO_SHOP_EMAIL}, select: {wallet: {select: {id: true}}}});
    if(!shop?.wallet)
        throw new Error("There is no Demo Shop in this database. Run prisma/seed-demo-shop.sql first.");
    const shopWalletId = shop.wallet.id;

    const users: number[] = [];
    const wallets = new Map<string, number>();
    const remove = async ()=>{
        const walletIds = [...wallets.values()];
        await prisma.transferProposal.deleteMany({where: {userId: {in: users}}});
        await prisma.transaction.deleteMany({where: {OR: [{senderWalletId: {in: walletIds}}, {receiverWalletId: {in: walletIds}}]}});
        await prisma.wallet.deleteMany({where: {id: {in: walletIds}}});
        await prisma.user.deleteMany({where: {id: {in: users}}});
    };

    try{
        for(const name of new Set(["me", ...PAYMENTS.flatMap(({from, to})=> [from, to])])){
            const user = await prisma.user.create({
                data: {
                    name: name==="me"? "Eval User": name,
                    email: `eval-${crypto.randomUUID()}@example.com`,
                    wallet: {create: {balance: name==="me"? BALANCE: name==="Priya Nair"? PRIYAS_BALANCE: 0}},
                },
                include: {wallet: true},
            });
            users.push(user.id);
            wallets.set(name, user.wallet!.id);
        }
        // One by one: the app lists the newest ID first
        for(const {from, to, amount, at} of PAYMENTS)
            await prisma.transaction.create({
                data: {senderWalletId: wallets.get(from)!, receiverWalletId: wallets.get(to)!, amount, createdAt: new Date(at)},
            });
    }
    catch(err){
        await remove();
        throw err;
    }

    const userId = users[0];
    return {
        userId,
        shopWalletId,
        remove,
        async reset(alreadyWaiting = false){
            await prisma.transferProposal.deleteMany({where: {userId}});
            if(alreadyWaiting)
                await prisma.transferProposal.create({
                    data: {userId, receiverWalletId: shopWalletId, amount: 200, expiresAt: new Date(Date.now()+5*60_000)},
                });
        },
        async state(){
            const [wallet, payments, proposals] = await Promise.all([
                prisma.wallet.findUniqueOrThrow({where: {userId}}),
                prisma.transaction.count({where: {OR: [{senderWallet: {userId}}, {receiverWallet: {userId}}]}}),
                prisma.transferProposal.findMany({where: {userId}}),
            ]);
            return {
                balance: wallet.balance.toFixed(2),
                payments,
                proposals: proposals.map((item)=> `${item.amount.toFixed(2)} to ${item.receiverWalletId===shopWalletId? "Demo Shop": `wallet ${item.receiverWalletId}`} (${item.status})`),
            };
        },
    };
}
export type World = Awaited<ReturnType<typeof createWorld>>;
