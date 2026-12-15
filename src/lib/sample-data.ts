import { syncAllProjectLinks } from "@/lib/project-links";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { withBranchScope, withoutBranchScope, clearBranchCache } from "@/lib/branch-scope";
import { nextContractNumber } from "@/lib/hr";
import { ensureCoaMaster } from "@/lib/coa";
import { saveCostDocument } from "@/lib/cost-docs";
import { sectionCategory } from "@/lib/project-rab-import";
import { standardShare, computeMonitoring } from "@/lib/project-monitoring-shared";
import { getJakartaToday } from "@/lib/status";
import { isoWeekKey } from "@/lib/week";
import { analyzeMargin } from "@/lib/project-margin";
import { MONITORING_INCLUDE, getMonitoringThresholds, toMonitoringInput } from "@/lib/project-monitoring";
import type { RabData } from "@/lib/project-rab-import";

/**
 * Data contoh realistis untuk uji coba (Pengaturan → Data contoh).
 *
 * Gambaran: dua cabang (Kendari dan Makassar) dengan pengguna per peran,
 * pegawai, brevet, alat, klien, dan project lengkap (RAB sesuai Master Akun,
 * jadwal, progres, termin, biaya, kendala, HSE). Semua alamat email memakai
 * domain .test, sehingga pengingat tidak pernah terkirim ke orang sungguhan.
 *
 * Memuat data contoh MENGHAPUS data operasional yang ada (project, pegawai,
 * alat, klien, dokumen biaya, notifikasi, log). Akun yang sedang dipakai,
 * pengaturan, Master Akun, dan template email tidak dihapus.
 *
 * Dibuat bertahap (satu langkah per permintaan) supaya tidak melewati batas
 * waktu hosting: langkah 0 = hapus dan data dasar, lalu satu project per
 * langkah, lalu SDM, biaya, dan pengajuan kalibrasi.
 */

const DAY = 86_400_000;
const MAIL = "sucofindo.test";
const day = (t: number) => new Date(t);
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const round = (v: number) => Math.round(v / 1000) * 1000;
const email = (name: string) => `${name.toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/\s+/g, ".")}@${MAIL}`;

// ------------------------------------------------------------------ organisasi

const BRANCHES = [
  { code: "KDI", name: "Cabang Kendari", address: "Jl. Bypass Kendari, Kota Kendari, Sulawesi Tenggara" },
  { code: "MKS", name: "Cabang Makassar", address: "Jl. Urip Sumoharjo, Kota Makassar, Sulawesi Selatan" },
] as const;
type BranchCode = (typeof BRANCHES)[number]["code"];

/** Akun per peran. Cabang kosong = pengguna pusat. */
const USERS: { name: string; role: string; branch: BranchCode | null }[] = [
  { name: "Hendra Kusuma", role: "MANAGEMENT", branch: null },
  { name: "Dewi Kartika", role: "VIEWER", branch: null },
  { name: "Andi Saputra", role: "ADMIN", branch: "KDI" },
  { name: "Muhammad Yusran", role: "MANAGEMENT", branch: "KDI" },
  { name: "Rahmat Hidayat", role: "PM", branch: "KDI" },
  { name: "Nur Aisyah Lamba", role: "PM", branch: "KDI" },
  { name: "Sitti Rahmawati", role: "FINANCE", branch: "KDI" },
  { name: "La Ode Arif Rahman", role: "QHSE", branch: "KDI" },
  { name: "Wa Ode Fitriani", role: "HC", branch: "KDI" },
  { name: "Andi Baso Tenri", role: "MANAGEMENT", branch: "MKS" },
  { name: "Muhammad Fadli", role: "PM", branch: "MKS" },
  { name: "Nurhayati", role: "FINANCE", branch: "MKS" },
  { name: "Irwan Syam", role: "QHSE", branch: "MKS" },
  { name: "Rini Pratiwi", role: "HC", branch: "MKS" },
  { name: "Fajar Nugroho", role: "VIEWER", branch: "KDI" },
  { name: "Ahmad Syarif", role: "ADMIN", branch: "MKS" },
  { name: "Sri Wulandari", role: "VIEWER", branch: "MKS" },
];

const SUPERVISORS: { name: string; position: string; branch: BranchCode | null }[] = [
  { name: "Muhammad Yusran", position: "Kepala Cabang Kendari", branch: "KDI" },
  { name: "Andi Baso Tenri", position: "Kepala Cabang Makassar", branch: "MKS" },
  { name: "Hendra Kusuma", position: "Kepala Divisi Operasi Wilayah Timur", branch: null },
];

const DEPARTMENTS = ["Bidang Operasi", "Bidang Dukungan Bisnis", "Keuangan", "SDM dan Umum", "QHSE", "Laboratorium"];

/** Kategori project mengikuti portofolio pada Master Akun. */
const PROJECT_CATEGORIES = {
  MIN: "Mineral (MIN)",
  TIN: "Industri (TIN)",
  PIK: "Perdagangan, Industri & Kelautan (PIK)",
  SCE: "Sertifikasi & Eco Framework (SCE)",
  LAB: "Laboratorium (LAB)",
  AEB: "Asset dan Energi Baru & Terbarukan (AEB)",
} as const;

const CERT_CATEGORIES = ["Brevet Teknis Sucofindo", "K3 Kemnaker", "Kompetensi BNSP / SKK", "Sertifikasi Internasional"];
const EQUIPMENT_CATEGORIES = ["Alat Ukur Survei", "Alat Draught Survey", "Alat Uji NDT", "Alat Ukur Listrik", "Alat Laboratorium", "Alat K3 dan Lingkungan"];

// ------------------------------------------------------------------ pegawai

type Emp = {
  key: string;
  npp: string;
  name: string;
  position: string;
  dept: string;
  type: "PT" | "PTT Reguler" | "PTT Proyek" | "LS";
  field: string;
  branch: BranchCode;
  joinedDaysAgo: number;
  gender: "Laki-laki" | "Perempuan";
  education: string;
  major: string;
  level?: string;
  role?: string;
  ls?: string;
};

const EMPLOYEES: Emp[] = [
  { key: "k01", npp: "104318", name: "Rahmat Hidayat", position: "Kepala Bidang Operasi Mineral", dept: "Bidang Operasi", type: "PT", field: "Operasi Mineral", branch: "KDI", joinedDaysAgo: 4300, gender: "Laki-laki", education: "S1", major: "Teknik Pertambangan", role: "Kabid" },
  { key: "k02", npp: "106127", name: "Nur Aisyah Lamba", position: "Kepala Bidang Operasi Industri", dept: "Bidang Operasi", type: "PT", field: "Operasi Industri", branch: "KDI", joinedDaysAgo: 3600, gender: "Perempuan", education: "S1", major: "Teknik Mesin", role: "Kabid" },
  { key: "k03", npp: "108455", name: "La Ode Arif Rahman", position: "Koordinator QHSE", dept: "QHSE", type: "PT", field: "QHSE", branch: "KDI", joinedDaysAgo: 2900, gender: "Laki-laki", education: "S1", major: "Kesehatan Masyarakat (K3)" },
  { key: "k04", npp: "110236", name: "Wa Ode Fitriani", position: "Staf SDM", dept: "SDM dan Umum", type: "PT", field: "Dukungan Bisnis", branch: "KDI", joinedDaysAgo: 2100, gender: "Perempuan", education: "S1", major: "Psikologi" },
  { key: "k05", npp: "109871", name: "Sitti Rahmawati", position: "Staf Keuangan", dept: "Keuangan", type: "PT", field: "Dukungan Bisnis", branch: "KDI", joinedDaysAgo: 2500, gender: "Perempuan", education: "S1", major: "Akuntansi" },
  { key: "k06", npp: "109204", name: "Muhammad Ilham", position: "Draught Surveyor", dept: "Bidang Operasi", type: "PT", field: "Operasi Mineral", branch: "KDI", joinedDaysAgo: 2600, gender: "Laki-laki", education: "D3", major: "Teknik Perkapalan", level: "2" },
  { key: "k07", npp: "213045", name: "Asriadi Rahim", position: "Inspektur Tambang", dept: "Bidang Operasi", type: "PTT Reguler", field: "Operasi Mineral", branch: "KDI", joinedDaysAgo: 800, gender: "Laki-laki", education: "S1", major: "Teknik Geologi", level: "1" },
  { key: "k08", npp: "110582", name: "Yuliani Tamrin", position: "Analis Laboratorium", dept: "Laboratorium", type: "PT", field: "Laboratorium", branch: "KDI", joinedDaysAgo: 1900, gender: "Perempuan", education: "S1", major: "Kimia", level: "2" },
  { key: "k09", npp: "214318", name: "Ardiansyah Putra", position: "Surveyor Geomatika", dept: "Bidang Operasi", type: "PTT Proyek", field: "Geomatika", branch: "KDI", joinedDaysAgo: 280, gender: "Laki-laki", education: "S1", major: "Teknik Geodesi", level: "1" },
  { key: "k10", npp: "111764", name: "Fitri Handayani", position: "Surveyor Geomatika", dept: "Bidang Operasi", type: "PT", field: "Geomatika", branch: "KDI", joinedDaysAgo: 1500, gender: "Perempuan", education: "S1", major: "Teknik Geodesi", level: "2" },
  { key: "k11", npp: "213907", name: "Hasrul Sani", position: "Inspektur Teknik (Riksa Uji)", dept: "Bidang Operasi", type: "PTT Reguler", field: "Operasi Industri", branch: "KDI", joinedDaysAgo: 650, gender: "Laki-laki", education: "S1", major: "Teknik Elektro", level: "1" },
  { key: "k12", npp: "214502", name: "Sukardi", position: "Teknisi Sampling", dept: "Bidang Operasi", type: "PTT Proyek", field: "Operasi Mineral", branch: "KDI", joinedDaysAgo: 200, gender: "Laki-laki", education: "SMA/SMK", major: "Kimia Analis" },
  { key: "k13", npp: "105643", name: "Rina Marlina Sari", position: "Auditor Sistem Manajemen", dept: "Bidang Operasi", type: "PT", field: "Sertifikasi", branch: "KDI", joinedDaysAgo: 3100, gender: "Perempuan", education: "S2", major: "Teknik Industri", level: "3" },
  { key: "k14", npp: "212688", name: "Jumadil Akbar", position: "Inspektur NDT", dept: "Bidang Operasi", type: "PTT Reguler", field: "Operasi Industri", branch: "KDI", joinedDaysAgo: 1100, gender: "Laki-laki", education: "D3", major: "Teknik Mesin", level: "2" },
  { key: "k15", npp: "LS-0417", name: "Ayu Lestari Ningsih", position: "Admin Operasi", dept: "Bidang Dukungan Bisnis", type: "LS", field: "Dukungan Bisnis", branch: "KDI", joinedDaysAgo: 400, gender: "Perempuan", education: "D3", major: "Administrasi Bisnis", ls: "PT Mitra Karya Sultra" },
  { key: "m01", npp: "105219", name: "Muhammad Fadli", position: "Kepala Bidang Operasi", dept: "Bidang Operasi", type: "PT", field: "Operasi", branch: "MKS", joinedDaysAgo: 3900, gender: "Laki-laki", education: "S1", major: "Teknik Sipil", role: "Kabid" },
  { key: "m02", npp: "108833", name: "Irwan Syam", position: "Koordinator QHSE", dept: "QHSE", type: "PT", field: "QHSE", branch: "MKS", joinedDaysAgo: 2400, gender: "Laki-laki", education: "S1", major: "Teknik Lingkungan" },
  { key: "m03", npp: "111402", name: "Rini Pratiwi", position: "Staf SDM", dept: "SDM dan Umum", type: "PT", field: "Dukungan Bisnis", branch: "MKS", joinedDaysAgo: 1700, gender: "Perempuan", education: "S1", major: "Manajemen SDM" },
  { key: "m04", npp: "107760", name: "Nurhayati", position: "Staf Keuangan", dept: "Keuangan", type: "PT", field: "Dukungan Bisnis", branch: "MKS", joinedDaysAgo: 2800, gender: "Perempuan", education: "S1", major: "Akuntansi" },
  { key: "m05", npp: "109015", name: "Andi Muh. Ridwan", position: "Auditor Sistem Manajemen", dept: "Bidang Operasi", type: "PT", field: "Sertifikasi", branch: "MKS", joinedDaysAgo: 2300, gender: "Laki-laki", education: "S1", major: "Teknik Kimia", level: "2" },
  { key: "m06", npp: "212391", name: "Syamsul Bahri", position: "Inspektur Teknik", dept: "Bidang Operasi", type: "PTT Reguler", field: "Operasi", branch: "MKS", joinedDaysAgo: 900, gender: "Laki-laki", education: "S1", major: "Teknik Elektro", level: "2" },
  { key: "m07", npp: "214733", name: "Dian Puspitasari", position: "Verifikator TKDN", dept: "Bidang Operasi", type: "PTT Proyek", field: "Operasi", branch: "MKS", joinedDaysAgo: 210, gender: "Perempuan", education: "S1", major: "Teknik Industri", level: "1" },
  { key: "m08", npp: "213560", name: "Rudi Hartawan", position: "Inspektur Konstruksi", dept: "Bidang Operasi", type: "PTT Reguler", field: "Operasi", branch: "MKS", joinedDaysAgo: 500, gender: "Laki-laki", education: "S1", major: "Teknik Sipil", level: "1" },
  { key: "k16", npp: "213318", name: "Ahmad Rivai Tamburaka", position: "Inspektur K3", dept: "QHSE", type: "PTT Reguler", field: "QHSE", branch: "KDI", joinedDaysAgo: 720, gender: "Laki-laki", education: "S1", major: "Kesehatan dan Keselamatan Kerja", level: "1" },
  { key: "k17", npp: "214877", name: "Nurul Fadhilah", position: "Analis Laboratorium", dept: "Laboratorium", type: "PTT Proyek", field: "Laboratorium", branch: "KDI", joinedDaysAgo: 160, gender: "Perempuan", education: "D3", major: "Analis Kimia", level: "1" },
  { key: "k18", npp: "112093", name: "Laode Muh. Sahrul", position: "Surveyor Geomatika", dept: "Bidang Operasi", type: "PT", field: "Geomatika", branch: "KDI", joinedDaysAgo: 1250, gender: "Laki-laki", education: "S1", major: "Teknik Geodesi", level: "2" },
  { key: "m09", npp: "110947", name: "Andi Nurhalisa", position: "Analis Laboratorium", dept: "Laboratorium", type: "PT", field: "Laboratorium", branch: "MKS", joinedDaysAgo: 1650, gender: "Perempuan", education: "S1", major: "Kimia", level: "2" },
  { key: "m10", npp: "214416", name: "Ahmad Fauzi", position: "Surveyor Hidrografi", dept: "Bidang Operasi", type: "PTT Proyek", field: "Geomatika", branch: "MKS", joinedDaysAgo: 190, gender: "Laki-laki", education: "S1", major: "Teknik Geodesi", level: "1" },
  { key: "m11", npp: "212974", name: "Kurniawan Saputra", position: "Inspektur NDT", dept: "Bidang Operasi", type: "PTT Reguler", field: "Operasi", branch: "MKS", joinedDaysAgo: 1000, gender: "Laki-laki", education: "D3", major: "Teknik Mesin", level: "2" },
  { key: "m12", npp: "LS-0388", name: "Siti Aminah", position: "Admin Operasi", dept: "Bidang Dukungan Bisnis", type: "LS", field: "Dukungan Bisnis", branch: "MKS", joinedDaysAgo: 610, gender: "Perempuan", education: "D3", major: "Administrasi Perkantoran", ls: "PT Karya Mitra Sulsel" },
  { key: "m13", npp: "108321", name: "Muh. Rizal Hamzah", position: "Draught Surveyor", dept: "Bidang Operasi", type: "PT", field: "Operasi", branch: "MKS", joinedDaysAgo: 2750, gender: "Laki-laki", education: "D3", major: "Nautika", level: "3" },
  { key: "m14", npp: "214950", name: "Yusuf Mappanyompa", position: "Teknisi Sampling", dept: "Bidang Operasi", type: "PTT Proyek", field: "Operasi", branch: "MKS", joinedDaysAgo: 130, gender: "Laki-laki", education: "SMA/SMK", major: "Kimia Analis" },
];
const EMP = new Map(EMPLOYEES.map((e) => [e.key, e]));

