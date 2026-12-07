import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { EquipmentListClient } from "@/components/equipment/EquipmentListClient";
import { CalibrationHub } from "@/components/equipment/CalibrationHub";
import { PageBody } from "@/components/layout/PageBody";
import { can, canWriteAnything } from "@/lib/permissions";
import { getDaysRemaining } from "@/lib/status";
import type { CalLogEntry, CalStatus } from "@/lib/calibration-shared";

export default async function EquipmentPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const session = await getSession();
  const [equipment, categories, requests] = await Promise.all([
    prisma.equipment.findMany({
      where: { deletedAt: null },
      include: { category: true, pic: true },
      orderBy: { nextCalibrationDate: "asc" },
    }),
    prisma.equipmentCategory.findMany({ orderBy: { name: "asc" } }),
    prisma.calibrationRequest.findMany({ where: { equipment: { deletedAt: null } }, include: { equipment: { select: { name: true, assetNumber: true, ownerUnit: true } } }, orderBy: { createdAt: "desc" }, take: 300 }),
  ]);
  const iso = (d: Date | null) => (d ? d.toISOString() : null);

  return (
    <>
      <Navbar title="Kalibrasi Alat" subtitle="Jadwal kalibrasi, papan proses, dan pengajuan kalibrasi alat" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <CalibrationHub
          initialTab={tab === "papan" || tab === "pengajuan" ? tab : "daftar"}
          canManage={can(session?.role, "equipment")}
          canRequest={canWriteAnything(session?.role)}
          equipment={equipment.map((e) => ({
            id: e.id,
            name: e.name,
            assetNumber: e.assetNumber,
            ownerUnit: e.ownerUnit,
            categoryName: e.category.name,
            picName: e.pic.name,
            nextCalibrationDate: e.nextCalibrationDate.toISOString(),
            days: getDaysRemaining(e.nextCalibrationDate),
            processed: !!e.reminderProcessedFor && e.reminderProcessedFor.getTime() === e.nextCalibrationDate.getTime(),
          }))}
          requests={requests.map((r) => ({
            id: r.id,
            equipmentId: r.equipmentId,
            equipmentName: r.equipment.name,
            assetNumber: r.equipment.assetNumber,
            ownerUnit: r.equipment.ownerUnit,
            status: r.status as CalStatus,
            reason: r.reason,
            requestedDate: iso(r.requestedDate),
            requestedBy: r.requestedBy,
            handledBy: r.handledBy,
            expiryAtRequest: iso(r.expiryAtRequest),
            createdAt: r.createdAt.toISOString(),
            log: r.log ? (JSON.parse(r.log) as CalLogEntry[]) : [],
          }))}
          list={
            <EquipmentListClient
              canManage={can(session?.role, "equipment")}
              categories={categories.map((c) => ({ id: c.id, name: c.name }))}
              initialEquipment={equipment.map((e) => ({
                id: e.id,
                name: e.name,
                assetNumber: e.assetNumber,
                brand: e.brand,
                model: e.model,
                categoryName: e.category.name,
                picName: e.pic.name,
                nextCalibrationDate: e.nextCalibrationDate.toISOString(),
              }))}
            />
          }
        />
      </PageBody>
    </>
  );
}
