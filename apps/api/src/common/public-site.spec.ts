import { describe, expect, it } from 'vitest';
import { DEFAULT_PUBLIC_SITE_URL, publicSiteUrl, publicTrackingUrl, returnSiteUrl } from './public-site.js';

/**
 * L'adresse publique est utilisée dans des e-mails et des messages WhatsApp :
 * une fois expédiés, ils vivent des mois. Le test verrouille donc deux
 * propriétés : une adresse **stable** par défaut, et aucun lien qui puisse
 * pointer vers une URL de déploiement éphémère.
 */
describe('adresse publique du site', () => {
  it('pointe par défaut vers l’alias de production, pas vers un déploiement', () => {
    expect(DEFAULT_PUBLIC_SITE_URL).toBe('https://muana-bitinda-livraison-2.onrender.com');
    expect(publicSiteUrl()).toBe(DEFAULT_PUBLIC_SITE_URL);
  });

  it('produit un lien de suivi absolu et encodé', () => {
    expect(publicTrackingUrl('MB-2026-000042')).toBe(
      'https://muana-bitinda-livraison-2.onrender.com/suivi?numero=MB-2026-000042',
    );
    expect(publicTrackingUrl('MB 42/2026')).toContain('MB%2042%2F2026');
  });

  it('n’expose jamais d’URL de déploiement générée', () => {
    // Forme `<projet>-<suffixe>-<équipe>.vercel.app` : change à chaque build.
    expect(publicSiteUrl()).not.toMatch(/-[a-z0-9]{6,}-[a-z0-9-]+\.vercel\.app$/);
    expect(publicSiteUrl()).not.toMatch(/-git-/);
  });

  it('retire la barre oblique finale', () => {
    const previous = process.env.PUBLIC_SITE_URL;
    process.env.PUBLIC_SITE_URL = 'https://exemple.test/';
    try {
      expect(publicSiteUrl()).toBe('https://exemple.test');
      expect(publicTrackingUrl('MB-1')).toBe('https://exemple.test/suivi?numero=MB-1');
    } finally {
      if (previous === undefined) delete process.env.PUBLIC_SITE_URL;
      else process.env.PUBLIC_SITE_URL = previous;
    }
  });

  it('ne renvoie un client que vers une adresse connue du site', () => {
    const known = 'https://muana-bitinda-livraison-2.onrender.com';
    expect(returnSiteUrl(known)).toBe(known);
    expect(returnSiteUrl('https://faux-site.example')).toBe(publicSiteUrl());
    expect(returnSiteUrl(undefined)).toBe(publicSiteUrl());
  });
});
