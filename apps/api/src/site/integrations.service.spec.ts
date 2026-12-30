import { describe, expect, it } from 'vitest';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { IntegrationsService } from './integrations.service.js';

const build = () => new IntegrationsService(asFirestoreService(createFakeFirestore()) as never);

describe('Fournisseur de SMS', () => {
  it('n’exige que les champs du fournisseur choisi', async () => {
    const service = build();
    await service.update({ sms: { enabled: true, provider: 'brevo', authToken: 'k1', from: 'NATAPHIL' } });
    expect(await service.smsCredentials()).toMatchObject({ provider: 'brevo', authToken: 'k1' });
    await expect(
      build().update({ sms: { enabled: true, provider: 'twilio', authToken: 'k' } }),
    ).rejects.toThrow('remplissez');
  });

  it('un champ laissé vide garde la clé, un autre fournisseur l’efface', async () => {
    const service = build();
    await service.update({ sms: { enabled: true, provider: 'africastalking', accountSid: 'nata', authToken: 'k1' } });
    await service.update({ sms: { enabled: true, provider: 'africastalking', from: 'NATAPHIL' } });
    expect(await service.smsCredentials()).toMatchObject({ authToken: 'k1', from: 'NATAPHIL' });
    await expect(
      service.update({ sms: { enabled: true, provider: 'brevo', from: 'NATAPHIL' } }),
    ).rejects.toThrow('remplissez');
  });
});
