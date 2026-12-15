import Link from "next/link";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { PageBody } from "@/components/layout/PageBody";
import { getMonitoringThresholds } from "@/lib/project-monitoring";
import { GanttDiagram, MatrixDiagram } from "@/components/guide/GuideDiagrams";
import { ConditionScale, CpiPlay, FlowPlay, ForecastPlay, HsePlay, MarginPlay, ParetoPlay, RiskPlay, SCurvePlay, SpiPlay } from "@/components/guide/GuidePlayground";
import { GuideShell, type GuideGroup } from "@/components/guide/GuideShell";
import { QuickStart, type QuickRole } from "@/components/guide/QuickStart";
import { ALL_AREAS, AREA_LABEL, ASSIGNABLE_ROLES, ROLE_DUTY, ROLE_LABEL, rolesFor } from "@/lib/permissions";

/**
 * Panduan: how the system is used from the first day of a project to its
 * close, who fills in what, and exactly how every figure is calculated. The
 * (?) buttons across the app link to the anchors on this page.
 */

/** lead: one or two plain sentences everyone reads; figure: the picture; more: the details, folded. */
import { FAQ } from "@/lib/faq";
import { FaqList } from "@/components/help/FaqList";

type Section = { id: string; title: string; tags: string; lead: React.ReactNode; figure?: React.ReactNode; more?: React.ReactNode; moreLabel?: string; interactive?: boolean };

function More({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group mt-3 rounded-lg border border-line dark:border-slate-700">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[13px] font-semibold text-accent [&::-webkit-details-marker]:hidden">
        {label}
        <span aria-hidden className="text-slate-400 transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="border-t border-line px-3 py-2 dark:border-slate-700">{children}</div>
    </details>
  );
}

function Formula({ children }: { children: React.ReactNode }) {
  return <p className="my-2 rounded-md border border-line bg-paper px-3 py-2 text-[13px] font-semibold text-ink dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">{children}</p>;
}

function Example({ children }: { children: React.ReactNode }) {
  return <p className="my-2 border-l-2 border-accent pl-3 text-[13px] text-slate-600 dark:text-slate-300">Contoh: {children}</p>;
}

