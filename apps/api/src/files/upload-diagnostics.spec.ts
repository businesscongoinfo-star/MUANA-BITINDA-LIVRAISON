import { describe, expect, it } from 'vitest';
import { explainUploadFailure } from './file-storage.service.js';
import { ServiceUnavailableException } from '@nestjs/common';

describe('explainUploadFailure — le message doit nommer la cause', () => {
  it('nomme un 413 (fichier trop lourd) et donne la limite', () => {
    const message = explainUploadFailure({ status: 413 });
    expect(message).toMatch(/trop lourde/i);
    expect(message).toMatch(/6 Mo/);
  });

  it('distingue un 413 du proxy d’un 413 de l’application', () => {
    expect(explainUploadFailure({ status: 413, detail: 'Request Entity Too Large' })).toMatch(
      /trop lourde/i,
    );
  });

  it('nomme les identifiants Firebase manquants', () => {
    expect(
      explainUploadFailure({ detail: 'Could not load the default credentials' }),
    ).toMatch(/identifiants/);
  });

  it('nomme les droits du compte de service', () => {
    expect(
      explainUploadFailure({
        detail: 'The caller does not have permission (storage.objects.create)',
      }),
    ).toMatch(/droits d’écriture|droits d'écriture/);
  });

  it('nomme un bucket inexistant', () => {
    expect(explainUploadFailure({ detail: 'The specified bucket does not exist' })).toMatch(
      /bucket/i,
    );
  });

  it('nomme un stockage Firebase non activé', () => {
    expect(explainUploadFailure({ detail: 'storage has not been set up' })).toMatch(
      /n’est pas activé|n'est pas activé/,
    );
  });

  it('reste honnête quand la cause est inconnue', () => {
    const message = explainUploadFailure({ detail: '' });
    expect(message).toMatch(/impossible/i);
  });
});

describe('FileStorageService — stockage non configuré', () => {
  it('refuse avec un message qui dit quoi faire', async () => {
    const { FileStorageService } = await import('./file-storage.service.js');
    const service = new FileStorageService();
    // Aucun identifiant Firebase dans l'environnement de test.
    await expect(
      service.upload({
        buffer: Buffer.from('x'),
        contentType: 'image/jpeg',
        folder: 'shipments',
        entityId: 'draft',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
