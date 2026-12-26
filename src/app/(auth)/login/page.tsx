import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { DEMO_LOGIN } from "@/lib/demo";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">Welcome back</h1>
      <AuthForm mode="login" demo={DEMO_LOGIN} />
      <p className="mt-6 text-muted">
        New here?{" "}
        <Link href="/signup" className="font-semibold text-leaf underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </>
  );
}
