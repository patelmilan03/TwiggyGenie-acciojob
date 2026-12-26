"use client";

import dynamic from "next/dynamic";

/** The chat restores itself from tab storage, which only exists in the browser. */
export const ChatLoader = dynamic(() => import("./chat"), {
  ssr: false,
  loading: () => <p className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 text-muted">Waking Genie…</p>,
});
