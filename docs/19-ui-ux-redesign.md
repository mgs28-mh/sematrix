# 19 — Rencana redesign UI/UX

Status (2026-11-22): **Tahap 0 sampai 4 selesai** (ADR-042/043/046): fondasi, langkah berstatus, panel yang bisa dilipat, kartu skor, dan Bab IV sebagai halaman dengan tabel APA. Belum: batang CI di dalam sel (sekarang grafik di bawah tabel), rich text saat menyunting, palet perintah (Ctrl+K).

## 1. Diagnosis: kenapa terasa generik
Dari screenshot audit (`SEMATRIX_SMOKE_SHOTS=1 npm run smoke`, `.cache\smoke\ui-*.png`):

| Ciri | Di mana | Kenapa bermasalah |
|---|---|---|
| Label HURUF KAPITAL berjarak di atas setiap blok | DATA, INDIKATOR, MODEL, HIPOTESIS, PENGATURAN NARASI, RINGKASAN EVALUASI, REVERSE CODE | Ciri template paling umum; label tidak menambah informasi karena isinya sudah jelas |
| Teks meta disambung titik tengah | "Bootstrapping · sumber SEMatrix", "4 konstruk · 5 jalur", "R 4.4.3 · seminr 2.6.0" | Pola template; informasinya bisa ditata sebagai fakta yang terbaca |
| Semua tombol bergaya sama (bingkai tipis abu) | toolbar kanvas, header, panel | Tidak ada hierarki: aksi utama (Hitung, Ekspor DOCX) setara dengan aksi kecil |
| Tiga kolom rail di setiap layar | Data, Model, Hasil, Bab IV | Tata letak sama untuk tugas yang berbeda; layar terasa seperti satu template diulang |
| Bab IV berupa textarea polos | Bab IV | Hasil akhir yang paling penting bagi pengguna (naskah skripsi) justru tampil paling mentah |
| Ruang kosong besar tanpa fungsi | di bawah tabel Hasil, kanvas | Tidak ada ringkasan atau langkah berikutnya |
| Aksen teal + latar abu kehijauan tanpa peran | seluruh aplikasi | Warna tidak membawa makna (signifikan, perlu perhatian, aksi) |
| Kanvas bergaya bawaan React Flow | Model | Terlihat seperti demo pustaka, bukan diagram jurnal |

## 2. Subjek, pengguna, tugas utama
- **Subjek:** analisis SEM untuk penelitian kuantitatif, dengan konvensi visual yang sudah mapan: oval = konstruk laten,
  persegi = indikator, panah = jalur, angka di garis.
- **Pengguna:** mahasiswa S1–S3 dan dosen di Indonesia yang menulis skripsi, tesis, atau artikel. Mereka bukan statistikawan.
  Yang mereka cari adalah "apakah model saya lolos, dan apa yang saya tulis di Bab IV".
- **Tugas utama:** dari data kuesioner sampai **Bab IV yang bisa dipertanggungjawabkan**, setiap angka di naskah bisa dilacak
  ke tabel dan settingnya.

## 3. Arah desain: "naskah yang bisa dilacak"
Satu tempat untuk berani, sisanya tenang:

**Elemen yang diingat:** Bab IV tampil sebagai **halaman naskah A4** (bukan textarea). Setiap angka di naskah adalah tautan:
diklik → tabel dan sel asalnya menyala, dan tooltip menampilkan setting (bootstrap 5000, seed 1234, dua sisi). Ini yang
membedakan SEMatrix dari SmartPLS: pengguna melihat naskahnya, bukan hanya tabel.

**Sisanya tenang dan rapi:** antarmuka kerja yang padat seperti alat profesional (mis. aplikasi analisis data desktop), tanpa
dekorasi.

