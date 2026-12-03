# 11 — Validasi & Testing

Karena perhitungan dilakukan oleh paket R (ADR-009), risiko terbesar **bukan salah rumus**, melainkan:
1. **salah terjemah**: model atau setting dikirim keliru ke paket, misalnya mode A/B tertukar atau max iter tidak terkirim;
2. **salah ambil hasil**: tabel tertukar kolom/baris saat normalisasi;
3. **perubahan paket**: versi baru paket R mengubah default atau struktur output.

Testing dirancang untuk menutup ketiga risiko itu.

## Lapisan tes
| Lapisan | Alat | Isi |
|---|---|---|
| Unit Python | pytest | validasi ModelSpec, generator syntax lavaan/seminr, normalisasi Result, rule interpretasi |
| Unit R | testthat | setiap fungsi `rworker/R/*.R` dengan dataset kecil |
| **Kecocokan literatur** | pytest `-m literature` | hasil app vs angka SmartPLS/lavaan yang tercetak di buku (lihat bawah) |
| **Cross-check langsung** | pytest `-m crosscheck` | hasil app vs memanggil paket R langsung dengan script referensi independen di `validation/r/` |
| **Regresi (snapshot)** | pytest `-m regression` | output skenario dibandingkan snapshot terkunci; wajib lulus saat upgrade `renv.lock` |
| RPC contract | jsonschema | request/response sesuai skema |
| UI | vitest + Playwright (Electron) | alur import → model → run → export |
| Installer smoke | manual / CI Windows | install di Windows bersih (tanpa R/Python), buka contoh proyek, run |

## Kecocokan literatur (jembatan ke SmartPLS)
| Sumber | Dataset | Yang dicek |
|---|---|---|
| Hair et al. (2022) *PLS-SEM Primer*, 3rd ed. | Corporate Reputation | loading, rho, AVE, HTMT, path, R², f², Q²predict, bootstrap (keputusan signifikansi, nilai p untuk memastikan df ADR-014) |
| Hair et al. (2024) *Advanced Issues in PLS-SEM*, 2nd ed. | dataset buku *(cek ketersediaan di spike)* | MGA, MICOM, IPMA, PLSc, HOC, efek nonlinear: angka SmartPLS tercetak |
| Studi kasus Primer edisi 3 bab 3–7, diterbitkan SmartPLS (PDF gratis, SmartPLS 4) | Corporate Reputation | path, R², f², BIC, loading, weight, reliabilitas, HTMT, efek tidak langsung, moderasi, t/p bootstrap, RMSE PLSpredict. Sudah diketik: `expected/literature/smartpls_primer3e_cases.json` |
| Artikel open access / materi resmi SmartPLS dengan data publik | per artikel | fitur yang tidak tercakup buku (ADR-030) |
| Hair et al. (2021) *PLS-SEM Using R* (open access) | Corporate Reputation (`seminr::corp_rep_data`) | sama, dengan seminr. Catatan: ini crosscheck seminr, **bukan** jembatan ke SmartPLS |
| Rosseel (2012) & dokumentasi lavaan | HolzingerSwineford1939 | χ², df, CFI, TLI, RMSEA, SRMR, loading |
| Bollen (1989) | PoliticalDemocracy | full SEM, error covariance |

Angka diketik ke `validation/expected/literature/*.json` lengkap dengan halaman/tabel sumber dan pembulatan aslinya.
**Toleransi:** setengah digit terakhir yang dicetak (mis. dicetak 3 desimal → toleransi 0.0005).

Tim tidak punya lisensi SmartPLS, jadi tes literatur adalah **satu-satunya** bukti kesamaan dengan SmartPLS. Setiap fitur
diberi status `verified_smartpls` (ada acuan tercetak dan tes lulus) atau `r_only` (hanya crosscheck paket R), lihat ADR-030.

Jika angka buku (SmartPLS) berbeda dari seminr, selidiki penyebabnya (setting, konvensi), sesuaikan default kita agar sama dengan
SmartPLS bila memungkinkan, lalu catat di ADR-005.

## Skenario
```yaml
id: pls_corprep_simple_path
dataset: corp_rep.csv
model: models/corprep_simple.json
run: pls.run
settings: {weighting: path, max_iter: 3000, stop: 1.0e-7, missing: mean}
checks:
  - literature: expected/literature/hair2022_ch4.json
  - crosscheck: r/corprep_simple_seminr.R
  - snapshot: expected/snapshots/pls_corprep_simple_path.json
tolerance: {default: 1.0e-6}   # untuk crosscheck & snapshot
```

