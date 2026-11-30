# 12 — Roadmap

Opsi B (ADR-009): perhitungan via paket R, untuk pemakaian internal tim (ADR-010). Acuan perilaku SmartPLS 4 (ADR-012),
dengan target paritas dan cara pembuktiannya di ADR-030.
Estimasi untuk 1–2 developer: **± 4,5–5 bulan sampai v1.0**, dengan rilis internal v0.5 di sekitar minggu ke-9 (ADR-029).

> **Antrean aktif: [20-status-dan-workflow](20-status-dan-workflow.md).** Centang di bawah adalah riwayat, dan sebagian belum
> sesuai spesifikasi penuh. Bila berbeda, ikuti docs/20.

## Fase 0 — Perencanaan & spike (± 2 minggu)
- [x] Visi, arsitektur, spesifikasi (`docs/`)
- [x] Acuan hasil: sumber gratis (ADR-008); engine: paket R (ADR-009); internal tim (ADR-010)
- [x] Pertanyaan terbuka diputuskan (ADR-012 s.d. ADR-029)
- [x] Install R + seminr, cSEM, lavaan, semTools, nanoparquet di mesin developer (renv + snapshot Posit PPM bertanggal):
  R 4.4.3; seminr 2.6.0, cSEM 0.7.1, lavaan 0.7-3, semTools 0.5-10, nanoparquet 0.5.2, jsonlite 2.0.0; snapshot 2026-11-02;
  `rworker/renv.lock`
- [ ] **Spike teknis**, yang memverifikasi semua klaim bertanda *(verifikasi)* di docs:
  - R portable (silent install ke folder) berjalan dari folder app di VM Windows bersih;
  - ukuran library hasil `renv::restore()` dan status CRAN setiap paket;
  - nama fungsi dan argumen di tabel 04/05;
  - Corporate Reputation di seminr dibandingkan dengan angka Hair et al. (2022): loading, path, reliabilitas, HTMT, R², f²;
  - konvensi p-value bootstrap (df) terhadap tabel bootstrap Hair (ADR-014);
  - bootstrap berpotongan: determinisme 1/2/8 node, kesetaraan dengan satu panggilan, waktu 5000 subsample;
  - kanal protokol `@@SEMATRIX@@` dan path non-ASCII;
  - perilaku SmartPLS 4: initial weights, model fit saturated, default HOC, fixed seed, penghapusan blindfolding;
  - ~~cara `bootstrap_model()` seminr men-seed replikasi~~ selesai, hasil di ADR-013;
  - angka moderasi two-stage dan HOC seminr dibandingkan dengan angka SmartPLS tercetak di Hair (standardisasi product term);
  - model fit cSEM (SRMR, d_ULS, d_G, χ², NFI; saturated & estimated) dibandingkan dengan angka SmartPLS tercetak;
  - ketersediaan cSEM `testCVPAT()` dan seminr `summary()$descriptives` di versi terkunci.
- [ ] Kumpulkan dataset referensi + ketik angka literatur
- [ ] Inventaris acuan SmartPLS tercetak per fitur v1 (Hair 2022, Hair 2024, artikel open access) dan tandai fitur yang
  hanya bisa `r_only` (ADR-030)

**Status spike (2026-11-14):**
- Selesai: nama fungsi dan argumen seminr, cSEM, lavaan, semTools (hasil di 04 §5 dan 05 §4); cSEM = seminr pada setting
  yang sama; contoh lavaan cocok dengan tutorial; seed dan determinisme bootstrap (ADR-013); CI dan STDEV (ADR-014).
- Temuan yang mengubah rancangan: `.PLS_modes` wajib eksplisit di cSEM; Q²predict dihitung sendiri; `doFloodlightAnalysis`
  tidak ada; `testCVPAT` membandingkan dua model; waktu bootstrap 5000 = 116–149 detik (di atas target).
- Pencocokan dengan SmartPLS 4 (studi kasus Primer edisi 3, gratis): **107/109 angka cocok** sampai 3 desimal; bootstrap dan
  PLSpredict setara; df p-value = B − 1 (ADR-014). Kriteria "kecocokan seminr vs angka Hair" **terpenuhi**. PLSpredict harus
  memakai `predict_EA`.
