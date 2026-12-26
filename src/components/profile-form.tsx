"use client";

import { useState } from "react";
import { api, messageOf } from "@/components/api";
import { type Profile, ProfileFields, readProfile } from "@/components/profile-fields";

export function ProfileForm({ profile }: { profile: Profile }) {
  const [status, setStatus] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = readProfile(new FormData(event.currentTarget));
    setBusy(true);
    try {
      await api("/api/me", "PATCH", body);
      setStatus({ ok: true, text: "Profile saved. Genie will use it from your next message." });
    } catch (e) {
      setStatus({ ok: false, text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <ProfileFields value={profile} />
      {status && (
        <p role="status" className={`rounded-lg px-3 py-2 ${status.ok ? "bg-leaf-soft" : "bg-chilli-soft text-chilli"}`}>
          {status.text}
        </p>
      )}
      <button type="submit" className="btn-primary" disabled={busy}>
        Save profile
      </button>
    </form>
  );
}
