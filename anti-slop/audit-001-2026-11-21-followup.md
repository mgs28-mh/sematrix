# Tindak lanjut audit antislop 001 (2026-11-21)

Disetujui: semua nomor (1-20). Semua perubahan masih di working tree, belum di-commit.

## Perbaikan per nomor

| # | Status | Yang diubah |
|---|---|---|
| 1 | Selesai | Smoke kini mengganti tema aplikasi lewat `window.__sematrixTheme` dan gagal bila `data-theme` tidak berubah (`main/index.ts`, `captureViews`). Screenshot `ui-light-*` sekarang benar-benar terang. Title bar native dan latar jendela ikut tema aplikasi (`nativeTheme.themeSource` diatur dari `menu:state`). Kanvas React Flow memakai tema aplikasi, bukan tema OS (`colorMode`). Grafik Hasil (`ResultCharts.tsx`) yang sebelumnya memakai hex tetap (teks `#3c4043`, tidak terbaca di mode gelap) kini memakai token. |
| 2 | Selesai | Baris pembuka naskah menjadi "[Draf otomatis: wajib ditinjau…]" dan "[Automated draft: must be reviewed…]". |
| 3 | Selesai | Sel kosong di tabel Data menampilkan "kosong"/"empty" (i18n, miring, abu). Tooltip temuan memakai titik dua. |
| 4 | Selesai | Kerapatan diatur oleh token `--density-*` (tinggi kontrol 26 ke 22 px, tinggi bar, padding blok, baris, sel tabel, ukuran teks 13 ke 12 px). Celah 6px antar panel dihapus. |
| 5 | Selesai | Komponen `Splitter`: `tabIndex=0`, `aria-label`, `aria-valuenow/min/max`, tombol panah 16px, Shift+panah 48px, Home/End, serta gaya fokus. |
| 6 | Selesai | Dialog konflik memakai `AppDialog` (MUI Dialog): fokus terjebak di dialog, Escape = Batal, fokus kembali ke pemicu, ada `aria-labelledby`/`aria-describedby`. |
| 7 | Selesai | Tooltip dan `aria-label` yang ditulis langsung ikut hilang bersama tombolnya (pindah ke menu, lihat #20). Label menu, splitter, sel kosong, dan placeholder MGA kini lewat i18n (id dan en). |
| 8 | Selesai | Token baru `--rule-strong` (terang `#7f8a9a`, gelap `#6b778a`) untuk batas input, select, tombol, dan pemilih kolom. Kontras 3,23-3,50:1 (terang) dan 3,22-4,03:1 (gelap), dicek dengan `contrast-check.py`. |
| 9 | Selesai | Titik di kanvas hanya muncul saat snap grid aktif, dengan jarak 16px yang sama dengan grid snap (sebelumnya 22px, tidak cocok). |
| 10 | Selesai | Biru (`--pen`) kini hanya untuk aksi utama, nilai signifikan, seleksi, dan fokus. Tab aktif, tool aktif, tabel terpilih, dan tautan "Pilih semua" memakai tinta + tebal/garis. Chip tipe kolom menjadi netral. Status lulus (✓, chip SmartPLS, titik mesin, "Model siap dihitung") memakai hijau `--pass`. Konstruk digambar dengan tinta. |
| 11 | Selesai | Ikon kerapatan (mirip hamburger) dan ikon tema/diagnostik dihapus dari topbar. Alasan memilih set Material Rounded ditulis di kepala `Icons.tsx`. Lima ikon yang tidak terpakai beserta importnya dihapus. |
| 12 | Selesai | Bayangan dan radius panel dihapus. `--shadow-lift` hanya dipakai menu Hitung, dialog, dan halaman Bab IV. |
| 13 | Selesai | Di bawah setiap tabel Hasil ada "Pemeriksaan kriteria tabel ini" (baris, nilai, hasil, ambang, sumber dari `interpret.evaluate`, tanpa perhitungan di UI) dan "Langkah berikutnya: Buka draf Bab IV". |
| 14 | Sebagian | Bab IV kini berupa halaman selebar A4 (794px) di atas meja, dengan margin halaman, Literata 15px, dan bayangan halaman. Angka yang bisa dilacak ke tabel (Tahap 4 docs/19) belum dikerjakan karena butuh perubahan engine (`narrative/generator.py`, skema RPC, ADR baru). |
| 15 | Selesai | Hitung hanya terisi penuh di Data dan Model, setelah data dimuat. Sebelum ada data, yang utama "Buka data". Di Bab IV, hanya Ekspor DOCX yang terisi. |
| 16 | Selesai | Warna tidak diubah karena merupakan palet prototipe Tahap 0 yang disetujui pemilik. Nama token diselaraskan dengan kosakata docs/19 (`desk`, `paper`, `ink`, `graphite`, `pen`, `stamp`, `pass`). Alasan setiap token dan hasil cek kontrasnya ditulis di kepala `styles.css`. Penyimpangan dari §3.1 dicatat di docs/19. Komentar "Bento" dan klaim "WCAG AA verified" dihapus. |
| 17 | Selesai | Skala `--fs-xs/sm/md/lg/xl` = 11/12/13/15/20 px. Tidak ada lagi `font-size` angka di `styles.css`. |
| 18 | Selesai | Menu File: Buka proyek, Simpan (Ctrl+S), Simpan sebagai (Ctrl+Shift+S), Buka data, Keluar. View: Tema, Kerapatan, Bahasa antarmuka (radio), zoom. Help: Paket diagnostik, Tentang SEMatrix (membuka dialog yang sama dengan isi lengkap). Label item mengikuti bahasa antarmuka. Nama menu tingkat atas tetap File/Edit/View/Help sesuai permintaan pemilik. |
| 19 | Selesai | Satu shell dialog (`components/AppDialog.tsx`) untuk Tentang, Diagnostik, Pemulihan, dan Konflik. Gaya `.modal-*` dan `.diag-dialog` dihapus. Tema MUI tidak lagi memuat hex. Hex di `main/index.ts` dikumpulkan di `BENCH` dengan catatan bahwa nilainya cermin `--desk`. |
| 20 | Selesai | Topbar tinggal: merek, buka/simpan, file, ganti data, empat tab, Hitung (16 kontrol menjadi 10). |

## Verifikasi
- `npm run check`: typecheck, oxlint 0 peringatan, prettier, 32 Vitest lulus.
- `pytest orchestrator/tests`: 116 lulus.
- `SEMATRIX_SMOKE_SHOTS=1 npm run smoke`: `ok: true`. 16 screenshot di `.cache\smoke\`. Mode terang dan gelap diperiksa di Data, Model, Hasil, dan Bab IV pada 1366 px.
- **Belum diuji dengan klik sungguhan (hanya lewat pembacaan kode):** item menu native (smoke tidak bisa mengklik menu OS), tombol panah pada splitter, Escape pada dialog, mode Padat, dan halaman Bab IV saat mode Padat. Sebaiknya dicoba sekali lewat `npm run dev` sebelum commit.

## Tambahan: palet "Tinta & Kertas" (disetujui pemilik setelah laporan ini)
Token di `styles.css` dan `BENCH` di `main/index.ts` diganti ke palet docs/19 §3.1, dengan penyesuaian kecil agar semua
pasangan lolos: pen `#2348A8` (8,19:1 di kertas), ink `#1B2430`, graphite `#5B6573`, desk `#EEF1F4`, pass `#2A7349`
(5,11:1 di latarnya), amber `#8A6100`, `--rule-strong` `#7A8492` (terang) dan `#717C8A` (gelap; `#66717F` ditolak
karena hanya 2,83:1 di `rail-2`). `npm run check` dan smoke (`ok: true`) lulus lagi, dan screenshot kedua tema sudah dicek.

## Di luar cakupan, untuk dicatat
- Bab IV yang angkanya bisa dilacak (#14, Tahap 4) membutuhkan perubahan engine dan ADR baru.
- Ekspor diagram SVG/PNG (`lib/exportDiagram.ts`) masih memakai palet lama (teal/indigo). Ini berkas cetak dengan latar putih tetap, jadi tidak rusak, tapi belum seragam dengan palet layar.
- Usulan ADR-042 untuk keputusan UI final (docs/17) belum ditulis.
