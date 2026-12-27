"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/components/api";
import { CartBarText } from "@/components/cart-bar";
import { CartTicket } from "@/components/cart-ticket";
import { HostPanel, useHostGroup } from "@/components/group/host-panel";
import { isKeyWorthTrying, parseError } from "@/lib/agent/errors";
import type { OwnKey } from "@/lib/agent/own-key";
import type { GenieMessage } from "@/lib/agent/run";
import type { GroupStart } from "@/lib/commerce/group";
import type { Cart } from "@/lib/contracts";
import type { Suggestion } from "@/lib/suggestions";
import { Message } from "./message";
import { OwnKeyDialog, OwnKeyNote } from "./own-key-panel";
import { readTab, writeTab } from "./storage";
import { SuggestionCard } from "./suggestion-card";
import { toolRuns } from "./tool-result";
import { speak, stopSpeaking } from "./speech";
import { VoiceButton } from "./voice-button";

const OWN_KEY = "genie-own-key";
const DOUBLE_TAP_MS = 700;
const STARTERS = [
  "Something spicy under ₹300 in 30 minutes",
  "Kuch halka sa, zyada teekha nahi",
  "Masala dosa for two",
  "Surprise me with a dessert",
];

type Props = { userId: string; name: string; suggestion: Suggestion | null; groupStart: GroupStart | null };

