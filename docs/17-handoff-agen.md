# 17 — Catatan serah-terima untuk agen berikutnya

Dokumen ini untuk agen AI (atau developer) yang melanjutkan pekerjaan di repo ini. Baca **CLAUDE.md** dulu: di sana ada
prinsip yang tidak boleh dilanggar dan perintah dev. Dokumen ini menjelaskan *cara kerja* yang dipakai sejauh ini,
jebakan yang sudah ditemukan, dan backlog berurutan. Status per 2026-11-22.

> **Status dan urutan kerja sekarang ada di [20-status-dan-workflow](20-status-dan-workflow.md).** §1 dan §6 di bawah adalah
> riwayat: kata "lengkap" dan "selesai" di sana tidak berarti sesuai spesifikasi v1. §2-5 tetap berlaku.

## 1. Kondisi saat ini (riwayat)
- **Keadaan terbaru bukan di sini, melainkan di [20 §0](20-status-dan-workflow.md).** Semua butir di bawah adalah riwayat.
- **2026-11-22 (audit + perbaikan, v0.2.0):** lihat ADR-044/045/046.
  Pelajaran: tes hijau tidak cukup. Uji selalu urutan **hitung, ubah, hitung lagi, simpan, buka, tutup**; nama tabel yang
  dibaca UI atau `recommend.py` wajib dicek ke katalog; cocokkan CB-SEM pada model struktural dengan konstruk satu indikator,
  bukan hanya CFA. `npm run smoke` memakai profil `.cache\userdata-smoke`. Belum diuji di Windows bersih.
  Tes akhir: 169 pytest, 91 validasi, testthat, 78 Vitest, smoke (termasuk PDF), 69 cek klik Electron.
  Installer `build\installer\SEMatrix-Setup-0.2.0.exe` sudah dibangun dan engine bekunya diuji; `test-sandbox.ps1` belum
  dijalankan karena Windows Sandbox tidak terpasang di mesin ini. Semua perubahan belum di-commit.
  Cek pembaruan hanya aktif bila env `SEMATRIX_UPDATE_JSON` menunjuk `latest.json`; belum ada setting-nya di aplikasi.
- **PLS-SEM v1 lengkap end-to-end:** import CSV/XLSX (pilih sheet & baris header)/SAV (value & column labels) → kanvas →
  PLS / Bootstrapping (percentile + BCa) / PLSpredict / PLSc (`pls.plsc`, `pls.plsc_bootstrap`) / MGA & MICOM (`pls.mga`) /
  Redundancy analysis (`pls.redundancy`) / HTMT2 / CVPAT dua model (`pls.cvpat`).
- **CB-SEM (`lavaan` + `semTools`) tersedia:** `cb.run` (ML/MLR/WLSMV, fit measures + GFI/AGFI, loadings, CR/AVE, HTMT,
  paths, `:=` mediasi otomatis, `R²`, top 20 MI, standardized residuals, bootstrap + Bollen-Stine) dan `cb.invariance`
  (Configural/Metric/Scalar), plus konversi sintaks dua arah (`model.to_lavaan`, `model.from_lavaan`).
- **Interpretasi, UI, & rilis:** aturan Hair et al. (2022) + aturan CB (CFI/TLI/RMSEA/SRMR/ΔCFI), rekomendasi perbaikan
  (`interpret.recommend`: what-if hapus indikator, cross-loading HTMT, Kock & Hadaya 2018), narasi Bab IV ID/EN + DOCX
  (APA 7) / XLSX, grafik SVG (bootstrap CI & simple slope), blok read-only Kode R (`seminr`), dialog `PROJECT_CONFLICT`,
  `.semproj.lock`, migrasi `format_version`, simpan/pulihkan `transforms.json` untuk undo setelah reopen, About + lisensi +
  sitasi, cek update offline `latest.json` (`app.check_update`), serta **i18n penuh ID/EN** (292 kunci sinkron + persistensi
  `localStorage` + 38 tooltip `interpret.hints.*`).