### 3.1 Warna (token usulan)
> **Yang terpasang (2026-11-21):** palet "Tinta & Kertas" dari tabel di bawah, dipilih pemilik proyek menggantikan
> "Kobalt & Slate" prototipe Tahap 0 (yang ternyata palet bawaan Tailwind). Nilai disesuaikan sedikit agar lolos AA: Tinta
> `#1B2430`, Meja `#EEF1F4`, Biru pulpen `#2348A8`, Grafit `#5B6573`, Stempel `#B4232C`, lulus `#2A7349`. Nama token: `--desk`, `--paper`, `--ink`, `--graphite`, `--pen`, `--stamp`, ditambah `--pass` (kriteria terpenuhi) dan
> `--rule-strong` (batas kontrol, minimal 3:1). Nilai hex dan alasan tiap token ada di kepala `app/src/renderer/styles.css`.
> Tipografi yang terpasang: Segoe UI Variable (antarmuka, tabel; sejak 2026-11-27, sebelumnya IBM Plex Sans) + Literata
> (diagram, naskah), skala 11/12/13/15/20 px.
> Tema, kerapatan, dan bahasa antarmuka pindah ke menu native **View**; diagnostik dan Tentang ke menu **Help**.
>
> **Pembaruan 2026-11-27 (rasa aplikasi Windows):** tiga lapisan permukaan, yaitu `--desk` (header dan status bar,
> terang `#ECEEF1`, gelap `#13161B`), `--rail` (panel, `#F6F7F9` / `#191D23`), dan `--paper` (kanvas, tabel, naskah)
> yang tetap putih. Title bar dan menu bar tetap native Windows (File, Edit, View, …) seperti SmartPLS, atas pilihan
> pemilik proyek; header gabungan bergaya `titleBarOverlay` sempat dicoba lalu dibatalkan karena menu jadi tersembunyi.
> Tombol header dan toolbar kanvas tidak bergaris sampai di-hover, alat terpilih tampil sebagai segmen terangkat, dan
> tautan tidak bergaris bawah. Mica tidak dipakai: efek itu butuh latar halaman transparan di seluruh aplikasi dan tidak
> ada di Windows 10 (ADR-011). Font antarmuka kembali ke Segoe UI Variable agar sama dengan title bar, menu, dan dialog
> Windows (Segoe UI di Windows 10); Literata tetap untuk diagram dan naskah karena itu ciri SEMatrix. File Plex dihapus.
> Diagram model: satu warna per konstruk (`lib/palette.ts`, OKLCH dengan kecerahan sama) dan label variabel
> (`ConstructSpec.label`), keduanya diatur dari menu **Tampilan** di toolbar kanvas. Gambar ekspor tetap hitam-putih.

| Nama | Hex | Peran |
|---|---|---|
| Kertas | `#FFFFFF` | halaman naskah, tabel, kanvas |
| Meja | `#EEF1F4` | latar aplikasi di sekitar kertas (abu kebiruan dingin, bukan krem) |
| Tinta | `#1B2430` | teks utama |
| Biru pulpen | `#2348A8` | aksi utama, jalur signifikan, tautan angka di naskah |
| Grafit | `#6B7480` | teks sekunder, jalur tidak signifikan |
| Stempel | `#B4232C` | hanya untuk kegagalan kriteria kualitas |

Kuning peringatan dan hijau lulus tetap ada, tetapi hanya pada badge kriteria kualitas. Mode gelap memakai kertas abu gelap
(`#1E232A`) di atas meja `#14181D`, dengan biru pulpen dicerahkan (`#7D9BF0`).

### 3.2 Tipografi
- **Antarmuka:** Segoe UI Variable (bawaan Windows, offline). Dipakai dengan skala yang jelas: 12 / 13 / 15 / 20 px, bobot 400
  dan 600 saja, angka tabular di tabel.
- **Naskah, tabel hasil, dan diagram:** Source Serif 4 (OFL, dibundel sebagai woff2) menggantikan Cambria, karena lebih
  terbaca di layar dan punya angka tabular.
