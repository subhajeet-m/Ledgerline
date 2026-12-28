import { z } from "zod";
import { idSchema } from "./id.schema";
import { amountSchema } from "./transfer.server.schema";

export const MAX_PROPOSAL_AMOUNT = 10_000;

// Control characters, and characters that change the direction of text, could make a note look like something else
const HIDDEN_TEXT = /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

// Body of POST /api/transfer-proposals
export const createProposalSchema = z.object({
    recipientWalletId: idSchema.optional(),
    recipientName: z.string().min(1, "Enter a name").max(200, "Keep it under 200 characters").optional(),
    amount: amountSchema.refine((amount)=> amount.lte(MAX_PROPOSAL_AMOUNT), {
        message: `A transfer request can be at most ₹${MAX_PROPOSAL_AMOUNT.toLocaleString("en-IN")}`,
    }),
    note: z.string().trim().min(1, "Leave the note out or write something").max(100, "Keep it under 100 characters")
        .refine((note)=> !HIDDEN_TEXT.test(note), {message: "Use plain text on one line"}).optional(),
}).refine((body)=> (body.recipientWalletId===undefined)!==(body.recipientName===undefined), {
    path: ["recipientName"],
    message: "Give either a wallet ID or a name, not both",
});
