import { nextContractNumber } from "@/lib/hr";
import { ensureCoaMaster } from "@/lib/coa";
import { saveCostDocument } from "@/lib/cost-docs";
import { prisma } from "@/lib/prisma";
import { standardShare } from "@/lib/project-monitoring-shared";
import { getJakartaToday } from "@/lib/status";
import { isoWeekKey } from "@/lib/week";
import { computeMonitoring } from "@/lib/project-monitoring-shared";
import { analyzeMargin } from "@/lib/project-margin";
import { MONITORING_INCLUDE, getMonitoringThresholds, toMonitoringInput } from "@/lib/project-monitoring";
import type { RabData } from "@/lib/project-rab-import";

/**
 * Demo data for the Project module, so the dashboard, reports and charts can be
 * tried without real data. Everything created here is recognisable and removable:
 *  - projects numbered "DEMO-…" (deleting them removes all their child data)
 *  - employees with an "@contoh.demo" email
 *  - the category "Contoh (Demo)" and certification category "Sertifikasi (Contoh)"
 */

export const DEMO_PREFIX = "DEMO-";
const DEMO_EMAIL = "@contoh.demo";
const DEMO_CATEGORY = "Contoh (Demo)"; // legacy single category, removed with the demo data
const DEMO_CATEGORY_SUFFIX = " (contoh)";
const DEMO_CERT_CATEGORY = "Sertifikasi (Contoh)";
const DAY = 86400000;

type Scenario = {
  no: string;
  name: string;
  client: string;
  location: string;
  pic: string;
  value: number;
  startDaysAgo: number;
  durationDays: number;
  /** realised progress today (%) */
  actual: number;
  /** days since the last progress report */
  staleDays: number;
  /** RAB as share of contract (null = no RAB uploaded yet) */
  rabRatio: number | null;
  /** routine cost per unit of earned value (1 = exactly per RAB) */
  costFactor: number;
  delayCost?: number;
  /** days the overdue invoice is past its due date (default 25) */
  overdueDays?: number;
  extraCost?: number;
  /** terms: [share, status] — status follows progress when omitted */
  terms: [number, "PLANNED" | "INVOICED" | "PAID" | "OVERDUE"][];
  issues?: { title: string; impact: "LOW" | "MEDIUM" | "HIGH"; type?: "ISSUE" | "RISK" }[];
  status?: "ONGOING" | "COMPLETED";
  team: [number, string][]; // [employee index, role]
  scopes: string[];
  /** paket pekerjaan: [name, document number, scope indexes] — the project becomes a main contract with these packages */
  packages?: [string, string, number[]][];
};

const PEOPLE = [
  ["Ahmad Rifai", "Surveyor Senior"],
  ["Siti Nurhaliza", "Auditor SMK3"],
  ["Bambang Wijaya", "Inspektur"],
  ["Dewi Lestari", "Tenaga Ahli Geodesi"],
  ["Rudi Hartono", "Inspektur NDT"],
  ["Maya Sari", "Analis Laboratorium"],
  ["Fajar Nugroho", "Auditor TKDN"],
  ["Rina Saputri", "Koordinator Project"],
] as const;

