import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { SiteModule } from '../site/site.module.js';
import { AuthController } from './auth.controller.js';

@Module({
  imports: [UsersModule, SiteModule],
  controllers: [AuthController],
})
export class AuthModule {}
