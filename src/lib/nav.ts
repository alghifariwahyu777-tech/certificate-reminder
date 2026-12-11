import type { LucideIcon } from "lucide-react";
import { can, type Area, type Role } from "@/lib/permissions";
import { PAGE_ICON } from "@/lib/entity-icons";

/**
 * Menu utama dan isi halaman Pengaturan, dipakai bersama oleh sidebar, menu
 * ponsel, dan halaman Pengaturan. Menu utama hanya berisi pekerjaan
 * sehari-hari; kategori, template email, pengguna, dan data master lain
 * dikumpulkan di satu tempat: Pengaturan.
 */

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** hak yang dibutuhkan; kosong = semua peran */
  area?: Area;
  /** hanya untuk pengguna pusat (pengaturan bersama semua cabang) */
  centralOnly?: boolean;
  /** bagian dari fitur layanan klien (disembunyikan bila fitur dimatikan) */
  client?: boolean;
  /** menu Asisten AI (tampil hanya bila AI aktif untuk peran ini) */
  ai?: boolean;
  /** penjelasan singkat (dipakai di halaman Pengaturan) */
  description?: string;
};

export type NavGroup = { label: string | null; items: NavItem[] };

const icon = (href: string) => PAGE_ICON[href as keyof typeof PAGE_ICON];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/dashboard", label: "Dasbor", icon: icon("/dashboard") },
      { href: "/tasks", label: "Tugas Saya", icon: icon("/tasks") },
      { href: "/ai", label: "Asisten AI", icon: icon("/ai"), ai: true },
    ],
  },
  {
    label: "Project",
    items: [
      { href: "/projects/dashboard", label: "Monitoring Project", icon: icon("/projects/dashboard") },
      { href: "/projects", label: "Daftar Project", icon: icon("/projects") },
      { href: "/projects/personnel", label: "Penugasan Personil", icon: icon("/projects/personnel") },
      { href: "/projects/weekly-report", label: "Laporan Mingguan", icon: icon("/projects/weekly-report") },
      { href: "/projects/costs", label: "Realisasi Biaya", icon: icon("/projects/costs") },
    ],
  },
  {
    label: "Personil",
    items: [
      { href: "/employees", label: "Karyawan", icon: icon("/employees") },
      { href: "/employees/contracts", label: "Kontrak Pegawai", icon: icon("/employees/contracts") },
      { href: "/personnel-certifications", label: "Sertifikasi & Brevet", icon: icon("/personnel-certifications") },
      { href: "/employees/development", label: "Pengembangan", icon: icon("/employees/development") },
    ],
  },
  {
    label: "Peralatan",
    items: [{ href: "/equipment", label: "Kalibrasi Alat", icon: icon("/equipment") }],
  },
  {
    label: "Klien",
    items: [
      { href: "/clients", label: "Daftar Klien", icon: icon("/clients") },
      { href: "/certificate", label: "Sertifikat Klien", icon: icon("/certificate"), client: true },
      { href: "/applications", label: "Permohonan", icon: icon("/applications"), client: true },
      { href: "/monitoring", label: "Monitoring Permohonan", icon: icon("/monitoring"), client: true },
    ],
  },
  {
    label: null,
    items: [
      { href: "/notifications", label: "Notifikasi", icon: icon("/notifications") },
      { href: "/reports", label: "Laporan", icon: icon("/reports") },
      { href: "/guide", label: "Panduan", icon: icon("/guide") },
      { href: "/settings", label: "Pengaturan", icon: icon("/settings") },
    ],
  },
];

