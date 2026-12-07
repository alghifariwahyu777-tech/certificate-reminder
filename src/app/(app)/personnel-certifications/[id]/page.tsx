import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/hr/ui";
import { RenewalActions } from "@/components/personnel/RenewalActions";
import { BREVET_LABEL, BREVET_TONE, brevetStatus, needsRenewalDecision } from "@/lib/brevet-shared";
import { formatDate } from "@/lib/utils";
import { Pencil, Download, ArrowLeft, FileWarning } from "lucide-react";
import { PageBody } from "@/components/layout/PageBody";
import { can } from "@/lib/permissions";

export default async function PersonnelCertificationDetailPage(context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const session = await getSession();

  const certification = await prisma.personnelCertification.findFirst({
    where: { id: params.id, deletedAt: null },
    include: { employee: { include: { department: true } }, category: true, project: { select: { id: true, projectName: true } } },
  });

  if (!certification) notFound();

  // rantai perpanjangan: data lama ← … ← data ini → data baru (sumber: SIMOB DiperpanjangDariID / DiperpanjangKeID)
  const chain: { id: string; issueDate: Date | null; expiryDate: Date | null; isLifetime: boolean; certificationNumber: string | null; current: boolean }[] = [];
  {
    let prevId = certification.renewedFromId;
    const back: typeof chain = [];
    while (prevId && back.length < 20) {
      const p = await prisma.personnelCertification.findUnique({ where: { id: prevId }, select: { id: true, issueDate: true, expiryDate: true, isLifetime: true, certificationNumber: true, renewedFromId: true } });
      if (!p) break;
      back.unshift({ ...p, current: false });
      prevId = p.renewedFromId;
    }
    chain.push(...back, { id: certification.id, issueDate: certification.issueDate, expiryDate: certification.expiryDate, isLifetime: certification.isLifetime, certificationNumber: certification.certificationNumber, current: true });
    let next = await prisma.personnelCertification.findFirst({ where: { renewedFromId: certification.id, deletedAt: null }, select: { id: true, issueDate: true, expiryDate: true, isLifetime: true, certificationNumber: true } });
    while (next && chain.length < 40) {
      chain.push({ ...next, current: false });
      next = await prisma.personnelCertification.findFirst({ where: { renewedFromId: next.id, deletedAt: null }, select: { id: true, issueDate: true, expiryDate: true, isLifetime: true, certificationNumber: true } });
    }
  }
  const { status, days } = brevetStatus(certification);
  const isImage = certification.fileMimeType?.startsWith("image/") ?? false;

  const fields: { label: string; value: string }[] = [
    { label: "Personil", value: certification.employee.name },
    { label: "Jabatan", value: certification.employee.position || "-" },
    { label: "Divisi", value: certification.employee.department?.name || "-" },
    { label: "Email personil", value: certification.employee.email },
    { label: "Kategori", value: certification.category.name },
    { label: "Nomor sertifikasi", value: certification.certificationNumber || "-" },
    { label: "Instansi penerbit", value: certification.issuingBody || "-" },
    { label: "Email CC (Atasan/HR)", value: certification.ccEmail || "-" },
    { label: "Tanggal terbit", value: certification.issueDate ? formatDate(certification.issueDate) : "-" },
    { label: "Berlaku sejak", value: certification.validFrom ? formatDate(certification.validFrom) : "-" },
    { label: "Tanggal berakhir", value: certification.isLifetime ? "Berlaku selamanya" : certification.expiryDate ? formatDate(certification.expiryDate) : "-" },
    { label: "Sisa hari", value: days === null ? "-" : days < 0 ? `Terlambat ${Math.abs(days)} hari` : `${days} hari lagi` },
    { label: "Hasil", value: certification.passStatus === "TIDAK_LULUS" ? "Tidak lulus" : "Lulus" },
    { label: "Jenis pelatihan", value: certification.trainingType || "-" },
    { label: "Biaya", value: certification.cost !== null ? `Rp ${Number(certification.cost).toLocaleString("id-ID")}` : "-" },
    { label: "Nomor invoice", value: certification.invoiceNumber || "-" },
    { label: "Project", value: certification.project?.projectName || "-" },
    { label: "Portofolio", value: certification.portfolio || "-" },
    ...(certification.renewalNote ? [{ label: "Catatan perpanjangan", value: certification.renewalNote }] : []),
  ];

  return (
    <>
      <Navbar
        title="Detail Sertifikasi Personil"
        subtitle={certification.certificationNumber || certification.certificationName}
        adminName={session?.name || "Admin"}
        role={session?.role || "ADMIN"}
      />
      <PageBody width="form">
        <div className="flex items-center justify-between">
          <Link
            href="/personnel-certifications"
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke sertifikasi personil
          </Link>
          {can(session?.role, "personnel") && (
            <Link href={`/personnel-certifications/${certification.id}/edit`}>
              <Button variant="outline" size="sm">
                <Pencil className="h-4 w-4" />
                Ubah
              </Button>
            </Link>
          )}
        </div>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-xl">{certification.certificationName}</CardTitle>
              <p className="text-sm text-slate-500 font-mono mt-1">
                {certification.certificationNumber || "Tanpa nomor"}
              </p>
            </div>
            <Pill tone={BREVET_TONE[status]}>{BREVET_LABEL[status]}</Pill>
          </CardHeader>
          {can(session?.role, "personnel") && (needsRenewalDecision(certification) || certification.renewalStatus === "MENUNGGU" || certification.renewalStatus === "TIDAK_PERLU") && (
            <div className="border-t border-line px-6 py-3 dark:border-slate-800">
              <RenewalActions cert={{ id: certification.id, certificationName: certification.certificationName, employeeName: certification.employee.name, renewalStatus: certification.renewalStatus, issuingBody: certification.issuingBody }} />
            </div>
          )}
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
            {fields.map((f) => (
              <div key={f.label}>
                <p className="text-xs text-slate-500 mb-1">{f.label}</p>
                <p className="text-sm text-ink font-medium">{f.value}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        {chain.length > 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Riwayat perpanjangan</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2">
                {chain.map((c, i) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      <span className="mr-2 text-slate-400">{i + 1}.</span>
                      {c.current ? <b className="text-ink dark:text-slate-100">Data ini</b> : <Link href={`/personnel-certifications/${c.id}`} className="text-accent hover:underline">{c.certificationNumber || "Tanpa nomor"}</Link>}
                      <span className="text-slate-500">, terbit {c.issueDate ? formatDate(c.issueDate) : "-"}, berlaku {c.isLifetime ? "selamanya" : c.expiryDate ? `s.d. ${formatDate(c.expiryDate)}` : "-"}</span>
                    </span>
                    {i < chain.length - 1 && <span className="text-[12px] text-slate-400">diperpanjang</span>}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        )}

        {certification.notes && (
          <Card>
            <CardContent>
              <p className="text-xs text-slate-500 mb-1.5">Catatan</p>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">{certification.notes}</p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Dokumen sertifikasi</CardTitle>
            {certification.fileUrl && (
              <a href={`${certification.fileUrl}?download=1`}>
                <Button variant="outline" size="sm">
                  <Download className="h-4 w-4" />
                  Unduh
                </Button>
              </a>
            )}
          </CardHeader>
          <CardContent>
            {!certification.fileUrl ? (
              <div className="py-10 text-center text-slate-500">
                <p className="text-sm">Belum ada dokumen yang diunggah.</p>
              </div>
            ) : isImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={certification.fileUrl}
                alt={certification.certificationName}
                className="max-h-[600px] mx-auto rounded border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <iframe src={certification.fileUrl} className="w-full h-[600px] rounded border border-slate-200 dark:border-slate-700" />
            )}
          </CardContent>
        </Card>
      </PageBody>
    </>
  );
}
