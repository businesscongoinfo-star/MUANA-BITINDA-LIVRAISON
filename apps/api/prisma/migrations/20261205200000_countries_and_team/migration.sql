-- Multi-pays : pays sur les agences et les expéditions,
-- pays de travail + permissions sur les comptes internes.

-- Agences -------------------------------------------------------------------
ALTER TABLE "agencies" ADD COLUMN "country" TEXT NOT NULL DEFAULT 'CD';
CREATE INDEX "agencies_country_idx" ON "agencies"("country");

-- Expéditions ---------------------------------------------------------------
ALTER TABLE "shipments"
  ADD COLUMN "origin_country" TEXT NOT NULL DEFAULT 'CD',
  ADD COLUMN "destination_country" TEXT NOT NULL DEFAULT 'CD',
  ADD COLUMN "origin_city" TEXT,
  ADD COLUMN "destination_city" TEXT;

CREATE INDEX "shipments_destination_country_idx" ON "shipments"("destination_country");

-- Reprise des données existantes : on déduit les villes depuis les agences.
UPDATE "shipments" s
SET "origin_city" = a."city"
FROM "agencies" a
WHERE s."origin_agency_id" = a."id" AND s."origin_city" IS NULL;

UPDATE "shipments" s
SET "destination_city" = a."city"
FROM "agencies" a
WHERE s."destination_agency_id" = a."id" AND s."destination_city" IS NULL;

UPDATE "shipments" s
SET "destination_country" = a."country"
FROM "agencies" a
WHERE s."destination_agency_id" = a."id";

-- Comptes internes ----------------------------------------------------------
ALTER TABLE "users"
  ADD COLUMN "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "countries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "last_connection_at" TIMESTAMP(3);
