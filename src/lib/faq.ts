/**
 * Pertanyaan yang sering diajukan tentang SIMPRO. Dipakai di tombol Bantuan (tab FAQ),
 * halaman Panduan, dan sebagai sumber jawaban Asisten AI untuk pertanyaan cara pakai.
 */
export type Faq = { id: string; group: string; q: string; a: string; tags?: string };

export const FAQ: Faq[] = [
  // Akun dan akses
  {
    id: "lupa-sandi",
    group: "Akun dan akses",
    q: "Saya lupa kata sandi. Bagaimana cara masuk?",
    a: "Klik \"Lupa kata sandi?\" di halaman masuk, lalu ikuti tautan yang dikirim ke email Anda. Bila email tidak masuk, minta Administrator mengatur ulang kata sandi dari Pengaturan → Pengguna.",
    tags: "password login reset masuk",
  },
  {
    id: "ganti-sandi",
    group: "Akun dan akses",
    q: "Bagaimana mengganti kata sandi atau nama saya?",
    a: "Klik nama atau foto Anda di kanan atas (atau Pengaturan → Profil dan kata sandi), lalu ubah nama atau kata sandi.",
    tags: "profil password akun",
  },
  {
    id: "tidak-bisa-ubah",
    group: "Akun dan akses",
    q: "Kenapa saya bisa melihat data tetapi tombol Ubah/Tambah tidak ada?",
    a: "Semua pengguna boleh melihat data, tetapi hak mengubah dibagi per peran. Contoh: PM mengelola project, Keuangan mengelola termin dan biaya, HC mengelola pegawai dan sertifikasi, QHSE mengelola HSE dan kalibrasi alat. Daftar lengkapnya ada di Panduan → Peran dan hak akses. Minta Administrator mengubah peran Anda bila perlu.",
    tags: "hak akses role peran izin",
  },
  {
    id: "cabang",
    group: "Akun dan akses",
    q: "Kenapa data cabang lain tidak terlihat?",
    a: "Pengguna cabang hanya melihat data cabangnya sendiri. Pengguna pusat dapat memilih cabang lewat pilihan cabang di bilah atas, atau memilih \"Semua cabang\".",
    tags: "cabang branch kendari makassar pusat",
  },

  // Project
  {
    id: "tambah-project",
    group: "Project",
    q: "Bagaimana menambahkan project baru?",
    a: "Buka Daftar Project → Tambah project. Isi nomor, nama, kategori, klien, PIC, nilai, dan tanggal. Bisa lebih cepat dengan mengunggah file RAB (template Sucofindo) atau PDF kontrak bila Asisten AI aktif; isian akan terisi otomatis, lalu periksa sebelum menyimpan.",
    tags: "project baru buat kontrak",
  },
  {
    id: "lengkap-sederhana",
    group: "Project",
    q: "Apa beda mode Lengkap dan Sederhana?",
    a: "Lengkap memakai jadwal kegiatan (Gantt) dan Kurva S, cocok untuk project berminggu-minggu. Sederhana tanpa Gantt dan Kurva S: progres cukup diisi persen atau ditandai selesai, cocok untuk jasa ritel 1 sampai beberapa hari. Mode dipilih di form project.",
    tags: "gantt kurva s ritel singkat sederhana",
  },
  {
    id: "update-progres",
    group: "Project",
    q: "Bagaimana memperbarui progres project?",
    a: "Buka project → Perbarui progres (atau tab Jadwal dan progres → Perbarui realisasi), isi persen realisasi tiap kegiatan per tanggal. Untuk project Sederhana, isi persen langsung di tab Ringkasan atau klik Tandai selesai.",
    tags: "progres realisasi update gantt",
  },
  {
    id: "status-project",
    group: "Project",
    q: "Apa arti status Sesuai rencana, Waspada, dan Kritis?",
    a: "Status dihitung dari selisih progres realisasi terhadap target saat ini. Sesuai rencana: tertinggal sedikit atau tidak sama sekali. Waspada: mulai tertinggal melewati batas waspada. Kritis: tertinggal melewati batas kritis atau sudah lewat target selesai. Batasnya diatur Administrator di Pengaturan.",
    tags: "kritis waspada kesehatan health selisih",
  },
  {
    id: "project-saya",
    group: "Project",
    q: "Bagaimana melihat project yang saya pegang saja?",
    a: "Di Daftar Project pilih saringan \"Project saya\". Project masuk daftar ini bila email PIC-nya sama dengan email akun Anda. Di Tugas Saya juga ada pilihan \"Hanya project saya\".",
    tags: "pic milik saya filter",
  },
  {
    id: "klien-baru",
    group: "Project",
    q: "Klien belum ada di Daftar Klien. Apakah harus ditambah dulu?",
    a: "Tidak perlu. Ketik nama klien di form project; bila belum terdaftar, klien otomatis ditambahkan ke Daftar Klien saat project disimpan.",
    tags: "klien client daftar",
  },
  {
    id: "alat-project",
    group: "Project",
    q: "Bagaimana mencatat alat yang dipakai di project?",
    a: "Buka project → tab Risiko, HSE dan tim → Alat → Tambah alat. Sistem memberi peringatan bila kalibrasi alat habis sebelum masa pakai di project selesai.",
    tags: "alat kalibrasi equipment",
  },

  // Keuangan
  {
    id: "rab",
    group: "Keuangan",
    q: "Di mana mengisi RAB dan template RAB-nya?",
    a: "Buka project → tab Keuangan → RAB dan biaya → Unggah RAB. Template resmi dapat diunduh dari tautan \"Unduh template RAB Sucofindo\" di form project atau di dialog unggah RAB.",
    tags: "rab anggaran template",
  },
  {
    id: "biaya",
    group: "Keuangan",
    q: "Bagaimana mencatat realisasi biaya (PR, UMK, SPPD, PTT)?",
    a: "Buka menu Realisasi Biaya → Catat dokumen, atau tab Keuangan di project. Banyak dokumen sekaligus dapat diimpor dengan Excel (Impor Excel → unduh template, periksa, simpan).",
    tags: "biaya umk pr sppd ptt vendor realisasi",
  },
  {
    id: "termin",
    group: "Keuangan",
    q: "Bagaimana mencatat termin, invoice, dan pembayaran?",
    a: "Buka project → tab Keuangan → Termin dan penagihan. Tambah termin, lalu isi nomor dan tanggal invoice saat ditagih, dan tanggal bayar saat diterima. Banyak termin dapat diimpor dari Daftar Project → Impor Excel → Termin dan invoice.",
    tags: "termin invoice tagihan pembayaran piutang",
  },
  {
    id: "margin",
    group: "Keuangan",
    q: "Apa beda margin rencana, proyeksi, dan realisasi?",
    a: "Margin rencana dari RAB awal. Proyeksi margin akhir memperkirakan margin saat project selesai (biaya yang sudah keluar ditambah sisa RAB). Margin realisasi adalah keuntungan yang sudah terbentuk dari pekerjaan yang selesai. Penjelasan rumusnya ada di tab Keuangan → Margin → Cara perhitungan.",
    tags: "margin keuntungan proyeksi",
  },

  // Personil dan alat
  {
    id: "sertifikasi",
    group: "Personil dan alat",
    q: "Bagaimana menambah atau memperpanjang sertifikasi personil?",
    a: "Buka Sertifikasi & Brevet → Tambah sertifikasi, atau Impor Excel untuk banyak data. Sertifikasi yang akan habis tampil di tab \"Perlu keputusan perpanjangan\"; pilih Perpanjang untuk langsung mencatat sertifikat baru, atau Tandai perlu bila perpanjangan masih diproses.",
    tags: "sertifikasi brevet perpanjang personil",
  },
  {
    id: "kontrak-pkwt",
    group: "Personil dan alat",
    q: "Kapan pengingat kontrak pegawai dikirim?",
    a: "Pengingat kontrak PKWT dan asesmen psikologi dikirim otomatis pada H-60, H-30, dan saat berakhir, satu kali per tahap, kepada penerima yang diatur cabang atau pengguna Human Capital.",
    tags: "kontrak pkwt pengingat h-60 h-30",
  },
  {
    id: "kalibrasi",
    group: "Personil dan alat",
    q: "Bagaimana mencatat hasil kalibrasi alat?",
    a: "Buka Kalibrasi Alat → pilih alat → Ubah, isi tanggal kalibrasi terakhir, interval, dan unggah sertifikat. Tanggal kalibrasi berikutnya dihitung otomatis. Pengajuan kalibrasi dipantau di tab Papan kalibrasi.",
    tags: "kalibrasi alat sertifikat",
  },

  // Laporan dan notifikasi
  {
    id: "laporan-mingguan",
    group: "Laporan dan notifikasi",
    q: "Bagaimana mengirim laporan mingguan ke manajemen?",
    a: "Buka Laporan Mingguan untuk melihat isinya dan mengunduh PDF. Pengiriman otomatis (hari dan penerima) diatur Administrator di Pengaturan → Laporan mingguan.",
    tags: "laporan mingguan weekly pdf email",
  },
  {
    id: "email-tidak-masuk",
    group: "Laporan dan notifikasi",
    q: "Kenapa email pengingat tidak masuk?",
    a: "Periksa folder spam dan pastikan email Anda benar di Profil. Administrator dapat memeriksa riwayat pengiriman dan memastikan pengaturan email server sudah diisi. Alamat contoh berakhiran .test tidak dikirimi email.",
    tags: "email pengingat reminder spam",
  },
  {
    id: "tugas",
    group: "Laporan dan notifikasi",
    q: "Dari mana datangnya daftar Tugas Saya?",
    a: "Tugas dibuat otomatis dari data: progres terlambat, invoice lewat jatuh tempo, sertifikasi atau kalibrasi yang akan habis, dan sebagainya. Tugas hilang sendiri setelah datanya diperbarui.",
    tags: "tugas task tindak lanjut",
  },

  // Fitur lain
  {
    id: "cari",
    group: "Fitur lain",
    q: "Bagaimana mencari data dengan cepat?",
    a: "Tekan Ctrl+K atau klik Cari di bilah atas, lalu ketik nama project, klien, karyawan, alat, nomor dokumen biaya, atau nama menu.",
    tags: "cari search ctrl k",
  },
  {
    id: "impor",
    group: "Fitur lain",
    q: "Data apa saja yang bisa diimpor dari Excel?",
    a: "Karyawan, sertifikasi personil, alat, klien, biaya dan RAB, termin dan invoice, kegiatan (Gantt), serta dokumen biaya. Setiap impor menyediakan template, memeriksa data lebih dulu, dan menjelaskan baris yang bermasalah sebelum disimpan.",
    tags: "impor import excel template",
  },
  {
    id: "hapus",
    group: "Fitur lain",
    q: "Data terhapus tidak sengaja. Bisa dikembalikan?",
    a: "Bisa. Data yang dihapus masuk Pengaturan → Sampah dan dapat dipulihkan oleh Administrator.",
    tags: "hapus restore sampah trash pulihkan",
  },
  {
    id: "ai",
    group: "Fitur lain",
    q: "Apakah Asisten AI bisa mengubah data atau melihat data rahasia?",
    a: "Tidak. Asisten AI hanya membaca data yang boleh Anda lihat (sesuai peran dan cabang). Gaji, NPWP, NIK, rekening, telepon, dan email tidak dikirim ke AI. Jawaban AI bisa keliru, jadi periksa kembali angka penting.",
    tags: "ai asisten keamanan data",
  },
  {
    id: "ponsel",
    group: "Fitur lain",
    q: "Apakah SIMPRO bisa dibuka di HP?",
    a: "Bisa, lewat browser HP dengan alamat yang sama. Tabel daftar otomatis tampil sebagai kartu agar mudah dibaca di layar kecil.",
    tags: "hp ponsel mobile android iphone",
  },
];

export const FAQ_GROUPS = [...new Set(FAQ.map((f) => f.group))];

/** Cari FAQ yang paling cocok dengan kata-kata pertanyaan (tanpa AI). */
export function searchFaq(query: string, limit = 5): Faq[] {
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return [];
  return FAQ.map((f) => {
    const hay = `${f.q} ${f.a} ${f.tags ?? ""} ${f.group}`.toLowerCase();
    const head = `${f.q} ${f.tags ?? ""}`.toLowerCase();
    const score = words.reduce((s, w) => s + (head.includes(w) ? 3 : hay.includes(w) ? 1 : 0), 0);
    return { f, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.f);
}

const STOP = new Set(["yang", "dan", "atau", "untuk", "dengan", "apa", "bagaimana", "cara", "saya", "bisa", "apakah", "kenapa", "mengapa", "dari", "ini", "itu", "di", "ke", "ada", "tidak", "sudah", "belum"]);
