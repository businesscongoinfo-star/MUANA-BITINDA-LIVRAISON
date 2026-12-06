import { readServiceAccount } from './credentials.js';

const ENV_KEYS = [
  'FIREBASE_SERVICE_ACCOUNT',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'GOOGLE_APPLICATION_CREDENTIALS',
] as const;

const env = (values: Partial<Record<string, string>>) => {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
};

describe('readServiceAccount', () => {
  afterAll(() => env({}));

  it('ne trouve rien quand le serveur n’est pas configuré', () => {
    env({});
    expect(readServiceAccount()).toBeNull();
  });

  it('lit le JSON complet sur une ligne et restaure les retours à la ligne', () => {
    env({
      FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
        type: 'service_account',
        project_id: 'muana-bitinda-livraison',
        client_email: 'bot@muana-bitinda.iam.gserviceaccount.com',
        private_key: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n',
      }),
    });

    const credentials = readServiceAccount();
    expect(credentials?.project_id).toBe('muana-bitinda-livraison');
    expect(credentials?.private_key.split('\n')).toHaveLength(4);
    // Les types de firebase-admin attendent la graphie camelCase.
    expect(credentials?.privateKey).toBe(credentials?.private_key);
  });

  it('accepte les trois variables séparées', () => {
    env({
      FIREBASE_PROJECT_ID: 'projet',
      FIREBASE_CLIENT_EMAIL: 'bot@projet.iam.gserviceaccount.com',
      FIREBASE_PRIVATE_KEY: '"-----BEGIN PRIVATE KEY-----\\nxyz\\n-----END PRIVATE KEY-----"',
    });

    const credentials = readServiceAccount();
    expect(credentials?.project_id).toBe('projet');
    // Guillemets et `\n` littéraux retirés.
    expect(credentials?.private_key).toBe(
      '-----BEGIN PRIVATE KEY-----\nxyz\n-----END PRIVATE KEY-----',
    );
  });

  it('ignore une configuration incomplète plutôt que de planter', () => {
    env({ FIREBASE_PROJECT_ID: 'projet' });
    expect(readServiceAccount()).toBeNull();

    env({ FIREBASE_SERVICE_ACCOUNT: '{ json cassé' });
    expect(readServiceAccount()).toBeNull();

    env({
      FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
        project_id: 'projet',
        client_email: 'bot@projet.iam.gserviceaccount.com',
      }),
    });
    expect(readServiceAccount()).toBeNull();
  });
});
