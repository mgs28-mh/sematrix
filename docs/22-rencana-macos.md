# 22: Rencana dukungan macOS (Intel dan Apple Silicon)

Untuk pemilik proyek dan agen yang membawa SEMatrix ke macOS. Disusun 2026-12-03 di branch `feat/macos`.

ADR-061 (Accepted 2026-12-03) menggantikan sebagian ADR-011. Status kerja harian tetap di [20](20-status-dan-workflow.md).

## 0. Ringkasan

```
M0 keputusan -> M1 lapisan platform -> M2 CI macOS + cek angka -> M3 R portable macOS (spike) -> M4 engine & .app
-> M5 signing & pembaruan -> M6 uji di Mac bersih -> M7 rilis
```

Prinsip:
1. **Satu repo, satu `main`.** Tidak ada branch per platform. Branch fitur (`feat/macos`, `feat/macos-r-portable`, ...)
   di-merge ke `main` begitu Windows tetap hijau.
2. **Perbedaan OS hanya di lapisan platform dan script build.** Kode analisis (R, adapter, interpretasi, narasi, ekspor, UI)
   tidak boleh memuat `if platform`.
3. **Windows tidak boleh mundur.** Setiap fase M ditutup dengan seluruh gate Windows (docs/20 §7) tetap lulus.
4. **Angka harus sama lintas OS dan arsitektur.** Toleransi tes tidak dilonggarkan diam-diam (docs/20 §7 butir 2-3).

## 1. Keputusan yang menunggu pemilik proyek

| ID | Keputusan | Pilihan | Status |
|---|---|---|---|
| MD1 | Siapa pemakai Mac | (a) anggota tim saja, ADR-010 tetap; (b) ikut rilis publik (docs/21) | **(b) publik** (2026-12-03) |
| MD2 | Arsitektur | (a) arm64 dulu, x64 menyusul; (b) keduanya sekaligus; (c) arm64 saja | **(b) arm64 dan x64 sekaligus** (2026-12-03). Apple menyatakan macOS 26 adalah rilis terakhir untuk Mac Intel |
| MD3 | Penandatanganan | (a) Apple Developer ID + notarization (± USD 99/tahun); (b) ad-hoc tanpa notarization | **(b) ad-hoc** (2026-12-03), lihat catatan di bawah |
| MD4 | macOS minimum | ikut batas tertinggi antara Electron 45 (setahu saya macOS 12 ke atas, perlu dicek) dan R 4.4.3 arm64 (macOS 11 ke atas), atau lebih baru | catat batas sebenarnya setelah M3, lalu tulis di docs/18 |
| MD5 | Pembaruan di Mac | (a) seperti Windows: `latest.json` menunjuk `.dmg` baru, pengguna memasangnya sendiri; (b) electron-updater | **(a) seperti Windows** (2026-12-03). Lokasi `latest.json` untuk publik mengikuti R5 docs/21 |
| MD6 | Jika R portable macOS (M3) gagal | (a) pengguna memasang R 4.4.3 dari CRAN, library tetap dibundel; (b) tunda macOS | belum. Saran: (a) hanya sebagai cadangan, karena versi R tidak lagi terkunci oleh installer |

**Akibat MD1 = publik:**
- Rilis macOS ke luar tim tunduk pada gerbang docs/21, terutama **P0 lisensi** (R1). Selama P0 belum selesai, M1-M6 boleh
  dikerjakan dan `.dmg` hanya dibagikan ke tim (ADR-010).
- R4 docs/21 (sertifikat code signing) sekarang mencakup Apple Developer ID selain sertifikat Windows.

**Catatan MD3 (ad-hoc) untuk rilis publik:** app ad-hoc yang diunduh dari internet diblokir Gatekeeper. Di macOS 15 ke
atas, klik kanan > Open tidak lagi melewati blokir. Pengguna harus membuka System Settings > Privacy & Security > "Open
Anyway" untuk setiap versi baru. Bagi pengguna awam (mahasiswa) langkah ini terlihat seperti peringatan malware.
Keputusan ini cukup untuk M1-M6 dan beta tim. **Sebelum P5 (rilis 1.0) MD3 perlu ditinjau ulang**, dan dicatat sebagai
butir terbuka di docs/21 P2. Struktur build disiapkan supaya beralih ke Developer ID + notarization hanya mengubah
konfigurasi signing, bukan script.