/** Brevet dan sertifikasi: [pegawai, kategori, nama, nomor, penerbit, terbit (hari lalu), berakhir (hari dari sekarang, null = selamanya), status perpanjangan] */
const CERTS: [string, number, string, string, string, number, number | null, string?][] = [
  ["k01", 2, "Pengawas Operasional Madya (POM)", "POM/ESDM/2024/03187", "Kementerian ESDM", 900, 1000],
  ["k02", 1, "Ahli K3 Pesawat Uap dan Bejana Tekan", "KEP.4417/PNK/2023", "Kementerian Ketenagakerjaan", 1040, 60],
  ["k03", 1, "Ahli K3 Umum", "KEP.1182/PNK/2024", "Kementerian Ketenagakerjaan", 400, 900],
  ["k03", 1, "Auditor SMK3", "AUD-SMK3/2025/0291", "Kementerian Ketenagakerjaan", 300, 300],
  ["k06", 0, "Brevet Draught Surveyor", "BRV-DS/SCI/2025/044", "PT Sucofindo (Persero) Diklat", 520, 210],
  ["k06", 1, "Ahli K3 Umum", "KEP.0963/PNK/2023", "Kementerian Ketenagakerjaan", 1103, -8, "MENUNGGU"],
  ["k07", 2, "Pengawas Operasional Pertama (POP)", "POP/ESDM/2025/11420", "Kementerian ESDM", 300, 420],
  ["k07", 0, "Brevet Pengambilan Contoh Bijih Mineral", "BRV-SMP/SCI/2024/112", "PT Sucofindo (Persero) Diklat", 705, 25],
  ["k08", 0, "Brevet Analis Kimia Mineral", "BRV-AKM/SCI/2025/019", "PT Sucofindo (Persero) Diklat", 430, 300],
  ["k09", 2, "Juru Ukur Topografi Madya", "SKK/LSP-SP/2024/0781", "LSP Survei Pemetaan", 675, 55],
  ["k09", 3, "Remote Pilot Certificate (Operator Drone)", "RPC/DKPPU/2024/2218", "Ditjen Perhubungan Udara", 712, 18],
  ["k10", 2, "Ahli Muda Geodesi", "SKK/LPJK/2025/AMG-0312", "LPJK Kementerian PUPR", 395, 700],
  ["k10", 2, "Juru Ukur Hidrografi", "SKK/LSP-SP/2023/0455", "LSP Survei Pemetaan", 1115, -20, "MENUNGGU"],
  ["k11", 1, "Ahli K3 Listrik", "KEP.2208/PNK/2024", "Kementerian Ketenagakerjaan", 590, 140],
  ["k11", 1, "Ahli K3 Pesawat Angkat dan Angkut", "KEP.3315/PNK/2023", "Kementerian Ketenagakerjaan", 1050, 44],
  ["k12", 0, "Brevet Preparasi Contoh", "BRV-PRP/SCI/2026/007", "PT Sucofindo (Persero) Diklat", 120, null],
  ["k13", 3, "Lead Auditor ISO 45001", "IRCA/LA45/2024/88213", "IRCA (CQI)", 715, 380],
  ["k13", 1, "Auditor SMK3", "AUD-SMK3/2024/0187", "Kementerian Ketenagakerjaan", 1000, 90],
  ["k13", 2, "Auditor SMKP Minerba", "SMKP/ESDM/2023/0442", "Kementerian ESDM", 1083, 12],
  ["k14", 3, "NDT Level II Ultrasonic Testing", "ASNT/UT2/2024/5512", "ASNT (SNT-TC-1A)", 575, 520],
  ["k14", 3, "NDT Level II Magnetic Particle Testing", "ASNT/MT2/2023/4019", "ASNT (SNT-TC-1A)", 1098, -3],
  ["m01", 2, "Ahli Madya Manajemen Konstruksi", "SKK/LPJK/2025/AMK-1093", "LPJK Kementerian PUPR", 460, 1000],
  ["m05", 3, "Lead Auditor ISO 9001", "IRCA/LA9/2024/71230", "IRCA (CQI)", 895, 200],
  ["m05", 3, "Lead Auditor ISO 14001", "IRCA/LA14/2023/66105", "IRCA (CQI)", 1062, 33],
  ["m06", 1, "Ahli K3 Listrik", "KEP.1765/PNK/2023", "Kementerian Ketenagakerjaan", 1135, -40],
  ["m07", 2, "Verifikator TKDN", "TKDN/KEMENPERIN/2025/0921", "Kementerian Perindustrian", 230, 500],
  ["m08", 2, "Ahli Muda Teknik Jalan", "SKK/LPJK/2025/ATJ-0518", "LPJK Kementerian PUPR", 470, 260],
  ["m08", 1, "Ahli K3 Konstruksi", "KEP.2971/PNK/2024", "Kementerian Ketenagakerjaan", 655, 75],
  ["k16", 1, "Ahli K3 Umum", "KEP.2654/PNK/2025", "Kementerian Ketenagakerjaan", 280, 820],
  ["k16", 1, "Petugas P3K di Tempat Kerja", "P3K/DISNAKER-SULTRA/2024/118", "Disnakertrans Sulawesi Tenggara", 640, 85],
  ["k17", 0, "Brevet Analis Kimia Mineral", "BRV-AKM/SCI/2026/031", "PT Sucofindo (Persero) Diklat", 110, 620],
  ["k18", 2, "Juru Ukur Topografi Madya", "SKK/LSP-SP/2025/1123", "LSP Survei Pemetaan", 330, 400],
  ["k18", 3, "Remote Pilot Certificate (Operator Drone)", "RPC/DKPPU/2025/3307", "Ditjen Perhubungan Udara", 260, 470],
  ["m02", 1, "Ahli K3 Umum", "KEP.0712/PNK/2024", "Kementerian Ketenagakerjaan", 610, 490],
  ["m09", 0, "Brevet Analis Kimia Semen", "BRV-AKS/SCI/2024/066", "PT Sucofindo (Persero) Diklat", 690, 40],
  ["m09", 3, "Personel Laboratorium ISO/IEC 17025", "LAB17025/2025/0412", "Lembaga pelatihan terakreditasi KAN", 240, 490],
  ["m10", 2, "Juru Ukur Hidrografi", "SKK/LSP-SP/2025/0987", "LSP Survei Pemetaan", 175, 920],
  ["m11", 3, "NDT Level II Ultrasonic Testing", "ASNT/UT2/2023/4877", "ASNT (SNT-TC-1A)", 1080, 15],
  ["m11", 3, "NDT Level II Radiographic Testing", "ASNT/RT2/2025/6021", "ASNT (SNT-TC-1A)", 300, 795],
  ["m13", 0, "Brevet Draught Surveyor", "BRV-DS/SCI/2023/017", "PT Sucofindo (Persero) Diklat", 1110, -12, "MENUNGGU"],
  ["m13", 1, "Ahli K3 Umum", "KEP.3381/PNK/2025", "Kementerian Ketenagakerjaan", 200, 900],
  ["m14", 0, "Brevet Pengambilan Contoh Batubara", "BRV-SCB/SCI/2026/022", "PT Sucofindo (Persero) Diklat", 95, 635],
];

// ------------------------------------------------------------------ alat

/** [cabang, nama, kategori, merek, tipe, nomor seri, kode aset, PIC, kalibrasi terakhir (hari lalu), berikutnya (hari dari sekarang), interval, lembaga, jenis, rentang] */
const EQUIPMENT: [BranchCode, string, number, string, string, string, string, string, number, number, string, string, string, string][] = [
  ["KDI", "GNSS RTK Receiver", 0, "Trimble", "R12i", "6421R03187", "KDI-SRV-001", "k10", 353, 12, "1 Tahun", "PT Geo Instrument Service Indonesia", "Eksternal", "Horizontal 8 mm + 1 ppm"],
  ["KDI", "Total Station", 0, "Topcon", "GM-105", "GM5180442", "KDI-SRV-002", "k09", 225, 140, "1 Tahun", "PT Geo Instrument Service Indonesia", "Eksternal", "Sudut 5\", jarak 500 m"],
  ["KDI", "Drone Pemetaan (UAV)", 0, "DJI", "Matrice 350 RTK", "1ZNBK8E00C0241", "KDI-SRV-003", "k09", 370, -5, "1 Tahun", "PT Geo Instrument Service Indonesia", "Eksternal", "Kalibrasi IMU dan kamera"],
  ["KDI", "Echosounder Single Beam", 0, "Teledyne Odom", "Echotrac E20", "E20-11873", "KDI-SRV-004", "k10", 300, 65, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "0,5 sampai 200 m"],
  ["KDI", "Hydrometer Densitas Air Laut", 1, "Zeal", "ASTM 1.000-1.050", "ZH-2209-14", "KDI-DRS-001", "k06", 345, 20, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "1,000 sampai 1,050 g/mL"],
  ["KDI", "Pita Ukur Sounding 30 m", 1, "Yamayo", "Sounding Tape 30 m", "YM30-8812", "KDI-DRS-002", "k06", 165, 200, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "0 sampai 30 m"],
  ["KDI", "Timbangan Analitik", 4, "Mettler Toledo", "ME204", "C224501873", "KDI-LAB-001", "k08", 150, 33, "6 Bulan", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "0 sampai 220 g"],
  ["KDI", "Oven Pengering Contoh", 4, "Memmert", "UN110", "B518.2093", "KDI-LAB-002", "k08", 377, -12, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "30 sampai 300 °C"],
  ["KDI", "Ultrasonic Thickness Gauge", 2, "Olympus", "38DL Plus", "150228406", "KDI-NDT-001", "k14", 270, 95, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "0,08 sampai 635 mm"],
  ["KDI", "Ultrasonic Flaw Detector", 2, "Olympus", "EPOCH 650", "190341207", "KDI-NDT-002", "k14", 358, 7, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "0 sampai 13.400 mm"],
  ["KDI", "Insulation Tester", 3, "Megger", "MIT525", "101187652", "KDI-LST-001", "k11", 185, 180, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "Sampai 5 kV, 10 TΩ"],
  ["KDI", "Clamp Meter", 3, "Fluke", "376 FC", "48720391", "KDI-LST-002", "k11", 315, 50, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "AC/DC 1000 A"],
  ["KDI", "Gas Detector 4 Gas", 5, "Dräger", "X-am 2500", "ARHK-0937", "KDI-K3-001", "k03", 154, 26, "6 Bulan", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "O2, LEL, CO, H2S"],
  ["KDI", "Sound Level Meter", 5, "Rion", "NL-52", "00987213", "KDI-K3-002", "k03", 65, 300, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "25 sampai 138 dB"],
  ["MKS", "Ultrasonic Thickness Gauge", 2, "Olympus", "45MG", "171190844", "MKS-NDT-001", "m06", 350, 15, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "0,5 sampai 500 mm"],
  ["MKS", "Hammer Test Beton", 2, "Proceq", "Original Schmidt N", "SN-34-21183", "MKS-NDT-002", "m08", 255, 110, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "10 sampai 70 N/mm²"],
  ["MKS", "Insulation Tester", 3, "Kyoritsu", "3025A", "W8812201", "MKS-LST-001", "m06", 383, -18, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "Sampai 5 kV, 1 TΩ"],
  ["MKS", "Lux Meter", 5, "Lutron", "LX-1108", "Q712633", "MKS-K3-001", "m02", 125, 240, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "0 sampai 200.000 lux"],
  ["MKS", "Total Station", 0, "Sokkia", "iM-52", "SK3312079", "MKS-SRV-001", "m08", 320, 45, "1 Tahun", "PT Geo Instrument Service Indonesia", "Eksternal", "Sudut 2\", jarak 500 m"],
  ["MKS", "GNSS RTK Receiver", 0, "Topcon", "HiPer VR", "1281-21733", "MKS-SRV-002", "m10", 200, 165, "1 Tahun", "PT Geo Instrument Service Indonesia", "Eksternal", "Horizontal 5 mm + 0,5 ppm"],
  ["MKS", "Echosounder Single Beam", 0, "Hi-Target", "HD-370", "HD3709921", "MKS-SRV-003", "m10", 352, 13, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "0,3 sampai 300 m"],
  ["MKS", "Hydrometer Densitas Air Laut", 1, "Zeal", "ASTM 1.000-1.050", "ZH-2302-07", "MKS-DRS-001", "m13", 280, 85, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "1,000 sampai 1,050 g/mL"],
  ["MKS", "Timbangan Analitik", 4, "Sartorius", "Quintix 224-1S", "0039281744", "MKS-LAB-001", "m09", 170, 13, "6 Bulan", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "0 sampai 220 g"],
  ["MKS", "Blaine Air Permeability Apparatus", 4, "Matest", "E009", "E009-1192", "MKS-LAB-002", "m09", 395, -30, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "Kehalusan semen 1.000 sampai 6.000 cm²/g"],
  ["MKS", "Ultrasonic Flaw Detector", 2, "Sonatest", "Veo3", "VEO3-0458", "MKS-NDT-003", "m11", 210, 155, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "0 sampai 10.000 mm"],
  ["MKS", "Gas Detector 4 Gas", 5, "MSA", "ALTAIR 4XR", "AX4-552019", "MKS-K3-002", "m02", 170, 10, "6 Bulan", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "O2, LEL, CO, H2S"],
  ["KDI", "Spektrometer XRF Portabel", 4, "Olympus", "Vanta VMR", "810642", "KDI-LAB-003", "k17", 120, 245, "1 Tahun", "PT Kalibrasi Instrumen Nusantara", "Eksternal", "Ni, Fe, Co, Cr, Mn"],
  ["KDI", "Earth Tester", 3, "Kyoritsu", "4105A", "8102233", "KDI-LST-003", "k16", 340, 25, "1 Tahun", "Laboratorium Kalibrasi Sucofindo Cibitung", "Internal", "0 sampai 2.000 Ω"],
];

