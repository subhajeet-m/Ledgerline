import { z } from "zod";

export const DEFAULT_LIMIT = 15;
export const MAX_LIMIT = 50;

const DAY_MS = 24*60*60*1000;
// A date means that whole day in India, whatever time zone the server runs in
const startOfDay = (date: string)=> new Date(`${date}T00:00:00+05:30`);

const wholeNumber = z.string().regex(/^\d+$/, "Must be a whole number").transform(Number);
// abort stops the checks that compare dates from running on a value that isn't one
const day = z.iso.date({error: "Use a real date in YYYY-MM-DD format", abort: true}).transform(startOfDay);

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

// Counts both end days, so 366 allows a full leap year
const MAX_PERIOD_DAYS = 366;

// Query string of GET /api/wallet/transactions/summary. to is the start of the next day here too.
export const summaryQuerySchema = z.object({
    from: day,
    to: day.transform((date)=> new Date(date.getTime()+DAY_MS)),
}).refine(({from, to})=> from<to, {
    path: ["from"],
    message: "The from date must not be after the to date",
}).refine(({from, to})=> to.getTime()-from.getTime()<=MAX_PERIOD_DAYS*DAY_MS, {
    path: ["from"],
    message: "The period can be at most 1 year",
});
