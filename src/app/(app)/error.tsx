"use client";

import { useEffect } from "react";
import { AppNotice } from "@/components/app-notice";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <AppNotice title="Something went wrong." text="This page didn't load. Your cart and orders are safe, so please try again.">
      <button type="button" className="btn-brand" onClick={retry}>
        Try again
      </button>
    </AppNotice>
  );
}