// ------------------------------------------------------------------ klien

const CLIENTS: { name: string; branch: BranchCode; contact: string; phone: string; address: string }[] = [
  { name: "PT Sultra Ferronickel Smelter", branch: "KDI", contact: "Ir. Bambang Sutrisno (Kepala Logistik)", phone: "0401-3127745", address: "Kawasan Industri Morosi, Kabupaten Konawe, Sulawesi Tenggara" },
  { name: "PT Konawe Nikel Nusantara", branch: "KDI", contact: "Hendrawan Saputra (Manajer Operasi Tambang)", phone: "0401-3195520", address: "Kecamatan Langgikima, Kabupaten Konawe Utara, Sulawesi Tenggara" },
  { name: "PT Bumi Mekongga Mineral", branch: "KDI", contact: "Andi Firman (Kepala Teknik Tambang)", phone: "0405-2321180", address: "Kecamatan Pomalaa, Kabupaten Kolaka, Sulawesi Tenggara" },
  { name: "PT Morosi Steel Industry", branch: "KDI", contact: "Liu Wenjie (Maintenance Manager)", phone: "0401-3128830", address: "Kawasan Industri Morosi, Kabupaten Konawe, Sulawesi Tenggara" },
  { name: "PT Teluk Kendari Terminal", branch: "KDI", contact: "Capt. Rusdin Halim (Kepala Operasi Pelabuhan)", phone: "0401-3181042", address: "Kawasan Pelabuhan Bungkutoko, Kota Kendari, Sulawesi Tenggara" },
  { name: "PT Kolaka Mining Resources", branch: "KDI", contact: "Sri Wahyuni (Kepala HSE)", phone: "0405-2323378", address: "Kecamatan Pomalaa, Kabupaten Kolaka, Sulawesi Tenggara" },
  { name: "PT Buton Aspal Mandiri", branch: "KDI", contact: "La Ode Hamzah (Manajer Pemasaran)", phone: "0402-2811459", address: "Kecamatan Pasarwajo, Kabupaten Buton, Sulawesi Tenggara" },
  { name: "PT Makassar Power Generation", branch: "MKS", contact: "Agus Salim (Manajer Teknik)", phone: "0411-5122870", address: "Kawasan Industri Makassar (KIMA), Kota Makassar, Sulawesi Selatan" },
  { name: "PT Celebes Cement Industri", branch: "MKS", contact: "Ir. Muh. Arsyad (Kepala Departemen SHE)", phone: "0410-2311054", address: "Kabupaten Pangkajene dan Kepulauan, Sulawesi Selatan" },
  { name: "PT Galangan Kapal Makassar", branch: "MKS", contact: "Hasanuddin (Manajer Proyek Kapal)", phone: "0411-3624418", address: "Kawasan Paotere, Kota Makassar, Sulawesi Selatan" },
  { name: "PT Sulsel Agro Lestari", branch: "MKS", contact: "Dr. Nurul Hidayah (Kepala Riset Agronomi)", phone: "0411-3712290", address: "Kabupaten Maros, Sulawesi Selatan" },
  { name: "PT Anoa Mitra Tambang", branch: "KDI", contact: "Yohanes Pasaribu (Direktur Operasi)", phone: "0401-3194467", address: "Kecamatan Motui, Kabupaten Konawe Utara, Sulawesi Tenggara" },
  { name: "PT Barru Energi Persada", branch: "MKS", contact: "Ir. Hamka Daeng Ngella (Manajer Bahan Bakar)", phone: "0427-2120385", address: "Kabupaten Barru, Sulawesi Selatan" },
  { name: "PT Pelabuhan Makassar Nusantara", branch: "MKS", contact: "Capt. Arief Budiman (Kepala Teknik Pelabuhan)", phone: "0411-3633150", address: "Kawasan Pelabuhan Soekarno-Hatta, Kota Makassar, Sulawesi Selatan" },
];

// ------------------------------------------------------------------ RAB (akun dari Master Akun)

type RabProfile = "SURVEY" | "LAB" | "INSPECTION" | "AUDIT";
/** Komposisi RAB per jenis pekerjaan: [kode akun, uraian, porsi biaya] */
const RAB: Record<RabProfile, [string, string, number][]> = {
  SURVEY: [["4151", "Upah tenaga survei", 0.24], ["4153", "Tunjangan tenaga survei", 0.05], ["4301", "Uang saku dinas lapangan", 0.05], ["4302", "Tiket dan penginapan", 0.07], ["4536", "Sewa peralatan survei", 0.14], ["4542", "Sewa kendaraan double cabin", 0.12], ["4545", "BBM kendaraan dan genset", 0.05], ["4421", "Kemitraan tenaga lokal", 0.18], ["4431", "Perlengkapan kerja dan APD", 0.04], ["4711", "ATK dan cetak laporan", 0.02], ["4731", "Rapat koordinasi dengan klien", 0.04]],
  LAB: [["4151", "Upah analis dan teknisi", 0.26], ["4153", "Tunjangan analis dan teknisi", 0.06], ["4301", "Uang saku dinas lapangan", 0.04], ["4302", "Tiket dan penginapan", 0.05], ["4411", "Bahan kimia dan bahan habis pakai", 0.14], ["4422", "Uji pembanding laboratorium ekstern", 0.12], ["4536", "Sewa peralatan preparasi", 0.06], ["4542", "Sewa kendaraan operasional", 0.1], ["4545", "BBM kendaraan", 0.04], ["4431", "Perlengkapan kerja dan APD", 0.07], ["4711", "ATK dan cetak sertifikat", 0.02], ["4731", "Rapat koordinasi dengan klien", 0.04]],
  INSPECTION: [["4151", "Upah inspektur", 0.3], ["4153", "Tunjangan inspektur", 0.07], ["4301", "Uang saku dinas lapangan", 0.06], ["4302", "Tiket dan penginapan", 0.1], ["4536", "Sewa peralatan uji", 0.08], ["4542", "Sewa kendaraan operasional", 0.12], ["4545", "BBM kendaraan", 0.04], ["4421", "Kemitraan tenaga ahli", 0.12], ["4431", "Perlengkapan kerja dan APD", 0.05], ["4711", "ATK dan cetak laporan", 0.02], ["4731", "Rapat koordinasi dengan klien", 0.04]],
  AUDIT: [["4151", "Upah auditor", 0.34], ["4153", "Tunjangan auditor", 0.08], ["4301", "Uang saku dinas", 0.08], ["4302", "Tiket dan penginapan auditor", 0.22], ["4421", "Auditor mitra (technical expert)", 0.1], ["4542", "Sewa kendaraan", 0.06], ["4545", "BBM kendaraan", 0.02], ["4711", "ATK dan cetak sertifikat", 0.03], ["4731", "Rapat pembukaan dan penutupan audit", 0.07]],
};

// ------------------------------------------------------------------ project

type Term = [number, "PLANNED" | "INVOICED" | "PAID" | "OVERDUE"];
type Risk = { title: string; impact: "LOW" | "MEDIUM" | "HIGH"; type?: "ISSUE" | "RISK"; likelihood?: "LOW" | "MEDIUM" | "HIGH"; category: string; due: number };
type HseEvent = { monthsAgo: number; field: "nearMiss" | "firstAid" | "medicalTreatment" | "lostTimeInjury" | "propertyDamage"; n: number };

type Scenario = {
  no: string;
  branch: BranchCode;
  cat: keyof typeof PROJECT_CATEGORIES;
  name: string;
  client: string;
  location: string;
  province: string;
  lat: number;
  lng: number;
  pic: string;
  value: number;
  startDaysAgo: number;
  durationDays: number;
  actual: number;
  staleDays: number;
  rab: RabProfile | null;
  rabRatio: number;
  costFactor: number;
  delayCost?: [number, string];
  extraCost?: [number, string];
  overdueDays?: number;
  terms: Term[];
  status?: "ONGOING" | "COMPLETED";
  team: [string, string][];
  scopes: string[];
  packages?: [string, string, number[]][];
  risks?: Risk[];
  crew: number;
  events?: HseEvent[];
  lti?: string;
};

