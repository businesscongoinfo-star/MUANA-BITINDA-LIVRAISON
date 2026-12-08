import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { FirestoreService } from './firebase/firestore.service.js';

describe('AppController', () => {
  let appController: AppController;
  let firestore: FirestoreService;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, FirestoreService],
    }).compile();

    appController = app.get<AppController>(AppController);
    firestore = app.get<FirestoreService>(FirestoreService);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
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