- Waktu bootstrap 5000 (10 konstruk, n = 300, laptop 2 core): 85 detik dalam satu panggilan, ± 102 detik dalam 5 potongan.
  Diputuskan di ADR-013: default tetap 5000, paling banyak 5 potongan, target waktu direvisi.
- Fitur lanjutan sudah dijalankan (model fit saturated/estimated, Q²predict, CVPAT, HOC, MGA, MICOM, PLSc) dan deterministik,
  tetapi **tanpa angka SmartPLS pembanding**, jadi berstatus `r_only`. HOC v1 = two-stage saja (ADR-020).
- lavaan: GFI dihitung sendiri agar sama dengan AMOS (ADR-028); DWLS butuh `ordered` eksplisit; `compRelSEM` perlu `unlist()`.
- Kanal protokol `@@SEMATRIX@@` dan path berspasi, beraksen, dan CJK: **lulus** pada prototipe Python ↔ R (JSON `ensure_ascii`,
  Parquet nanoparquet, stdout liar tidak merusak protokol).
- Ukuran: R 182 MB + library 271 MB (110 paket). Setelah pangkas (± 65 MB dokumentasi paket, ± 43 MB dokumentasi R) ± 345 MB,
  sehingga total terpasang diperkirakan ± 525–550 MB. Kriteria ≤ 800 MB **terpenuhi** (perkiraan, installer belum dibuat).
- **Belum, baru bisa saat installer ada:** R portable di VM Windows bersih.

**Kriteria lanjut/berhenti spike:**
| Kriteria | Lanjut | Bila gagal |
|---|---|---|
| Kecocokan seminr vs angka Hair (2022) | semua metrik inti dalam toleransi pembulatan | cari penyebab (setting); bila tidak bisa disamakan, catat di ADR-005 dan beri tahu tim. Gagal pada path/loading berarti berhenti dan meninjau ulang ADR-009 |
| Bootstrap 5000 di laptop tim terlemah (2 core) | ≤ 60 detik untuk 5 konstruk, n = 200; ≤ 120 detik untuk 10 konstruk, n = 300 (ADR-013). **Terpenuhi:** 43 dan ± 102 detik | profil ulang; pertimbangkan default 2000 *(diputuskan tim)* |
| Ukuran terpasang | ≤ 800 MB | pangkas library, ganti paket berat, atau terima dengan catatan |
| Paket penting (seminr, cSEM, lavaan, semTools) | tersedia di snapshot dan jalan di R terkunci | pasang versi archive; fitur cSEM yang tidak jalan mundur ke v1.5 |

## Fase 1 — Fondasi (± 3 minggu)
**Kemajuan (2026-11-15):**
- [x] R worker: loop NDJSON, penanda protokol, `prepare_data()`, `pls_estimate` (seminr), helper tabel
- [x] Orkestrator: ModelSpec + validasi, id aman, klien R worker (kill beserta child), adapter seminr, katalog 15 tabel,
  normalisasi Result, `run_pls`
- [x] Tes: 15 unit (tanpa R) + 11 validasi (literatur SmartPLS 4, protokol, nama kolom aneh, path non-ASCII); ruff dan mypy
  strict bersih
- [x] `pls.bootstrap`: potongan adaptif (maksimum 5), progress + perkiraan sisa waktu, statistik ADR-014 di `resample.R`;
  tabel path, efek total dan tidak langsung, loading, weight, HTMT. Tes: pembagian potongan tidak mengubah angka, seed
  menentukan distribusi, SE dalam 5% dari SmartPLS 4 dan keputusan signifikansi sama
- [x] `pls.predict`: `predict_EA`, 10 fold × 10 repetisi, Q²predict dihitung sendiri. Tes: RMSE PLS dan LM dalam 0.01 dari
  SmartPLS 4, seed sama → identik
- Waktu di laptop 2 core (model Corporate Reputation lengkap, 8 konstruk, 31 indikator): bootstrap 5000 ± 120–190 detik,
  PLSpredict ± 43 detik. Bootstrap model ini **di atas** target 120 detik; menambah core tidak membantu PLSpredict
