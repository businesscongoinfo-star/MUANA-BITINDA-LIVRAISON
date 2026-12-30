/**
 * Numéro au format international (`+242061234567`), ou `null`.
 *
 * Au Congo, le zéro fait partie du numéro national : le retirer envoyait le
 * message à une ligne inexistante. Un numéro national compte au plus dix
 * chiffres ; au-delà, l'indicatif est déjà là même sans « + ».
 */
export function toE164(raw: string | null | undefined, countryCode = '242'): string | null {
  const cleaned = (raw ?? '').trim().replace(/[\s().\-/]/g, '');
  if (!/^\+?\d{6,20}$/.test(cleaned)) return null;
  const digits = cleaned.replace(/\D/g, '');
  const code = countryCode.replace(/\D/g, '');
  let full: string;
  if (cleaned.startsWith('+')) full = digits;
  else if (digits.startsWith('00')) full = digits.slice(2);
  else if (digits.length > 10) full = digits;
  else if (code === '242' && digits.length === 8) full = `${code}0${digits}`;
  else full = digits.length === 9 || digits.length === 10 ? `${code}${digits}` : '';
  return /^[1-9]\d{7,14}$/.test(full) ? `+${full}` : null;
}
