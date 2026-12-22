import { PartnersService, type Partner } from './partners.service.js';

/** Firestore de test : lecture/vide, écriture capturée. */
function fakeFirestore(ready = true) {
  const sets: Array<{ doc: string; data: Record<string, unknown> }> = [];
  let stored: Record<string, unknown> | null = null;
  const docRef = (id: string) => ({
    get: async () => ({ exists: stored !== null, data: () => stored }),
    set: async (data: Record<string, unknown>) => {
      sets.push({ doc: id, data });
      stored = data;
    },
  });
  const firestore = {
    ready,
    client: {
      collection: () => ({ doc: docRef }),
    },
  };
  return { firestore: firestore as never, sets, setStored: (v: Record<string, unknown> | null) => { stored = v; } };
}

describe('PartnersService', () => {
  it('lit la liste publique et ignore les éléments corrompus', async () => {
    const { firestore, setStored } = fakeFirestore();
    setStored({
      partners: [
        { id: 'a', name: 'Kasa Logistique', country: 'CG', logoUrl: '', active: true },
        { id: 'b', name: 'Masoko', country: 'KE', logoUrl: '', active: false },
        { id: 'broken', name: 42 },
      ],
    });
    const service = new PartnersService(firestore);
    const all = await service.readAll();
    expect(all).toHaveLength(2);
    const publicList = await service.readPublic();
    expect(publicList.map((p: Partner) => p.name)).toEqual(['Kasa Logistique']);
  });

  it('refuse une liste invalide et valide les champs à la sauvegarde', async () => {
    const { firestore, sets } = fakeFirestore();
    const service = new PartnersService(firestore);

    await expect(service.replace('nope')).rejects.toThrow('invalide');
    await expect(
      service.replace({ partners: [{ name: '', country: 'CG' }] }),
    ).rejects.toThrow('nom requis');
    await expect(
      service.replace({ partners: [{ name: 'Kasa', country: 'RCC' }] }),
    ).rejects.toThrow('deux lettres');

    const saved = await service.replace({
      partners: [{ name: 'Kasa Logistique', country: 'cg', active: true }],
    });
    expect(saved).toHaveLength(1);
    expect(saved[0].country).toBe('CG');
    expect(saved[0].id).toBeTruthy();
    expect(sets).toHaveLength(1);
    expect(sets[0].doc).toBe('partners');
  });

  it('reste lisible sans base (démarrage à froid)', async () => {
    const { firestore } = fakeFirestore(false);
    const service = new PartnersService(firestore);
    await expect(service.readAll()).resolves.toEqual([]);
    await expect(service.readPublic()).resolves.toEqual([]);
  });
});