- [x] BCa (`boot::boot.ci` di atas resample seminr, ADR-033), tabel `boot_*_bca`; perbaikan `boot_htmt` yang sebelumnya kosong
- [ ] CVPAT vs IA/LM ditunda ke v1.5 (tidak ada di seminr/cSEM, ADR-033); ~~`predict_lv`~~ (selesai, ADR-055); bootstrap "Complete" = v1.5 (ADR-030)
- [x] Rumus one-tailed (p = setengah two-tailed, CI alpha / 1 - alpha) teruji di testthat; [ ] belum ada acuan SmartPLS
  tercetak untuk one-tailed
- [x] Server JSON-RPC (`python -m sematrix`): `engine.hello`, `engine.shutdown`, `data.import` (CSV/TXT), `model.validate`,
  `pls.run`, `pls.bootstrap`, `pls.predict`, `job.cancel`, `result.get`, `result.release`; notifikasi `job.progress`,
  `job.done`, `job.failed`. Antrean satu job per waktu pada satu R worker warm; cancel mematikan worker beserta child-nya
  lalu job berikutnya memakai worker baru. Tes lewat proses sidecar sungguhan (7 tes)
- [x] `data.import` XLSX/SAV (kode missing numerik seperti -99 juga dikenali di XLSX)
- [x] `data.describe`: deskriptif per indikator (psych, type 2), Cramér-von Mises (nortest), Mardia, ringkasan missing;
  tombol di tab Data. Kecocokan skewness/kurtosis dengan SmartPLS belum terverifikasi (`r_only`)
- [x] `data.transform` (reverse code, skor, log + undo; `transforms.json` di `.semproj`)
- [x] Interpretasi berbasis aturan (`interpret/rules/hair2022.yaml`), narasi Bab IV ID/EN, export DOCX dan XLSX, simpan/buka
  `.semproj` dengan cek `revision`. Tes memastikan setiap aturan, tabel narasi, dan tabel DOCX ada di katalog (2026-11-15:
  7 dari 12 aturan sebelumnya tidak pernah aktif karena nama tabel salah)
- [x] Skema JSON untuk RPC + tipe TypeScript hasil generate (ADR-032)
- [ ] Pool lebih dari satu worker, timeout per job dari setting
- [x] Aplikasi Electron + React (`app/`): proses utama dengan sidecar Python dan IPC bertipe (contextIsolation, sandbox,
  CSP), import CSV, penyusun model berbasis form (kelompokkan otomatis menurut prefix, mode konstruk, jalur, validasi
  langsung), tombol PLS Algorithm / Bootstrapping / PLSpredict dengan progress, perkiraan sisa waktu, dan batal, report
  bergaya SmartPLS (kelompok tabel, judul dan kolom SmartPLS, salin sebagai TSV), panel info analisis, ID/EN, tema
  terang/gelap. Satu-satunya pemformat angka layar: `lib/format.ts`. Tes: 6 vitest + `npm run smoke` (end-to-end)
- [x] Kanvas model React Flow: seret indikator, tarik jalur, ubah nama dan jenis konstruk, kelompokkan otomatis, rapikan,
  overlay koefisien / p / loading / weight / R² (rincian di 07). Tes: 11 vitest (tata letak, overlay) dan smoke yang
  memeriksa label di kanvas serta hilangnya angka saat model berubah
- [x] Undo/redo kanvas, export diagram SVG/PNG, heatmap tabel hasil, simpan proyek `.semproj`
- [x] Kanvas lanjutan: moderasi, HOC
- [x] Tes unit R (testthat 3.3.2 di `renv.lock`: `rworker/tests/testthat.R`), workflow CI Windows
  (`.github/workflows/ci.yml`; repo git sendiri di `D:\project\sem` sejak 2026-11-16, remote GitHub private sejak 2026-11-16)
- [x] Lint/format app: oxlint + Prettier (ADR-031), `npm run check`
- [x] Log dan paket diagnostik (ADR-027): `engine.log` + `app.log`, rotasi 5 × 10 MB, ZIP tanpa data kecuali dicentang
- [x] R portable (`scripts/build-r-portable.ps1`, ± 311 MB, hanya paket runtime), engine PyInstaller one-folder
  (`scripts/build-engine.ps1`, ± 160 MB), installer NSIS per-user + asosiasi `.semproj` (`scripts/build-installer.ps1`),
  cek pasca-build `scripts/check-packaged.py` (PLS lewat engine beku + R portable = angka SmartPLS 4)
