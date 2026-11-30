# 13 — Packaging, Distribusi & Lisensi (internal tim, Windows)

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

## Distribusi & update (ADR-026)
**Keputusan v1:** installer berversi di folder bersama tim, plus `latest.json` di folder yang sama:
```json
{"version": "1.0.0", "file": "SEMatrix-Setup-1.0.0.exe", "sha256": "…", "notes": "…"}
```
Path folder diatur di team-profile. Saat start, app membaca `latest.json` (tanpa internet) dan menampilkan "Versi baru tersedia"
bersama tombol yang membuka installer setelah SHA-256 dicek. Tanpa `electron-updater` di v1.

Updater otomatis (GitHub private Releases atau server internal + `electron-updater`) baru ditinjau bila tim > 10 orang atau rilis
lebih dari 1× per bulan.

Versi R, paket, orkestrator, dan UI selalu dirilis bersama, sehingga satu nomor versi app mencerminkan satu kombinasi versi.
Setiap Result mencatat versi app, versi R, dan versi paket.

## Lisensi (ADR-010)
- Pemakaian **internal tim**: paket GPL (lavaan, seminr, cSEM, semTools) dan R (GPL) boleh dibundel dan dipakai.
- Menu About menampilkan daftar lisensi pihak ketiga (dibangkitkan otomatis) dan sitasi paket R. Sitasi paket juga dimasukkan
  ke narasi Bab IV, misalnya "Analisis dilakukan menggunakan seminr (Ray et al., 2022) ...". Ini juga praktik akademik yang baik.
- **Jika aplikasi akan dibagikan atau dijual ke luar tim**, keputusan lisensi wajib ditinjau ulang (lihat ADR-010).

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

Script build dan rilis ditulis dalam **PowerShell** (`scripts/*.ps1`). CI memakai runner `windows-latest`.