## 2. Fase

Status 2026-12-03 (branch `feat/macos`). Tanda: **[x]** selesai dan diuji di Windows; **[x] (belum di Mac)** ditulis lengkap
tetapi baru terbukti setelah dijalankan di Mac atau CI macOS; **[ ]** belum.

### M0. Keputusan dan dokumen

- [x] MD1, MD2, MD3, MD5 dijawab (2026-12-03).
- [ ] MD4 (setelah M3/M6) dan MD6 (hanya bila M3 gagal).
- [x] docs/21: P2 dan R4 menyebut macOS (`.dmg` arm64 + x64, Apple Developer ID, tinjau ulang MD3 sebelum P5).
- [x] ADR-061 Accepted. ADR-011 "Superseded sebagian oleh ADR-061".
- [x] CLAUDE.md: platform, prinsip 11, dan perintah macOS.
- [x] docs/README: baris dokumen 22.

### M1. Lapisan platform (tanpa perubahan perilaku di Windows)

| Bagian | Dulu | Sekarang |
|---|---|---|
| Python dev | `.venv/Scripts/python.exe` | `platform.ts` `venvPython`: `.venv/bin/python` di macOS |
| Engine terpasang | `orchestrator/sematrix-engine.exe` | `bundledEngine`: tanpa `.exe` di macOS |
| Rscript terpasang | `r/bin/x64/Rscript.exe` | `bundledRscript`: `r/bin/Rscript` di macOS (juga `scripts/check-packaged.py`) |
| Rscript dev | `r/R-4.4.3/bin/x64/Rscript.exe` | `sysdirs.dev_rscript`: macOS `r/R-4.4.3/bin/Rscript` bila ada, lalu R CRAN di `/Library/Frameworks` |
| Folder data | `LOCALAPPDATA`/`APPDATA` di `paths.py`, `autosave.py`, `diagnostics.py`, `profile.py`, `index.ts` | `sysdirs.{config,work,tmp,log}_dir`, `platform.ts` `installedLogDir` |
| Hentikan engine | `taskkill /T /F` | `platform.ts` `killTree`: Windows `taskkill`, POSIX pohon proses dari `ps` lalu `SIGKILL` |
| Hentikan R worker | `taskkill` atau `proc.kill()` | `sysdirs.kill_tree`: POSIX `start_new_session` + `os.killpg` (node PSOCK ikut) |
| Salin data SEMora | selalu saat terpasang | Windows saja |
| Installer pembaruan | hanya `.exe` | `.exe` / `.dmg` per platform (M5) |

- [x] `app/src/main/platform.ts`, dipakai `engine.ts`, `sidecar.ts`, `index.ts`.
- [x] `orchestrator/sematrix/sysdirs.py`, dipakai `paths.py`, `autosave.py`, `diagnostics.py`, `profile.py`,
      `jobs/rworker_client.py`, `update_check.py`.
- [x] Tes kedua OS di mesin mana pun: `tests/test_sysdirs.py` (termasuk kill tree sungguhan anak + cucu),
      `main.test.ts`. Path Windows tidak berubah.
- [x] `scripts/dev-env.sh`.
- [x] (belum di Mac) `pytest orchestrator` + `npm run check` di Mac: lewat CI matrix (M2).

Gate Windows 2026-12-03: ruff, mypy, `pytest orchestrator` 260 lulus, `npm run check` 107 Vitest lulus, `pytest validation`
160 lulus (18 menit).

### M2. CI macOS dan pemeriksaan angka

- [x] (belum di Mac) `ci.yml`: `orchestrator` dan `r-and-validation` di `windows-latest`, `macos-15` (arm64),
      `macos-15-intel` (x64); `app` di Windows dan `macos-15`. gfortran CRAN dipasang untuk paket yang di-build dari source.
      Cache renv per OS dan arsitektur. `macos-14` dihentikan GitHub 2026-11-02, diganti `macos-15`. Bila `macos-15-intel` tidak tersedia lagi: Mac Intel self-hosted, catat di ADR-061.
