# 22: Rencana dukungan macOS (Intel dan Apple Silicon)

Untuk pemilik proyek dan agen yang membawa SEMatrix ke macOS. Disusun 2026-12-03 di branch `feat/macos`.

Dokumen ini **bukan izin**. ADR-011 (Windows saja) tetap berlaku sampai ADR-061 diterima. Gerbang M dibuka oleh keputusan
pemilik proyek. Status kerja harian tetap di [20](20-status-dan-workflow.md).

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

### M0. Keputusan dan dokumen

- [x] MD1, MD2, MD3, MD5 dijawab (2026-12-03).
- [ ] MD4 (setelah M3) dan MD6 (bila spike M3 gagal).
- [ ] docs/21: P2 dan R4 menyebut macOS (`.dmg` arm64 + x64, Apple Developer ID, tinjau ulang MD3 sebelum P5).
- [ ] ADR-061 (draf di [15](15-decisions.md)) diubah menjadi Accepted. ADR-011 ditandai "Superseded sebagian oleh ADR-061".
- [ ] CLAUDE.md: kalimat "khusus Windows 10/11 x64", "Script build memakai PowerShell", dan prinsip 11 disesuaikan.
- [ ] docs/README: baris dokumen 22.

**Selesai bila:** ADR-061 Accepted.

### M1. Lapisan platform (tanpa perubahan perilaku di Windows)

Semua tempat yang sekarang menulis mati nama file atau folder Windows dipindah ke satu modul per bahasa.

| Bagian | Sekarang | Jadi |
|---|---|---|
| Python dev | `.venv/Scripts/python.exe` ([engine.ts:28](../app/src/main/engine.ts)) | `.venv/bin/python` di macOS |
| Engine terpasang | `orchestrator/sematrix-engine.exe` ([engine.ts:43](../app/src/main/engine.ts)) | tanpa `.exe` di macOS |
| Rscript terpasang | `r/bin/x64/Rscript.exe` ([engine.ts:47](../app/src/main/engine.ts), `scripts/check-packaged.py`) | `r/bin/Rscript` (tata letak hasil M3) |
| Rscript dev | `r/R-4.4.3/bin/x64/Rscript.exe` ([paths.py:18](../orchestrator/sematrix/paths.py)) | macOS: `SEMATRIX_RSCRIPT`, lalu `Rscript` CRAN di `/Library/Frameworks/R.framework/Resources/bin` |
| Folder data | `LOCALAPPDATA`/`APPDATA`, cadangan `~/AppData/...` (`paths.py`, `autosave.py`, `diagnostics.py`, `profile.py`, [index.ts:32](../app/src/main/index.ts)) | macOS: `~/Library/Application Support/SEMatrix` (profil, autosave `work`), `~/Library/Logs/SEMatrix` (log), `~/Library/Caches/SEMatrix/tmp` (file job) |
| Hentikan engine | `taskkill /T /F` ([sidecar.ts:88](../app/src/main/sidecar.ts)) | macOS: spawn `detached: true`, lalu `process.kill(-pid, "SIGKILL")` untuk satu process group |
| Hentikan R worker | `taskkill` atau `proc.kill()` ([rworker_client.py:194](../orchestrator/sematrix/jobs/rworker_client.py)) | macOS: `start_new_session=True` + `os.killpg`, supaya node PSOCK ikut mati |
| Salin data SEMora | selalu saat terpasang ([legacyData.ts](../app/src/main/legacyData.ts)) | Windows saja (SEMora tidak pernah ada di Mac) |
| Installer pembaruan | hanya `.exe` ([update_check.py:46](../orchestrator/sematrix/update_check.py)) | ekstensi per platform (M5) |

Tugas:
- [ ] `app/src/main/platform.ts`: nama executable, path Rscript, folder data, `killTree()`. `engine.ts`, `sidecar.ts`,
      `index.ts` memakainya.
- [ ] `orchestrator/sematrix/sysdirs.py` (jangan dinamai `platform.py`, bentrok dengan modul standar): `config_dir`,
      `work_root`, `log_dir`, `tmp_root`, `default_rscript`. Fungsi lama memanggilnya.
