import { StatusController } from './status.controller.js';
import type { FirestoreService } from '../firebase/firestore.service.js';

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

  it('signale le mode démonstration en 503 quand rien n’est configuré', () => {
    const { state, response } = fakeResponse();
    const body = new StatusController(service(false)).status(response);

    expect(state.status).toBe(503);
    expect(body.configured).toBe(false);
    expect(body.database).toBe('demo');
    expect(body.hint).toContain('FIREBASE_SERVICE_ACCOUNT');
  });

  it('répond 200 quand Firestore est branché, sans divulguer la clé', () => {
    const { state, response } = fakeResponse();
    const body = new StatusController(service(true)).status(response);

    expect(state.status).toBe(200);
    expect(body.configured).toBe(true);
    expect(body.database).toBe('firestore');
    expect(JSON.stringify(body)).not.toContain('PRIVATE KEY');
  });
});
