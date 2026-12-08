# LaporWarga

Platform pelaporan masalah lingkungan & fasilitas umum — **Laporkan · Pantau · Selesaikan**.
Dibangun dengan **Next.js 14 (App Router)**, **MySQL/MariaDB (XAMPP)**, dan **Tailwind CSS**, mengikuti
`PRD_LaporWarga_v1.2.pdf` dan `API_Specification_LaporWarga_v1.2.pdf` (termasuk addendum v1.2: penugasan bertingkat,
penundaan/deferred, pengesahan penyelesaian oleh Admin Dinas, dan keberatan warga).

## Menjalankan

1. Buka **XAMPP Control Panel** → **Start MySQL** (Apache tidak diperlukan).
2. Salin konfigurasi lalu sesuaikan bila perlu (default XAMPP: user `root` tanpa password):
   ```bash
   copy .env.example .env.local      # Windows (atau: cp .env.example .env.local)
   ```
   Ganti `JWT_SECRET` dengan string acak panjang.
3. Instal dependensi & siapkan database (membuat DB `laporwarga`, tabel, dinas, kategori + pemetaannya, dan akun demo).
   Pada database versi lama, perintah yang sama sekaligus **memigrasikan** skema ke v1.2 (aman dijalankan berulang):
   ```bash
   npm install
   npm run db:setup
   ```
4. Jalankan:
   ```bash
   npm run dev          # mode pengembangan → http://localhost:3000
   # atau produksi:
   npm run build && npm start
   ```
   > Jangan menjalankan `npm run dev` bersamaan dengan `npm start` — keduanya memakai folder `.next` yang sama.

### Akun demo (password `password123`)

| Role | Email |
|---|---|
| Admin LaporWarga | admin@laporwarga.test |
| Admin Dinas | adminpupr@, admindlh@, admindishub@, adminperkim@laporwarga.test |
| Petugas | petugas@laporwarga.test (PUPR), petugas2@laporwarga.test (DLH) |
| Masyarakat | warga@laporwarga.test (atau daftar sendiri di `/register`) |

## Tampilan per role

| Role | Tema | Menu |
|---|---|---|
| Masyarakat | Hijau, sidebar terang + navigasi bawah di ponsel | Beranda, Buat Laporan, Laporan Saya, Laporan Publik, Notifikasi, Profil |
| Petugas | Biru tua "Panel Petugas" | Dashboard tugas, Tugas Saya (mulai tangani, kirim bukti penyelesaian) |
| Admin Dinas | Teal "Panel Admin Dinas" | Dashboard dinas, Laporan Dinas (tunjuk/ganti petugas, kembalikan ke admin, sahkan atau kembalikan hasil pekerjaan), Petugas Dinas |
| Admin | Indigo/slate "Panel Administrator" | Dashboard lintas dinas, Semua Laporan (periksa, verifikasi/tolak, salurkan/alihkan dinas, tunda, aktifkan kembali, visibilitas), Keberatan Warga, Dinas, Pengguna, Kategori & Pemetaan, Statistik & Ekspor, Audit Log |

## Halaman depan (tanpa login)

| Fitur | Sumber data |
|---|---|
| Cek status lewat nomor laporan | `GET /api/v1/landing/track/{nomor}`: hanya status & tanggal |
| Statistik transparansi | `GET /api/v1/landing/stats`: angka gabungan |
| Sudah diselesaikan (foto sebelum/sesudah) | `GET /api/v1/landing/resolved`: hanya laporan **publik** + foto yang ditandai layak tampil |
| Peta sebaran | `GET /api/v1/landing/map`: hanya laporan **publik** |
| Pengumuman | `GET /api/v1/announcements`: dikelola admin di menu **Pengumuman** |
| Panduan & FAQ | statis |

Endpoint di atas adalah tambahan di luar `openapi.yaml` dan melonggarkan Asumsi no. 2 (laporan publik hanya untuk pengguna login) khusus untuk halaman depan.
Agar laporan muncul di "Sudah diselesaikan" dan peta, admin harus membuka laporan → **Atur visibilitas publik** → pilih **Publik** dan centang foto (termasuk foto penyelesaian).

## Struktur

```
app/
  api/v1/...          # endpoint REST v1.2 (dasar + addendum)
  (auth)/             # login, register
  (app)/              # halaman setelah login (dashboard, laporan, publik, notifikasi, profil, admin/*)
  storage/[...path]   # menyajikan foto yang diunggah
components/           # UI (AppShell per role, peta Leaflet, galeri, timeline, komentar, aksi per role)
lib/server/           # koneksi DB, JWT, validasi, upload, notifikasi, audit log
lib/client/           # pemanggil API (auto refresh token), konstanta
database/schema.sql   # skema MySQL
scripts/setup-db.mjs  # pembuatan DB + data awal
storage/              # foto unggahan (tidak di-commit)
```

## Alur laporan (v1.2)