- **Tes terakhir (2026-11-16 malam):** unit Python **111** lulus, `ruff` & `mypy` (45 file) bersih, `tsgen --check`
  sinkron, `testthat.R` lulus seluruh suite, `validation/` **63** lulus (± 22 menit, termasuk `test_cbsem_literature.py`),
  `npm run check` (`tsc`, `oxlint`, `prettier`, **32** Vitest termasuk `i18n.test.ts`) lulus, dan `smoke.mjs` lulus
  (`ok: true`; PLS, bootstrap, kanvas, CB-SEM, interpretasi, narasi, DOCX, XLSX, simpan/buka, contoh proyek).
- **Installer terbaru sudah dibangun (2026-11-16 23:19, setelah ADR-039/040):** `build\installer\SEMatrix-Setup-0.1.0.exe`
  (283 MB, SHA-256 `5e29371c9c8dab116fc22b08ddb2faea382bc05105b1e8e53dc59be0a12b2418`), lolos `scripts\check-packaged.py`
  (`engine 0.1.0, R 4.4.3, seminr 2.6.0`). Catatan rilis: belum ada code-signing certificate; tabel fitur baru berstatus
  `r_only` (ADR-030); uji instalasi di mesin Windows bersih tanpa R/Python disarankan sebelum distribusi luas.
- **Git:** repo sendiri di `D:\project\sem` (dibuat pemilik proyek 2026-11-16), branch `main`, remote private
  `origin` = github.com/mgs28-mh/sematrix (push pertama 2026-11-16); `ci.yml` jalan di setiap push ke `main`. Commit dan push
  hanya bila diminta.
- **2026-11-16 (lanjutan):** CB-SEM dicocokkan dengan angka tercetak lavaan (ADR-039; 4 bug diperbaiki: FIML pada data
  lengkap, indeks naif untuk MLR/WLSMV, `ordered` tidak dikirim, Δχ² manual). Smoke diperluas ke CB-SEM, narasi, DOCX, XLSX,
  dan simpan/buka proyek (dialog simpan menjawab sendiri saat `SEMATRIX_SMOKE=1`). `.semproj.lock` kini dilepas saat
  proyek ditutup atau engine berhenti. Autosave 2 menit + dialog pemulihan saat start (ADR-040). `id.json`/`en.json` dulu
  punya dua blok `project` (yang kedua menimpa yang pertama), sudah digabung dan dijaga `i18n.test.ts`. Proyek tanpa layout
  kini ditata otomatis saat dibuka. Panduan pengguna: docs/18.
- **2026-11-17 (audit tampilan):** kriteria reflektif (loading, α/rho, AVE, HTMT) kini hanya untuk konstruk reflektif
  (`Result.constructs`, ADR-041); narasi Indonesia memakai desimal koma, APA `p < 0,001`, ≥ dan →; aturan deskriptif (p, f²,
  R², Q²) tampil netral. UI: ikon aplikasi (`scripts/make-icon.py` → `app/build-resources/icon.ico`), daftar centang kolom
  di tab Data, Min/Maks reverse code wajib diisi, panel "Perhitungan ini" bisa ditutup (tertutup di < 1500 px), label
  setting yang bisa dibaca, jam sesuai bahasa, toolbar kanvas satu baris di 1366 px. Screenshot audit:
  `SEMATRIX_SMOKE_SHOTS=1 npm run smoke` → `.cache\smoke\ui-*.png`. Installer di `build\installer` belum memuat perubahan ini.
- **2026-11-17 (lanjutan):** job CI `installer` gagal karena Rtools di runner menaruh file `cmd` (bukan exe) di depan PATH;
  `build-engine.ps1` kini memanggil `$env:ComSpec`. Sudah di-push, **belum terbukti lulus di CI** (jalankan workflow `ci`
  manual dengan opsi installer). `npm run dev` diperbaiki untuk TypeScript 7 (`dev.mjs`, commit `64d437c`, belum di-push).
- **Pekerjaan berikutnya yang diminta pemilik proyek: redesign UI/UX.** Tampilan dinilai sederhana dan generik. Baca
  [docs/19-ui-ux-redesign.md](19-ui-ux-redesign.md) seluruhnya, terutama §5 (cara kerja untuk agen), sebelum menyentuh UI.
