# 21: Rencana rilis publik

Untuk pemilik proyek dan agen yang menyiapkan SEMatrix agar bisa dibagikan **di luar tim**. Disusun 2026-11-27.

Sampai rencana ini selesai, SEMatrix tetap aplikasi internal (ADR-010). Status kerja harian tetap di
[20](20-status-dan-workflow.md); dokumen ini hanya mengurutkan pekerjaan **tambahan** untuk rilis publik dan menunjuk ke
ID yang sudah ada di sana (D, K, W).

Dokumen ini **bukan izin**. Setiap gerbang P dibuka oleh keputusan pemilik proyek, bukan oleh agen.

## 0. Ringkasan

```
P0 lisensi -> P1 angka -> P2 installer & distribusi -> P3 produk & dokumen -> P4 beta terbatas -> P5 rilis 1.0
```

| Fase | Inti | Pemblokir? |
|---|---|---|
| P0 | Tinjau ulang ADR-010: GPL terbuka atau tulis ulang engine | **ya, menentukan semua fase lain** |
| P1 | Angka bisa dipertanggungjawabkan di skripsi orang lain | ya |
| P2 | Installer teruji, bertanda tangan, saluran pembaruan publik | ya |
| P3 | Panduan, privasi, tempat lapor bug, sisa masalah UI | tidak, tapi wajib sebelum P5 |
| P4 | Beta untuk pengguna terpilih di luar tim | — |
| P5 | Rilis 1.0 | — |

## 1. Keputusan yang menunggu pemilik proyek

| ID | Keputusan | Pilihan | Saran |
|---|---|---|---|
| R1 | Lisensi distribusi (P0) | (a) source terbuka GPL-3, (b) tulis ulang engine tanpa paket GPL | (a): cepat, sesuai ADR-009 |
| R2 | Nama produk | tetap "SEMatrix" setelah cek merek, atau ganti | cek merek dulu |
| R3 | Cakupan rilis pertama | semua fitur, atau hanya fitur `verified_smartpls` + yang lolos D6 | fitur `r_only` diberi label "belum diverifikasi" |
| R4 | Sertifikat code signing | Windows: OV atau EV. macOS: Apple Developer ID + notarization (± USD 99/tahun). Siapa pemegang dan anggarannya | OV cukup untuk awal. macOS: lihat MD3 docs/22 |
| R5 | Saluran unduh dan pembaruan | GitHub Releases, situs sendiri, atau keduanya | GitHub Releases |
| R6 | Dukungan pengguna | GitHub Issues, email, forum | GitHub Issues + template laporan |
| R7 | Bahasa default publik | ID atau EN | ID tetap default, EN lengkap |

## 2. Fase

### P0. Lisensi (pemblokir)

Paket inti berlisensi GPL: seminr 2.6.0 (GPL-3), cSEM 0.7.1 (GPL-3), lavaan 0.7-3 (GPL ≥ 2), semTools 0.5-10 (GPL ≥ 2),
dan R sendiri. ADR-009 dan ADR-010 hanya mengizinkan bundel ini karena pemakaiannya internal.

Bila R1 = (a), GPL-3 terbuka:
- [ ] ADR baru yang menggantikan ADR-010: alasan, lisensi yang dipilih, dan konsekuensinya.
- [ ] File `LICENSE` (GPL-3) di akar repo dan header lisensi singkat di README.
- [ ] Periksa seluruh dependensi Python dan npm di `docs/LICENSES-generated.txt` untuk lisensi yang tidak cocok dengan GPL-3.
- [ ] Pastikan setiap rilis punya source yang bisa diunduh untuk tag yang sama, termasuk `renv.lock` dan script build.
- [ ] Bersihkan repo sebelum dibuka: riwayat git tanpa data responden, kredensial, atau path pribadi. Data pilot tidak pernah masuk repo (W3).
- [ ] Tinjau `docs/` dan teks UI: tidak ada aset, teks bantuan, atau tata letak SmartPLS yang tersalin (ADR-030).

Bila R1 = (b), tulis ulang engine: rencana terpisah dengan estimasi ± 5–6 bulan (ADR-009). P1–P5 menunggu.

**Selesai bila:** ADR baru disetujui, `LICENSE` ada, audit lisensi dependensi bersih.

### P1. Angka yang bisa dipertanggungjawabkan

Pengguna publik akan mengutip angka SEMatrix di skripsi. Ini risiko reputasi terbesar.

- [ ] **D6, tinjauan metodologi** oleh peneliti terhadap sumber asli (daftar di [20 §3](20-status-dan-workflow.md)).
  Termasuk ambang loading CB 0,50 dan entri pustaka yang ditulis dari ingatan agen.