function Steps({ items }: { items: [string, string, string][] }) {
  return (
    <ol className="my-2 space-y-2">
      {items.map(([who, what, where], i) => (
        <li key={i} className="grid grid-cols-[1.75rem_1fr] gap-2 text-[13.5px]">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-blueDark text-[11px] font-bold text-white">{i + 1}</span>
          <span>
            <span className="font-semibold text-ink dark:text-slate-100">{who}</span>: {what} <span className="text-slate-500">({where})</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export default async function GuidePage() {
  const session = await getSession();
  const th = await getMonitoringThresholds();

  const quickRole: QuickRole = (["PM", "FINANCE", "QHSE", "HC", "MANAGEMENT", "ADMIN"] as const).find((r) => r === session?.role) ?? "PM";

  const groups: { title: string; sections: Section[] }[] = [
    {
      title: "Memulai",
      sections: [
        {
          id: "mulai-cepat",
          tags: "mulai cepat langkah pertama peran tugas",
          title: "Mulai cepat",
          lead: <p className="mb-2 text-[13px] text-slate-500">Pilih peran Anda. Inilah hal yang perlu dikerjakan, lengkap dengan tombol menuju halamannya.</p>,
          figure: <QuickStart initial={quickRole} />,
          interactive: true,
        },
        {
          id: "tentang",
          tags: "sistem fungsi sertifikat personil alat kalibrasi project",
          title: "Apa yang dilakukan sistem ini",
          lead: (
            <>
              <p>
                Sistem ini memantau empat hal di satu tempat: <strong>sertifikat klien</strong>, <strong>sertifikasi personil</strong>, <strong>kalibrasi alat</strong>, dan{" "}
                <strong>kondisi project</strong>. Pengingat email dikirim otomatis, kondisi project dihitung otomatis, dan tugas dibagikan ke bagian yang bertanggung jawab.
              </p>
              <p className="mt-2">Setiap bagian mengisi datanya sendiri, dan semua bagian bisa melihat data bagian lain.</p>
            </>
          ),
        },
        {
          id: "peran",
          tags: "role akses hak pm keuangan finance qhse hc human capital manajemen admin pic ubah lihat",
          title: "Peran dan hak akses",
          lead: <p>Semua peran bisa melihat seluruh data. Yang berbeda hanya data yang boleh diubah. Akun dan peran dibuat Administrator di Pengaturan, Pengguna.</p>,
          moreLabel: "Lihat tabel hak akses",
          more: (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-[13px]">
                  <thead>
                    <tr className="th-row">
                      <th className="py-2 pr-3">Bagian data</th>
                      {ASSIGNABLE_ROLES.filter((r) => r !== "VIEWER").map((r) => (
                        <th key={r} className="px-2 py-2 text-center">
                          {ROLE_LABEL[r]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ALL_AREAS.map((a) => (
                      <tr key={a} className="border-b border-line/70 last:border-0 dark:border-slate-800">
                        <td className="py-2 pr-3 text-ink dark:text-slate-100">{AREA_LABEL[a]}</td>
                        {ASSIGNABLE_ROLES.filter((r) => r !== "VIEWER").map((r) => (
                          <td key={r} className="px-2 py-2 text-center">
                            {rolesFor(a).includes(r) ? <span className="font-semibold text-signal-active">Ubah</span> : <span className="text-slate-400">Lihat</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="mt-3 space-y-1.5">
                {ASSIGNABLE_ROLES.map((r) => (
                  <li key={r}>
                    <strong className="text-ink dark:text-slate-100">{ROLE_LABEL[r]}</strong>: {ROLE_DUTY[r]}
                  </li>
                ))}
              </ul>
            </>
          ),
        },
        {
          id: "tugas",
          tags: "tugas saya task tindak lanjut bagian",
          title: "Tugas Saya",
          lead: (
            <p>
              Menu <Link href="/tasks" className="font-semibold text-accent hover:underline">Tugas Saya</Link> berisi hal yang perlu ditindaklanjuti, dikelompokkan per bagian.
              Tugas muncul otomatis dari data dan hilang sendiri setelah datanya diperbarui. Tugas bagian lain tetap terlihat, sehingga semua tahu apa yang sedang ditunggu.
            </p>
          ),
          moreLabel: "Lihat jenis tugas per bagian",
          more: (
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>PM</strong>: progres terlambat atau belum diperbarui, margin di bawah target, kendala berdampak tinggi, dokumen penutupan belum lengkap.
              </li>
              <li>
                <strong>Keuangan</strong>: termin siap ditagih, invoice lewat jatuh tempo, project tanpa RAB.
              </li>
              <li>
                <strong>QHSE</strong>: laporan HSE bulan lalu belum diisi, kecelakaan kerja, alat yang harus dikalibrasi.
              </li>
              <li>
                <strong>Human Capital</strong>: personil bertugas dengan sertifikasi berakhir, sertifikasi akan berakhir, project tanpa tim.
              </li>
              <li>
                <strong>Manajemen</strong>: project kritis yang perlu keputusan dan kekurangan margin portofolio.
              </li>
            </ul>
          ),
        },
        {
          id: "terhubung",
          tags: "cari pencarian project saya klien pic alat terhubung integrasi ctrl k",
          title: "Data yang saling terhubung",
          lead: (
            <p>
              Data yang diisi di satu tempat ikut muncul di tempat lain. Tekan <strong>Ctrl+K</strong> (atau klik Cari di bilah atas) untuk mencari project, klien, karyawan,
              alat, nomor dokumen biaya, atau menu dari halaman mana pun.
            </p>
          ),
          moreLabel: "Lihat apa saja yang terhubung",
          more: (
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Klien</strong>: nama klien di form project dipilih dari Daftar Klien. Klien baru otomatis ditambahkan ke Daftar Klien saat project disimpan. Di Daftar
                Klien terlihat jumlah project, total nilai kontrak, dan tagihan yang belum dibayar.
              </li>
              <li>
                <strong>PIC</strong>: bila email PIC sama dengan email akun pengguna, project masuk <strong>Project saya</strong> (saringan di Daftar Project) dan Tugas Saya PIC
                tersebut dapat dibatasi ke project miliknya.
              </li>
              <li>
                <strong>Alat</strong>: alat dari Kalibrasi Alat dapat dicatat di project (tab Risiko, HSE dan tim, bagian Alat). Bila kalibrasinya habis sebelum masa pakai
                selesai, project dan QHSE mendapat peringatan.
              </li>
              <li>
                <strong>Tim</strong>: personil project diambil dari data Karyawan dan dicek ke Sertifikasi &amp; Brevet.
              </li>
            </ul>
          ),
        },
        {
          id: "asisten-ai",
          tags: "ai asisten kecerdasan buatan ringkasan kontrak tanya",
          title: "Asisten AI (opsional)",
          lead: (
            <p>
              Bila diaktifkan Administrator, Asisten AI dapat membaca PDF kontrak untuk mengisi form project, membuat ringkasan project, dan menjawab pertanyaan tentang data
              (menu Asisten AI). AI hanya membaca data yang boleh Anda lihat dan tidak dapat mengubah apa pun.
            </p>
          ),
          moreLabel: "Batasan untuk menjaga data perusahaan",
          more: (
            <ul className="list-disc space-y-1 pl-5">
              <li>Gaji, kompensasi, NPWP, NIK, rekening, telepon, dan email tidak dikirim ke AI; data seperti ini disamarkan otomatis dari teks kontrak dan pertanyaan.</li>
              <li>Dokumen kontrak hanya dibaca teksnya lalu dibuang; riwayat tanya-jawab tidak disimpan di server.</li>
              <li>Setiap pemakaian tercatat di Log Audit, dan ada batas pertanyaan per orang per hari.</li>
              <li>AI bisa keliru. Periksa isian dan angka penting sebelum dipakai untuk keputusan.</li>
            </ul>
          ),
        },
      ],
    },
    {
      title: "Alur project",
      sections: [
        {
          id: "alur-project",
          tags: "alur langkah mulai rab milestone termin progres biaya penutupan bast bapp",
          title: "Dari kontrak sampai serah terima",
          lead: <p>Project berjalan dalam tiga tahap. Setiap langkah diisi oleh satu bagian, dan hasilnya langsung terlihat oleh bagian lain.</p>,
          figure: <FlowPlay />,
          interactive: true,
          moreLabel: "Lihat langkah lengkap dan letak menunya",
          more: (
            <Steps
              items={[
                ["PM", "membuat project: nomor, klien, nilai kontrak, tanggal mulai, target selesai, PIC, portofolio, lokasi. Paling cepat dengan mengunggah file RAB, data terisi otomatis", "Daftar Project, Tambah project"],
                ["PM atau Keuangan", "mengunggah RAB. RAB pertama dikunci sebagai rencana awal untuk pembanding biaya dan margin", "project, Keuangan, RAB dan biaya"],
                ["PM", "mengisi kegiatan beserta tanggal mulai, tanggal selesai, dan bobot. Ini membentuk Gantt chart dan garis rencana kurva S", "project, Jadwal dan progres, Gantt dan kegiatan"],
                ["PM", "bila punya jadwal resmi dari kontrak, mengisi rencana kurva S (persen kumulatif per tanggal)", "project, Jadwal dan progres, Progres, Atur rencana"],
                ["Human Capital", "menugaskan personil ke project; sistem memeriksa sertifikasi setiap personil sampai akhir masa tugas", "project, Risiko HSE dan tim, Tim"],
                ["Keuangan", "mengisi termin pembayaran: nilai, rencana tanggal tagih, syarat penagihan", "project, Keuangan, Termin dan penagihan"],
                ["PM", "memperbarui realisasi setiap kegiatan (boleh harian): cukup ketik persentase terbarunya", "project, Gantt chart, Perbarui realisasi"],
                ["PM atau Keuangan", "mencatat realisasi biaya beserta penyebabnya, satu per satu atau impor Excel", "project, Keuangan, RAB dan biaya"],
                ["PM atau QHSE", "mencatat kendala dan risiko beserta kemungkinan, dampak, kategori, dan penanggung jawab", "project, Risiko HSE dan tim, Kendala dan risiko"],
                ["QHSE", "mengisi laporan HSE setiap bulan, paling lambat tanggal 5 bulan berikutnya", "project, Risiko HSE dan tim, HSE"],
                ["Keuangan", "mencatat invoice dan pembayaran setiap termin", "project, Keuangan, Termin dan penagihan"],
                ["PM", "saat selesai, mengubah status menjadi Selesai dan melengkapi BAPP, BAST, dan laporan akhir", "project, Dokumen, Penutupan"],
              ]}
            />
          ),
        },
        {
          id: "paket",
          tags: "paket pekerjaan spk po surat pesanan work order kontrak induk turunan",
          title: "Paket pekerjaan (kontrak turunan)",
          lead: (
            <p>
              Bila satu project memiliki <strong>kontrak induk dengan beberapa kontrak turunan</strong> (SPK, PO, surat pesanan, atau work order), aktifkan paket pekerjaan di
              tab Dokumen, Paket pekerjaan. Setiap paket lalu terpantau sendiri: Gantt, kurva S, progres, biaya, margin, dan PAD.
            </p>
          ),
          moreLabel: "Lihat cara memakai",
          more: (
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Klik Aktifkan paket pekerjaan. Kontrak saat ini menjadi Paket 1, dan semua data yang sudah ada tertaut ke Paket 1.</li>
              <li>Tambah paket berikutnya: jenis dan nomor dokumen, nilai, tanggal mulai, dan target selesai.</li>
              <li>Saat menambah kegiatan, termin, RAB, atau biaya, pilih paketnya. Bila sedang membuka satu paket, paket itu terpilih otomatis.</li>
              <li>Nilai kontrak dan periode project otomatis menjadi jumlah semua paket, kecuali paket yang batal.</li>
              <li>Pilih paket di baris Tampilkan di atas tab untuk melihat angka paket itu saja. Tabel Pemantauan per paket di tab Ringkasan membandingkan semua paket.</li>
              <li>RAB diunggah per paket, dari tampilan paket tersebut.</li>
            </ol>
          ),
        },
        {
          id: "rutinitas",
          tags: "rutin harian mingguan bulanan jadwal",
          title: "Rutinitas per bagian",
          lead: (
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Setiap ada kemajuan</strong>: PM memperbarui realisasi setiap kegiatan. Progres dianggap terlambat diperbarui bila tidak diperbarui {th.progressStaleDays} hari.
              </li>
              <li>
                <strong>Setiap ada biaya</strong>: PM atau Keuangan mencatat biaya beserta penyebabnya.
              </li>
              <li>
                <strong>Setiap minggu</strong>: semua bagian memeriksa Tugas Saya. Manajemen menerima laporan mingguan melalui email.
              </li>
              <li>
                <strong>Setiap bulan</strong>: QHSE mengisi laporan HSE bulan lalu. Keuangan memeriksa termin yang jatuh tempo.
              </li>
              <li>
                <strong>Saat ada kejadian</strong>: kendala, addendum, dan penugasan personil dicatat saat itu juga.
              </li>
            </ul>
          ),
        },
      ],
    },
    {
      title: "Cara membaca angka",
      sections: [
        {
          id: "progres",
          tags: "progres kurva s deviasi rencana realisasi",
          title: "Progres dan selisih dari rencana",
          lead: (
            <p>
              <strong>Progres realisasi</strong> adalah pekerjaan yang sudah selesai. <strong>Progres rencana</strong> adalah pekerjaan yang seharusnya sudah selesai hari ini.
              Selisih keduanya disebut <strong>selisih dari rencana</strong> (sering juga disebut deviasi). Angka negatif berarti terlambat.
            </p>
          ),
          figure: <SCurvePlay warn={th.deviationWarning} crit={th.deviationCritical} />,
          interactive: true,
          moreLabel: "Lihat asal angka progres",
          more: (
            <>
              <p>Kedua angka dihitung dari jadwal kegiatan:</p>
              <Formula>Rencana project = jumlah (rencana kegiatan × bobot kegiatan)</Formula>
              <Formula>Realisasi project = jumlah (realisasi kegiatan × bobot kegiatan)</Formula>
              <Example>kegiatan A bobot 60% direncanakan 15% dan terealisasi 6%; kegiatan B bobot 40% belum mulai. Rencana project = 60% × 15% = 9%, realisasi = 60% × 6% = 3,6%, selisih −5,4%, artinya tertinggal 5,4% dari target saat ini.</Example>
              <p>
                Bila bobot tidak diisi, setiap kegiatan dihitung sama besar. Bila kontrak memiliki kurva S resmi, isi di tab Kurva S dan realisasi; garis rencana lalu mengikuti
                kurva resmi itu. Project tanpa kegiatan memakai kurva S standar dan progres diisi langsung sebagai persentase project.
              </p>
              <Formula>Selisih dari rencana = progres realisasi − progres rencana (dalam %)</Formula>
            </>
          ),
        },
        {
          id: "kondisi",
          tags: "kondisi status kritis waspada sesuai rencana batas",
          title: "Kondisi project",
          lead: (
            <ul className="space-y-1.5">
              <li>
                <strong className="text-signal-active">Sesuai rencana</strong>: tertinggal kurang dari {th.deviationWarning}%, atau mendahului rencana.
              </li>
              <li>
                <strong className="text-signal-soon">Waspada</strong>: tertinggal {th.deviationWarning} sampai kurang dari {th.deviationCritical}%.
              </li>
              <li>
                <strong className="text-signal-expired">Kritis</strong>: tertinggal {th.deviationCritical}% atau lebih, atau sudah melewati target selesai.
              </li>
              <li className="text-slate-500">Batas ini dapat diubah Administrator di menu Pengaturan.</li>
            </ul>
          ),
          figure: <ConditionScale warn={th.deviationWarning} crit={th.deviationCritical} />,
        },
        {
          id: "kinerja-waktu",
          tags: "spi kinerja waktu jadwal terlambat",
          title: "Kinerja waktu (SPI)",
          lead: (
            <p>
              Menjawab pertanyaan: <strong>apakah pekerjaan secepat rencana?</strong> Nilai 1,00 berarti tepat jadwal, di bawah 1 terlambat, di atas 1 lebih cepat.
            </p>
          ),
          figure: <SpiPlay />,
          interactive: true,
          moreLabel: "Lihat cara menghitung",
          more: (
            <>
              <Formula>Kinerja waktu = progres realisasi ÷ progres rencana hari ini</Formula>
              <Example>rencana hari ini 50%, realisasi 40%. Kinerja waktu = 40 ÷ 50 = 0,80, artinya pekerjaan baru mencapai 80% dari yang seharusnya.</Example>
              <p>Warna: hijau 0,95 ke atas, kuning 0,85 sampai 0,95, merah di bawah 0,85.</p>
            </>
          ),
        },
        {
          id: "kinerja-biaya",
          tags: "cpi kinerja biaya rab boros hemat",
          title: "Kinerja biaya (CPI)",
          lead: (
            <p>
              Menjawab pertanyaan: <strong>apakah biaya sesuai anggaran untuk pekerjaan yang sudah selesai?</strong> Nilai 1,00 berarti sesuai RAB, di bawah 1 boros, di atas 1
              hemat. Perlu RAB dan realisasi biaya.
            </p>
          ),
          figure: <CpiPlay />,
          interactive: true,
          moreLabel: "Lihat cara menghitung dan matriks waktu dan biaya",
          more: (
            <>
              <MatrixDiagram />
              <Formula>Kinerja biaya = (progres realisasi × total RAB) ÷ biaya yang sudah keluar</Formula>
              <Example>
                total RAB Rp1 miliar, progres 40%, jadi pekerjaan selesai bernilai Rp400 juta menurut RAB. Biaya keluar Rp500 juta. Kinerja biaya = 400 ÷ 500 = 0,80, artinya
                setiap Rp1 biaya baru menghasilkan pekerjaan senilai Rp0,80.
              </Example>
            </>
          ),
        },
        {
          id: "proyeksi-selesai",
          tags: "proyeksi tanggal selesai forecast terlambat durasi",
          title: "Proyeksi tanggal selesai",
          lead: <p>Perkiraan tanggal selesai bila laju pekerjaan saat ini berlanjut. Bila lewat dari target, project diperkirakan terlambat.</p>,
          figure: <ForecastPlay />,
          interactive: true,
          moreLabel: "Lihat cara menghitung",
          more: (
            <>
              <Formula>Proyeksi selesai = tanggal mulai + (durasi rencana ÷ kinerja waktu)</Formula>
              <Example>durasi rencana 300 hari, kinerja waktu 0,80. Proyeksi durasi = 300 ÷ 0,80 = 375 hari, atau terlambat sekitar 75 hari.</Example>
              <p>Bila belum ada rencana yang bisa dibandingkan, dipakai laju rata-rata harian sejak mulai.</p>
            </>
          ),
        },
        {
          id: "proyeksi-margin",
          tags: "margin keuntungan rugi proyeksi realisasi rencana target",
          title: "Margin rencana, realisasi, dan proyeksi",
          lead: (
            <ul className="space-y-1.5">
              <li>
                <strong>Margin rencana</strong>: keuntungan yang direncanakan saat project dimulai.
              </li>
              <li>
                <strong>Margin realisasi</strong>: keuntungan atas pekerjaan yang sudah selesai sampai hari ini.
              </li>
              <li>
                <strong>Proyeksi margin</strong>: perkiraan keuntungan saat project selesai. Angka ini dibandingkan dengan target margin.
              </li>
            </ul>
          ),
          figure: <MarginPlay />,
          interactive: true,
          moreLabel: "Lihat cara menghitung",
          more: (
            <>
              <Formula>Margin rencana = nilai kontrak awal − total RAB awal</Formula>
              <Formula>Margin realisasi = (progres × nilai kontrak) − biaya yang sudah keluar</Formula>
              <p>Pada awal project margin realisasi mudah naik turun karena biaya mobilisasi belum diimbangi progres.</p>
              <Formula>Proyeksi biaya akhir = biaya yang sudah keluar + sisa RAB untuk pekerjaan yang belum dikerjakan</Formula>
              <Formula>Proyeksi margin = nilai kontrak saat ini − proyeksi biaya akhir</Formula>
              <Example>
                kontrak Rp1,2 miliar, RAB Rp1 miliar, progres 40%, biaya keluar Rp500 juta. Sisa RAB = 60% × Rp1 miliar = Rp600 juta. Proyeksi biaya akhir = Rp1,1 miliar.
                Proyeksi margin = Rp100 juta (8,3%). Margin rencana Rp200 juta (16,7%), jadi kelebihan biaya Rp100 juta langsung mengurangi proyeksi.
              </Example>
              <p>
                <strong>Target margin</strong> diambil dari RAB project (kolom target margin), atau margin rencana bila tidak ada. Project di bawah target bila proyeksinya lebih
                rendah lebih dari 1%. Proyeksi tidak pernah menganggap sisa pekerjaan lebih murah dari RAB.
              </p>
            </>
          ),
        },
        {
          id: "keuangan",
          tags: "pad piutang arus kas cashflow invoice termin pembayaran tagih",
          title: "PAD, piutang, dan arus kas",
          lead: (
            <ul className="space-y-1.5">
              <li>
                <strong>Piutang</strong>: sudah ditagih, belum dibayar.
              </li>
              <li>
                <strong>PAD</strong> (pendapatan akan diterima): nilai kontrak yang belum diterima.
              </li>
              <li>
                <strong>Arus kas</strong>: uang masuk dan keluar enam bulan ke belakang, dan perkiraan enam bulan ke depan.
              </li>
            </ul>
          ),
          moreLabel: "Lihat cara menghitung",
          more: (
            <>
              <Formula>Piutang = invoice yang sudah ditagih − pembayaran yang sudah diterima</Formula>
              <Formula>PAD = nilai kontrak − pembayaran yang sudah diterima</Formula>
              <p>Invoice lewat jatuh tempo bila tanggal jatuh temponya terlewati, atau {th.invoiceOverdueDays} hari setelah tanggal invoice bila tidak ada jatuh tempo.</p>
              <p className="mt-2">
                Arus kas bulan lalu: pembayaran diterima (masuk) dan biaya tercatat (keluar). Bulan depan: invoice dibayar pada jatuh tempo, termin ditagih pada tanggal rencana,
                dan sisa biaya dibagi ke bulan berikutnya mengikuti rencana progres. Tersedia untuk portofolio (Monitoring Project, Keuangan) dan per project (tab Keuangan, Arus
                kas).
              </p>
            </>
          ),
        },
        {
          id: "pareto",
          tags: "pareto penyebab biaya pembengkakan kendala bobot kategori",
          title: "Penyebab masalah terbesar (Pareto)",
          lead: (
            <p>
              Pareto mengurutkan penyebab dari yang terbesar. Perbaiki penyebab paling kiri lebih dulu, karena biasanya sedikit penyebab menyumbang sebagian besar masalah. Klik
              batang untuk melihat project penyumbangnya.
            </p>
          ),
          figure: <ParetoPlay />,
          interactive: true,
          moreLabel: "Lihat asal data dan cara menghitung",
          more: (
            <>
              <p>
                <strong>Biaya</strong> (rupiah) berasal dari baris realisasi biaya, berdasarkan kolom <strong>Penyebab</strong>:
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>&quot;Akibat keterlambatan&quot; masuk ke Keterlambatan,</li>
                <li>&quot;Pekerjaan tambahan&quot; masuk ke Kerja tambahan tanpa addendum, hanya bagian yang belum tertutup kenaikan nilai kontrak,</li>
                <li>&quot;Pekerjaan ulang atau perbaikan&quot; masuk ke Pekerjaan ulang,</li>
                <li>&quot;Normal&quot; dihitung per bagian RAB: realisasi dikurangi RAB bagian × progres. Bila lebih, selisihnya masuk ke &quot;[bagian] di atas RAB&quot;.</li>
              </ul>
              <Example>Operasional di RAB Rp200 juta, progres 50%, porsinya Rp100 juta. Realisasi Rp130 juta, jadi Rp30 juta masuk ke Operasional di atas RAB.</Example>
              <p className="mt-2">
                <strong>Kendala</strong> (bobot) berasal dari kendala dan risiko 12 bulan terakhir. Bobot per tingkat: rendah 1, sedang 2, tinggi 3, ekstrem 4, lalu dijumlah per
                kategori (Teknis, Klien, SDM, Keuangan, HSE, Cuaca, Lainnya). Kategori dipilih saat mencatat kendala.
              </p>
              <Example>kategori Klien punya dua kendala tinggi (3 + 3) dan satu sedang (2), bobotnya 8.</Example>
              <p className="mt-2">Untuk satu project, lihat tab Keuangan, RAB dan biaya, Penyebab pembengkakan biaya.</p>
            </>
          ),
        },
        {
          id: "peta-risiko",
          tags: "risiko kendala peta heatmap kemungkinan dampak",
          title: "Peta risiko dan kendala",
          lead: (
            <p>
              Isi di tab Risiko, HSE dan tim pada setiap project. Pilih <strong>Risiko</strong> (belum terjadi) dan isi kemungkinan serta dampaknya, atau{" "}
              <strong>Kendala</strong> (sudah terjadi) dan isi dampaknya. Makin ke kanan atas, makin perlu ditangani.
            </p>
          ),
          figure: <RiskPlay />,
          interactive: true,
          moreLabel: "Lihat cara menghitung",
          more: (
            <>
              <Formula>Tingkat = nilai kemungkinan × nilai dampak (rendah 1, sedang 2, tinggi 3)</Formula>
              <p>Skor 1 sampai 2 rendah, 3 sampai 5 sedang, 6 sampai 8 tinggi, 9 ekstrem. Isi juga kategori, penanggung jawab, dan target tanggal tindak lanjut.</p>
              <p className="mt-2">Peta di Monitoring Project menggabungkan semua project; peta di halaman project hanya project tersebut. Klik kotak untuk melihat daftarnya.</p>
            </>
          ),
        },
        {
          id: "hse",
          tags: "hse ltifr trir kecelakaan cedera jam kerja aman",
          title: "HSE: LTIFR, TRIR, dan jam kerja aman",
          lead: (
            <ul className="space-y-1.5">
              <li>
                <strong>LTIFR</strong>: jumlah cedera yang membuat pekerja tidak bisa bekerja, per 1 juta jam kerja.
              </li>
              <li>
                <strong>TRIR</strong>: jumlah semua cedera yang wajib dicatat, per 1 juta jam kerja.
              </li>
              <li>
                <strong>Jam kerja aman</strong>: jam kerja sejak cedera terakhir. Makin kecil LTIFR dan TRIR makin baik, targetnya 0.
              </li>
            </ul>
          ),
          figure: <HsePlay />,
          interactive: true,
          moreLabel: "Lihat cara menghitung",
          more: (
            <>
              <p>QHSE atau PM mengisi laporan HSE setiap bulan: jam kerja seluruh personil dan jumlah kejadian per tingkat.</p>
              <Formula>LTIFR = (cedera hilang hari kerja + fatal) × 1.000.000 ÷ jam kerja</Formula>
              <Formula>TRIR = (fatal + hilang hari kerja + perawatan medis) × 1.000.000 ÷ jam kerja</Formula>
              <p>P3K ringan dan nyaris celaka tidak termasuk TRIR.</p>
              <Example>200.000 jam kerja dengan satu cedera hilang hari kerja: LTIFR = 1 × 1.000.000 ÷ 200.000 = 5,00.</Example>
            </>
          ),
        },
        {
          id: "gantt",
          tags: "gantt jadwal kegiatan milestone kurva s harian realisasi",
          title: "Jadwal kegiatan, Gantt chart, dan kurva S",
          lead: (
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                Isi <strong>kegiatan</strong> dengan tanggal mulai, tanggal selesai, dan bobot (tab Jadwal dan progres, Gantt dan kegiatan).
              </li>
              <li>
                Rencana harian dihitung otomatis: <strong>100% dibagi jumlah hari</strong>. Kegiatan 20 hari direncanakan 5% per hari.
              </li>
              <li>
                Klik <strong>Perbarui realisasi</strong>, lalu ketik persentase terbaru setiap kegiatan. Boleh setiap hari.
              </li>
              <li>Gantt chart dan kurva S terbentuk sendiri dari isian itu.</li>
            </ol>
          ),
          figure: <GanttDiagram />,
          moreLabel: "Lihat cara membaca Gantt chart",
          more: (
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Batang abu-abu adalah rencana. Isi berwarna adalah realisasi: biru sesuai rencana, merah tertinggal, hijau selesai.</li>
              <li>Garis biru tegak adalah tanggal yang dilihat. Bila isi batang belum mencapai garis itu, kegiatan tertinggal.</li>
              <li>Pilih tanggal lain dengan tombol panah atau klik timeline; kolom Rencana, Realisasi, dan Selisih ikut berubah untuk tanggal itu.</li>
              <li>Klik nama kegiatan untuk melihat tabel hariannya: rencana dan realisasi setiap tanggal.</li>
              <li>Skala Hari, Minggu, dan Bulan mengubah kerapatan timeline.</li>
            </ul>
          ),
        },
        {
          id: "portofolio",
          tags: "portofolio monitoring project dashboard filter gabungan",
          title: "Membaca Monitoring Project",
          lead: (
            <p>
              Angka utama adalah gabungan project yang sedang ditampilkan. Pilih satu portofolio di filter, semua kartu ikut berubah. Kartu <strong>Kinerja per portofolio</strong>{" "}
              di tab Ringkasan membandingkan portofolio berdampingan; klik barisnya untuk melihat project di dalamnya.
            </p>
          ),
          moreLabel: "Lihat cara menggabungkan angka",
          more: (
            <p>
              Angka portofolio adalah rata-rata tertimbang nilai kontrak, sehingga project bernilai besar lebih berpengaruh. Margin portofolio dihitung dari total rupiah, bukan
              rata-rata persen. Tren kinerja waktu dan biaya dapat dipilih per portofolio.
            </p>
          ),
        },
      ],
    },
    {
      title: "SDM, biaya, dan kalibrasi",
      sections: [
        {
          id: "kontrak-pegawai",
          tags: "kontrak pkwt ptt reminder pengingat perpanjangan amandemen resign phk",
          title: "Kontrak pegawai dan pengingatnya",
          lead: (
            <p>
              Pegawai PTT Reguler dan PTT Proyek memakai kontrak PKWT. Catat kontrak di Detail Pegawai: kontrak awal, perpanjangan (periode baru), atau amandemen (mengubah isi kontrak induk). Nomor kontrak dibuat otomatis dengan kode cabang pegawai (Pengaturan, Cabang). Setiap hari sistem mengirim satu email ringkasan per cabang ke tim HC cabang itu, dengan tembusan ke PM project untuk PTT Proyek, untuk kontrak yang berakhir dalam 60 hari, 30 hari, dan yang sudah berakhir, masing-masing satu kali per tahap. Pegawai yang keluar dicatat lewat Resign / PHK; statusnya otomatis nonaktif pada tanggal efektif.
            </p>
          ),
        },
        {
          id: "cabang",
          tags: "cabang multi cabang pusat pilih cabang kode cabang data terpisah",
          title: "Cabang dan pemisahan data",
          lead: (
            <p>
              Satu sistem dipakai semua cabang, dan data tiap cabang terpisah. Admin pusat menambah cabang di Pengaturan, Cabang dan menentukan cabang tiap pengguna di Pengaturan, Pengguna. Pengguna cabang hanya melihat dan mengubah data cabangnya. Pengguna pusat melihat semua cabang, atau memilih satu cabang di bagian atas halaman; data baru otomatis masuk ke cabang yang sedang dipilih. Admin cabang mengatur sendiri pengguna, atasan (penerima tembusan), dan penerima email pengingat cabangnya di Pengaturan. Template email, kategori, divisi, dan aturan lain berlaku sama untuk semua cabang dan diubah oleh pusat.
            </p>
          ),
        },
        {
          id: "data-pribadi",
          tags: "nik rekening npwp upah privasi data pribadi rahasia log audit impor excel pegawai",
          title: "Data pribadi pegawai dan impor Excel",
          lead: (
            <p>
              NIK, NPWP, dan nomor rekening hanya dapat dibuka oleh Human Capital dan Admin lewat tombol Tampilkan NIK dan rekening, dan setiap pembukaan tercatat di Log Audit. Upah dan kompensasi terbuka untuk Human Capital, Keuangan, dan Admin. Untuk mengisi banyak pegawai sekaligus, gunakan Impor Excel di menu Karyawan: unduh template, isi, periksa hasilnya, lalu simpan.
            </p>
          ),
        },
        {
          id: "kompensasi",
          tags: "kompensasi bast ptt pesangon akhir kontrak",
          title: "Kompensasi akhir kontrak dan BAST",
          lead: (
            <p>
              Di Kontrak Pegawai, tab Kompensasi menampilkan PTT yang perlu dihitung. Rumus mengikuti Excel pusat: masa kerja bulan dibagi 12 dikali upah, ditambah sisa hari dibagi jumlah hari bulan akhir kerja dikali upah per bulan, lalu dibulatkan ke atas ke kelipatan Rp 100. Setelah disimpan, BAST bisa diunduh, scan bertanda tangan diunggah, lalu ditandai sudah dibayar.
            </p>
          ),
        },
        {
          id: "brevet",
          tags: "sertifikasi brevet perpanjangan tidak perlu berlaku selamanya duplikat",
          title: "Sertifikasi personil dan perpanjangan",
          lead: (
            <p>
              Sertifikasi yang berakhir dalam 60 hari masuk ke tab Perlu keputusan perpanjangan. Pilih Perpanjang untuk langsung mencatat sertifikat baru (data lama tersimpan sebagai riwayat), Tandai perlu bila sertifikat baru belum terbit (pengingat berhenti), atau Tidak perlu. Sertifikasi yang berlaku selamanya atau tidak lulus tidak diingatkan. Data identik ditolak saat disimpan.
            </p>
          ),
        },
        {
          id: "pengembangan",
          tags: "pelatihan lna coaching mcu anggaran lms perjanjian",
          title: "Pelatihan, coaching, dan MCU",
          lead: (
            <p>
              Siapa pun dapat mengajukan pelatihan di menu Pengembangan. HC menjadwalkan, mengisi hasil per peserta, lalu mengonversinya menjadi data Sertifikasi Personil. Bila perlu perjanjian pelatihan, peserta lulus wajib punya scan perjanjian bertanda tangan sebelum dikonversi. Coaching wajib satu kali per triwulan bagi PT dan PTT Reguler; tugas pengingat muncul pada 21 hari terakhir triwulan.
            </p>
          ),
        },
        {
          id: "realisasi-biaya",
          tags: "rbo umk perjab rekap nota pr po bpg erp pengadaan vendor ptt payroll sppd coa akun segmen bidang",
          title: "Realisasi biaya (UMK, PR, vendor, PTT, SPPD)",
          lead: (
            <p>
              Catat setiap pengeluaran sebagai dokumen di menu Realisasi Biaya. UMK dibuka dulu (maks. sesuai Pengaturan, 2 per pemohon per minggu, dan tidak boleh ada UMK minggu lalu yang belum diperjab), lalu diperjab dengan rincian biaya per project; banyak perjab sekaligus diimpor dari Rekap Nota Perjab UMK (tab UMK). Pengadaan mengikuti alur PR, tautkan ke RAB, PO, lalu BPG: impor tarikan ERP di tab PR, tautkan tiap PR ke project, dan biaya tercatat sebesar nilai PR lalu berganti menjadi nilai PO setelah BPG. Pembelian tanpa PR dicatat dengan nomor PO. Payroll PTT dicatat sebagai total per project per bulan (akun 4151 sampai 4153). Ringkasan di atas daftar berganti mengikuti jenis dokumen yang dibuka. Setiap baris diperiksa terhadap Master Akun. Baris yang menaut project otomatis masuk ke Realisasi Biaya project tersebut; membatalkan dokumen mengeluarkannya lagi, dan dokumen yang dibatalkan bisa dipulihkan.
            </p>
          ),
        },
        {
          id: "pengajuan-kalibrasi",
          tags: "kalibrasi pengajuan papan vendor alat",
          title: "Pengajuan kalibrasi alat",
          lead: (
            <p>
              Dari Papan kalibrasi, ajukan kalibrasi untuk alat yang hampir habis masa berlakunya. Pengelola alat (QHSE) menindaklanjuti berurutan: ditinjau, dijadwalkan, diproses, di vendor, diterima, lalu selesai dengan masa berlaku baru. Saat status Diproses, email pengingat untuk alat itu berhenti. Pengaju menerima email setiap perubahan.
            </p>
          ),
        },
      ],
    },
    {
      title: "Lainnya",
      sections: [
        {
          id: "pengingat",
          tags: "pengingat email reminder template",
          title: "Pengingat email",
          lead: (
            <p>
              Pengingat dikirim 90, 60, 30, 14, 7, 3, 1, dan 0 hari sebelum tanggal berakhir sertifikat, sertifikasi personil, kalibrasi alat, dan target selesai project. Penerima
              adalah PIC data tersebut, dengan salinan ke atasan yang aktif di Pengaturan, Atasan. Isi email diatur di Pengaturan, Template email.
            </p>
          ),
        },
        {
          id: "istilah",
          tags: "istilah singkatan rab baseline addendum termin bapp bast spi cpi",
          title: "Daftar istilah",
          lead: (
            <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[10rem_1fr]">
              {[
                ["RAB", "Rencana anggaran biaya: rincian biaya yang direncanakan untuk menyelesaikan project."],
                ["Rencana awal (baseline)", "RAB, nilai kontrak, dan target selesai yang dikunci saat RAB pertama diunggah; pembanding untuk semua perubahan."],
                ["Addendum", "Perubahan kontrak: nilai, lingkup, atau target selesai."],
                ["Termin", "Bagian nilai kontrak yang ditagih pada tahap tertentu."],
                ["BAPP", "Berita acara penyelesaian pekerjaan."],
                ["BAST", "Berita acara serah terima."],
                ["PIC", "Penanggung jawab project; menerima pengingat email target selesai."],
                ["SPI", "Schedule Performance Index, di sistem disebut kinerja waktu."],
                ["CPI", "Cost Performance Index, di sistem disebut kinerja biaya."],
                ["LTIFR", "Lost Time Injury Frequency Rate, tingkat cedera hilang hari kerja per 1 juta jam kerja."],
                ["TRIR", "Total Recordable Incident Rate, tingkat seluruh cedera tercatat per 1 juta jam kerja."],
                ["Kurva S", "Grafik progres kumulatif terhadap waktu; bentuknya seperti huruf S karena pekerjaan lambat di awal dan akhir."],
                ["PKWT", "Perjanjian kerja waktu tertentu: kontrak pegawai PTT."],
                ["PTT", "Pegawai tidak tetap: PTT Reguler (organik) dan PTT Proyek (untuk satu project)."],
                ["LS", "Labour supply: tenaga dari perusahaan penyedia."],
                ["UMK", "Uang muka kerja; dipertanggungjawabkan lewat perjab."],
                ["Perjab", "Pertanggungjawaban UMK berisi rincian biaya per project."],
                ["COA", "Bagan akun: kode akun biaya 4 digit dan segmen 4 (pusat biaya)."],
                ["LNA", "Analisis kebutuhan pelatihan; di sistem disebut pengajuan pelatihan."],
                ["MCU", "Medical check-up."],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="font-semibold text-ink dark:text-slate-100">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          ),
        },
      ],
    },
    {
      title: "Pertanyaan umum",
      sections: [
        {
          id: "faq",
          tags: "faq pertanyaan umum bantuan tanya jawab " + FAQ.map((f) => `${f.q} ${f.tags ?? ""}`).join(" "),
          title: "Pertanyaan yang sering diajukan (FAQ)",
          lead: (
            <div className="space-y-3">
              <p>Jawaban singkat untuk pertanyaan yang paling sering muncul. FAQ juga dapat dibuka dari tombol bulat di pojok kanan bawah setiap halaman.</p>
              <FaqList />
            </div>
          ),
        },
      ],
    },
  ];


  const shellGroups: GuideGroup[] = groups.map((g) => ({
    title: g.title,
    sections: g.sections.map((sec) => ({
      id: sec.id,
      title: sec.title,
      tags: sec.tags,
      interactive: sec.interactive,
      content: (
        <>
          {sec.lead}
          {sec.figure}
          {sec.more && <More label={sec.moreLabel ?? "Lihat rincian"}>{sec.more}</More>}
        </>
      ),
    })),
  }));

  return (
    <>
      <Navbar title="Panduan" subtitle="Cara memakai sistem dan cara membaca setiap angka" adminName={session?.name || "Admin"} role={session?.role || "ADMIN"} />
      <PageBody>
        <GuideShell groups={shellGroups} />
      </PageBody>
    </>
  );
}
