-- Fitur layanan klien disembunyikan dulu (fokus penggunaan internal); dapat diaktifkan lagi oleh admin pusat.
ALTER TABLE "AppSettings" ADD COLUMN "clientFeaturesEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppSettings" ADD COLUMN "sampleDataLoadedAt" TIMESTAMP(3);