- [ ] **W5.8, acuan tercetak:** bandingkan PLSc, MGA/MICOM, dan CVPAT dengan angka tercetak. Baca sisa 34 halaman PDF studi kasus Primer 3e.
- [ ] Tambah dataset acuan kedua (semua tabel saat ini diverifikasi pada satu dataset, K5).
- [ ] Label di UI, Bab IV, dan ekspor untuk tabel `r_only`, sesuai R3.
- [ ] Hilangkan sisa klaim "identik SmartPLS" di aplikasi dan dokumen publik.
- [ ] Jalankan seluruh tes validasi dan matriks bentuk model ([20 §7](20-status-dan-workflow.md) butir 4).

**Selesai bila:** D6 ditutup, setiap tabel yang tampil punya status verifikasi yang terlihat pengguna.

### P2. Installer dan distribusi

- [ ] **W2.3:** build installer, `scripts\check-packaged.py`, Windows Sandbox atau laptop bersih (D4), checklist manual docs/11.
- [ ] Uji Windows 10 dan Windows 11, nama user Windows non-ASCII, laptop 2 core (target bootstrap di W3).
- [ ] **Code signing (R4):** tanda tangani installer, `SEMatrix.exe`, dan engine PyInstaller. Ukur ulang peringatan SmartScreen dan Defender.
- [ ] **Saluran pembaruan publik (R5):** ganti pembacaan `latest.json` dari folder SMB dengan rilis HTTPS.
  - verifikasi **tanda tangan** installer, bukan hanya SHA-256 (K15);
  - pengecekan pembaruan bisa dimatikan, agar prinsip offline-first tetap terjaga;
  - folder SMB tetap didukung untuk tim internal.
- [ ] Halaman unduh menyebut ukuran (± 500–600 MB), syarat sistem, dan SHA-256.
- [ ] Catatan rilis per versi; versi naik setiap installer baru (D8).
- [ ] **macOS (ADR-061, docs/22):** `.dmg` arm64 dan x64 lulus checklist Mac bersih (docs/11). `latest.json` rilis publik
      memuat `files.mac-arm64` dan `files.mac-x64`.
- [ ] **Tinjau ulang MD3 sebelum P5:** app ad-hoc yang diunduh diblokir Gatekeeper ("Open Anyway" per versi). Untuk
      pengguna umum, Developer ID + notarization (R4) sangat disarankan.

**Selesai bila:** installer bertanda tangan terpasang bersih di Windows 10 dan 11, `.dmg` terpasang bersih di macOS arm64
dan x64, dan pembaruan dari rilis publik terbukti jalan.

### P3. Produk dan dokumen

- [ ] **W2.4:** buka DOCX dan XLSX di Word dan Excel, baca seluruh halaman PDF.
- [ ] Sisa masalah: K16 (nama berspasi dan sintaks lavaan), audit istilah ID/EN (W5.7), skor faktor CB-SEM (W5.4).
- [ ] **Panduan pengguna publik:** turunan dari [18](18-panduan-pengguna.md) tanpa konsep folder bersama tim;
  isi instalasi, alur PLS dan CB-SEM pertama, FAQ, batasan yang diketahui.
- [ ] **Pernyataan privasi:** data tidak pernah keluar dari komputer; satu-satunya koneksi keluar adalah pengecekan pembaruan, dan itu bisa dimatikan.
- [ ] **Lapor bug (R6):** template issue, dan cara melampirkan log dari `%APPDATA%\SEMatrix\logs` tanpa data responden.
- [ ] Profil tim: putuskan apakah tetap ada di versi publik atau disembunyikan di balik pengaturan lanjutan.
- [ ] Halaman Tentang: lisensi aplikasi, sitasi paket R, dan cara mengutip SEMatrix.

### P4. Beta terbatas

- [ ] **W3 selesai dulu:** pilot tim, 2–3 proyek nyata dengan jawaban yang diketahui.
- [ ] 10–20 pengguna terpilih di luar tim (dosen pembimbing, mahasiswa S2), dengan data mereka sendiri.
- [ ] Catat: selisih angka, langkah membingungkan, waktu sampai model pertama (target < 10 menit), crash.
- [ ] Perbaiki temuan pemblokir; temuan lain masuk backlog.

**Selesai bila:** dua minggu tanpa bug angka baru dan tanpa crash yang kehilangan pekerjaan.

### P5. Rilis 1.0

- [ ] Semua gerbang P0–P4 tertutup; docs/20 tidak lagi berisi pemblokir.
- [ ] Tag versi, installer bertanda tangan, source, catatan rilis, SHA-256.
- [ ] Ubah CLAUDE.md dan docs/01 dari "internal tim" menjadi status publik.

## 3. Yang tetap berlaku

- Semua aturan [20 §6](20-status-dan-workflow.md) dan prinsip di CLAUDE.md, terutama offline-first dan
  "tidak ada aksi yang membuang pekerjaan tanpa bertanya".
- Commit, push, build installer, pembelian sertifikat, dan publikasi apa pun dilakukan atas permintaan pemilik proyek.
- Perbaikan yang mengubah angka menaikkan `NUMBERS_REVISION`.
