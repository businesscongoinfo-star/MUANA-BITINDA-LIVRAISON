import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import {
  AllowPendingTwoFactor,
  FirebaseAuthGuard,
  StaffOnlyGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { SuperAdminGuard } from '../firebase/super-admin.js';
import { TwoFactorService, type TwoFactorActor } from './two-factor.service.js';

class CodeDto {
  /** Code à 6 chiffres, ou code de secours. */
  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code!: string;
}

/** Double authentification du personnel : chacun règle la sienne. */
@Controller('auth/2fa')
@UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
export class TwoFactorController {
  constructor(private readonly twoFactor: TwoFactorService) {}

  @Get()
  status(@Req() request: AuthenticatedRequest) {
    return this.twoFactor.status(actor(request));
  }

  @Post('setup')
  @HttpCode(200)
  setup(@Req() request: AuthenticatedRequest) {
    return this.twoFactor.setup(actor(request));
  }

  @Post('enable')
  @HttpCode(200)
  enable(@Req() request: AuthenticatedRequest, @Body() dto: CodeDto) {
    return this.twoFactor.enable(actor(request), dto.code);
  }

  /** Seule route ouverte à une connexion qui n'a pas encore donné son code. */
  @Post('verify')
  @HttpCode(200)
  @AllowPendingTwoFactor()
  verify(@Req() request: AuthenticatedRequest, @Body() dto: CodeDto) {
    return this.twoFactor.verify(actor(request), dto.code);
  }

  @Post('disable')
  @HttpCode(200)
  async disable(@Req() request: AuthenticatedRequest, @Body() dto: CodeDto) {
    await this.twoFactor.disable(actor(request), dto.code);
    return { enabled: false };
  }

  /** Téléphone perdu par un membre : super administrateur uniquement. */
  @Delete('members/:id')
  @UseGuards(SuperAdminGuard)
  async reset(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    await this.twoFactor.reset(id, actor(request));
    return { enabled: false };
  }
}

function actor(request: AuthenticatedRequest): TwoFactorActor {
  const user = request.user!;
  return {
    id: user.memberId!,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    authTime: user.authTime,
  };
}
