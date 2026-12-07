# Integrasi HC Hub, SIMOB, KOMPAS (Kendari) dan Inventra Kalibrasi

Dokumen ini mencatat apa yang diambil dari keempat sistem, di mana letaknya di Reminder System, dan apa yang sengaja dibedakan. Prinsip: sistem berlaku untuk **semua cabang** (tidak ada nama cabang, pejabat, bidang, atau email yang tertanam di kode), **alur yang paling sederhana** dipilih bila ada dua alur serupa, dan **satu data satu tempat** (pegawai, project, alat, akun menjadi tabel induk).

## Cara memasang

1. Jalankan migrasi: `npx prisma migrate deploy` (empat migrasi baru: `20261206090000_hr_integration`, `20261206100000_kompas_hc_modules`, `20261206110000_multi_branch`, `20261206120000_branch_settings`). Migrasi cabang membuat satu cabang awal "Cabang Utama" (kode dari Pengaturan) dan memasukkan semua data lama ke cabang itu; semua pengguna lama menjadi pengguna pusat.
2. Buka **Sistem → Cabang**: ubah nama dan kode cabang awal, tambah cabang lain, dan isi penerima email per cabang. Lalu di **Pengguna**, tentukan cabang tiap pengguna (kosong = pusat).
3. **Pengaturan → SDM dan realisasi biaya** berisi aturan yang berlaku untuk semua cabang (batas peringatan kontrak, batas UMK) serta penerima pusat.
4. Master akun (COA, segmen 4, portofolio dan jasa) terisi otomatis saat menu **Master Akun** atau **Realisasi Biaya** pertama kali dibuka.
5. Pengingat SDM berjalan di job harian yang sama dengan pengingat lain (`/api/cron/...`).

## Peta modul

| Sumber | Fitur | Lokasi di Reminder System | Tabel |
| --- | --- | --- | --- |
| HC Hub Pegawai.gs | Database pegawai 4 jenis, biodata, NIK tersamar | Personil › Karyawan, Detail Pegawai | `Employee` (diperluas) |
| HC Hub PKWT.gs | Kontrak awal, perpanjangan, amandemen; nomor `0001/<kode>-<romawi>/HC/<tahun>` | Detail Pegawai › Kontrak; Personil › Kontrak Pegawai | `EmployeeContract` |
| HC Hub Modul.gs | Pengingat kontrak H-60, H-30, Expired (s.d. 90 hari), sekali per level | Email ringkasan harian, Tugas Saya, Kontrak Pegawai | `HrReminderLog` |
| HC Hub Modul.gs | Resign / PHK, nonaktif otomatis pada tanggal efektif atau saat surat diunggah | Detail Pegawai, tab Resign / PHK | `EmployeeTermination` |
| HC Hub sheet Asesmen | Asesmen psikologi 2 tahun, wajib PTT Reguler | Detail Pegawai › Pengembangan | `EmployeeAssessment` |
| HC Hub Kompensasi.gs | Rumus Excel pusat, BAST, unggah TTD, dibayar, rekap Excel | Kontrak Pegawai › Kompensasi | `EmployeeCompensation` |
| HC Hub PKWT.gs | Formulir Rincian PKWT (Excel format pusat) | Kontrak Pegawai › Semua kontrak (pilih, unduh) | dari `EmployeeContract` |
| HC Hub Coaching, MCU, LMSAnggaran | Coaching triwulan, MCU, anggaran pelatihan | Personil › Pengembangan | `EmployeeCoaching`, `EmployeeMcu`, `TrainingBudget` |
| SIMOB hitungStatusBrevet | Status brevet lengkap | Sertifikasi Personil | `PersonnelCertification` (diperluas) |
| SIMOB perpanjangan | Perpanjang / tandai perlu / tidak perlu; data lama jadi riwayat bertaut | Sertifikasi › Perlu keputusan perpanjangan | `renewedFromId` |
| SIMOB kunciIdentikBrevet_ | Tolak data identik | Simpan sertifikasi | - |
| SIMOB LNA | Pengajuan pelatihan → jadwal → hasil → konversi ke sertifikasi; perjanjian pelatihan | Personil › Pengembangan › Pengajuan pelatihan | `TrainingRequest`, `TrainingParticipant` |
| SIMOB rekap Kabid | Kontrak berakhir sebelum sertifikasi/penugasan | Penugasan Personil, Tim project | - |
| KOMPAS Master.gs | COA 9 seksi, akun non-biaya, segmen 4, portofolio/sub/jasa | Sistem › Master Akun | `CoaAccount`, `CostCenterCode`, `MasterPortfolio` |
| KOMPAS saveRbo_impl | UMK (buka, perjab, aturan), PR, Vendor, PTT, SPPD; pembatalan beralasan | Project › Realisasi Biaya | `CostDocument`, `CostDocumentLine` → `ProjectExpense` |
| Inventra 01–07 | Pengajuan kalibrasi berurutan, papan tahap, pengingat berhenti saat Diproses | Peralatan › Kalibrasi Alat (Papan, Pengajuan) | `CalibrationRequest`, kolom `reminderProcessed*` |

## Matriks peran (perubahan)

| Peran | Tambahan hak |
| --- | --- |
| Human Capital | Pegawai, kontrak, resign/PHK, asesmen, kompensasi, sertifikasi dan perpanjangan, pengajuan pelatihan (menjadwalkan, hasil, konversi), coaching, MCU, anggaran pelatihan |
| Keuangan, PM | Dokumen Realisasi Biaya; Keuangan/Admin dapat mengabaikan aturan UMK |
| QHSE | Tindak lanjut pengajuan kalibrasi |
| Semua peran yang dapat mengubah data | Mengajukan kalibrasi dan mengajukan pelatihan |
| Admin pusat | Pengaturan bersama (Pengaturan umum, template email, divisi, kategori, Master Akun, layanan), daftar cabang, pengguna dan atasan semua cabang |
| Admin cabang | Pengguna, atasan, dan penerima email cabangnya sendiri (Pengaturan › Penerima email cabang); Log Audit cabangnya |

