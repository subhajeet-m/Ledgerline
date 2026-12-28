import { ApiErrorResponse } from "@/types";

export const CONNECTION_FAILED = "Couldn't reach Ledgerline. Check your connection and try again.";

// Reads why a request failed. When the server itself breaks, the reply may be empty or an HTML page,
// and reading that as JSON throws. Without the fallback the form would stop there and show nothing.
export async function readApiError(res: Response, fallback = "Something went wrong. Please try again."): Promise<ApiErrorResponse>{
    const body: Partial<ApiErrorResponse> | null = await res.json().catch(()=> null);
    return typeof body?.error==="string"? {error: body.error, fieldErrors: body.fieldErrors}: {error: fallback};
}