const SCENARIOS: Scenario[] = [
  {
    no: "DEMO-01",
    name: "Survey Topografi Lokasi Bor Wilayah Kerja Pertamina EP Zona 4",
    client: "PT Pertamina EP",
    location: "Sumatera Selatan",
    pic: "Farakhan S. Barchia",
    value: 14_562_975_000,
    startDaysAgo: 210,
    durationDays: 290,
    actual: 56,
    staleDays: 9,
    rabRatio: 0.8,
    costFactor: 1.04,
    delayCost: 420_000_000,
    terms: [[0.3, "PAID"], [0.3, "OVERDUE"], [0.4, "PLANNED"]],
    issues: [
      { title: "Izin kerja area sumur PDM-12 belum terbit", impact: "HIGH" },
      { title: "Curah hujan tinggi berpotensi menunda pengukuran drone", impact: "MEDIUM", type: "RISK" },
    ],
    team: [[0, "Ketua Tim"], [3, "Tenaga Ahli Geodesi"], [7, "Koordinator Project"]],
    scopes: ["Survey pendahuluan", "Pemasangan patok Bench Mark", "Pengukuran KKH/KKV dan situasi", "Survey drone LiDAR dan fotogrametri", "Pelaporan hasil survey"],
    packages: [
      ["Survey pendahuluan dan patok", "045/SPK/EP4/2026", [0, 1]],
      ["Pengukuran dan drone", "071/SPK/EP4/2026", [2, 3]],
      ["Pelaporan", "102/SPK/EP4/2026", [4]],
    ],
  },
  {
    no: "DEMO-02",
    name: "Sertifikasi SMK3 Pabrik Gresik",
    client: "PT Semen Indonesia",
    location: "Gresik, Jawa Timur",
    pic: "Rina Saputri",
    value: 850_000_000,
    startDaysAgo: 95,
    durationDays: 130,
    actual: 76,
    staleDays: 3,
    rabRatio: 0.7,
    costFactor: 1.18,
    extraCost: 35_000_000,
    terms: [[0.4, "PAID"], [0.6, "PLANNED"]],
    issues: [{ title: "Dokumen prosedur tanggap darurat belum lengkap", impact: "MEDIUM" }],
    team: [[1, "Lead Auditor"], [7, "Auditor"]],
    scopes: ["Kick-off dan tinjauan dokumen", "Audit tahap 1", "Audit tahap 2", "Laporan dan rekomendasi", "Penerbitan sertifikat"],
  },
  {
    no: "DEMO-03",
    name: "Survei Batimetri Pelabuhan Tanjung Priok",
    client: "PT Pelabuhan Indonesia (Persero)",
    location: "Jakarta Utara",
    pic: "Budi Hartono",
    value: 3_150_000_000,
    startDaysAgo: 120,
    durationDays: 210,
    actual: 62,
    staleDays: 2,
    rabRatio: 0.82,
    costFactor: 0.95,
    terms: [[0.3, "PAID"], [0.3, "INVOICED"], [0.4, "PLANNED"]],
    team: [[0, "Surveyor"], [3, "Tenaga Ahli"]],
    scopes: ["Mobilisasi kapal survei", "Akuisisi data multibeam", "Pengolahan data", "Peta batimetri", "Laporan akhir"],
  },
  {
    no: "DEMO-04",
    name: "Verifikasi TKDN Komponen Smelter",
    client: "PT Freeport Indonesia",
    location: "Timika, Papua Tengah",
    pic: "Dewi Anggraini",
    value: 1_200_000_000,
    startDaysAgo: 60,
    durationDays: 185,
    actual: 27,
    staleDays: 4,
    rabRatio: 0.65,
    costFactor: 0.98,
    terms: [[0.2, "PAID"], [0.4, "PLANNED"], [0.4, "PLANNED"]],
    team: [[6, "Ketua Tim"], [5, "Verifikator"]],
    scopes: ["Pengumpulan data BOM", "Verifikasi lapangan", "Perhitungan nilai TKDN", "Laporan verifikasi", "Penerbitan sertifikat TKDN"],
  },
  {
    no: "DEMO-05",
    name: "Inspeksi Tangki Timbun Terminal BBM Plumpang",
    client: "PT Pertamina Patra Niaga",
    location: "Jakarta Utara",
    pic: "Andi Pratama",
    value: 640_000_000,
    startDaysAgo: 30,
    durationDays: 100,
    actual: 12,
    staleDays: 18,
    rabRatio: null,
    costFactor: 1,
    terms: [],
    issues: [{ title: "Jadwal pengosongan tangki T-07 belum dikonfirmasi klien", impact: "HIGH" }],
    team: [[4, "Inspektur NDT"], [2, "Inspektur"]],
    scopes: ["Persiapan dan izin kerja", "Inspeksi visual", "Pengujian ketebalan (UT)", "Laporan inspeksi"],
  },
  {
    no: "DEMO-06",
    name: "Audit Energi Gedung Kantor Pusat",
    client: "PT PLN (Persero)",
    location: "Jakarta Selatan",
    pic: "Rudi Hartono",
    value: 420_000_000,
    startDaysAgo: 110,
    durationDays: 125,
    actual: 88,
    staleDays: 5,
    rabRatio: 0.72,
    costFactor: 1.02,
    terms: [[0.5, "PAID"], [0.3, "OVERDUE"], [0.2, "PLANNED"]],
    overdueDays: 41,
    team: [[2, "Auditor Energi"]],
    scopes: ["Walk-through audit", "Pengukuran beban listrik", "Analisis peluang hemat energi", "Laporan audit energi"],
  },
  {
    no: "DEMO-07",
    name: "Kalibrasi Alat Ukur Laboratorium QC",
    client: "PT Kalbe Farma Tbk",
    location: "Bekasi, Jawa Barat",
    pic: "Maya Sari",
    value: 280_000_000,
    startDaysAgo: 150,
    durationDays: 90,
    actual: 100,
    staleDays: 55,
    rabRatio: 0.68,
    costFactor: 1,
    terms: [[0.5, "PAID"], [0.5, "INVOICED"]],
    status: "COMPLETED",
    team: [[5, "Analis Kalibrasi"]],
    scopes: ["Inventarisasi alat", "Kalibrasi di tempat", "Penerbitan sertifikat kalibrasi"],
  },
  {
    no: "DEMO-08",
    name: "Pengawasan Mutu Konstruksi Jalan Tol Seksi 3",
    client: "PT Jasa Marga (Persero) Tbk",
    location: "Medan, Sumatera Utara",
    pic: "Fajar Nugroho",
    value: 2_400_000_000,
    startDaysAgo: 75,
    durationDays: 365,
    actual: 15,
    staleDays: 6,
    rabRatio: 0.78,
    costFactor: 1.0,
    terms: [[0.15, "PAID"], [0.35, "PLANNED"], [0.5, "PLANNED"]],
    team: [[2, "Inspektur Mutu"], [0, "Surveyor"], [7, "Koordinator Project"]],
    scopes: ["Pengujian material", "Pengawasan pekerjaan tanah", "Pengawasan perkerasan", "Laporan bulanan mutu"],
  },
  {
    no: "DEMO-09",
    name: "Inspeksi Pipa Penyalur Gas Bawah Laut",
    client: "PT Perusahaan Gas Negara Tbk",
    location: "Balikpapan, Kalimantan Timur",
    pic: "Hendra Gunawan",
    value: 2_850_000_000,
    startDaysAgo: 90,
    durationDays: 200,
    actual: 50,
    staleDays: 3,
    rabRatio: 0.8,
    costFactor: 1.2,
    terms: [[0.2, "PAID"], [0.3, "INVOICED"], [0.5, "PLANNED"]],
    issues: [{ title: "Sewa kapal ROV naik karena jadwal dipercepat", impact: "MEDIUM" }],
    team: [[4, "Inspektur NDT"], [0, "Surveyor"]],
    scopes: ["Mobilisasi kapal dan ROV", "Survei visual jalur pipa", "Pengukuran ketebalan dinding", "Analisis integritas", "Laporan inspeksi"],
  },
  {
    no: "DEMO-10",
    name: "Sertifikasi Produk SNI Baja Tulangan",
    client: "PT Krakatau Steel (Persero) Tbk",
    location: "Cilegon, Banten",
    pic: "Siti Nurhaliza",
    value: 950_000_000,
    startDaysAgo: 100,
    durationDays: 160,
    actual: 60,
    staleDays: 7,
    rabRatio: 0.7,
    costFactor: 0.85,
    terms: [[0.3, "PAID"], [0.4, "PLANNED"], [0.3, "PLANNED"]],
    issues: [{ title: "Pengambilan contoh uji menunggu jadwal produksi klien", impact: "MEDIUM", type: "RISK" }],
    team: [[1, "Auditor"], [5, "Analis Laboratorium"]],
    scopes: ["Audit sistem mutu pabrik", "Pengambilan contoh uji", "Pengujian laboratorium", "Evaluasi dan keputusan sertifikasi"],
  },
  {
    no: "DEMO-11",
    name: "Survei Kadaster Lahan PLTS Terapung",
    client: "PT PLN Indonesia Power",
    location: "Waduk Saguling, Jawa Barat",
    pic: "Ahmad Rifai",
    value: 1_750_000_000,
    startDaysAgo: 45,
    durationDays: 150,
    actual: 23,
    staleDays: 2,
    rabRatio: 0.76,
    costFactor: 0.97,
    terms: [[0.2, "PAID"], [0.4, "PLANNED"], [0.4, "PLANNED"]],
    team: [[0, "Ketua Tim Survei"], [3, "Tenaga Ahli Geodesi"]],
    scopes: ["Pemasangan titik kontrol", "Pengukuran batas bidang", "Pemetaan situasi", "Penyusunan peta bidang", "Laporan akhir"],
  },
  {
    no: "DEMO-12",
    name: "Uji Tak Rusak Struktur Jembatan Kereta Api",
    client: "PT Kereta Api Indonesia (Persero)",
    location: "Daop 2 Bandung",
    pic: "Bambang Wijaya",
    value: 1_380_000_000,
    startDaysAgo: 140,
    durationDays: 180,
    actual: 70,
    staleDays: 4,
    rabRatio: 0.74,
    costFactor: 1.15,
    delayCost: 85_000_000,
    overdueDays: 72,
    terms: [[0.3, "PAID"], [0.3, "OVERDUE"], [0.4, "PLANNED"]],
    issues: [{ title: "Akses jalur kereta hanya tersedia malam hari", impact: "HIGH" }],
    team: [[2, "Inspektur"], [4, "Inspektur NDT"]],
    scopes: ["Inspeksi visual struktur", "Uji ultrasonik sambungan", "Uji magnetic particle", "Analisis dan rekomendasi", "Laporan akhir"],
  },
];

/** Province and site coordinates of each demo project (for the map). */
const LOC: Record<string, [string, number, number]> = {
  "DEMO-01": ["Sumatera Selatan", -3.43, 104.23],
  "DEMO-02": ["Jawa Timur", -7.16, 112.65],
  "DEMO-03": ["DKI Jakarta", -6.1, 106.88],
  "DEMO-04": ["Papua Tengah", -4.55, 136.88],
  "DEMO-05": ["DKI Jakarta", -6.13, 106.89],
  "DEMO-06": ["DKI Jakarta", -6.24, 106.8],
  "DEMO-07": ["Jawa Barat", -6.24, 107.0],
  "DEMO-08": ["Sumatera Utara", 3.6, 98.6],
  "DEMO-09": ["Kalimantan Timur", -1.27, 116.83],
  "DEMO-10": ["Banten", -6.0, 106.05],
  "DEMO-11": ["Jawa Barat", -6.91, 107.37],
  "DEMO-12": ["Jawa Barat", -6.92, 107.6],
};

