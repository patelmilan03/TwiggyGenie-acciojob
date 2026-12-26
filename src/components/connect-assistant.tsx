"use client";

import { useState } from "react";
import { api, messageOf } from "@/components/api";

/** Gives the signed-in user a token for ordering from Claude, Cursor or any other MCP client. */
export function ConnectAssistant() {
  const [token, setToken] = useState<string>();
  const [note, setNote] = useState<string>();

  async function create() {
    setNote(undefined);
    try {
      setToken((await api<{ token: string }>("/api/mcp-token", "POST")).token);
    } catch (e) {
      setNote(messageOf(e));
    }
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote(`${what} copied.`);
    } catch {
      setNote("Copying is blocked here. Select the text and copy it yourself.");
    }
  }

  const url = typeof window === "undefined" ? "/mcp" : `${window.location.origin}/mcp`;
  const config = JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);

  return (
    <section aria-labelledby="connect-title">
      <h2 id="connect-title" className="text-2xl font-bold">
        Order from another assistant
      </h2>
      <p className="mt-2 text-muted">
        Twiggy works in Cursor, MCP Inspector and other assistants that support MCP over HTTP. The same diet, allergy and budget rules apply there.
      </p>
      {!token ? (
        <button type="button" className="btn-quiet mt-4" onClick={create}>
          Create access token
        </button>
      ) : (
        <div className="mt-4 space-y-3">
          <p>Copy this now. Anyone who has it can order as you.</p>
          <pre className="overflow-x-auto rounded-lg bg-ink p-4 text-sm text-paper">{config}</pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-quiet" onClick={() => void copy(config, "Configuration")}>
              Copy configuration
            </button>
            <button type="button" className="btn-quiet" onClick={() => void copy(token, "Token")}>
              Copy token only
            </button>
          </div>
        </div>
      )}
      {note && (
        <p role="status" className="mt-3 text-sm">
          {note}
        </p>
      )}
    </section>
  );
}
