import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Codes à 6 chiffres des applications d'authentification (TOTP, RFC 6238).
 *
 * Paramètres par défaut de Google Authenticator, Microsoft Authenticator, Authy
 * ou 1Password : SHA-1, 6 chiffres, 30 secondes.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PERIOD = 30;

export function base32(bytes: Buffer): string {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) {
    out += ALPHABET[Number.parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  }
  return out;
}

function fromBase32(text: string): Buffer {
  let bits = '';
  for (const char of text) bits += ALPHABET.indexOf(char).toString(2).padStart(5, '0');
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
}

/** Secret de 160 bits, la taille recommandée pour SHA-1. */
export const newSecret = (): string => base32(randomBytes(20));

export const stepAt = (now: number): number => Math.floor(now / 1000 / PERIOD);

export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0xf;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/**
 * Créneau auquel correspond le code, ou `null`.
 *
 * Un créneau d'écart est toléré de chaque côté (horloge du téléphone, saisie
 * lente). `after` écarte un code déjà utilisé : lu par-dessus l'épaule, il ne
 * doit pas servir deux fois.
 */
export function matchCode(
  secret: string,
  code: string,
  now: number,
  after = -1,
): number | null {
  const current = stepAt(now);
  for (const step of [current, current - 1, current + 1]) {
    if (step <= after) continue;
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

/** Adresse lue par l'application quand elle scanne le QR code. */
export function otpauthUrl(secret: string, account: string, issuer: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
}