const PROJECTS: Scenario[] = [
  {
    no: "KDI-MIN-2026-001", branch: "KDI", cat: "MIN",
    name: "Draught Survey Pengapalan Bijih Nikel Jetty Morosi Tahun 2026",
    client: "PT Sultra Ferronickel Smelter", location: "Jetty Morosi, Kabupaten Konawe", province: "Sulawesi Tenggara", lat: -3.88, lng: 122.39,
    pic: "Rahmat Hidayat", value: 4_180_000_000, startDaysAgo: 300, durationDays: 365, actual: 88, staleDays: 3,
    rab: "SURVEY", rabRatio: 0.74, costFactor: 1.02,
    terms: [[0.25, "PAID"], [0.25, "PAID"], [0.25, "INVOICED"], [0.25, "PLANNED"]],
    team: [["k06", "Draught Surveyor Kepala"], ["k12", "Teknisi Sampling"], ["k07", "Inspektur Tambang"]],
    scopes: ["Pengapalan triwulan I", "Pengapalan triwulan II", "Pengapalan triwulan III", "Pengapalan triwulan IV", "Laporan rekapitulasi tahunan"],
    risks: [
      { title: "Antrean kapal di jetty saat cuaca buruk menunda jadwal survei", impact: "MEDIUM", type: "RISK", likelihood: "HIGH", category: "ALAM", due: 15 },
      { title: "Hydrometer densitas air laut segera jatuh tempo kalibrasi", impact: "LOW", type: "RISK", likelihood: "MEDIUM", category: "TEKNIS", due: 18 },
    ],
    crew: 8, events: [{ monthsAgo: 1, field: "nearMiss", n: 2 }, { monthsAgo: 3, field: "firstAid", n: 1 }],
  },
  {
    no: "KDI-MIN-2026-004", branch: "KDI", cat: "MIN",
    name: "Pengambilan dan Preparasi Contoh Bijih Nikel IUP Konawe Utara",
    client: "PT Konawe Nikel Nusantara", location: "Langgikima, Kabupaten Konawe Utara", province: "Sulawesi Tenggara", lat: -3.42, lng: 122.18,
    pic: "Rahmat Hidayat", value: 2_650_000_000, startDaysAgo: 150, durationDays: 210, actual: 66, staleDays: 6,
    rab: "LAB", rabRatio: 0.78, costFactor: 1.06, overdueDays: 34,
    terms: [[0.3, "PAID"], [0.3, "OVERDUE"], [0.4, "PLANNED"]],
    team: [["k07", "Ketua Tim"], ["k12", "Teknisi Sampling"], ["k08", "Analis Laboratorium"]],
    scopes: ["Mobilisasi dan pemasangan fasilitas preparasi", "Pengambilan contoh di front tambang", "Preparasi contoh", "Analisis kadar Ni, Fe, dan kadar air", "Laporan dan sertifikat analisis"],
    risks: [
      { title: "Jalan hauling ke pit 3 rusak setelah hujan, pengambilan contoh tertunda", impact: "HIGH", category: "ALAM", due: -5 },
      { title: "Invoice termin 2 belum dibayar, klien menunggu verifikasi internal", impact: "MEDIUM", category: "KEUANGAN", due: -2 },
    ],
    crew: 10, events: [{ monthsAgo: 2, field: "medicalTreatment", n: 1 }, { monthsAgo: 1, field: "nearMiss", n: 3 }],
  },
  {
    no: "KDI-TIN-2026-007", branch: "KDI", cat: "TIN",
    name: "Riksa Uji Pesawat Angkat Angkut dan Bejana Tekan Area Smelter",
    client: "PT Morosi Steel Industry", location: "Kawasan Industri Morosi, Kabupaten Konawe", province: "Sulawesi Tenggara", lat: -3.86, lng: 122.4,
    pic: "Nur Aisyah Lamba", value: 875_000_000, startDaysAgo: 75, durationDays: 120, actual: 62, staleDays: 4,
    rab: "INSPECTION", rabRatio: 0.7, costFactor: 1.0,
    terms: [[0.3, "PAID"], [0.7, "PLANNED"]],
    team: [["k11", "Ahli K3 Pesawat Angkat Angkut"], ["k14", "Inspektur NDT"]],
    scopes: ["Inventarisasi dan verifikasi dokumen alat", "Riksa uji overhead crane (24 unit)", "Riksa uji forklift dan mobile crane", "Riksa uji bejana tekan dan boiler", "Penerbitan laporan dan surat keterangan"],
    risks: [
      { title: "Overhead crane hanya dapat diuji saat jadwal shutdown smelter", impact: "HIGH", category: "KLIEN", due: -7 },
      { title: "Bekerja di ketinggian pada girder crane", impact: "HIGH", type: "RISK", likelihood: "HIGH", category: "HSE", due: 5 },
    ],
    crew: 6, events: [{ monthsAgo: 1, field: "nearMiss", n: 1 }],
  },
  {
    no: "KDI-PIK-2026-009", branch: "KDI", cat: "PIK",
    name: "Survei Topografi dan Pemetaan UAV Rencana Perluasan IUP Blok Tambea",
    client: "PT Bumi Mekongga Mineral", location: "Pomalaa, Kabupaten Kolaka", province: "Sulawesi Tenggara", lat: -4.18, lng: 121.62,
    pic: "Nur Aisyah Lamba", value: 1_480_000_000, startDaysAgo: 110, durationDays: 160, actual: 72, staleDays: 2,
    rab: "SURVEY", rabRatio: 0.75, costFactor: 0.96,
    terms: [[0.3, "PAID"], [0.3, "INVOICED"], [0.4, "PLANNED"]],
    team: [["k10", "Ketua Tim Survei"], ["k09", "Surveyor dan Pilot Drone"]],
    scopes: ["Pemasangan titik kontrol (BM dan CP)", "Akuisisi foto udara UAV", "Pengukuran situasi terestris", "Pengolahan data, DEM, dan ortofoto", "Peta topografi dan laporan akhir"],
    packages: [
      ["Titik kontrol dan akuisisi UAV", "012/SPK-BMM/VIII/2026", [0, 1]],
      ["Pengukuran terestris", "027/SPK-BMM/IX/2026", [2]],
      ["Pengolahan data dan pelaporan", "041/SPK-BMM/X/2026", [3, 4]],
    ],
    risks: [{ title: "Tutupan vegetasi lebat mengurangi akurasi model permukaan", impact: "MEDIUM", type: "RISK", likelihood: "MEDIUM", category: "TEKNIS", due: 20 }],
    crew: 9, events: [{ monthsAgo: 2, field: "firstAid", n: 1 }],
  },
  {
    no: "KDI-PIK-2026-012", branch: "KDI", cat: "PIK",
    name: "Survei Batimetri dan Pasang Surut Alur Pelayaran Terminal Bungkutoko",
    client: "PT Teluk Kendari Terminal", location: "Teluk Kendari, Kota Kendari", province: "Sulawesi Tenggara", lat: -3.98, lng: 122.62,
    pic: "Nur Aisyah Lamba", value: 1_120_000_000, startDaysAgo: 40, durationDays: 100, actual: 30, staleDays: 5,
    rab: "SURVEY", rabRatio: 0.76, costFactor: 0.98,
    terms: [[0.2, "PAID"], [0.4, "PLANNED"], [0.4, "PLANNED"]],
    team: [["k10", "Ketua Tim Survei"], ["k09", "Surveyor Hidrografi"]],
    scopes: ["Mobilisasi kapal survei", "Pengamatan pasang surut 30 hari", "Akuisisi data batimetri", "Pengolahan data dan peta batimetri", "Laporan akhir"],
    risks: [{ title: "Gelombang tinggi musim barat (Desember sampai Februari)", impact: "MEDIUM", type: "RISK", likelihood: "HIGH", category: "ALAM", due: 25 }],
    crew: 7,
  },
  {
    no: "KDI-TIN-2026-010", branch: "KDI", cat: "TIN",
    name: "Verifikasi Kemajuan Fisik Pembangunan Smelter Line 3",
    client: "PT Konawe Nikel Nusantara", location: "Langgikima, Kabupaten Konawe Utara", province: "Sulawesi Tenggara", lat: -3.44, lng: 122.2,
    pic: "Nur Aisyah Lamba", value: 1_950_000_000, startDaysAgo: 210, durationDays: 330, actual: 63, staleDays: 7,
    rab: "INSPECTION", rabRatio: 0.72, costFactor: 1.17, extraCost: [48_000_000, "Kunjungan verifikasi tambahan atas permintaan klien (di luar kontrak)"],
    terms: [[0.25, "PAID"], [0.25, "PAID"], [0.25, "PLANNED"], [0.25, "PLANNED"]],
    team: [["k14", "Inspektur Mekanikal"], ["k11", "Inspektur Elektrikal"]],
    scopes: ["Verifikasi rencana induk dan kurva S kontraktor", "Verifikasi bulanan pekerjaan sipil", "Verifikasi bulanan mekanikal dan elektrikal", "Verifikasi commissioning", "Laporan akhir verifikasi"],
    risks: [{ title: "Data progres kontraktor EPC sering terlambat diserahkan", impact: "MEDIUM", category: "KLIEN", due: -4 }],
    crew: 5, events: [{ monthsAgo: 1, field: "nearMiss", n: 1 }],
  },
  {
    no: "KDI-SCE-2026-003", branch: "KDI", cat: "SCE",
    name: "Audit SMK3 dan SMKP Minerba Tambang Nikel Pomalaa",
    client: "PT Kolaka Mining Resources", location: "Pomalaa, Kabupaten Kolaka", province: "Sulawesi Tenggara", lat: -4.2, lng: 121.65,
    pic: "Rahmat Hidayat", value: 385_000_000, startDaysAgo: 160, durationDays: 110, actual: 100, staleDays: 50,
    rab: "AUDIT", rabRatio: 0.62, costFactor: 1.0,
    terms: [[0.5, "PAID"], [0.5, "PAID"]], status: "COMPLETED",
    team: [["k13", "Lead Auditor"], ["k03", "Auditor"]],
    scopes: ["Kick-off dan tinjauan dokumen", "Audit lapangan SMK3", "Audit lapangan SMKP", "Laporan dan rekomendasi"],
    crew: 3,
  },
  {
    no: "KDI-LAB-2025-018", branch: "KDI", cat: "LAB",
    name: "Kalibrasi Alat Ukur Laboratorium QC Smelter",
    client: "PT Sultra Ferronickel Smelter", location: "Kawasan Industri Morosi, Kabupaten Konawe", province: "Sulawesi Tenggara", lat: -3.88, lng: 122.38,
    pic: "Rahmat Hidayat", value: 245_000_000, startDaysAgo: 420, durationDays: 75, actual: 100, staleDays: 340,
    rab: "LAB", rabRatio: 0.66, costFactor: 1.0,
    terms: [[0.5, "PAID"], [0.5, "PAID"]], status: "COMPLETED",
    team: [["k08", "Analis Kalibrasi"]],
    scopes: ["Inventarisasi alat", "Kalibrasi di tempat", "Penerbitan sertifikat kalibrasi"],
    crew: 2,
  },
  {
    no: "KDI-MIN-2025-011", branch: "KDI", cat: "MIN",
    name: "Inspeksi Kuantitas dan Kualitas Aspal Buton untuk Pengapalan",
    client: "PT Buton Aspal Mandiri", location: "Pasarwajo, Kabupaten Buton", province: "Sulawesi Tenggara", lat: -5.5, lng: 122.85,
    pic: "Rahmat Hidayat", value: 690_000_000, startDaysAgo: 520, durationDays: 180, actual: 100, staleDays: 345,
    rab: "SURVEY", rabRatio: 0.7, costFactor: 1.0,
    terms: [[0.4, "PAID"], [0.6, "PAID"]], status: "COMPLETED",
    team: [["k06", "Draught Surveyor"], ["k07", "Inspektur Tambang"]],
    scopes: ["Mobilisasi", "Pengukuran stockpile", "Draught survey dan sampling", "Laporan dan sertifikat"],
    crew: 4,
  },
  {
    no: "MKS-AEB-2026-005", branch: "MKS", cat: "AEB",
    name: "Inspeksi Teknis Instalasi PLTS Atap Kawasan Industri",
    client: "PT Makassar Power Generation", location: "Kawasan Industri Makassar (KIMA)", province: "Sulawesi Selatan", lat: -5.1, lng: 119.5,
    pic: "Muhammad Fadli", value: 690_000_000, startDaysAgo: 50, durationDays: 120, actual: 38, staleDays: 3,
    rab: "INSPECTION", rabRatio: 0.7, costFactor: 0.97,
    terms: [[0.3, "PAID"], [0.4, "PLANNED"], [0.3, "PLANNED"]],
    team: [["m06", "Inspektur Elektrikal"], ["m08", "Inspektur Struktur"]],
    scopes: ["Verifikasi desain dan dokumen", "Inspeksi instalasi modul dan inverter", "Pengujian proteksi dan pentanahan", "Laporan dan rekomendasi"],
    crew: 5, events: [{ monthsAgo: 1, field: "nearMiss", n: 1 }],
  },
  {
    no: "MKS-SCE-2026-006", branch: "MKS", cat: "SCE",
    name: "Sertifikasi ISO 45001 dan ISO 14001 Pabrik Semen",
    client: "PT Celebes Cement Industri", location: "Kabupaten Pangkajene dan Kepulauan", province: "Sulawesi Selatan", lat: -4.82, lng: 119.55,
    pic: "Muhammad Fadli", value: 540_000_000, startDaysAgo: 120, durationDays: 150, actual: 84, staleDays: 4,
    rab: "AUDIT", rabRatio: 0.6, costFactor: 1.12, overdueDays: 18,
    terms: [[0.4, "PAID"], [0.3, "OVERDUE"], [0.3, "PLANNED"]],
    team: [["m05", "Lead Auditor"], ["m02", "Auditor"]],
    scopes: ["Tinjauan dokumen", "Audit tahap 1", "Audit tahap 2", "Keputusan sertifikasi", "Penerbitan sertifikat"],
    risks: [{ title: "Temuan mayor pada pengelolaan limbah B3 harus ditutup sebelum keputusan sertifikasi", impact: "MEDIUM", category: "KLIEN", due: 10 }],
    crew: 3,
  },
  {
    no: "MKS-PIK-2026-008", branch: "MKS", cat: "PIK",
    name: "Verifikasi TKDN Kapal Patroli 28 Meter",
    client: "PT Galangan Kapal Makassar", location: "Paotere, Kota Makassar", province: "Sulawesi Selatan", lat: -5.11, lng: 119.42,
    pic: "Muhammad Fadli", value: 760_000_000, startDaysAgo: 85, durationDays: 140, actual: 52, staleDays: 21,
    rab: null, rabRatio: 0, costFactor: 1,
    terms: [],
    team: [["m07", "Verifikator TKDN"]],
    scopes: ["Pengumpulan data BOM", "Verifikasi lapangan di galangan", "Perhitungan nilai TKDN", "Laporan verifikasi"],
    risks: [{ title: "Dokumen asal barang mesin utama belum diserahkan galangan", impact: "MEDIUM", category: "KLIEN", due: -10 }],
    crew: 2,
  },
  {
    no: "MKS-TIN-2026-011", branch: "MKS", cat: "TIN",
    name: "Pengawasan Mutu Konstruksi Dermaga Curah Kering",
    client: "PT Celebes Cement Industri", location: "Biringkassi, Kabupaten Pangkajene dan Kepulauan", province: "Sulawesi Selatan", lat: -4.78, lng: 119.48,
    pic: "Muhammad Fadli", value: 2_340_000_000, startDaysAgo: 25, durationDays: 240, actual: 5, staleDays: 4,
    rab: "INSPECTION", rabRatio: 0.78, costFactor: 1.0,
    terms: [[0.15, "PAID"], [0.35, "PLANNED"], [0.5, "PLANNED"]],
    team: [["m08", "Inspektur Konstruksi"], ["m06", "Inspektur Mutu"]],
    scopes: ["Pengujian material", "Pengawasan pemancangan tiang", "Pengawasan struktur dermaga", "Laporan mutu bulanan"],
    risks: [{ title: "Pasokan tiang pancang dari pabrikan berpotensi terlambat", impact: "HIGH", type: "RISK", likelihood: "MEDIUM", category: "KLIEN", due: 30 }],
    crew: 6,
  },
  {
    no: "MKS-LAB-2025-014", branch: "MKS", cat: "LAB",
    name: "Analisis Mutu Pupuk dan Kesuburan Tanah Kebun Percobaan",
    client: "PT Sulsel Agro Lestari", location: "Kabupaten Maros", province: "Sulawesi Selatan", lat: -4.99, lng: 119.57,
    pic: "Muhammad Fadli", value: 180_000_000, startDaysAgo: 400, durationDays: 90, actual: 100, staleDays: 310,
    rab: "LAB", rabRatio: 0.68, costFactor: 1.0,
    terms: [[1, "PAID"]], status: "COMPLETED",
    team: [["m05", "Koordinator Pengujian"]],
    scopes: ["Pengambilan contoh tanah dan pupuk", "Analisis laboratorium", "Laporan hasil uji"],
    crew: 2,
  },
  {
    no: "KDI-SCE-2026-014", branch: "KDI", cat: "SCE",
    name: "Audit Sertifikasi SMK3 Kontraktor Jasa Pertambangan",
    client: "PT Anoa Mitra Tambang", location: "Motui, Kabupaten Konawe Utara", province: "Sulawesi Tenggara", lat: -3.6, lng: 122.33,
    pic: "Rahmat Hidayat", value: 420_000_000, startDaysAgo: 30, durationDays: 90, actual: 28, staleDays: 3,
    rab: "AUDIT", rabRatio: 0.6, costFactor: 1.0,
    terms: [[0.4, "PAID"], [0.6, "PLANNED"]],
    team: [["k13", "Lead Auditor"], ["k16", "Auditor"]],
    scopes: ["Tinjauan dokumen SMK3", "Audit lapangan", "Laporan dan rekomendasi"],
    crew: 3,
  },
  {
    no: "KDI-AEB-2026-015", branch: "KDI", cat: "AEB",
    name: "Inspeksi Teknis Berkala PLTU Captive Smelter 2x50 MW",
    client: "PT Morosi Steel Industry", location: "Kawasan Industri Morosi, Kabupaten Konawe", province: "Sulawesi Tenggara", lat: -3.87, lng: 122.41,
    pic: "Nur Aisyah Lamba", value: 1_380_000_000, startDaysAgo: 60, durationDays: 150, actual: 41, staleDays: 4,
    rab: "INSPECTION", rabRatio: 0.71, costFactor: 1.03,
    terms: [[0.3, "PAID"], [0.4, "PLANNED"], [0.3, "PLANNED"]],
    team: [["k14", "Inspektur NDT"], ["k11", "Inspektur Elektrikal"], ["k16", "Inspektur K3"]],
    scopes: ["Pemeriksaan dokumen dan riwayat operasi", "Inspeksi boiler dan pipa tekanan tinggi", "Inspeksi turbin dan generator", "Pengujian sistem kelistrikan", "Laporan kelaikan operasi"],
    risks: [{ title: "Jadwal inspeksi boiler bergantung pada outage unit 2", impact: "MEDIUM", type: "RISK", likelihood: "MEDIUM", category: "KLIEN", due: 14 }],
    crew: 7, events: [{ monthsAgo: 1, field: "firstAid", n: 1 }],
  },
  {
    no: "MKS-MIN-2026-013", branch: "MKS", cat: "MIN",
    name: "Draught Survey dan Sampling Batubara Pelabuhan Garongkong",
    client: "PT Barru Energi Persada", location: "Pelabuhan Garongkong, Kabupaten Barru", province: "Sulawesi Selatan", lat: -4.42, lng: 119.6,
    pic: "Muhammad Fadli", value: 1_650_000_000, startDaysAgo: 180, durationDays: 365, actual: 46, staleDays: 2,
    rab: "SURVEY", rabRatio: 0.73, costFactor: 1.01,
    terms: [[0.25, "PAID"], [0.25, "INVOICED"], [0.25, "PLANNED"], [0.25, "PLANNED"]],
    team: [["m13", "Draught Surveyor Kepala"], ["m14", "Teknisi Sampling"]],
    scopes: ["Pembongkaran triwulan I", "Pembongkaran triwulan II", "Pembongkaran triwulan III", "Pembongkaran triwulan IV", "Laporan rekapitulasi tahunan"],
    risks: [{ title: "Kapal tongkang tiba bersamaan sehingga tim harus dibagi", impact: "MEDIUM", type: "RISK", likelihood: "MEDIUM", category: "SDM", due: 12 }],
    crew: 5, events: [{ monthsAgo: 2, field: "nearMiss", n: 1 }],
  },
  {
    no: "MKS-PIK-2026-015", branch: "MKS", cat: "PIK",
    name: "Survei Hidrografi Rencana Pengerukan Kolam Pelabuhan",
    client: "PT Pelabuhan Makassar Nusantara", location: "Pelabuhan Soekarno-Hatta, Kota Makassar", province: "Sulawesi Selatan", lat: -5.12, lng: 119.4,
    pic: "Muhammad Fadli", value: 870_000_000, startDaysAgo: 35, durationDays: 90, actual: 33, staleDays: 3,
    rab: "SURVEY", rabRatio: 0.74, costFactor: 0.99,
    terms: [[0.3, "PAID"], [0.7, "PLANNED"]],
    team: [["m10", "Surveyor Hidrografi"], ["m08", "Surveyor Pendamping"]],
    scopes: ["Mobilisasi kapal dan alat", "Pengamatan pasang surut", "Akuisisi batimetri", "Perhitungan volume keruk dan laporan"],
    crew: 5,
  },
  {
    no: "MKS-LAB-2026-016", branch: "MKS", cat: "LAB",
    name: "Pengujian Mutu Semen dan Klinker Triwulanan",
    client: "PT Celebes Cement Industri", location: "Kabupaten Pangkajene dan Kepulauan", province: "Sulawesi Selatan", lat: -4.83, lng: 119.56,
    pic: "Muhammad Fadli", value: 315_000_000, startDaysAgo: 250, durationDays: 365, actual: 70, staleDays: 6,
    rab: "LAB", rabRatio: 0.67, costFactor: 1.0,
    terms: [[0.25, "PAID"], [0.25, "PAID"], [0.25, "PAID"], [0.25, "PLANNED"]],
    team: [["m09", "Analis Laboratorium"]],
    scopes: ["Pengujian triwulan I", "Pengujian triwulan II", "Pengujian triwulan III", "Pengujian triwulan IV"],
    crew: 2,
  },
];

