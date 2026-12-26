"use client";

import { api } from "@/components/api";

export function LogoutButton() {
  async function logout() {
    await api("/api/auth/logout", "POST").catch(() => {});
    sessionStorage.clear(); // the chat and any API key belong to this session
    // A full load, so nothing from this account stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }
  return (
    <button type="button" className="btn-quiet" onClick={() => void logout()}>
      Log out
    </button>
  );
}
