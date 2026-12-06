/**
 * Comparaison de numéros de téléphone (côté API).
 *
 * Même règle que `packages/shared/src/phone.ts`, utilisé par le site : les
 * deux doivent répondre la même chose, sinon le formulaire laisse passer une
 * saisie que l'API refuse (ou l'inverse). L'API ne peut pas importer le paquet
 * partagé — son build serverless compile uniquement `src` — d'où ce miroir,
 * couvert par `phone.spec.ts`.
 *
 * Un numéro se compare sur ses chiffres significatifs : « +242 06 000 00 01 »,
 * « 06 000 00 01 » et « 242060000001 » désignent la même ligne.
 */

/** Chiffres seuls, indicatif pays retiré (9 derniers au Congo). */
export function phoneDigits(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (digits.length === 0) return '';
  return digits.length > 9 ? digits.slice(-9) : digits;
}

/**
 * Vrai quand les deux numéros désignent la même ligne.
 *
 * En dessous de 6 chiffres, aucune conclusion : on renvoie `false` pour ne pas
 * bloquer une saisie légitime.
 */
export function samePhone(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = phoneDigits(a);
  const right = phoneDigits(b);
  if (left.length < 6 || right.length < 6) return false;
  return left === right || left.endsWith(right) || right.endsWith(left);
}
