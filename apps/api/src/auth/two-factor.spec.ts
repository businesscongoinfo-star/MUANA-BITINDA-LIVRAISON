import type { ExecutionContext } from '@nestjs/common';
import { AllowPendingTwoFactor, FirebaseAuthGuard } from '../firebase/auth.guard.js';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { base32, codeAt, matchCode, stepAt } from './totp.js';
import { TwoFactorService } from './two-factor.service.js';

const MEMBER = {
  id: 'm1',
  uid: 'u1',
  email: 'awa@example.com',
  fullName: 'Awa',
  role: 'ADMIN',
  isActive: true,
};
const LOGIN = 1_700_000_000;
const actor = { id: 'm1', email: 'awa@example.com', fullName: 'Awa', role: 'ADMIN', authTime: LOGIN };

function setup() {
  const fake = createFakeFirestore({ users: [{ ...MEMBER }] });
  const firestore = asFirestoreService(fake);
  const service = new TwoFactorService(firestore);
  const auth = Object.create(FirebaseAuthService.prototype) as FirebaseAuthService;
  Object.assign(auth, {
    firestore,
    verifyIdToken: async (token: string) => ({ uid: 'u1', auth_time: Number(token) }),
    touchLastConnection: async () => undefined,
  });
  const guard = new FirebaseAuthGuard(auth, firestore);
  const enter = (authTime: number, handler: () => void = () => undefined) => {
    const request = { headers: { authorization: `Bearer ${authTime}` } };
    return guard.canActivate({
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => handler,
    } as unknown as ExecutionContext);
  };
  const activate = async () => {
    const { secret } = await service.setup(actor);
    const { recoveryCodes } = await service.enable(actor, codeAt(secret, stepAt(Date.now())));
    return { secret, recoveryCodes };
  };
  return { fake, service, enter, activate };
}

const refused = (code: string) => expect.objectContaining({ response: expect.objectContaining({ code }) });

describe('codes TOTP', () => {
  const secret = base32(Buffer.from('12345678901234567890'));

  it('donne les valeurs de la RFC 6238', () => {
    expect(codeAt(secret, stepAt(59_000))).toBe('287082');
    expect(codeAt(secret, stepAt(1_111_111_109_000))).toBe('081804');
    expect(codeAt(secret, stepAt(20_000_000_000_000))).toBe('353130');
  });

  it('tolère un créneau d’écart, pas deux, et jamais deux fois le même', () => {
    const now = 1_111_111_109_000;
    const step = stepAt(now);
    expect(matchCode(secret, codeAt(secret, step - 1), now)).toBe(step - 1);
    expect(matchCode(secret, codeAt(secret, step - 2), now)).toBeNull();
    expect(matchCode(secret, codeAt(secret, step), now, step)).toBeNull();
  });
});

describe('double authentification', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_750_000_000_000, toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  it('n’exige rien tant que le premier code n’est pas confirmé', async () => {
    const { service, enter } = setup();
    await service.setup(actor);
    await expect(enter(LOGIN + 1)).resolves.toBe(true);
  });

  it('ferme toute nouvelle connexion jusqu’au code, sauf la route du code', async () => {
    const { service, enter, activate } = setup();
    const { secret } = await activate();

    await expect(enter(LOGIN)).resolves.toBe(true);
    const other = LOGIN + 60;
    await expect(enter(other)).rejects.toEqual(refused('TWO_FACTOR_REQUIRED'));
    const open = () => undefined;
    AllowPendingTwoFactor()(open);
    await expect(enter(other, open)).resolves.toBe(true);

    vi.advanceTimersByTime(60_000);
    await service.verify({ ...actor, authTime: other }, codeAt(secret, stepAt(Date.now())));
    await expect(enter(other)).resolves.toBe(true);
    await expect(enter(other + 1)).rejects.toEqual(refused('TWO_FACTOR_REQUIRED'));
  });

  it('refuse un code déjà utilisé', async () => {
    const { service, activate } = setup();
    const { secret } = await activate();
    await expect(
      service.verify(actor, codeAt(secret, stepAt(Date.now()))),
    ).rejects.toEqual(refused('TWO_FACTOR_INVALID'));
  });

  it('bloque après 5 erreurs, même lancées ensemble, puis rouvre', async () => {
    const { service, activate } = setup();
    const { secret } = await activate();
    vi.advanceTimersByTime(60_000);
    const wrong = codeAt(secret, stepAt(Date.now()) + 50);
    await Promise.allSettled(Array.from({ length: 5 }, () => service.verify(actor, wrong)));

    const good = () => service.verify(actor, codeAt(secret, stepAt(Date.now())));
    await expect(good()).rejects.toEqual(refused('TWO_FACTOR_LOCKED'));
    vi.advanceTimersByTime(16 * 60_000);
    await expect(good()).resolves.toEqual({ recoveryLeft: 8 });
  });

  it('accepte chaque code de secours une seule fois', async () => {
    const { service, activate } = setup();
    const { recoveryCodes } = await activate();
    expect(new Set(recoveryCodes).size).toBe(8);
    await expect(service.verify(actor, recoveryCodes[0].toLowerCase())).resolves.toEqual({
      recoveryLeft: 7,
    });
    await expect(service.verify(actor, recoveryCodes[0])).rejects.toEqual(
      refused('TWO_FACTOR_INVALID'),
    );
  });

  it('ne laisse ni secret ni code de secours lisibles sur la fiche du membre', async () => {
    const { fake, activate } = setup();
    const { secret, recoveryCodes } = await activate();
    expect(JSON.stringify(fake._dump('users'))).not.toContain(secret);
    expect(JSON.stringify(fake._dump('two_factor'))).not.toContain(recoveryCodes[0]);
  });

  it('exige un code pour couper la protection', async () => {
    const { service, enter, activate } = setup();
    const { recoveryCodes } = await activate();
    await expect(service.disable(actor, '000000')).rejects.toBeTruthy();
    await expect(enter(LOGIN + 9)).rejects.toBeTruthy();
    await service.disable(actor, recoveryCodes[1]);
    await expect(enter(LOGIN + 9)).resolves.toBe(true);
  });

  it('refuse un nouveau secret quand la protection est active', async () => {
    const { service, activate } = setup();
    await activate();
    await expect(service.setup(actor)).rejects.toThrow('déjà active');
  });

  it('se réinitialise par un super administrateur, avec une trace', async () => {
    const { fake, service, enter, activate } = setup();
    await activate();
    await service.reset('m1', { id: 'boss', fullName: 'Direction', role: 'SUPER_ADMIN' });
    await expect(enter(LOGIN + 9)).resolves.toBe(true);
    expect(fake._dump('two_factor')).toEqual([]);
    expect(fake._dump('audit').at(-1)).toMatchObject({
      action: 'user.2fa.reset',
      target: 'Awa',
      actorName: 'Direction',
    });
  });
});
