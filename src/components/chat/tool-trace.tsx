import { describe, type ToolRun } from "./tool-result";

const DOT = { running: "bg-marigold working-dot", done: "bg-leaf", refused: "bg-chilli" } as const;

export function ToolTrace({ runs }: { runs: ToolRun[] }) {
  return (
    <ol className="my-2 space-y-1 border-l-2 border-line pl-3 text-sm" aria-label="Steps Genie took">
      {runs.map((run) => (
        <li key={run.id}>
          <details>
            <summary className="flex min-h-7 list-none items-baseline gap-2 rounded text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              <span aria-hidden className={`size-2 shrink-0 translate-y-[-1px] rounded-full ${DOT[run.state]}`} />
              <span className="min-w-0">{describe(run)}</span>
              <code className="ml-auto hidden shrink-0 text-xs sm:inline">{run.name}</code>
            </summary>
            <pre className="my-1 max-h-56 overflow-auto rounded-lg bg-ink p-3 text-xs leading-relaxed text-paper">
              {JSON.stringify({ input: run.input, output: run.refusal ?? run.data }, null, 2)}
            </pre>
          </details>
        </li>
      ))}
    </ol>
  );
}
