# 07 — UI/UX

Desain visual dibuat sendiri (tidak meniru tampilan atau merek SmartPLS/LISREL). **Perilaku, istilah, dan susunan report**
mengikuti SmartPLS 4 (PLS) dan AMOS (CB) supaya tim tidak perlu belajar ulang (ADR-012). Bahasa default Indonesia (`id`), dengan opsi **Bahasa Inggris (`en`)** penuh untuk seluruh antarmuka, interpretasi, dan narasi hasil.

## Status implementasi (2026-11-14)
Versi pertama sudah berjalan dengan layout dua kolom: kiri Data dan Model, kanan Jalankan dan Hasil. Perbedaan dari
rancangan di bawah, yang masih menjadi tujuan:
- **Kanvas model sudah ada** (React Flow, tab "Model"):
  - konstruk berupa elips (biru = eksogen, hijau = endogen, garis putus merah = belum punya indikator), indikator berupa kotak
    yang otomatis menempel di sisi luar konstruk;
  - indikator diseret dari panel kiri ke kanvas (konstruk baru) atau ke atas konstruk (menambah); beberapa indikator bisa
    dicentang lalu diseret sekaligus;
  - jalur dibuat dengan menarik garis dari titik kanan sebuah konstruk ke konstruk lain; konstruk dan jalur dihapus dengan
    tombol Delete atau "Hapus terpilih";
  - panel kiri mengubah nama, jenis pengukuran (arah panah indikator berbalik untuk formatif), dan indikator konstruk terpilih;
  - "Kelompokkan otomatis" dan "Rapikan" (tata letak kiri → kanan menurut urutan kausal);
  - overlay hasil: koefisien jalur (dan p setelah bootstrap), loading atau weight, R² di dalam elips; garis putus-putus bila
    p ≥ 0.05, tebal garis mengikuti |koefisien|. Angka disembunyikan begitu model atau data berubah.
  - Belum ada: undo/redo, copy/paste, snap-to-grid, alignment, warna kustom, export SVG/PNG, kovarians, moderasi, HOC.
- Report menampilkan satu tabel pada satu waktu dengan navigasi kelompok di kiri; belum ada heatmap, chart, atau tab
  Interpretasi / Bab IV.
- Belum ada project explorer, simpan proyek, undo/redo, dan export.

## Layout utama
```
┌─────────────────────────────────────────────────────────────────────┐
│ Menu · Toolbar: [Pilih][Konstruk][Panah][Kovarians][Teks] │ Run ▾ │ ⚙ │
├──────────────┬──────────────────────────────────────┬───────────────┤
│ Project      │                                      │ Properties    │
│ explorer     │        Model canvas / Data view /    │ (konstruk,    │
│ - Data       │        Syntax / Report (tab)         │  indikator,   │
│ - Model A    │                                      │  setting run) │
│ - Model B    │                                      │               │
│ - Hasil      │                                      ├───────────────┤
│              │                                      │ Indikator     │
│              │                                      │ (drag ke      │
│              │                                      │  kanvas)      │
├──────────────┴──────────────────────────────────────┴───────────────┤
│ Status bar: dataset n=312 · model valid ✓ · job: Bootstrap 43%  [x]  │
└─────────────────────────────────────────────────────────────────────┘
```

## Alur kerja inti (target < 10 menit untuk user baru)
1. **Proyek baru** → wizard: pilih file data → preview & tipe kolom → selesai.
2. **Model**: drag indikator dari panel kanan ke kanvas untuk membuat konstruk secara otomatis
   (indikator berprefix sama seperti `KP1..KP5` dikelompokkan otomatis menjadi konstruk `KP`). Gambar panah antar konstruk.
3. **Run**: dropdown berisi PLS Algorithm, Bootstrapping, PLSpredict, CB-SEM (ML), dll. Dialog setting
   memakai default yang aman, dan ada tombol "Mode sederhana / lanjutan".
