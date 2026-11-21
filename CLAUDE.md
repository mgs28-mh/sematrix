# CLAUDE.md — SEMora (nama kerja)

Aplikasi **desktop internal tim, khusus Windows 10/11 x64** (ADR-011; macOS/Linux di luar cakupan) untuk analisis **PLS-SEM** dan **CB-SEM**. Fiturnya setara
SmartPLS 4 dan LISREL/AMOS, ditambah interpretasi otomatis berbahasa Indonesia, narasi Bab IV, dan tabel APA.

> Status: **Fase 1 berjalan**. Spike Fase 0 selesai (hasil di docs 04 §5, 05 §4, 12). Yang sudah ada: R worker
> (`rworker/`), orkestrator Python untuk `pls.run`, `pls.bootstrap`, dan `pls.predict` (`orchestrator/`), dan tes literatur
> terhadap angka SmartPLS 4 (`validation/`; tes bertanda `literature` untuk bootstrap dan PLSpredict butuh ± 5 menit).
> Server JSON-RPC sudah ada: `.venv\Scripts\python -m semora` (stdin/stdout NDJSON). Kontraknya adalah JSON Schema di
> `orchestrator/semora/rpc/schemas/`, dan tipe TS di-generate ke `app/src/shared/rpc-schema.ts` (ADR-032). Aplikasi Electron + React (`app/`)
> sudah bisa import CSV/XLSX/SAV, menggambar model di kanvas (React Flow), menjalankan PLS/Bootstrap/PLSpredict, menampilkan
> hasil di kanvas dan di tabel, menilai hasil dengan aturan Hair et al. (`interpret/rules/hair2022.yaml`), membuat narasi Bab IV
> (ID/EN), export DOCX/XLSX, simpan/buka `.semproj`, dan export paket diagnostik (ADR-027). Installer NSIS sudah bisa dibangun
> (`scripts/build-installer.ps1`) dan diuji otomatis di Windows Sandbox (`scripts/test-sandbox.ps1`). Juga sudah ada: statistik
> deskriptif + gambaran responden, transformasi data (reverse code, skor), BCa, moderasi + simple slope, specific indirect +
> klasifikasi mediasi, hipotesis H1..Hn, HOC two-stage, model fit (cSEM), tabel APA 7 di DOCX, status verifikasi per tabel
> (ADR-030/034), PLSc + PLSc bootstrapping via cSEM (ADR-035), MGA/MICOM (ADR-036), redundancy analysis, HTMT2, CVPAT dua
> model (ADR-037), rekomendasi perbaikan, dan CB-SEM via lavaan + semTools (`cb.run`, `cb.invariance`, ADR-028/039; dicocokkan
> dengan angka tercetak lavaan). Autosave + recovery (ADR-040). Repo git sendiri di `D:\project\sem` (sejak 2026-11-16). Belum ada: export PDF, compare model,
> kalkulator ukuran sampel; installer belum diuji di Windows Sandbox/laptop bersih.
> Status rinci dan backlog: docs/17 dan docs/12.
>
> **Jangan menulis ke drive C.** Sebelum menjalankan npm, pytest, atau aplikasi, dot-source `scripts\dev-env.ps1`: cache npm,
> unduhan Electron, file job, dan temp pytest diarahkan ke `.cache\` di repo. Aplikasi dev menyimpan profil Chromium di
> `.cache\userdata`. pip dipakai dengan `--no-cache-dir`. Terminal di dalam VS Code menyetel `ELECTRON_RUN_AS_NODE=1`;
> script di `app/scripts/` menghapusnya sebelum menyalakan Electron, jadi jalankan Electron lewat script itu. Semua keputusan desain ada di [`docs/`](docs/README.md).

## Keputusan kunci (ringkas)
- **Pemakaian internal tim saja** (ADR-010): tanpa lisensi/penjualan. Paket GPL boleh dibundel.
  Jika aplikasi akan dibagikan ke luar tim, ADR-010 wajib ditinjau ulang.
- **Perhitungan inti = paket R** (ADR-009): seminr + cSEM (PLS-SEM), lavaan + semTools (CB-SEM), psych + nortest (deskriptif),
  boot (BCa). Python sebagai orkestrator,
  interpretasi, narasi, dan export.
- **Acuan hasil** (ADR-008, ADR-030): paket R di atas + angka SmartPLS yang tercetak (buku Hair et al., artikel open access).
  Tim tidak punya lisensi SmartPLS. Setiap fitur berstatus `verified_smartpls` atau `r_only`.
- **Target = klon fungsional SmartPLS 4** (ADR-030): default, tabel, dan angka sama sampai 3 desimal. Cara kerjanya black-box
  (bandingkan output). Jangan decompile, dan jangan menyalin kode, aset, teks bantuan, tata letak, atau merek SmartPLS.
- **Acuan perilaku = SmartPLS 4** (ADR-012): default, nama tabel, kolom bootstrap, susunan report, dan format angka di layar
  mengikuti SmartPLS 4. Tampilan CB mengikuti istilah AMOS. Keputusan rinci ada di ADR-012 s.d. ADR-030.

## Prinsip yang tidak boleh dilanggar
1. **Jangan menghitung ulang statistik yang sudah disediakan paket R.** Python hanya menormalisasi output.
   Hitungan tambahan (mis. klasifikasi mediasi) harus diberi docstring berisi rumus dan sumber, serta punya tes.
2. **Penerjemahan harus tepat.** Setiap adapter (ModelSpec → syntax seminr/cSEM/lavaan, output R → `Result`) wajib punya tes
   di `validation/`, termasuk tes kecocokan dengan angka di buku Hair et al. Lihat [docs/11-validation-testing.md](docs/11-validation-testing.md).
3. **Setting eksplisit.** Semua opsi yang memengaruhi angka (weighting scheme, max iter, stop criterion, estimator, `mimic`,
   missing) dikirim eksplisit ke R. Jangan bergantung pada default paket yang bisa berubah antar versi.
   Default kita meniru SmartPLS: path weighting, max iter 3000, stop 1e-7, bootstrap 5000.
4. **Versi paket R dikunci** dengan `renv.lock`. Upgrade hanya lewat PR yang menjalankan seluruh tes regresi.
5. **Reproducible & deterministik lintas laptop** (ADR-013). Seed yang sama memberi angka identik berapa pun jumlah core-nya:
   seminr men-seed replikasi ke-i dengan `seed + i`; bootstrap PLS berjalan dalam paling banyak 5 potongan dengan seed digeser
   (gabungannya identik dengan satu panggilan), dan resampling lain berjalan sekuensial ber-seed.
   Seed, versi R, dan versi paket disimpan di Result.
6. **Satu matriks data, satu sumber per tabel** (ADR-015). Missing ditangani sekali di `prepare_data()`. seminr adalah sumber
   utama, cSEM hanya untuk tabel yang tidak ada di seminr, dan selisih keduanya memunculkan `ENGINE_MISMATCH`.
7. **R tidak pernah melihat nama kolom asli** (ADR-016). Kirim id aman `i0001`/`c001`, lalu petakan balik saat normalisasi.
8. **Stdout hanya untuk protokol** (ADR-017). Baris R diberi penanda `@@SEMORA@@`, dan stdout Python diarahkan ke stderr.
9. **Offline-first.** Data tidak pernah keluar dari komputer user.
10. **UI tidak menghitung statistik.**
11. **Windows-aware.** Path harus aman untuk spasi dan karakter non-ASCII (nama user Windows), file sementara disimpan di
   `%LOCALAPPDATA%\SEMora\tmp`, dan proses R dihentikan beserta child-nya (`taskkill /T`). Script build memakai PowerShell.

## Stack
| Lapisan | Teknologi |
|---|---|
| Desktop shell | Electron + electron-builder (NSIS, Windows) |
| UI | React 18 + TypeScript + Vite, React Flow, TanStack Table, ECharts, Zustand, i18next (ID/EN), Monaco |
| Orkestrator | Python 3.12+ (pandas, pyarrow, pyreadstat, openpyxl, python-docx, Jinja2, PyYAML), PyInstaller |
| Engine statistik | R 4.4+ portable: seminr, cSEM, lavaan, semTools, nanoparquet, jsonlite, + pendukung (lihat 04/05), dikunci renv (snapshot Posit PPM) |
| Komunikasi | JSON-RPC 2.0 NDJSON via stdio (Electron↔Python, Python↔R); data tabel lewat file Parquet sementara |

## Struktur repo (target)
```
app/          Electron main + React renderer
orchestrator/ Python package `semora` (rpc, jobs, adapters, interpret, narrative, export)
rworker/      R: worker loop + modul analisis per paket, renv.lock
validation/   dataset referensi, expected (buku Hair, paket R), tes adapter & regresi
docs/         spesifikasi & keputusan desain
scripts/      build R portable, PyInstaller, installer
```
Detail: [docs/03-repo-structure.md](docs/03-repo-structure.md).

## Konvensi
- **Bahasa:** kode, identifier, dan commit memakai bahasa Inggris. Teks UI lewat i18n (`id` default, `en`). `docs/` memakai bahasa Indonesia.
- **Python:** ruff + black (line 100), mypy strict, pytest.
- **R:** gaya tidyverse, `lintr`, `testthat`. Setiap fungsi analisis menerima `list(data_path, model, settings)` dan
  mengembalikan list bernama yang di-serialize oleh `jsonlite` (tanpa auto-unbox ambigu; skema tetap).
- **TypeScript:** strict, oxlint + Prettier (ADR-031: typescript-eslint belum mendukung TypeScript 7). Tipe RPC di-generate dari
  JSON Schema di `orchestrator/semora/rpc/schemas/` (`python -m semora.rpc.tsgen`). Jangan sunting `rpc-schema.ts`.
- **Aturan interpretasi, narasi, dan export** hanya boleh membaca tabel yang ada di katalog. `tests/test_reporting.py` memeriksanya,
  karena aturan yang menyebut tabel tak dikenal dilewati tanpa pesan.
- **Nama tabel hasil** mengikuti istilah literatur: `outer_loadings`, `rho_a`, `rho_c`, `ave`, `htmt`, `f_squared`, `srmr`.
  Setiap tabel wajib terdaftar di katalog `orchestrator/semora/result/catalog/` ([docs/16-result-tables.md](docs/16-result-tables.md)).
- **Format angka** hanya di `semora/export/format.py` (narasi, export) dan `app/src/renderer/lib/format.ts` (layar) (ADR-021).
  Jangan memformat angka di template atau komponen UI secara ad hoc.

## Perintah (akan diisi saat scaffolding)
```
# R dev: R 4.4.3 terpasang di r\R-4.4.3 (di-gitignore, tidak ada di PATH). Jalankan dari folder rworker agar renv aktif.
# renv tanpa cache dan tanpa sandbox, supaya tidak ada yang ditulis ke drive C.
# R worker (sekali): pulihkan library terkunci
cd rworker; ..\r\R-4.4.3\bin\x64\Rscript.exe -e "renv::restore()"
# Python: venv di .venv (di-gitignore). Pasang tanpa cache agar tidak menulis ke drive C.
python -m venv .venv; .venv\Scripts\python -m pip install --no-cache-dir -e "orchestrator[dev,build]"
# tes unit orkestrator (tanpa R)
.venv\Scripts\python -m pytest orchestrator
# tes literatur & protokol (menyalakan R worker; butuh r\ dan rworker\renv\library)
.venv\Scripts\python -m pytest validation
# lint & tipe (dari folder orchestrator)
cd orchestrator; ..\.venv\Scripts\python -m ruff check semora tests ..\validation; ..\.venv\Scripts\python -m mypy semora
# app (dot-source dev-env dulu agar cache tidak ke drive C)
. .\scripts\dev-env.ps1; cd app
npm install            # sekali
npm run dev            # Vite + Electron, hot reload
npm run check          # typecheck + oxlint + prettier --check + vitest (npm run format untuk merapikan)
npm run smoke          # build, lalu uji end-to-end Electron -> Python -> R; laporan + screenshot di .cache\smoke
# tes R (dari folder rworker)
cd rworker; ..\r\R-4.4.3\bin\x64\Rscript.exe tests\testthat.R
# setelah mengubah orchestrator/semora/rpc/schemas/*.json
.venv\Scripts\python -m semora.rpc.tsgen
# installer: build\installer\SEMora-Setup-<versi>.exe + latest.json (R portable, engine PyInstaller, NSIS, cek pasca-build)
.\scripts\build-installer.ps1 -RSource Local      # Local = salin r\R-4.4.3; Download = installer CRAN + cek SHA-256
# uji installer di Windows Sandbox (sekali, sebagai admin, lalu restart:
#   Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All)
.\scripts\test-sandbox.ps1                        # laporan di .cache\sandbox-out; -KeepOpen untuk checklist manual (docs/11)
```
Log dev ada di `.cache\logs` (`app.log`, `engine.log`). Aplikasi terpasang menulis log ke `%APPDATA%\SEMora\logs`.

## Indeks dokumen
- [docs/17-handoff-agen.md](docs/17-handoff-agen.md): **mulai di sini bila melanjutkan pekerjaan** (pola kerja, checklist, jebakan, backlog)
- [docs/README.md](docs/README.md): daftar isi
- [docs/18-panduan-pengguna.md](docs/18-panduan-pengguna.md): panduan untuk anggota tim (pengguna)
- [docs/19-ui-ux-redesign.md](docs/19-ui-ux-redesign.md): **pekerjaan berikutnya**, redesign UI/UX (diagnosis, arah desain, cara kerja agen §5)
- [docs/12-roadmap.md](docs/12-roadmap.md): fase & milestone
- [docs/15-decisions.md](docs/15-decisions.md): log keputusan (ADR)
