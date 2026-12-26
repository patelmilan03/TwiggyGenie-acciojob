"use client";

import { useEffect } from "react";

const SLEEPS_AFTER_MS = 5 * 60_000;

/**
 * Wakes the database when someone opens the site, or comes back to a tab after it may have gone
 * back to sleep. Nothing waits for the answer. It doesn't repeat on a timer, because
 * keeping Neon awake would use up its free hours.
 */
export function WakeDatabase() {
  useEffect(() => {
    let lastWoken = -Infinity;
    const wake = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastWoken < SLEEPS_AFTER_MS) return;
      lastWoken = Date.now();
      // If this fails, the first real request wakes the database instead.
      fetch("/api/wake", { method: "POST", keepalive: true }).catch(() => {});
    };
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, []);
  return null;
}
