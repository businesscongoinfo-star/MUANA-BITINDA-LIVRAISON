import Link from "next/link";

type Section = "suivi" | "client" | "admin";

const NAV: { href: string; label: string; key: Section }[] = [
  { href: "/suivi", label: "Suivre un colis", key: "suivi" },
  { href: "/client", label: "Espace client", key: "client" },
  { href: "/admin", label: "Espace admin", key: "admin" },
];

export function SiteHeader({ active }: { active?: Section }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-sm font-bold text-white">
            MB
          </span>
          <span className="hidden flex-col leading-tight sm:flex">
            <span className="text-sm font-semibold">Muana Bitinda</span>
            <span className="text-[11px] uppercase tracking-wider text-muted">
              Livraison
            </span>
          </span>
        </Link>

        <nav className="ml-1 flex flex-1 items-center gap-1 overflow-x-auto">
          {NAV.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active === item.key
                  ? "bg-brand/10 text-brand-dark"
                  : "text-muted hover:bg-black/[0.04] hover:text-foreground"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <span className="hidden text-xs text-muted lg:block">
          Kinshasa · Lubumbashi
        </span>
      </div>
    </header>
  );
}

export function DemoBanner({ scope }: { scope?: string }) {
  return (
    <div className="border-b border-amber-200 bg-amber-50">
      <div className="mx-auto w-full max-w-7xl px-5 py-2 text-xs text-amber-800">
        <span className="mr-1.5 inline-flex items-center rounded-full bg-amber-200/70 px-2 py-0.5 font-semibold uppercase tracking-wide">
          Démo
        </span>
        Données d&apos;exemple — la base de données n&apos;est pas encore
        connectée (variable <code className="font-mono">DATABASE_URL</code>).
        {scope ? ` ${scope}` : ""}
      </div>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <span>© Muana Bitinda Livraison</span>
        <span className="flex gap-4">
          <Link href="/suivi" className="hover:text-foreground">
            Suivi
          </Link>
          <Link href="/client" className="hover:text-foreground">
            Espace client
          </Link>
          <Link href="/admin" className="hover:text-foreground">
            Espace admin
          </Link>
        </span>
      </div>
    </footer>
  );
}
