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
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Role } from '../common/enums.js';
import { effectivePermissions } from '../common/permissions.js';
import { UsersService } from './users.service.js';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  StaffOnlyGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { canManageStaff, SuperAdminGuard } from '../firebase/super-admin.js';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './user.dto.js';

@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly firestore: FirestoreService,
  ) {}

  /** Ajouter du personnel : super administrateur uniquement. */
  @Post()
  @UseGuards(FirebaseAuthGuard, SuperAdminGuard)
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

  /**
   * Modifie une fiche.
   *
   * Un responsable corrige un nom ou un téléphone, affecte à un dépôt s'il gère
   * les agences, et peut suspendre un accès ; tout ce qui donne des droits
   * (rôle, permissions, pays, adresse de connexion, réactivation) reste au
   * super administrateur.
   */
  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('users.manage'))
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.users.assertCanUpdate(id, dto, {
      memberId: request.user?.memberId ?? null,
      superAdmin: await canManageStaff(request.user, this.firestore),
      canAssign: effectivePermissions(
        request.user?.role as Role,
        request.user?.permissions,
      ).includes('agencies.manage'),
    });
    return this.users.update(id, dto);
  }

  /** Remet un accès de connexion à un membre (nouveau mot de passe initial). */
  @Post(':id/access')
  @UseGuards(FirebaseAuthGuard, SuperAdminGuard)
  renewAccess(@Param('id') id: string) {
    return this.users.renewAccess(id);
  }

  @Delete(':id')
  @UseGuards(FirebaseAuthGuard, SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    this.users.assertNotSelf(id, request.user?.memberId ?? null);
    return this.users.remove(id);
  }
}
