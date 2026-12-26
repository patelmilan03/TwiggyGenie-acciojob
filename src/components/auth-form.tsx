"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "@/components/api";
import { ProfileFields, readProfile } from "@/components/profile-fields";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);

  async function submit(path: string, body: unknown) {
    setBusy(true);
    setError(undefined);
    try {
      await api(path, "POST", body);
      router.push("/chat");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const login = { email: form.get("email"), password: form.get("password") };
    void submit(`/api/auth/${mode}`, mode === "login" ? login : { ...login, name: form.get("name"), ...readProfile(form) });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {mode === "signup" && (
        <label className="block">
          <span className="mb-1 block font-medium">Your name</span>
          <input name="name" className="field" autoComplete="given-name" maxLength={60} required />
        </label>
      )}
      <label className="block">
        <span className="mb-1 block font-medium">Email</span>
        <input name="email" type="email" className="field" autoComplete="email" required />
      </label>
      <div>
        <label htmlFor="password" className="mb-1 block font-medium">
          Password
        </label>
        <span className="relative block">
          <input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            className="field pr-16"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={mode === "signup" ? 8 : undefined}
            required
          />
          <button
            type="button"
            aria-label={visible ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 rounded-xl px-4 text-sm font-semibold text-brand hover:underline"
            onClick={() => setVisible(!visible)}
          >
            {visible ? "Hide" : "Show"}
          </button>
        </span>
        {mode === "signup" && <span className="mt-1 block text-sm text-muted">At least 8 characters.</span>}
      </div>
      {mode === "signup" && (
        <div className="space-y-5 border-t border-line pt-6">
          <ProfileFields />
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-chilli-soft px-3 py-2 text-chilli">
          {error}
        </p>
      )}
      <button type="submit" className="btn-brand w-full" disabled={busy}>
        {mode === "login" ? "Log in" : "Create account"}
      </button>
    </form>
  );
}