- **2026-11-21 (redesign UI/UX Tahap 0 & fondasi desktop workbench):**
  - **Prototipe Tahap 0:** [docs/prototype/index.html](prototype/index.html) dibuat dan disetujui arahnya (data nyata Corporate Reputation).
  - **Font & Palet:** font antarmuka **Segoe UI Variable** bawaan Windows (sejak 2026-11-27, sebelumnya IBM Plex Sans) dan font OFL **Literata** (diagram, naskah Bab IV) dibundel di `app/src/renderer/assets/fonts/` (lisensi dicatat di `AboutDialog.tsx`). Palet Kobalt & Slate (`#f4f6fa`/`#1d4ed8` terang, `#11151c`/`#7aa2f7` gelap) + toggle Mode Terang/Gelap & Kerapatan (`Normal`/`Padat`) di `App.tsx` (`localStorage`).
  - **Material UI** sempat dipasang di Tahap 1, lalu dilepas (ADR-042): dialog memakai `<dialog>` native, ikon berupa SVG inline.
  - **Desktop native Windows:** titlebar bawaan OS + Menu Bar native (`File`, `Edit`, `View`, `Help` lewat `buildAppMenu()` di `app/src/main/index.ts`), panel *edge-to-edge* dengan *resizable splitters* kiri/kanan di `App.tsx`, kontrol padat `26px`, `.menu` `RunMenu` dengan `max-height` + `overscroll-behavior: contain` + `flex-wrap` + scrollbar tersembunyi, `.topbar` responsif hingga `1000px`, serta `text-transform: uppercase` dan ` · ` di `app/src/renderer/` bersih (`0` sisa).
  - **Verifikasi 2026-11-21:** `npm run check` (`tsc`, `oxlint` 0 warning/0 error pada 42 file, `prettier`, 32 Vitest) dan `SEMATRIX_SMOKE_SHOTS=1 npm run smoke` (`ok: true`, `BypassSandbox: true`, 582 modul) lulus.
  - **Workflow lanjutan untuk agen berikutnya:**
    1. **Lanjutan UI (`docs/19` Tahap 2–4):** bila pemilik proyek meminta fitur lanjutan, tambahkan *bottom results dock* di layar Model, kartu skor pengukuran + batang CI inline di `ResultView.tsx`, lalu Bab IV interaktif (halaman A4 + referensi sel `{result_id, table, row, column}` di `narrative/generator.py` + `tsgen`).
    2. **Dokumentasi & Rilis:** ADR-042 dan docs/18 sudah ditulis (2026-11-21). Berikutnya bangun ulang installer (`build-installer.ps1 -RSource Local`) dan uji di Windows Sandbox (`test-sandbox.ps1`).
    3. **Catatan penting:** pemilik proyek menginginkan **titlebar native Windows + Menu Bar (`File`, `Edit`, `View`, `Help`) + panel edge-to-edge** (jangan pakai `titleBarStyle: "hidden"` atau kartu web mengapung). Selain itu, `npm run smoke` (Electron) keluar dengan kode `2147483651` di dalam terminal sandbox, jadi jalankan dengan `BypassSandbox: true`.