- [x] **Angka (diputuskan 2026-12-04, ADR-061 butir 8):** 1e-9 di Windows, 1e-7 di macOS. Bukti dari CI macOS pertama
      ada di ADR-061. Langkah awal di bawah tetap berlaku untuk perubahan paket R berikutnya.
- [x] Semula: snapshot dibandingkan dengan `abs=1e-9, rel=1e-9` ([test_snapshots.py:79](../validation/test_snapshots.py))
      dan dibuat di Windows x64. Di arm64, compiler bisa menggabungkan perkalian-penjumlahan (FMA), dan algoritme iteratif
      bisa berhenti di iterasi lain. Setelah run CI macOS pertama:
  1. Kumpulkan sel snapshot yang berbeda (step "Snapshot cells that differ", atau `snapdiff.py`).
  2. Tes literatur (angka tercetak, 3 desimal) **wajib** lulus tanpa perubahan. Bila gagal: pemblokir.
  3. Selisih snapshot di bawah 3 desimal: pemilik proyek memutuskan toleransi lintas platform di ADR-061, lalu ditulis
     eksplisit di tes. Bukan dilonggarkan per sel.
  4. ADR-013 lintas arsitektur: seed sama di Windows x64 dan macOS arm64 memberi bootstrap yang sama sampai toleransi itu.

**Selesai bila:** CI matrix hijau dan keputusan toleransi tertulis.

### M3. R portable macOS (risiko terbesar)

- [x] (belum di Mac) `scripts/mac/build-r-portable.sh`, di-build di Mac arsitektur target:
  1. unduh `R-4.4.3-<arch>.pkg` CRAN, cek SHA-256 (`scripts/r-installer.sha256`, dihitung dari unduhan 2026-12-03 karena CRAN
     tidak menerbitkan checksum pkg lama) **dan** tanda tangan Developer ID Installer (`pkgutil --check-signature`);
  2. `pkgutil --expand-full`, salin `R.framework/Versions/*/Resources` ke `build/r`;
  3. `bin/R`, `etc/ldpaths`, `etc/Renviron` relatif; `bin/Rscript` diganti wrapper yang menyetel `RHOME` lalu memanggil
     `Rscript.bin`;
  4. `scripts/mac/relocate_macho.py`: rujukan absolut ke `R.framework` dan `/opt/gfortran` menjadi `@loader_path/...`,
     `LC_RPATH` luar dihapus, lalu diverifikasi dengan `otool`;
  5. paket runtime + dependensinya dari library renv mesin itu, pangkas doc/help/tests;
  6. tanda tangan ulang semua Mach-O (ad-hoc, atau `SEMATRIX_CODESIGN_IDENTITY`).
- [x] (belum di Mac) Pemeriksaan akhir di script: salinan R di folder `Ñame Tés <arch>` dengan `env -i` (tanpa R
      pengembang): semua paket runtime termuat dengan versi `renv.lock`, `R.home()` di folder itu, PSOCK cluster 2 node
      memakai R yang sama, `otool` bersih.
- [ ] Jalankan di Mac arm64 dan Mac/runner Intel. Validasi literatur dengan R portable (`check-packaged.py` di M4).
- [ ] Bila gagal dan tidak bisa diperbaiki: MD6.

### M4. Engine dan bundle `.app`

- [x] (belum di Mac) `scripts/mac/build-engine.sh`: PyInstaller per arsitektur, cek `model.validate` lewat stdin.
- [x] (belum di Mac) `scripts/mac/build-app.sh`: R portable, engine, `npm run build`, electron-builder, `check-packaged.py`,
      `write-latest.py`.
- [x] (belum di Mac) `electron-builder.yml` blok `mac:` (dmg, `public.app-category.education`, `identity: "-"`,
      `hardenedRuntime: false`, entitlements untuk Developer ID, `minimumSystemVersion: 12.0`) dan `dmg.artifactName`
      `SEMatrix-<versi>-<arch>.dmg`. `fileAssociations` diberi `role: Editor`.
