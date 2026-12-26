import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">Tell Genie how you eat</h1>
      <AuthForm mode="signup" />
      <p className="mt-6 text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-leaf underline underline-offset-4">
          Log in
        </Link>
      </p>
    </>
  );
}