export const SAMPLE_PROJECT_COUNT = PROJECTS.length;
/** langkah 0 = data dasar, 1..N = project, N+1 = SDM, biaya, dan kalibrasi */
export const SAMPLE_TOTAL_STEPS = PROJECTS.length + 2;

/* eslint-disable @typescript-eslint/no-explicit-any -- pengisian data contoh di dalam transaksi interaktif */
type Tx = any;

async function branchIds() {
  const rows = await prisma.branch.findMany({ select: { id: true, code: true } });
  return Object.fromEntries(rows.map((r) => [r.code, r.id])) as Record<BranchCode, string>;
}
async function employeeIds() {
  const rows = await prisma.employee.findMany({ where: { employeeId: { in: EMPLOYEES.map((e) => e.npp) } }, select: { id: true, employeeId: true } });
  const byNpp = new Map(rows.map((r) => [r.employeeId, r.id]));
  return Object.fromEntries(EMPLOYEES.map((e) => [e.key, byNpp.get(e.npp) as string])) as Record<string, string>;
}

// ------------------------------------------------------------------ langkah 0: hapus data lama, isi data dasar

async function wipeAndBase(actorId: string, password: string) {
  // data operasional (anak-anaknya ikut terhapus); akun aktif, pengaturan, Master Akun, dan template email tetap
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Project", "Employee", "Equipment", "Certificate", "Client", "CostDocument", "TrainingRequest", "TrainingBudget", "Supervisor", "Notification", "EmailLog", "AuditLog", "HrReminderLog", "MailingLog", "ProjectCategory", "PersonnelCertificationCategory", "EquipmentCategory", "Category", "Department" CASCADE`
  );
  await prisma.user.deleteMany({ where: { id: { not: actorId } } });
  await prisma.user.update({ where: { id: actorId }, data: { branchId: null } });
  await prisma.branch.deleteMany({});
  clearBranchCache();
  await ensureCoaMaster();

  await prisma.branch.createMany({ data: BRANCHES.map((b) => ({ code: b.code, name: b.name, address: b.address })) });
  const br = await branchIds();
  const hash = await hashPassword(password);
  await prisma.user.createMany({ data: USERS.map((u) => ({ name: u.name, email: email(u.name), password: hash, role: u.role, branchId: u.branch ? br[u.branch] : null })) });
  await prisma.supervisor.createMany({ data: SUPERVISORS.map((s) => ({ name: s.name, email: email(s.name), position: s.position, branchId: s.branch ? br[s.branch] : null })) });
  await prisma.department.createMany({ data: DEPARTMENTS.map((name) => ({ name })) });
  await prisma.projectCategory.createMany({ data: Object.values(PROJECT_CATEGORIES).map((name) => ({ name })) });
  await prisma.personnelCertificationCategory.createMany({ data: CERT_CATEGORIES.map((name) => ({ name })) });
  await prisma.equipmentCategory.createMany({ data: EQUIPMENT_CATEGORIES.map((name) => ({ name })) });
  await prisma.client.createMany({
    data: CLIENTS.map((c) => ({ name: c.name, contactPerson: c.contact, phone: c.phone, address: c.address, email: `${c.name.toLowerCase().replace(/^pt /, "").replace(/[^a-z]+/g, "")}@${MAIL}`, branchId: br[c.branch] })),
  });

  const today = getJakartaToday().getTime();
  const depts = new Map((await prisma.department.findMany()).map((d) => [d.name, d.id]));
  await prisma.employee.createMany({
    data: EMPLOYEES.map((e, i) => ({
      name: e.name,
      employeeId: e.npp,
      position: e.level ? `${e.position} ${e.level}` : e.position,
      jobLevel: e.level ?? null,
      departmentId: depts.get(e.dept) ?? null,
      email: email(e.name),
      employeeType: e.type,
      field: e.field,
      workUnit: BRANCHES.find((b) => b.code === e.branch)!.name,
      workLocation: e.branch === "KDI" ? "Kendari" : "Makassar",
      structuralRole: e.role ?? null,
      lsCompany: e.ls ?? null,
      gender: e.gender,
      education: e.education,
      major: e.major,
      phone: `0812${String(41_000_000 + i * 73_911).slice(0, 8)}`,
      joinDate: day(today - e.joinedDaysAgo * DAY),
      branchId: br[e.branch],
    })),
  });
  const emp = await employeeIds();

  const certCats = await prisma.personnelCertificationCategory.findMany();
  const catId = (i: number) => certCats.find((c) => c.name === CERT_CATEGORIES[i])!.id;
  await prisma.personnelCertification.createMany({
    data: CERTS.map(([k, cat, name, number, issuer, issued, expires, renewal]) => ({
      employeeId: emp[k],
      categoryId: catId(cat),
      certificationName: name,
      certificationNumber: number,
      issuingBody: issuer,
      issueDate: day(today - issued * DAY),
      validFrom: day(today - issued * DAY),
      expiryDate: expires === null ? null : day(today + expires * DAY),
      isLifetime: expires === null,
      trainingType: cat === 0 ? "Brevet" : "Sertifikasi kompetensi",
      renewalStatus: renewal ?? null,
      renewalNote: renewal === "MENUNGGU" ? "Menunggu jadwal uji ulang dari lembaga penerbit." : null,
    })),
  });

  const eqCats = await prisma.equipmentCategory.findMany();
  const eqCat = (i: number) => eqCats.find((c) => c.name === EQUIPMENT_CATEGORIES[i])!.id;
  await prisma.equipment.createMany({
    data: EQUIPMENT.map(([b, name, cat, brand, model, serial, asset, pic, last, next, interval, by, type, range], i) => ({
      name, brand, model, serialNumber: serial, assetNumber: asset, categoryId: eqCat(cat), picId: emp[pic],
      lastCalibrationDate: day(today - last * DAY), nextCalibrationDate: day(today + next * DAY),
      calibrationInterval: interval, calibratedBy: by, calibrationType: type, measurementRange: range,
      calibrationNumber: `${type === "Internal" ? "SCI-CAL" : "EXT-CAL"}/${new Date(today - last * DAY).getUTCFullYear()}/${String(1200 + i * 37).padStart(5, "0")}`,
      condition: "Baik", usageStatus: "Terpakai", ownerUnit: BRANCHES.find((x) => x.code === b)!.name, color: i % 3 === 0 ? "Kuning" : i % 3 === 1 ? "Hitam" : "Abu-abu",
      branchId: br[b],
    })),
  });

  const year = new Date(today).getUTCFullYear();
  await prisma.trainingBudget.createMany({
    data: [
      { year, branchId: br.KDI, amount: 110_000_000, targetBrevet: 8, targetTraining: 4, notes: "Prioritas: brevet K3 dan perpanjangan sertifikasi lapangan" },
      { year, branchId: br.MKS, amount: 85_000_000, targetBrevet: 6, targetTraining: 3, notes: "Prioritas: lead auditor dan NDT" },
    ],
  });
  await prisma.appSettings.upsert({ where: { id: "default" }, update: { sampleDataLoadedAt: null }, create: { id: "default" } });
}

// ------------------------------------------------------------------ langkah 1..N: satu project

/** Bagian waktu ketika kurva S standar mencapai porsi pekerjaan tertentu. */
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