| Dari | Ke | Pelaku | Endpoint |
|---|---|---|---|
| submitted | under_review | admin | `PATCH /reports/{id}/status` |
| under_review | verified / rejected (alasan wajib) | admin | `PATCH /reports/{id}/status` |
| verified | assigned_to_department | admin | `POST /reports/{id}/department-assignment` |
| assigned_to_department | assigned_to_officer | department_admin | `POST /reports/{id}/officer-assignment` |
| assigned_to_department / assigned_to_officer | returned (alasan wajib) | department_admin | `POST /reports/{id}/return` |
| returned | deferred (alasan + estimasi tahun wajib) | admin | `POST /reports/{id}/defer` |
| returned | under_review / verified | admin | `PATCH /reports/{id}/status` |
| deferred | under_review / verified | admin | `POST /reports/{id}/reactivate` |
| assigned_to_officer | in_progress | officer yang ditugaskan | `PATCH /reports/{id}/status` |
| in_progress | pending_verification (foto wajib) | officer yang ditugaskan | `POST /reports/{id}/resolution-submissions` |
| pending_verification | resolved / in_progress (catatan wajib) | department_admin dinas pemilik | `POST /reports/{id}/resolution-review` |
| resolved | under_review | admin (keberatan diterima) | `POST /objections/{id}/review` (`reopen`) |

Endpoint tambahan v1.2: `/departments` (CRUD, dinas dengan riwayat hanya dinonaktifkan), `/departments/{id}/officers`,
`/officers` (dikelola Admin Dinas pada dinasnya sendiri), `/reports/{id}/objections`, `GET /objections` (antrean admin),
dan pemetaan kategori → dinas lewat `department_ids` pada `/categories`. `POST/PUT /reports/{id}/assignment` lama dihapus;
`GET /reports/{id}/assignment/history` tetap ada dan kini memuat penyaluran dinas serta penugasan petugas.

Perubahan database: tabel baru `departments`, `category_departments`, `resolution_submissions`, `report_objections`;
`assignments` → `report_assignments` (+ `department_id`, `assignment_type`); `users.role` + `department_admin` dan
`users.department_id`; `reports` + status v1.2, `department_id`, kolom returned/deferred; `status_histories.actor_role`.

## Catatan implementasi

- Transisi di luar alur → `422 INVALID_STATUS_TRANSITION`; role tak berwenang → `403 FORBIDDEN_ROLE`;
  aktor/petugas di luar dinas → `403 DEPARTMENT_SCOPE_MISMATCH`. Role dan `department_id` selalu diambil dari sesi, bukan body.
- Admin Dinas hanya mengakses laporan dinasnya; petugas hanya laporan yang ditugaskan kepadanya.
- Setiap perubahan status ditulis dalam transaksi bersama `status_histories` (append-only), `audit_logs`, dan notifikasi.
- Pengembalian dari dinas juga diperbolehkan saat petugas sudah ditunjuk namun belum mulai menangani (`assigned_to_officer`),
  agar kasus anggaran yang baru diketahui setelah penunjukan tetap bisa dikembalikan.
- Nomor laporan berformat `LW-YYYYMMDD-0001-K7QX`: kode acak 4 karakter di akhir mencegah nomor ditebak berurutan
  (berbeda dari pola di `openapi.yaml`, yang perlu disesuaikan menjadi `^LW-[0-9]{8}-[0-9]{4,}-[A-Z2-9]{4}$`).
  `npm run db:setup` otomatis memberi kode pada nomor format lama.
- `POST /reports` wajib header `Idempotency-Key`; laporan, foto, dan riwayat awal disimpan dalam satu transaksi.
- Laporan yang tidak boleh dilihat dijawab `404`. Identitas pelapor tidak pernah tampil di laporan publik.
- Waktu disimpan UTC dan dikembalikan dalam format ISO 8601 `+07:00` (WIB).
- Foto disajikan lewat URL acak (UUID) tanpa pemeriksaan login, karena tag `<img>` tidak dapat mengirim token.
- Rate limit disimpan di memori (cukup untuk satu server).
- **Pembaruan real-time** lewat Server-Sent Events di `GET /api/v1/stream` (header `Authorization`; klien memakai fetch streaming).
  Setelah transaksi berhasil commit, server mengirim sinyal `notification`, `report`, `comment`, atau `objection` hanya ke
  pengguna yang berhak (pelapor, dinas, petugas terkait, admin). Halaman lalu memuat ulang datanya lewat API biasa, sehingga
  isi laporan tidak pernah dikirim lewat stream. Koneksi ditutup tiap 10 menit untuk memeriksa ulang token, lalu tersambung
  otomatis. Event bus disimpan di memori, jadi cukup untuk satu proses server; untuk beberapa instance perlu Redis pub/sub.
- Peta memakai OpenStreetMap; tombol "Isi alamat dari peta" memakai Nominatim (butuh internet).
