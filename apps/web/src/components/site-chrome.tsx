import Link from "next/link";

export function SiteHeader({ active }: { active?: "suivi" | "expeditions" }) {
  const link = (href: string, label: string, key: "suivi" | "expeditions") => (
    <Link
      href={href}
      className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active === key
          ? "bg-brand/10 text-brand-dark"
          : "text-muted hover:bg-black/[0.04] hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-sm font-bold text-white">
            MB
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-semibold">Muana Bitinda</span>
            <span className="text-[11px] uppercase tracking-wider text-muted">
              Livraison
            </span>
          </span>
        </Link>

        <nav className="ml-2 flex items-center gap-1">
          {link("/", "Suivre un colis", "suivi")}
          {link("/expeditions", "Expéditions", "expeditions")}
        </nav>

        <span className="ml-auto hidden text-xs text-muted sm:block">
          Kinshasa · Lubumbashi
        </span>
      </div>
    </header>
  );
}

export function DemoBanner() {
  return (
    <div className="border-b border-amber-200 bg-amber-50">
      <div className="mx-auto w-full max-w-6xl px-5 py-2 text-xs text-amber-800">
        <span className="mr-1.5 inline-flex items-center rounded-full bg-amber-200/70 px-2 py-0.5 font-semibold uppercase tracking-wide">
          Démo
        </span>
        Données d&apos;exemple — la base de données n&apos;est pas encore
        connectée (variable <code className="font-mono">DATABASE_URL</code>).
      </div>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-5 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <span>© Muana Bitinda Livraison</span>
        <span>Suivi de colis · Expéditions · Agences</span>
      </div>
    </footer>
  );
}
