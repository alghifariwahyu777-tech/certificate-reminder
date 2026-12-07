import { cache } from "react";
import { prisma } from "@/lib/prisma";

/**
 * Fitur layanan klien (sertifikat klien, permohonan, layanan, portal klien).
 * Selama sistem difokuskan untuk penggunaan internal, fitur ini disembunyikan;
 * yang tetap tampil hanya Daftar Klien. Admin pusat dapat mengaktifkannya lagi
 * di Pengaturan tanpa kehilangan data.
 */
export const getClientFeaturesEnabled = cache(async (): Promise<boolean> => {
  try {
    const s = await prisma.appSettings.findUnique({ where: { id: "default" }, select: { clientFeaturesEnabled: true } });
    return s?.clientFeaturesEnabled ?? false;
  } catch {
    return false;
  }
});
