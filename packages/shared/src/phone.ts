/**
 * Comparaison de numéros de téléphone.
 *
 * Le guichet saisit les numéros librement : « +242 06 000 00 01 »,
 * « 06 000 00 01 », « 242060000001 »… Toutes ces écritures désignent la même
 * ligne. Comparer les chaînes telles quelles donne pourtant des résultats
 * faux : c'est ce qui faisait refuser une expédition valide avec
 * « l'expéditeur et le destinataire doivent être deux personnes différentes »
 * alors que les deux fiches étaient bien distinctes.
 *
 * Règle retenue : on compare les chiffres significatifs, c'est-à-dire le
 * numéro sans son indicatif pays. Neuf chiffres au Congo (et dans la plupart
 * des pays desservis), mais la fonction accepte un nombre variable et ne
 * compare que ce qui est comparable.
 */

/** Chiffres seuls, indicatif pays retiré. */
export function phoneDigits(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length === 0) return "";

  // Indicatif international collé au numéro : on ne peut pas le deviner
  // fiablement, donc on se contente des 9 derniers chiffres (numéro national
  // complet au Congo et dans la majorité des pays de la zone).
  return digits.length > 9 ? digits.slice(-9) : digits;
}

/**
 * Vrai quand les deux numéros désignent la même ligne.
 *
 * Un numéro trop court (moins de 6 chiffres) ne permet aucune conclusion :
 * on renvoie `false` plutôt que de bloquer une saisie légitime.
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

/** Clé de recherche stable pour un numéro (identique pour toutes ses écritures). */
export function phoneKey(value: string | null | undefined): string {
  return phoneDigits(value);
}

/** Clé de comparaison des noms : accents, casse et ponctuation ignorés. */
export function nameKey(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Vrai quand les deux parties désignent la même personne : même nom **et**
 * même numéro. Un numéro partagé avec un nom différent reste valide (une
 * famille, un bureau ou un point de vente n'ont souvent qu'une seule ligne).
 */
export function isSameParty(
  a: { fullName?: string | null; phone?: string | null },
  b: { fullName?: string | null; phone?: string | null },
): boolean {
  if (!samePhone(a.phone, b.phone)) return false;
  const left = nameKey(a.fullName);
  const right = nameKey(b.fullName);
  return left !== "" && left === right;
}