## Satu instalasi, data per cabang (v74)

- Tabel `Branch`; kolom `branchId` pada `User`, `Employee`, `Project`, `Equipment`, `Certificate`, `CostDocument`, `TrainingRequest`. Data turunan (kontrak, sertifikasi personil, biaya, tahapan project, pengajuan kalibrasi, dan lainnya) ikut cabang induknya.
- Pembatasan dipasang di satu tempat, `src/lib/branch-scope.ts`, lewat extension Prisma di `src/lib/prisma.ts`: setiap query di dalam request pengguna cabang otomatis disaring ke cabangnya, dan data baru otomatis diberi cabang aktif. Proses tanpa pengguna (cron) melihat semua cabang.
- Pengguna pusat memilih cabang di header (pilihan disimpan di cookie). Bila hanya ada satu cabang, data baru pengguna pusat otomatis masuk ke cabang itu.
- Nomor kontrak dan BAST memakai kode cabang pegawai dan urutannya berjalan per cabang. Email pengingat SDM dikirim per cabang (penerima cabang, lalu pengguna HC cabang, lalu penerima pusat). Laporan mingguan pusat tetap berisi semua cabang; cabang yang mengisi penerima laporan mingguan menerima laporan berisi data cabangnya saja.
- Keunikan NPP, nomor sertifikat, nomor project, dan nomor kontrak tetap berlaku di seluruh cabang. Nama klien unik per cabang (klien yang sama boleh terdaftar di dua cabang).
- Klien, akun portal, dan permohonan ikut cabang klien. Portal klien tidak terkena pembatasan cabang pegawai.
- Atasan punya cabang: atasan cabang menerima tembusan reminder data cabangnya, atasan pusat (tanpa cabang) menerima tembusan semua cabang.
- Pengaturan bersama hanya diubah pusat; menunya disembunyikan untuk pengguna cabang. Yang diatur cabang sendiri hanya penerima email, atasan, dan pengguna.
- Log Audit dan notifikasi (termasuk sertifikasi personil dan permohonan klien) dipisah per cabang.

## Perbaikan setelah integrasi (v74)

| No | Perbaikan | Lokasi |
| --- | --- | --- |
| 1 | NIK, NPWP, rekening tidak pernah dikirim utuh ke halaman; dibuka lewat tombol (HC/Admin) dan dicatat di Log Audit. Upah dan kompensasi hanya HC, Keuangan, Admin. Unduhan berisi data pribadi tercatat. | `src/lib/privacy.ts`, `/api/employees/[id]/private` |
| 2 | Impor pegawai dan kontrak terakhir dari Excel (template, periksa, simpan; cocok NPP → NIK → email) | Karyawan › Impor Excel, `src/lib/employee-excel.ts` |
| 3 | Peringatan biaya ganda di dokumen realisasi; impor biaya Excel menandai dan melewati bukti yang sudah tercatat | `findDuplicateExpenses`, `project-cost-import.ts` |
| 4 | PM project ditembuskan pada pengingat kontrak PTT Proyek | `runHrReminders` |
| 5 | Laporan mingguan (email dan PDF) dan Dasbor memuat kontrak PTT, asesmen, kompensasi, UMK terbuka, pengajuan kalibrasi | `src/lib/weekly-sdm.ts` |
| 6 | Coaching wajib mulai triwulan setelah tanggal masuk | `coachingRequired` |
| 7 | Notifikasi di aplikasi untuk pengajuan kalibrasi | `syncCalibrationNotification` |
| 8 | Data contoh juga berisi kontrak, asesmen, coaching, MCU, pengajuan pelatihan, UMK, dan PR | `ensureDemoHr` |
| 9 | Pembatalan pengajuan pelatihan memakai dialog, bukan prompt peramban | Pengembangan |
| 10 | Label alat "Bidang / unit pemilik" | Form dan detail peralatan |

## Selisih terhadap sistem asal (dan alasannya)

- **Tampilan** mengikuti Reminder System, bukan Kendari (arahan pengguna).
- **Persetujuan berlapis** (Kabid lalu HC) di perpanjangan brevet dan entri data disederhanakan menjadi satu keputusan oleh peran Human Capital.
- **Pengajuan PKWT batch** tidak dibuat sebagai alur terpisah: kontrak dicatat langsung per pegawai, dan formulir Excel pusat dibuat dari kontrak terpilih. Draft PKWT dari templat resmi Rev09 belum dibuat (menunggu izin pemakaian templat).
- **BAST** dibuat sebagai PDF umum dengan terbilang; templat resmi pusat belum dipakai.
- **Bidang dan portofolio pegawai** diisi bebas dengan saran isian, bukan daftar Kendari.
- **Realisasi LMS** dihitung dari biaya Sertifikasi Personil (termasuk hasil pengajuan pelatihan), bukan tabel terpisah.
- **Pengingat kalibrasi** memakai tahap Reminder System (H-90 … H-0), setara 3/2/1 bulan lalu harian.

## Belum siap produksi

- Impor PR dari ERP, impor nota perjab dari Excel dengan pencocokan otomatis, impor pendapatan, RAB Usaha tahunan.
- Arsip ZIP otomatis dan penghapusan setelah masa retensi (60 bulan pegawai, 10 tahun RAB, 1 tahun brevet).
- Master Akun, kategori, dan template email masih berlaku sama untuk semua cabang (sengaja, agar seragam).
