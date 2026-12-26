import { MinusIcon, PlusIcon } from "@/components/icons";

type Props = { name: string; quantity: number; disabled: boolean; onChange: (quantity: number) => void };

/** One less, the quantity, one more. Zero removes the dish. */
export function Stepper({ name, quantity, disabled, onChange }: Props) {
  const button =
    "grid size-11 place-items-center rounded-lg border border-edge bg-card transition-colors hover:border-brand hover:text-brand disabled:opacity-50";
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" className={button} disabled={disabled} aria-label={`One less ${name}`} onClick={() => onChange(quantity - 1)}>
        <MinusIcon />
      </button>
      <span className="min-w-8 text-center font-semibold tabular-nums">{quantity}</span>
      <button type="button" className={button} disabled={disabled} aria-label={`One more ${name}`} onClick={() => onChange(quantity + 1)}>
        <PlusIcon />
      </button>
    </div>
  );
}
