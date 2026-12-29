import { forwardRef } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";

type InputBoxProps = {
    label: string;
    id: string;
    type?: string;
    step?: string | number;
    error?: string;
    placeholder?: string;
    disabled?: boolean;
} & UseFormRegisterReturn;

const InputBox = forwardRef<HTMLInputElement, InputBoxProps>(
    ({ label, id, type = "text", step, error, placeholder, disabled, ...registerProps }, ref) => {
        return (
            <div className="flex flex-col w-full space-y-1.5">
                <label htmlFor={id} className="text-sm font-medium text-foreground text-left">
                    {label}
                </label>
                <input
                    ref={ref}
                    id={id}
                    type={type}
                    step={step}
                    placeholder={placeholder}
                    disabled={disabled}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                    className="border rounded-lg border-input bg-card placeholder:text-muted-foreground focus:border-primary px-3 py-2.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                    {...registerProps}
                />
                {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
        );
    }
);
InputBox.displayName = "InputBox";

export default InputBox;
