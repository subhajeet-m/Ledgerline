export type ApiErrorResponse = {
    error: string;
    fieldErrors?: Record<string, string[]>;
}

export type Transactions = {
    id: number;
    senderWalletId: number;
    receiverWalletId: number;
    amount: string;
    createdAt: string;
    senderName: string;
    receiverName: string;
};

export type TransferProposalItem = {
    id: number;
    recipientName: string;
    recipientWalletId: number;
    amount: string;
    note: string | null;
    tokenName: string;
    expiresAt: string;
};

export type ApiTokenItem = {
    id: number;
    name: string;
    prefix: string;
    scopes: string[];
    status: "active" | "expired" | "revoked";
    createdAt: string;
    lastUsedAt: string | null;
    expiresAt: string;
};
