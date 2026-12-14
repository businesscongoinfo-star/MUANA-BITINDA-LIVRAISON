import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { FirestoreService } from './firebase/firestore.service.js';

describe('AppController', () => {
  let appController: AppController;
  let firestore: FirestoreService;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [FirestoreService],
    }).compile();

    appController = app.get<AppController>(AppController);
    firestore = app.get<FirestoreService>(FirestoreService);
  });

  describe('root', () => {
    it('répond à la sonde par défaut de l’hébergeur', () => {
      expect(appController.getHello()).toEqual({
        ok: true,
        service: 'api',
        health: '/health',
      });
    });
  });

  describe('health', () => {
    it('décrit la base réellement utilisée', () => {
      const health = appController.health();
      expect(health.ok).toBe(true);
      expect(health.database).toBe(firestore.ready ? 'firestore' : 'demo');
      expect(health.uptime).toBeGreaterThanOrEqual(0);
    });
  });
});
