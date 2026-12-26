import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { DEMO_SUMMARY, DemoButton } from "@/components/demo-button";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <div className="lg:my-auto">
      <h1 className="mb-6 page-title">Welcome back</h1>
      <AuthForm mode="login" />
      <p className="mt-5 text-muted">
        New here?{" "}
        <Link href="/signup" className="font-semibold text-brand underline">
          Create an account
        </Link>
      </p>
      <section className="mt-10 border-t border-line pt-8">
        <h2 className="text-2xl font-bold">Just looking?</h2>
        <p className="mt-1 mb-4 text-muted">{DEMO_SUMMARY}</p>
        <DemoButton className="btn-quiet w-full" />
      </section>
    </div>
  );
}
