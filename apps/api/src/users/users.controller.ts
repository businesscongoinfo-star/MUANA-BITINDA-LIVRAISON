import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UsersService } from './users.service.js';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard } from '../firebase/auth.guard.js';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './user.dto.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('users.manage'))
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Get()
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findAll(@Query() query: ListUsersQueryDto) {
    return this.users.findAll(query);
  }

  /** Répartition de l'équipe (rôles, pays, comptes inactifs). */
  @Get('overview')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  overview() {
    return this.users.overview();
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findOne(@Param('id') id: string) {
    return this.users.findOne(id);
  }

  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('users.manage'))
  update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('users.manage'))
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.users.remove(id);
  }
}