export default function Chat({ userId, name, suggestion, groupStart }: Props) {
  const chatKey = `genie-chat-${userId}`;
  const [ownKey, setOwnKey] = useState<OwnKey | null>(() => readTab<OwnKey>(OWN_KEY));
  const [cart, setCart] = useState<Cart | null>(null);
  const hostGroup = useHostGroup(groupStart?.group ?? null, setCart);
  const [input, setInput] = useState("");
  const [initialMessages] = useState(() => readTab<GenieMessage[]>(chatKey) ?? []);
  const [transport] = useState(() => new DefaultChatTransport<GenieMessage>({ api: "/api/chat" }));
  const end = useRef<HTMLDivElement>(null);
  const keyDialog = useRef<HTMLDialogElement>(null);
  const spoken = useRef(false); // the last message was spoken, so the answer is too
  const sentAt = useRef(0);
  const cartSheet = useRef<HTMLDialogElement>(null);

  const { messages, sendMessage, regenerate, setMessages, status, error, stop, clearError } = useChat<GenieMessage>({
    id: chatKey,
    messages: initialMessages,
    transport,
    onFinish: ({ message, messages: all, isAbort, isError }) => {
      writeTab(chatKey, all);
      if (spoken.current && !isAbort && !isError) speak(message.parts.map((part) => (part.type === "text" ? part.text : "")).join(" "));
    },
  });

  useEffect(() => stopSpeaking, []);

  const working = status === "submitted" || status === "streaming";
  const problem = parseError(error);
  const latest = messages.at(-1);
  // The server adds the timing last, so a reply without it was cut off.
  const cutOff = status === "ready" && latest !== undefined && !latest.metadata?.latencyMs;
  const needsKey = problem !== undefined && isKeyWorthTrying(problem.code);

  const refreshCart = useCallback(() => {
    api<Cart>("/api/cart").then(setCart, () => {});
  }, []);

  // The server owns the cart, so reload it whenever another tool call finishes.
  const finishedCalls = messages.reduce((n, m) => n + toolRuns(m).filter((run) => run.state !== "running").length, 0);
  useEffect(refreshCart, [refreshCart, finishedCalls]);

  useEffect(() => {
    if (messages.length > 0) end.current?.scrollIntoView({ block: "end" });
    else window.scrollTo(0, 0);
  }, [messages, status]);

  const optionsFor = (key: OwnKey | null) => ({ body: key ? { ownKey: key } : {} });

  function send(text: string, bySpeech = false) {
    const trimmed = text.trim();
    if (!trimmed || working) return;
    stopSpeaking();
    spoken.current = bySpeech;
    clearError();
    sentAt.current = Date.now();
    void sendMessage({ text: trimmed }, optionsFor(ownKey));
    setInput("");
    cartSheet.current?.close();
  }

  /** Stop takes the place of Send, so the second tap of a double tap lands on it. That tap didn't mean stop. */
  function stopReply() {
    if (Date.now() - sentAt.current > DOUBLE_TAP_MS) void stop();
  }

  function saveKey(value: OwnKey | null) {
    writeTab(OWN_KEY, value);
    setOwnKey(value);
  }

  /** A new key is most often added after a failure, so answer the waiting message with it. */
  function addKey(value: OwnKey) {
    saveKey(value);
    if (needsKey) void regenerate(optionsFor(value));
  }

  function startOver() {
    setMessages([]);
    writeTab(chatKey, null);
    clearError();
  }

  const ticket = (
    <CartTicket cart={cart} busy={working} onChange={setCart} onCheckout={() => send("Show me the order preview for my cart.")} />
  );
  const keyNote = (
    <OwnKeyNote value={ownKey} highlight={needsKey} onOpen={() => keyDialog.current?.showModal()} onRemove={() => saveKey(null)} />
  );

  const groupCard = groupStart && (
    <HostPanel
      host={hostGroup}
      restaurants={groupStart.restaurants}
      restaurant={cart?.restaurant && { id: cart.restaurant.restaurant_id, name: cart.restaurant.name }}
    />
  );

  return (
    <div className="mx-auto grid w-full max-w-6xl flex-1 gap-10 px-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:px-8">
      <section aria-label="Chat with Genie" className="flex min-w-0 flex-col">
        <div className="flex-1 py-6" role="log" aria-live="polite" aria-busy={working}>
          {messages.length === 0 && (
            <div className="max-w-xl py-6 sm:py-12">
              <h1 className="text-4xl leading-tight font-bold sm:text-5xl">What are we eating, {name}?</h1>
              <p className="mt-3 text-lg text-muted">
                Say it however you like. I check every dish against your diet and allergens, and I never order without your yes.
              </p>
              {suggestion && <SuggestionCard suggestion={suggestion} onPick={(text) => send(text)} />}
              <ul className="mt-6 flex flex-wrap gap-2">
                {STARTERS.map((starter) => (
                  <li key={starter}>
                    <button type="button" className="btn-quiet text-left" onClick={() => send(starter)}>
                      {starter}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {messages.map((message, i) => (
            <Message key={message.id} message={message} last={i === messages.length - 1} working={working} onAnswer={(text) => send(text)} />
          ))}
          {status === "submitted" && <p className="text-muted">Genie is thinking…</p>}
          {(problem || cutOff) && (
            <div role="alert" className="my-4 max-w-md space-y-3 rounded-2xl bg-chilli-soft p-4">
              <p>{problem?.message ?? "Genie didn't finish that reply. Your cart is safe, so please try again."}</p>
              <button type="button" className="btn-quiet" onClick={() => void regenerate(optionsFor(ownKey))}>
                Try again
              </button>
            </div>
          )}
          {(needsKey || messages.length === 0) && (
            <div className="max-w-md space-y-4 lg:hidden">
              {messages.length === 0 && groupCard}
              {keyNote}
            </div>
          )}
          <div ref={end} className="scroll-mb-32" />
        </div>

        <div className="sticky bottom-0 -mx-4 bg-paper px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {cart && cart.items.length > 0 && (
            <button type="button" className="cart-bar mb-2 lg:hidden" onClick={() => cartSheet.current?.showModal()}>
              <CartBarText cart={cart} />
            </button>
          )}
          <form
            className="flex items-center gap-1 rounded-2xl bg-card p-1.5 focus-within:outline-2 focus-within:outline-brand"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <label className="sr-only" htmlFor="genie-input">
              Message Genie
            </label>
            <input
              id="genie-input"
              className="min-h-12 min-w-0 flex-1 bg-transparent px-2.5 text-base sm:px-3 sm:text-lg placeholder:text-muted focus-visible:outline-none"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="What are you craving?"
              autoComplete="off"
              maxLength={1000}
              enterKeyHint="send"
            />
            {/* A phone has room for only one of the two: the microphone until there is something to send. */}
            {!working && (
              <div className={input.trim() ? "max-sm:hidden" : ""}>
                <VoiceButton onText={setInput} onDone={(text) => send(text, true)} />
              </div>
            )}
            {working ? (
              <button type="button" className="btn-quiet min-h-12" onClick={stopReply}>
                Stop
              </button>
            ) : (
              <button type="submit" className="btn-brand min-h-12 max-sm:disabled:hidden" disabled={!input.trim()}>
                Send
              </button>
            )}
          </form>
          {messages.length > 0 && !working && (
            <button type="button" className="mt-1 min-h-11 text-sm sm:min-h-8 text-muted underline" onClick={startOver}>
              Start a new chat
            </button>
          )}
        </div>
      </section>

      <div className="hidden lg:block">
        <div className="sticky top-0 max-h-dvh space-y-4 overflow-y-auto py-6">
          {ticket}
          {groupCard}
          {keyNote}
        </div>
      </div>

      <OwnKeyDialog ref={keyDialog} value={ownKey} onSave={addKey} />
      <dialog ref={cartSheet} aria-label="Your cart" className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg overflow-auto rounded-t-3xl bg-paper text-ink backdrop:bg-ink/50 lg:hidden">
        <div className="space-y-3 p-3">
          {ticket}
          {groupCard}
          <button type="button" className="btn-quiet w-full" onClick={() => cartSheet.current?.close()}>
            Close
          </button>
        </div>
      </dialog>
    </div>
  );
}
