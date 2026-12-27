import { rupees } from "@/components/format";
import type { OrderPreview } from "@/lib/contracts";

type Props = { preview: OrderPreview; active: boolean; onAnswer: (text: string) => void };

export function PreviewCard({ preview, active, onAnswer }: Props) {
  return (
    <section aria-label="Order preview" className="my-3 max-w-md panel">
      <h3 className="text-lg font-bold">{preview.restaurant.name}</h3>
      <ul className="mt-2 space-y-1">
        {preview.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between gap-4">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="tabular-nums">{rupees(item.line_total)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between border-t border-line pt-3 text-lg font-bold">
        <span>Total</span>
        <span className="tabular-nums">{rupees(preview.total)}</span>
      </p>
      <p className="mt-1 text-sm text-muted">
        About {preview.eta_minutes} minutes to {preview.address}
      </p>
      {/* A chat saved in the browser before this field existed has no warnings. */}
      {preview.warnings?.map((warning) => (
        <p key={warning} className="mt-3 rounded-xl bg-sun-soft px-4 py-2 text-sm">
          {warning}
        </p>
      ))}
      {active && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => onAnswer("Yes, place the order.")}>
            Place order for {rupees(preview.total)}
          </button>
          <button type="button" className="btn-quiet" onClick={() => onAnswer("Not yet, I want to change something.")}>
            Change something
          </button>
        </div>
      )}
    </section>
  );
}

type AgainProps = { total: number; onAnswer: (text: string) => void };

/** Shown when the server wants a second yes: above ₹2,000, or above the customer's usual budget. */
export function ConfirmAgainCard({ total, onAnswer }: AgainProps) {
  return (
    <section aria-label="Confirm once more" className="my-3 max-w-md rounded-2xl bg-sun-soft p-5">
      <p>
        Nothing is ordered yet. This one costs <strong>{rupees(total)}</strong>, so please confirm once more.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => onAnswer(`Yes, I'm sure. Place it for ${rupees(total)}.`)}>
          Yes, place it
        </button>
        <button type="button" className="btn-quiet" onClick={() => onAnswer("No, don't place it. Let's change the order.")}>
          No, change it
        </button>
      </div>
    </section>
  );
}