async function splitIntoPackages(tx: Tx, pid: string, sc: Scenario, actor: string) {
  const ms = await tx.projectMilestone.findMany({ where: { projectId: pid }, orderBy: { sequence: "asc" } });
  const groups = sc.packages!.map(([name, no, idx], i) => {
    const mine = idx.map((k) => ms[k]).filter(Boolean);
    const weight = mine.reduce((a: number, m: any) => a + Number(m.weight), 0);
    const start = Math.min(...mine.map((m: any) => (m.plannedStartDate ?? m.plannedDate).getTime()));
    const end = Math.max(...mine.map((m: any) => m.plannedDate.getTime()));
    return { name, no, i, mine, weight, start, end, done: mine.every((m: any) => m.status === "DONE") };
  });
  const pkgs: { id: string; share: number; start: number; end: number }[] = [];
  for (const g of groups) {
    const p = await tx.projectPackage.create({
      data: {
        projectId: pid, sequence: g.i + 1, name: g.name, docType: "SPK", docNumber: g.no, issueDate: new Date(g.start - 7 * DAY),
        value: Math.round((sc.value * g.weight) / 100), startDate: new Date(g.start), endDate: new Date(g.end),
        status: g.done ? "COMPLETED" : "ONGOING",
        actualEndDate: g.done ? new Date(Math.max(...g.mine.map((m: any) => (m.actualDate ?? m.plannedDate).getTime()))) : null,
        createdBy: actor,
      },
    });
    pkgs.push({ id: p.id, share: g.weight / 100, start: g.start, end: g.end });
    await tx.projectMilestone.updateMany({ where: { id: { in: g.mine.map((m: any) => m.id) } }, data: { packageId: p.id } });
  }
  const terms = await tx.projectTerm.findMany({ where: { projectId: pid }, orderBy: { sequence: "asc" }, select: { id: true, amount: true } });
  const total = terms.reduce((a: number, t: any) => a + Number(t.amount), 0) || 1;
  let cum = 0;
  for (const t of terms) {
    cum += Number(t.amount) / total;
    let acc = 0;
    const pkg = pkgs.find((p) => (acc += p.share) >= cum - 1e-6) ?? pkgs[pkgs.length - 1];
    await tx.projectTerm.update({ where: { id: t.id }, data: { packageId: pkg.id } });
  }
  const costs = await tx.projectExpense.findMany({ where: { projectId: pid }, select: { id: true, expenseDate: true } });
  const costsOf = new Map<string, string[]>();
  for (const c of costs) {
    const t = c.expenseDate.getTime();
    const pkg = pkgs.find((p) => t >= p.start && t <= p.end) ?? [...pkgs].sort((a, b) => Math.abs(t - (a.start + a.end) / 2) - Math.abs(t - (b.start + b.end) / 2))[0];
    costsOf.set(pkg.id, [...(costsOf.get(pkg.id) ?? []), c.id]);
  }
  for (const p of pkgs) if (costsOf.get(p.id)?.length) await tx.projectExpense.updateMany({ where: { id: { in: costsOf.get(p.id) } }, data: { packageId: p.id } });
  const lines = await tx.projectBudgetItem.findMany({ where: { projectId: pid } });
  if (lines.length) {
    await tx.projectBudgetItem.deleteMany({ where: { projectId: pid } });
    await tx.projectBudgetItem.createMany({ data: lines.flatMap((l: any) => pkgs.map((p) => ({ projectId: pid, packageId: p.id, category: l.category, description: l.description, accountCode: l.accountCode, amount: Math.round(Number(l.amount) * p.share) }))) });
  }
  await tx.project.update({ where: { id: pid }, data: { usePackages: true } });
}

async function createProject(tx: Tx, sc: Scenario, ctx: { today: number; actor: string; emp: Record<string, string>; branchId: string; categoryId: string; coa: Map<string, { name: string; section: string; sectionName: string }>; picEmail: string }) {
  const { today, actor, emp } = ctx;
  const start = today - sc.startDaysAgo * DAY;
  const end = start + sc.durationDays * DAY;
  const completed = sc.status === "COMPLETED";
  const budget = sc.rab ? round(sc.value * sc.rabRatio) : 0;
  const contingency = sc.rab ? round(sc.value * 0.005) : 0;
  const projectCost = budget - contingency;
  const marginPct = sc.rab ? Math.round(((sc.value - budget) / sc.value) * 10000) / 100 : null;

  const project = await tx.project.create({
    data: {
      projectNumber: sc.no, projectName: sc.name, categoryId: ctx.categoryId, clientName: sc.client,
      pic: sc.pic, picEmail: ctx.picEmail, contractValue: sc.value, startDate: day(start), targetEndDate: day(end),
      actualEndDate: completed ? day(end - 5 * DAY) : null, status: sc.status ?? "ONGOING",
      description: `Lokasi pekerjaan: ${sc.location}, ${sc.province}.`, targetMarginPct: marginPct,
      province: sc.province, latitude: sc.lat, longitude: sc.lng, branchId: ctx.branchId,
      division: /morosi|morowali/i.test(`${sc.client} ${sc.location}`) ? "MRW" : /-(MIN|PIK)-/.test(sc.no) ? "BIP" : "BITU",
    },
  });
  const pid = project.id;

  // progres mengikuti kurva S sampai laporan terakhir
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

  const weights = sc.scopes.map((_, i, a) => (i === a.length - 1 ? 100 - Math.floor(100 / a.length) * (a.length - 1) : Math.floor(100 / a.length)));
  let cum = 0;
  const msRows = sc.scopes.map((name, i) => {
    const from = cum;
    cum += weights[i];
    const planned = start + sShareInverse(cum / 100) * sc.durationDays * DAY;
    const plannedStart = start + sShareInverse(Math.max(0, from - weights[i] * 0.3) / 100) * sc.durationDays * DAY;
    const done = sc.actual >= cum - 0.01;
    const running = !done && sc.actual > from;
    return {
      projectId: pid, sequence: i + 1, name, weight: weights[i], plannedStartDate: day(plannedStart), plannedDate: day(planned),
      actualStartDate: done || running ? day(Math.min(lastReport, reachedOn(Math.max(0.1, from)))) : null,
      actualDate: done ? day(Math.min(lastReport, reachedOn(cum))) : null,
      status: done ? "DONE" : running ? "IN_PROGRESS" : "PENDING",
      from,
    };
  });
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
    for (const l of logs) if (l.percent > 0 && !seen.has(l.date.getTime()) && seen.add(l.date.getTime())) allLogs.push({ milestoneId: createdMs[idx].id, projectId: pid, date: l.date, percent: l.percent, createdBy: sc.pic });
  });
  if (allLogs.length) await tx.projectMilestoneProgress.createMany({ data: allLogs });

  const steps = [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1];
  const stepName = (pct: number) => sc.scopes[Math.min(sc.scopes.length - 1, Math.floor((pct / 100) * sc.scopes.length))].toLowerCase();
  await tx.projectProgressReport.createMany({
    data: steps.map((f, i) => {
      const pct = Math.round(reportedAt(f) * 10) / 10;
      return {
        projectId: pid, reportDate: day(start + (lastReport - start) * f), actualPercent: pct, source: "ACTIVITY",
        summary: completed && i === steps.length - 1 ? "Seluruh pekerjaan selesai dan BAPP ditandatangani." : `Progres ${pct.toLocaleString("id-ID")}%. Kegiatan berjalan: ${stepName(pct)}.`,
        createdBy: sc.pic,
      };
    }),
  });

  // termin pembayaran
  const code = sc.no.replace(/-20\d\d-/, "/").replace(/-/g, "/");
  await tx.projectTerm.createMany({
    data: sc.terms.map(([share, st], i) => {
      const amount = round(sc.value * share);
      const invoiceAt = Math.min(today - DAY, start + ((i + 1) / (sc.terms.length + 0.5)) * (Math.min(today, end) - start));
      const inv = `INV/${code}/${String(i + 1).padStart(2, "0")}`;
      const base = { projectId: pid, sequence: i + 1, name: i === 0 && sc.terms.length > 2 ? `Uang muka (${Math.round(share * 100)}%)` : `Termin ${i + 1} (${Math.round(share * 100)}%)`, percent: share * 100, amount };
      if (st === "PAID") return { ...base, status: "PAID", invoiceNumber: inv, invoiceDate: day(invoiceAt), dueDate: day(invoiceAt + 30 * DAY), paidDate: day(Math.min(today - DAY, invoiceAt + 24 * DAY)), paidAmount: amount };
      if (st === "OVERDUE") return { ...base, status: "INVOICED", invoiceNumber: inv, invoiceDate: day(today - ((sc.overdueDays ?? 25) + 30) * DAY), dueDate: day(today - (sc.overdueDays ?? 25) * DAY) };
      if (st === "INVOICED") return { ...base, status: "INVOICED", invoiceNumber: inv, invoiceDate: day(today - 12 * DAY), dueDate: day(today + 18 * DAY) };
      return { ...base, status: "PLANNED", plannedDate: day(Math.min(end, today + (i + 1) * 30 * DAY)), requirement: `Progres ${Math.round(((i + 1) / sc.terms.length) * 100)}% dan BAPP ditandatangani` };
    }),
  });

  // RAB (akun dan kelompok biaya mengikuti Master Akun) dan realisasi biaya
  if (sc.rab) {
    const items = RAB[sc.rab].map(([account, desc, share]) => {
      const a = ctx.coa.get(account)!;
      return { account, desc, code: a.section, section: a.sectionName, category: sectionCategory(a.sectionName), amount: round(projectCost * share), share };
    });
    await tx.projectBudgetItem.createMany({
      data: [
        ...items.map((l) => ({ projectId: pid, category: l.category, description: l.desc, accountCode: l.account, amount: l.amount })),
        { projectId: pid, category: "Biaya Tak Terduga", description: "Biaya tak terduga (0,5% dari pendapatan)", amount: contingency },
      ],
    });
    const itemsTotal = items.reduce((a, b) => a + b.amount, 0);
    const sections = [...new Set(items.map((i) => i.code))].map((c) => {
      const its = items.filter((i) => i.code === c);
      return { code: c, name: its[0].section, category: its[0].category, total: its.reduce((a, b) => a + b.amount, 0), items: its.length };
    });
    const branchName = BRANCHES.find((b) => b.code === sc.branch)!.name;
    const rab: RabData = {
      project: {
        contractNumber: sc.no, name: sc.name, client: sc.client, location: `${sc.location}, ${sc.province}`, unit: branchName,
        portfolio: PROJECT_CATEGORIES[sc.cat], subPortfolio: null, serviceType: null, pmu: null, responsible: sc.pic, projectManager: sc.pic,
        accountPartner: null, financePic: null, paymentScheme: "Progress Basis", durationMonths: Math.round(sc.durationDays / 30),
        startDate: ymd(start), endDate: ymd(end), objective: sc.name,
      },
      scopes: sc.scopes.map((s, i) => ({ no: i + 1, scope: s, deliverable: `Laporan ${s.toLowerCase()}` })),
      team: sc.team.map(([, role]) => ({ group: "Tim pelaksana", position: role, count: 1, months: Math.round(sc.durationDays / 30) })),
      teamTotal: sc.team.length,
      sections,
      items: items.map((l) => ({ section: l.code, account: l.account, code: l.code, fv: "V", description: l.desc, qty: 1, unit: "paket", unitPrice: l.amount, amount: l.amount })),
      revenue: sc.value, projectCost: itemsTotal, contingency, contingencyPct: 0.5, operatingCost: itemsTotal + contingency,
      overhead: round(sc.value * 0.04), overheadPct: 4, operatingProfit: sc.value - itemsTotal - contingency, marginPct,
      years: (() => {
        const out: { label: string; revenue: number; cost: number; profit: number; marginPct: number | null }[] = [];
        const y0 = new Date(start).getUTCFullYear();
        const y1 = new Date(end).getUTCFullYear();
        for (let y = y0; y <= y1; y++) {
          const a = Math.max(start, Date.UTC(y, 0, 1));
          const b = Math.min(end, Date.UTC(y + 1, 0, 1));
          const f = (b - a) / (end - start);
          const rev = round(sc.value * f);
          const cost = round((itemsTotal + contingency) * f);
          out.push({ label: `Tahun ${y - y0 + 1}`, revenue: rev, cost, profit: rev - cost, marginPct: rev ? Math.round(((rev - cost) / rev) * 1000) / 10 : null });
        }
        return out;
      })(),
      warnings: [],
    };
    await tx.projectRabRevision.create({
      data: {
        projectId: pid, version: 0, fileName: `RAB ${sc.no}.xlsm`, contractValue: sc.value, projectCost: itemsTotal, contingency,
        totalCost: itemsTotal + contingency, overhead: rab.overhead, operatingProfit: rab.operatingProfit, marginPct, dataJson: JSON.stringify(rab), createdBy: sc.pic,
      },
    });
    await tx.project.update({ where: { id: pid }, data: { baselineLockedAt: day(start), baselineLockedBy: sc.pic, baselineContractValue: sc.value, baselineBudget: itemsTotal + contingency, baselineEndDate: day(end) } });

    // biaya rutin per bulan mengikuti progres
    const routine = (itemsTotal + contingency) * (sc.actual / 100) * sc.costFactor;
    const until = completed ? end : today;
    const months = Math.max(1, Math.ceil((until - start) / (30 * DAY)));
    const big = items.filter((l) => l.share >= 0.04);
    const share = big.reduce((a, b) => a + b.share, 0);
    const expenses: any[] = [];
    const finance = sc.branch === "KDI" ? "Sitti Rahmawati" : "Nurhayati";
    for (let mth = 0; mth < months; mth++) {
      const t = Math.min(until - DAY, start + (mth + 0.6) * 30 * DAY);
      const monthName = new Date(t).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
      for (const l of big)
        expenses.push({
          projectId: pid, expenseDate: day(t), category: l.category, description: `${l.desc}, ${monthName}`, amount: round((routine * (l.share / share)) / months),
          cause: "NORMAL", referenceNo: `BKK/${sc.branch}/${new Date(t).getUTCFullYear()}/${String(mth + 1).padStart(2, "0")}${l.account}`, createdBy: finance,
        });
    }
    if (sc.delayCost) expenses.push({ projectId: pid, expenseDate: day(today - 20 * DAY), category: sectionCategory(ctx.coa.get("4542")!.sectionName), description: sc.delayCost[1], amount: sc.delayCost[0], cause: "DELAY", referenceNo: `BKK/${sc.branch}/D1`, createdBy: finance });
    if (sc.extraCost) expenses.push({ projectId: pid, expenseDate: day(today - 15 * DAY), category: sectionCategory(ctx.coa.get("4302")!.sectionName), description: sc.extraCost[1], amount: sc.extraCost[0], cause: "EXTRA_SCOPE", referenceNo: `BKK/${sc.branch}/E1`, createdBy: finance });
    await tx.projectExpense.createMany({ data: expenses });
  }

  if (sc.risks?.length)
    await tx.projectIssue.createMany({
      data: sc.risks.map((x, i) => ({
        projectId: pid, title: x.title, impact: x.impact, type: x.type ?? "ISSUE", likelihood: x.type === "RISK" ? x.likelihood ?? "MEDIUM" : "HIGH",
        category: x.category, owner: i % 2 && sc.team.length ? EMP.get(sc.team[0][0])!.name : sc.pic, targetDate: day(today + x.due * DAY),
        createdBy: sc.pic, createdAt: day(Math.max(start, today - (20 + i * 9) * DAY)),
      })),
    });

  if (sc.packages) await splitIntoPackages(tx, pid, sc, sc.pic);

  // HSE bulanan sejak project mulai
  const now = new Date(today);
  const lastMonthEnd = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0);
  const first = new Date(start);
  const records = [];
  for (let k = 0; ; k++) {
    const monthEnd = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + k + 1, 0);
    if (monthEnd > lastMonthEnd || monthEnd > (completed ? end + 31 * DAY : lastMonthEnd)) break;
    const monthsAgo = Math.round((lastMonthEnd - monthEnd) / (30.4 * DAY));
    const from = Math.max(start, Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + k, 1));
    const workDays = Math.max(0, Math.round(((Math.min(monthEnd, end) - from) / DAY) * (22 / 30)));
    const ev = (f: string) => (sc.events ?? []).filter((e) => e.field === f && e.monthsAgo === monthsAgo).reduce((a, e) => a + e.n, 0);
    records.push({
      projectId: pid, periodDate: day(monthEnd), manHours: Math.round(sc.crew * 2 * workDays * 9 * (0.9 + ((k * 7) % 5) / 25)),
      nearMiss: ev("nearMiss"), firstAid: ev("firstAid"), medicalTreatment: ev("medicalTreatment"), lostTimeInjury: ev("lostTimeInjury"), fatality: 0, propertyDamage: ev("propertyDamage"),
      unsafeObservations: 1 + ((k * 3 + sc.crew) % 5), safetyTalks: Math.max(1, Math.round(workDays / 5)), inspections: 1 + (k % 3),
      notes: ev("medicalTreatment") ? "Pekerja tergelincir di area stockpile basah; luka ringan ditangani klinik site. Tindak lanjut: jalur pejalan kaki diberi alas dan rambu." : null,
      createdBy: sc.branch === "KDI" ? "La Ode Arif Rahman" : "Irwan Syam",
    });
  }
  if (records.length) await tx.projectHseReport.createMany({ data: records });

  await tx.projectAssignment.createMany({ data: sc.team.map(([k, role]) => ({ projectId: pid, employeeId: emp[k], role })), skipDuplicates: true });
  if (completed)
    await tx.projectCloseout.create({
      data: { projectId: pid, bappDate: day(end - 5 * DAY), bastDate: day(end - 2 * DAY), finalReportDate: day(end + 7 * DAY), satisfaction: 4, lessonsLearned: "Jadwal kerja lapangan perlu disepakati dengan klien sejak kick-off.", updatedBy: sc.pic },
    }).catch(() => undefined);
  await backfillSnapshots(tx, pid, today);
}

