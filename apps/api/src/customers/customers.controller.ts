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
import { CustomersService } from './customers.service.js';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { CreateCustomerDto, ListCustomersQueryDto, UpdateCustomerDto } from './customer.dto.js';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Post()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  create(@Body() dto: CreateCustomerDto) {
    return this.customers.create(dto);
  }

  /**
   * Met à jour une fiche client.
   *
   * Les expéditions portent une copie du nom et du téléphone au moment du
   * dépôt : quand l'e-mail ou le nom change, on propose de les reporter sur les
   * colis liés (`syncShipments`, vrai par défaut) pour que les notifications
   * partent vers la bonne adresse.
   */
  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @Query('syncShipments') syncShipments?: string,
  ) {
    return this.customers.update(id, dto, syncShipments !== 'false');
  }

  @Get()
  @UseGuards(FirebaseAuthGuard)
  findAll(@Query() query: ListCustomersQueryDto) {
    return this.customers.findAll(query);
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard)
  findOne(@Param('id') id: string) {
    return this.customers.findOne(id);
  }

  @Delete(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.customers.remove(id);
  }
}
