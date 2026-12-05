/* eslint-disable no-console */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import {
  CustomerType,
  PaymentStatus,
  Role,
  ShipmentPriority,
  ShipmentStatus,
} from '../src/generated/prisma/enums.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  console.log('🌱 Seed Muana Bitinda Livraison');

  const kinshasa = await prisma.agency.upsert({
    where: { code: 'KIN' },
    update: {},
    create: {
      code: 'KIN',
      name: 'Agence Kinshasa',
      country: 'CD',
      city: 'Kinshasa',
      address: 'Avenue du Commerce, Gombe',
      phone: '+243810000001',
    },
  });

  const lubumbashi = await prisma.agency.upsert({
    where: { code: 'FBM' },
    update: {},
    create: {
      code: 'FBM',
      name: 'Agence Lubumbashi',
      country: 'CD',
      city: 'Lubumbashi',
      address: 'Avenue Mobutu, Centre-ville',
      phone: '+243810000004',
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@muanabitinda.cd' },
    update: {},
    create: {
      email: 'admin@muanabitinda.cd',
      fullName: 'Administrateur Muana Bitinda',
      phone: '+243810000010',
      role: Role.ADMIN,
      agencyId: kinshasa.id,
      countries: [] as string[],
    },
  });

  const courier = await prisma.user.upsert({
    where: { email: 'livreur@muanabitinda.cd' },
    update: {},
    create: {
      email: 'livreur@muanabitinda.cd',
      fullName: 'Patrick Nsimba',
      phone: '+243810000011',
      role: Role.COURIER,
      agencyId: kinshasa.id,
      countries: ['CD'],
    },
  });

  const sender = await prisma.customer.findFirst({
    where: { phone: '+243810000020' },
  }) ?? await prisma.customer.create({
    data: {
      fullName: 'Etablissement Mbuyi SARL',
      type: CustomerType.COMPANY,
      phone: '+243810000020',
      email: 'contact@mbuyi.cd',
      address: '12, Avenue Kasa-Vubu',
      city: 'Kinshasa',
      taxId: 'CD/KIN/RCCM/24-B-1234',
    },
  });

  const recipient = await prisma.customer.findFirst({
    where: { phone: '+243810000021' },
  }) ?? await prisma.customer.create({
    data: {
      fullName: 'Sarah Ilunga',
      phone: '+243810000021',
      address: '45, Avenue Lumumba',
      city: 'Lubumbashi',
    },
  });

  const year = new Date().getFullYear();

  const trackingNumber = `MB-${year}-000001`;
  const existing = await prisma.shipment.findUnique({ where: { trackingNumber } });

  const shipment = existing ?? await prisma.shipment.create({
    data: {
      trackingNumber,
      senderId: sender.id,
      recipientId: recipient.id,
      originAgencyId: kinshasa.id,
      destinationAgencyId: lubumbashi.id,
      courierId: courier.id,
      priority: ShipmentPriority.EXPRESS,
      status: ShipmentStatus.IN_TRANSIT,
      originCountry: 'CD',
      destinationCountry: 'CD',
      originCity: 'Kinshasa',
      destinationCity: 'Lubumbashi',
      description: '2 cartons de pièces détachées',
      quantity: 2,
      weightKg: 12.5,
      price: 85,
      paymentStatus: PaymentStatus.PARTIALLY_PAID,
      notes: 'Appeler le destinataire avant livraison',
      events: {
        create: [
          { status: ShipmentStatus.PENDING, location: 'Kinshasa', note: 'Expédition enregistrée' },
          { status: ShipmentStatus.CONFIRMED, location: 'Kinshasa', note: 'Colis pris en charge' },
          { status: ShipmentStatus.IN_TRANSIT, location: 'Kinshasa → Lubumbashi', note: 'Départ du hub' },
        ],
      },
    },
  });

  await prisma.trackingCounter.upsert({
    where: { year },
    create: { year, value: 1 },
    update: { value: 1 },
  });

  console.log(`✅ ${admin.email}, ${courier.email}, ${shipment.trackingNumber}`);
}

main()
  .catch((error) => {
    console.error('❌ Seed échoué:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