## 2. Aturan lingkungan (wajib)
- **Jangan menulis ke drive C.** Selalu dot-source `scripts\dev-env.ps1` sebelum npm/pytest/R/PyInstaller/electron-builder.
  Script itu mengarahkan cache npm, Electron, electron-builder, PyInstaller, `TMPDIR` R, file job, dan temp pytest ke
  `.cache\`. conftest Python juga memaksa temp pytest ke `.cache\pytest`. Untuk R langsung: set `TMPDIR` ke
  `D:\project\sem\.cache\rtmp`. pip selalu `--no-cache-dir`. Jangan menginstal aplikasi hasil build di mesin ini (itu
  menulis ke `%LOCALAPPDATA%`); uji installer lewat Windows Sandbox.
- Shell: PowerShell 5.1 (utama) dan Git Bash. Lihat jebakan di §5.
- R dev: `r\R-4.4.3\bin\x64\Rscript.exe`, dijalankan dari folder `rworker\` agar renv aktif. Paket dikunci `renv.lock`
  (snapshot Posit PPM 2026-11-02). Menambah paket: `renv::install()` lalu `renv::snapshot(type = "all")`, dan pastikan
  hanya paket baru yang berubah di lockfile.

## 3. Pola kerja per fitur (ikuti urutan ini)
Setiap fitur statistik melewati lapisan yang sama. Contoh lengkap yang bisa ditiru: moderasi (`validation/test_moderation.py`),
mediasi (`result/mediation.py`), deskriptif (`rworker/R/describe.R`).

1. **Prototipe di R dulu** dengan script di `.cache\rtmp\*.R`. Cocokkan angkanya dengan literatur (Primer 3e,
   `validation/expected/literature/smartpls_primer3e_cases.json`) sebelum menyentuh Python.
2. **R worker** (`rworker/R/*.R`): fungsi menerima `list(data_path, model, settings)`, memanggil paket R, mengembalikan
   `list(tables = ..., meta = ...)` lewat `tbl_list()` / `tbl_matrix()`. Fungsi baru didaftarkan di `REGISTRY` (`worker.R`).
   Hitungan tambahan non-paket wajib punya docstring berisi rumus + sumber, dan tes. Warning berkode: `warning("[KODE] teks")`.
3. **Katalog tabel** (`orchestrator/sematrix/result/catalog/*.json`): setiap tabel baru wajib terdaftar (kolom, `id_columns`,
   `source`, `source_fn`, `status`). `status = "verified_smartpls"` **hanya** bila ada tes yang membandingkan dengan angka
   SmartPLS tercetak, dan daftar di `tests/test_reporting.py::test_verified_tables_are_the_ones_with_literature_tests`
   harus ikut diubah.
4. **Python**: ModelSpec (`model/spec.py`) + validasi (`model/validate.py`, kode error stabil `MODEL_*`), id aman
   (`model/ids.py`, R tidak pernah melihat nama asli), adapter (`adapters/pls_seminr.py`), entry point (`analysis.py`), RPC
   (`rpc/server.py`). Tabel turunan non-statistik (keputusan, klasifikasi) dibuat di `result/*.py`.
5. **Kontrak RPC**: ubah `rpc/schemas/types.json` / `methods.json`, lalu jalankan `.venv\Scripts\python -m sematrix.rpc.tsgen`.
   Jangan menyunting `app/src/shared/rpc-schema.ts`. Tes memastikan file TS mutakhir dan output nyata cocok dengan skema.
6. **Interpretasi/narasi** (bila relevan): aturan di `interpret/rules/hair2022.yaml` (pakai `where:` untuk memilih baris),
   pita narasi di bagian `narrative:` YAML, template `narrative/templates/{id,en}.j2`. Ambang **tidak boleh** ditulis
   langsung di template; angka hanya lewat filter `num`/`num2`/`thr`/`pval`/`pct` (format di `export/format.py`, ADR-021).
7. **UI** (`app/src/renderer`): state di `store.ts` (model = constructs, paths, moderations, hypotheses; ikut undo/redo,
   rename, prune, simpan proyek), label tabel di `lib/tables.ts` (satu-satunya tempat label & format layar bersama
   `lib/format.ts`), teks di `i18n/{id,en}.json`. UI tidak menghitung statistik; α diambil dari setting bootstrap
   (`isSignificant()` di `lib/overlay.ts`), jangan menulis `0.05`.
8. **Tes**: unit Python (`orchestrator/tests`), validasi dengan R + literatur (`validation/`, marker `literature`),
   testthat (`rworker/tests/testthat`), vitest (`*.test.ts`). Tambahkan silang-cek ke fungsi paket R bila Anda mereplikasi
   definisinya (contoh: `test-mediation.R` vs `seminr::specific_effect_significance`).
9. **Docs**: catat keputusan di `docs/15-decisions.md` (ADR baru, nomor berikutnya: ADR-056), centang `docs/12-roadmap.md`,
   perbarui ringkasan status di CLAUDE.md.

## 4. Checklist sebelum menyatakan selesai
```
. .\scripts\dev-env.ps1
.venv\Scripts\python -m sematrix.rpc.tsgen --check
cd orchestrator; ..\.venv\Scripts\python -m ruff check sematrix tests ..\validation ..\scripts; ..\.venv\Scripts\python -m mypy sematrix; cd ..
.venv\Scripts\python -m pytest orchestrator -q
cd rworker; ..\r\R-4.4.3\bin\x64\Rscript.exe tests\testthat.R; cd ..
.venv\Scripts\python -m pytest validation -q          # ± 12 menit, jalankan di background
cd app; npm run check; npm run smoke; cd ..
# rilis: .\scripts\build-installer.ps1 -RSource Local   (± 20 menit), lalu .\scripts\test-sandbox.ps1
```
Format Python: konvensi black lebar 100. Pakai `ruff format --line-length 100 <file yang Anda ubah>` saja, jangan memformat
ulang seluruh repo. Format TS: `npx prettier --write src` (lebar 110). Laporkan hasil tes apa adanya.

## 5. Jebakan yang sudah ditemukan
| Gejala | Penyebab / solusi |
|---|---|
| vitest: semua suite gagal "reading 'config'" | cwd berhuruf drive kecil (`d:\`). `npm run test` memakai `scripts/vitest.mjs` yang memperbaikinya; jangan panggil `vitest` langsung |
| ESLint tidak bisa dipasang | TypeScript 7 tidak punya JS API lama; pakai oxlint (ADR-031) |
| PowerShell 5.1 mem-pipe string ke exe dengan encoding salah | tulis input ke file ASCII lalu `cmd /c "exe < file"` (lihat `build-engine.ps1`) |
| `.ps1` dengan huruf non-ASCII rusak | simpan sebagai UTF-8 **dengan BOM** |
| `build-installer.ps1` gagal diam-diam di langkah PyInstaller | jangan pakai `*>&1` / `2>&1` di PowerShell 5.1 (baris INFO di stderr menjadi error fatal); alihkan lewat `cmd /c "powershell ... > log 2>&1"` |
| Kode R multi-baris lewat `Rscript -e` gagal | tulis ke file `.R` sementara (lihat `Invoke-R` di `build-r-portable.ps1`) |
| Heredoc Bash berisi Python panjang gagal parse | tulis script ke `.cache\rtmp\*.py` lalu jalankan |
| Prettier mengubah bentuk baris sehingga patch string tidak cocok | baca ulang file sebelum mengganti teks |
| HTMT seminr: segitiga atas vs bawah | bootstrap dan `seminr:::HTMT` di segitiga atas, `summary()` di bawah; pakai `htmt_draws()` / pembacaan dua arah |
| Nama dari seminr: `c007*c009`, `c007*c009_intxn`, `i0001*i0010`, rute `c001\|c005\|c008` | dipetakan balik di `IdMap.name_of` ("CUSA x SC", "comp_1 x switch_1", "A -> M -> B") |
| BCa lambat | jackknife memakai `bca_summary()` (fungsi internal seminr, versi dikunci) bukan `summary()` |
| Model kosong efek tidak langsung → crash `cbind` | matriks B × 0 untuk daftar kosong (`bca_replicates`) |
| p NA pada item tunggal (distribusi konstan) | wajar; R memberi `t = NA`, tes memakai `t is None` sebagai penanda |
| seminr mencetak "Generating the seminr model" | di loop berat bungkus dengan `utils::capture.output(suppressMessages(...))` |
| Electron: kanvas tanpa edge, tes klik timeout | jendela tertutup jendela lain sehingga dithrottle; pakai switch di `app/scripts/smoke.mjs` |
| `lavParseModelString` tampak menerima semuanya | `:=`, `==`, nilai tetap, dan start ada di atribut `constraints`/`modifiers`, bukan di baris |
| lavaan multi-group: label grup tertukar | urutan grup = urutan muncul di data; selalu kirim `group.label` |
| openpyxl: sel "=~" rusak | string berawalan "=" menjadi formula; tulis lewat `_append()` di `xlsx_export.py` |

## 6. Backlog lama (riwayat; antrean aktif di docs/20 §4)
**A. Fitur PLS v1 yang tersisa**
1. ~~**PLSc**~~ — selesai (`pls.plsc`, `pls.plsc_bootstrap`, ADR-035).
2. ~~**MGA + MICOM**~~ — selesai (`pls.mga`, ADR-036).
3. ~~**Redundancy analysis**~~ — selesai (`pls.redundancy`, ADR-037).
4. ~~**HTMT2**~~ — selesai (`htmt2` di `pls.run` & `plsc_htmt2` di `pls.plsc`, ADR-037).
5. ~~**CVPAT dua model**~~ — selesai (`pls.cvpat`, ADR-037).
6. ~~**Rekomendasi**~~ — selesai (`interpret.recommend`: what-if, cross-loading HTMT, Kock & Hadaya 2018).
7. ~~**Weighting centroid**~~ — tidak disediakan di v1 sesuai SmartPLS 4 (ADR-038).

**B. UI, rilis, dan utang kecil**
1. ~~Dialog konflik `PROJECT_CONFLICT`, `.semproj.lock`, migrasi `format_version`, versi R/paket di manifest~~ — selesai.
2. ~~Satu sumber nomor versi (`app/package.json` ↔ `sematrix.__version__`), About + lisensi + sitasi~~ — selesai.
3. ~~Cek `latest.json` di folder bersama saat start (`app.check_update`, ADR-026)~~ — selesai.
4. ~~Pilih sheet/baris header XLSX di UI; value labels & column labels SPSS~~ — selesai.
5. ~~Chart bootstrap CI & simple slope (SVG) + blok "Kode R (seminr)" read-only~~ — selesai.
6. ~~Tooltip ambang interpretasi netral ID/EN (`hair2022.yaml`)~~ — selesai.
7. ~~8 warning oxlint `set-state-in-effect`~~ — selesai (`0 warnings, 0 errors`).
8. ~~Undo transformasi setelah proyek dibuka ulang (`source_dataset_id` + `transforms.json`)~~ — selesai.

**C. CB-SEM (blok besar, roadmap Fase 2b/3)**
- ~~`lavaan` + `semTools` (`cb.run`, `cb.invariance`), fit measures + GFI, MI, residuals, CR/AVE, HTMT, bootstrap + Bollen-Stine,
  `:=` mediasi otomatis, multi-group invariance, parser/renderer sintaks lavaan (`model.to_lavaan`, `model.from_lavaan`),
  aturan interpretasi CB di `hair2022.yaml`, katalog `cb_sem.json` & `cb_invariance.json`, UI `RunMenu` & `tables.ts`~~ — selesai.

**D. Menuju rilis v1.0 internal (berurutan)**
0. **Redesign UI/UX (prioritas, diminta pemilik proyek 2026-11-17):** tampilan dinilai sederhana dan generik. Rencana,
   diagnosis, token warna/tipe, wireframe, dan tahapan ada di [docs/19-ui-ux-redesign.md](19-ui-ux-redesign.md). Mulai dari
   prototipe 3 layar (Model, Hasil, Bab IV) dan minta persetujuan sebelum mengubah `styles.css`.
1. Bangun ulang installer (`build-installer.ps1 -RSource Local`), lalu `test-sandbox.ps1`. Fitur Sandbox perlu diaktifkan
   admin + restart (minta pemilik proyek). Setelah itu uji di satu laptop tim tanpa R/Python + checklist manual docs/11.
2. ~~Autosave + recovery~~ — selesai (ADR-040: `project.autosave`, `project.recovery_list`, `project.recovery_discard`).
3. ~~Panduan + glosarium + contoh proyek~~ — selesai (docs/18, `examples/corporate-reputation.semproj` dari `scripts/make-example.py`).
4. ~~Fase 4: compare, kalkulator ukuran sampel, export PDF~~ selesai (ADR-046). Sisa: editor sintaks/kovarians CB,
   preview dan tipe kolom saat import, profil tim.
5. Pool > 1 worker + timeout per job (docs/12 Fase 1).
6. Acuan SmartPLS tercetak untuk tabel `r_only` (PLSc, MGA, CVPAT, redundancy, one-tailed) bila ditemukan.
7. ~~Remote GitHub~~ — selesai (private, `main`). Cek hasil run CI pertama di tab Actions.

## 7. Komunikasi dengan pemilik proyek
- Bahasa: Indonesia. Pemilik proyek ingin laporan jujur: apa yang lulus, apa yang belum, dan bug yang ditemukan.
- Minta izin untuk tindakan yang sulit dibatalkan atau keluar dari mesin (git, publish, menghapus data, mengaktifkan fitur
  Windows yang butuh admin).
