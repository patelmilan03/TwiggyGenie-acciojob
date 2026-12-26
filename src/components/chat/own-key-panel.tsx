"use client";

import { useRef, useState } from "react";
import { type OwnKey, ownKeySchema, PROVIDERS, type ProviderId } from "@/lib/agent/own-key";

type Props = { value: OwnKey | null; onChange: (value: OwnKey | null) => void; highlight: boolean };

/** The side note about free tokens, and the form for a visitor's own key. */
export function OwnKeyPanel({ value, onChange, highlight }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [provider, setProvider] = useState<ProviderId>(value?.provider ?? "google");
  const [error, setError] = useState<string>();

  function save(form: FormData) {
    const parsed = ownKeySchema.safeParse({
      provider,
      apiKey: form.get("apiKey"),
      model: form.get("model") || undefined,
    });
    if (!parsed.success) {
      setError("That doesn't look like a full API key. Copy it again and paste the whole key.");
      return;
    }
    setError(undefined);
    onChange(parsed.data);
    dialog.current?.close();
  }

  return (
    <aside
      className={`rounded-xl border p-4 text-sm ${highlight ? "border-marigold bg-marigold-soft" : "border-line bg-card"}`}
      aria-label="About Genie's AI tokens"
    >
      {value ? (
        <>
          <p>
            <strong>Genie is using your {PROVIDERS[value.provider].label} key.</strong> It stays in this browser tab and is forgotten when you
            close it.
          </p>
          <div className="mt-2 flex gap-4">
            <button type="button" className="min-h-10 font-semibold text-leaf underline underline-offset-4" onClick={() => dialog.current?.showModal()}>
              Change key
            </button>
            <button type="button" className="min-h-10 font-semibold text-leaf underline underline-offset-4" onClick={() => onChange(null)}>
              Remove key
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            <strong>Genie not replying?</strong> It runs on free AI tokens, and they have probably run out. You can keep going with your own API
            key from any major provider.
          </p>
          <button type="button" className="min-h-10 font-semibold text-leaf underline underline-offset-4" onClick={() => dialog.current?.showModal()}>
            Use your own key
          </button>
        </>
      )}

      <dialog ref={dialog} aria-labelledby="own-key-title" className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-card p-6 text-base text-ink backdrop:bg-ink/50">
        <form action={save} className="space-y-4" autoComplete="off">
          <h2 id="own-key-title" className="text-xl font-bold">
            Use your own API key
          </h2>
          <label className="block">
            <span className="mb-1 block font-medium">Provider</span>
            <select className="field" value={provider} onChange={(e) => setProvider(e.target.value as ProviderId)}>
              {Object.entries(PROVIDERS).map(([id, p]) => (
                <option key={id} value={id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block font-medium">API key</span>
            <input name="apiKey" type="password" required className="field" autoComplete="off" spellCheck={false} />
          </label>
          <p className="!mt-1 text-sm">
            <a href={PROVIDERS[provider].keysUrl} target="_blank" rel="noreferrer" className="text-leaf underline underline-offset-4">
              Get a key from {PROVIDERS[provider].label.replace(/ \(.*/, "")}
            </a>
          </p>
          <label className="block">
            <span className="mb-1 block font-medium">Model (optional)</span>
            <input key={provider} name="model" className="field" placeholder={PROVIDERS[provider].defaultModel} spellCheck={false} />
          </label>
          {error && (
            <p role="alert" className="text-sm text-chilli">
              {error}
            </p>
          )}
          <p className="text-sm text-muted">
            The key stays in this browser tab. It is sent with each message so our server can call the provider, and we never save or log it.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-quiet" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Use this key
            </button>
          </div>
        </form>
      </dialog>
    </aside>
  );
}