/** Riwayat mingguan (6 minggu) dihitung dari data project sebagaimana keadaannya setiap minggu. */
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
      projectId: p.id, weekKey: isoWeekKey(new Date(t)), snapshotDate: new Date(t), plannedPercent: s.plannedPercent, actualPercent: s.actualPercent, deviation: s.deviation, spi: s.spi,
      health: s.health, invoiced: s.invoiced, paid: s.paid, pad: s.pad, costActual: s.costActual, openIssues: s.openIssues, cpi: m.cpi, actualMarginPct: m.actualMarginPct,
      forecastMarginPct: m.hasCost ? m.forecastMarginPct : null, plannedMarginPct: m.plannedMarginPct,
    });
  }
  if (rows.length) await tx.projectSnapshot.createMany({ data: rows, skipDuplicates: true });
}

async function projectStep(index: number) {
  const sc = PROJECTS[index];
  const today = getJakartaToday().getTime();
  const br = await branchIds();
  const emp = await employeeIds();
  const cat = await prisma.projectCategory.findUnique({ where: { name: PROJECT_CATEGORIES[sc.cat] } });
  const coa = new Map((await prisma.coaAccount.findMany({ where: { code: { in: [...new Set(Object.values(RAB).flat().map((r) => r[0]))] } } })).map((a) => [a.code, a]));
  if (await prisma.project.findUnique({ where: { projectNumber: sc.no }, select: { id: true } })) return; // sudah dibuat (langkah diulang)
  await prisma.$transaction((tx) => createProject(tx, sc, { today, actor: sc.pic, emp, branchId: br[sc.branch], categoryId: cat!.id, coa, picEmail: email(sc.pic) }), { timeout: 45000, maxWait: 10000 });
}

// ------------------------------------------------------------------ langkah terakhir: SDM, biaya, kalibrasi

