import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { NetworkService } from './network.service.js';
import {
  CreateCityDto,
  CreateCountryDto,
  CreateSiteDto,
  CreateZoneDto,
  ListNetworkQueryDto,
  UpdateCityDto,
  UpdateCountryDto,
  UpdateSiteDto,
  UpdateZoneDto,
} from './network.dto.js';

/**
 * Réseau international.
 *
 * Lecture : toute session (un agent a besoin de la liste des sites et des
 * zones pour enregistrer un colis). Écriture : permission `network.manage`
 * (administrateur) pour les pays et `agencies.manage` pour les sites.
 *
 * Aucune de ces routes ne touche aux collections existantes autrement qu'en
 * **ajoutant** des champs : les agences déjà présentes restent lisibles.
 */
@Controller('network')
@UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
export class NetworkController {
  constructor(private readonly network: NetworkService) {}

  /** Synthèse du réseau : pays, villes, sites par type, zones. */
  @Get('overview')
  overview(@Req() _request: AuthenticatedRequest) {
    return this.network.overview();
  }

  // --- Pays ---------------------------------------------------------------

  @Get('countries')
  listCountries() {
    return this.network.listCountries().then((data) => ({ data }));
  }

  @Post('countries')
  @UseGuards(ManagerGuard('network.manage'))
  createCountry(@Body() dto: CreateCountryDto) {
    return this.network.createCountry(dto);
  }

  @Patch('countries/:id')
  @UseGuards(ManagerGuard('network.manage'))
  updateCountry(@Param('id') id: string, @Body() dto: UpdateCountryDto) {
    return this.network.updateCountry(id, dto);
  }

  // --- Villes -------------------------------------------------------------

  @Get('cities')
  listCities(@Query() query: ListNetworkQueryDto) {
    return this.network.listCities(query).then((data) => ({ data }));
  }

  @Post('cities')
  @UseGuards(ManagerGuard('network.manage'))
  createCity(@Body() dto: CreateCityDto) {
    return this.network.createCity(dto);
  }

  @Patch('cities/:id')
  @UseGuards(ManagerGuard('network.manage'))
  updateCity(@Param('id') id: string, @Body() dto: UpdateCityDto) {
    return this.network.updateCity(id, dto);
  }

  // --- Sites (agences, bureaux, entrepôts…) -------------------------------

  @Get('sites')
  listSites(@Query() query: ListNetworkQueryDto) {
    return this.network.listSites(query).then((data) => ({ data }));
  }

  @Post('sites')
  @UseGuards(ManagerGuard('agencies.manage'))
  createSite(@Body() dto: CreateSiteDto) {
    return this.network.createSite(dto);
  }

  @Patch('sites/:id')
  @UseGuards(ManagerGuard('agencies.manage'))
  updateSite(@Param('id') id: string, @Body() dto: UpdateSiteDto) {
    return this.network.updateSite(id, dto);
  }

  // --- Zones de livraison -------------------------------------------------

  @Get('zones')
  listZones(@Query() query: ListNetworkQueryDto) {
    return this.network.listZones(query).then((data) => ({ data }));
  }

  @Post('zones')
  @UseGuards(ManagerGuard('network.manage'))
  createZone(@Body() dto: CreateZoneDto) {
    return this.network.createZone(dto);
  }

  @Patch('zones/:id')
  @UseGuards(ManagerGuard('network.manage'))
  updateZone(@Param('id') id: string, @Body() dto: UpdateZoneDto) {
    return this.network.updateZone(id, dto);
  }
}
