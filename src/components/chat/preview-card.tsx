import { rupees } from "@/components/format";
import type { OrderPreview } from "@/lib/contracts";

type Props = { preview: OrderPreview; active: boolean; onAnswer: (text: string) => void };

export function PreviewCard({ preview, active, onAnswer }: Props) {
  return (
    <section aria-label="Order preview" className="my-3 max-w-md rounded-xl border-2 border-marigold bg-card p-4">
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