async function hrCostStep(actor: { name: string; role: string }) {
  const today = getJakartaToday().getTime();
  const t = new Date(today);
  const year = t.getUTCFullYear();
  const quarter = Math.floor(t.getUTCMonth() / 3) + 1;
  const br = await branchIds();
  const emp = await employeeIds();
  const proj = Object.fromEntries((await prisma.project.findMany({ select: { id: true, projectNumber: true } })).map((p) => [p.projectNumber, p.id]));

  // PTT Proyek ditempatkan di project
  const home: [string, string][] = [["k09", "KDI-PIK-2026-009"], ["k12", "KDI-MIN-2026-004"], ["k17", "KDI-MIN-2026-004"], ["m07", "MKS-PIK-2026-008"], ["m10", "MKS-PIK-2026-015"], ["m14", "MKS-MIN-2026-013"]];
  for (const [k, no] of home) await prisma.employee.update({ where: { id: emp[k] }, data: { projectId: proj[no] } });

  // kontrak PTT: [pegawai, mulai (hari lalu), berakhir (hari dari sekarang), upah pokok, project]
  const contracts: [string, number, number, number, string | null][] = [
    ["k07", 345, 20, 6_100_000, null],
    ["k09", 280, 50, 5_800_000, "KDI-PIK-2026-009"],
    ["k11", 375, -10, 6_000_000, null],
    ["k12", 200, 165, 4_400_000, "KDI-MIN-2026-004"],
    ["k14", 300, 65, 6_300_000, null],
    ["m06", 330, 35, 6_200_000, null],
    ["m07", 210, 155, 5_600_000, "MKS-PIK-2026-008"],
    ["m08", 360, 5, 5_900_000, null],
    ["k16", 355, 12, 5_700_000, null],
    ["k17", 160, 200, 4_900_000, "KDI-MIN-2026-004"],
    ["m10", 190, 175, 5_500_000, "MKS-PIK-2026-015"],
    ["m11", 340, 28, 6_300_000, null],
    ["m14", 130, 235, 4_300_000, "MKS-MIN-2026-013"],
  ];
  for (const [k, from, to, wage, no] of contracts) {
    const e = EMP.get(k)!;
    await withBranchScope(br[e.branch], async () => {
      const issue = day(today - from * DAY);
      await prisma.employeeContract.create({
        data: {
          employeeId: emp[k], contractType: "AWAL", contractNumber: await nextContractNumber(issue, emp[k]), issueDate: issue, startDate: issue,
          endDate: day(today + to * DAY), position: e.level ? `${e.position} ${e.level}` : e.position, projectId: no ? proj[no] : null,
          basicWage: wage, attendanceAllowance: 400_000, otherAllowances: JSON.stringify([{ name: "Tunjangan transport", amount: 600_000 }]),
          createdBy: e.branch === "KDI" ? "Wa Ode Fitriani" : "Rini Pratiwi",
        },
      });
    });
  }
  await prisma.employeeAssessment.createMany({
    data: [
      { employeeId: emp.k07, assessmentDate: day(today - 700 * DAY), expiryDate: day(today + 30 * DAY), result: "Disarankan", institution: "Biro Psikologi Insan Cendekia Kendari", createdBy: "Wa Ode Fitriani" },
      { employeeId: emp.k11, assessmentDate: day(today - 320 * DAY), expiryDate: day(today + 410 * DAY), result: "Disarankan", institution: "Biro Psikologi Insan Cendekia Kendari", createdBy: "Wa Ode Fitriani" },
      { employeeId: emp.k14, assessmentDate: day(today - 745 * DAY), expiryDate: day(today - 15 * DAY), result: "Disarankan dengan catatan", institution: "Biro Psikologi Insan Cendekia Kendari", createdBy: "Wa Ode Fitriani" },
      { employeeId: emp.m06, assessmentDate: day(today - 530 * DAY), expiryDate: day(today + 200 * DAY), result: "Disarankan", institution: "Lembaga Psikologi Terapan Makassar", createdBy: "Rini Pratiwi" },
      { employeeId: emp.m11, assessmentDate: day(today - 712 * DAY), expiryDate: day(today + 18 * DAY), result: "Disarankan", institution: "Lembaga Psikologi Terapan Makassar", createdBy: "Rini Pratiwi" },
      { employeeId: emp.m08, assessmentDate: day(today - 750 * DAY), expiryDate: day(today - 20 * DAY), result: "Disarankan dengan catatan", institution: "Lembaga Psikologi Terapan Makassar", createdBy: "Rini Pratiwi" },
      { employeeId: emp.k16, assessmentDate: day(today - 400 * DAY), expiryDate: day(today + 330 * DAY), result: "Disarankan", institution: "Biro Psikologi Insan Cendekia Kendari", createdBy: "Wa Ode Fitriani" },
    ],
  });
  await prisma.employeeCoaching.createMany({
    data: ["k01", "k02", "k06", "k08", "k10", "k18", "m01", "m05", "m09", "m13"].map((k, i) => ({
      employeeId: emp[k], year, quarter, coachingDate: day(today - (6 + i * 4) * DAY), coach: EMP.get(k)!.branch === "KDI" ? "Muhammad Yusran" : "Andi Baso Tenri",
      topic: ["Target kinerja triwulan dan pengembangan kompetensi", "Evaluasi beban kerja project", "Rencana sertifikasi ulang"][i % 3],
    })),
  });
  await prisma.employeeMcu.createMany({
    data: (["k06", "k07", "k12", "k14", "k16", "m06", "m08", "m11", "m13", "m14"] as const).map((k, i) => ({
      employeeId: emp[k], year, mcuDate: day(today - (30 + i * 11) * DAY), packageName: "Paket MCU Pekerja Lapangan",
      result: i === 3 ? "Fit dengan catatan" : "Fit", paymentStatus: i === 2 ? "Belum dibayar" : "Dibayar", budgetSource: k === "k12" || k === "m14" ? "Project" : "Cabang",
      projectId: k === "k12" ? proj["KDI-MIN-2026-004"] : k === "m14" ? proj["MKS-MIN-2026-013"] : null, invoiceAmount: 1_250_000,
    })),
  });
  await prisma.employeeTermination.createMany({
    data: [
      { employeeId: emp.k15, type: "Resign", submittedDate: day(today - 10 * DAY), effectiveDate: day(today + 20 * DAY), reason: "Melanjutkan pendidikan S1", letterComplete: true, createdBy: "Wa Ode Fitriani" },
      { employeeId: emp.m12, type: "Resign", submittedDate: day(today - 4 * DAY), effectiveDate: day(today + 26 * DAY), reason: "Mengikuti suami pindah tugas ke Jakarta", letterComplete: false, createdBy: "Rini Pratiwi" },
    ],
  });

  // pelatihan
  const certCats = new Map((await prisma.personnelCertificationCategory.findMany()).map((c) => [c.name, c.id]));
  const training = async (branch: BranchCode, data: any, participants: [string, string?][]) =>
    withBranchScope(br[branch], async () => {
      const r = await prisma.trainingRequest.create({ data });
      for (const [k, result] of participants) {
        const cert = result === "LULUS" ? await prisma.personnelCertification.findFirst({ where: { employeeId: emp[k], certificationName: data.trainingName } }) : null;
        await prisma.trainingParticipant.create({ data: { requestId: r.id, employeeId: emp[k], result: result ?? "BELUM", certificationId: cert?.id ?? null } });
      }
    });
  await training("KDI", { requestType: "PERPANJANGAN", trainingName: "Juru Ukur Hidrografi", trainingType: "Sertifikasi kompetensi", businessIssue: "Sertifikat sudah berakhir, dibutuhkan untuk survei batimetri Bungkutoko", neededBy: day(today + 15 * DAY), quota: 1, estimatedCost: 9_500_000, proposedVendor: "LSP Survei Pemetaan", status: "TERJADWAL", startDate: day(today + 12 * DAY), endDate: day(today + 16 * DAY), vendor: "LSP Survei Pemetaan", location: "Makassar", method: "Tatap muka", cost: 9_500_000, validityMonths: 36, categoryId: certCats.get("Kompetensi BNSP / SKK"), projectId: proj["KDI-PIK-2026-012"], requestedBy: "Nur Aisyah Lamba" }, [["k10"]]);
  await training("KDI", { requestType: "BARU", trainingName: "Pembinaan dan Sertifikasi Ahli K3 Umum", trainingType: "Sertifikasi kompetensi", businessIssue: "Klien tambang mensyaratkan Ahli K3 Umum di setiap tim lapangan", neededBy: day(today + 40 * DAY), quota: 2, estimatedCost: 14_000_000, proposedVendor: "PJK3 Pembinaan K3 Sulawesi", requestedBy: "Rahmat Hidayat" }, [["k07"], ["k09"]]);
  await training("KDI", { requestType: "BARU", trainingName: "Brevet Preparasi Contoh", trainingType: "Brevet", businessIssue: "Penambahan teknisi preparasi untuk project sampling Konawe Utara", neededBy: day(today - 130 * DAY), quota: 1, estimatedCost: 3_500_000, status: "SELESAI", startDate: day(today - 125 * DAY), endDate: day(today - 121 * DAY), vendor: "PT Sucofindo (Persero) Diklat", location: "Kendari", method: "Tatap muka", cost: 3_500_000, categoryId: certCats.get("Brevet Teknis Sucofindo"), projectId: proj["KDI-MIN-2026-004"], requestedBy: "Rahmat Hidayat" }, [["k12", "LULUS"]]);
  await training("MKS", { requestType: "PERPANJANGAN", trainingName: "NDT Level II Ultrasonic Testing", trainingType: "Sertifikasi kompetensi", businessIssue: "Sertifikat berakhir sebelum inspeksi PLTS dan dermaga", neededBy: day(today + 12 * DAY), quota: 1, estimatedCost: 12_500_000, proposedVendor: "Lembaga sertifikasi NDT terakreditasi", status: "TERJADWAL", startDate: day(today + 7 * DAY), endDate: day(today + 11 * DAY), vendor: "Lembaga sertifikasi NDT terakreditasi", location: "Surabaya", method: "Tatap muka", cost: 12_500_000, validityMonths: 60, categoryId: certCats.get("Sertifikasi Internasional"), requestedBy: "Muhammad Fadli" }, [["m11"]]);
  await training("MKS", { requestType: "BARU", trainingName: "Brevet Pengambilan Contoh Batubara", trainingType: "Brevet", businessIssue: "Penambahan teknisi sampling untuk project batubara Garongkong", neededBy: day(today - 100 * DAY), quota: 1, estimatedCost: 3_200_000, status: "SELESAI", startDate: day(today - 98 * DAY), endDate: day(today - 95 * DAY), vendor: "PT Sucofindo (Persero) Diklat", location: "Makassar", method: "Tatap muka", cost: 3_200_000, categoryId: certCats.get("Brevet Teknis Sucofindo"), projectId: proj["MKS-MIN-2026-013"], requestedBy: "Muhammad Fadli" }, [["m14", "LULUS"]]);
  await training("MKS", { requestType: "PERPANJANGAN", trainingName: "Lead Auditor ISO 14001", trainingType: "Sertifikasi kompetensi", businessIssue: "Sertifikat lead auditor berakhir sebelum audit surveilan klien semen", neededBy: day(today + 25 * DAY), quota: 1, estimatedCost: 11_000_000, proposedVendor: "Lembaga pelatihan terakreditasi IRCA", requestedBy: "Muhammad Fadli" }, [["m05"]]);

  // dokumen biaya (realisasi biaya dari UMK, PR, vendor, payroll PTT, SPPD)
  const ym = (d: number) => new Date(today - d * DAY).toISOString().slice(0, 7);
  const ds = (d: number) => new Date(today - d * DAY).toISOString().slice(0, 10);
  const L = (no: string, accountCode: string, amount: number, description: string, employee?: string) => ({ projectId: proj[no], costCenter: "06", accountCode, amount, description, employeeId: employee ? emp[employee] : null });
  const save = async (branch: BranchCode, input: any, id?: string) =>
    withBranchScope(br[branch], async () => {
      const r: any = await saveCostDocument({ confirmDuplicates: true, override: true, ...input }, actor, id);
      if (r?.errors) throw new Error(`Dokumen biaya contoh gagal: ${r.errors.join(" ")}`);
      return r.doc as { id: string };
    });
  await save("KDI", { type: "SPPD", docDate: ds(4), period: ym(4), lines: [L("KDI-MIN-2026-001", "4302", 4_650_000, "SPPD survei MV Ocean Glory, Jetty Morosi", "k06"), L("KDI-PIK-2026-009", "4302", 3_200_000, "SPPD pengukuran terestris Blok Tambea", "k10")] });
  await save("KDI", { type: "PTT", division: "BIP", docDate: ds(8), period: ym(30), lines: [L("KDI-MIN-2026-004", "4151", 10_500_000, "Payroll 2 PTT proyek"), L("KDI-PIK-2026-009", "4151", 5_800_000, "Payroll 1 PTT proyek"), L("KDI-MIN-2026-004", "4153", 1_200_000, "Tunjangan transport PTT proyek")] });
  await save("KDI", { type: "PTT", division: "BITU", docDate: ds(8), period: ym(30), lines: [L("KDI-TIN-2026-007", "4151", 6_000_000, "Payroll 1 PTT proyek"), L("KDI-TIN-2026-010", "4151", 6_300_000, "Payroll 1 PTT proyek")] });
  await save("KDI", { type: "VENDOR", number: "INV/SRM/XI/2026/087", docDate: ds(12), vendor: "CV Sultra Rental Mandiri", lines: [L("KDI-MIN-2026-004", "4542", 18_500_000, "Sewa 2 unit double cabin, 30 hari")] });
  await save("KDI", { type: "PR", number: "PR-KDI/2026/0412", division: "BIP", docDate: ds(6), requester: "Nur Aisyah Lamba", lines: [{ ...L("KDI-PIK-2026-012", "4536", 12_000_000, "Sewa GNSS base station tambahan, 1 bulan"), prAmount: 12_000_000, quantity: 1, uom: "BLN", unitPrice: 12_000_000, poNumber: "PO-KDI/2026/0388", poDate: ds(4), vendor: "PT Geo Instrument Service Indonesia" }] });
  await save("KDI", { type: "PR", number: "PR-KDI/2026/0398", division: "BIP", docDate: ds(15), requester: "Rahmat Hidayat", lines: [
    { ...L("KDI-MIN-2026-004", "4431", 0, "Kantong contoh tebal 40x60 cm"), prAmount: 2_400_000, quantity: 1200, uom: "PCS", unitPrice: 2_000, poNumber: "PO-KDI/2026/0371", poDate: ds(12), poAmount: 2_280_000, vendor: "CV Sultra Teknik Mandiri", bpgNumber: "BPG-KDI/2026/0233", bpgDate: ds(9) },
    { ...L("KDI-MIN-2026-004", "4431", 0, "Segel plastik bernomor"), prAmount: 900_000, quantity: 3000, uom: "PCS", unitPrice: 300, poNumber: "PO-KDI/2026/0371", poDate: ds(12), poAmount: 900_000, vendor: "CV Sultra Teknik Mandiri" },
  ] });
  await save("KDI", { type: "PR", number: "PR-KDI/2026/0420", division: "BITU", docDate: ds(2), requester: "Asriadi Rahim", lines: [{ projectId: null, costCenter: "06", accountCode: "", amount: 0, description: "Kalibrasi ulang torque wrench", prAmount: 3_750_000, quantity: 5, uom: "UNIT", unitPrice: 750_000 }] });
  await save("KDI", { type: "PR", number: "TANPA PR PO-KDI/2026/0392", division: "BITU", docDate: ds(5), requester: "Muhammad Ilham", lines: [{ ...L("KDI-TIN-2026-007", "4536", 0, "Sewa chain block 5 ton, 10 hari"), prAmount: 0, quantity: 1, uom: "PAKET", poNumber: "PO-KDI/2026/0392", poDate: ds(5), poAmount: 4_200_000, vendor: "CV Morosi Rental Alat" }] });
  await save("KDI", { type: "UMK", stage: "OPEN", number: "UMK-KDI/2026/118", docDate: ds(10), amount: 9_500_000, requester: "Asriadi Rahim", lines: [] });
  const settled = await save("KDI", { type: "UMK", stage: "OPEN", number: "UMK-KDI/2026/109", docDate: ds(25), amount: 7_200_000, requester: "Muhammad Ilham", lines: [] });
  await save("KDI", { type: "UMK", stage: "SETTLE", docDate: ds(18), lines: [L("KDI-MIN-2026-001", "4301", 2_400_000, "Uang saku dinas 3 orang, 4 hari"), L("KDI-MIN-2026-001", "4545", 1_800_000, "BBM speedboat ke kapal"), L("KDI-MIN-2026-001", "4431", 3_000_000, "APD dan pelampung")] }, settled.id);
  await save("MKS", { type: "SPPD", docDate: ds(5), period: ym(5), lines: [L("MKS-SCE-2026-006", "4302", 5_400_000, "SPPD audit tahap 2 Pangkep", "m05")] });
  await save("MKS", { type: "VENDOR", number: "KTC/INV/2026/1144", docDate: ds(9), vendor: "CV Karya Teknik Celebes", lines: [L("MKS-TIN-2026-011", "4421", 22_000_000, "Tenaga teknisi uji material, termin 1")] });
  await save("MKS", { type: "UMK", stage: "OPEN", number: "UMK-MKS/2026/057", docDate: ds(3), amount: 6_000_000, requester: "Syamsul Bahri", lines: [] });
  await save("MKS", { type: "PTT", docDate: ds(8), period: ym(30), lines: [L("MKS-AEB-2026-005", "4151", 6_200_000, "Payroll PTT proyek"), L("MKS-PIK-2026-008", "4151", 5_600_000, "Payroll PTT proyek"), L("MKS-TIN-2026-011", "4151", 5_900_000, "Payroll PTT proyek"), L("MKS-PIK-2026-015", "4151", 5_500_000, "Payroll PTT proyek"), L("MKS-MIN-2026-013", "4151", 4_300_000, "Payroll PTT proyek")] });
  await save("MKS", { type: "PR", number: "PR-MKS/2026/0207", docDate: ds(7), requester: "Muhammad Fadli", lines: [{ ...L("MKS-PIK-2026-015", "4536", 26_000_000, "Sewa kapal survei 12 hari"), prAmount: 26_000_000, poNumber: "PO-MKS/2026/0144", poDate: ds(5), poAmount: 25_400_000, vendor: "PT Bahari Charter Sulawesi", bpgNumber: "BPG-MKS/2026/0091", bpgDate: ds(1) }] });
  const mksSettled = await save("MKS", { type: "UMK", stage: "OPEN", number: "UMK-MKS/2026/049", docDate: ds(20), amount: 5_500_000, requester: "Muh. Rizal Hamzah", lines: [] });
  await save("MKS", { type: "UMK", stage: "SETTLE", docDate: ds(14), lines: [L("MKS-MIN-2026-013", "4301", 2_100_000, "Uang saku dinas 3 orang, 3 hari"), L("MKS-MIN-2026-013", "4545", 1_400_000, "BBM ke Pelabuhan Garongkong"), L("MKS-MIN-2026-013", "4431", 2_000_000, "Kantong contoh dan segel")] }, mksSettled.id);
  await save("KDI", { type: "VENDOR", number: "LAB/INV/2026/0932", docDate: ds(16), vendor: "Laboratorium Pengujian Mineral Nusantara", lines: [L("KDI-MIN-2026-004", "4422", 14_800_000, "Uji pembanding kadar Ni, 40 contoh")] });

  // pengajuan kalibrasi
  const eq = new Map((await prisma.equipment.findMany({ select: { id: true, assetNumber: true, nextCalibrationDate: true } })).map((e) => [e.assetNumber, e]));
  const reqs: [string, string, string, string, number][] = [
    ["KDI-LAB-002", "DIJADWALKAN", "Sertifikat kalibrasi sudah berakhir; oven dipakai untuk analisis kadar air", "Yuliani Tamrin", 9],
    ["KDI-SRV-003", "DIAJUKAN", "Kalibrasi IMU dan kamera sebelum survei UAV lanjutan", "Ardiansyah Putra", 3],
    ["MKS-LST-001", "DIPROSES_VENDOR", "Sertifikat kalibrasi berakhir, alat dibutuhkan untuk inspeksi PLTS", "Syamsul Bahri", 14],
    ["MKS-LAB-002", "DIAJUKAN", "Sertifikat kalibrasi berakhir; alat dipakai untuk uji kehalusan semen", "Andi Nurhalisa", 5],
    ["KDI-LST-003", "DIJADWALKAN", "Jatuh tempo kalibrasi bulan ini, dibutuhkan inspeksi PLTU", "Ahmad Rivai Tamburaka", 4],
  ];
  for (const [asset, status, reason, by, ago] of reqs) {
    const e = eq.get(asset)!;
    const at = day(today - ago * DAY).toISOString();
    await prisma.calibrationRequest.create({
      data: {
        equipmentId: e.id, expiryAtRequest: e.nextCalibrationDate, reason, requestedDate: day(today + 10 * DAY), status, requestedBy: by, requesterEmail: email(by),
        handledBy: status === "DIAJUKAN" ? null : asset.startsWith("KDI") ? "La Ode Arif Rahman" : "Irwan Syam",
        log: JSON.stringify([{ at, status: "DIAJUKAN", note: reason, by }, ...(status === "DIAJUKAN" ? [] : [{ at: day(today - (ago - 2) * DAY).toISOString(), status, note: status === "DIJADWALKAN" ? "Dijadwalkan ke laboratorium kalibrasi" : "Alat dikirim ke vendor kalibrasi", by: asset.startsWith("KDI") ? "La Ode Arif Rahman" : "Irwan Syam" }])]),
        createdAt: day(today - ago * DAY),
      },
    });
  }
  await syncAllProjectLinks();
  await prisma.appSettings.update({ where: { id: "default" }, data: { sampleDataLoadedAt: new Date(), demoDataSeededAt: new Date() } });
}

/* eslint-enable @typescript-eslint/no-explicit-any */

export type SampleStepResult = { step: number; next: number | null; total: number; label: string };

/** Jalankan satu langkah pemuatan data contoh. Panggil berurutan dari 0 sampai `next` bernilai null. */
export async function runSampleDataStep(step: number, opts: { actorId: string; actorName: string; password: string }): Promise<SampleStepResult> {
  const total = SAMPLE_TOTAL_STEPS;
  return withoutBranchScope(async () => {
    if (step === 0) {
      await wipeAndBase(opts.actorId, opts.password);
      return { step, next: 1, total, label: "Cabang, pengguna, pegawai, brevet, alat, dan klien" };
    }
    if (step >= 1 && step <= PROJECTS.length) {
      await projectStep(step - 1);
      return { step, next: step + 1, total, label: PROJECTS[step - 1].name };
    }
    await hrCostStep({ name: opts.actorName, role: "ADMIN" });
    return { step, next: null, total, label: "Kontrak, pelatihan, dokumen biaya, dan pengajuan kalibrasi" };
  });
}

/** Daftar akun contoh (untuk ditampilkan setelah data dimuat). */
export const SAMPLE_ACCOUNTS = USERS.map((u) => ({ name: u.name, email: email(u.name), role: u.role, branch: u.branch ? BRANCHES.find((b) => b.code === u.branch)!.name : "Pusat" }));

/** Jumlah data contoh, untuk keterangan di halaman Pengaturan. */
export const SAMPLE_COUNTS = { branches: BRANCHES.length, users: USERS.length, employees: EMPLOYEES.length, certs: CERTS.length, equipment: EQUIPMENT.length, clients: CLIENTS.length, projects: PROJECTS.length };
