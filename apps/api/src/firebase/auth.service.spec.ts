import { FirebaseAuthService } from './auth.service.js';
import type { FirestoreService } from './firestore.service.js';
import type { FirebaseAccountsService } from './firebase-accounts.service.js';

/** Firestore « prêt » factice : la vérification des jetons ne l'utilise pas. */
const firestoreStub = {
  enabled: true,
  ready: true,
} as unknown as FirestoreService;

/** Jeton Firebase factice : signature bidon, revendications lisibles. */
const token = (claims: Record<string, unknown>) => {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256', algId: 'x' })}.${encode(claims)}.signature`;
};

const env = process.env;

describe('FirebaseAuthService — lecture du jeton', () => {
  let service: FirebaseAuthService;

  beforeAll(() => {
    process.env = { ...env };
    // Projet configuré différent de celui du jeton : cas d'une clé créée dans
    // un autre projet Firebase. La vérification doit quand même aboutir.
    process.env.FIREBASE_PROJECT_ID = 'projet-facture';
    process.env.FIREBASE_CLIENT_EMAIL = 'bot@projet.iam.gserviceaccount.com';
    process.env.FIREBASE_PRIVATE_KEY =
      '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----';
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
    service = new FirebaseAuthService(
      firestoreStub,
      {} as FirebaseAccountsService,
    );
  });

  afterAll(() => {
    process.env = env;
  });

  it('sait vérifier les jetons dès que la clé est lue', () => {
    expect(service.ready).toBe(true);
    expect(service.configuredProjectId).toBe('projet-facture');
    expect(service.unavailableReason).toBeNull();
  });

  it('ne rejette pas un jeton d’un autre projet Firebase sur l’émetteur', async () => {
    // La signature est invalide (JWKS réel) : on attend un refus de signature,
    // pas un refus « mauvais émetteur/audience ».
    const jwt = token({
      iss: 'https://securetoken.google.com/projet-authentification',
      aud: 'projet-authentification',
      sub: 'uid-1',
      user_id: 'uid-1',
      auth_time: 1_700_000_000,
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    });

    await expect(service.verifyIdToken(jwt)).rejects.toThrow(
      /Session expirée ou jeton invalide/,
    );
  });

  it('refuse un jeton dont l’émetteur et l’audience divergent', async () => {
    const jwt = token({
      iss: 'https://securetoken.google.com/projet-a',
      aud: 'projet-b',
      sub: 'uid-1',
      user_id: 'uid-1',
      auth_time: 1_700_000_000,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    await expect(service.verifyIdToken(jwt)).rejects.toThrow(
      /Session expirée ou jeton invalide|incomplètes/,
    );
  });
});
