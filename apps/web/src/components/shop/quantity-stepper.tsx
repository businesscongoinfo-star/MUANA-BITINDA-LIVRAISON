"use client";

/** Sélecteur de quantité : boutons de 44 px, tenables au pouce. */
export function QuantityStepper({
  value,
  max,
  min = 1,
  onChange,
  labels,
}: {
  value: number;
  max: number;
  min?: number;
  onChange: (next: number) => void;
  labels: { quantity: string; decrease: string; increase: string };
}) {
  const button =
    "grid size-11 place-items-center text-lg font-medium text-foreground hover:bg-surface-2 disabled:text-muted/50 disabled:hover:bg-transparent";
  return (
    <div className="inline-flex items-center overflow-hidden rounded-lg border border-line bg-surface">
      <button
        type="button"
        aria-label={labels.decrease}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className={button}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={labels.quantity}
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          const next = Number.parseInt(event.target.value, 10);
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
        }}
        className="h-11 w-11 border-x border-line bg-transparent text-center text-sm font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={labels.increase}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className={button}
      >
        +
      </button>
    </div>
  );
}