- [ ] Uji installer otomatis di Windows Sandbox (`scripts/test-sandbox.ps1` siap, docs/11; belum dijalankan karena fitur Sandbox perlu
  diaktifkan admin), checklist manual di laptop tim
- [x] Cek `latest.json` saat start (`app.check_update`, ADR-026)

- Monorepo, lint, CI Windows
- Electron ↔ Python ↔ R worker (NDJSON), pool warm, cancel (kill & respawn), log
- `scripts/build-r-portable.ps1` + PyInstaller + NSIS, sehingga installer kosong bisa start di Windows bersih
- Kanal protokol (ADR-017), identifier aman (ADR-016), log & paket diagnostik (ADR-027), katalog tabel (ADR-018)
- `data.import` (CSV/XLSX/SAV, tipe & peran kolom), data grid, deskriptif & normalitas (MVN), missing report
- **M1:** app terinstal di laptop tim, import data, lihat deskriptif.

**Kemajuan Fase 2a/2b yang dikerjakan lebih awal (2026-11-15):**
- [x] Moderasi two-stage / product indicator / orthogonal (seminr `interaction_term`), efek sederhana moderator → DV
  ditambahkan otomatis, simple slope (−1 SD / rata-rata / +1 SD). Tes: CUSA×SC → CUSL = −0.071, CUSA → CUSL = 0.467,
  SC AVE/rho_A sama dengan Primer 3e bab 7; CI BCa interaksi dalam 0.015 dari CI bias-corrected tercetak
- [x] Specific indirect effect (1–4 mediator) + klasifikasi mediasi Zhao et al. (2010); tes: nilai dan tipe mediasi = Primer
- [x] Hipotesis H1..Hn (langsung, mediasi, moderasi; arah positif/negatif/tanpa arah), tabel `hypothesis_tests`,
  editor di panel Model; keputusan memakai α dan tail setting bootstrap
- [x] Narasi Bab IV: gambaran responden, deskriptif, kolinearitas, f², SRMR, hipotesis, mediasi, moderasi; semua ambang dari
  profil `hair2022.yaml`; DOCX dengan tabel APA 7 (garis horizontal saja, catatan CI)
- [x] Transformasi data (reverse code, skor rata-rata/jumlah, log + undo) dan tabel frekuensi demografi
- [x] Model fit SRMR, d_ULS, d_G, χ², NFI (cSEM) dengan cek `ENGINE_MISMATCH`; aturan SRMR < 0.08
- [x] HOC two-stage (seminr `higher_composite`), korelasi variabel laten
- [x] Status verifikasi per tabel (ADR-030) di katalog dan UI; α dari bootstrap dipakai di kanvas, Inspector, tabel
- [x] Folder job sisa crash dibersihkan saat engine start
- [x] PLSc & PLSc bootstrapping (`pls.plsc`, `pls.plsc_bootstrap`, ADR-035)
- [x] MGA/MICOM, redundancy analysis, HTMT2, CVPAT dua model (ADR-036/037), rekomendasi perbaikan, chart, tab kode R, About,
  `latest.json`, label nilai SPSS, pilih sheet XLSX di UI, dialog konflik proyek, CB-SEM (2026-11-16)

**Status rilis & verifikasi (2026-11-16):**
- [x] Repo git sendiri di `D:\project\sem` + commit awal; `.gitattributes` (LF di repo, `.ps1` CRLF)
- [x] CB-SEM dicocokkan dengan angka tercetak lavaan (Rosseel 2012, tutorial): CFA Holzinger–Swineford (χ², CFI, TLI,
  RMSEA + CI, SRMR, AIC/BIC, loading, SE, std.all) dan invariance per sekolah (χ², df, CFI, Δχ² Satorra-Bentler/LRT)
  (`validation/test_cbsem_literature.py`, ADR-039). Perbaikan: FIML hanya bila ada missing, indeks robust untuk MLR/WLSMV,
  `ordered` eksplisit, Δχ² dari `lavTestLRT`
