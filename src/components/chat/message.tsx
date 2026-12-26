import { OrderTracker } from "@/components/order-tracker";
import type { GenieMessage } from "@/lib/agent/run";
import { ConfirmAgainCard, PreviewCard } from "./preview-card";
import { RichText } from "./rich-text";
import { dataOf, type ToolRun, toToolRun } from "./tool-result";
import { ToolTrace } from "./tool-trace";

type Props = { message: GenieMessage; last: boolean; working: boolean; onAnswer: (text: string) => void };
type Block = { kind: "text"; text: string } | { kind: "tools"; runs: ToolRun[] };

export function Message({ message, last, working, onAnswer }: Props) {
  if (message.role === "user") {
    return (
      <div className="my-4 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-lg whitespace-pre-wrap text-white">
        {message.parts.map((part) => (part.type === "text" ? part.text : "")).join("")}
      </div>
    );
  }

  const blocks = toBlocks(message);
  const runs = blocks.flatMap((block) => (block.kind === "tools" ? block.runs : []));
  const preview = runs.map((run) => dataOf(run, "preview_order")).findLast((data) => data !== undefined);
  const order = runs.map((run) => dataOf(run, "place_order")).findLast((data) => data !== undefined);
  const askAgain = runs.findLast((run) => run.refusal?.code === "SECOND_CONFIRMATION_REQUIRED")?.refusal?.details?.total;
  const models = [...new Set(message.metadata?.calls.map((call) => call.model))];

  return (
    <article className="my-4 max-w-2xl" aria-label="Genie">
      {blocks.map((block, i) => (block.kind === "text" ? <RichText key={i} text={block.text} /> : <ToolTrace key={i} runs={block.runs} />))}
      {preview && !order && askAgain === undefined && !working && <PreviewCard preview={preview} active={last} onAnswer={onAnswer} />}
      {typeof askAgain === "number" && last && !working && <ConfirmAgainCard total={askAgain} onAnswer={onAnswer} />}
      {order && <OrderTracker initial={order} />}
      {models.length > 0 && (
        <p className="mt-1 text-sm text-muted">
          Answered by {models.map((id) => id.split("/").at(-1)).join(", then ")} in {((message.metadata?.latencyMs ?? 0) / 1000).toFixed(1)} s
        </p>
      )}
    </article>
  );
}

/** Groups neighbouring tool calls so they read as one trace. */
function toBlocks(message: GenieMessage): Block[] {
  const blocks: Block[] = [];
  for (const part of message.parts) {
    const run = toToolRun(part);
    const previous = blocks.at(-1);
    if (run) {
      if (previous?.kind === "tools") previous.runs.push(run);
      else blocks.push({ kind: "tools", runs: [run] });
    } else if (part.type === "text" && part.text.trim()) {
      blocks.push({ kind: "text", text: part.text });
    }
  }
  return blocks;
}
