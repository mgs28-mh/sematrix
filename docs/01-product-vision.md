# 01 — Visi Produk

## Konteks
Aplikasi ini dibuat untuk **kebutuhan tim** (ADR-010), tidak dijual. Source-nya GPL-3.0-or-later (ADR-063). Tujuannya satu alat yang menggantikan
SmartPLS dan LISREL/AMOS untuk pekerjaan analisis SEM tim, dengan hasil yang bisa dipertanggungjawabkan
dan laporan yang cepat jadi.

## Masalah yang diselesaikan
- Lisensi SmartPLS, LISREL, dan AMOS mahal dan per-seat untuk seluruh anggota tim.
- PLS-SEM dan CB-SEM ada di aplikasi berbeda, sehingga sulit membandingkan keduanya pada model yang sama.
- Output berupa tabel angka. Menafsirkan dan menulis laporan atau Bab IV memakan waktu dan rawan salah salin angka.
- Hasil antar anggota tim bisa berbeda karena versi software atau setting yang tidak konsisten.

## Pengguna (anggota tim)
| Peran | Kebutuhan |
|---|---|
| Analis (pengolah data) | Model cepat jadi, setting standar tim, fitur lanjutan (MGA, HOC, moderasi, invariance) |
| Penulis laporan | Tabel APA, narasi otomatis, export DOCX |
| Reviewer / supervisor | Buka file proyek, cek kelayakan model, lihat setting & versi yang dipakai |
| Anggota yang mahir R | Akses ke syntax lavaan/seminr dan console R untuk analisis custom |

## Nilai yang dikejar
1. **Hasil benar & bisa dipertanggungjawabkan**: perhitungan memakai paket R akademik (seminr, cSEM, lavaan) yang dicek
   terhadap angka SmartPLS yang tercetak di buku Hair et al. dan artikel. Targetnya paritas fungsional: default, tabel, dan
   angka sama sampai 3 desimal (ADR-030).
2. **Dua paradigma dalam satu app**, termasuk perbandingan PLS vs CB-SEM.
3. **Konsistensi tim**: setting default, profil threshold, dan template laporan yang seragam. Versi engine terkunci dan tercatat.
4. **Interpretasi otomatis berbahasa Indonesia dan Inggris** dengan sitasi threshold.
5. **Narasi Bab IV / Results** (ID & EN) dan tabel APA ke DOCX/XLSX.
6. **Offline** dan data tetap di laptop.

## Non-goals
- Bukan produk komersial: tanpa lisensi, payment, atau marketing.
- Bukan statistik umum ala SPSS di luar konteks SEM.
- Tidak meniru tampilan atau merek SmartPLS/LISREL.
- Tidak mendukung macOS/Linux; hanya Windows 10/11 x64 (ADR-011).
- Bukan cloud/kolaborasi realtime. Berbagi pekerjaan dilakukan lewat file `.smtr`.

## Metrik keberhasilan
- Semua tes kecocokan literatur dan crosscheck lulus untuk fitur yang dirilis.
- Anggota tim bisa menjalankan model PLS pertama dalam < 10 menit tanpa pelatihan panjang.
- Bootstrap 5000 subsample selesai ≤ 60 detik untuk model ukuran skripsi (5 konstruk, 200 responden) dan ≤ 120 detik untuk
  10 konstruk, 300 responden, di laptop 2 core (ADR-013).
- Tim berhenti memakai SmartPLS/LISREL untuk proyek baru dalam 1 bulan setelah rilis internal.

## Catatan PRD — Opsi Bahasa Inggris (EN)
- Selain Bahasa Indonesia (`id`, default), aplikasi menyediakan opsi **Bahasa Inggris (`en`) penuh** yang dapat diganti langsung dari UI (`ID | EN`).
- Opsi bahasa Inggris mencakup seluruh antarmuka (menu, kanvas, inspector, error/validasi), **interpretasi otomatis** (tooltip threshold & penjelasan), serta **generator narasi hasil (Chapter IV / Results)** dan ekspor dokumen DOCX.