- [x] `icon.icns` lewat `scripts/make-icon.py` (`.ico` dan `.png` tetap sama byte demi byte).
- [x] `npm run dist` lewat `app/scripts/dist.mjs`: PowerShell di Windows, `build-app.sh` di macOS.
- [x] (belum di Mac) Perilaku main process: `open-file` untuk Finder, menu aplikasi "SEMatrix" (About, Services, Hide, Quit),
      Quit/About tidak diulang di File/Help.
- [x] **Keputusan, berbeda dari draf:** `window-all-closed` tetap keluar di macOS. SEMatrix app satu jendela; membiarkan
      engine dan R hidup tanpa jendela, lalu memuat ulang renderer lewat `activate`, adalah alur baru yang belum diuji.
- [x] `scripts/check-packaged.py` membaca tata letak macOS.
- [ ] `identity: "-"` di electron-builder 26: pastikan menghasilkan tanda tangan ad-hoc (`codesign -dv`), bukan error.

**Selesai bila:** `.dmg` terbuka di Mac pengembang, `check-packaged.py` dan smoke (`npm run smoke`) lulus.

### M5. Signing dan pembaruan

- [x] Ad-hoc signing di build R, engine (`--codesign-identity`), dan app. `SEMATRIX_CODESIGN_IDENTITY` mengganti ke
      Developer ID + hardened runtime tanpa mengubah script.
- [ ] Notarization (`notarytool submit --wait`, `stapler staple`): hanya bila MD3 diubah ke Developer ID.
- [x] `latest.json` per platform (`files.win-x64|mac-arm64|mac-x64`), format lama tetap terbaca sebagai `win-x64`.
      `scripts/write-latest.py` menggabungkan build per platform; `build-installer.ps1` dan `build-app.sh` memakainya.
- [x] `update_check.py` memilih entri platform dan ekstensi `.exe`/`.dmg`. Masalah baru `no_installer_for_platform`
      (skema RPC, i18n id/en). `index.ts` membuka `.dmg` dengan `shell.openPath` seperti `.exe`.

### M6. Uji di Mac bersih

- [ ] Checklist "Uji di Mac bersih" di docs/11, untuk `.dmg` arm64 dan x64.
- [ ] MD4: catat versi macOS terendah yang lulus.

### M7. Rilis

- [x] (belum di Mac) Job `installer-mac` di CI (manual, matrix arm64 + x64), artefak `.dmg` + `latest.json`.
- [x] docs/13 (packaging macOS), docs/18 (pasang di Mac), docs/03 (lapisan platform, `scripts/mac/`), docs/11 (CI, checklist Mac).
- [ ] Gabungkan `latest.json` dari ketiga artefak CI dengan `scripts/write-latest.py` saat menyiapkan folder rilis.

### Urutan berikutnya

1. Push `feat/macos`, jalankan CI. Perbaiki job macOS sampai hijau; putuskan toleransi angka (M2).
2. Jalankan `installer-mac` (workflow_dispatch) atau `scripts/mac/build-app.sh` di Mac; perbaiki M3/M4 dari log.
3. Checklist Mac bersih (M6) untuk arm64 dan x64, lalu MD4.
4. Merge ke `main` setelah gate Windows tetap hijau.

## 3. Di luar cakupan

- Linux dan Windows ARM64 native.
- Universal binary (satu `.dmg` untuk dua arsitektur): R dan paketnya tidak dibuat universal oleh CRAN.
- Mac App Store (sandbox App Store tidak cocok dengan R yang menjalankan proses anak).

## 4. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| R tidak bisa dipindah lokasinya (M3) | macOS tertunda | pemeriksaan akhir di script gagal keras; cadangan MD6 |
| Script macOS ditulis tanpa Mac | build pertama di Mac gagal di langkah kecil | CI `installer-mac` dan checklist M6 sebelum `.dmg` dibagikan |
| Angka arm64 berbeda dari x64 | klaim ADR-013 runtuh | M2 sebelum packaging, keputusan toleransi eksplisit |
| Gatekeeper memblokir app tanpa notarization | anggota tim bingung saat pasang | langkah "Open Anyway" di docs/18, atau MD3 (a) |
| Runner Intel di GitHub hilang | x64 tidak bisa di-build di CI | build x64 di Mac Intel milik tim, atau MD2 (c) |
| Proses R tertinggal setelah app ditutup | CPU dan file job tertinggal | process group di M1, cek `pgrep` di M6 |

