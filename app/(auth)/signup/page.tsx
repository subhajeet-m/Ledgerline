'use client';

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signupSchema, SignupType } from "@/lib/validation/auth.schema";
import Heading from "@/components/Heading";
import SubHeading from "@/components/SubHeading";
import InputBox from "@/components/InputBox";
import FormButton from "@/components/FormButton";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { CONNECTION_FAILED, readApiError } from "@/lib/apiError";
import { toast } from "@/components/ui/toast";

export default function SignupForm(){
    const {
        register,
        handleSubmit,
        watch,
        setError,
        formState: {errors, isSubmitting}
    } = useForm<SignupType>({
        resolver: zodResolver(signupSchema),
        mode: "onChange"
    });

    const router = useRouter();
    const [formError, setFormError] = useState<string | null>(null);
    const name = watch("name");
    const email = watch("email");
    const password = watch("password");
    const confirmPassword = watch("confirmPassword");

    useEffect(() => {
        setFormError(null);
    }, [name, email, password, confirmPassword]);

    const onSubmit = async (data: SignupType)=>{
        setFormError(null);

        let res;
        try{
            res = await fetch("/api/auth/signup", {
                method: "POST",
                headers: {"Content-Type":"application/json"},
                credentials: "include",
                body: JSON.stringify(data)
            });
        }
        catch{
            setFormError(CONNECTION_FAILED);
            return;
        }

        if(!res.ok){
            const body = await readApiError(res);
            if(body.fieldErrors){
                Object.entries(body.fieldErrors).forEach(([field, messages])=>{
                    setError(field as keyof SignupType, {
                        type: "server",
                        message: messages[0]
                    });
                });
            }
            setFormError(body.error);
            return;
        }
        toast.add({title: "Account created successfully", type: "success"});
        router.push('/dashboard');
    }

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <Heading title="Create your account" />
            <SubHeading subheading="You start with ₹10,000 of demo money. It isn't real and can't be withdrawn." />

            {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

            <InputBox
                label="Name"
                id="name"
                error={errors.name?.message}
                placeholder="Daniel Adams"
                disabled={isSubmitting}
                {...register("name")}
            />
            <InputBox
                label="Email"
                id="email"
                type="email"
                error={errors.email?.message}
                placeholder="daniel@gmail.com"
                disabled={isSubmitting}
                {...register("email")}
            />
            <InputBox
                label="Password"
                id="password"
                type="password"
                error={errors.password?.message}
                placeholder="Daniel@1234"
                disabled={isSubmitting}
                {...register("password")}
            />
            <InputBox
                label="Confirm Password"
                id="confirmPassword"
                type="password"
                error={errors.confirmPassword?.message}
                disabled={isSubmitting}
                {...register("confirmPassword")}
            />

            <FormButton buttonText="Sign Up" disabled={isSubmitting} />
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <div className="flex-1 border-t border-border"></div>
                or
                <div className="flex-1 border-t border-border"></div>
            </div>
            <GoogleSignInButton />
            <p className="text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link href="/signin" className="font-medium text-foreground hover:underline">
                    Sign in
                </Link>
            </p>
        </form>
    )
}
