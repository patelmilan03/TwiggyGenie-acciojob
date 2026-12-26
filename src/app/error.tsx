"use client";

import { useEffect } from "react";
import { NoticePage } from "@/components/notice-page";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <NoticePage title="Something went wrong." text="This page didn't load. Your cart and orders are safe, so please try again.">
      <button type="button" className="btn-primary min-h-13 px-6 text-lg" onClick={retry}>
        Try again
      </button>
    </NoticePage>
  );
}
