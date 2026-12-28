import { z } from "zod";

// Up to the largest ID a Postgres integer column can hold; a bigger number would make the query throw
export const idSchema = z.number().int().min(1).max(2_147_483_647);

// For IDs in a URL: digits only
export const idParamSchema = z.string().regex(/^\d+$/).transform(Number).pipe(idSchema);
