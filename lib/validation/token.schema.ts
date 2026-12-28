import { z } from 'zod';

export const createTokenSchema = z.object({
    name: z.string().trim().min(1, "Give the token a name").max(50, "Keep it under 50 characters"),
    canPropose: z.boolean().optional(),
});

export type CreateTokenType = z.infer<typeof createTokenSchema>;