- [ ] Tes dengan `sys.platform` / `process.platform` dipalsukan: path Windows tidak berubah sedikit pun, path macOS sesuai tabel.
- [ ] `scripts/dev-env.sh`: padanan `dev-env.ps1` (cache npm, Electron, pytest, tmp, work di `.cache/`).
- [ ] CLAUDE.md "Perintah": varian macOS untuk venv, pytest, `npm run dev`.

**Selesai bila:** seluruh gate Windows lulus tanpa snapshot berubah, dan `pytest orchestrator` + `npm run check` lulus di Mac.

### M2. CI macOS dan pemeriksaan angka

- [ ] `ci.yml`: job `orchestrator`, `app`, `r-and-validation` jadi matrix `windows-latest` + `macos-14` (arm64) + runner
      macOS Intel (MD2 = keduanya). Cek runner Intel yang masih tersedia di GitHub. Bila tidak ada, build x64 di Mac Intel
      milik tim (self-hosted) dan catat di ADR-061.
- [ ] `renv::restore()` di macOS. Library renv terpisah per platform (`renv/library/<platform>/R-4.4/<arch>`), jadi
      `renv.lock` tetap satu.
- [ ] **Angka.** Snapshot dibandingkan dengan `abs=1e-9, rel=1e-9` ([test_snapshots.py:79](../validation/test_snapshots.py))
      dan dibuat di Windows x64. Di arm64, compiler bisa menggabungkan perkalian-penjumlahan (FMA), dan algoritme iteratif
      (PLS, bootstrap, PLSpredict) bisa berhenti di iterasi lain. Langkah:
  1. Jalankan `pytest validation` di macOS arm64, kumpulkan sel yang berbeda (`snapdiff.py`).
  2. Tes literatur (angka tercetak, 3 desimal) **wajib** lulus tanpa perubahan. Bila gagal: pemblokir.
  3. Selisih snapshot di bawah 3 desimal: pemilik proyek memutuskan toleransi lintas platform di ADR-061, lalu ditulis
     eksplisit di tes. Bukan dilonggarkan per sel.
  4. Uji ADR-013 lintas arsitektur: seed sama di Windows x64 dan macOS arm64 memberi hasil bootstrap yang sama sampai
     toleransi itu.

**Selesai bila:** CI matrix hijau dan keputusan toleransi tertulis.

### M3. R portable macOS (spike, risiko terbesar)

R dari CRAN untuk macOS adalah `R.framework` di `/Library/Frameworks`. Path absolut tertanam di script `bin/R` dan di
install-name setiap dylib, jadi tidak bisa disalin begitu saja seperti `build-r-portable.ps1`.

- [ ] Spike `scripts/mac/build-r-portable.sh <arch>`:
  1. Unduh `R-4.4.3-arm64.pkg` / `R-4.4.3-x86_64.pkg` dari CRAN, cek SHA-256 (`scripts/r-installer.sha256` ditambah baris).
  2. `pkgutil --expand-full`, ambil `R.framework/Versions/4.4*/Resources`.
  3. Tulis ulang install-name dylib R dan paket (`install_name_tool -id/-change` ke `@rpath` / `@loader_path`), dan ubah
     `R_HOME_DIR` di `bin/R` menjadi relatif terhadap lokasi script.
  4. Pasang library dari `renv.lock` (binary PPM untuk arsitektur itu) ke `r/library`.
  5. Tandatangani ulang (ad-hoc atau Developer ID sesuai MD3). Mengubah dylib membatalkan tanda tangan lama, dan arm64
     menolak menjalankan kode tanpa tanda tangan.
- [ ] Kriteria lulus spike, di Mac **tanpa** R terpasang:
  - `Rscript worker.R` dari folder dengan spasi dan karakter non-ASCII (mis. `/Users/Budi Santoso/Ñame Tés/`) mengirim `ready`.
  - `otool -L` pada semua dylib tidak menunjuk ke `/Library/Frameworks/R.framework` atau `/opt/`.
  - Paket dengan kode native (lavaan, seminr, nanoparquet, cSEM) termuat. Bootstrap paralel (PSOCK, 3 core) jalan.
  - Validasi literatur lulus dengan R portable itu.