- Tidak ada label kapital berjarak; judul blok memakai sentence case dengan bobot 600. Tidak ada monospace kecuali blok kode R.

### 3.3 Tata letak per layar
Alur kerjanya memang berurutan, jadi header memakai **langkah bernomor** (bukan tab biasa), dengan status per langkah:

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ SEMatrix   corp_rep.csv (344)   ① Data ✓ ─ ② Model ✓ ─ ③ Hitung ● ─ ④ Hasil ─ ⑤ Bab IV  [Hitung ▸] │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

**Model:** kanvas memenuhi layar. Daftar indikator jadi panel yang bisa diciutkan, inspector muncul sebagai panel samping
hanya saat ada yang dipilih, dan toolbar mengapung di kanvas.

```
┌ indikator ┐ ┌───────────────────────── kanvas ─────────────────────────┐
│ cari…     │ │  [Pilih][Jalur] [+][⊞][⇄]  [↶][↷]   [SVG][PNG]          │
│ ☐ comp_1  │ │                                                          │
│ ☐ comp_2  │ │      ( COMP )──0,162*──▶( CUSA )──0,504*──▶( CUSL )      │
│ …         │ │      ( LIKE )──0,424*──▶                                  │
└───────────┘ └──────────────────────────────────────────── [inspector ▸] ┘
```

**Hasil:** dibuka dengan **kartu skor model pengukuran** (matriks konstruk × kriteria: loading, α, rho_c, AVE, HTMT, dengan
✓/⚠/✗), lalu daftar tabel. Tabel memiliki header lengket, CI ditampilkan sebagai batang kecil di dalam sel, dan baris
non-signifikan memakai warna grafit.

```
┌ tabel ───────────┐ ┌ Ringkasan model pengukuran ─────────────────────────────┐
│ Ringkasan        │ │           loading  α     rho_c  AVE   HTMT             │
│ Path coefficients│ │ COMP      ✓       ✓     ✓      ✓     ✓                │
│ Outer loadings   │ │ LIKE      ✓       ✓     ✓      ✓     ✓                │
│ …                │ │ QUAL      formatif: outer weight, VIF ✓                 │
└──────────────────┘ └─────────────────────────────────────────────────────────┘
```

**Bab IV:** halaman A4 di tengah meja; pengaturan bahasa/APA di bilah atas; panel kanan "Asal angka" menampilkan tabel dan
setting dari angka yang sedang diklik. Teks bisa disunting langsung di halaman (rich text), dan tabel APA tampil di
tempatnya seperti di DOCX.

