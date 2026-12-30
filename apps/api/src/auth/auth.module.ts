import { Module } from '@nestjs/common';
import { SiteModule } from '../site/site.module.js';
import { AuthController } from './auth.controller.js';

@Module({
  imports: [SiteModule],
  controllers: [AuthController],
})
export class AuthModule {}
