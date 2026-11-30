# 10 — Format File Proyek `.smtr`

> Sampai SEMora 0.2.0 ekstensinya `.semproj`. Formatnya sama, jadi SEMatrix tetap membuka `.semproj`, dan **Simpan**
> tidak mengganti ekstensi file yang dibuka (ADR-060).

ZIP dengan struktur:
```
manifest.json            # format_version, project_uuid, revision, app_version, r_version, r_packages, created/modified
data/
  <dataset_id>.parquet   # salinan data (atau hanya path di manifest jika user memilih "link")
  <dataset_id>.meta.json # tipe kolom, missing marker, log transformasi
models/
  <model_id>.json        # ModelSpec (lihat 09) + layout kanvas
results/
  <result_id>.json       # Result lengkap termasuk settings & seed
  <result_id>/*.parquet       # opsional: tabel besar (skor LV, distribusi bootstrap) dalam Parquet
narratives/
  <narrative_id>.json    # hasil edit user
rules/
  profile.yaml           # profil threshold custom
```

## Aturan
- `format_version` integer. Aplikasi baru wajib bisa membuka versi lama (ada migrasi berurutan `v1→v2→…`).
  `ModelSpec.version` punya migrasinya sendiri, terpisah dari `format_version` (ADR-020).
- Result menyimpan versi app, versi R, versi paket, dan settings lengkap. Membuka proyek lama **tidak** menjalankan ulang analisis secara otomatis,
  tetapi ada tombol "Re-run dengan versi app terbaru" yang membuat result baru.
- **Direktori kerja** (ADR-025, ADR-040): autosave (setiap 2 menit, hanya bila isi berubah) menulis snapshot `.smtr`
  ke `%LOCALAPPDATA%\SEMatrix\work\<key>\autosave.smtr` + `info.json`; `key` = `project_uuid` atau id sesi untuk proyek
  tanpa nama. Snapshot dihapus saat Save berhasil dan saat aplikasi ditutup normal; yang tersisa ditawarkan untuk dipulihkan
  saat start.
- **Save:** pack ke `<nama>.smtr.tmp` di folder tujuan, lalu rename menimpa file lama. Sebelum itu, `revision` di disk
  dibandingkan dengan `revision` saat dibuka. Bila berbeda, user memilih "Simpan sebagai salinan" atau "Timpa".
  Setiap save menghasilkan `revision` (UUID) baru.
- **Lock informatif:** `<nama>.smtr.lock` berisi user, host, dan waktu. Lock ini dihapus saat ditutup, dan lock lebih dari 12 jam
  dianggap basi.
- Ukuran: distribusi bootstrap hanya disimpan jika user mencentang "simpan subsample".
- **Varian model** (2026-11-21): satu proyek bisa memuat beberapa model alternatif. Semuanya tetap disimpan di
  `models/default.json`; field tingkat atas selalu berisi varian yang aktif, ditambah `variants` (semua varian, termasuk
  yang aktif: `id`, `name`, `constructs`, `paths`, `moderations`, `hypotheses`, `layout`, dan `narrative` = draf Bab IV
  varian itu), `active_variant`, dan
  `result_variants` (`result_id` → `id` varian asal hasil itu). Ketiga field ini hanya ditulis bila ada lebih dari satu
  varian, jadi proyek satu model tidak berubah dan proyek lama terbuka sebagai "Model 1" tanpa migrasi. Skema:
  `ProjectModel` dan `ModelVariant` di `orchestrator/sematrix/rpc/schemas/types.json`.
- Export/Import model saja: `.semmodel` (JSON ModelSpec), misalnya untuk berbagi model standar antar anggota tim. **Belum dibuat**; asosiasi filenya didaftarkan lagi saat fitur ini ada (ADR-060).