```
┌ Bab IV ────────────────────────────────────────────────────────────── [Ekspor DOCX] ┐
│        ┌────────────── halaman A4 ──────────────┐   ┌ Asal angka ───────────────┐  │
│        │ 4.2 Evaluasi Model Pengukuran          │   │ 0,708 → Outer loadings     │  │
│        │ … outer loading ≥ 0,708 (Hair et al.,  │   │ pls.run, path weighting    │  │
│        │ 2022) …  [Tabel 4.3 APA]               │   │ seminr 2.6.0               │  │
│        └────────────────────────────────────────┘   └───────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

**Data:** tabel penuh. Kolom dengan missing diberi penanda di header, dan transformasi dibuka sebagai panel di samping hanya
saat dibutuhkan.

### 3.4 Prinsip
1. **Hierarki aksi:** satu tombol utama per layar (Hitung, Ekspor DOCX); sisanya sekunder atau ikon dengan tooltip.
2. **Warna bermakna:** biru = aksi/signifikan, grafit = tidak signifikan/sekunder, merah = gagal kriteria. Tidak ada warna
   dekoratif.
3. **Gerak hanya sebagai jawaban:** satu momen saja, yaitu saat perhitungan selesai angka muncul di diagram. Tidak ada animasi
   masuk di setiap panel.
4. **Kosong = ajakan bertindak:** layar kosong menawarkan "Buka contoh proyek" dan langkah berikutnya, bukan sekadar
   "Belum ada hasil".
5. **Bahasa pengguna:** "Data hilang: diganti rata-rata (11 sel)", bukan "missing: mean_replacement".
6. **Dasar kualitas:** fokus keyboard terlihat, kontras AA, ukuran 1366×768 sebagai acuan minimum, mode padat/longgar.

## 4. Urutan kerja yang diusulkan
| Tahap | Isi | Perkiraan |
|---|---|---|
| 0. Prototipe | Mockup statis 3 layar kunci (Model, Hasil, Bab IV) dalam 2 alternatif arah; diuji ke 2–3 anggota tim | 3–4 hari |
| 1. Fondasi | Token warna/tipe/spasi/radius di `styles.css`, komponen tombol (utama/sekunder/ikon), hapus label kapital dan meta bertitik, bundel Source Serif 4 | 3–4 hari |
| 2. Kerangka | Header langkah bernomor, panel bisa diciutkan, inspector kontekstual, toolbar kanvas mengapung | 4–5 hari |
| 3. Hasil | Kartu skor model pengukuran, header tabel lengket, CI sebagai batang di sel | 3–4 hari |
| 4. Bab IV | Halaman A4 dengan rich text, tabel APA di tempatnya, angka yang bisa dilacak ke tabel (butuh narasi menyertakan referensi sel) | 6–8 hari |
| 5. Poles | Empty state + contoh proyek, palet perintah (Ctrl+K), mode padat, uji keyboard dan kontras | 3 hari |

Catatan teknis:
- Angka yang bisa dilacak membutuhkan narasi yang menyertakan referensi sumber per angka (tabel, baris, kolom). Ini perubahan
  di `narrative/generator.py` dan template (keluaran terstruktur, bukan hanya teks).
- Font dibundel lokal (prinsip offline); lisensi OFL dicatat di About.
- Smoke screenshot (`SEMATRIX_SMOKE_SHOTS=1`) dipakai sebagai pembanding sebelum/sesudah setiap tahap.

## 5. Cara kerja untuk agen (baca sebelum menyentuh UI)
Bagian ini untuk agen AI atau developer yang melanjutkan redesign. Aturan umum ada di CLAUDE.md dan docs/17. Yang di bawah
khusus untuk pekerjaan UI.

### 5.1 Peta file UI
| Bagian | File |
|---|---|
| Token warna, font, semua gaya | `app/src/renderer/styles.css` (variabel di `:root` dan blok `prefers-color-scheme: dark`) |
| Kerangka (header, status bar, dialog konflik) | `app/src/renderer/App.tsx` |
| Layar | `features/DataView.tsx`, `TransformPanel.tsx`, `Canvas.tsx`, `IndicatorTray.tsx`, `Inspector.tsx`, `ResultView.tsx`, `NarrativeView.tsx`, `RunMenu.tsx` |
| Ikon | `components/Icons.tsx` (SVG inline; logo = `IconBrandMark`, sama dengan `scripts/make-icon.py`) |
| Teks | `i18n/id.json`, `i18n/en.json` (kunci harus sama; `i18n.test.ts` memeriksanya) |
| Format angka di layar | `lib/format.ts` saja (ADR-021) |
| Label & susunan tabel hasil | `lib/tables.ts` |
| State | `store.ts` (Zustand) |

### 5.2 Aturan yang tidak boleh dilanggar saat redesign
1. **UI tidak menghitung statistik** (prinsip 10). Kartu skor, ringkasan, dan penanda hanya membaca hasil `interpret.evaluate`
   dan tabel Result. Bila butuh angka baru, tambahkan di engine (Python/R) beserta tes dan katalog tabel.
2. **Offline:** font dibundel sebagai file lokal (woff2 di `app/src/renderer/assets/fonts/`), tidak boleh memuat dari CDN.
   CSP di `app/src/main/index.ts` melarang sumber luar. Catat lisensi font (OFL) di dialog About.
3. **Angka hanya lewat `lib/format.ts`** (layar) dan `sematrix/export/format.py` (narasi/DOCX). Narasi Indonesia memakai koma
   desimal (ADR-041); jangan memformat angka di komponen.
4. **Semua teks lewat i18n**, ID dan EN sekaligus.
5. **Jangan mengubah nama tabel, kolom, atau istilah SmartPLS** di tabel hasil (ADR-012/030); yang boleh diubah adalah
   tampilannya.
6. **Kriteria kualitas vs deskriptif:** p, f², R², Q² ditandai `descriptive` oleh engine dan tidak boleh tampil sebagai
   kegagalan (ADR-041).
7. **Ukuran acuan minimum 1366×768**; kolom P values dan CI harus terlihat tanpa scroll samping.
8. Hindari ciri template yang didiagnosis di §1 (label kapital berjarak, meta dengan titik tengah, kartu seragam berbayang,
   animasi masuk di setiap panel).

### 5.3 Langkah kerja per tahap
1. **Ambil screenshot "sebelum":**
   ```powershell
   . .\scripts\dev-env.ps1; cd app; $env:SEMATRIX_SMOKE_SHOTS='1'; npm run smoke
   ```
   Hasilnya `.cache\smoke\ui-{light,dark}-{1600,1366}-{data,model,results,narrative}.png` (16 file). Simpan salinan untuk
   pembanding.
2. **Tahap 0 (prototipe) dulu, tanpa mengubah aplikasi.** Buat mockup statis 3 layar (Model, Hasil, Bab IV) dengan data
   contoh Corporate Reputation (`examples/corporate-reputation.semproj`, angka asli dari Hair et al.). Tunjukkan ke pemilik
   proyek dan tunggu persetujuan arah sebelum lanjut ke tahap 1.
3. **Per tahap berikutnya:** ubah kode → `npm run check` → smoke dengan screenshot → bandingkan sebelum/sesudah → laporkan ke
   pemilik proyek dengan screenshot. Satu tahap = satu commit (commit hanya bila diminta).
4. **Tahap 4 (Bab IV yang bisa dilacak) menyentuh engine:** generator narasi harus mengembalikan potongan teks terstruktur
   (teks + referensi `{result_id, table, row, column}` per angka) selain teks biasa. Ubah skema `NarrativeResult` di
   `orchestrator/sematrix/rpc/schemas/types.json`, jalankan `python -m sematrix.rpc.tsgen`, tambah tes di
   `orchestrator/tests/`, dan pastikan ekspor DOCX tetap sama. Catat sebagai ADR baru.
5. **Setelah setiap tahap:** perbarui status di docs/17 §1, centang docs/12, dan bila ada keputusan desain final, tulis ADR
   (nomor berikutnya ada di docs/17 §3).

### 5.4 Cara melihat aplikasi tanpa instal
```powershell
. .\scripts\dev-env.ps1; cd app; npm run dev
```
Hot reload aktif untuk renderer. Data contoh: `validation\datasets\corp_rep.csv` (kode jawaban kosong `-99`) atau buka
`examples\corporate-reputation.semproj`. Ikon aplikasi baru hanya tampil di build installer, bukan di mode dev.

### 5.5 Definisi selesai untuk redesign
- Semua layar memakai token baru; tidak ada warna atau ukuran font yang ditulis langsung di komponen.
- Tidak ada label kapital berjarak dan meta bertitik tengah yang tersisa (`grep` `text-transform: uppercase` dan ` · `).
- Screenshot 16 file sebelum/sesudah dilampirkan ke laporan.
- `npm run check`, unit Python, dan smoke lulus; fokus keyboard terlihat di semua kontrol; kontras teks minimal AA.
- Panduan pengguna (docs/18) diperbarui bila nama tombol atau letak fitur berubah.
