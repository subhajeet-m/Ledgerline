'use client';

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { signinSchema, SigninType } from "@/lib/validation/auth.schema";
import Heading from "@/components/Heading";
import SubHeading from "@/components/SubHeading";
import InputBox from "@/components/InputBox";
import FormButton from "@/components/FormButton";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { CONNECTION_FAILED, readApiError } from "@/lib/apiError";
import { toast } from "@/components/ui/toast";

export default function SigninForm(){
    const {
        register,
        handleSubmit,
        watch,
        setError,
        formState: {errors, isSubmitting}
    } = useForm<SigninType>({
        resolver: zodResolver(signinSchema)
    });

    const router = useRouter();
    const searchParams = useSearchParams();
    const [formError, setFormError] = useState<string | null>(null);
    const email = watch("email");
    const password = watch("password");

    useEffect(() => {
        setFormError(null);
    }, [email, password]);

    useEffect(() => {
        const error = searchParams.get("error");
        if (error === "oauth_failed") {
            toast.add({ title: "Google sign-in failed. Please try again.", type: "error" });
            router.replace("/signin");
        } else if (error === "email_not_verified") {
            toast.add({ title: "That Google account's email isn't verified. Please sign in with your password instead.", type: "error" });
            router.replace("/signin");
        }
    }, [searchParams, router]);

    const onSubmit = async (data: SigninType)=>{
        setFormError(null);

        let res;
        try{
            res = await fetch("/api/auth/signin", {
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
                    setError(field as keyof SigninType, {
                        type: "server",
                        message: messages[0]
                    });
                });
            }
            setFormError(body.error);
            return;
        }
        toast.add({title: "Signed in successfully", type:"success"})
        router.push("/dashboard");
    }

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <Heading title="Sign in" />
            <SubHeading subheading="Welcome back."/>
            {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

            <InputBox
            label="Email"
            id="email"
            error={errors.email?.message}
            type="email"
            placeholder="Enter your email"
            disabled={isSubmitting}
            {...register("email")} />
            <InputBox
            label="Password"
            id="password"
            error={errors.password?.message}
            type="password"
            placeholder="Enter your password"
            disabled={isSubmitting}
            {...register("password")} />
            <FormButton buttonText="Sign In" disabled={isSubmitting}/>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <div className="flex-1 border-t border-border"></div>
                or
                <div className="flex-1 border-t border-border"></div>
            </div>
            <GoogleSignInButton />
            <p className="text-center text-sm text-muted-foreground">
                New to Ledgerline?{" "}
                <Link href="/signup" className="font-medium text-foreground hover:underline">
                    Create your account
                </Link>
            </p>
        </form>
    )
}