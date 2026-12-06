# 15 — Architecture Decision Records (ADR)

Format: konteks → keputusan → konsekuensi. Status: Accepted / Proposed / Superseded.

## ADR-001 — Aplikasi desktop, bukan web (Accepted)
- **Konteks:** data penelitian bersifat sensitif dan harus bisa dipakai offline.
- **Keputusan:** aplikasi desktop **Windows** (lihat ADR-011).
- **Konsekuensi:** tidak ada biaya server. Distribusi internal sederhana (lihat 13).

## ADR-002 — Electron + React untuk UI (Accepted)
- **Alternatif:** Tauri (installer lebih kecil, tetapi sidecar dan tooling e2e kurang matang); Shiny (R murni, tetapi UI kanvas
  drag-drop dan rasa aplikasi desktop terbatas).
- **Keputusan:** Electron + React + React Flow.
- **Konsekuensi:** Electron menambah ± 100 MB. Ukuran ini tidak masalah untuk distribusi internal.

## ADR-003 — Engine Python tulis ulang semua estimator (Superseded oleh ADR-009)
Dulu dipilih untuk menghindari GPL pada produk komersial. Tidak relevan lagi sejak ADR-010.

## ADR-004 — Komunikasi JSON-RPC via stdio (Accepted)
- Electron ↔ Python dan Python ↔ R memakai NDJSON lewat stdio. Tidak ada port jaringan. Lihat [02-architecture](02-architecture.md).

## ADR-005 — Konvensi varians `n` vs `n−1` (Accepted, disederhanakan)
- **Keputusan:** mengikuti default paket R yang dibungkus (seminr/cSEM untuk PLS, lavaan untuk CB). Setting `mimic` lavaan
  (`lavaan`, `EQS`, `Mplus`) diekspos di dialog CB-SEM.
- **Konsekuensi:** setiap Result mencatat versi paket dan setting `mimic`.
- **Log perbedaan dengan SmartPLS** (diisi saat spike dan Fase 2; satu baris per temuan: metrik, selisih, penyebab, tindakan):
  - PLSpredict: default seminr `predict_DA` memberi RMSE berbeda (cusl_1 1.194 vs 1.300). Penyebab: SmartPLS memprediksi dari
    anteseden paling awal. Tindakan: selalu kirim `technique = predict_EA` (selisih tersisa ≤ 0.006, karena RNG fold).
  - Loading `attr_1`: 0.7544993 vs 0.755. Tepat di batas pembulatan desimal ke-3. Tindakan: tidak ada; tes memakai toleransi 0.00051
    untuk sel ini.
  - Efek tidak langsung ATTR → CUSA: 0.0853 vs 0.086 (selisih 0.0007). Penyebab belum diketahui; 13 path penyusunnya cocok dan
    9 efek lain cocok. Kemungkinan salah cetak atau selisih desimal ke-4. Tindakan: dicek ulang bila ada sumber kedua.
  - CI bootstrap: tabel SmartPLS memakai bias-corrected, seminr hanya percentile. Selisih batas ≤ 0.014. Tindakan: BCa lewat cSEM
    (ADR-014) dibandingkan nanti.

## ADR-006 — Penyimpanan data di proyek memakai Parquet (Accepted)
- **Keputusan:** dataset di `.smtr` dan data yang dioper ke R memakai Parquet (pyarrow ↔ paket R `nanoparquet`, lihat ADR-024).
  Formatnya cepat, bertipe, dan tidak perlu serialisasi JSON besar.

## ADR-007 — Interpretasi berbasis rule YAML, bukan LLM (Accepted)
- **Keputusan:** rule YAML + template Jinja2 di Python. Status lolos/gagal bersifat deterministik dan bisa disitasi.

## ADR-008 — Acuan paritas hanya dari sumber gratis (Accepted, 2026-11-14; diperluas oleh ADR-030)
- **Keputusan:** acuan hasil adalah seminr, cSEM, lavaan, dan angka tercetak di buku Hair et al. (2021, 2022). Tidak memakai lisensi SmartPLS.
- **Catatan (ADR-030):** tim tidak punya lisensi SmartPLS. Sumber tercetak diperluas ke buku Hair et al. (2024) dan artikel
  open access yang memuat output SmartPLS 4 beserta datanya.
- **Konsekuensi (setelah ADR-009):** karena perhitungan inti *memakai* paket-paket itu langsung, kesamaan dengan seminr/cSEM/lavaan
  otomatis terjamin. Tes difokuskan pada (a) ketepatan penerjemahan model & setting ke paket R, dan (b) kecocokan dengan angka
  SmartPLS di buku Hair et al. untuk membuktikan default kita setara SmartPLS.

## ADR-009 — Perhitungan inti dibungkus dari paket R (Accepted, 2026-11-14)
- **Konteks:** aplikasi hanya untuk tim internal (ADR-010), sehingga hambatan GPL hilang. Menulis ulang estimator butuh ± 5–6 bulan
  dan berisiko salah rumus.
- **Keputusan:**
  - **R worker** menjalankan analisis memakai paket teruji: seminr, cSEM (PLS-SEM), lavaan + semTools (CB-SEM), dan paket pendukung
    (lihat 04/05).
  - **Python** tetap menjadi orkestrator: komunikasi dengan UI, manajemen job, normalisasi hasil ke format `Result`, interpretasi,
    narasi, export, dan fitur yang tidak tersedia di paket R.
  - Fitur tanpa paket R yang layak (FIMIX-PLS, PLS-POS, CTA-PLS) ditulis sendiri belakangan (v2), di R atau Python.
- **Konsekuensi:**
  - Hasil identik dengan paket acuan, dan v1 jauh lebih lengkap.
  - Perlu membundel **R portable + library terkunci (renv)**, sehingga installer ± 500–600 MB.
  - Startup R lambat (2–5 detik memuat paket), jadi R worker dijalankan sekali dan dipakai ulang (warm).
  - Versi paket R dikunci. Upgrade paket wajib lewat tes regresi (lihat 11).

## ADR-010 — Aplikasi untuk pemakaian internal tim (Accepted, 2026-11-14; Superseded sebagian oleh ADR-063)
- **Keputusan:** tidak dijual dan tidak didistribusikan ke luar tim.
- **Konsekuensi:**
  - Tidak ada lisensi/aktivasi, payment, atau watermark.
  - Code signing opsional.
  - Paket GPL (lavaan, seminr, cSEM, semTools) boleh dipakai dan dibundel. **Jika suatu saat aplikasi akan dibagikan atau dijual
    ke luar tim, keputusan ini wajib ditinjau ulang**: source code harus ikut GPL, atau engine kembali ke opsi tulis ulang.
  - Fitur tim: profil rule standar tim, template laporan dengan identitas tim, folder proyek bersama (lihat 07).

## ADR-011 — Platform: Windows saja (Accepted, 2026-11-14; Superseded sebagian oleh ADR-061)
- **Keputusan:** seluruh plan v1–v2 hanya menargetkan **Windows 10 (22H2) dan Windows 11, x64**. macOS dan Linux berada
  **di luar cakupan** dan tidak dirancang atau diuji.
- **Konsekuensi:**
  - Build, CI, dan installer hanya untuk Windows (NSIS). Tidak ada notarization Apple.
  - R portable cukup memakai distribusi R resmi untuk Windows. Tidak perlu memikirkan R.framework macOS.
  - Paralelisme R di Windows memakai PSOCK cluster (tidak ada `fork`), sehingga overhead startup worker diperhitungkan
    (lihat 02, 13).
  - Windows ARM64 tidak didukung secara native. Aplikasi x64 berjalan lewat emulasi, tanpa jaminan performa.
  - Kode tetap memakai API lintas platform (path via `path`/`pathlib`, bukan string hard-coded) supaya port ke macOS
    tidak mustahil di masa depan, tetapi tidak ada effort khusus untuk itu.

## ADR-012 — Acuan perilaku: SmartPLS 4 (PLS) dan AMOS (tampilan CB) (Accepted, 2026-11-14)
- **Konteks:** tim terbiasa dengan SmartPLS dan AMOS. Banyak pilihan kecil (default, nama tabel, urutan report, format angka)
  masih ambigu.
- **Keputusan:**
  - Bila ada pilihan yang ambigu untuk PLS-SEM, ikuti **SmartPLS 4**: default setting, nama dan isi tabel, kolom bootstrap,
    urutan navigasi report, dan format angka di layar.
  - Untuk CB-SEM, **istilah dan susunan tabel** mengikuti AMOS (Regression Weights, Standardized Regression Weights,
    Squared Multiple Correlations, CMIN/DF, …), sedangkan **angka** tetap dari lavaan.
  - Bila default paket R berbeda dari SmartPLS 4, setting dikirim eksplisit agar sama. Bila tidak bisa disamakan, perbedaannya
    dicatat di ADR-005 dan ditampilkan di panel "Info analisis".
  - Perilaku SmartPLS yang ditulis di docs berasal dari dokumentasi SmartPLS 4 dan buku Hair et al. (2022). Setiap klaim yang
    ditandai *(verifikasi)* wajib dicek pada spike Fase 0 terhadap angka buku. Hasil spike mengubah docs, bukan sebaliknya.
- **Konsekuensi:** tim tidak perlu belajar ulang istilah. Tampilan visual tetap dibuat sendiri (tidak meniru merek atau UI SmartPLS).

## ADR-013 — Determinisme resampling lintas laptop (Accepted, 2026-11-14)
- **Konteks:** di PSOCK cluster, `set.seed()` di proses utama tidak mengatur RNG di proses child. Bila `cores` mengikuti jumlah
  CPU, seed yang sama memberi hasil berbeda di laptop berbeda.
- **Keputusan:**
  - **Kontrak:** seed + data + model + setting + versi app yang sama menghasilkan angka **identik** di semua laptop tim,
    berapa pun jumlah core-nya.
  - **Bootstrap PLS (seminr)** (direvisi setelah spike, lihat hasil di bawah): determinisme datang dari seminr sendiri, yang
    men-seed replikasi ke-i dengan `seed + i`. Bootstrap dijalankan dalam **paling banyak 5 potongan**, hanya untuk progress:
    - potongan pertama 500 replikasi, dipakai untuk mengukur kecepatan dan menampilkan perkiraan sisa waktu;
    - sisanya dibagi menjadi potongan ± 20 detik, maksimum 4 potongan lagi;
    - potongan yang mulai dari replikasi ke-(o + 1) dipanggil dengan `seed = seed + o`, sehingga gabungannya **identik** dengan
      satu panggilan `bootstrap_model(nboot = 5000, seed = seed)` untuk pembagian apa pun;
    - `cores = max(1, min(3, core logis − 1))`. Jumlah core dan pembagian potongan hanya memengaruhi kecepatan.
    Default subsample tetap **5000** (sama dengan SmartPLS 4).
  - Distribusi digabung berurutan k = 1..K. Statistik ringkas (M, STDEV, t, p, CI) dihitung di `rworker/R/resample.R`
    dari distribusi gabungan, dengan rumus seperti ADR-014 (ada docstring dan tes).
  - Progress bootstrap = k/K. Ini sekaligus menjawab soal progress di 02.
  - **Resampling lain** (bootstrap lavaan, BCa cSEM, permutation MGA/MICOM, PLSpredict, CVPAT): satu panggilan paket dengan
    `set.seed(seed)` dalam mode **sekuensial** (lavaan `parallel = "no"`, cSEM `.eval_plan = "sequential"`), dengan progress
    indeterminate. Paralel hanya boleh dipakai bila spike membuktikan hasilnya identik untuk 1, 2, dan 8 worker (misalnya cSEM lewat
    `future.seed`). Bukti itu dicatat di tabel 04.
  - **Seed default = fixed** (meniru opsi "fixed seed" SmartPLS 4, *verifikasi*), nilainya dari profil tim (bawaan `1234`).
    Opsi "random" tetap tersedia, dan seed yang terpakai selalu disimpan di Result.
