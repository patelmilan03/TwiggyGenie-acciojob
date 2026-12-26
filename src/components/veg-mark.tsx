import type { VegType } from "@/lib/domain";

const STYLE: Record<VegType, { color: string; text: string }> = {
  veg: { color: "#0b7a3b", text: "Vegetarian" },
  egg: { color: "#b97a00", text: "Contains egg" },
  nonveg: { color: "#a3281e", text: "Non-vegetarian" },
};

/** The square food mark printed on packaging in India: a dot for veg, a triangle for non-veg. */
export function VegMark({ type }: { type: VegType }) {
  const { color, text } = STYLE[type];
  return (
    <svg viewBox="0 0 16 16" className="size-4 shrink-0" role="img" aria-label={text}>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke={color} strokeWidth="1.6" />
      {type === "nonveg" ? <path d="M8 4.2 12 11.4H4z" fill={color} /> : <circle cx="8" cy="8" r="3.4" fill={color} />}
    </svg>
  );
}
