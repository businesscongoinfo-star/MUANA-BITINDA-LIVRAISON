import Link from "next/link";

export type Todo = { label: string; count: number; href: string; urgent?: boolean };

/** Ce qui attend une action ; les lignes à zéro ne s'affichent pas. */
export function TodoList({ items, empty }: { items: Todo[]; empty: string }) {
  const open = items.filter((item) => item.count > 0);
  if (open.length === 0) {
    return <p className="mt-3 text-[15px] leading-relaxed text-muted">{empty}</p>;
  }
  return (
    <ul className="mt-2 divide-y divide-line">
      {open.map((item) => (
        <li key={item.label}>
          <Link
            href={item.href}
            className="flex min-h-13 items-center justify-between gap-3 py-2 text-[15px] underline-offset-4 hover:underline"
          >
            {item.label}
            <span
              className={`min-w-8 rounded-md px-2 py-1 text-center text-sm font-bold tabular-nums ${
                item.urgent ? "bg-rose-500/15 text-danger" : "bg-amber-500/15 text-warn"
              }`}
            >
              {item.count}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
