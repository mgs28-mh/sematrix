# CLAUDE.md — SEMatrix (dulu SEMora, ADR-060)

Aplikasi **desktop untuk Windows 10/11 x64 dan macOS 12+ (arm64, x64)** (ADR-061, rencana [docs/22](docs/22-rencana-macos.md);
Linux di luar cakupan) untuk analisis **PLS-SEM** dan **CB-SEM**. Targetnya setara
SmartPLS 4 dan LISREL/AMOS (belum tercapai, lihat docs/20), ditambah interpretasi otomatis berbahasa Indonesia, narasi Bab IV, dan tabel APA.

> Status: **stabilisasi sebelum uji tim (v0.2.0, 2026-11-22), fitur v1 belum lengkap**. Alur PLS-SEM, CB-SEM reflektif,
> Bab IV ID/EN (layar, DOCX, PDF), compare dua hasil, dan kalkulator ukuran sampel sudah ada. Bug angka basi, data hilang, dan
> angka CB-SEM dari audit 2026-11-22 sudah diperbaiki (ADR-044/045/046). Aturan yang lahir darinya:
> hasil hanya dipakai selama `inputs`-nya sama dengan yang terbuka, dan tidak ada aksi yang membuang pekerjaan tanpa bertanya.
> Review ADR-055 (angka CB-SEM lanjutan dan redundancy dikoreksi, sisa W5) **belum di-commit**: jangan reset, restore,
> stash, atau clean. **`main` dan installer 0.2.0 memuat angka salah; working tree punya regresi K10 (interaksi laten
> dengan satu indikator) yang wajib diperbaiki sebelum commit.** Baca docs/20 §0 sebelum bekerja.
> **Status, urutan kerja, dan keputusan yang menunggu: [docs/20](docs/20-status-dan-workflow.md).**
>
> **Jangan menulis ke drive C.** Sebelum menjalankan npm, pytest, atau aplikasi, dot-source `scripts\dev-env.ps1`: cache npm,
> unduhan Electron, file job, dan temp pytest diarahkan ke `.cache\` di repo. Aplikasi dev menyimpan profil Chromium di
> `.cache\userdata`. pip dipakai dengan `--no-cache-dir`. Terminal di dalam VS Code menyetel `ELECTRON_RUN_AS_NODE=1`;
> script di `app/scripts/` menghapusnya sebelum menyalakan Electron, jadi jalankan Electron lewat script itu. Semua keputusan desain ada di [`docs/`](docs/README.md).

## Keputusan kunci (ringkas)
- **Tidak dijual, source GPL-3.0-or-later** (ADR-010, ditinjau ulang oleh ADR-063): repo boleh public. `LICENSE` dan
  `NOTICE.md` (pihak ketiga, tawaran source R GPL, penafian merek) ikut di installer. Paket GPL boleh dibundel.
- **Perhitungan inti = paket R** (ADR-009): seminr + cSEM (PLS-SEM), lavaan + semTools (CB-SEM), psych + nortest (deskriptif),
  boot (BCa). Python sebagai orkestrator,
  interpretasi, narasi, dan export.
- **Acuan hasil** (ADR-008, ADR-030): paket R di atas + angka SmartPLS yang tercetak (buku Hair et al., artikel open access).
  Tim tidak punya lisensi SmartPLS. Setiap fitur berstatus `verified_smartpls` atau `r_only`.
- **Target = paritas fungsional dengan SmartPLS 4** (ADR-030): default, tabel, dan angka sama sampai 3 desimal. Cara kerjanya black-box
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
8. **Stdout hanya untuk protokol** (ADR-017). Baris R diberi penanda `@@SEMATRIX@@`, dan stdout Python diarahkan ke stderr.
9. **Offline-first.** Data tidak pernah keluar dari komputer user.
10. **UI tidak menghitung statistik.**
11. **Windows- dan macOS-aware** (ADR-061). Path harus aman untuk spasi dan karakter non-ASCII (nama user), dan proses R
   dihentikan beserta child-nya (Windows `taskkill /T`, macOS process group). Folder data, nama executable, dan cara
   menghentikan proses hanya boleh bercabang per OS di `app/src/main/platform.ts` dan `orchestrator/sematrix/sysdirs.py`.
   Script build: PowerShell (`scripts/*.ps1`) untuk Windows, bash (`scripts/mac/*.sh`) untuk macOS.

## Stack
| Lapisan | Teknologi |
|---|---|
| Desktop shell | Electron + electron-builder (NSIS untuk Windows, dmg per arsitektur untuk macOS) |
| UI | React 18 + TypeScript + Vite, React Flow, Zustand, i18next (ID/EN), grafik SVG sendiri |
| Orkestrator | Python 3.12+ (pandas, pyarrow, pyreadstat, openpyxl, python-docx, Jinja2, PyYAML), PyInstaller |
| Engine statistik | R 4.4+ portable: seminr, cSEM, lavaan, semTools, nanoparquet, jsonlite, + pendukung (lihat 04/05), dikunci renv (snapshot Posit PPM) |
| Komunikasi | JSON-RPC 2.0 NDJSON via stdio (Electron↔Python, Python↔R); data tabel lewat file Parquet sementara |

## Struktur repo (target)
```
app/          Electron main + React renderer
orchestrator/ Python package `sematrix` (rpc, jobs, adapters, interpret, narrative, export)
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
  JSON Schema di `orchestrator/sematrix/rpc/schemas/` (`python -m sematrix.rpc.tsgen`). Jangan sunting `rpc-schema.ts`.
- **Aturan interpretasi, narasi, dan export** hanya boleh membaca tabel yang ada di katalog. `tests/test_reporting.py` memeriksanya,
  karena aturan yang menyebut tabel tak dikenal dilewati tanpa pesan.
- **Nama tabel hasil** mengikuti istilah literatur: `outer_loadings`, `rho_a`, `rho_c`, `ave`, `htmt`, `f_squared`, `srmr`.
  Setiap tabel wajib terdaftar di katalog `orchestrator/sematrix/result/catalog/` ([docs/16-result-tables.md](docs/16-result-tables.md)).
- **Format angka** hanya di `sematrix/export/format.py` (narasi, export) dan `app/src/renderer/lib/format.ts` (layar) (ADR-021).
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
cd orchestrator; ..\.venv\Scripts\python -m ruff check sematrix tests ..\validation; ..\.venv\Scripts\python -m mypy sematrix
# app (dot-source dev-env dulu agar cache tidak ke drive C)
. .\scripts\dev-env.ps1; cd app
npm install            # sekali
npm run dev            # Vite + Electron, hot reload
npm run check          # typecheck + oxlint + prettier --check + vitest (npm run format untuk merapikan)
npm run smoke          # build, lalu uji end-to-end Electron -> Python -> R; laporan + screenshot di .cache\smoke
# tes R (dari folder rworker)
cd rworker; ..\r\R-4.4.3\bin\x64\Rscript.exe tests\testthat.R
# setelah mengubah orchestrator/sematrix/rpc/schemas/*.json
.venv\Scripts\python -m sematrix.rpc.tsgen
# setelah dependensi Python/npm/R berubah (daftar lisensi di About)
.venv\Scripts\python scripts\generate-licenses.py
# installer: build\installer\SEMatrix-Setup-<versi>.exe + latest.json (R portable, engine PyInstaller, NSIS, cek pasca-build)
.\scripts\build-installer.ps1 -RSource Local      # Local = salin r\R-4.4.3; Download = installer CRAN + cek SHA-256
# uji installer di Windows Sandbox (sekali, sebagai admin, lalu restart:
#   Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All)
.\scripts\test-sandbox.ps1                        # laporan di .cache\sandbox-out; -KeepOpen untuk checklist manual (docs/11)

# macOS (ADR-061): R 4.4.3 CRAN di /Library/Frameworks untuk dev, lalu
source scripts/dev-env.sh
python3 -m venv .venv && .venv/bin/python -m pip install --no-cache-dir -e "orchestrator[dev,build]"
cd rworker && Rscript -e "renv::restore()"        # library di renv/library/macos/R-4.4/<arch>
.venv/bin/python -m pytest orchestrator; .venv/bin/python -m pytest validation
bash scripts/mac/build-app.sh                       # build/installer/SEMatrix-<versi>-<arch>.dmg, arsitektur Mac ini
```
Log dev ada di `.cache\logs` (`app.log`, `engine.log`). Aplikasi terpasang menulis log ke `%APPDATA%\SEMatrix\logs`.

## Indeks dokumen
- [docs/20-status-dan-workflow.md](docs/20-status-dan-workflow.md): **mulai di sini bila melanjutkan pekerjaan** (status, urutan kerja, masalah yang diketahui)
- [docs/17-handoff-agen.md](docs/17-handoff-agen.md): pola kerja per fitur, checklist, jebakan
- [docs/README.md](docs/README.md): daftar isi
- [docs/18-panduan-pengguna.md](docs/18-panduan-pengguna.md): panduan untuk anggota tim (pengguna)
- [docs/19-ui-ux-redesign.md](docs/19-ui-ux-redesign.md): redesign UI/UX (diagnosis, arah desain, cara kerja agen §5)
- [docs/12-roadmap.md](docs/12-roadmap.md): fase & milestone
- [docs/15-decisions.md](docs/15-decisions.md): log keputusan (ADR)
- [docs/22-rencana-macos.md](docs/22-rencana-macos.md): dukungan macOS arm64/x64, status per fase (M0-M7)