- [x] Smoke end-to-end diperluas: CB-SEM, interpretasi, narasi, DOCX, XLSX, simpan + buka `.semproj`
- [x] `.semproj.lock` dihapus saat proyek ditutup / engine berhenti; lock > 12 jam diabaikan (docs/10)
- [ ] Uji installer di Windows Sandbox (`scripts/test-sandbox.ps1`): fitur Sandbox perlu diaktifkan admin + restart
- [ ] Uji instal di laptop tim tanpa R/Python + checklist manual docs/11
- [ ] Code-signing (opsional untuk internal; tanpa itu SmartScreen memberi peringatan)
- [x] Fase 4: export PDF, compare PLS vs CB / model A vs B, kalkulator ukuran sampel (ADR-046)
- [x] Audit 2026-11-22: integritas hasil, data hilang, koreksi CB-SEM (ADR-044/045)
- [x] Autosave 2 menit + recovery saat start (ADR-025, ADR-040); i18n: dua blok `project` di id/en.json digabung (tombol Buka/Simpan tampil sebagai key)
- [x] Panduan singkat internal + glosarium (docs/18), contoh proyek `examples/corporate-reputation.semproj` (`scripts/make-example.py`, dibuka di smoke)
- [x] Redesign UI/UX (docs/19, ADR-042/043/046): prototipe → token & komponen → kerangka → Hasil → Bab IV sebagai halaman naskah
- [ ] Fase 5 tersisa: uji pakai tim pada 2–3 proyek nyata
- [x] Remote GitHub private `mgs28-mh/sematrix`, branch `main` (CI jalan saat push)
## Fase 2a — PLS inti + UI minimum (± 4 minggu)
- PLS algorithm, quality criteria, model fit (cSEM), bootstrap berpotongan (ADR-013/014), efek, PLSpredict
- Kanvas PLS (auto-group indikator, auto-layout, validasi live), dialog run, report ala SmartPLS, overlay kanvas, export XLSX
- **M2a / rilis v0.5 internal (± minggu 9):** tim memakainya pada 1 proyek nyata. Bila ada hasil SmartPLS lama untuk data yang
  sama (laporan atau skripsi sebelumnya), angkanya dibandingkan dan selisihnya dicatat di ADR-005.

## Fase 2b — Adapter lanjutan (± 4 minggu)
- PLS v1: CVPAT, PLSc, HOC, moderasi, MGA, MICOM, redundancy analysis, BCa
- CB v1: cfa/sem, semua estimator, fit ala AMOS, MI, residual, reliability, bootstrap & Bollen-Stine, `:=` otomatis,
  multi-group & invariance
- Normalisasi semua output ke `Result` sesuai katalog, plus tes literature, crosscheck, snapshot, dan determinisme
- **M2:** semua skenario v1 lulus via CLI orkestrator.

## Fase 3 — UI lanjutan (± 3–4 minggu, paralel sejak Fase 2b)
- Kanvas CB, mode syntax lavaan (ADR-019), tab "Kode R (seminr)" read-only
- Dialog run lanjutan (MGA, moderasi, HOC), heatmap, chart (histogram bootstrap, simple slope)
- **M3:** alur end-to-end PLS & CB-SEM dari UI.

## Fase 4 — Nilai tambah (± 3 minggu)
- Rule engine interpretasi + profil standar tim
- Rekomendasi what-if (hapus indikator)
- Narasi Bab IV ID/EN + export DOCX/XLSX/PDF dengan template tim
- Compare PLS vs CB, model A vs B
- Kalkulator ukuran sampel
- **M4:** feature-complete v1.0.

## Fase 5 — Rilis internal (± 1–2 minggu)
- `.semproj` final, direktori kerja + autosave, recovery, revision check (ADR-025)
- Distribusi via folder bersama + `latest.json` (ADR-026)
- Uji pakai oleh tim pada 2–3 proyek nyata, perbaikan usability
- Panduan singkat internal (ID) + glosarium + contoh proyek
- **Rilis v1.0 internal** (total ± 4,5–5 bulan)

## v1.5
IPMA/cIPMA, NCA, GSCA, efek nonlinear, Gaussian copula, WPLS, moderated mediation, latent growth, LMS/QML (modsem),
blindfolding (gaya SmartPLS 3, ADR-023), bootstrap "Complete", residual outer/inner, hasil unstandardized, pairwise & EM untuk PLS, data cleaning helper (straight-lining, reverse coding),
Little's MCAR, console "Run R script".

## v2.0
FIMIX-PLS, PLS-POS, CTA-PLS (ditulis sendiri), PROCESS models, multiple imputation (mice).

## Di luar cakupan
macOS, Linux, dan Windows ARM64 native (ADR-011).
