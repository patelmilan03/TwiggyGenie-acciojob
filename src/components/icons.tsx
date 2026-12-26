type Props = { className?: string };

const line = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export const PlusIcon = ({ className = "size-4" }: Props) => (
  <svg {...line} className={className}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const MinusIcon = ({ className = "size-4" }: Props) => (
  <svg {...line} className={className}>
    <path d="M5 12h14" />
  </svg>
);

export const CheckIcon = ({ className = "size-4" }: Props) => (
  <svg {...line} className={className}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

export const StarIcon = ({ className = "size-4" }: Props) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.5 1.2 6.4L12 17.3l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8Z" />
  </svg>
);

/** A star and a number, read out as "Rated 4.7". */
export function Rating({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`}>
      <StarIcon className="mr-1 inline size-3.5 -translate-y-px align-[-0.125em]" />
      <span className="sr-only">Rated </span>
      {value.toFixed(1)}
    </span>
  );
}