/** Portfolio (project category) of each demo project. */
const PORTFOLIO: Record<string, string> = {
  "DEMO-01": "Geomatika",
  "DEMO-03": "Geomatika",
  "DEMO-11": "Geomatika",
  "DEMO-05": "Inspeksi Teknik",
  "DEMO-09": "Inspeksi Teknik",
  "DEMO-12": "Inspeksi Teknik",
  "DEMO-07": "Inspeksi Teknik",
  "DEMO-02": "Sertifikasi & Audit",
  "DEMO-04": "Sertifikasi & Audit",
  "DEMO-06": "Sertifikasi & Audit",
  "DEMO-10": "Sertifikasi & Audit",
  "DEMO-08": "Pengawasan Konstruksi",
};

type IssueSeed = { title: string; impact: "LOW" | "MEDIUM" | "HIGH"; type?: "ISSUE" | "RISK"; likelihood?: "LOW" | "MEDIUM" | "HIGH"; category: string; due: number };
/** Open issues and risks per demo project; `due` = days from today to the follow-up target (negative = already late). */
const RISKS: Record<string, IssueSeed[]> = {
  "DEMO-01": [
    { title: "Izin kerja area sumur PDM-12 belum terbit", impact: "HIGH", category: "KLIEN", due: -6 },
    { title: "Curah hujan tinggi berpotensi menunda pengukuran drone", impact: "MEDIUM", type: "RISK", likelihood: "HIGH", category: "ALAM", due: 20 },
    { title: "Pekerjaan di dekat jalur pipa bertekanan", impact: "HIGH", type: "RISK", likelihood: "MEDIUM", category: "HSE", due: 30 },
  ],
  "DEMO-02": [
    { title: "Dokumen prosedur tanggap darurat belum lengkap", impact: "MEDIUM", category: "HSE", due: -3 },
    { title: "Auditor utama juga bertugas di project lain pada minggu audit", impact: "MEDIUM", type: "RISK", likelihood: "HIGH", category: "SDM", due: 7 },
  ],
  "DEMO-03": [{ title: "Gelombang tinggi musim barat menunda survei kapal", impact: "MEDIUM", type: "RISK", likelihood: "MEDIUM", category: "ALAM", due: 25 }],
  "DEMO-04": [{ title: "Data BOM dari vendor luar negeri terlambat", impact: "LOW", type: "RISK", likelihood: "MEDIUM", category: "KLIEN", due: 14 }],
  "DEMO-05": [
    { title: "Jadwal pengosongan tangki T-07 belum dikonfirmasi klien", impact: "HIGH", category: "KLIEN", due: -12 },
    { title: "Pekerjaan di ruang terbatas (confined space)", impact: "HIGH", type: "RISK", likelihood: "MEDIUM", category: "HSE", due: 10 },
  ],
  "DEMO-06": [{ title: "Invoice termin 2 belum diproses klien", impact: "MEDIUM", category: "KEUANGAN", due: -9 }],
  "DEMO-08": [
    { title: "Rencana pembebasan lahan seksi 3B mundur", impact: "HIGH", type: "RISK", likelihood: "MEDIUM", category: "KLIEN", due: 45 },
    { title: "Kekurangan inspektur mutu bersertifikat", impact: "MEDIUM", type: "RISK", likelihood: "LOW", category: "SDM", due: 30 },
  ],
  "DEMO-09": [
    { title: "Sewa kapal ROV naik karena jadwal dipercepat", impact: "MEDIUM", category: "KEUANGAN", due: 5 },
    { title: "Penyelaman di arus kuat", impact: "HIGH", type: "RISK", likelihood: "MEDIUM", category: "HSE", due: 15 },
  ],
  "DEMO-10": [{ title: "Pengambilan contoh uji menunggu jadwal produksi klien", impact: "MEDIUM", type: "RISK", likelihood: "HIGH", category: "KLIEN", due: 12 }],
  "DEMO-11": [{ title: "Batas bidang disengketakan warga", impact: "MEDIUM", type: "RISK", likelihood: "LOW", category: "KLIEN", due: 40 }],
  "DEMO-12": [
    { title: "Akses jalur kereta hanya tersedia malam hari", impact: "HIGH", category: "TEKNIS", due: -4 },
    { title: "Bekerja di ketinggian tanpa platform permanen", impact: "HIGH", type: "RISK", likelihood: "HIGH", category: "HSE", due: 3 },
    { title: "Alat UT cadangan belum tersedia", impact: "LOW", type: "RISK", likelihood: "MEDIUM", category: "TEKNIS", due: 20 },
  ],
};

/** HSE profile per demo project: crew size, and incidents placed `monthsAgo` months back. */
const HSE: Record<string, { crew: number; events?: { monthsAgo: number; field: "nearMiss" | "firstAid" | "medicalTreatment" | "lostTimeInjury" | "propertyDamage"; n: number }[]; skipLast?: boolean }> = {
  "DEMO-01": { crew: 18, events: [{ monthsAgo: 3, field: "firstAid", n: 2 }, { monthsAgo: 2, field: "medicalTreatment", n: 1 }, { monthsAgo: 1, field: "nearMiss", n: 3 }] },
  "DEMO-02": { crew: 6, events: [{ monthsAgo: 1, field: "nearMiss", n: 1 }] },
  "DEMO-03": { crew: 14, events: [{ monthsAgo: 2, field: "nearMiss", n: 2 }, { monthsAgo: 1, field: "firstAid", n: 1 }] },
  "DEMO-04": { crew: 5 },
  "DEMO-05": { crew: 9, skipLast: true },
  "DEMO-06": { crew: 4 },
  "DEMO-07": { crew: 4 },
  "DEMO-08": { crew: 22, events: [{ monthsAgo: 1, field: "propertyDamage", n: 1 }, { monthsAgo: 1, field: "nearMiss", n: 4 }] },
  "DEMO-09": { crew: 16, events: [{ monthsAgo: 2, field: "nearMiss", n: 3 }, { monthsAgo: 1, field: "medicalTreatment", n: 1 }, { monthsAgo: 1, field: "firstAid", n: 2 }] },
  "DEMO-10": { crew: 6 },
  "DEMO-11": { crew: 12, events: [{ monthsAgo: 1, field: "nearMiss", n: 1 }] },
  "DEMO-12": { crew: 15, events: [{ monthsAgo: 2, field: "lostTimeInjury", n: 1 }, { monthsAgo: 3, field: "firstAid", n: 2 }, { monthsAgo: 1, field: "nearMiss", n: 5 }] },
};

// RAB composition (share of total project cost) with Sucofindo account codes
const RAB_LINES: { code: string; section: string; category: string; account: string; desc: string; share: number }[] = [
  { code: "I", section: "Beban Personil / Tenaga Kerja Langsung", category: "Personil / Tenaga Kerja Langsung", account: "4151", desc: "Upah pegawai proyek", share: 0.27 },
  { code: "I", section: "Beban Personil / Tenaga Kerja Langsung", category: "Personil / Tenaga Kerja Langsung", account: "4153", desc: "Tunjangan pegawai proyek", share: 0.06 },
  { code: "III", section: "Beban Perjalanan Dinas", category: "Perjalanan Dinas", account: "4302", desc: "Biaya SPPD dalam negeri", share: 0.07 },
  { code: "IV", section: "Beban Operasional", category: "Operasional", account: "4411", desc: "Biaya bahan", share: 0.06 },
  { code: "IV", section: "Beban Operasional", category: "Operasional", account: "4421", desc: "Beban kerja sama / kemitraan", share: 0.25 },
  { code: "IV", section: "Beban Operasional", category: "Operasional", account: "4433", desc: "Uang makan", share: 0.04 },
  { code: "V", section: "Beban Fasilitas", category: "Fasilitas", account: "4542", desc: "Sewa kendaraan operasional", share: 0.13 },
  { code: "V", section: "Beban Fasilitas", category: "Fasilitas", account: "4545", desc: "BBM dan pelumas", share: 0.04 },
  { code: "VII", section: "Beban Kantor & Diklat", category: "Kantor & Diklat", account: "4711", desc: "Alat tulis dan cetakan", share: 0.02 },
  { code: "VII", section: "Beban Kantor & Diklat", category: "Kantor & Diklat", account: "4731", desc: "Rapat koordinasi", share: 0.06 },
];

