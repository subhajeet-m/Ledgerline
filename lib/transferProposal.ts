import { Prisma } from "@/app/generated/prisma/client";
import { lockActiveApiToken } from "./apiToken";
import { prisma } from "./prisma";
import { moveMoney, TRANSACTION_LIMITS } from "./wallet";
import type { ProposalStatus } from "@/types";

const PROPOSAL_TTL_MS = 5*60_000;
export const MAX_PENDING_PROPOSALS = 5;
const MAX_MATCHES = 10;

export type RecipientMatch = {walletId: number; name: string; paidBefore: boolean};

// Thrown only when a request was refused and nothing changed. The message is safe to show.
export class ProposalError extends Error{
    name = "ProposalError";
    constructor(message: string, readonly status: 400 | 401 | 404 | 409, readonly matches?: RecipientMatch[]){
        super(message);
    }
}

type Recipient = {recipientWalletId?: number; recipientName?: string};

async function findRecipient(userId: number, {recipientWalletId, recipientName}: Recipient){
    const wallets = await prisma.wallet.findMany({
        where: recipientWalletId!==undefined? {id: recipientWalletId}: {user: {name: recipientName}},
        orderBy: {id: "asc"},
        take: MAX_MATCHES+1,
        select: {
            id: true,
            userId: true,
            user: {select: {name: true}},
        },
    });
    const others = wallets.filter((wallet)=> wallet.userId!==userId).slice(0, MAX_MATCHES);

    if(others.length===1)
        return others[0];
    if(others.length===0)
        throw wallets.length>0
            ? new ProposalError("Self transfer is not allowed", 400)
            : new ProposalError(recipientWalletId!==undefined
                ? "There is no wallet with this ID. Check the number with the user"
                : "No one has exactly this name. Ask the user for the recipient's wallet ID, or to check the spelling and capital letters", 404);

    // Names aren't unique, and a guess could pay the wrong person
    const paid = await prisma.transaction.groupBy({
        by: ["receiverWalletId"],
        where: {senderWallet: {userId}, receiverWalletId: {in: others.map((wallet)=> wallet.id)}},
    });
    const paidIds = new Set(paid.map((row)=> row.receiverWalletId));
    throw new ProposalError("More than one person has this name. Use the wallet ID", 409, others.map((wallet)=>({
        walletId: wallet.id,
        name: wallet.user.name,
        paidBefore: paidIds.has(wallet.id),
    })));
}

const stillPending = ()=>({status: "PENDING" as const, expiresAt: {gt: new Date()}});
// What the user can still approve: a request also stops counting once its token no longer works
const awaitingApproval = ()=>({
    ...stillPending(),
    OR: [{apiTokenId: null}, {apiToken: {revokedAt: null, expiresAt: {gt: new Date()}}}],
});

// tokenId is null for a request from the website's chat, where the user is signed in themselves
export async function createProposal(
    {userId, tokenId}: {userId: number; tokenId: number | null},
    {amount, note, ...recipient}: Recipient & {amount: Prisma.Decimal; note?: string},
){
    const wallet = await findRecipient(userId, recipient);

    return prisma.$transaction(async (tx)=>{
        // Makes simultaneous requests from one user wait in line, so they can't all pass the limit check
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
        // The token worked when the request arrived, but may have been revoked since
        if(tokenId!==null && !await lockActiveApiToken(tx, tokenId))
            throw new ProposalError("Unauthorized session", 401);
        if(await tx.transferProposal.count({where: {userId, ...awaitingApproval()}})>=MAX_PENDING_PROPOSALS)
            throw new ProposalError(`There are already ${MAX_PENDING_PROPOSALS} transfers waiting for approval`, 409);

        const proposal = await tx.transferProposal.create({
            data: {
                userId,
                apiTokenId: tokenId,
                receiverWalletId: wallet.id,
                amount,
                note,
                expiresAt: new Date(Date.now()+PROPOSAL_TTL_MS),
            },
        });
        return {...proposal, recipientName: wallet.user.name};
    }, TRANSACTION_LIMITS);
}

export async function listPendingProposals(userId: number){
    return prisma.transferProposal.findMany({
        where: {userId, ...awaitingApproval()},
        orderBy: {id: "desc"},
        select: {
            id: true,
            amount: true,
            note: true,
            expiresAt: true,
            receiverWalletId: true,
            receiverWallet: {select: {user: {select: {name: true}}}},
            apiToken: {select: {name: true}},
        },
    });
}

// Null if it doesn't exist or belongs to someone else
export async function getProposalStatus(userId: number, id: number): Promise<ProposalStatus | null>{
    const proposal = await prisma.transferProposal.findFirst({where: {id, userId}, select: {status: true, expiresAt: true}});
    if(!proposal)
        return null;
    if(proposal.status==="PENDING" && proposal.expiresAt.getTime()<=Date.now())
        return "expired";
    return proposal.status.toLowerCase() as Lowercase<typeof proposal.status>;
}

// Explains why a proposal could not be approved or declined. Someone else's looks the same as a missing one.
async function whyNotPending(tx: Prisma.TransactionClient, userId: number, id: number){
    const proposal = await tx.transferProposal.findFirst({where: {id, userId}, select: {status: true}});
    if(!proposal)
        return new ProposalError("Transfer request not found", 404);
    if(proposal.status==="PENDING")
        return new ProposalError("This transfer request has expired", 409);
    if(proposal.status==="CANCELLED")
        return new ProposalError("This transfer request was cancelled because its token was revoked", 409);
    return new ProposalError(`This transfer request was already ${proposal.status.toLowerCase()}`, 409);
}

// The proposal's row works as the idempotency key: it leaves PENDING in the same transaction that moves the money.
// A second approval waits for the first, then finds nothing pending. If the transfer is refused, both are undone.
export async function approveProposal(userId: number, id: number){
    return prisma.$transaction(async (tx)=>{
        const request = await tx.transferProposal.findFirst({where: {id, userId}, select: {apiTokenId: true}});
        const tokenWorks = request!==null && (request.apiTokenId===null || await lockActiveApiToken(tx, request.apiTokenId));

        const [proposal] = await tx.transferProposal.updateManyAndReturn({
            where: {id, userId, ...stillPending()},
            data: {status: "APPROVED", resolvedAt: new Date()},
        });
        if(!proposal)
            throw await whyNotPending(tx, userId, id);
        // Revoking already cancels these. This also covers a token that reached its own expiry date.
        if(!tokenWorks)
            throw new ProposalError("The token that made this transfer request no longer works", 409);

        const sender = await tx.wallet.findUniqueOrThrow({where: {userId}, select: {id: true}});
        const {balance, transactionId} = await moveMoney(tx, sender.id, proposal.receiverWalletId, proposal.amount);
        await tx.transferProposal.update({where: {id}, data: {transactionId}});
        return balance;
    }, TRANSACTION_LIMITS);
}

export async function declineProposal(userId: number, id: number){
    const {count} = await prisma.transferProposal.updateMany({
        where: {id, userId, ...stillPending()},
        data: {status: "DECLINED", resolvedAt: new Date()},
    });
    if(count===0)
        throw await whyNotPending(prisma, userId, id);
}
