import { describe, expect, it } from 'vitest';
import { canManageStaff } from './super-admin.js';
import type { RequestUser } from './auth.guard.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

const user = (role: string, external = false): RequestUser => ({
  uid: 'u',
  role,
  permissions: ['users.manage'],
  external,
});
const base = (...users: Record<string, unknown>[]) =>
  asFirestoreService(createFakeFirestore({ users: users as never }));

const boss = { id: 'b', role: 'SUPER_ADMIN', uid: 'b', email: 'b@exemple.com', isActive: true };

describe('canManageStaff', () => {
  it('réserve l’ajout de personnel au super administrateur', async () => {
    const db = base(boss);
    expect(await canManageStaff(user('SUPER_ADMIN'), db)).toBe(true);
    for (const role of ['ADMIN', 'COUNTRY_ADMIN', 'MANAGER', 'AGENT']) {
      expect(await canManageStaff(user(role), db)).toBe(false);
    }
  });

  it('refuse un compte extérieur ou absent', async () => {
    const db = base(boss);
    expect(await canManageStaff(user('SUPER_ADMIN', true), db)).toBe(false);
    expect(await canManageStaff(undefined, db)).toBe(false);
  });

  it('laisse l’administrateur nommer le premier super administrateur', async () => {
    for (const db of [
      base(),
      base({ ...boss, isActive: false }),
      base({ ...boss, uid: null }),
      base({ ...boss, email: 'super@muanabitinda.cd' }),
    ]) {
      expect(await canManageStaff(user('ADMIN'), db)).toBe(true);
      expect(await canManageStaff(user('MANAGER'), db)).toBe(false);
    }
  });
});
