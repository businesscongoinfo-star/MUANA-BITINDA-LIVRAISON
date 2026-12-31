import { Module } from '@nestjs/common';
import { SiteModule } from '../site/site.module.js';
import { AuthController } from './auth.controller.js';
import { TwoFactorController } from './two-factor.controller.js';
import { TwoFactorService } from './two-factor.service.js';

@Module({
  imports: [SiteModule],
  controllers: [AuthController, TwoFactorController],
  providers: [TwoFactorService],
})
export class AuthModule {}
