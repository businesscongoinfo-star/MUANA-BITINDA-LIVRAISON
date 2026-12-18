import { API_URL, apiFetch, type PublicFaqEntry } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { FaqCreate, FaqEditor } from "./faq-editor";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;
export async function generateMetadata() {
  const t = adminText(await currentLocale());
  return { title: t("faq/titre") };
}

/**
 * Édition de la FAQ publique.
 *
 * La liste vient de `/api/catalog/faq` (toutes les questions, y compris les
 * questions retirées) et non de la route publique : l'administrateur doit voir
 * ce qui est masqué pour pouvoir le republier.
 *
 * Réservé à `settings.manage` côté API ; le lien n'apparaît d'ailleurs dans le
 * menu que pour les profils concernés.
 */
export default async function AdminFaq() {
  const text = adminText(await currentLocale());
  const session = await readSession();

  let entries: PublicFaqEntry[] | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    const response = await apiFetch(`${API_URL}/catalog/faq`, {
      headers: session.token ? { authorization: `Bearer ${session.token}` } : {},
      cache: "no-store",
    });
    if (!response.ok) {
      problem = {
        status: response.status,
        message:
          response.status === 403
            ? text("faq/votre-role-ne-permet-pas-de-modifier-les-conte")
            : text("faq/api-repondu").replace("{status}", String(response.status)),
        notes: [],
      };
    } else {
      entries = (await response.json()) as PublicFaqEntry[];
    }
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!entries) {
    return (
      <>
        <h1 className="text-lg font-semibold">{text("faq/questions-frequentes")}</h1>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const seeded = entries.filter((entry) => entry.seeded);
  const stored = entries.filter((entry) => !entry.seeded);

  return (
    <>
      <div>
        <h1 className="text-lg font-semibold">{text("faq/questions-frequentes")}</h1>
        <p className="mt-1 text-xs text-muted">
          {text("faq/ces-questions").replace("{n}", String(entries.length))}
        </p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-3">
          {stored.length > 0 && (
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{text("faq/publiees")}</p>
          )}
          {stored.map((entry) => (
            <FaqEditor key={entry.id} entry={entry} />
          ))}

          {seeded.length > 0 && (
            <>
              <p className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{text("faq/demarrage")}</p>
              {seeded.map((entry) => (
                <FaqEditor key={entry.id} entry={entry} />
              ))}
            </>
          )}
        </div>

        <div>
          <FaqCreate />
          <div className="mt-3 rounded-2xl border border-line bg-surface p-4 text-[11px] leading-relaxed text-muted">
            <p className="font-semibold text-foreground">{text("faq/bon-a-savoir")}</p>
            <ul className="mt-1.5 space-y-1">
              <li>{text("faq/reponses-texte")}</li>
              <li>{text("faq/ordre")}</li>
              <li>{text("faq/modifier-demarrage")}</li>
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