/** Isi halaman Pengaturan, dikelompokkan. */
export const SETTINGS_SECTIONS: NavGroup[] = [
  {
    label: "Organisasi dan pengguna",
    items: [
      { href: "/branches", label: "Cabang", icon: icon("/branches"), area: "system", centralOnly: true, description: "Daftar cabang dan kode cabang" },
      { href: "/users", label: "Pengguna", icon: icon("/users"), area: "system", description: "Akun, peran, dan cabang setiap pengguna" },
      { href: "/supervisors", label: "Atasan", icon: icon("/supervisors"), area: "system", description: "Penerima tembusan email pengingat" },
      { href: "/departments", label: "Divisi", icon: icon("/departments"), centralOnly: true, description: "Daftar divisi atau bagian" },
    ],
  },
  {
    label: "Kategori",
    items: [
      { href: "/project-categories", label: "Kategori project", icon: icon("/project-categories"), centralOnly: true, description: "Portofolio project, sesuai master portofolio" },
      { href: "/personnel-categories", label: "Kategori sertifikasi", icon: icon("/personnel-categories"), centralOnly: true, description: "Jenis brevet dan sertifikasi personil" },
      { href: "/equipment-categories", label: "Kategori alat", icon: icon("/equipment-categories"), centralOnly: true, description: "Jenis alat yang dikalibrasi" },
      { href: "/category", label: "Kategori sertifikat klien", icon: icon("/category"), centralOnly: true, client: true, description: "Jenis sertifikat yang diterbitkan untuk klien" },
    ],
  },
  {
    label: "Template email pengingat",
    items: [
      { href: "/project-email-template", label: "Email project", icon: icon("/project-email-template"), area: "system", centralOnly: true, description: "Pengingat jatuh tempo project" },
      { href: "/personnel-email-template", label: "Email sertifikasi personil", icon: icon("/personnel-email-template"), area: "personnel", centralOnly: true, description: "Pengingat brevet yang akan berakhir" },
      { href: "/equipment-email-template", label: "Email kalibrasi alat", icon: icon("/equipment-email-template"), area: "equipment", centralOnly: true, description: "Pengingat jadwal kalibrasi" },
      { href: "/email-template", label: "Email sertifikat klien", icon: icon("/email-template"), area: "client", centralOnly: true, client: true, description: "Pengingat sertifikat klien" },
    ],
  },
  {
    label: "Data master",
    items: [
      { href: "/projects/accounts", label: "Master Akun", icon: icon("/projects/accounts"), centralOnly: true, description: "Akun biaya (COA), segmen 4, dan portofolio" },
      { href: "/services", label: "Layanan", icon: icon("/services"), centralOnly: true, client: true, description: "Katalog layanan untuk klien" },
      { href: "/document-types", label: "Jenis Dokumen", icon: icon("/document-types"), centralOnly: true, client: true, description: "Dokumen syarat permohonan klien" },
    ],
  },
  {
    label: "Riwayat",
    items: [
      { href: "/audit-log", label: "Log Audit", icon: icon("/audit-log"), area: "system", description: "Catatan setiap perubahan data" },
      { href: "/trash", label: "Sampah", icon: icon("/trash"), area: "system", description: "Data terhapus yang masih dapat dipulihkan" },
    ],
  },
];

export type NavContext = { role: Role; isBranchUser: boolean; clientFeatures: boolean; aiChat?: boolean };

export function visibleItem(item: NavItem, ctx: NavContext) {
  if (item.area && !can(ctx.role, item.area)) return false;
  if (item.centralOnly && ctx.isBranchUser) return false;
  if (item.client && !ctx.clientFeatures) return false;
  if (item.ai && !ctx.aiChat) return false;
  return true;
}

export function visibleGroups(groups: NavGroup[], ctx: NavContext) {
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => visibleItem(i, ctx)) })).filter((g) => g.items.length > 0);
}

const SETTINGS_HREFS = SETTINGS_SECTIONS.flatMap((g) => g.items.map((i) => i.href));
const MAIN_HREFS = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));

/** Halaman di bawah Pengaturan menyalakan menu "Pengaturan"; halaman satu project menyalakan "Monitoring Project". */
function canonicalPath(rawPath: string) {
  if (!rawPath) return rawPath;
  if (SETTINGS_HREFS.some((h) => rawPath === h || rawPath.startsWith(h + "/"))) return "/settings";
  if (rawPath === "/profile") return "/settings";
  const m = rawPath.match(/^\/projects\/([^/]+)/);
  if (m && !["new", "dashboard", "personnel", "weekly-report", "costs", "accounts"].includes(m[1]) && !rawPath.endsWith("/edit")) return "/projects/dashboard";
  return rawPath;
}

/** Cocok persis, atau href terpanjang yang menjadi awalan path. */
export function isNavActive(rawPath: string, href: string) {
  const pathname = canonicalPath(rawPath);
  if (pathname === href) return true;
  if (!pathname?.startsWith(href + "/")) return false;
  return !MAIN_HREFS.some((other) => other.length > href.length && (pathname === other || pathname.startsWith(other + "/")));
}