- [ ] Bila spike gagal dalam batas waktu yang disepakati: MD6.

**Selesai bila:** kriteria lulus untuk setiap arsitektur di MD2.

### M4. Engine dan bundle `.app`

- [ ] `scripts/mac/build-engine.sh`: PyInstaller per arsitektur (tidak bisa cross-compile; build di runner yang sesuai).
- [ ] `scripts/mac/build-app.sh`: urutan seperti `build-installer.ps1`: R portable, engine, `check-packaged.py`, electron-builder.
- [ ] `electron-builder.yml`: blok `mac:` (target `dmg`, `arch` sesuai MD2, `category: public.app-category.education`,
      `hardenedRuntime`, entitlements untuk R: `com.apple.security.cs.disable-library-validation`,
      `com.apple.security.cs.allow-unsigned-executable-memory` bila diperlukan). `fileAssociations` sudah lintas OS.
- [ ] Ikon `icon.icns` lewat `scripts/make-icon.py`.
- [ ] `app/package.json`: `dist` tidak lagi memanggil PowerShell langsung; satu entry per OS.
- [ ] Perilaku macOS di main process:
  - event `open-file` untuk klik ganda `.smtr` di Finder (sekarang hanya `argv` / `second-instance`, [index.ts:49](../app/src/main/index.ts));
  - menu aplikasi "SEMatrix" (About, Settings, Quit) sebagai menu pertama;
  - `window-all-closed` tidak keluar di macOS, `activate` membuka jendela lagi ([index.ts:663](../app/src/main/index.ts)).
- [ ] `scripts/check-packaged.py` membaca tata letak macOS.

**Selesai bila:** `.dmg` terbuka di Mac pengembang, smoke (`npm run smoke`) lulus terhadap app hasil build.

### M5. Signing dan pembaruan

- [ ] Sesuai MD3: codesign seluruh binary di `Contents/Resources` (R, dylib paket, engine), lalu app. Bila (a): notarize + staple.
- [ ] `latest.json` per platform: `{ "version", "files": { "win-x64": {file, sha256}, "mac-arm64": {...}, "mac-x64": {...} } }`.
      Format lama (`file` tunggal) tetap dibaca sebagai `win-x64` supaya 0.2.x tidak rusak.
- [ ] `update_check.py`: pilih entri sesuai platform, ekstensi `.exe` / `.dmg`. `index.ts` membuka `.dmg` lewat `shell.openPath`.

### M6. Uji di Mac bersih

Tidak ada padanan Windows Sandbox. Pakai akun macOS baru atau VM (UTM untuk arm64).
- [ ] Checklist docs/11 versi macOS: pasang dari `.dmg`, buka pertama kali (Gatekeeper), buka `.smtr` dari Finder, hitung
      PLS + bootstrap + CB-SEM, ekspor DOCX/PDF/XLSX, tutup app lalu pastikan tidak ada proses `R` / `sematrix-engine`
      tersisa (`pgrep`), autosave dan recovery, hapus app (data di `~/Library/Application Support/SEMatrix` tetap).
- [ ] Nama user dan path dengan spasi dan non-ASCII.

### M7. Rilis

- [ ] Job installer macOS di CI (manual, seperti installer Windows).
- [ ] docs/13 (packaging), docs/18 (pasang di Mac), docs/02-03 (lapisan platform, `scripts/mac/`).

## 3. Di luar cakupan

- Linux dan Windows ARM64 native.
- Universal binary (satu `.dmg` untuk dua arsitektur): R dan paketnya tidak dibuat universal oleh CRAN.
- Mac App Store (sandbox App Store tidak cocok dengan R yang menjalankan proses anak).

## 4. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| R tidak bisa dipindah lokasinya (M3) | macOS tertunda | spike dulu dengan kriteria lulus, cadangan MD6 |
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
