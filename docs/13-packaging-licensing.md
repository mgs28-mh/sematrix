# 13 — Packaging, Distribusi & Lisensi (Windows dan macOS)

## Isi installer (Windows)
```
SEMatrix/
  SEMatrix.exe                 # Electron
  resources/
    app.asar                 # UI
    orchestrator/            # PyInstaller one-folder (Python + dependensi)
    r/                       # R portable
      bin/ ...               # R x64 (versi terkunci, mis. 4.4.x)
      library/               # paket hasil renv::restore() (seminr, cSEM, lavaan, semTools, nanoparquet, jsonlite, ...)
    rworker/                 # worker.R + R/*.R
```
- **Build R portable** (`scripts/build-r-portable.ps1`, ADR-024):
  1. unduh installer R resmi (CRAN) dengan versi terkunci, cek SHA-256, lalu install silent ke folder build:
     `R-x.y.z-win.exe /VERYSILENT /SUPPRESSMSGBOXES /NOICONS /DIR=<build>\r`;
  2. jalankan `renv::restore()` ke `r/library` memakai binary Windows dari **snapshot Posit Package Manager bertanggal**
     (URL snapshot tercatat di `renv.lock`);
  3. pangkas file yang tidak perlu (`doc/`, `html/`, `tests/`, `help/`, `po/`).
- Parquet di R memakai `nanoparquet` (kecil, tanpa dependensi), bukan `arrow`.
- Electron memanggil `resources/r/bin/x64/Rscript.exe --vanilla rworker/worker.R`, dengan `R_LIBS=resources/r/library`
  (tidak menyentuh R milik user, jika ada).
- Perkiraan ukuran: Electron ± 100 MB, orkestrator ± 80 MB, R + library ± 300–400 MB, sehingga **± 500–600 MB** terpasang.
- Installer: NSIS per-user (tanpa admin). Code signing **opsional**. Tanpa signing, SmartScreen menampilkan "Run anyway" sekali.

## Distribusi & update (ADR-026, ADR-061)
**Keputusan v1:** installer berversi di folder bersama tim, plus `latest.json` di folder yang sama. Sejak ADR-061
`latest.json` menyebut satu installer per platform di `files`. `file`/`sha256` di tingkat atas tetap ditulis untuk installer
Windows, karena SEMatrix 0.2.x hanya membaca bagian itu:
```json
{"version": "1.0.0", "notes": "…",
 "files": {"win-x64":   {"file": "SEMatrix-Setup-1.0.0.exe",  "sha256": "…"},
           "mac-arm64": {"file": "SEMatrix-1.0.0-arm64.dmg",  "sha256": "…"},
           "mac-x64":   {"file": "SEMatrix-1.0.0-x64.dmg",    "sha256": "…"}},
 "file": "SEMatrix-Setup-1.0.0.exe", "sha256": "…"}
```
Setiap build menambahkan entrinya lewat `scripts/write-latest.py <installer> <platform>`. Versi yang sama digabung, versi
lain memulai file baru. Mac tidak pernah membuka `.exe`, dan Windows tidak pernah membuka `.dmg`. Bila rilis belum punya
installer untuk platform ini, app menulis "belum punya installer untuk komputer ini" (`no_installer_for_platform`).
Path folder diatur di team-profile. Saat start, app membaca `latest.json` (tanpa internet) dan menampilkan "Versi baru tersedia"
bersama tombol yang membuka installer setelah SHA-256 dicek. Tanpa `electron-updater` di v1.

Updater otomatis (GitHub private Releases atau server internal + `electron-updater`) baru ditinjau bila tim > 10 orang atau rilis
lebih dari 1× per bulan.

Versi R, paket, orkestrator, dan UI selalu dirilis bersama, sehingga satu nomor versi app mencerminkan satu kombinasi versi.
Setiap Result mencatat versi app, versi R, dan versi paket.

## Lisensi (ADR-010, ADR-063)
- Source SEMatrix berlisensi **GPL-3.0-or-later** (`LICENSE`). Paket GPL (lavaan, seminr, cSEM, semTools) dan R (GPL)
  dibundel. `NOTICE.md` memuat daftar pihak ketiga, tawaran source untuk komponen GPL, dan penafian merek; installer
  membawa `LICENSE` dan `NOTICE.md` di `resources/`.
- Menu About menampilkan daftar lisensi pihak ketiga (dibangkitkan otomatis) dan sitasi paket R. Sitasi paket juga dimasukkan
  ke narasi Bab IV, misalnya "Analisis dilakukan menggunakan seminr (Ray et al., 2022) ...". Ini juga praktik akademik yang baik.
- Aplikasi tidak dijual. Bila suatu saat dijual, model lisensi ditinjau ulang (ADR-010, ADR-063).

