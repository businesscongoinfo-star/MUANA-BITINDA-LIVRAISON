import {
  CanActivate,
  Injectable,
  mixin,
  ServiceUnavailableException,
  Type,
} from '@nestjs/common';

/**
 * Modules que l'administrateur allume ou coupe depuis son espace.
 *
 * Couper un module ferme les **nouvelles** demandes (commande, inscription,
 * devis) ; ce qui est déjà en cours reste lisible et traité. Le site masque les
 * entrées, l'API refuse : l'un sans l'autre laisserait une porte ouverte.
 */
export const FEATURES = [
  'shop',
  'vendorSignup',
  'clientSignup',
  'quotes',
  'support',
  'assistant',
  'moto',
] as const;
export type Feature = (typeof FEATURES)[number];
export type FeatureFlags = Record<Feature, boolean>;

export const ALL_FEATURES: FeatureFlags = {
  shop: true,
  vendorSignup: true,
  clientSignup: true,
  quotes: true,
  support: true,
  assistant: true,
  moto: true,
};

const CLOSED: Record<Feature, string> = {
  shop: 'La boutique est fermée pour le moment.',
  vendorSignup: 'L’ouverture de nouvelles boutiques est suspendue pour le moment.',
  clientSignup: 'La création de compte est suspendue pour le moment.',
  quotes: 'Les demandes de devis en ligne sont suspendues : appelez-nous.',
  support: 'La messagerie du site est fermée pour le moment : appelez-nous.',
  assistant: 'L’assistant est désactivé pour le moment.',
  moto: 'La commande de course à moto est fermée pour le moment.',
};

let current: FeatureFlags = { ...ALL_FEATURES };

/** Tout est ouvert tant que l'administrateur n'a pas explicitement coupé. */
export function readFeatures(stored: unknown): FeatureFlags {
  const saved = (stored ?? {}) as Partial<Record<string, unknown>>;
  return Object.fromEntries(
    FEATURES.map((feature) => [feature, saved[feature] !== false]),
  ) as FeatureFlags;
}

export function setFeatures(flags: FeatureFlags): void {
  current = { ...flags };
}

export const featureEnabled = (feature: Feature): boolean => current[feature];

/** Refuse la route quand le module est coupé. */
export const FeatureGate = (feature: Feature): Type<CanActivate> => {
  @Injectable()
  class FeatureGateMixin implements CanActivate {
    canActivate(): boolean {
      if (!featureEnabled(feature)) throw new ServiceUnavailableException(CLOSED[feature]);
      return true;
    }
  }
  return mixin(FeatureGateMixin);
};
