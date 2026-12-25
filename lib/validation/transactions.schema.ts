import { z } from "zod";

export const DEFAULT_LIMIT = 15;
export const MAX_LIMIT = 50;

const DAY_MS = 24*60*60*1000;
// A date means that whole day in India, whatever time zone the server runs in
const startOfDay = (date: string)=> new Date(`${date}T00:00:00+05:30`);

const wholeNumber = z.string().regex(/^\d+$/, "Must be a whole number").transform(Number);
const day = z.iso.date("Use a real date in YYYY-MM-DD format").transform(startOfDay);

// Query string of GET /api/wallet/transactions
export const transactionsQuerySchema = z.object({
    // The largest ID a Postgres integer column can hold; a bigger number would make the query throw
    cursor: wholeNumber.pipe(z.number().min(1).max(2_147_483_647)).optional(),
    limit: wholeNumber.pipe(z.number().min(1).max(MAX_LIMIT)).default(DEFAULT_LIMIT),
    direction: z.enum(["sent", "received"], "Use sent or received").optional(),
    counterparty: z.string().trim().min(1, "Enter a name").max(100, "Keep it under 100 characters").optional(),
    from: day.optional(),
    // Moved to the start of the next day, so the "to" day itself is included. Compare with lt, not lte.
    to: day.transform((date)=> new Date(date.getTime()+DAY_MS)).optional(),
}).refine(({from, to})=> !from || !to || from<to, {
    path: ["from"],
    message: "The from date must not be after the to date",
});
