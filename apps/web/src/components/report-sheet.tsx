import Link from "next/link";
import { Logo } from "@/components/logo";
import { PrintButton } from "@/components/print-button";
import { ghost } from "@/app/fournisseur/styles";
import { brand } from "@/lib/brand";
import { reportTools } from "@/lib/reports/tools";
import type { ReportDoc } from "@/lib/reports/types";

/** Document à l'écran, tel qu'il sortira sur le papier, et ses trois sorties. */
export async function ReportSheet({
  doc,
  base,
  query,
  back,
}: {
  doc: ReportDoc;
  /** Adresse du document, sans paramètres. */
  base: string;
  query: URLSearchParams;
  back: string;
}) {
  const { t, moment } = await reportTools();
  const filters = new URLSearchParams(query);
  filters.delete("imprimer");
  const suffix = filters.size ? `?${filters}` : "";
  const empty = doc.tables.every((table) => table.rows.length === 0);

  return (
    <div className="mx-auto w-full max-w-6xl print:max-w-none">
      <style>{`@page{size:A4 ${doc.landscape ? "landscape" : "portrait"};margin:12mm}`}</style>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={back} className="mr-auto inline-flex min-h-11 items-center text-sm text-muted hover:text-foreground">
          {t("retour")}
        </Link>
        <a href={`${base}/csv${suffix}`} className={ghost}>
          {t("csv")}
        </a>
        <a href={`${base}/pdf${suffix}`} className={ghost}>
          {t("pdf")}
        </a>
        <PrintButton label={t("imprimer")} pdf={`${base}/pdf${suffix}`} auto={query.has("imprimer")} />
      </div>

      <article className="paper">
        <header className="flex items-center gap-3">
          <Logo size="md" />
          <div>
            <p className="font-semibold">{brand().name}</p>
            <p className="paper__quiet">{t("etabli", { date: moment(new Date().toISOString()) })}</p>
          </div>
        </header>
        <h1 className="mt-6 text-2xl font-bold normal-case tracking-tight">{doc.title}</h1>
        {doc.subtitle && <p className="paper__quiet mt-1">{doc.subtitle}</p>}

        {doc.facts.length > 0 && (
          <dl className="paper__facts">
            {doc.facts.map(([label, value]) => (
              <div key={label}>
                <dt className="paper__quiet">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {empty ? (
          <p className="mt-6">{t("vide")}</p>
        ) : (
          doc.tables
            .filter((table) => table.rows.length > 0)
            .map((table, index) => (
              <section key={table.title ?? index} className="mt-6">
                {table.title && <h2 className="mb-2 text-base font-bold normal-case">{table.title}</h2>}
                {/* Défilement au clavier aussi, sur un petit écran. */}
                <div
                  className="overflow-x-auto print:overflow-visible"
                  role="region"
                  aria-label={table.title ?? doc.title}
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        {table.columns.map((column) => (
                          <th key={column.label} scope="col" className={column.align === "right" ? "text-right" : ""}>
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {row.map((cell, cellIndex) => (
                            <td
                              key={cellIndex}
                              className={table.columns[cellIndex].align === "right" ? "text-right tabular-nums" : ""}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {table.total && (
                        <tr className="paper__total">
                          {table.total.map((cell, cellIndex) => (
                            <td
                              key={cellIndex}
                              className={table.columns[cellIndex].align === "right" ? "text-right tabular-nums" : ""}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
        )}
        {doc.note && <p className="paper__quiet mt-5">{doc.note}</p>}
      </article>
    </div>
  );
}
