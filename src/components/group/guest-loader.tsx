"use client";

import dynamic from "next/dynamic";

/** The friend's details live in tab storage, which only exists in the browser. */
export const GuestMenu = dynamic(() => import("./guest-menu"), { ssr: false, loading: () => <p className="text-muted">Opening the menu…</p> });
