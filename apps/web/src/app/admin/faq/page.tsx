import { API_URL, type PublicFaqEntry } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { FaqCreate, FaqEditor } from "./faq-editor";

export const instant = false;
export const metadata = { title: "Questions fréquentes" };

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
  const session = await readSession();

  let entries: PublicFaqEntry[] | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    const response = await fetch(`${API_URL}/catalog/faq`, {
      headers: session.token ? { authorization: `Bearer ${session.token}` } : {},
      cache: "no-store",
    });
    if (!response.ok) {
      problem = {
        status: response.status,
        message:
          response.status === 403
            ? "Votre rôle ne permet pas de modifier les contenus publics du site."
            : `L'API a répondu ${response.status}.`,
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
        <h1 className="text-lg font-semibold">Questions fréquentes</h1>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const seeded = entries.filter((entry) => entry.seeded);
  const stored = entries.filter((entry) => !entry.seeded);

  return (
    <>
      <div>
        <h1 className="text-lg font-semibold">Questions fréquentes</h1>
        <p className="mt-1 text-xs text-muted">
          Ces {entries.length} questions alimentent la page d&apos;accueil et la
          page d&apos;aide. Une question retirée disparaît du site sans être
          effacée : vous pouvez la republier.
        </p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-3">
          {stored.length > 0 && (
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Questions publiées depuis l&apos;administration
            </p>
          )}
          {stored.map((entry) => (
            <FaqEditor key={entry.id} entry={entry} />
          ))}

          {seeded.length > 0 && (
            <>
              <p className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Questions de démarrage (modifiables, non encore enregistrées)
              </p>
              {seeded.map((entry) => (
                <FaqEditor key={entry.id} entry={entry} />
              ))}
            </>
          )}
        </div>

        <div>
          <FaqCreate />
          <div className="mt-3 rounded-2xl border border-line bg-surface p-4 text-[11px] leading-relaxed text-muted">
            <p className="font-semibold text-foreground">Bon à savoir</p>
            <ul className="mt-1.5 space-y-1">
              <li>
                Les réponses sont du texte simple : aucun HTML n&apos;est
                interprété sur le site.
              </li>
              <li>
                L&apos;ordre d&apos;affichage est un nombre : 1 apparaît en
                premier.
              </li>
              <li>
                Modifier une question de démarrage crée votre version ; la
                question d&apos;origine n&apos;est plus utilisée.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
