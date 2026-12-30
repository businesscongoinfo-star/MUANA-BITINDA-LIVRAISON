/**
 * Pays où MonéRails encaisse par API, avec leur devise (docs « Coverage »).
 *
 * Le Nigeria, le Ghana et le Kenya n'y sont pas : leur ouverture par API est
 * annoncée mais refusée aujourd'hui (`currency_unsupported`).
 */
export const GATEWAY_COUNTRIES: Record<string, string> = {
  CG: 'XAF',
  CM: 'XAF',
  GA: 'XAF',
  TD: 'XAF',
  CF: 'XAF',
  CD: 'CDF',
  CI: 'XOF',
  SN: 'XOF',
  BJ: 'XOF',
  TG: 'XOF',
  BF: 'XOF',
  ML: 'XOF',
  NE: 'XOF',
  GW: 'XOF',
  GN: 'GNF',
  RW: 'RWF',
  UG: 'UGX',
  TZ: 'TZS',
};

/** Devises envoyées à la passerelle en centièmes, bien qu'en unités entières. */
const IN_HUNDREDTHS = new Set(['CDF', 'TZS']);

export function toGatewayMinor(amount: number, currency: string): number {
  return IN_HUNDREDTHS.has(currency) ? amount * 100 : amount;
}