## Bootstrap & resampling (ADR-013)
- Seed sama harus memberi hasil **identik** dengan `cores` 1, 2, dan 3 (`-m determinism`).
- Bootstrap berpotongan (beberapa pembagian, seed potongan digeser sebesar jumlah replikasi sebelumnya) dibanding satu panggilan
  `bootstrap_model(nboot = 5000, seed = seed)`: distribusi **identik** (hasil spike, ADR-013).
- Terhadap buku: yang dicek adalah keputusan signifikansi dan SE dalam ±5% (seed berbeda).
- Distribusi potongan ke-1 harus berbeda dari potongan ke-2 (menjaga dari seed potongan yang kembar, ADR-013).

## Tes wajib lain
- **Identifier aman (ADR-016):** dataset dengan nama kolom berspasi, bertitik, diawali angka, non-ASCII, duplikat setelah trim,
  dan kata kunci R. Hasilnya harus sama dengan dataset bernama rapi.
- **Engine mismatch (ADR-015):** untuk setiap skenario yang memakai cSEM, path dan loading cSEM (tanpa koreksi PLSc) = seminr
  (toleransi 1e-5).
- **Format angka (ADR-021):** `export/format.py` dan `lib/format.ts` diuji dengan tabel kasus yang sama.
- **Kanal protokol (ADR-017):** fungsi R uji yang sengaja `print()`/`cat()` ke stdout, dan library Python yang `print`.
  Protokol harus tetap utuh.
- **Katalog (ADR-018):** setiap tabel Result divalidasi terhadap JSON Schema katalog.
- **Rule (ADR-022):** semua file rule bawaan lolos `rules.schema.json`. Rule yang tidak valid ditolak dengan pesan yang jelas.
- **Narasi:** snapshot teks narasi per skenario (ID & EN, `dot` & `comma`). Setiap angka di narasi harus bisa ditelusuri ke sel Result.

## Kriteria selesai per fitur (Definition of Done)
Sebuah fitur analisis dianggap selesai bila:
1. adapter Python + modul R + entri katalog (16) tersedia;
2. tes unit R + Python, crosscheck, dan snapshot lulus, ditambah tes literatur bila ada angka tercetak; status
   `verified_smartpls` / `r_only` diisi di katalog (ADR-030);
3. rule interpretasi dan string i18n (ID/EN) tersedia;
4. bagian narasi (bila relevan) dan export XLSX/DOCX mencakup tabelnya;
5. perbedaan dengan SmartPLS (bila ada) dicatat di ADR-005.

## Upgrade paket R
1. Ubah `renv.lock` di branch terpisah.
2. Jalankan seluruh tes. Jika snapshot berubah, tinjau diff-nya dan pastikan perubahannya disengaja oleh paket (cek NEWS paket).
3. Perbarui snapshot dengan catatan di PR.

## CI (GitHub Actions, runner Windows dan macOS, ADR-061)
1. Lint & type check: ruff, mypy, lintr, eslint, tsc.
2. Setup R (versi terkunci) + `renv::restore()` (cache), lalu testthat.
3. pytest: unit, literature, crosscheck, regression.
4. vitest, lalu build installer, lalu Playwright e2e pada build.

Job `orchestrator` dan `r-and-validation` berjalan di `windows-latest`, `macos-15` (arm64), dan `macos-15-intel` (x64);
`app` di Windows dan `macos-15`. Di macOS, `r-and-validation` sekaligus menjadi **pemeriksaan angka lintas platform**
(docs/22 M2). Snapshot dibuat di Windows x64 dan dibandingkan dengan `abs=rel=1e-9` di Windows dan `1e-7` di OS lain (ADR-061 butir 8).
Tes snapshot mendaftar semua sel yang berbeda beserta selisih terbesarnya. Selisih baru di atas 1e-7 diputuskan pemilik
proyek, bukan dilonggarkan per sel. Tes
literatur (angka tercetak, 3 desimal) wajib lulus tanpa perubahan. Job `installer-mac` (manual, seperti `installer`)
membuat `.dmg` per arsitektur.

## Uji installer (Windows Sandbox)
Sekali per mesin, sebagai administrator, lalu restart:
`Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All`.

