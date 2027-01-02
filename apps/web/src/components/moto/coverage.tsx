import Link from "next/link";
import { IconPhone } from "@/components/icons";
import { PHONE_DISPLAY, telHref, whatsappHref } from "@/lib/contact";
import { flag } from "@/lib/flag";
import type { MotoTools } from "@/lib/moto/text";
import type { Coverage } from "@/lib/moto/types";

/**
 * Pays de la livraison à moto.
 *
 * Une ville n'apparaît que si la direction y a publié un tarif ; les autres
 * pays donnent leur numéro, ou celui de l'entreprise.
 */
export function CoverageList({ countries, site, tools }: {
  countries: Coverage[];
  site: { phone: string; whatsapp?: string | null };
  tools: MotoTools;
}) {
  const { t, money, country: nameOf } = tools;
  const link = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3.5 text-[15px] hover:border-foreground";
  const rows = [...countries].sort((a, b) => b.cities.length - a.cities.length);
  return (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map(({ code, cities, ...own }) => {
        const phone = own.phone ?? site.phone;
        // Le WhatsApp de la maison ne sert que si le pays n'a pas ses propres numéros.
        const whatsapp = own.whatsapp ?? (own.phone ? null : site.whatsapp);
        return (
          <li key={code} className="grid items-center gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <div className="flex items-center gap-3.5">
              <span aria-hidden className="text-3xl leading-none">{flag(code)}</span>
              <div>
                <h3 className="text-lg font-bold leading-tight">{nameOf(code)}</h3>
                {cities.length === 0 && <p className="text-sm text-muted">{t("where-phone")}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 sm:justify-end">
              {cities.map((city) => (
                <Link key={city.id} href={`/course-moto?ville=${city.id}#commande`} className={`${link} border-brand/40 bg-brand-soft text-brand-dark`}>
                  <span><span className="font-semibold">{city.name}</span>, {t("where-from", { amount: money(city.from, city.currency) })}</span>
                </Link>
              ))}
              {cities.length === 0 && (
                <>
                  <a href={telHref(phone)} className={`${link} tabular-nums`}><IconPhone className="size-4" />{PHONE_DISPLAY(phone)}</a>
                  {whatsapp && (
                    <a href={whatsappHref(whatsapp, `${t("page-title")}, ${nameOf(code)}`)} target="_blank" rel="noopener noreferrer" className={link}>WhatsApp</a>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
