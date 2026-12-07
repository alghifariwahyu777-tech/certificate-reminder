import { prisma } from "@/lib/prisma";
import master from "@/lib/data/coa-master.json";

type Sec = [number, string, string, [string, string, string, [string, string][]][]];
type Master = { sec: Sec[]; ner: [string, string][]; seg4: [string, string][]; porto: { seg7: string; nama: string; abbr: string }[]; sub: [string, string, string][]; jasa: [string, string, string, string][] };

let seeded = false;

/**
 * Isi master COA korporat sekali (bila tabel kosong). Data bawaan diambil dari KOMPAS Master.gs;
 * setelah itu admin mengubahnya lewat menu Master Akun, bukan lewat kode.
 */
export async function ensureCoaMaster(): Promise<void> {
  if (seeded) return;
  const count = await prisma.coaAccount.count();
  if (count > 0) {
    seeded = true;
    return;
  }
  const m = master as unknown as Master;
  let order = 0;
  const accounts: { code: string; name: string; section: string; sectionName: string; subCode: string | null; subName: string | null; isCost: boolean; sortOrder: number }[] = [];
  for (const [, roman, secName, subs] of m.sec) {
    for (const [subCode, , subName, accs] of subs) {
      for (const [code, name] of accs) accounts.push({ code, name, section: roman, sectionName: titleCase(secName), subCode, subName, isCost: true, sortOrder: order++ });
    }
  }
  const seen = new Set(accounts.map((a) => a.code));
  for (const [code, name] of m.ner) if (!seen.has(code)) accounts.push({ code, name, section: "NER", sectionName: "Non biaya", subCode: null, subName: null, isCost: false, sortOrder: order++ });
  await prisma.coaAccount.createMany({ data: accounts, skipDuplicates: true });
  await prisma.costCenterCode.createMany({ data: m.seg4.map(([code, name]) => ({ code, name: name.replace(/\s+/g, " ").trim() })), skipDuplicates: true });
  const rows: { id: string; kind: string; code: string; name: string; abbr: string | null; parentId: string | null }[] = [];
  for (const p of m.porto) rows.push({ id: `P:${p.seg7}`, kind: "PORTFOLIO", code: p.seg7, name: p.nama, abbr: p.abbr, parentId: null });
  for (const [seg7, seg8, name] of m.sub) rows.push({ id: `S:${seg8}`, kind: "SUB", code: seg8, name, abbr: null, parentId: `P:${seg7}` });
  for (const [, seg8, code, name] of m.jasa) rows.push({ id: `J:${code}`, kind: "JASA", code, name, abbr: null, parentId: `S:${seg8}` });
  // induk dulu, lalu anak (relasi parent)
  for (const kind of ["PORTFOLIO", "SUB", "JASA"]) await prisma.masterPortfolio.createMany({ data: rows.filter((r) => r.kind === kind && (kind === "PORTFOLIO" || rows.some((x) => x.id === r.parentId))), skipDuplicates: true });
  seeded = true;
}

function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\b(Dan|&)\b/g, (w) => w.toLowerCase());
}

export async function getCoaOptions() {
  await ensureCoaMaster();
  const [accounts, centers] = await Promise.all([
    prisma.coaAccount.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { code: true, name: true, section: true, sectionName: true, isCost: true } }),
    prisma.costCenterCode.findMany({ where: { active: true }, orderBy: { code: "asc" }, select: { code: true, name: true } }),
  ]);
  return { accounts, centers };
}
