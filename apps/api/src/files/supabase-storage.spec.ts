import { describe, expect, it, vi } from 'vitest';
import {
  explainSupabaseFailure,
  publicUrl,
  readSupabaseConfig,
  supabaseConfigured,
  SupabaseStorageService,
} from './supabase-storage.service.js';

/**
 * Le stockage de secours doit dire **pourquoi** il refuse.
 * C'est la leçon du chantier précédent : un message unique « vérifiez la
 * connexion » ne permettait ni à l'agent d'agir, ni au support de diagnostiquer.
 */
describe('readSupabaseConfig', () => {
  it('lit l’URL et la clé de service', () => {
    const config = readSupabaseConfig({
      SUPABASE_URL: 'https://exemple.supabase.co/',
      SUPABASE_SERVICE_ROLE_KEY: 'cle-secrete',
    } as NodeJS.ProcessEnv);

    expect(config).toEqual({
      url: 'https://exemple.supabase.co',
      key: 'cle-secrete',
      bucket: 'photos',
    });
  });

  it('accepte le nom public de l’URL et le bucket surchargé', () => {
    const config = readSupabaseConfig({
      NEXT_PUBLIC_SUPABASE_URL: 'https://exemple.supabase.co',
      SUPABASE_SECRET_KEY: 'sb_secret_x',
      SUPABASE_STORAGE_BUCKET: 'photos-colis',
    } as NodeJS.ProcessEnv);

    expect(config?.bucket).toBe('photos-colis');
    expect(supabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: 'https://x', SUPABASE_SECRET_KEY: 'k' } as NodeJS.ProcessEnv)).toBe(true);
  });

  it('ne prétend rien quand la clé manque', () => {
    expect(readSupabaseConfig({ SUPABASE_URL: 'https://exemple.supabase.co' } as NodeJS.ProcessEnv)).toBeNull();
    expect(supabaseConfigured({} as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe('publicUrl', () => {
  it('encode chaque segment sans écraser les dossiers', () => {
    expect(publicUrl({ url: 'https://x.supabase.co', bucket: 'photos' }, 'shipments/abc/1 photo.jpg')).toBe(
      'https://x.supabase.co/storage/v1/object/public/photos/shipments/abc/1%20photo.jpg',
    );
  });
});

describe('explainSupabaseFailure', () => {
  it('nomme une photo trop lourde', () => {
    expect(explainSupabaseFailure(413, '')).toContain('6 Mo');
  });

  it('nomme un bucket absent', () => {
    expect(explainSupabaseFailure(400, '{"message":"Bucket not found"}')).toContain('bucket');
    expect(explainSupabaseFailure(404, '')).toContain('introuvable');
  });

  it('nomme un refus de droits', () => {
    expect(explainSupabaseFailure(403, '')).toContain('SUPABASE_SERVICE_ROLE_KEY');
  });

  it('nomme un format refusé', () => {
    expect(explainSupabaseFailure(415, 'mime type image/gif is not supported')).toContain('JPEG');
  });

  it('rassure quand le stockage ne répond pas', () => {
    expect(explainSupabaseFailure(500, '')).toContain('n’a pas répondu');
  });

  it('reprend le détail pour un cas inconnu', () => {
    expect(explainSupabaseFailure(418, 'théière')).toContain('théière');
  });
});

describe('adresse des photos', () => {
  it('porte un UUID complet : on ne la devine pas', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'cle');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
    try {
      const { path } = await new SupabaseStorageService().upload({
        buffer: Buffer.from('x'),
        contentType: 'image/jpeg',
        folder: 'shipments',
        entityId: '../abc',
      });
      expect(path).toMatch(/^shipments\/abc\/\d+-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
