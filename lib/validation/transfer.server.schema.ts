import { Prisma } from '@/app/generated/prisma/client';
import { z } from 'zod';

// Plain digits with at most 2 decimals, matching the Decimal(12, 2) money columns.
// Checked as text before Decimal sees it: Decimal throws on "abc", accepts "NaN", and
// Postgres would round "0.005" to a different amount than the one that was checked.
const AMOUNT_PATTERN = /^-?\d{1,10}(\.\d{1,2})?$/;

export const amountSchema = z.union([z.number(), z.string()])
    .transform((val)=>String(val))
    .pipe(
        z.string()
        .regex(AMOUNT_PATTERN, { message: "Enter a valid amount with at most 2 decimal places", abort: true })
        .refine((val)=>Number(val) > 0, { message: "Amount must be more than 0" })
    )
    .transform((val)=>new Prisma.Decimal(val));

export const transferSchema = z.object({
    recipientMail: z.email(),
    amount: amountSchema,
});
