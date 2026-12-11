import { StatusController } from './status.controller.js';
import type { FirestoreService } from '../firebase/firestore.service.js';
import type { FileStorageService } from '../files/file-storage.service.js';
import type { SupabaseStorageService } from '../files/supabase-storage.service.js';

/** Faux objet Response : on ne retient que le code HTTP posé. */
const fakeResponse = () => {
  const state = { status: 200 };
  return {
    state,
    response: {
      status(code: number) {
        state.status = code;
        return this;
      },
    } as never,
  };
};

const service = (ready: boolean) => ({ ready }) as unknown as FirestoreService;

/**
 * Faux service de stockage : le diagnostic ne doit jamais faire échouer la
 * sonde, même quand Firebase est injoignable (le cas en test).
 */
const storage = (cause: string | null = null) =>
  ({
    diagnose: async () => ({
      configured: cause === null,
      bucket: 'muana-bitinda-livraison.firebasestorage.app',
      project: 'muana-bitinda-livraison',
      bucketExists: cause === null,
      writable: cause === null,
      cause,
    }),
  }) as unknown as FileStorageService;

/** Faux stockage Supabase : son diagnostic ne doit pas non plus bloquer. */
const supabase = (reachable: boolean) =>
  ({
    diagnose: async () => ({
      configured: true,
      bucket: 'photos',
      reachable,
      cause: reachable ? null : 'Le bucket de photos n’existe pas dans Supabase',
    }),
  }) as unknown as SupabaseStorageService;

describe('StatusController', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env };
    for (const key of [
      'FIREBASE_SERVICE_ACCOUNT',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_CLIENT_EMAIL',
      'FIREBASE_PRIVATE_KEY',
    ]) {
      delete process.env[key];
    }
  });

  afterAll(() => {
    process.env = env;
  });

  it('signale le mode démonstration en 503 quand rien n’est configuré', async () => {
    const { state, response } = fakeResponse();
    const body = await new StatusController(service(false), storage(), supabase(true)).status(response);

    expect(state.status).toBe(503);
    expect(body.configured).toBe(false);
    expect(body.database).toBe('demo');
    expect(body.hint).toContain('FIREBASE_SERVICE_ACCOUNT');
  });

  it('répond 200 quand Firestore est branché, sans divulguer la clé', async () => {
    const { state, response } = fakeResponse();
    const body = await new StatusController(service(true), storage(), supabase(true)).status(response);

    expect(state.status).toBe(200);
    expect(body.configured).toBe(true);
    expect(body.database).toBe('firestore');
    expect(JSON.stringify(body)).not.toContain('PRIVATE KEY');
  });

  it('expose l’état du stockage : cause nommée quand le bucket manque', async () => {
    const { response } = fakeResponse();
    const body = await new StatusController(
      service(true),
      storage('Le bucket « x » n’existe pas dans le projet Firebase'),
      supabase(false),
    ).status(response);

    const storageState = body.storage as { bucketExists: boolean | null; cause: string | null };
    expect(storageState.bucketExists).toBe(false);
    expect(storageState.cause).toContain('n’existe pas');
    // Le stockage de secours est sondé lui aussi : c'est lui qui sert en
    // production quand Firebase n'a pas de bucket.
    expect((body.supabaseStorage as { reachable: boolean }).reachable).toBe(false);
  });
});