const day = (t: number) => new Date(t);
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const round = (v: number) => Math.round(v / 1000) * 1000;

/* eslint-disable @typescript-eslint/no-explicit-any -- demo seeding inside an interactive transaction */
/**
 * Turn a demo project into a main contract with packages: each package takes
 * some activities (by index), its share of the terms and RAB lines (by the
 * weight of its activities) and the costs dated within its period.
 */
async function splitIntoPackages(tx: any, pid: string, sc: Scenario, actor: string) {
  const ms = await tx.projectMilestone.findMany({ where: { projectId: pid }, orderBy: { sequence: "asc" } });
  const groups = sc.packages!.map(([name, no, idx], i) => {
    const mine = idx.map((k: number) => ms[k]).filter(Boolean);
    const weight = mine.reduce((a: number, m: any) => a + Number(m.weight), 0);
    const start = Math.min(...mine.map((m: any) => (m.plannedStartDate ?? m.plannedDate).getTime()));
    const end = Math.max(...mine.map((m: any) => m.plannedDate.getTime()));
    return { name, no, i, mine, weight, start, end, done: mine.every((m: any) => m.status === "DONE") };
  });
  const pkgs: { id: string; share: number; start: number; end: number }[] = [];
  for (const g of groups) {
    const p = await tx.projectPackage.create({
      data: {
        projectId: pid,
        sequence: g.i + 1,
        name: g.name,
        docType: "SPK",
        docNumber: g.no,
        issueDate: new Date(g.start - 7 * DAY),
        value: Math.round((sc.value * g.weight) / 100),
        startDate: new Date(g.start),
        endDate: new Date(g.end),
        status: g.done ? "COMPLETED" : "ONGOING",
        actualEndDate: g.done ? new Date(Math.max(...g.mine.map((m: any) => (m.actualDate ?? m.plannedDate).getTime()))) : null,
        createdBy: actor,
      },
    });
    pkgs.push({ id: p.id, share: g.weight / 100, start: g.start, end: g.end });
    await tx.projectMilestone.updateMany({ where: { id: { in: g.mine.map((m: any) => m.id) } }, data: { packageId: p.id } });
  }
  // terms: in order, each package gets terms until its share of the contract is reached
  const terms = await tx.projectTerm.findMany({ where: { projectId: pid }, orderBy: { sequence: "asc" }, select: { id: true, amount: true } });
  const total = terms.reduce((a: number, t: any) => a + Number(t.amount), 0) || 1;
  const termsOf = new Map<string, string[]>();
  let cum = 0;
  for (const t of terms) {
    cum += Number(t.amount) / total;
    let acc = 0;
    const pkg = pkgs.find((p) => (acc += p.share) >= cum - 1e-6) ?? pkgs[pkgs.length - 1];
    termsOf.set(pkg.id, [...(termsOf.get(pkg.id) ?? []), t.id]);
  }
  // costs: by date, to the package whose period contains it (else the nearest one)
  const costs = await tx.projectExpense.findMany({ where: { projectId: pid }, select: { id: true, expenseDate: true } });
  const costsOf = new Map<string, string[]>();
  for (const c of costs) {
    const t = c.expenseDate.getTime();
    const pkg = pkgs.find((p) => t >= p.start && t <= p.end) ?? [...pkgs].sort((a, b) => Math.abs(t - (a.start + a.end) / 2) - Math.abs(t - (b.start + b.end) / 2))[0];
    costsOf.set(pkg.id, [...(costsOf.get(pkg.id) ?? []), c.id]);
  }
  // one update per package instead of one per row
  for (const p of pkgs) {
    if (termsOf.get(p.id)?.length) await tx.projectTerm.updateMany({ where: { id: { in: termsOf.get(p.id) } }, data: { packageId: p.id } });
    if (costsOf.get(p.id)?.length) await tx.projectExpense.updateMany({ where: { id: { in: costsOf.get(p.id) } }, data: { packageId: p.id } });
  }
  // RAB lines: split by package share so totals stay the same
  const lines = await tx.projectBudgetItem.findMany({ where: { projectId: pid } });
  if (lines.length) {
    await tx.projectBudgetItem.deleteMany({ where: { projectId: pid } });
    await tx.projectBudgetItem.createMany({
      data: lines.flatMap((l: any) =>
        pkgs.map((p) => ({ projectId: pid, packageId: p.id, category: l.category, description: l.description, accountCode: l.accountCode, amount: Math.round(Number(l.amount) * p.share) }))
      ),
    });
  }
  await tx.project.update({ where: { id: pid }, data: { usePackages: true } });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function hasDemoData() {
  return (await prisma.project.count({ where: { projectNumber: { startsWith: DEMO_PREFIX } } })) > 0;
}

export async function removeDemoData() {
  const projects = await prisma.project.findMany({ where: { projectNumber: { startsWith: DEMO_PREFIX } }, select: { id: true } });
  const ids = projects.map((p) => p.id);
  // child rows without cascade first
  await prisma.emailLog.deleteMany({ where: { projectId: { in: ids } } }).catch(() => undefined);
  await prisma.notification.deleteMany({ where: { projectId: { in: ids } } }).catch(() => undefined);
  await prisma.projectAddendum.deleteMany({ where: { projectId: { in: ids } } }).catch(() => undefined);
  await prisma.project.deleteMany({ where: { id: { in: ids } } });
  const emps = await prisma.employee.findMany({ where: { email: { endsWith: DEMO_EMAIL } }, select: { id: true } });
  const empIds = emps.map((e) => e.id);
  await prisma.personnelCertification.deleteMany({ where: { employeeId: { in: empIds } } });
  await prisma.projectAssignment.deleteMany({ where: { employeeId: { in: empIds } } });
  await prisma.employee.deleteMany({ where: { id: { in: empIds } } }); // kontrak, asesmen, coaching, MCU ikut terhapus
  await prisma.costDocument.deleteMany({ where: { number: { startsWith: "DEMO-" } } });
  await prisma.trainingRequest.deleteMany({ where: { trainingName: { endsWith: "(contoh)" } } });
  await prisma.projectCategory.deleteMany({ where: { OR: [{ name: DEMO_CATEGORY }, { name: { endsWith: DEMO_CATEGORY_SUFFIX } }], projects: { none: {} } } });
  await prisma.personnelCertificationCategory.deleteMany({ where: { name: DEMO_CERT_CATEGORY, certifications: { none: {} } } });
  return projects.length;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
/** Marks demo projects made by the current generator; older or half-made ones are replaced. */
const DEMO_TAG = "(contoh v9)";

async function deleteProjects(ids: string[]) {
  if (!ids.length) return;
  await prisma.emailLog.deleteMany({ where: { projectId: { in: ids } } }).catch(() => undefined);
  await prisma.notification.deleteMany({ where: { projectId: { in: ids } } }).catch(() => undefined);
  await prisma.projectAddendum.deleteMany({ where: { projectId: { in: ids } } }).catch(() => undefined);
  await prisma.project.deleteMany({ where: { id: { in: ids } } });
}

/** Category, certification category, demo employees and their certificates — created once, reused. Returns employee ids by PEOPLE index. */
async function ensureDemoBasics(today: number): Promise<{ employees: string[] }> {
  const certCat = await prisma.personnelCertificationCategory.upsert({ where: { name: DEMO_CERT_CATEGORY }, update: {}, create: { name: DEMO_CERT_CATEGORY } });
  const empNo = (i: number) => `DEMO-${String(i + 1).padStart(3, "0")}`;
  await prisma.employee.createMany({
    data: PEOPLE.map(([name, position], i) => ({ name, position, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}${DEMO_EMAIL}`, employeeId: empNo(i) })),
    skipDuplicates: true,
  });
  const rows = await prisma.employee.findMany({ where: { employeeId: { in: PEOPLE.map((_, i) => empNo(i)) } }, select: { id: true, employeeId: true } });
  const employees = PEOPLE.map((_, i) => rows.find((r) => r.employeeId === empNo(i))?.id as string);
  if (employees.some((e) => !e)) throw new Error("Karyawan contoh tidak dapat dibuat (nomor karyawan DEMO-… sudah dipakai data lain).");
  const hasCerts = await prisma.personnelCertification.count({ where: { employeeId: { in: employees } } });
  if (!hasCerts)
    // certificates: one expired while on duty, one expiring during the assignment, the rest safe
    await prisma.personnelCertification.createMany({
      data: [
        { employeeId: employees[3], categoryId: certCat.id, certificationName: "Surveyor Kadaster Berlisensi", expiryDate: day(today - 6 * DAY) },
        { employeeId: employees[0], categoryId: certCat.id, certificationName: "Operator Drone (Remote Pilot)", expiryDate: day(today + 24 * DAY) },
        { employeeId: employees[4], categoryId: certCat.id, certificationName: "NDT Level II - Ultrasonic", expiryDate: day(today + 400 * DAY) },
        { employeeId: employees[1], categoryId: certCat.id, certificationName: "Auditor SMK3", expiryDate: day(today + 300 * DAY) },
      ],
    });
  return { employees };
}

/** One demo project with all its data, written in a single transaction so a project is either complete or absent. */
async function createDemoProject(tx: Tx, sc: Scenario, ctx: { today: number; actor: string; employees: string[] }) {
  const { today, actor, employees } = ctx;
  const catName = `${PORTFOLIO[sc.no] ?? "Umum"}${DEMO_CATEGORY_SUFFIX}`;
  const categoryId = (await tx.projectCategory.upsert({ where: { name: catName }, update: {}, create: { name: catName } })).id;
    const start = today - sc.startDaysAgo * DAY;
    const end = start + sc.durationDays * DAY;
    const completed = sc.status === "COMPLETED";
    const budget = sc.rabRatio ? round(sc.value * sc.rabRatio) : 0;
    const contingency = sc.rabRatio ? round(sc.value * 0.005) : 0;
    const projectCost = budget - contingency;
    const marginPct = sc.rabRatio ? Math.round(((sc.value - budget) / sc.value) * 10000) / 100 : null;

    const project = await tx.project.create({
      data: {
        projectNumber: sc.no,
        projectName: sc.name,
        categoryId: categoryId,
        clientName: sc.client,
        pic: sc.pic,
        contractValue: sc.value,
        startDate: day(start),
        targetEndDate: day(end),
        actualEndDate: completed ? day(end - 5 * DAY) : null,
        status: sc.status ?? "ONGOING",
        description: `Data contoh untuk mencoba fitur monitoring. Lokasi: ${sc.location}. ${DEMO_TAG}`,
        targetMarginPct: marginPct,
        province: LOC[sc.no]?.[0] ?? null,
        latitude: LOC[sc.no]?.[1] ?? null,
        longitude: LOC[sc.no]?.[2] ?? null,
      },
    });
    const pid = project.id;

    // progress follows an S shape up to the latest report; milestones complete on the date that curve reaches their cumulative weight
    const lastReport = today - sc.staleDays * DAY;
    const xEnd = Math.min(1, Math.max(0.05, (lastReport - start) / (sc.durationDays * DAY)));
    const reportedAt = (f: number) => (sc.actual * standardShare(f * xEnd)) / standardShare(xEnd);
    const reachedOn = (value: number) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (reportedAt(mid) < value) lo = mid;
        else hi = mid;
      }
      return start + (lastReport - start) * hi;
    };

    // milestones: equal-ish weights over the scope list, done up to the current progress
    const weights = sc.scopes.map((_, i, a) => (i === a.length - 1 ? 100 - Math.floor(100 / a.length) * (a.length - 1) : Math.floor(100 / a.length)));
    let cum = 0;
    const msRows = sc.scopes.map((name, i) => {
        const from = cum;
        cum += weights[i];
        const planned = start + sShareInverse(cum / 100) * sc.durationDays * DAY;
        // work on a step starts a little before the previous one is planned to end (overlap), as on real schedules
        const plannedStart = start + sShareInverse(Math.max(0, from - weights[i] * 0.3) / 100) * sc.durationDays * DAY;
        const done = sc.actual >= cum - 0.01;
        const running = !done && sc.actual > from;
        return {
          projectId: pid,
          sequence: i + 1,
          name,
          weight: weights[i],
          plannedStartDate: day(plannedStart),
          plannedDate: day(planned),
          actualStartDate: done || running ? day(Math.min(lastReport, reachedOn(Math.max(0.1, from)))) : null,
          actualDate: done ? day(Math.min(lastReport, reachedOn(cum))) : null,
          status: done ? "DONE" : running ? "IN_PROGRESS" : "PENDING",
          from,
        };
      });
    // realisation per activity, filled in weekly (and on the last report date), following the project's S-shaped progress
    // all activities in one call, then all their daily realisation in one more (few round trips: the database may be far away)
    const createdMs: { id: string }[] = await tx.projectMilestone.createManyAndReturn({ data: msRows.map(({ from: _from, ...row }) => row), select: { id: true } });
    const allLogs: { milestoneId: string; projectId: string; date: Date; percent: number; createdBy: string }[] = [];
    msRows.forEach(({ from, ...row }, idx) => {
      if (!row.actualStartDate) return;
      const w = Number(row.weight);
      const pctAt = (t: number) => Math.max(0, Math.min(100, ((reportedAt((t - start) / Math.max(DAY, lastReport - start)) - from) / w) * 100));
      const until = row.actualDate ? row.actualDate.getTime() : lastReport;
      const dayOf = (t: number) => day(Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate()));
      const logs: { date: Date; percent: number }[] = [];
      for (let t = row.actualStartDate.getTime() + 6 * DAY; t < until; t += 7 * DAY) logs.push({ date: dayOf(t), percent: Math.round(pctAt(t) * 10) / 10 });
      logs.push({ date: dayOf(until), percent: row.actualDate ? 100 : Math.round(pctAt(until) * 10) / 10 });
      const seen = new Set<number>();
      for (const l of logs)
        if (l.percent > 0 && !seen.has(l.date.getTime()) && seen.add(l.date.getTime()))
          allLogs.push({ milestoneId: createdMs[idx].id, projectId: pid, date: l.date, percent: l.percent, createdBy: actor });
    });
    if (allLogs.length) await tx.projectMilestoneProgress.createMany({ data: allLogs });

    // progress reports: six steps up to today's value, following an S shape like real work
    const steps = [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1];
    await tx.projectProgressReport.createMany({
      data: steps.map((f, i) => ({
        projectId: pid,
        reportDate: day(start + (lastReport - start) * f),
        actualPercent: Math.round(reportedAt(f) * 10) / 10,
        source: "ACTIVITY",
        summary: i === steps.length - 1 ? `Progres ${sc.actual}%: ${sc.scopes[Math.min(sc.scopes.length - 1, Math.floor((sc.actual / 100) * sc.scopes.length))].toLowerCase()} berjalan.` : `Pekerjaan berjalan sesuai tahapan (${Math.round(sc.actual * f)}%).`,
        createdBy: actor,
      })),
    });

    // payment terms
    let seq = 0;
    await tx.projectTerm.createMany({
      data: sc.terms.map(([share, st], i) => {
        seq += 1;
        const amount = round(sc.value * share);
        const invoiceAt = start + ((i + 1) / (sc.terms.length + 0.5)) * (today - start);
        const base = { projectId: pid, sequence: seq, name: i === 0 && sc.terms.length > 2 ? `Uang muka (${Math.round(share * 100)}%)` : `Termin ${i + 1} (${Math.round(share * 100)}%)`, percent: share * 100, amount };
        if (st === "PAID") return { ...base, status: "PAID", invoiceNumber: `INV/${sc.no}/${i + 1}`, invoiceDate: day(invoiceAt), dueDate: day(invoiceAt + 30 * DAY), paidDate: day(invoiceAt + 25 * DAY), paidAmount: amount };
        if (st === "OVERDUE") return { ...base, status: "INVOICED", invoiceNumber: `INV/${sc.no}/${i + 1}`, invoiceDate: day(today - ((sc.overdueDays ?? 25) + 30) * DAY), dueDate: day(today - (sc.overdueDays ?? 25) * DAY) };
        if (st === "INVOICED") return { ...base, status: "INVOICED", invoiceNumber: `INV/${sc.no}/${i + 1}`, invoiceDate: day(today - 12 * DAY), dueDate: day(today + 18 * DAY) };
        return { ...base, status: "PLANNED", plannedDate: day(Math.min(end, today + (i + 1) * 30 * DAY)), requirement: `Progres ${Math.round(((i + 1) / sc.terms.length) * 100)}% dan BAPP ditandatangani` };
      }),
    });

    // RAB (lines + one saved revision so the RAB card and details show)
    if (sc.rabRatio) {
      const items = RAB_LINES.map((l) => ({ ...l, amount: round(projectCost * l.share) }));
      await tx.projectBudgetItem.createMany({
        data: [
          ...items.map((l) => ({ projectId: pid, category: l.category, description: l.desc, accountCode: l.account, amount: l.amount })),
          { projectId: pid, category: "Biaya Tak Terduga", description: "Biaya tak terduga (0,5% dari pendapatan)", amount: contingency },
        ],
      });
      const itemsTotal = items.reduce((a, b) => a + b.amount, 0);
      const sections = [...new Set(items.map((i) => i.code))].map((code) => {
        const its = items.filter((i) => i.code === code);
        return { code, name: its[0].section, category: its[0].category, total: its.reduce((a, b) => a + b.amount, 0), items: its.length };
      });
      const rab: RabData = {
        project: {
          contractNumber: sc.no,
          name: sc.name,
          client: sc.client,
          location: sc.location,
          unit: "Cabang Jakarta",
          portfolio: "Contoh",
          subPortfolio: null,
          serviceType: null,
          pmu: null,
          responsible: sc.pic,
          projectManager: sc.pic,
          accountPartner: null,
          financePic: null,
          paymentScheme: "Progress Basis",
          durationMonths: Math.round(sc.durationDays / 30),
          startDate: ymd(start),
          endDate: ymd(end),
          objective: sc.name,
        },
        scopes: sc.scopes.map((s, i) => ({ no: i + 1, scope: s, deliverable: `Laporan ${s.toLowerCase()}` })),
        team: sc.team.map(([e, role]) => ({ group: "Tim pelaksana", position: role, count: 1, months: Math.round(sc.durationDays / 30) })),
        teamTotal: sc.team.length,
        sections,
        items: items.map((l) => ({ section: l.code, account: l.account, code: l.code, fv: "V", description: l.desc, qty: 1, unit: "paket", unitPrice: l.amount, amount: l.amount })),
        revenue: sc.value,
        projectCost: itemsTotal,
        contingency,
        contingencyPct: 0.5,
        operatingCost: itemsTotal + contingency,
        overhead: round(sc.value * 0.04),
        overheadPct: 4,
        operatingProfit: sc.value - itemsTotal - contingency,
        marginPct,
        years: (() => {
          // RAB split per calendar year, proportional to the days of the project in that year
          const out: { label: string; revenue: number; cost: number; profit: number; marginPct: number | null }[] = [];
          const y0 = new Date(start).getUTCFullYear();
          const y1 = new Date(end).getUTCFullYear();
          for (let y = y0; y <= y1; y++) {
            const a = Math.max(start, Date.UTC(y, 0, 1));
            const b = Math.min(end, Date.UTC(y + 1, 0, 1));
            const f = (b - a) / (end - start);
            const rev = round(sc.value * f);
            const cost = round((itemsTotal + contingency) * f * (y === y1 && y1 > y0 ? 1.12 : y1 > y0 ? 0.95 : 1));
            out.push({ label: `Tahun ${y - y0 + 1}`, revenue: rev, cost, profit: rev - cost, marginPct: rev ? Math.round(((rev - cost) / rev) * 1000) / 10 : null });
          }
          return out;
        })(),
        warnings: [],
      };
      await tx.projectRabRevision.create({
        data: {
          projectId: pid,
          version: 0,
          fileName: `RAB ${sc.no} (contoh).xlsm`,
          contractValue: sc.value,
          projectCost: itemsTotal,
          contingency,
          totalCost: itemsTotal + contingency,
          overhead: rab.overhead,
          operatingProfit: rab.operatingProfit,
          marginPct,
          dataJson: JSON.stringify(rab),
          createdBy: actor,
        },
      });
      await tx.project.update({
        where: { id: pid },
        data: { baselineLockedAt: day(start), baselineLockedBy: actor, baselineContractValue: sc.value, baselineBudget: itemsTotal + contingency, baselineEndDate: day(end) },
      });

      // actual costs: routine costs following progress (monthly), plus one-offs
      const routine = (itemsTotal + contingency) * (sc.actual / 100) * sc.costFactor;
      const months = Math.max(1, Math.ceil((today - start) / (30 * DAY)));
      const lines = RAB_LINES.filter((l) => l.share >= 0.04);
      const share = lines.reduce((a, b) => a + b.share, 0);
      const expenses: { projectId: string; expenseDate: Date; category: string; description: string; amount: number; cause: string; referenceNo: string; createdBy: string }[] = [];
      for (let mth = 0; mth < months; mth++) {
        const t = Math.min(today - DAY, start + (mth + 0.6) * 30 * DAY);
        for (const l of lines)
          expenses.push({
            projectId: pid,
            expenseDate: day(t),
            category: l.category,
            description: `${l.desc} bulan ke-${mth + 1}`,
            amount: round((routine * (l.share / share)) / months),
            cause: "NORMAL",
            referenceNo: `BKK/${sc.no}/${mth + 1}${l.account}`,
            createdBy: `${actor} (data contoh)`,
          });
      }
      if (sc.delayCost)
        expenses.push({ projectId: pid, expenseDate: day(today - 20 * DAY), category: "Fasilitas", description: "Perpanjangan sewa kendaraan karena cuaca dan izin", amount: sc.delayCost, cause: "DELAY", referenceNo: `BKK/${sc.no}/D1`, createdBy: `${actor} (data contoh)` });
      if (sc.extraCost)
        expenses.push({ projectId: pid, expenseDate: day(today - 15 * DAY), category: "Operasional", description: "Audit tambahan unit pengantongan (di luar kontrak)", amount: sc.extraCost, cause: "EXTRA_SCOPE", referenceNo: `BKK/${sc.no}/E1`, createdBy: `${actor} (data contoh)` });
      await tx.projectExpense.createMany({ data: expenses });
    }

    const risks = RISKS[sc.no] ?? [];
    if (risks.length)
      await tx.projectIssue.createMany({
        data: risks.map((x, i) => ({
          projectId: pid,
          title: x.title,
          impact: x.impact,
          type: x.type ?? "ISSUE",
          likelihood: x.type === "RISK" ? x.likelihood ?? "MEDIUM" : "HIGH",
          category: x.category,
          owner: i % 2 ? sc.team.length > 1 ? PEOPLE[sc.team[1][0]][0] : sc.pic : sc.pic,
          targetDate: day(today + x.due * DAY),
          createdBy: actor,
          createdAt: day(Math.max(start, today - (20 + i * 9) * DAY)),
        })),
      });

    if (sc.packages) await splitIntoPackages(tx, pid, sc, actor);

    // HSE: one record per finished month since the start (work hours from crew size; a few incidents)
    const hse = HSE[sc.no];
    if (hse) {
      const now = new Date(today);
      const lastMonthEnd = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0);
      const records = [];
      const first = new Date(start);
      for (let k = 0; ; k++) {
        const monthEnd = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + k + 1, 0);
        if (monthEnd > lastMonthEnd || monthEnd > (completed ? end + 31 * DAY : lastMonthEnd)) break;
        const monthsAgo = Math.round((lastMonthEnd - monthEnd) / (30.4 * DAY));
        if (hse.skipLast && monthsAgo === 0) continue;
        const from = Math.max(start, Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + k, 1));
        const workDays = Math.max(0, Math.round(((Math.min(monthEnd, end) - from) / DAY) * (22 / 30)));
        const ev = (f: string) => (hse.events ?? []).filter((e) => e.field === f && e.monthsAgo === monthsAgo).reduce((a, e) => a + e.n, 0);
        records.push({
          projectId: pid,
          periodDate: day(monthEnd),
          manHours: Math.round(hse.crew * 3 * workDays * 9 * (0.9 + ((k * 7) % 5) / 25)), // crew plus subcontractors
          nearMiss: ev("nearMiss"),
          firstAid: ev("firstAid"),
          medicalTreatment: ev("medicalTreatment"),
          lostTimeInjury: ev("lostTimeInjury"),
          fatality: 0,
          propertyDamage: ev("propertyDamage"),
          unsafeObservations: 2 + ((k * 3 + hse.crew) % 6),
          safetyTalks: Math.max(1, Math.round(workDays / 5)),
          inspections: 1 + (k % 3),
          notes: ev("lostTimeInjury") ? "Teknisi terkilir saat turun dari struktur; istirahat 3 hari. Tindak lanjut: pemasangan tangga sementara dan briefing ulang." : null,
          createdBy: actor,
        });
      }
      if (records.length) await tx.projectHseReport.createMany({ data: records });
    }

    await tx.projectAssignment.createMany({
      data: sc.team.map(([e, role]) => ({ projectId: pid, employeeId: employees[e], role })),
      skipDuplicates: true,
    });

    if (completed) await tx.projectCloseout.create({ data: { projectId: pid, bappDate: day(end - 5 * DAY), satisfaction: 4, updatedBy: actor } }).catch(() => undefined);
  
  await backfillSnapshots(tx, pid, today);
}

export type DemoFillResult = { created: number; present: number; total: number; done: boolean };

/**
 * Creates the demo projects that are still missing, one transaction per
 * project, and stops when the time budget is used so a request never runs
 * into the hosting time limit; call again to continue. Demo projects from an
 * older version (or left half-made) are replaced.
 */
export async function fillDemoData(actor: string, budgetMs = 40000): Promise<DemoFillResult> {
  const started = Date.now();
  const today = getJakartaToday().getTime();
  const existing = await prisma.project.findMany({ where: { projectNumber: { startsWith: DEMO_PREFIX } }, select: { id: true, projectNumber: true, description: true } });
  const wanted = new Set(SCENARIOS.map((x) => x.no));
  const stale = existing.filter((p) => !wanted.has(p.projectNumber) || !(p.description ?? "").includes(DEMO_TAG));
  await deleteProjects(stale.map((p) => p.id));
  if (stale.length) await prisma.projectCategory.deleteMany({ where: { OR: [{ name: DEMO_CATEGORY }, { name: { endsWith: DEMO_CATEGORY_SUFFIX } }], projects: { none: {} } } });
  const present = new Set(existing.filter((p) => !stale.includes(p)).map((p) => p.projectNumber));
  const basics = await ensureDemoBasics(today);

  let created = 0;
  for (const sc of SCENARIOS) {
    if (present.has(sc.no)) continue;
    if (created > 0 && Date.now() - started > budgetMs) break;
    try {
      await prisma.$transaction((tx) => createDemoProject(tx, sc, { today, actor, ...basics }), { timeout: 45000, maxWait: 10000 });
      present.add(sc.no);
      created += 1;
    } catch (e) {
      // another visitor created it at the same moment
      if (await prisma.project.findUnique({ where: { projectNumber: sc.no }, select: { id: true } })) present.add(sc.no);
      else throw e;
    }
  }
  const done = present.size >= SCENARIOS.length;
  if (done) await ensureDemoHr(today, basics.employees, actor);
  return { created, present: present.size, total: SCENARIOS.length, done };
}

/**
 * Contoh SDM, realisasi biaya, dan pengembangan untuk pegawai contoh: jenis pegawai, kontrak PTT
 * (berakhir 20 hari, 50 hari, sudah berakhir, aman), asesmen, coaching, MCU, satu pengajuan pelatihan,
 * satu UMK terbuka, dan satu PR. Dibuat sekali; ikut terhapus bersama pegawai contoh.
 */
async function ensureDemoHr(today: number, employees: string[], actor: string) {
  // penanda: UMK contoh sudah ada berarti contoh SDM sudah pernah dibuat
  if (await prisma.costDocument.count({ where: { number: "DEMO-UMK-01" } })) return;
  const withContract = new Set((await prisma.employeeContract.findMany({ where: { employeeId: { in: employees } }, select: { employeeId: true } })).map((c) => c.employeeId));
  const t = new Date(today);
  const year = t.getUTCFullYear();
  const quarter = Math.floor(t.getUTCMonth() / 3) + 1;
  const project = await prisma.project.findFirst({ where: { projectNumber: { startsWith: DEMO_PREFIX }, status: "ONGOING" }, orderBy: { projectNumber: "asc" }, select: { id: true } });
  // [indeks pegawai, jenis, bidang, tanggal masuk (hari lalu)]
  const types: [number, string, string, number][] = [
    [0, "PT", "Survei dan Pemetaan", 2400],
    [1, "PT", "QHSE", 1800],
    [2, "PTT Reguler", "Inspeksi", 700],
    [3, "PTT Proyek", "Survei dan Pemetaan", 300],
    [4, "PTT Reguler", "Inspeksi", 500],
    [5, "PTT Proyek", "Laboratorium", 200],
    [6, "PTT Reguler", "Keuangan", 60],
    [7, "PT", "Operasional", 3000],
  ];
  for (const [i, type, field, joined] of types) {
    await prisma.employee.update({
      where: { id: employees[i] },
      data: { employeeType: type, field, workUnit: "Operasional", joinDate: day(today - joined * DAY), projectId: type === "PTT Proyek" ? project?.id ?? null : null },
    });
  }
  // kontrak: [indeks, mulai (hari lalu), berakhir (hari dari sekarang), upah]
  const contracts: [number, number, number, number][] = [
    [2, 345, 20, 4_800_000],
    [3, 160, 50, 5_200_000],
    [4, 375, -10, 4_600_000],
    [5, 120, 240, 5_000_000],
    [6, 60, 300, 4_500_000],
  ];
  for (const [i, from, to, wage] of contracts) {
    if (withContract.has(employees[i])) continue;
    const issue = day(today - from * DAY);
    await prisma.employeeContract.create({
      data: {
        employeeId: employees[i],
        contractType: "AWAL",
        contractNumber: await nextContractNumber(issue, employees[i]),
        issueDate: issue,
        startDate: issue,
        endDate: day(today + to * DAY),
        position: PEOPLE[i][1],
        projectId: types.find((x) => x[0] === i)?.[1] === "PTT Proyek" ? project?.id ?? null : null,
        basicWage: wage,
        attendanceAllowance: 400_000,
        createdBy: `${actor} (contoh)`,
      },
    });
  }
  await prisma.employeeAssessment.createMany({
    data: [
      { employeeId: employees[2], assessmentDate: day(today - 700 * DAY), expiryDate: day(today + 30 * DAY), result: "Disarankan", institution: "Lembaga Psikologi Contoh", createdBy: actor },
      { employeeId: employees[4], assessmentDate: day(today - 300 * DAY), expiryDate: day(today + 430 * DAY), result: "Disarankan", institution: "Lembaga Psikologi Contoh", createdBy: actor },
    ],
    skipDuplicates: true,
  });
  await prisma.employeeCoaching.createMany({
    data: [0, 1, 7].map((i) => ({ employeeId: employees[i], year, quarter, coachingDate: day(today - 5 * DAY), coach: "Kepala Bidang", topic: "Target kinerja triwulan" })),
    skipDuplicates: true,
  });
  await prisma.employeeMcu.createMany({
    data: [0, 2, 3].map((i) => ({ employeeId: employees[i], year, mcuDate: day(today - 40 * DAY), packageName: "Paket Standar", result: "Fit", paymentStatus: i === 3 ? "Belum dibayar" : "Dibayar", budgetSource: i === 3 ? "Project" : "Cabang", projectId: i === 3 ? project?.id ?? null : null })),
    skipDuplicates: true,
  });
  const lna = await prisma.trainingRequest.create({
    data: { requestType: "BARU", trainingName: "Pelatihan Operator Drone Lanjutan (contoh)", trainingType: "Sertifikasi", businessIssue: "Kebutuhan pemetaan udara di project berjalan", neededBy: day(today + 45 * DAY), quota: 2, estimatedCost: 12_000_000, proposedVendor: "Lembaga Pelatihan Contoh", projectId: project?.id ?? null, requestedBy: actor },
  });
  await prisma.trainingParticipant.createMany({ data: [3, 5].map((i) => ({ requestId: lna.id, employeeId: employees[i] })) });
  // realisasi biaya: satu UMK terbuka lewat seminggu dan satu PR ke project contoh
  await prisma.costDocument.create({ data: { type: "UMK", number: "DEMO-UMK-01", docDate: day(today - 9 * DAY), period: t.toISOString().slice(0, 7), amount: 7_500_000, requester: PEOPLE[7][0], status: "TERBUKA", createdBy: actor } });
  if (project) {
    await ensureCoaMaster();
    await saveCostDocument(
      { type: "PR", number: "DEMO-PR-01", docDate: day(today - 3 * DAY).toISOString().slice(0, 10), vendor: "CV Contoh Sejahtera", amount: 3_250_000, confirmDuplicates: true, lines: [{ projectId: project.id, costCenter: "06", accountCode: "4302", amount: 3_250_000, description: "Sewa kendaraan survei (contoh)" }] },
      { name: actor, role: "ADMIN" }
    ).catch(() => undefined);
  }
}

/** Creates the full demo set in one go (tests, scripts). */
export async function createDemoData(actor: string) {
  await removeDemoData();
  const r = await fillDemoData(actor, Number.POSITIVE_INFINITY);
  return r.present;
}

/** Weekly history for one demo project, computed from its data as it stood each week. */
async function backfillSnapshots(tx: Tx, projectId: string, today: number) {
  const thresholds = await getMonitoringThresholds();
  const p = await tx.project.findUnique({ where: { id: projectId }, include: MONITORING_INCLUDE });
  if (!p || p.status !== "ONGOING") return;
  const full = toMonitoringInput(p);
  const rows = [];
  for (let w = 6; w >= 1; w--) {
    const t = today - w * 7 * DAY;
    if (t < (full.startDate ?? t)) continue;
    const input = { ...full, reports: full.reports.filter((r) => r.reportDate <= t), expenses: full.expenses.filter((e) => (e.date ?? 0) <= t) };
    const s = computeMonitoring(input, t, thresholds);
    const m = analyzeMargin(input, s, t, thresholds.marginDropAlert);
    rows.push({
      projectId: p.id,
      weekKey: isoWeekKey(new Date(t)),
      snapshotDate: new Date(t),
      plannedPercent: s.plannedPercent,
      actualPercent: s.actualPercent,
      deviation: s.deviation,
      spi: s.spi,
      health: s.health,
      invoiced: s.invoiced,
      paid: s.paid,
      pad: s.pad,
      costActual: s.costActual,
      openIssues: s.openIssues,
      cpi: m.cpi,
      actualMarginPct: m.actualMarginPct,
      forecastMarginPct: m.hasCost ? m.forecastMarginPct : null,
      plannedMarginPct: m.plannedMarginPct,
    });
  }
  if (rows.length) await tx.projectSnapshot.createMany({ data: rows, skipDuplicates: true });
}

export type DemoSeedResult = { state: "exists" | "pending" | "removed" | "error"; present?: number; total?: number; message?: string };

/**
 * Reports whether the demo set is complete — fast, no writes, so pages stay
 * quick. When it is not (first visit, a newer demo version, or an earlier run
 * cut short), the page shows a small client component that fills it through
 * the API in short steps. Once an admin has removed the demo data on purpose,
 * it is not brought back automatically.
 */
export async function ensureDemoDataOnce(): Promise<DemoSeedResult> {
  // Data contoh lama (project DEMO-…) tidak lagi diisi otomatis; data contoh sekarang dimuat
  // dari Pengaturan → Data contoh untuk uji coba (lib/sample-data.ts).
  return { state: "exists" };
}

/** Pemeriksaan lama, disimpan untuk referensi. */
export async function legacyDemoStatus(): Promise<DemoSeedResult> {
  try {
    const existing = await prisma.project.findMany({ where: { projectNumber: { startsWith: DEMO_PREFIX } }, select: { projectNumber: true, description: true } });
    const wanted = new Set(SCENARIOS.map((x) => x.no));
    const good = existing.filter((p) => wanted.has(p.projectNumber) && (p.description ?? "").includes(DEMO_TAG)).length;
    if (good >= SCENARIOS.length && existing.length === good) return { state: "exists" };
    if (existing.length === 0) {
      const removed = await prisma.auditLog.findFirst({
        where: { entityType: "ProjectMonitoring", action: "DELETE", description: { contains: "data contoh" } },
        select: { id: true },
      });
      if (removed) return { state: "removed" };
    }
    return { state: "pending", present: good, total: SCENARIOS.length };
  } catch (e) {
    console.error("demo data check failed", e);
    return { state: "error", message: "Data contoh tidak dapat diperiksa." };
  }
}

/** Fraction of the duration at which a standard S-curve reaches the given share of work. */
function sShareInverse(share: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (standardShare(mid) < share) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
