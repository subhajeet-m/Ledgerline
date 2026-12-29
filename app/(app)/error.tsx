'use client';

import ErrorMessage from "@/components/ErrorMessage";

// Inside the signed-in layout, so the menu stays usable when one page fails
export default function AppError(props: {error: unknown; retry: () => void}){
    return <ErrorMessage {...props} />;
}
