#!/usr/bin/env node
/**
 * Vérifie les enregistrements DNS d'un domaine d'envoi Resend (jeu « Forge »).
 *
 *   node scripts/check-mail-dns.mjs exemple.com
 *   node scripts/check-mail-dns.mjs exemple.com --inbound inbound
 *
 * Ne nécessite aucune dépendance : interroge DNS-over-HTTPS (dns.google).
 * Sortie : une ligne par enregistrement, OK / MANQUANT / INATTENDU, code 1 si
 * au moins un enregistrement obligatoire est absent.
 */

const DNS = 'https://dns.google/resolve';

const args = process.argv.slice(2);
const domain = args.find((a) => !a.startsWith('--'));
const inboundIndex = args.indexOf('--inbound');
const inboundHost = inboundIndex >= 0 ? args[inboundIndex + 1] : 'receive';

if (!domain) {
  console.error('Usage : node scripts/check-mail-dns.mjs <domaine> [--inbound <host>]');
  process.exit(2);
}

async function query(name, type) {
  const url = `${DNS}?name=${encodeURIComponent(name)}&type=${type}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`DNS ${type} ${name} : HTTP ${res.status}`);
  const body = await res.json();
  return (body.Answer ?? []).map((a) => String(a.data).replace(/^"|"$/g, ''));
}

const checks = [];

function check(label, name, type, expected, { required = true } = {}) {
  checks.push({ label, name, type, expected, required });
}

check('Return-Path (SPF)', `send.${domain}`, 'CNAME', 'send.forge.rmta.net');
check('Return-Path secondaire', `rsend.${domain}`, 'CNAME', 'rsend-euw1.forge.rmta.net');
check('DKIM', `resend._domainkey.${domain}`, 'TXT', 'p=');
check('Réception (optionnel)', `${inboundHost}.${domain}`, 'MX', 'receive-euw1.forge.rmta.net', {
  required: false,
});
check('DMARC (recommandé)', `_dmarc.${domain}`, 'TXT', 'v=DMARC1', { required: false });

let failed = 0;

for (const { label, name, type, expected, required } of checks) {
  let answers = [];
  try {
    answers = await query(name, type);
  } catch (error) {
    console.log(`ERREUR   ${label.padEnd(24)} ${type} ${name} — ${error.message}`);
    if (required) failed += 1;
    continue;
  }

  const match = answers.find((value) =>
    expected === 'p=' ? value.startsWith('p=') : value.toLowerCase().includes(expected.toLowerCase()),
  );

  if (match) {
    const short = match.length > 48 ? `${match.slice(0, 45)}…` : match;
    console.log(`OK       ${label.padEnd(24)} ${type} ${name} → ${short}`);
  } else if (answers.length === 0) {
    console.log(`${required ? 'MANQUANT' : 'ABSENT  '} ${label.padEnd(24)} ${type} ${name}`);
    if (required) failed += 1;
  } else {
    console.log(`INATTENDU ${label.padEnd(23)} ${type} ${name} → ${answers.join(' | ')}`);
    if (required) failed += 1;
  }
}

console.log(
  failed === 0
    ? `\nTous les enregistrements obligatoires répondent pour ${domain}.`
    : `\n${failed} enregistrement(s) obligatoire(s) à corriger pour ${domain}.`,
);

process.exit(failed === 0 ? 0 : 1);