- **Konsekuensi:** hasil bootstrap kita identik dengan satu panggilan `bootstrap_model(nboot = 5000)`. Tes: (a) seed sama
  dengan `cores` 1, 2, dan 3 → identik; (b) gabungan potongan = satu panggilan seminr → identik; (c) potongan ke-1 ≠ potongan ke-2.
  **Target waktu** (menggantikan "≤ 60 detik untuk 10 konstruk"): ≤ 60 detik untuk model ukuran skripsi (5 konstruk, n = 200)
  dan ≤ 120 detik untuk 10 konstruk, n = 300, di laptop 2 core.
- **Hasil spike (2026-11-14, seminr 2.6.0, R 4.4.3)**, dasar revisi di atas:
  - `bootstrap_model()` menjalankan `set.seed(seed + i)` untuk replikasi ke-i. RNG dari luar (`set.seed`, stream L'Ecuyer)
    **tidak berpengaruh**.
  - Hasil dengan `cores = 1` dan `cores = 2` **identik**. seminr sudah deterministik lintas jumlah core.
  - Potongan dengan seed yang sama menghasilkan distribusi **kembar**. Dengan seed potongan digeser sebesar jumlah replikasi
    sebelumnya, gabungan potongan **identik** dengan satu panggilan `nboot = 5000` (replikasi ke-51 dari `seed` = replikasi
    ke-1 dari `seed + 50`). Terbukti pada 5000 penuh (10 × 500) untuk path, loading, weight, HTMT, dan total effect.
  - **Waktu** (10 konstruk × 3 indikator, n = 300, i5-6300U 2 core fisik/4 thread, mesin tidak mengerjakan hal lain),
    untuk 5000 subsample:

    | `cores` | satu panggilan | 5 potongan | 10 potongan |
    |---|---|---|---|
    | 1 | 170 dtk | 172 dtk | 174 dtk |
    | 2 | 107 dtk | 120 dtk | 137 dtk |
    | 3 | 85 dtk | 102 dtk | 124 dtk |
    | 4 | 85 dtk | 105 dtk | 130 dtk |

    Tiap panggilan seminr membuat cluster baru (3–5 detik). Satu estimasi makan ± 34 ms dan hampir seluruh waktu adalah
    estimasi itu sendiri (HTMT ± 6 ms), jadi tidak ada bagian yang bisa dimatikan. cSEM tidak lebih cepat (± 156 detik per 5000
    di 1 core). Model ukuran skripsi (5 konstruk, n = 200): 43 detik dalam satu panggilan.
  - Karena gabungan potongan identik untuk pembagian apa pun, jumlah potongan tidak perlu tetap demi determinisme. Itu dasar
    keputusan "paling banyak 5 potongan" di atas (disetujui 2026-11-14).

## ADR-014 — Konvensi bootstrap & signifikansi = SmartPLS 4 (Accepted, 2026-11-14)
- **Keputusan:**
  - Subsample 5000. CI default **percentile**, dengan opsi **BCa**. Signifikansi α = 0,05, **two-tailed**. Opsi one-tailed memakai
    CI 5%–95%.
  - Kolom tabel bootstrap: `Original sample (O)`, `Sample mean (M)`, `Standard deviation (STDEV)`,
    `T statistics (|O/STDEV|)`, `P values`, lalu `2.5%`, `97.5%` (dan `Bias` bila BCa).
  - Rumus: M = rata-rata distribusi; STDEV = simpangan baku sampel distribusi (penyebut B − 1); t = |O| / STDEV;
    p = 2 · (1 − F_t(t; df)) untuk two-tailed. **Hipotesis kerja df = B − 1** (praktis normal). Spike membandingkan nilai p dengan
    tabel bootstrap di Hair et al. (2022). Jika tidak cocok, dicoba df = n − 1, lalu distribusi normal. Hasilnya dicatat di sini.
    **Hasil spike:** dari 44 pasangan t/p tercetak di studi kasus SmartPLS 4 (Primer edisi 3), semuanya konsisten dengan
    distribusi normal dan dengan t(df = B − 1); hanya 34 yang konsisten dengan df = n − 1. **df = B − 1 dipakai**; df = n − 1 gugur.
    CI percentile memakai `quantile(type = 7)`, sama dengan seminr (terverifikasi di spike, juga STDEV berpenyebut B − 1).
  - **BCa** dijalankan seluruhnya lewat cSEM (`resamplecSEMResults` + `infer()`), sehingga satu run hanya punya satu distribusi.
    Distribusi seminr dan cSEM tidak pernah dicampur.
  - Studentized CI tidak disediakan (tidak ada di SmartPLS 4).
- **Konsekuensi:** menggantikan kalimat "df = n − 1" di 04 yang masih asumsi.

## ADR-015 — Satu matriks data untuk semua paket; satu sumber per tabel (Accepted, 2026-11-14)
- **Konteks:** satu Result PLS memakai seminr dan cSEM sekaligus, padahal cSEM tidak menangani missing value.
- **Keputusan:**
  - `rworker/R/prepare.R::prepare_data()` adalah **satu-satunya** tempat perlakuan missing. Hasilnya berupa matriks lengkap yang
    dipakai seminr, cSEM, dan NCA. seminr tetap diberi `missing = mean_replacement` secara eksplisit (no-op pada data lengkap).
  - Missing PLS v1 mengikuti SmartPLS 4: **mean replacement** (default; rata-rata indikator dari nilai yang tersedia) dan
    **casewise deletion**. Pairwise dan EM untuk PLS ditunda ke v1.5 *(verifikasi dukungan seminr/cSEM)*.
    CB: listwise (default), pairwise, dan FIML (lavaan).
  - **Sumber resmi per tabel:** seminr untuk semua tabel yang ia sediakan. cSEM hanya untuk tabel yang tidak ada di seminr
    (model fit, HTMT2, CVPAT, PLSc, MGA, MICOM, IPMA, …). Pemetaannya ada di katalog (16).
  - **Guard runtime:** setiap kali satu Result memakai cSEM, path dan loading cSEM dibandingkan dengan seminr. Bila selisih maksimum
    > 1e-5, muncul warning `ENGINE_MISMATCH`, dan tes validation dianggap gagal. Pembandingnya estimasi cSEM tanpa koreksi
    (`.disattenuate = FALSE`) pada model yang sama; hasil PLSc tidak ikut dibandingkan karena memang berbeda.
    Spike: dengan `.PLS_modes` eksplisit selisihnya 4e-15; tanpa itu cSEM memakai Mode B untuk `<~` dan guard akan menyala.

## ADR-016 — Identifier aman untuk nama kolom (Accepted, 2026-11-14)
- **Keputusan:** sebelum request dikirim ke R, Python memetakan setiap kolom ke `i0001…`, konstruk ke `c001…`, dan grup ke `g01…`.
  R tidak pernah melihat nama asli. Mapping disimpan per job, lalu normalisasi mengembalikan nama dan label asli.
- **Tes wajib:** nama berspasi, bertitik, diawali angka, non-ASCII, duplikat setelah trim, dan kata kunci R (`NA`, `TRUE`, `function`).

## ADR-017 — Kanal protokol bebas polusi stdout (Accepted, 2026-11-14)
- **Konteks:** paket R dan library Python kadang menulis ke stdout, dan satu baris liar merusak NDJSON.
- **Keputusan:**
  - **Python:** saat start, fd 1 diduplikasi khusus untuk protokol (`os.dup(1)`), lalu fd 1 diarahkan ke stderr (`os.dup2(2, 1)`).
    Semua `print` liar masuk ke log.
  - **R:** setiap baris protokol diawali penanda `@@SEMATRIX@@ `. Python hanya memproses baris berpenanda, sedangkan baris lain
    dicatat sebagai `rworker.stray_stdout`. Paket dimuat dengan `suppressPackageStartupMessages`, dan `options(warn = 1)`.
  - **Encoding:** JSON dari Python dikirim dengan `ensure_ascii=True`, sehingga path non-ASCII aman apa pun code page-nya.
    R membaca stdin dengan `file("stdin", encoding = "UTF-8")`.

## ADR-018 — Katalog tabel Result & nama ala SmartPLS (Accepted, 2026-11-14)
- **Keputusan:**
  - Setiap tabel didefinisikan di `orchestrator/sematrix/result/catalog/<table>.json` (JSON Schema): jenis (`list` / `matrix`),
    kolom, index, tipe, sumber paket, dan judul UI. Dokumen ringkasnya ada di [16-result-tables](16-result-tables.md).
  - Output adapter divalidasi terhadap katalog di tes, dan Result yang tidak sesuai katalog ditolak.
  - Judul tabel di UI memakai istilah SmartPLS 4 / AMOS dalam bahasa Inggris (di kedua bahasa UI), dengan penjelasan
    Indonesia di tooltip dan glosarium.
  - Tab **Report** mengikuti susunan report SmartPLS 4. Tab **Interpretasi / Bab IV** mengikuti urutan evaluasi Hair et al.

## ADR-019 — Input model: kanvas vs syntax (Accepted, 2026-11-14)
- **Konteks:** sinkronisasi dua arah tidak realistis. Syntax lavaan lebih kaya daripada kanvas, dan syntax seminr adalah kode R
  yang hanya bisa di-parse dengan `eval`.
- **Keputusan:**
  - **PLS:** kanvas adalah satu-satunya sumber (seperti SmartPLS). Tab "Kode R (seminr)" bersifat read-only, di-generate, dan bisa di-copy.
    Tidak ada parse balik.
  - **CB:** setiap model punya `input_mode`:
    - `canvas` (default): syntax lavaan di-generate read-only. Tombol "Ubah ke mode syntax" menyalin syntax ke editor.
    - `syntax`: syntax lavaan adalah sumber. Kanvas digambar dari partable `lavParseModelString()`. Posisi node bisa digeser,
      tetapi struktur read-only. Elemen yang tidak bisa digambar (label, constraint `==`, nilai fixed, `:=`) tampil sebagai badge.
    - Kembali ke `canvas` hanya diizinkan bila partable berisi elemen yang bisa digambar saja.
- **Konsekuensi:** `model.from_syntax` hanya untuk lavaan. Fase 3 tidak lagi memuat "syntax dua arah".

## ADR-020 — ModelSpec v1 lengkap (Accepted, 2026-11-14)
- **Keputusan:** ModelSpec v1 ditambah `hypotheses` bertipe (direct, indirect, moderation), `moderations`, konstruk higher-order,
  `groups` (MGA/invariance), dan `input_mode`/`syntax` untuk CB (detail di 09). Default meniru SmartPLS 4:
  moderasi **two-stage** (interaksi −0.071 cocok dengan SmartPLS 4). HOC: **two-stage** di v1. Spike menunjukkan seminr hanya
  menjalankan two-stage (`method = "repeated_indicators"` memberi hasil identik), jadi repeated indicators ditunda ke v1.5 lewat
  penerjemahan ModelSpec. SmartPLS 4 sendiri tidak punya default HOC; modelnya disusun manual.
- `ModelSpec.version` dikelola terpisah dari `format_version` `.smtr`, masing-masing dengan migrasi berurutan.

## ADR-021 — Format angka (Accepted, 2026-11-14)
- **Keputusan:**
  - **Layar (Report):** seperti SmartPLS: 3 desimal, titik desimal, p ditampilkan `0.000`. Jumlah desimal bisa diatur global.
  - **Narasi & DOCX:** satu setting `number_locale` per dokumen, yaitu `dot` (default, konsisten dengan kebiasaan tim menyalin
    angka SmartPLS) atau `comma` (0,708). Setting ini berlaku sama untuk tabel dan narasi dalam satu dokumen.
  - **p di narasi/DOCX:** `p < 0.001` bila p < 0,001, selain itu 3 desimal, dengan nol di depan. Opsi "APA ketat" menghapus
    nol di depan untuk p, r, dan β.
  - Pemformatan narasi dan export hanya di `sematrix/export/format.py`. Template menerima angka mentah dan memakai filter
    `num`, `pval`, `ci`.
  - Pemformatan layar hanya di `app/src/renderer/lib/format.ts`, digerakkan oleh `meta.format` dari katalog dan setting desimal
    global. Komponen UI tidak memformat angka sendiri. Kedua modul diuji dengan tabel kasus yang sama.

## ADR-022 — Rule interpretasi terstruktur, tanpa string ekspresi (Accepted, 2026-11-14)
- **Keputusan:** level rule ditulis sebagai operator terstruktur (`min`, `max`, `min_exclusive`, `max_exclusive`, `abs`,
  `ci_upper_lt`, `significant`), bukan string seperti `"0.40 <= value < 0.708"`. Tidak ada `eval` atau parser ekspresi.
  File rule dan profil yang diimpor (termasuk dari `team-profile.zip`) divalidasi dengan JSON Schema `rules.schema.json`.

## ADR-023 — Blindfolding tidak di v1 (Accepted, 2026-11-14)
- **Konteks:** SmartPLS 4 menghapus blindfolding dan memakai Q²predict dari PLSpredict *(verifikasi)*. Implementasi blindfolding
  sendiri juga melanggar semangat ADR-009.
- **Keputusan:** v1 memakai **Q²predict** (PLSpredict). Blindfolding Q² dipindah ke v1.5 sebagai opsi "Blindfolding (SmartPLS 3)"
  untuk proyek lama, dengan tes terhadap angka Hair et al.

## ADR-024 — Packaging R (Accepted, 2026-11-14)
- **Keputusan:**
  - Parquet di R memakai **`nanoparquet`** (kecil, tanpa dependensi), bukan `arrow`. Python menulis Parquet sederhana (tipe flat,
    tanpa nested). `arrow` hanya menjadi cadangan bila spike menemukan masalah kompatibilitas.
  - R diinstal di mesin build secara silent (`R-x.y.z-win.exe /VERYSILENT /SUPPRESSMSGBOXES /DIR=<build>\r`), lalu foldernya disalin.
  - `renv` memakai repo **snapshot Posit Package Manager bertanggal**, sehingga binary Windows bisa direproduksi.
  - Status CRAN setiap paket dicek di spike. Paket yang ter-archive dipasang dari versi terakhirnya lewat snapshot. Bila tidak jalan
    di R terkunci, fiturnya mundur ke v1.5 atau mencari pengganti.

## ADR-025 — Folder bersama, autosave & concurrency (Accepted, 2026-11-14)
- **Keputusan:**
  - Proyek yang terbuka diekstrak ke **direktori kerja** `%LOCALAPPDATA%\SEMatrix\work\<project-uuid>\`. Autosave setiap 2 menit
    menulis ke sini (murah, tanpa ZIP ulang). **Save** mem-pack ke `<nama>.smtr.tmp` di folder tujuan, lalu rename.
    Recovery membaca direktori kerja.
  - **Optimistic concurrency:** `manifest.json` menyimpan `revision` (UUID per save). Saat save, revision di disk dibandingkan dengan
    revision saat dibuka. Bila berbeda, user harus memilih "Simpan sebagai salinan" atau "Timpa". Lock file `.smtr.lock`
    (nama user + host + waktu) hanya informatif ("sedang dibuka oleh Budi").
  - Folder bersama yang direkomendasikan adalah **NAS/SMB**. Bila path berada di folder sync cloud (Google Drive, OneDrive, Dropbox),
    app menampilkan peringatan sekali bahwa lock dan rename tidak dijamin.

## ADR-026 — Distribusi v1, nama, dan Run R script (Accepted, 2026-11-14)
- **Keputusan:**
  - **Distribusi v1:** installer berversi di folder bersama tim, plus file `latest.json` (versi + nama file + SHA-256) di folder yang sama.
    Path folder diatur di team-profile. Saat start, app membaca `latest.json` dan menampilkan "Versi baru tersedia". Tanpa
    `electron-updater` di v1. Updater otomatis baru ditinjau bila tim > 10 orang atau update lebih dari 1× per bulan.
  - **Nama:** tetap "SEMatrix".
  - **Run R script:** ya, di **v1.5**, berjalan di R worker terpisah (lihat 02).
- **Masih terbuka (tidak memblokir):** jumlah anggota tim, yang hanya memengaruhi kapan updater otomatis dibutuhkan.

## ADR-027 — Log & paket diagnostik (Accepted, 2026-11-14)
- **Keputusan:** log ada di `%APPDATA%\SEMatrix\logs\` dengan rotasi 5 × 10 MB (Electron, Python, R stderr, dan stdout liar).
  Menu Bantuan → "Export paket diagnostik" membuat ZIP berisi log, versi, ModelSpec, settings, dan warning/error.
  **Data tidak disertakan** kecuali user mencentangnya.

## ADR-028 — CB-SEM ala AMOS (Accepted, 2026-11-14)
- **Keputusan:**
  - Untuk setiap efek tidak langsung spesifik di model struktural (jalur lewat ≥ 1 mediator), parameter `:=` (indirect dan
    total) di-generate otomatis. Bootstrap default 2000 dengan CI percentile, dan opsi bias-corrected (`boot.ci.type = "bca.simple"`).
  - Report CB memakai istilah AMOS: Regression Weights, Standardized Regression Weights, Covariances, Correlations,
    Variances, Squared Multiple Correlations, dan Model Fit (CMIN, DF, P, CMIN/DF, GFI, AGFI, CFI, TLI, RMSEA + PCLOSE, SRMR, AIC).
    CMIN/DF = χ²/df dihitung di normalisasi Python, dengan docstring dan tes.
  - **GFI** (hasil spike): `fitMeasures(fit, "gfi")` lavaan 0.7-3 memberi 0.959 untuk CFA HolzingerSwineford, sedangkan GFI
    Jöreskog–Sörbom yang dipakai AMOS adalah 0.943. AGFI lavaan (0.894) konsisten dengan 0.943, bukan dengan 0.959. Karena itu
    GFI yang ditampilkan dihitung di R dari Σ̂ dan S dengan rumus Jöreskog–Sörbom (docstring + tes: konsisten dengan AGFI lavaan).
    Nilai `gfi` asli lavaan tetap disimpan di Result sebagai `gfi_lavaan`.
  - Urutan narasi CB: fit model → model pengukuran (loading terstandar, CR, AVE, HTMT) → struktural (β terstandar, R²) →
    hipotesis → mediasi.
  - `mimic` default tetap `"lavaan"`, karena tidak ada acuan angka AMOS gratis (ADR-008).

## ADR-029 — Ruang lingkup & ritme rilis (Accepted, 2026-11-14)
- **Keputusan:** ada rilis internal **v0.5 (± minggu 9)**: PLS algorithm, bootstrap, PLSpredict, report ala SmartPLS, dan export XLSX.
  Rilis ini dipakai tim pada satu proyek nyata sebelum fitur lanjutan dibangun. Estimasi v1.0 direvisi menjadi **± 4,5–5 bulan**
  untuk 1–2 developer. Kriteria selesai per fitur dan kriteria lanjut/berhenti spike ada di 11 dan 12.
- Impor proyek SmartPLS (`.splsm`) atau AMOS (`.amw`) secara eksplisit **bukan** tujuan. Model dibuat ulang di kanvas.

## ADR-030 — Target paritas fungsional dengan SmartPLS 4 (Accepted, 2026-11-14; judul diubah oleh ADR-063)
- **Konteks:** tujuan produk adalah pengganti SmartPLS 4 yang hasilnya sama, untuk PLS-SEM dan CB-SEM. "Sama persis" perlu
  definisi yang bisa dites. Tim **tidak punya lisensi SmartPLS**, jadi kesamaan angka hanya bisa dibuktikan terhadap output
  SmartPLS yang sudah dipublikasikan.
- **Keputusan:**
  - **Definisi "sama":** untuk setiap fitur yang dirilis, (a) default setting sama, (b) nama tabel, kolom, dan susunan report
    sama, dan (c) angka sama dengan SmartPLS 4 sampai **3 desimal** yang ditampilkan. Hasil resampling (bootstrap, permutation,
    PLSpredict) dibandingkan lewat keputusan signifikansi dan SE dalam ±5%, karena RNG berbeda.
  - **Cara kerja = black-box:** perilaku dipelajari dari dokumentasi SmartPLS 4, buku Hair et al., dan perbandingan output pada
    data yang sama. **Tidak** membongkar (decompile) binary SmartPLS, dan tidak menyalin kode, aset, ikon, teks bantuan, tata
    letak layar, atau merek. Tampilan visual tetap dibuat sendiri (ADR-012).
  - **Bukti (tanpa lisensi):** angka SmartPLS yang **tercetak atau dipublikasikan** bersama datanya, diketik ke
    `validation/expected/literature/` dengan sumber, halaman, dan versi SmartPLS:
    1. Hair et al. (2022) *Primer* 3rd ed.: algoritma, bootstrap, PLSpredict, mediasi, moderasi, HOC;
    2. Hair et al. (2024) *Advanced Issues* 2nd ed.: MGA, MICOM, IPMA, PLSc, efek nonlinear, dan fitur lanjutan lain;
    3. artikel open access dan materi resmi SmartPLS yang memuat tabel hasil beserta dataset publik. **Sudah dipakai:**
       studi kasus Primer edisi 3 bab 3–7 di smartpls.com (gratis, SmartPLS 4), 107 dari 109 angka cocok (04 §5).
    Cakupan tiap sumber diperiksa di spike. Setiap fitur PLS v1 diusahakan punya minimal satu acuan seperti ini.
  - **Status verifikasi per fitur:** `verified_smartpls` (ada acuan tercetak dan tes lulus) atau `r_only` (hanya crosscheck ke
    paket R). Status ini ada di katalog dan tampil di panel "Info analisis", supaya tim tahu angka mana yang sudah terbukti sama.
  - **Opsional:** bila kelak ada akses sah ke SmartPLS 4 (lisensi kampus, lab, atau trial yang syaratnya mengizinkan), export
    hasilnya boleh ditambahkan sebagai acuan. Roadmap tidak bergantung pada ini.
  - **CB-SEM:** angka dari lavaan, istilah AMOS (ADR-028). Acuannya literatur lavaan; output AMOS atau SmartPLS yang tercetak
    dipakai bila ada.
  - **Perbedaan disengaja di v1** (ada di SmartPLS 4, belum ada di v1): bootstrap "Complete", residual, hasil unstandardized,
    pairwise deletion untuk PLS, IPMA, NCA, GSCA, efek nonlinear, Gaussian copula, WPLS (semua v1.5); FIMIX, POS, CTA,
    PROCESS (v2). Daftar ini ditampilkan di panduan internal.
- **Konsekuensi:** "sama dengan SmartPLS" hanya bisa diklaim untuk fitur berstatus `verified_smartpls`. Fitur `r_only` benar
  menurut paket R, tetapi kesamaannya dengan SmartPLS belum terbukti. Selisih yang tidak bisa disamakan dicatat di ADR-005.

## ADR-031 — Lint TypeScript: oxlint + Prettier, bukan ESLint (Accepted, 2026-11-15)
- **Konteks:** app memakai TypeScript 7 (compiler native). Paket `typescript@7` tidak lagi menyediakan JS API lama
  (`ts.createSourceFile` dan sejenisnya), dan `typescript-eslint` 8.x mensyaratkan `typescript <6.1`. ESLint untuk file TS
  tidak bisa dipasang tanpa menurunkan TypeScript.
- **Keputusan:** lint memakai **oxlint** (aturan kompatibel ESLint: correctness, typescript, react, react-hooks, import,
  vitest; konfigurasi `app/.oxlintrc.json`), format memakai **Prettier** (`app/.prettierrc.json`, lebar 110).
  `npm run check` = typecheck + lint + format:check + vitest. `react/rules-of-hooks` berstatus error.
- **Konsekuensi:** tidak ada lint berbasis tipe (type-aware). Bila `typescript-eslint` sudah mendukung TS 7, ADR ini ditinjau
  ulang.

## ADR-032 — Kontrak RPC dari JSON Schema, generator Python (Accepted, 2026-11-15)
- **Keputusan:** `orchestrator/sematrix/rpc/schemas/types.json` (definisi bersama) dan `methods.json` (params/result per
  method, notifikasi) adalah sumber kebenaran. `python -m sematrix.rpc.tsgen` menulis `app/src/shared/rpc-schema.ts`
  (file generate, jangan disunting). `rpc-types.ts` hanya me-re-export tipe itu dan menambah tipe transport bridge.
- Validasi skema dijalankan di **tes**, bukan saat runtime: `jsonschema` hanya dependensi dev, sehingga engine terpasang tidak
  bertambah besar. Tes memeriksa: daftar method server = skema, file TS mutakhir, output setiap method tanpa R cocok dengan
  skema (unit), dan setiap balasan + notifikasi engine sungguhan cocok dengan skema (`validation/test_rpc.py`).

## ADR-033 — BCa dari paket `boot`, CVPAT ditunda (Accepted, 2026-11-15)
- **BCa:** `boot::boot.ci(type = "bca")` di atas **resample seminr yang sama** dengan kolom percentile (ADR-015: satu set
  resample untuk semua tabel bootstrap). Akselerasi dari jackknife `boot::empinf(type = "jack")`. n fit leave-one-out
  dijalankan dengan seminr dan setting yang sama, di-cache sehingga setiap fit berjalan sekali (± 40 detik untuk n = 344 di
  laptop 2 core). Jackknife tidak acak, jadi determinisme ADR-013 tetap berlaku. Hasil berupa tabel terpisah
  `boot_*_bca` (original, mean, bias, batas bawah/atas), seperti "Confidence intervals bias corrected" di SmartPLS. Opsional
  (`ci = "bca"`); tabel percentile tidak berubah. One-tailed memakai conf = 1 − 2α. Tes: sama dengan `boot.ci` + jackknife
  tulisan tangan sampai 1e-10 (testthat). Status `r_only`: satu-satunya angka bias-corrected tercetak di Primer 3e adalah CI
  efek interaksi moderasi (`moderation.interaction_ci_bc`), yang dipakai sebagai acuan saat moderasi dibangun.
  cSEM tidak dipakai untuk BCa karena memakai resample sendiri.
- **CVPAT (hasil spike):** cSEM 0.7.1 hanya punya `testCVPAT(.object1, .object2)`, yaitu perbandingan **dua model**
  (Liengaard et al., 2021). Uji CVPAT SmartPLS 4 terhadap benchmark IA dan LM per konstruk (Sharma et al., 2023) tidak ada di
  seminr maupun cSEM. Membangunnya berarti menghitung sendiri selisih loss dan uji t, tanpa angka acuan tercetak. Karena itu
  CVPAT vs IA/LM **ditunda ke v1.5**. Perbandingan dua model via `cSEM::testCVPAT` bisa masuk v1 berstatus `r_only` bila tim
  memerlukannya (fold-nya dari cSEM, terpisah dari fold PLSpredict seminr).
- **Ikut diperbaiki:** seminr menyimpan HTMT bootstrap di segitiga atas, sedangkan `summary()` di segitiga bawah. Akibatnya
  tabel `boot_htmt` sebelumnya selalu kosong (`htmt_draws()` di `resample.R`; tes: setiap baris punya STDEV dan CI).

## ADR-034 — Moderasi, mediasi, hipotesis, HOC (Accepted, 2026-11-15)
- **Moderasi:** `ModelSpec.moderations[] = {id, moderator, path: [iv, dv], method}`; default `two_stage` (SmartPLS 4).
  Istilah interaksi bernama "`<iv> x <moderator>`". Efek sederhana moderator → dv ditambahkan bila belum digambar (seperti
  SmartPLS). Simple slope = b_iv + b_int · w (w = −1, 0, +1 SD) dihitung di R dari koefisien seminr (seminr hanya membuat plot).
  PLSpredict dan model fit cSEM tidak tersedia untuk model bermoderasi (`MODEL_UNSUPPORTED` / tabel kosong).
- **Specific indirect:** rute 1–4 mediator; distribusi = perkalian draw bootstrap seperti
  `seminr::specific_effect_significance` (tes silang), diringkas dengan `boot_stats` agar T/P/CI konsisten (ADR-014).
- **Mediasi:** klasifikasi Zhao et al. (2010) di `result/mediation.py` memakai keputusan p < α dari tabel bootstrap.
- **Hipotesis:** keputusan "diterima" = p < α **dan** tanda sesuai arah (`result/hypotheses.py`).
- **HOC:** v1 hanya two-stage (`seminr::higher_composite`); dimensi tidak boleh punya jalur struktural sendiri; loading
  dimensi pada HOC tampil di tabel outer loadings. PLSpredict dan model fit dilewati untuk HOC.
- **Model fit:** cSEM menghitung ulang model dari matriks data yang sama; selisih koefisien jalur > 1e-5 dengan seminr
  memunculkan warning `ENGINE_MISMATCH` (ADR-015). NFI hanya untuk model estimated (cSEM).
- **Warning berkode dari R:** pesan `"[KODE] teks"` menjadi warning dengan `code` stabil di Result.

## ADR-035 — PLSc dan bootstrap PLSc via cSEM (Accepted, 2026-11-15)
- **Keputusan:**
  - **PLSc (`pls.plsc`):** dijalankan lewat `cSEM::csem(.disattenuate = TRUE)` dengan `.PLS_modes` eksplisit (`modeA`
    untuk reflektif/single-item, `modeB` untuk formatif). Konstruk reflektif dan single-item ditulis sebagai common
    factor (`=~`), sedangkan konstruk formatif tetap sebagai komposit (`<~`).
  - **Bootstrap PLSc (`pls.plsc_bootstrap`):** resample diambil seluruhnya dari cSEM
    (`cSEM::resamplecSEMResults(.handle_inadmissibles = "replace")`) dalam potongan ber-seed (`seed + offset`),
    lalu diringkas dengan `boot_stats()` yang sama dengan PLS (ADR-014: STDEV berpenyebut B − 1, df = B − 1,
    percentile `quantile(type = 7)`). `.handle_inadmissibles = "replace"` dipakai agar koreksi atenuasi yang sesekali
    menghasilkan replikasi tak-admissible tetap memberi B replikasi valid secara deterministik.
  - **Tabel:** berprefiks `plsc_` dan `plsc_boot_` di katalog (`pls_plsc.json`, `pls_plsc_bootstrap.json`), berstatus
    `r_only` (ADR-030) karena belum ada angka SmartPLS 4 tercetak pembandingnya. Tidak dibandingkan dengan seminr
    (`ENGINE_MISMATCH`, ADR-015) karena PLSc memang mengoreksi atenuasi.
  - **Cakupan v1:** moderasi dan HOC belum didukung pada PLSc (`MODEL_UNSUPPORTED`). `mediation_analysis` dan
    `hypothesis_tests` juga dihasilkan untuk `pls.plsc_bootstrap`.

## ADR-036 — MGA dan MICOM via cSEM (Accepted, 2026-11-15)
- **Keputusan:**
  - **MGA & MICOM (`pls.mga`):** dijalankan lewat `cSEM::csem(.data = ..., .id = "g000")` yang langsung menghasilkan
    fit per grup, lalu `cSEM::testMICOM(.R = 500, .seed = seed)` (Langkah 2 & 3 invarians) dan
    `cSEM::testMGD(.type_vcv = "construct", .approach_mgd = c("Chin", "Keil", "Nitzl", "Henseler"), .R_bootstrap = nboot, .seed = seed)`.
  - **Validasi:** variabel grup wajib kolom non-konstan dan minimal 2 level; setiap level minimal punya 5 observasi
    valid (`DATA_GROUP_TOO_SMALL`). Variabel grup dikirim sebagai `g000` dengan level aman `g01`, `g02`, ... melalui
    `IdMap.groups` (ADR-016) dan dipetakan kembali ke nama asli pada tabel `mga_group_paths`, `micom_step2`,
    `micom_step3_mean`, `micom_step3_var` (status `r_only`).

## ADR-037 — Redundancy analysis, HTMT2, dan CVPAT dua model via cSEM (Accepted, 2026-11-15)
- **Keputusan:**
  - **Redundancy analysis (`pls.redundancy`):** menguji validitas konvergen konstruk formatif terhadap item global
    tunggal lewat `cSEM::doRedundancyAnalysis()` pada sub-model `construct <~ inds; GLOBAL <~ global_item; GLOBAL ~ construct`.
  - **HTMT2:** ditambahkan sebagai tabel `htmt2` pada `pls.run` dan `plsc_htmt2` pada `pls.plsc` menggunakan
    `cSEM::calculateHTMT(.type_htmt = "htmt2", .only_common_factors = FALSE)`.
  - **CVPAT dua model (`pls.cvpat`, melengkapi ADR-033):** membandingkan dua `ModelSpec` pada dataset yang sama lewat
    `cSEM::testCVPAT(.cv_folds = folds, .seed = seed)` menggunakan satu `IdMap.for_models(spec1, spec2)`.
  - Seluruh tabel baru berstatus `r_only` (ADR-030).

## ADR-038 — Pembobotan centroid tidak disediakan di v1 (Accepted, 2026-11-15)
- **Konteks:** SmartPLS 4 (dan Hair et al., 2022) hanya merekomendasikan skema pembobotan **Path** (default) dan **Factor**;
  skema **Centroid** sudah ditinggalkan karena kurang stabil pada konstruk dengan korelasi mendekati nol.
- **Keputusan:** SEMatrix hanya menyediakan `weighting: "path" | "factor"` pada `PlsSettings` (`settings.py` dan UI). Jika di
  kemudian hari diperlukan untuk replikasi studi lama, opsi `"centroid"` dapat ditambahkan ke `Weighting` dan
  `pls_estimate.R` tanpa mengubah format proyek.

## ADR-039 — Missing data, indeks robust, `ordered`, dan Δχ² pada CB-SEM (Accepted, 2026-11-16)
- **Konteks:** tes CB-SEM sebelumnya hanya memeriksa bentuk tabel. Saat dicocokkan dengan angka tercetak lavaan (Rosseel,
  2012; CFA Holzinger–Swineford) ditemukan empat masalah: (1) default `missing = "fiml"` selalu menambah mean structure, sehingga
  pada data lengkap SRMR 0.060 (seharusnya 0.065), AGFI 0.991 (0.894), AIC/BIC, dan SE (informasi observed) bergeser;
  (2) MLR/WLSMV melaporkan χ² dan CFI/TLI/RMSEA naif ML; (3) `ordered` tidak pernah dikirim, sehingga "WLSMV (Ordinal)"
  memperlakukan Likert sebagai kontinu, padahal docs/05 meminta `ordered` eksplisit; (4) Δχ² invariance dihitung sebagai
  selisih biasa, yang tidak sah untuk MLR/WLSMV.
- **Keputusan:**
  1. `cb_missing_method()` (R): FIML hanya bila ada nilai hilang pada variabel teramati model; selain itu `listwise`
     (tidak membuang apa pun pada data lengkap). Sama dengan AMOS, yang memperkirakan mean hanya bila data hilang. WLSMV
     selalu `listwise`. Metode yang benar-benar dipakai dicatat di `Result.run_info.missing`.
  2. `cb_fit_values()`: untuk MLR/WLSMV, nama `chisq/df/pvalue/cfi/tli/rmsea(+CI)` berisi nilai scaled/robust dari lavaan
     (fallback `.scaled`). Nama ukuran tidak berubah, jadi aturan interpretasi tetap berlaku. Ukuran diminta eksplisit
     (`fitMeasures(fit, names)`), karena tanpa argumen lavaan tidak mengembalikan AGFI.
  3. `CbSettings.ordered` (default `False`, hanya dengan WLSMV): semua indikator model dikirim sebagai `ordered = c(...)`,
     selain itu `ordered = FALSE`. UI mengirim `ordered = true` saat memilih WLSMV. Invariance ordinal memakai `thresholds`
     sebagai pengganti `intercepts` pada langkah Scalar.
  4. `cb_invariance`: Δχ², Δdf, dan p diambil dari `lavaan::lavTestLRT` (ML: selisih biasa; MLR: Satorra–Bentler 2001;
     WLSMV: Satorra 2000). Kolom baru `delta_df`, `delta_p` di katalog.
- **Bukti:** `validation/test_cbsem_literature.py` (χ², df, CFI, TLI, RMSEA + CI, SRMR, AIC, BIC, loading/SE/std.all dalam
  0.0015; invariance χ²/df/CFI dan Δχ² 8.192, p .224), `rworker/tests/testthat/test-cbsem.R` (toleransi absolut). Status
  tabel tetap `r_only` (acuan = lavaan, bukan SmartPLS; ADR-030).

## ADR-040 — Autosave sebagai snapshot `.smtr` + recovery saat start (Accepted, 2026-11-16)
- **Konteks:** ADR-025 meminta autosave setiap 2 menit ke direktori kerja dan recovery setelah crash. Model data di app
  hidup di memori engine (dataset, result) dan renderer (model, layout, narasi), belum ada direktori kerja yang diekstrak.
- **Keputusan:**
  - Snapshot = arsip `.smtr` lengkap (`save_project`) di `<work>\<key>\autosave.smtr` + `info.json` (path proyek asli,
    `base_revision` yang dibuka user, waktu, versi app). `<work>` = `SEMATRIX_WORK` atau `%LOCALAPPDATA%\SEMatrix\work`; dev dan tes
    memakai `.cache\work`. Satu format untuk save dan autosave lebih sederhana daripada direktori ekstrak; ukuran proyek
    tipikal (< 5 MB) membuat ZIP ulang tiap 2 menit murah.
  - `key` = `project_uuid` proyek yang dibuka/disimpan, atau `s-<uuid sesi>` untuk proyek tanpa nama. Renderer hanya menulis
    bila isi berubah sejak autosave terakhir (tanda tangan JSON isi proyek).
  - Snapshot dihapus saat `project.save` berhasil (param `autosave_key`) dan saat engine berhenti normal (`Server.close`).
    Snapshot yang tersisa berarti crash. Saat start, `project.recovery_list` menawarkannya (dialog Pulihkan / Buang / Nanti).
  - Pulihkan = buka snapshot, lalu `projectPath` dan `projectRevision` dikembalikan ke file asli dan `base_revision`, sehingga
    Save menulis ke file asli dan cek konflik (ADR-025) tetap berlaku.
- **RPC baru:** `project.autosave`, `project.recovery_list`, `project.recovery_discard`. **Tes:** `tests/test_autosave.py`
  (crash → recovery → save, close membersihkan, key aman), smoke (start dengan recovery list).

## ADR-041 — Kriteria reflektif hanya untuk konstruk reflektif; format narasi skripsi (Accepted, 2026-11-17)
- **Konteks:** audit tampilan (2026-11-17) menemukan bahwa narasi Bab IV dan badge interpretasi menilai **semua** konstruk
  dengan kriteria reflektif. Konstruk formatif (QUAL, PERF, CSOR, ATTR di Corporate Reputation) mendapat penilaian
  α/rho/AVE dan loading ≥ 0,708, HTMT tertinggi (0,946) berasal dari pasangan formatif, dan konstruk satu indikator ditulis
  "nilai > 0,95 mengindikasikan redundansi". Hair et al. (2022, bab 4–5) membatasi kriteria itu pada konstruk reflektif.
  Selain itu, narasi Indonesia memakai desimal titik dan `p = 0.000`, dan p tidak signifikan atau f² kecil ditandai ✗ merah
  seolah-olah kesalahan.
- **Keputusan:**
  1. `Result.constructs = [{id, mode}]` (opsional di skema `AnalysisResult`) diisi dari ModelSpec. `result/modes.py` membacanya.
     Result lama tanpa field ini memakai fallback: satu loading = `single_item`, selain itu `reflective`.
  2. Aturan YAML bisa memakai `modes: [reflective]`. Aturan ini dipasang di outer loading, α, rho_A, rho_c, AVE, dan HTMT
     (matriks: kedua konstruk harus reflektif). Narasi memakai filter yang sama dan menyebut konstruk formatif dan satu
     indikator dalam satu kalimat penjelasan.
  3. Aturan `descriptive: true` (p jalur, f², R², Q²predict): temuannya tetap ditandai di sel, tetapi tidak dihitung di
     ringkasan ✓/⚠/✗. UI menampilkan nilai di bawah ambang sebagai "–" abu-abu, bukan ✗ merah.
  4. Narasi dan DOCX: desimal mengikuti bahasa (koma untuk `id`, titik untuk `en`), APA aktif secara default
     (`p < 0,001`, bukan `p = < 0,001` berkat helper `p()`), simbol ≥ dan →.
- **Tes:** `tests/test_narrative_modes.py`, serta penyesuaian `test_reporting.py` dan `test_prd_features.py` ke desimal koma.

## ADR-042: Tampilan "Tinta & Kertas", menu native, dan varian model (Accepted, 2026-11-21)
- **Konteks:** pemilik proyek menilai tampilan awal generik ("AI slop"), lalu meminta redesign (docs/19). Audit antislop 001
  (`anti-slop/audit-001-2026-11-21.md`) menemukan 20 masalah: mode terang tidak pernah teruji, mode Padat bekerja terbalik,
  splitter dan dialog tidak bisa dipakai dengan keyboard, palet bawaan Tailwind tanpa alasan, aksen biru di semua tempat,
  dan sebagainya. Pembanding fitur dengan SmartPLS juga menunjukkan bahwa proyek baru, undo model dari menu, zoom diagram,
  filter indikator, perataan konstruk, dan beberapa model per proyek belum ada.
- **Keputusan:**
  1. **Palet "Tinta & Kertas"** (docs/19 §3.1): meja `#EEF1F4`, kertas putih, tinta `#1B2430`, grafit `#5B6573`, biru
     pulpen `#2348A8` sebagai satu-satunya aksen (aksi dan nilai signifikan), hijau `#2A7349` untuk kriteria terpenuhi,
     stempel `#B4232C` untuk kriteria gagal. Mode gelap punya padanan sendiri. Semua pasangan teks lolos AA, dan batas
     kontrol (`--rule-strong`) minimal 3:1. Nilai dan alasannya ada di kepala `app/src/renderer/styles.css`. Ekspor diagram
     memakai warna terang yang sama karena dicetak di kertas putih.
  2. **Tipografi:** IBM Plex Sans (antarmuka, tabel) dan Literata (naskah, diagram), OFL, dibundel offline, dengan satu skala
     11/12/13/15/20 px.
  3. **Kerangka desktop:** title bar dan menu bar native Windows (File, Edit, View, Help, sesuai permintaan pemilik), panel
     rapat tanpa bayangan. Bayangan hanya untuk yang melayang (menu, dialog, halaman Bab IV). Tema, kerapatan, bahasa,
     diagnostik, dan Tentang pindah ke menu, sehingga topbar hanya berisi alur kerja. Edit > Urungkan/Ulangi bekerja pada
     model; Ctrl+plus/minus/0 untuk zoom diagram; ukuran antarmuka tanpa pintasan.
  4. **Tanpa pustaka UI:** Material UI dan Emotion dilepas. Dialog memakai `<dialog>` native (`components/AppDialog.tsx`),
     ikon berupa path SVG Material Symbols yang di-inline (Apache-2.0, dicatat di Tentang).
  5. **Varian model:** satu `.smtr` bisa memuat beberapa model. Field tingkat atas `models/default.json` selalu varian aktif;
     `variants`, `active_variant`, dan `result_variants` hanya ditulis bila ada lebih dari satu varian, jadi berkas lama dan
     berkas satu model tidak berubah. Setiap varian membawa hasil (lewat `result_variants`) dan draf Bab IV-nya sendiri.
     Overlay kanvas hanya menggambar hasil dari varian aktif pada revisinya; setiap varian mengingat revisinya saat
     ditinggalkan (`renderer/variants.ts`).
- **Tidak dipilih:** palet node bebas warna, font size per node, dan banyak tab dokumen ala SmartPLS. Diagram tetap bergaya
  jurnal karena warna di SEMatrix membawa makna. docs/01 juga menetapkan SEMatrix tidak meniru tampilan SmartPLS.
- **Tes:** Vitest `alignedLayout`; pytest `test_project_variants.py` (simpan/buka varian, skema); smoke menjalankan varian
  (duplikat, pindah, draf per varian, simpan dan buka ulang, hapus), perataan + undo, serta screenshot kedua tema yang gagal
  bila tema tidak benar-benar berganti.

## ADR-043: Angka di Bab IV bisa dilacak ke sel tabel asalnya (Accepted, 2026-11-21)
- **Konteks:** docs/19 §3 menjadikan "naskah yang bisa dilacak" elemen pembeda SEMatrix: setiap angka di Bab IV harus bisa
  ditunjukkan asal tabel dan selnya. Sampai Tahap 1, `narrative.generate` hanya mengembalikan teks.
- **Keputusan:**
  1. Generator (`narrative/generator.py`) membungkus setiap angka pecahan dari tabel hasil sebagai `Traced` (subkelas
     `float` dengan sumber `{result_id, table, row, col}`). Template tidak berubah. Formatter `num`, `num2`, `pval`, dan `p`
     menandai angka `Traced` dengan karakter private-use; setelah render, penanda dibuang dan posisinya menjadi `spans`.
     Angka hasil hitungan ulang di generator (misalnya `abs()` untuk skewness) tidak dilacak.
  2. `NarrativeResult` mendapat `spans: NarrativeSpan[]` (opsional). Offset memakai satuan UTF-16 agar sama dengan indeks
     string JavaScript. `row` dan `col` memakai indeks yang sama dengan temuan interpretasi.
  3. Spans hanya berlaku untuk teks persis seperti yang dihasilkan. Begitu naskah disunting, renderer membuang spans dan
     mengatakannya di panel "Asal angka"; "Buat ulang draf" mengembalikan pelacakan. Spans ikut tersimpan di proyek
     (narasi proyek dan narasi per varian).
  4. UI: Bab IV punya mode Baca (angka berupa tombol bergaris bawah) dan Sunting. Panel "Asal angka" menampilkan tabel,
     baris, kolom, perhitungan, subsampel, dan seed; "Buka di tab Hasil" membuka tabel itu dan menandai selnya.
  5. Teks dan DOCX tidak berubah: `text` tetap teks polos.
- **Tes:** `tests/test_narrative_spans.py` (setiap span menunjuk sel yang nilainya tercetak di posisi itu, teks tanpa
  penanda, skema); smoke: angka reliabilitas di naskah membuka sel bertanda dengan nilai yang sama.

## ADR-044: Hasil mencatat inputnya; pekerjaan tidak hilang diam-diam (Accepted, 2026-11-22)
- **Konteks:** audit 2026-11-22 membuktikan Bab IV/DOCX memakai run paling lama, angka basi tampil setelah buka proyek,
  tombol X dan ganti data menghilangkan pekerjaan, kode R memberi angka lain, dan engine mati tidak terdeteksi.
- **Keputusan:**
  1. Setiap Result menyimpan `inputs` (dataset_id, model, opsi import, transformasi) dan `created_at`
     (`result/provenance.py`). Hasil **berlaku** hanya selama inputnya sama dengan yang terbuka (`lib/currency.ts`).
     Ini menggantikan penghitung revisi ADR-042 butir 5. Hasil tanpa `inputs` (versi lama) dianggap usang.
  2. Bab IV, DOCX, XLSX, kanvas, dan kartu skor memakai satu hasil per jenis: yang terbaru dan masih berlaku
     (`result/selection.py`).
  3. Tutup, proyek baru, buka, dan ganti data bertanya dulu. Ganti file data melepas hasil dan path proyek lama.
     Snapshot autosave hanya dihapus oleh simpan atau "Jangan simpan", **bukan** saat engine berhenti (mengubah ADR-040).
  4. Naskah yang disunting tidak pernah diganti tanpa bertanya. Angka di luar bagian yang disunting tetap terlacak
     (mengubah ADR-043 butir 3; `lib/spans.ts`).
  5. Kode R dibuat engine dari Result (`export/r_code.py`) dan diuji dengan menjalankannya.
  6. Engine berhenti menampilkan banner. `session.restore` mengembalikan data dan hasil setelah dinyalakan ulang.
- **Tes:** `tests/test_result_integrity.py`, `validation/test_r_code.py`, `app/src/renderer/store.test.ts`.

## ADR-045: Koreksi angka CB-SEM (Accepted, 2026-11-22)
- **Konteks:** audit menemukan CR, AVE, GFI, HTMT, SE, Bollen-Stine, dan invariance yang salah pada model di luar CFA acuan.
- **Keputusan:**
  1. CR (omega) dan AVE selalu dari CFA model pengukuran. `semTools::AVE` dipanggil dengan `dropSingle = FALSE` karena
     semTools 0.5-10 salah indeks bila ada konstruk satu indikator.
  2. GFI/AGFI memakai rumus Joreskog-Sorbom (melaksanakan ADR-028), kosong pada FIML dan WLSMV. Nilai lavaan disimpan
     sebagai `gfi_lavaan`. CMIN/DF dihitung di R, bukan di Python seperti tertulis di ADR-028.
  3. HTMT dikirim dengan `htmt2 = FALSE`. MLR/WLSMV selalu memakai SE robust.
  4. Formatif, moderasi, dan HOC ditolak dengan kode error, bukan dibuang. WLSMV memperlakukan indikator tunggal sebagai
     kontinu, dengan peringatan.
  5. Invariance hanya menguji model pengukuran (label jalur mengunci koefisien antar grup).
  6. Bollen-Stine melaporkan `pvalue_bollen_stine` dan butuh ML + data lengkap.
  7. Solusi tidak konvergen atau tidak teridentifikasi menjadi error. Efek tidak langsung (1-4 mediator) dan total memakai
     nama pengguna, dengan CI.
- **Tes:** `validation/test_cbsem_integrity.py`. testthat yang dulu mengunci GFI 0.959 kini mengharapkan 0.943.

## ADR-046: Alur kerja UI dan fitur Fase 4 (Accepted, 2026-11-22)
- **Keputusan:**
  1. Layar Mulai; langkah di topbar berstatus; Hitung berupa dialog (pilih analisis, lalu setting) yang membuka semua
     setting engine.
  2. Hasil dibuka di **Ringkasan model** (kartu skor dari `interpret.evaluate`, setiap sel menuju tabelnya).
  3. Status `verified_smartpls` tampil sebagai "Metode tervalidasi pada data acuan", bukan klaim bahwa data pengguna sama
     dengan SmartPLS. Matriks berkriteria diwarnai menurut putusan, bukan besar nilai.
  4. Bandingkan dua hasil (`result.compare`, selisih > 0.10 ditandai), kalkulator inverse square root (`sample.min_n`),
     dan PDF Bab IV lewat `printToPDF` dengan tabel APA yang sama dengan DOCX (`result/report_tables.py`).
- **Tes:** `tests/test_workflow_support.py`, `lib/workflow.test.ts`, smoke (termasuk PDF).

## ADR-047: Kovarians error CB-SEM (Accepted, 2026-11-22)
- **Konteks:** Banyak model CB-SEM membutuhkan kebebasan kovarians residual indikator (`a ~~ b`) berdasarkan teori dan
  petunjuk modification indices (MI).
- **Keputusan:**
  1. `ModelSpec.covariances` menyimpan daftar pasangan indikator `{a, b}`. `validate_cb` menolak pasangan identik, indikator
     tak dikenal, atau duplikat; `validate_pls` menolaknya dengan `MODEL_UNSUPPORTED` (tidak dibuang diam-diam).
  2. Id aman memetakan indikator ke `iXXXX`, dan `cb_measurement_syntax` menambahkan `a ~~ b` (dipakai oleh `cb_run`, CFA
     reliabilitas, dan `cb_invariance`), sementara `cb_htmt_syntax` menjaga sintaks `=~` murni untuk `semTools::htmt`.
  3. Tabel `cb_covariances` (`lhs`, `rhs`, `est`, `se`, `z`, `p`, `std_all`, `ci_lo`, `ci_hi`) ditambahkan ke katalog
     `cb_sem.json`, ikut provenance (`MODEL_FIELDS`), `currency.ts`, simpan/buka `.smtr`, dan narasi Bab IV.
  4. Di UI, tabel `cb_mi` menyediakan tombol manual **Bebaskan kovarians** untuk baris `~~` antar-indikator (tidak pernah
     diterapkan otomatis), dan panel Model menampilkan daftar serta kontrol tambah/hapus kovarians error.
- **Tes:** `validation/test_cbsem_integrity.py::test_political_democracy_with_error_covariances` (χ² = 38,125; df = 35;
  CFI = 0,995), `tests/test_cb_syntax.py`.

## ADR-048: Konstruk orde kedua (second-order) CB-SEM (Accepted, 2026-11-22)
- **Keputusan:** `validate_cb` menerima `higher_order` lewat `_check_higher_order` (tidak lagi menolak `MODEL_CB_HOC`).
  `cb_measurement_syntax` merender faktor orde kedua `H =~ F1 + F2`, sedangkan `cb_htmt_syntax` tetap memakai konstruk
  orde pertama saja untuk `semTools::htmt`. `analyses.ts` mengizinkan HOC di `cb.run` dan `cb.invariance`.
- **Tes:** `validation/test_cbsem_integrity.py::test_second_order_cb_sem`.

## ADR-049: Estimator dan opsi CB-SEM lanjutan (Accepted, 2026-11-22)
- **Keputusan:** `CbSettings` mendukung estimator `MLM`, `GLS`, `ULS`, `WLS`, `DWLS` (selain `ML`, `MLR`, `WLSMV`),
  `missing = "pairwise"` (untuk non-ML), `mimic` (`lavaan`/`Mplus`/`EQS`), `std_lv`, `boot_ci_type` (`perc`/`bca.simple`),
  dan `information` (`default`/`expected`/`observed`) yang dikirim eksplisit ke `cb_estimate.R` dan `cb_invariance.R`
  (menutup K6). `MLM` memakai SE robust dan indeks `.robust`/`.scaled`.
- **Tes:** `tests/test_cb_settings.py`, `validation/test_cbsem_integrity.py::test_cb_additional_estimators_run`,
  `test_cb_std_lv_mimic_pairwise_and_bca_ci`.

## ADR-050: Partial invariance & latent means CB-SEM (Accepted, 2026-11-22)
- **Keputusan:** `CbSettings.group_partial` diterjemahkan lewat `IdMap` ke id aman di `cb_invariance_request` dan dikirim
  sebagai `group.partial` ke langkah Metric dan Scalar di `cb_invariance.R`. Langkah Scalar mengekstrak `cb_latent_means`
  (rata-rata laten per grup) ke katalog `cb_invariance.json`.
- **Tes:** `validation/test_cbsem_integrity.py::test_partial_invariance_and_latent_means`.

## ADR-051: Perbandingan model CB-SEM bersarang dengan lavTestLRT (Accepted, 2026-11-22)
- **Keputusan:** Method `cb.compare` (`run_cb_compare` -> `cb_compare.R`) memfit dua model CB-SEM dengan estimator dan
  opsi yang sama lalu menjalankan `lavaan::lavTestLRT(fit1, fit2)` untuk menghasilkan tabel `cb_lrt`
  (`orchestrator/sematrix/result/catalog/cb_compare.json`). Tersedia di dialog Hitung UI untuk proyek dengan >= 2 varian.
- **Tes:** `validation/test_cbsem_integrity.py::test_nested_cb_model_comparison_lrt`.

## ADR-052: Interaksi laten CB-SEM via semTools::indProd (Accepted, 2026-11-22)
- **Keputusan:** `validate_cb` menerima `moderations` lewat `_check_moderations`. `cb_prepare_moderations` di
  `cb_estimate.R` membangkitkan product indicators lewat `semTools::indProd` (double-mean-centered untuk `two_stage`/
  `product_indicator`, residual-centered untuk `orthogonal`), memetakan konstruk interaksi ke nama aman lavaan `int_k`
  lalu memetakan kembali ke id aman `cXXX*cYYY` dan `iXXXX*iYYYY` agar `IdMap.name_of` menghasilkan nama pengguna.
- **Tes:** `validation/test_cbsem_integrity.py::test_cb_moderation_indprod`.

## ADR-053: Parsing sintaks lavaan lewat lavParseModelString (Accepted, 2026-11-22)
- **Keputusan:** `cb_parse_syntax` di `rworker/R/cb_parse.R` memakai `lavaan::lavParseModelString` untuk mengurai
  konstruk (`=~`), faktor orde kedua, jalur (`~`), dan kovarians (`~~`), sambil tetap menolak parameter tetap, label,
  intersep (`~ 1`), dan operator tak dikenal dengan `MODEL_SYNTAX_UNSUPPORTED`. `parse_lavaan_via_r` dipakai di
  `model.from_lavaan` saat R worker aktif, dengan `from_lavaan_syntax` sebagai cadangan sinkron.
- **Tes:** `validation/test_cbsem_integrity.py::test_parse_lavaan_via_r`.

## ADR-054: Power analysis CB-SEM, deskriptif lanjutan, skor laten, dan lisensi otomatis (Accepted, 2026-11-22)
- **Keputusan:**
  1. `cb_power` (`rworker/R/cb_power.R`, RPC `sample.cb_power`) menghitung power post-hoc dan ukuran sampel minimum
     a-priori untuk RMSEA menggunakan distribusi chi-square non-sentral (MacCallum, Browne, & Sugawara, 1996) tanpa
     menambah paket CRAN eksternal.
  2. `data_describe` menambah `shapiro_p`, matriks korelasi indikator (Pearson, Spearman, polikorik), deteksi outlier
     Mahalanobis, dan distribusi Likert.
  3. `pls_estimate` menambah `lv_descriptives` dan `lv_covariances`; `pls_predict` menambah `predict_lv`.
  4. `interpret/engine.py` menambah `validate_profile_file`, `format.ts` menambah `setNumberLocale`, `rworker_client.py`
     mendukung `SEMATRIX_JOB_TIMEOUT`, `update_check.py` memverifikasi SHA-256 installer, dan `scripts/generate-licenses.py`
     membangkitkan `docs/LICENSES-generated.txt`.
- **Tes:** `testthat` (`cb_power`), `tests/test_version.py`, `store.test.ts` (K7), `npm run check`, snapshot `data.describe`/`pls.run`/`pls.predict`.

## ADR-055: Review W4/W5, angka yang dikoreksi (Accepted, 2026-11-22)
- **Konteks:** W4.1-W4.8 dan sebagian W5 dicentang setelah tes "jalan tanpa error". Review terhadap paket R langsung, angka
  tercetak, dan klik di aplikasi menemukan angka salah, fitur yang tidak tersambung, dan engine yang bisa membeku.
  **Mengoreksi ADR-037, 048, 049, 050, 051, 052, 053, dan 054.**
- **Angka:**
  1. Redundancy analysis = koefisien jalur konstruk -> item global (Chin, 1998; Hair et al., 2022). `doRedundancyAnalysis()`
     cSEM mengukur hal lain (0,993, sedangkan SmartPLS mencetak 0,874).
  2. MLR memakai `se = "robust.huber.white"`. `se = "robust"` oleh lavaan menjadi `robust.sem` pada data listwise.
  3. Invariance mengirim `group.label`. Tanpa itu lavaan mengurutkan grup menurut kemunculan di data, sehingga label
     `cb_latent_means` tertukar.
  4. Second-order: CR/AVE dari CFA orde pertama. Pada langkah Scalar intersep dimensi dikunci 0 (Chen, Sousa & West, 2005).
  5. Interaksi laten: residual product indicator yang berbagi item berkovarians (Little, Bovaird & Widaman, 2006). Metode
     orthogonal mengunci kovarians interaksi dengan komponennya = 0. Suku interaksi tidak masuk rute mediasi. Estimator
     ordinal, invariance, dan `cb.compare` menolak interaksi.
  6. `cb.compare` memberi nama tiap model, menolak variabel berbeda, df sama, dan model tak bersarang (`semTools::net`).
  7. `predict_lv` dulu selalu kosong. Sekarang prediksi komposit dirata-ratakan lintas repetisi (seminr hanya menyimpan
     repetisi terakhir), untuk konstruk endogen, memakai fungsi internal `prediction_matrices` (versi dikunci).
  8. Polikorik memakai `lavaan::lavCor` (skala sampai 11 kategori, maksimum 60 item). Mahalanobis hanya memuat p < 0,001.
  9. Power memakai `semTools::findRMSEApower` (prinsip 1). Ukuran sampel dicari dengan biseksi di atas fungsi itu.
- **Hasil lama:** Result mencatat `numbers_revision`. Hasil revisi 0 untuk redundancy, invariance, compare, dan `cb.run`
  ber-MLR, berinteraksi, atau orde dua dianggap usang (`lib/currency.ts`). PLS lain dan CB-SEM ML biasa tetap berlaku.
- **Engine:** panggilan R singkat (power, parser, what-if) memakai worker sendiri dan dijawab dari thread. Job memakai pool
  `max(1, min(2, cpu/4))`. Timeout berasal dari env, lalu profil tim, lalu 30 menit.
- **Sintaks lavaan:** R hanya menerima id aman (ADR-016). Yang tidak bisa digambar ditolak, termasuk isi atribut `modifiers`
  dan `constraints` yang tidak muncul sebagai baris. Parser cadangan Python dihapus. Dialognya **mengimpor** sintaks menjadi
  model kanvas. Mode sintaks penuh ADR-019 (sintaks sebagai sumber, badge) belum dibuat.
- **Profil tim:** `team-profile.json` di `%APPDATA%\SEMatrix` (dev: `.cache\config`), dibagikan sebagai `team-profile.zip`.
  Isinya ambang dari daftar tetap, setting awal, seed, folder pembaruan, dan timeout, divalidasi per field di `profile.py`.
  Rule YAML bebas tidak diimpor, jadi `validate_profile_file` yang tidak pernah dipakai dihapus. Ambang yang diubah disitasi
  atas nama profil, dan draf Bab IV mencatat `profile_key`.
- **Pembaruan:** installer hanya dibuka bila namanya file `.exe` di folder rilis dan salinan lokalnya cocok SHA-256. Path tidak
  pernah datang dari renderer.
- **Layar dan ekspor:** layar tetap titik desimal (ADR-021), jadi `setNumberLocale` yang tidak dipakai dihapus. XLSX tidak
  mengubah teks menjadi formula. Model Fit memakai nama AMOS dan df bulat.
- **Koreksi 2026-11-22 (serah-terima):** butir 5 terlalu luas. Item milik konstruk satu indikator tidak punya error,
  sehingga kovarians residualnya membuat model tidak teridentifikasi. Ini regresi yang belum diperbaiki (docs/20 K10, W6.1).
- **Perlu ditinjau manusia (D6):** butir 4, 5, dan 7 memakai rujukan yang tidak dibaca langsung.
- **Tes:** `validation/test_review_w4.py`, `validation/test_literature_extra.py`, `orchestrator/tests/test_jobs.py`,
  `test_w5.py`, `test_export_review.py`, `app/src/renderer/lib/review.test.ts`.

## ADR-056: Perbaikan pra-rilis W6.1–W6.5 (Accepted, 2026-11-22)
- **Konteks:** Serah-terima menemukan regresi K10 (interaksi laten satu indikator gagal `CB_NOT_IDENTIFIED`), serta K11
  (invariance/compare belum sampai Bab IV/DOCX/PDF), K12 (tooltip ambang mati), K13 (id aman di error R & moderasi
  simetris `A×B`/`B×A`), dan K15 (folder `<tmp>\update` belum dibersihkan).
- **Keputusan:**
  1. `cb_prepare_moderations` (`rworker/R/cb_estimate.R`) hanya memberi kovarians residual antar product indicator bila
     item yang dibagi berasal dari konstruk multi-indikator dan kedua product indicator bukan satu-satunya indikator faktor
     interaksinya, sambil mempertahankan `~~ 0*` pada metode `orthogonal`.
  2. `KEY_TABLES` (`report_tables.py`), `generate_narrative()` (`generator.py`), dan `cb_{id,en}.j2` kini menyertakan
     `cb_invariance`, `cb_latent_means`, dan `cb_lrt` dengan pelacakan angka (`spans`).
  3. `interpret.hints.*` (`i18n/{id,en}.json`) melepas angka ambang statis karena kolom/tooltip sudah menampilkan
     `finding.threshold` dari profil aktif.
  4. `_check_moderations` (`validate.py`) menolak pasangan simetris `A×B` bersama `B×A` pada DV yang sama; `analysis.py`
     memetakan id aman pada `RWorkerError.message` lewat `unmap_safe_ids`.
  5. `clean_tmp` (`paths.py`) ikut menghapus folder `<tmp>\update`.
- **Tes:** `validation/test_review_w4.py::test_interaction_with_single_item_is_identified`, `tests/test_reporting.py`,
  `tests/test_cb_syntax.py`, `tests/test_jobs.py`, `npm run check`, `testthat`.

## ADR-057: Konvensi LISREL untuk CB-SEM (Accepted, 2026-11-25)
- **Konteks:** Tim membandingkan `cb.run` dengan output LISREL 8.80 (SIMPLIS, ML, N = 600). Angka SEMatrix berbeda karena tiga
  konvensi, bukan karena salah hitung: (1) chi-square LISREL memakai N − 1 (likelihood Wishart), lavaan memakai N; default
  SEMatrix juga FIML; (2) LISREL menetapkan varians laten eksogen = 1 dan memakai loading pertama sebagai skala laten
  endogen; (3) LISREL mencetak solusi dengan varians semua laten = 1 (`std.lv` lavaan) dengan t dari parameterisasi itu.
  Pada data mentah tim, lavaan dengan ketiga konvensi itu memberi **semua** koefisien, SE, t, R², chi-square (114,62),
  RMSEA, SRMR, RMR, ECVI, GFI, dan AGFI yang sama persis dengan LISREL.
- **Keputusan:**
  1. Setting baru `likelihood` (`"normal"` default, `"wishart"`) dikirim eksplisit ke lavaan untuk ML di `cb_run`,
     `cb_invariance`, dan `cb_compare` (`cb_likelihood`). Wishart hanya untuk ML + listwise (`CbSettings`, R menolak FIML).
  2. Setting baru `lisrel` (hanya `cb.run`): `cb_unit_variance` memilih konstruk eksogen (tanpa panah masuk, bukan dimensi
     orde dua, bukan interaksi laten), lalu `cb_measurement_syntax` menulis `X =~ NA*x1 + …` dan `X ~~ 1*X`. Tidak boleh
     bersama `std_lv`. Invariance dan compare tetap marker/`std_lv` karena identifikasi tesnya bergantung pada itu.
  3. `cb_loadings`, `cb_paths`, `cb_covariances`, `cb_defined` mendapat kolom `std_lv` (`parameterEstimates`) dan
     `se_lv` = |std_lv / z| (`cb_se_lv`). `standardizedSolution(type = "std.lv")` tidak dipakai karena SE delta-nya bukan yang
     dicetak LISREL (0,040 vs 0,049). Kolom ini tampil di layar dan XLSX, tidak di Word (Word tetap AMOS).
  4. Menu Hitung punya pilihan "Konvensi LISREL" (ML → Wishart + listwise). Diagram menampilkan `std_lv` bila
     `settings.lisrel`, selain itu `std_all`.
  5. Tidak disamakan: NFI/NNFI (chi-square model independen LISREL 8803 vs baseline lavaan 4324) dan AIC/CAIC (LISREL
     χ² + 2q, lavaan −2logL + 2q). Menyamakannya berarti menghitung ulang di luar lavaan (prinsip 1).
- **Acuan:** angka cetak LISREL di `validation/expected/literature/lisrel_semmm.json`. Data mentah tim tidak masuk repo;
  `validation/datasets/lisrel_semmm.csv` dibuat `make_lisrel_semmm.R` dengan matriks kovarians cetak LISREL (dua desimal),
  sehingga toleransi tes mencakup pembulatan itu (estimasi 0,01; SE 0,002; t 1 %; χ² 1,0).
- **Tes:** `validation/test_cbsem_lisrel.py`, `tests/test_cb_settings.py::test_lisrel_conventions`, `testthat`
  (`test-cbsem.R`), `lib/review.test.ts`, `lib/lib.test.ts`, snapshot `cb.run`.

## ADR-058: Sintaks LISREL SIMPLIS di editor sintaks (Accepted, 2026-11-25)
- **Konteks:** Tim terbiasa menulis model gaya LISREL (`RD1-RD4 = RD`, `SK = RD RC`), bukan `=~`, `~`, `+` milik lavaan.
- **Keputusan:**
  1. `sematrix/model/simplis.py` menerjemahkan SIMPLIS ↔ `ModelSpec`, hanya teks (tanpa hitungan, tanpa R). Yang dibaca:
     `Latent Variables`, `Relationships`/`Equations` (`indikator = laten`, `laten = penyebab`), `Paths` (`A -> B C`),
     dan `Let the errors of a and b correlate`. Baris data, ukuran sampel, opsi, dan output dilewati: data = dataset yang
     terbuka, setting = dialog Hitung. Laten yang dideklarasikan tanpa indikator diabaikan seperti di LISREL.
  2. Rentang `RD1-RD4` mengikuti urutan kolom dataset (cara LISREL membacanya), atau nomor bila tidak ada dataset.
  3. `model.from_lavaan` mengenali gaya otomatis: teks tanpa `~` dibaca sebagai SIMPLIS (lavaan selalu memakai `~`).
     `model.to_lavaan` menerima `dialect: "lavaan" | "simplis"`; dialog sintaks punya pilihan "Tampilkan model sebagai".
  4. Ditolak, bukan dibuang (seperti ADR-053): nilai tetap/awal (`1*`), constraint kesamaan, cross-loading, indikator
     sebagai penyebab laten, rentang terbalik, dan baris tak dikenal setelah model dimulai.
  5. Laten tanpa indikator yang semua panahnya ke laten dibaca sebagai konstruk orde dua. SIMPLIS tidak membedakan dimensi
     dari akibat, jadi jalur dari konstruk orde dua digambar di kanvas.
- **Tes:** `orchestrator/tests/test_simplis.py`, `validation/test_cbsem_lisrel.py::test_simplis_input_gives_the_reference_model`.

## ADR-059: Validasi per paradigma, tata letak indikator, skor laten, tooltip glosarium (Accepted, 2026-11-25)
- **Keputusan:**
  1. **K8.** `model.validate` mengembalikan `cb_valid`/`cb_errors` (aturan `validate_cb`) di samping `valid`/`errors` (PLS).
     `lib/validity.ts` membacanya: CFA tanpa jalur atau model berkovarians tidak lagi bertanda "!", Inspector menulis "Siap
     dihitung dengan CB-SEM", dan `blocker()` memakai aturan CB untuk `cb.*`.
  2. **K9.** `placeIndicators()` (`lib/layout.ts`) menaruh indikator di sisi yang disarankan panah, kecuali sisi itu sudah
     ditempati konstruk atau indikator lain; lalu sisi bebas berikutnya (termasuk bawah). Kanvas, ekspor gambar, dan posisi
     label memakai fungsi yang sama. Indikator yang digeser tetap pada offset-nya.
  3. **K17.** `hasWrongNumbers()` menandai usang `pls.predict` dan `data.describe` dengan `numbers_revision` < 1.
  4. **W5.4.** `pls.run` punya tabel matrix `lv_scores` (`estimate_pls()$construct_scores`), baris = nomor baris file data
     (casewise mempertahankan nomornya). Katalog mendapat `index_kind: "case"` agar nomor baris tidak dipetakan sebagai id.
     Tabel ini masuk XLSX, tidak masuk Word/PDF.
  5. **W5.7.** `lib/glossary.ts` menyatukan daftar istilah Glosarium dan peta tabel → istilah; judul tabel di Hasil
     menampilkan arti istilah saat disorot.
- **Tes:** `tests/test_rpc_schema.py::test_model_validate_reports_cb_rules_apart`, `lib/validity.test.ts`, `lib/lib.test.ts`
  (sisi bebas), `lib/review.test.ts`, `validation/test_pls_extras.py::test_lv_scores_keep_the_row_numbers_of_the_data`,
  snapshot `pls.run`.

## ADR-060: Nama aplikasi SEMatrix (Accepted, 2026-11-30)
- **Konteks:** "SEMora" adalah nama kerja. Installer 0.2.0 (`SEMora-Setup-0.2.0.exe`, appId `team.semora.desktop`) sudah
  terpasang di laptop tim dan memuat angka yang salah (ADR-044 s.d. ADR-046, ADR-055).
- **Keputusan:**
  1. Nama merek **SEMatrix** untuk teks UI, judul jendela, docs, dan nama installer (`SEMatrix-Setup-<versi>.exe`).
     Identifier memakai `sematrix` (paket Python `sematrix`, `appId: team.sematrix.desktop`, `sematrix-app`), env var
     `SEMATRIX_*`, penanda protokol `@@SEMATRIX@@`, nama class `Sematrix*`.
  2. `appId` diganti, jadi SEMatrix terpasang di samping SEMora 0.2.0, bukan menimpanya, dan pembaruan otomatis 0.2.0 tidak
     menyambung ke SEMatrix. Tim meng-uninstall SEMora 0.2.0 sendiri. Karena 0.2.0 memuat angka salah, pemisahan ini disengaja.
  3. Folder data pindah ke `%APPDATA%\SEMatrix` dan `%LOCALAPPDATA%\SEMatrix`. Saat SEMatrix terpasang pertama kali start,
     `app/src/main/legacyData.ts` **menyalin** `team-profile.json`, `window-state.json`, dan folder autosave `work` dari folder
     SEMora (tidak memindahkan, tidak menimpa). Penyimpanan Chromium (daftar file terakhir, tema, bahasa) tidak disalin.
  4. File proyek disimpan dengan ekstensi **`.smtr`** (huruf mati SEMatrix; pendek dan tidak dipakai software umum).
     Isinya tetap ZIP yang sama dan tidak menyimpan nama merek. `.semproj` dari SEMora 0.2.0 tetap terbuka lewat dialog
     Buka, klik ganda (installer mendaftarkan keduanya), dan recovery (`autosave.semproj`). **Simpan** menimpa file yang
     dibuka dengan ekstensinya sendiri; **Simpan sebagai** memakai `.smtr`. Asosiasi `.semmodel` dihapus karena fitur
     ekspor/impor model belum ada.
  5. Dokumen lama diganti namanya secara mekanis (path dan identifier tetap valid). Penyebutan "SEMatrix 0.2.0" di catatan
     sejarah berarti SEMora 0.2.0.
- **Tes:** `app/src/main/main.test.ts` (`migrateLegacyData`, `isProjectFile`),
  `orchestrator/tests/test_autosave.py::test_semora_snapshot_is_still_offered`.

## ADR-061: Dukungan macOS arm64 dan x64 (Accepted, 2026-12-03)
- **Konteks:** ADR-011 membatasi v1-v2 ke Windows x64. Pemilik proyek ingin SEMatrix berjalan di Mac Intel dan Apple
  Silicon. Cek kesiapan 2026-12-03: kode analisis (R, adapter, UI) sudah lintas platform. Yang terikat Windows adalah path
  executable, folder data (`APPDATA`/`LOCALAPPDATA`), `taskkill`, R portable, script build PowerShell, NSIS, updater `.exe`,
  dan CI. Pemilik proyek menyetujui rencana [22](22-rencana-macos.md) dan meminta seluruhnya dijalankan (2026-12-03).
- **Keputusan:**
  1. **Satu repo dan satu `main`**, tanpa branch per platform. Perbedaan OS hanya ada di lapisan platform
     (`app/src/main/platform.ts`, `orchestrator/sematrix/sysdirs.py`) dan script build (`scripts/mac/`).
  2. Target **publik** (MD1), tunduk pada gerbang docs/21, terutama P0 lisensi. Sebelum P0 selesai, `.dmg` hanya untuk tim.
     **arm64 dan x64** sebagai dua `.dmg` (MD2), masing-masing di-build di mesin arsitektur itu. Signing **ad-hoc** (MD3),
     ditinjau ulang sebelum P5 karena Gatekeeper memblokir app ad-hoc yang diunduh. Updater **seperti Windows** (MD5).
  3. Folder data macOS: `~/Library/Application Support/SEMatrix` (profil, `work/`), `~/Library/Caches/SEMatrix/tmp`,
     `~/Library/Logs/SEMatrix`. Folder Windows tidak berubah.
  4. R di macOS dibundel portable dari pkg CRAN (SHA-256 + tanda tangan Developer ID Installer), dibuat relocatable dengan
     `@loader_path` (`scripts/mac/relocate_macho.py`), `Rscript` dibungkus wrapper yang menyetel `RHOME`.
  5. Proses: di POSIX R worker berjalan di process group sendiri (`start_new_session`) dan dihentikan dengan `os.killpg`.
     Electron menghentikan engine beserta semua turunannya (pohon proses dari `ps`). Windows tetap `taskkill /T`.
  6. `latest.json` menyebut installer per platform di `files` (`win-x64`, `mac-arm64`, `mac-x64`); `file`/`sha256` di tingkat
     atas tetap installer Windows untuk 0.2.x (`scripts/write-latest.py`). Rilis tanpa installer platform ini memberi
     `problem: no_installer_for_platform`.
  7. App keluar saat jendela terakhir ditutup, juga di macOS: SEMatrix app satu jendela, dan engine dengan R tidak boleh
     jalan tanpa jendela. Menu aplikasi macOS memuat About dan Quit. Klik ganda Finder lewat event `open-file`.
  8. ADR-013 berlaku lintas OS dan arsitektur. **Toleransi lintas platform (diputuskan 2026-12-04):** snapshot dibuat
     di Windows x64 dan dibandingkan dengan 1e-9 di Windows, **1e-7 di OS lain**, untuk semua tabel
     (`validation/test_snapshots.py`). Dasar: CI macOS pertama (arm64 `macos-15`, x64 `macos-15-intel`). Semua tes
     literatur lulus, dan 11 dari 12 jenis analisis cocok sampai 1e-9. Hanya korelasi polikorik (`lavaan::lavCor`,
     iteratif) yang berbeda, 4 sel dengan selisih terbesar 9,3e-9, identik di arm64 dan x64. Loading konstruk satu
     indikator di arm64 bernilai 0.999999999999997 (Windows: 1). `resample.R` tetap menganggapnya konstan (spread <= 1e-12),
     jadi t dan p tetap kosong.
  9. ADR-011 **Superseded sebagian**: Windows tetap platform utama, dan gate rilis tetap mencakup Windows. Linux dan Windows
     ARM64 tetap di luar cakupan.
- **Belum terbukti** (tidak ada Mac saat implementasi): script `scripts/mac/*`, job CI macOS, dan `.dmg`. Status per fase
  di docs/22 §2.
- **Tes:** `orchestrator/tests/test_sysdirs.py` (folder kedua OS, kill tree, `latest.json` per platform, merge),
  `app/src/main/main.test.ts` (`engineLaunch` macOS, `installedLogDir`, `descendants`).

## ADR-062: Pilih kasus (filter) sebagai langkah transformasi (Accepted, 2026-12-04)
- **Konteks:** pengguna perlu menganalisis sebagian responden saja (mis. satu jenis kelamin, satu wilayah, atau tanpa
  responden yang tidak lolos screening). SPSS punya Select Cases, PRELIS punya perintah `SC`, AMOS memilih kasus lewat
  grouping variable + group value, dan SmartPLS 4 memakai data group. SEMatrix hanya punya variabel grup MGA (ADR-036),
  yang membagi data, bukan memilih subset.
- **Keputusan:**
  1. Filter adalah operasi ketiga di pipeline transformasi (`op: "filter"`, docs/06), di samping `reverse` dan `compute`.
     Dataset hasil filter mendapat id baru dari hash daftar operasi, jadi aturan hasil usang (`inputs.dataset_id`),
     undo, simpan/buka proyek, provenance (`inputs.transforms`), dan ekspor kode R mengikuti tanpa jalur khusus.
     Penyaringan terjadi di Python sebelum `write_job_data`, sehingga R tetap menerima satu matriks data (ADR-015) dan
     hanya id aman (ADR-016).
  2. Bentuk terstruktur, bukan ekspresi bebas: `conditions: [{column, operator, value}]` dengan operator `eq`, `ne`,
     `lt`, `le`, `gt`, `ge`, `missing`, `present`, digabung `combine: "all" | "any"`. Tidak ada parser ekspresi.
  3. Kolom angka dibandingkan sebagai angka (koma desimal diterima); kolom teks dibandingkan sebagai teks kategori, hanya
     `eq`/`ne`. Nilai 1.0 pada kolom angka yang berisi sel kosong cocok dengan "1".
  4. **Sel kosong tidak memenuhi perbandingan apa pun, termasuk `ne`** (seperti SPSS: syarat bernilai missing berarti
     kasus tidak dipilih). Untuk memilih atau membuang sel kosong dipakai `missing`/`present`.
  5. Filter yang tidak menyisakan baris ditolak (`DATA_FILTER_EMPTY`). Baris dinomori ulang. `DatasetInfo.source_rows`
     menyimpan jumlah baris sebelum transformasi; layar Data menampilkan "N dari M responden (difilter)".
  6. Ekspor kode R mengulang filter lewat helper `meets()` dengan aturan yang sama.
- **Belum dikerjakan:** narasi Bab IV belum menyebut syarat filter; n di narasi sudah n setelah filter karena dihitung dari
  data job.
- **Tes:** `orchestrator/tests/test_transform.py` (operator, DAN/ATAU, sel kosong, kategori angka, filter kosong, filter
  setelah compute), `orchestrator/tests/test_rpc_schema.py::test_case_filter_through_rpc_and_project`,
  `validation/test_r_code.py::test_filtered_data_gives_the_same_paths` (skrip R memberi path yang sama dengan engine).

## ADR-063: Repo public dan lisensi GPL-3.0-or-later (Accepted, 2026-12-06; meninjau ulang ADR-010)
- **Konteks:** kuota GitHub Actions habis, dan runner hosted gratis tanpa batas (termasuk macOS arm64) hanya tersedia untuk
  repo public. ADR-010 mensyaratkan peninjauan ulang bila aplikasi atau source dibuka ke luar tim. Repo belum punya lisensi,
  sehingga secara hukum tidak ada yang boleh memakai kodenya walaupun repo terlihat public.
- **Audit sebelum dibuka (2026-12-06, seluruh riwayat git, 58 commit):** tidak ada token, kunci, sertifikat, `.env`, PDF,
  atau data responden. Satu identitas commit (`mgs28-mh`, email pribadi) ikut terbuka. Dataset `validation/datasets/` berasal
  dari seminr/lavaan (GPL) atau sintetis. Seluruh dependensi berlisensi bebas (R 140 paket: MIT/GPL/Apache/LGPL/BSD;
  Python 16; npm 25: MIT/ISC/BSD); tidak ada lisensi non-komersial.
- **Keputusan:**
  1. Source berlisensi **GPL-3.0-or-later** (`LICENSE`, teks resmi FSF). Pilihan ini sesuai syarat ADR-010 ("source code
     harus ikut GPL") dan dengan seminr/cSEM (GPL-3) yang dibundel.
  2. `NOTICE.md` memuat hak cipta, tanpa garansi, daftar komponen pihak ketiga, **tawaran source** untuk R dan paket R GPL
     yang dibundel (CRAN + snapshot PPM di `renv.lock`, permintaan lewat issue selama minimal 3 tahun), asal dataset, dan
     penafian merek (SmartPLS, LISREL, AMOS, SPSS).
  3. Installer membawa `LICENSE` dan `NOTICE.md` di `resources/` (`electron-builder.yml`); `copyright` tidak lagi menyebut
     "internal team use only". `package.json` dan `pyproject.toml` memuat `license = GPL-3.0-or-later`.
  4. Istilah "klon fungsional" diganti "paritas fungsional" (ADR-030, CLAUDE.md, docs/01). Isi aturan ADR-030 tidak berubah:
     black-box, tanpa decompile, tanpa menyalin kode, aset, teks bantuan, tata letak, atau merek SmartPLS.
- **Yang tetap dari ADR-010:** tidak dijual, tanpa aktivasi/payment; fitur tim tetap. Code signing tetap opsional.
- **Keputusan pemilik yang masih terbuka:**
  - `validation/datasets/make_lisrel_semmm.R` memuat matriks kovarians (2 desimal) dari data mentah tim. Bukan data
    responden, tetapi ringkasan statistik data penelitian tim. Hapus dari riwayat sebelum repo dibuka bila tidak boleh publik.
  - Email pribadi di metadata commit. Bisa dibiarkan, atau commit berikutnya memakai alamat `noreply` GitHub.
