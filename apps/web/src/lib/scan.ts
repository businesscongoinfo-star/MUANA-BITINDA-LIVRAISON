/**
 * Numéro de suivi lu dans un QR code, sinon `null`.
 *
 * Nos étiquettes et nos reçus portent un lien `…/suivi?numero=MB-…` ; seul le
 * numéro est gardé, l'adresse n'est jamais ouverte.
 */
export function trackingNumberFrom(value: string): string | null {
  return /\bMB-\d{4}-\d{4,}\b/i.exec(decodeURIComponentSafe(value))?.[0].toUpperCase() ?? null;
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
