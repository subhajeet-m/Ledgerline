import { z } from 'zod';

export const createTokenSchema = z.object({
    name: z.string().trim().min(1, "Give the token a name").max(50, "Keep it under 50 characters"),
});

// Digits only, up to the largest ID a Postgres integer column can hold; a bigger number would make the query throw
export const tokenIdSchema = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1).max(2_147_483_647));

export type CreateTokenType = z.infer<typeof createTokenSchema>;
