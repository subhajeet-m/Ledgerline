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

export type ChatMessage = {
    role: "user" | "assistant";
    text: string;
};

export type ProposalStatus = "pending" | "approved" | "declined" | "expired" | "cancelled";

// A transfer the chat asked for. It waits on the Pending page like any other request.
export type ChatProposal = {
    id: number;
    recipientName: string;
    recipientWalletId: number;
    amount: string;
};
