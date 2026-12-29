# CBT TKA v5 — Vercel + Supabase (tanpa Apps Script)

`public/` tampilan · `api/rpc.js` + `lib/` server · `supabase/` database

## 1. Supabase
SQL Editor > New query > tempel seluruh `supabase/SETUP_SUPABASE.sql` > Run.
Salin Project URL dan kunci `service_role` (Project Settings > API Keys).

## 2. GitHub
Buat repository (boleh Private), lalu unggah ISI folder ini (bukan foldernya).

## 3. Vercel
Add New > Project > pilih repository > Framework Preset: **Other**.
Isi Environment Variables, lalu Deploy:

| Nama | Isi |
|---|---|
| SUPABASE_URL | https://xxxx.supabase.co |
| SUPABASE_SERVICE_KEY | kunci service_role (rahasia, jangan ditaruh di GitHub) |
| SALT | Ada akun lama: salin nilai SALT dari Script Properties Apps Script. Baru: teks acak panjang. Jangan diubah lagi. |
| ADMIN_PASSWORD | min. 8 karakter; hanya dipakai bila belum ada akun staf |

Login admin pertama: `STF-ADM-01` + ADMIN_PASSWORD, lalu ganti sandi di Pengaturan.

## 4. Cek
Daftar peserta, buat soal dan sesi, kerjakan ujian, lihat rekap.
Pengaturan lama (predikat, nama sekolah) perlu diisi ulang.
