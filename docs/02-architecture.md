# 02 — Arsitektur

## Gambaran besar
```
┌──────────────────────────── Electron ─────────────────────────────┐
│ Main process (Node)                                               │
│  - window, menu, dialog file, recent projects                     │
│  - OrchestratorManager: spawn/restart sidecar Python, RPC client  │
│        ▲ IPC (contextBridge, bertipe)                             │
│ Renderer (React)                                                  │
│  - Project explorer · Model canvas · Data view · Syntax · Report  │
└───────────────┬───────────────────────────────────────────────────┘
                │ JSON-RPC 2.0 NDJSON via stdio
┌───────────────▼───────────────────────────────────────────────────┐
│ Orkestrator Python `sematrix` (PyInstaller)                         │
│  rpc/        server, dispatcher, schema                           │
│  jobs/       antrean, progress, cancel, R worker pool             │
│  data/       import (csv/xlsx/sav), cache Parquet, transformasi   │
│  adapters/   ModelSpec → request R;  output R → Result            │
│  interpret/  rule engine YAML, rekomendasi what-if                │
│  narrative/  Jinja2 Bab IV (ID/EN)                                │
│  export/     docx, xlsx, html/pdf                                 │
└───────────────┬───────────────────────────────────────────────────┘
                │ NDJSON via stdio  +  file Parquet sementara (data)
┌───────────────▼───────────────────────────────────────────────────┐
│ R worker (R portable + renv library, proses warm 1..N)            │
│  worker.R    loop baca request → panggil modul → tulis response   │
│  pls_*.R     seminr, cSEM                                         │
│  cb_*.R      lavaan, semTools                                     │
│  extra_*.R   NCA, MVN, mice, semPower, modsem, ...                │
└───────────────────────────────────────────────────────────────────┘
```

## Pembagian tanggung jawab
| Komponen | Boleh | Tidak boleh |
|---|---|---|
| Renderer | tampilan, edit model, menampilkan angka lewat satu modul formatter (`lib/format.ts`, ADR-021) | menghitung statistik, memformat angka ad hoc di komponen |
| Python | I/O data, orkestrasi, normalisasi hasil, interpretasi, narasi, export | mengimplementasikan ulang estimator yang ada di paket R |
| R worker | semua estimasi statistik | I/O file proyek, logika UI |

## Alur sebuah analisis (contoh: Bootstrapping PLS)
1. UI mengirim `pls.bootstrap {dataset_id, model, settings}` ke Python.
2. Python memvalidasi ModelSpec, menulis subset data yang dipakai ke `tmp/<job>/data.parquet`, lalu membangun request R
   lewat `adapters/pls_seminr.py`, misalnya `{fn: "pls_bootstrap", data_path, constructs, paths, settings}`.
3. Python mengambil R worker yang menganggur dari pool dan mengirim request.
4. R membaca Parquet, membangun objek seminr (`constructs()`, `relationships()`), memanggil `estimate_pls()` →
   `bootstrap_model()` dengan setting eksplisit, mengubah hasil ke list tabel standar, lalu menulis JSON (atau Parquet untuk tabel besar).
5. Python mengubah output menjadi `Result` (lihat 09), menjalankan `interpret.evaluate`, menyimpan result di cache,
   lalu mengirim `job.done` ke UI.

## R worker pool
- Saat app start, Python menyalakan **1 R worker warm** (paket dimuat di awal agar job pertama cepat). Worker tambahan dibuat
  sesuai kebutuhan, maksimal `max(1, min(2, cpu/4))`. Paralelisme bootstrap PLS diatur seminr sendiri: setiap panggilan
  `bootstrap_model(cores = …)` membuat PSOCK cluster-nya (± 3–5 detik), dengan `cores = max(1, min(3, core logis − 1))`.
- **Determinisme (ADR-013):** seminr men-seed replikasi ke-i dengan `seed + i`, jadi hasilnya sama berapa pun jumlah core.
  Bootstrap dijalankan dalam paling banyak 5 potongan dengan seed yang digeser, dan gabungannya identik dengan satu panggilan.
  Resampling lain berjalan sebagai satu panggilan sekuensial ber-seed.
- **Progress:** bootstrap PLS melaporkan `progress` = replikasi selesai / total setiap potongan selesai, plus perkiraan sisa
  waktu dari potongan pertama. Job lain menampilkan indikator "berjalan" (indeterminate) plus waktu berjalan.
- **Cancel:** worker yang sedang menjalankan job dihentikan (kill) lalu diganti worker baru. Ini sederhana dan aman karena R sulit diinterupsi.
- **Crash/timeout:** worker di-restart dan job ditandai gagal dengan log stderr R yang terlampir. Timeout default 30 menit per job
  (bisa diubah di setting). Tidak ada timeout untuk job yang masih mengirim progress.

## Kanal protokol (ADR-017)
- Python menduplikasi fd 1 khusus untuk protokol, lalu mengarahkan stdout biasa ke stderr. `print` liar tidak merusak NDJSON.
- R menulis setiap baris protokol dengan penanda `@@SEMATRIX@@ `. Baris stdout tanpa penanda dicatat sebagai `rworker.stray_stdout`.
- JSON dari Python ke R memakai `ensure_ascii=True`. R membaca stdin sebagai UTF-8.

## Data ke R (ADR-015, ADR-016)
- Python menulis subset kolom dengan nama aman (`i0001…`). R menjalankan `prepare_data()` (perlakuan missing) **sekali**, lalu
  matriks yang sama dipakai seminr, cSEM, dan paket lain dalam job itu.

## Error handling
- Warning dan error dari R (`withCallingHandlers`) ditangkap dan dikembalikan sebagai `warnings[]` atau error berkode
  stabil (`R_PKG_ERROR`, `CB_NOT_CONVERGED`, `CB_HEYWOOD`, `PLS_NOT_CONVERGED`), dengan pesan asli R disimpan di `detail`.
- Python memetakan pesan lavaan yang umum (misalnya "some estimated ov variances are negative") ke kode dan penjelasan i18n.

## Keamanan
- Renderer: `contextIsolation`, tanpa `nodeIntegration`, CSP ketat, tanpa remote content.
- Fitur "Run R script" (v1.5, ADR-026) berjalan di R worker terpisah yang khusus untuk script user.

## Log & diagnostik (ADR-027)
- Log di `%APPDATA%\SEMatrix\logs\` dengan rotasi 5 × 10 MB per komponen (electron, orchestrator, rworker).
- Menu Bantuan → "Export paket diagnostik" membuat ZIP berisi log, versi, ModelSpec, settings, dan error. Data hanya ikut bila dicentang.