## Detail khusus Windows (ADR-011)
| Aspek | Keputusan |
|---|---|
| Target OS | Windows 10 22H2 & Windows 11, x64. Diuji di VM Windows bersih (tanpa R/Python). |
| Lokasi instalasi | `%LOCALAPPDATA%\Programs\SEMatrix` (per-user, tanpa admin) |
| Data app | `%APPDATA%\SEMatrix` (setting, team-profile, `logs\` dengan rotasi 5 × 10 MB); `%LOCALAPPDATA%\SEMatrix\tmp` (file job, dibersihkan saat start); `%LOCALAPPDATA%\SEMatrix\work` (direktori kerja proyek, ADR-025) |
| Asosiasi file | `.smtr` dan `.semproj` (proyek SEMora 0.2.0) dibuka dengan SEMatrix (didaftarkan oleh NSIS) |
| Path non-ASCII / spasi | R 4.2+ memakai UTF-8 di Windows. Tetap diuji dengan nama user seperti `C:\Users\Budi Santoso\` dan karakter non-ASCII. Path dioper ke R lewat JSON (bukan argumen command line). |
| Long path | Folder job dibuat pendek (`tmp\<job-id-8-char>\`) agar aman dari batas 260 karakter |
| Paralelisme R | PSOCK cluster (tanpa fork), dibuat oleh seminr pada setiap panggilan `bootstrap_model` (± 3–5 detik). Karena itu bootstrap dibatasi paling banyak 5 potongan. Jumlah core tidak memengaruhi angka (ADR-013) |
| Menghentikan job | `taskkill /PID <r-worker> /T /F` agar child PSOCK ikut mati |
| Antivirus / SmartScreen | PyInstaller one-folder (lebih jarang false positive daripada one-file). Jika Defender memblokir, tambahkan pengecualian folder via kebijakan tim, atau beli sertifikat code signing |
| HiDPI | Electron default per-monitor DPI aware. Kanvas diekspor ke SVG/PNG 300 dpi |
| Pemisah desimal | Import CSV mendeteksi locale Indonesia (`,` desimal, `;` delimiter) |
| Font export DOCX | Times New Roman / Calibri (tersedia di semua Windows) |

Script build dan rilis Windows ditulis dalam **PowerShell** (`scripts/*.ps1`). CI memakai runner `windows-latest`.

## macOS arm64 dan x64 (ADR-061, docs/22)
```
SEMatrix.app/Contents/
  MacOS/SEMatrix             # Electron
  Resources/
    app.asar
    orchestrator/sematrix-engine   # PyInstaller one-folder, arsitektur yang sama
    r/                       # R portable dari pkg CRAN, dibuat relocatable
      bin/Rscript            # wrapper shell: RHOME relatif, lalu Rscript.bin
      bin/exec/R, lib/, library/
    rworker/
```
- **Satu `.dmg` per arsitektur** (`SEMatrix-<versi>-arm64.dmg`, `SEMatrix-<versi>-x64.dmg`), masing-masing di-build di Mac
  (atau runner) arsitektur itu: `scripts/mac/build-app.sh`, atau `npm run dist` di `app/`. R dan PyInstaller tidak
  di-cross-build, dan CRAN tidak membuat R universal.
- **R portable** (`scripts/mac/build-r-portable.sh`): unduh `R-<v>-<arch>.pkg` CRAN, cek SHA-256 (`scripts/r-installer.sha256`)
  dan tanda tangan Developer ID Installer, `pkgutil --expand-full`, salin `R.framework/.../Resources` ke `build/r`.
  `scripts/mac/relocate_macho.py` mengubah setiap rujukan absolut ke `/Library/Frameworks/R.framework` atau `/opt/gfortran`
  menjadi `@loader_path/...`, lalu memeriksa dengan `otool` bahwa tidak ada yang tersisa. `bin/R` dan `etc/ldpaths`,
  `etc/Renviron` dibuat relatif. Paket disalin dari library renv mesin itu (`rworker/renv/library/macos/R-4.4/<triple>`).
  Semua Mach-O ditandatangani ulang, karena arm64 menolak kode tanpa tanda tangan. Pemeriksaan akhir dijalankan dari folder
  ber-spasi dan non-ASCII, tanpa R pengembang: versi paket sama dengan `renv.lock`, dan PSOCK cluster memakai R yang sama.
- **Penandatanganan:** ad-hoc secara default (MD3). Gatekeeper meminta "Open Anyway" sekali per versi. Dengan
  `SEMATRIX_CODESIGN_IDENTITY` (Developer ID Application) build memakai hardened runtime dan
  `app/build-resources/entitlements.mac.plist`. Notarization belum diotomatiskan.

| Aspek | Keputusan |
|---|---|
| Target OS | macOS 12 ke atas (batas `minimumSystemVersion`), arm64 dan x64. Batas pasti dicatat setelah uji M6 (MD4) |
| Lokasi instalasi | seret `SEMatrix.app` ke Applications (atau folder lain, termasuk ber-spasi) |
| Data app | `~/Library/Application Support/SEMatrix` (team-profile, `work/` autosave); `~/Library/Caches/SEMatrix/tmp` (file job); `~/Library/Logs/SEMatrix` (log) |
| Asosiasi file | `.smtr` dan `.semproj` lewat `CFBundleDocumentTypes` (electron-builder). Klik ganda di Finder datang lewat event `open-file` |
| Menghentikan job | R worker berjalan di process group sendiri (`start_new_session`); `os.killpg` menghentikan R beserta node PSOCK. Electron menghentikan engine dengan seluruh turunannya (`ps`, lalu `SIGKILL`) |
| Jendela terakhir ditutup | app keluar, juga di macOS (app satu jendela; engine dan R tidak dibiarkan jalan) |
| Menu | menu aplikasi "SEMatrix" (About, Services, Hide, Quit) di depan; Quit dan About tidak lagi di File/Help |

Lapisan platform: `app/src/main/platform.ts` dan `orchestrator/sematrix/sysdirs.py` adalah satu-satunya tempat yang
bercabang per OS. Pengembangan di Mac: `source scripts/dev-env.sh`.
