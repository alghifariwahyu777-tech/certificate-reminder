/**
 * Menyamarkan data pribadi dan rahasia sebelum teks dikirim ke layanan AI.
 * Yang disamarkan: NPWP, NIK/KTP, nomor rekening/kartu, nomor telepon, email,
 * serta kalimat yang menyebut gaji, upah, rekening, atau kata sandi.
 */
const RULES: { re: RegExp; to: string }[] = [
  // NPWP 15/16 digit dengan atau tanpa tanda baca: 01.234.567.8-901.000
  { re: /\b\d{2}[.\s]?\d{3}[.\s]?\d{3}[.\s]?\d[-.\s]?\d{3}[.\s]?\d{3}\b/g, to: "[NPWP disamarkan]" },
  // email
  { re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, to: "[email disamarkan]" },
  // telepon Indonesia: +62 / 62 / 0 diikuti 8-12 digit (boleh spasi/tanda hubung)
  { re: /(?:\+?62|\b0)[\s-]?(?:\d[\s-]?){8,12}\d\b/g, to: "[telepon disamarkan]" },
  // NIK, nomor rekening, nomor kartu: deretan 10 digit atau lebih tanpa pemisah ribuan
  { re: /\b\d{10,}\b/g, to: "[nomor disamarkan]" },
];

/** Kata kunci data rahasia: disamarkan dari kata itu sampai akhir kalimat (maks. 160 karakter). */
const SENSITIVE_PHRASE = /\b(gaji|upah|take\s*home\s*pay|thp|no\.?\s*rek(ening)?|rekening|nomor\s+kartu|pin|password|kata\s+sandi)\b(?:[^.;\n]|\.(?=\d)){0,160}/gi;

export function redact(text: string): { text: string; count: number } {
  let count = 0;
  let out = text.replace(SENSITIVE_PHRASE, () => {
    count++;
    return "[data rahasia disamarkan]";
  });
  for (const r of RULES) {
    out = out.replace(r.re, () => {
      count++;
      return r.to;
    });
  }
  return { text: out, count };
}