4. **Hasil** (ADR-018):
   - Tab **Report** disusun seperti report SmartPLS 4: Final results (Path coefficients, Indirect/Total effects, Outer loadings,
     Outer weights, Latent variables) → Quality criteria (R-square, f-square, Construct reliability and validity, Discriminant
     validity, Collinearity statistics (VIF), Model fit, Model selection criteria) → Algorithm → Setting. Judul tabel memakai
     istilah SmartPLS dalam bahasa Inggris, dengan tooltip penjelasan Indonesia. Untuk CB, susunannya mengikuti AMOS.
   - Tab **Interpretasi / Bab IV** disusun menurut urutan evaluasi Hair et al.:
     1. Evaluasi model pengukuran (reflektif atau formatif)
     2. Evaluasi model struktural
     3. Kekuatan prediksi
5. **Interpretasi**: setiap tabel diberi badge ✓ / ⚠ / ✗ beserta penjelasan singkat dan sitasi. Klik badge untuk membuka penjelasan lengkap.
6. **Export**: DOCX (tabel APA + narasi), XLSX (semua tabel), PNG/SVG (diagram), PDF (report).

## Kanvas (React Flow)
- Node konstruk berbentuk ellips (biru = eksogen, hijau = endogen) dan node indikator berbentuk persegi.
- Mode formatif dibedakan dari reflektif lewat arah panah outer yang otomatis berbalik.
- Auto-layout (dagre/ELK): konstruk kiri→kanan sesuai urutan kausal, indikator di sisi luar.
- Undo/redo, copy/paste, snap-to-grid, zoom, minimap, alignment tools.
- Warna dan bentuk bisa diatur, lalu diekspor ke SVG/PNG resolusi tinggi untuk dimasukkan ke skripsi.
- Validasi live: konstruk tanpa indikator diberi garis merah, siklus diberi peringatan.
- Kanvas dan syntax (ADR-019): PLS memakai kanvas saja, dengan tab "Kode R (seminr)" read-only. CB punya mode `canvas`
  (syntax lavaan di-generate read-only) atau mode `syntax` (lavaan sebagai sumber; kanvas digambar dengan struktur read-only, dan
  label/constraint/`:=` tampil sebagai badge).
- Overlay hasil di kanvas seperti SmartPLS: nilai path di panah, loading/weight di panah outer, R² di dalam ellips konstruk
  endogen. Setelah bootstrap, ditampilkan `koefisien (p)` atau `koefisien (t)`.

## Report view
- Tabel: sortable, copy as TSV (siap paste ke Word/Excel), pembulatan diatur global (default 3 desimal, titik desimal,
  p tampil `0.000` seperti SmartPLS; ADR-021). Tabel berbentuk list punya tombol "Tampilan matriks" seperti SmartPLS.
- Heatmap untuk HTMT, Fornell-Larcker, dan matriks korelasi.
- Chart: histogram bootstrap, simple slope, IPMA map, PLSpredict error.
- Mode **"Bab IV"**: narasi otomatis yang bisa diedit di tempat (lihat 08).

## Perbandingan (compare)
- Model A vs B (misalnya sebelum dan sesudah hapus indikator).
- PLS vs CB-SEM pada model yang sama.

## Aksesibilitas & kenyamanan
- Dark mode, font scaling, shortcut keyboard, autosave setiap 2 menit, recovery saat crash.
- Contoh proyek bawaan (dataset tutorial) dan tur interaktif saat pertama kali dibuka.

## Fitur khusus tim (ADR-010)
- **Profil standar tim**: setting default analisis, profil threshold interpretasi, dan template laporan (logo/identitas tim,
  gaya tabel) disimpan sebagai file `team-profile.zip` yang bisa diimpor oleh setiap anggota.
- **Folder proyek bersama** (ADR-025): recent projects bisa menunjuk ke NAS/SMB (direkomendasikan). Lock file hanya informatif
  ("sedang dibuka oleh …"). Perlindungan sebenarnya adalah pengecekan `revision` saat save: bila file berubah sejak dibuka,
  user memilih "Simpan sebagai salinan" atau "Timpa". Folder sync cloud (Google Drive/OneDrive/Dropbox) memunculkan peringatan sekali.
- **Panel "Info analisis"** di setiap hasil: versi app, versi R, versi paket, setting, dan seed. Berguna untuk reviewer.
- **Console R** (v1.5, ADR-026): untuk anggota yang mahir R, dengan dataset aktif otomatis tersedia sebagai `data` di sesi R.
- **Glosarium** istilah SmartPLS/AMOS ↔ penjelasan Indonesia (lihat 16), bisa dibuka dari tooltip setiap judul tabel.