`.\scripts\test-sandbox.ps1` (setelah `build-installer.ps1`) menyalakan Windows Sandbox: Windows bersih tanpa R/Python,
**jaringan mati**, dan dihapus saat ditutup. `scripts\sandbox\inside.ps1` berjalan otomatis di dalamnya:

| Langkah | Yang diperiksa |
|---|---|
| Mesin bersih | tidak ada R atau Python |
| Offline | tidak ada jaringan (prinsip offline-first) |
| Install senyap | `/S /D=` ke folder ber-spasi dan non-ASCII (`Programs\SEMatrix Ñame Tés`) |
| Isi instalasi | `app.asar`, engine, R portable + `library\seminr`, `rworker` tanpa `.Rprofile` |
| Per-user | entri uninstall dan asosiasi `.smtr`/`.semproj` di HKCU, bukan HKLM |
| Smoke GUI | app terpasang: import data dari folder non-ASCII, PLS + bootstrap, 0.504 dan R² di kanvas, tabel |
| Log | `app.log` + `engine.log` di `%APPDATA%\SEMatrix\logs`, tanpa baris ERROR |
| Uninstall senyap | program terhapus, `%APPDATA%\SEMatrix` tetap ada |

Hasil ada di `.cache\sandbox-out` (report.json, transcript, log, screenshot). `-KeepOpen` membiarkan sandbox terbuka untuk
checklist manual di bawah. Catatan: user sandbox (`WDAGUtilityAccount`) adalah admin, jadi "tanpa admin" diuji lewat
lokasi per-user dan HKCU, bukan lewat akun standar.

**Checklist manual** (di sandbox dengan `-KeepOpen`, lalu sekali di laptop tim sungguhan):
- [ ] SmartScreen muncul sekali untuk installer tanpa signing ("More info" → "Run anyway")
- [ ] Klik dua kali file `.smtr` saat app tertutup dan saat app sudah terbuka: proyek terbuka
- [ ] Import XLSX dan SAV lewat dialog, simpan proyek, tutup, buka lagi
- [ ] Export DOCX/XLSX terbuka di Word/Excel; export paket diagnostik dengan dan tanpa data
- [ ] Batalkan bootstrap di tengah jalan: tidak ada proses `Rscript.exe` tersisa di Task Manager
- [ ] Laptop dengan nama user ber-spasi/non-ASCII (mis. `C:\Users\Budi Santoso`)
- [ ] Uninstall lewat Settings → Apps

## Uji di Mac bersih (ADR-061, docs/22 M6)
Tidak ada padanan Windows Sandbox. Pakai akun macOS baru, atau VM (UTM untuk arm64). Mac tidak boleh punya R di
`/Library/Frameworks` (atau ganti namanya dulu) agar terbukti app hanya memakai R bundel. Untuk setiap `.dmg` (arm64, x64):
- [ ] Buka `.dmg`, seret ke Applications. Coba juga folder ber-spasi dan non-ASCII (mis. `~/Ñame Tés/`)
- [ ] Pertama dibuka: Gatekeeper menolak, lalu **Open Anyway** di Privacy & Security membuka app
- [ ] Klik ganda `.smtr` di Finder saat app tertutup dan saat app terbuka: proyek terbuka
- [ ] Import CSV/XLSX/SAV, PLS + bootstrap 5000: CUSA → CUSL 0,504 (Hair et al., 2022); CB-SEM CUSL CR 0,856
- [ ] Batalkan bootstrap di tengah jalan, lalu tutup app: `pgrep -fl "R|sematrix-engine"` kosong
- [ ] Export DOCX/XLSX/PDF terbuka; paket diagnostik dengan dan tanpa data
- [ ] Autosave: paksa keluar (`kill -9`) saat ada perubahan, buka lagi: recovery ditawarkan
- [ ] Log di `~/Library/Logs/SEMatrix` tanpa baris ERROR; file job di `~/Library/Caches/SEMatrix/tmp` dibersihkan
- [ ] Menu SEMatrix → About dan Quit; Cmd+S, Cmd+O, Cmd+Z bekerja
- [ ] Pembaruan: `latest.json` dengan `files.mac-<arch>` membuka `.dmg` baru; rilis tanpa entri Mac menulis
      "belum punya installer untuk komputer ini"
- [ ] Hapus app dari Applications: `~/Library/Application Support/SEMatrix` tetap ada
