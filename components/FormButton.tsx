import { Loader2 } from "lucide-react";

export default function FormButton({ buttonText, disabled }: { buttonText: string; disabled?: boolean }) {
    return (
        <button
            type="submit"
            disabled={disabled}
            className="flex items-center justify-center gap-2 text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg px-4 py-2.5 font-medium w-full cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
        >
            {disabled && <Loader2 className="w-4 h-4 animate-spin" />}
            {buttonText}
        </button>
    );
}