## 5. Estimasi kasar

| Fase | Perkiraan |
|---|---|
| M1 + M2 | 3-5 hari kerja (butuh Mac atau runner macOS untuk verifikasi) |
| M3 spike | 1-2 minggu, paling tidak pasti |
| M4-M6 | 1-2 minggu |
| x64 sebagai tambahan setelah arm64 | ± 3-5 hari bila skrip M3 sudah per arsitektur |

## 6. Catatan handover macOS (2026-12-05)

### Bug R worker tidak jalan di `.app` macOS (sudah diperbaiki)

- **Gejala:** Saat membuka `SEMatrix.app` di macOS dari Finder, R worker langsung berhenti (`engine exited with code 0` di `app.log`), dan `engine.log` mencatat:
  - `Warning in source(f, encoding = "UTF-8") : invalid input found on input connection` pada `rworker/R/bca.R` dan `rworker/R/cb_estimate.R`
  - `Error: object 'cb_run' not found` -> `Execution halted`
- **Akar masalah:** Aplikasi GUI macOS yang diluncurkan lewat Finder/LaunchServices mewarisi locale `C` (ASCII). Saat `rworker/worker.R` memanggil `source(f, encoding = "UTF-8")`, R mengonversi isi skrip ke encoding native `C` dan berhenti membaca file ketika menemui karakter non-ASCII pada komentar (`f²` di `rworker/R/bca.R` dan `§2` di `rworker/R/cb_estimate.R`), sehingga fungsi `cb_run` tidak pernah terdefinisi.
- **Perbaikan di repo:**
  1. `rworker/worker.R`: menambahkan `invisible(suppressWarnings(try(Sys.setlocale("LC_CTYPE", "UTF-8"), silent = TRUE)))` sebelum `source()` agar `LC_CTYPE` tetap `UTF-8` meskipun diluncurkan dengan locale `C`.
  2. `rworker/R/bca.R` dan `rworker/R/cb_estimate.R`: mengganti karakter non-ASCII pada komentar (`f²` → `f^2`, `§2` → `sec 2`) agar seluruh skrip `rworker/R/*.R` murni ASCII.
  3. `sysdirs.child_env()` (dipakai `RWorker.start`): di macOS, bila `LC_ALL`/`LC_CTYPE`/`LANG` efektif bukan UTF-8, proses R dinyalakan dengan `LC_CTYPE=UTF-8` (dan `LC_ALL` non-UTF-8 dibuang). Ini juga mencakup tahap startup R sebelum `worker.R` dan node PSOCK bootstrap paralel, yang tidak menjalankan `Sys.setlocale` di atas. Windows tidak diubah (env diwarisi).
  4. Tes `orchestrator/tests/test_rworker_ascii.py` menolak karakter non-ASCII di `worker.R`, `.Rprofile`, `R/*.R`, dan `tests/**/*.R`, sehingga regresi tertangkap juga di CI Windows (bug ini tidak muncul di Windows).
- **Belum ditangani:** `LC_COLLATE` tetap `C` di `.app` tetapi locale user saat dev dari terminal. Aman selama yang diurutkan R hanya id aman (`i0001`/`c001`); perlu ditinjau bila ada `sort()` atas string lain (determinisme, prinsip 5).
- **Berlaku di Intel maupun Apple Silicon:** Bug locale `C` ini terjadi di kedua arsitektur. Build `0.2.1` yang diuji (`x86_64`) juga membutuhkan Rosetta 2 bila dijalankan di Apple Silicon sampai `.dmg` native `arm64` dibuild.
- **Tindak lanjut untuk build berikutnya:** Rebuild `.app` / `.dmg` macOS dari commit ini agar perbaikan ikut terbawa tanpa perlu patch manual dan `codesign --force --deep --sign -` pada bundle yang sudah terpasang.
