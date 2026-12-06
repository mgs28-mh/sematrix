# 18 — Panduan Singkat SEMatrix (untuk anggota tim)

Panduan ini untuk anggota tim yang memakai SEMatrix dalam penelitian. Panduan ini tidak membahas cara kerja kode.
Bila ada istilah yang asing, lihat **Glosarium** di akhir dokumen.

## 1. Memasang dan memperbarui
1. Jalankan `SEMatrix-Setup-<versi>.exe` dari folder bersama tim. Pemasangan per pengguna, tanpa hak admin, dan tidak perlu
   memasang R atau Python sendiri karena keduanya sudah dibundel.
2. Windows mungkin menampilkan peringatan **SmartScreen** ("Windows protected your PC"), karena installer belum ditandatangani
   secara digital. Pilih **More info → Run anyway**. Installer resmi hanya diambil dari folder bersama tim.
3. Isi **Folder pembaruan** di **File > Profil tim** dengan folder rilis tim. Bila ada versi baru, muncul pemberitahuan
   dengan tombol **Buka installer**. SEMatrix mencocokkan SHA-256 dan menanyakan pekerjaan yang belum disimpan sebelum
   membukanya. Pasang versi baru di atas versi lama; proyek Anda tidak terhapus.
4. File `.smtr` bisa dibuka langsung dengan klik ganda di Explorer. Proyek lama dari SEMora (`.semproj`) juga tetap bisa dibuka.

**Di Mac** (Apple Silicon atau Intel):
1. Ambil `.dmg` yang sesuai: `SEMatrix-<versi>-arm64.dmg` untuk Mac M1/M2/M3/M4, `SEMatrix-<versi>-x64.dmg` untuk Mac Intel
   (menu Apple → About This Mac: "Chip Apple" atau "Processor Intel").
2. Buka `.dmg`, lalu seret **SEMatrix** ke folder **Applications**.
3. Saat pertama dibuka, macOS menolak karena SEMatrix belum dinotarisasi Apple. Buka **System Settings → Privacy &
   Security**, gulir ke bawah, lalu pilih **Open Anyway** untuk SEMatrix. Ulangi sekali setiap memasang versi baru.
   Hanya lakukan ini untuk `.dmg` dari folder rilis resmi.
4. Pembaruan: tombol **Buka installer** membuka `.dmg` versi baru. Seret lagi ke Applications dan pilih **Replace**.
5. Proyek, autosave, dan profil tim tersimpan di `~/Library/Application Support/SEMatrix`. Log ada di `~/Library/Logs/SEMatrix`.

## 2. Alur kerja PLS-SEM (contoh: Corporate Reputation)
Contoh proyek siap pakai ada di layar Mulai, **Buka contoh Corporate Reputation** (data Hair et al., 2022, n = 344, model lengkap, sudah
dihitung dengan PLS Algorithm dan Bootstrapping 5000). Contoh dibuka sebagai salinan, jadi aman diubah. Langkah di bawah membuatnya
dari awal dengan `validation/datasets/corp_rep.csv`.

### 2.1 Data
1. **Buka data** (CSV, TXT, XLSX, atau SAV; file .xls disimpan ulang dulu sebagai .xlsx). Untuk Excel, pilih **Sheet** dan **Baris header**. Label nilai SPSS ikut
   terbaca.
   Setelah file dibuka muncul **Periksa kolom**: lima baris pertama, usulan tipe, dan peran tiap kolom (Indikator, Profil
   responden, Kelompok, Abaikan). Betulkan yang keliru, lalu **Simpan peran kolom**. Dialog ini bisa dibuka lagi dari tab Data.
2. Di tab **Data**, isi **Kode untuk jawaban kosong** bila data memakai kode seperti `-99`, lalu klik **Baca ulang**. Kolom dengan sel kosong ditandai di judulnya. Kartu ringkasan
   menunjukkan jumlah responden, kolom, dan sel kosong.
3. Tab **Data** menyediakan:
   - **Statistik deskriptif** (untuk indikator di model; tanpa model, semua kolom angka): rata-rata, SD, skewness, kurtosis, uji normalitas, dan ringkasan missing.
   - **Kolom demografi (gambaran responden)**: tabel frekuensi untuk Bab IV.
   - **Transformasi data**: *Reverse code* untuk item negatif dan *Skor gabungan* (rata-rata/jumlah). Setiap langkah bisa
     dibatalkan, juga setelah proyek dibuka ulang.
   - **Pilih kasus (filter)**: pakai hanya responden yang memenuhi syarat, misalnya `gender = P` atau `usia ≥ 20`.
     Beberapa syarat bisa digabung dengan DAN atau ATAU. Sel kosong tidak memenuhi perbandingan apa pun (juga `≠`); pakai
     syarat *kosong* atau *terisi* untuk memilihnya. Jumlah responden di atas tabel menjadi "N dari M responden
     (difilter)". Hasil analisis sebelumnya menjadi usang dan perlu dijalankan ulang. Untuk membandingkan grup dalam satu
     analisis, pakai MGA, bukan filter.
4. Missing value pada PLS ditangani dengan *mean replacement*, sama dengan default SmartPLS. Banyaknya sel yang diganti
   tercatat di panel **Perhitungan ini**.

### 2.2 Model
1. **Kelompokkan** membuat konstruk otomatis dari awalan nama indikator (`comp_1`, `comp_2`, … → COMP). Anda juga bisa
   menyeret indikator ke kanvas secara manual.
2. Pilih alat **Jalur**, lalu tarik dari konstruk penyebab ke konstruk akibat, atau isi **Tambah jalur** di panel Model. **Rapikan** menata letak kanvas.
3. Klik sebuah konstruk untuk mengatur **Jenis pengukuran**: Reflektif, Formatif, atau Satu indikator. Untuk contoh ini,
   QUAL/PERF/CSOR/ATTR formatif, CUSA satu indikator, dan sisanya reflektif.
4. Panel **Model** di kanan memberi tahu bila model belum lengkap (konstruk tanpa jalur, siklus, indikator dobel, dan
   sebagainya). Hitung baru bisa dijalankan setelah muncul **Model siap dihitung**.
5. **Hipotesis** dibuat lewat **Buat dari jalur dan moderasi**. Arah (positif/negatif) bisa diubah per hipotesis.
   Hipotesis mediasi ditambah lewat **Tambah hipotesis mediasi**.
6. Daftar **Indikator** di kiri menampilkan yang **Belum dipakai** (bisa diseret ke kanvas). Pilih **Semua** untuk melihat
   juga indikator yang sudah dipakai; klik nama konstruk di sebelahnya untuk memilih konstruk itu di kanvas.
7. **Ratakan:** pilih dua konstruk atau lebih (Ctrl+klik, atau Shift+seret kotak), lalu pilih rata kiri/tengah/kanan,
   atas/tengah/bawah, atau jarak sama (minimal tiga konstruk). **Urungkan (Ctrl+Z)** mengembalikan posisi.
8. **Zoom diagram:** Ctrl+plus, Ctrl+minus, dan Ctrl+0 (pas ke jendela), atau menu **View > Diagram**.
   **View > Ukuran antarmuka** memperbesar seluruh tampilan aplikasi.
9. **Varian model:** di panel kanan (saat tidak ada yang dipilih), **Duplikat varian** membuat salinan model untuk dicoba,
   misalnya tanpa satu jalur. Pilih varian yang dikerjakan dari daftar di panel yang sama. Setiap varian punya hasil
   sendiri: angka di kanvas, draf Bab IV (termasuk suntingan Anda), dan ekspor DOCX/XLSX mengikuti varian yang sedang
   dikerjakan. Tab Hasil menampilkan semua perhitungan dengan nama variannya.

### 2.3 Menghitung
Tombol **Hitung** (kanan atas) membuka dialog. Pilih analisis di kiri, atur settingnya di kanan, lalu klik **Hitung**.
Analisis yang belum bisa dijalankan diberi keterangan sebabnya.

Bila model atau data berubah, hasil lama ditandai **usang**: angkanya hilang dari kanvas dan tidak dipakai Bab IV.
Hitung ulang. Proyek dari SEMatrix 0.1.0 juga perlu dihitung ulang satu kali.

**Hasil dari build 0.2.0 sebelum perbaikan ADR-055 yang jangan dipakai:** Redundancy analysis (semua), CB Invariance,
CB Compare, serta CB-SEM dengan MLR, moderasi, atau konstruk orde dua. SEMatrix menandainya usang. Periksa juga laporan
yang sudah telanjur ditulis dari hasil itu.

| Pilihan | Untuk apa | Catatan |
|---|---|---|
| PLS Algorithm | loading, weight, koefisien jalur, R², f², reliabilitas, validitas, HTMT, VIF, model fit | selalu dijalankan pertama |
| Bootstrapping | signifikansi (t, p, interval kepercayaan), pengujian hipotesis | default 5000 subsample, seed 1234, dua sisi, α 0,05; BCa lebih lama |
| PLSpredict | daya prediksi (Q²predict, RMSE, MAE) | 10 fold × 10 repetisi |
| PLSc / PLSc Bootstrapping | Consistent PLS untuk konstruk reflektif | |
| MGA (MICOM) | perbandingan antar kelompok | pilih **Variabel grup**, lalu centang kelompoknya |
| Redundancy analysis | validitas konvergen konstruk formatif | pilih konstruk formatif dan item global |
| CVPAT | membandingkan dua model | butuh minimal dua varian model |
| CB-SEM (lavaan) | CFA/SEM berbasis kovarians | lihat §3 |

Perhitungan bisa dibatalkan, dan perkiraan sisa waktu ditampilkan. Seed yang sama selalu memberi angka yang sama di laptop
mana pun (teruji identik lintas 1–3 core).

### 2.4 Membaca hasil
- **Ringkasan model** adalah halaman pertama tab Hasil: satu kalimat putusan, kartu skor per konstruk, dan daftar yang
  perlu diperiksa. Klik angka untuk membuka tabelnya.
- **Bandingkan dua hasil** menyandingkan dua perhitungan (model A dan B, atau PLS dan CB-SEM). Selisih di atas 0,10 ditandai.
- Tab **Hasil** menampilkan tabel dengan nama dan susunan ala SmartPLS 4. Sel diberi badge ✓ / ⚠ / ✗ menurut aturan
  Hair et al. (2022); arahkan kursor ke badge untuk melihat ambang dan sumbernya. Kriteria reflektif (loading, reliabilitas,
  AVE, HTMT) hanya dinilai pada konstruk reflektif. p, f², R², dan Q² tidak diberi tanda lulus/gagal: itu temuan,
  bukan kriteria. Tombol **Perhitungan ini** membuka panel setting dan versi.
- **Salin TSV** menyalin tabel ke Excel. **Ekspor XLSX** menyimpan semua tabel.
- **Rekomendasi** memberi saran perbaikan: simulasi menghapus indikator dengan loading < 0,708, pasangan konstruk dengan
  HTMT tinggi beserta cross-loading tertingginya, dan kecukupan sampel (Kock & Hadaya, 2018).
- Setiap tabel diberi status verifikasi:
  - **Metode tervalidasi pada data acuan**: metodenya cocok dengan angka SmartPLS 4 yang tercetak untuk data Corporate
    Reputation. Ini bukan jaminan angka pada data Anda identik dengan SmartPLS.
  - **paket R**: dihitung paket R yang sama, tetapi belum ada pembanding SmartPLS tercetak.
- Panel **Perhitungan ini** mencatat setting, seed, versi R, dan versi paket. Cantumkan informasi ini di metode penelitian.
- **Kode R (seminr, hanya-baca)** berisi kode yang menghasilkan angka yang sama untuk PLS, Bootstrapping, dan PLSpredict.
  Ganti `data_file` dengan lokasi file data. Untuk CB-SEM tampil sintaks lavaan.

### 2.5 Bab IV dan ekspor
- **Baca** menampilkan naskah sebagai halaman. Angka yang bergaris bawah bisa diklik: panel **Asal angka** di kanan
  menunjukkan tabel, baris, kolom, dan perhitungan asalnya, dan **Buka di tab Hasil** membuka sel itu dalam keadaan
  ditandai. **Sunting** untuk mengubah teks. Angka di luar bagian yang disunting tetap bisa dilacak.
  Naskah yang sudah disunting tidak diganti tanpa bertanya, dan suntingan terakhir bisa dikembalikan.
1. Tab **Bab IV** menyusun draf narasi (Indonesia/Inggris) dari hasil yang sudah dihitung. Angka diambil langsung dari hasil,
   bukan diketik ulang.
2. Sunting teks seperlunya, lalu **Ekspor DOCX** atau **Ekspor PDF**. Tabel di DOCX mengikuti APA 7. Naskah Indonesia memakai desimal koma
   (0,708) dan p-value gaya APA (p < 0,001); matikan **Format APA** bila ingin p = 0,000 seperti tabel SmartPLS.
3. **Selalu baca ulang draf.** Narasi adalah titik awal: interpretasi substantif tetap tanggung jawab peneliti.

## 3. CB-SEM (lavaan)
- Gambar model dengan cara yang sama, lalu pilih **CB-SEM (lavaan)**. Tampilan memakai istilah AMOS.
- **Estimator**:
  - **ML**: default, untuk data kontinu yang kurang lebih normal.
  - **MLR**: bila data tidak normal. χ², CFI, TLI, dan RMSEA yang dilaporkan adalah versi robust/scaled.
  - **WLSMV (Ordinal)**: untuk item Likert yang diperlakukan sebagai ordinal (korelasi polikorik).
- Missing value: FIML dipakai otomatis hanya bila ada data kosong. Pada data lengkap hasilnya sama dengan ML biasa (dan AMOS).
- **Bollen-Stine** memberi p-value bootstrap untuk χ² (`pvalue_bollen_stine`). Butuh estimator ML dan data lengkap.
- CB-SEM hanya untuk model reflektif. Konstruk orde dua didukung.
- **Moderasi** di CB-SEM memakai product indicator. Two-stage dan product indicator menjadi double-mean centering,
  orthogonal menjadi residual centering. Moderasi tidak tersedia dengan estimator ordinal, invarians, dan perbandingan model.
- **Masalah yang diketahui:** moderasi CB-SEM yang melibatkan konstruk satu indikator saat ini bisa gagal dengan pesan
  "tidak teridentifikasi". Untuk sementara pakai PLS-SEM untuk model itu.
- **Kovarians error** ditambah di panel Model atau lewat **Bebaskan kovarians** di tabel MI, dan digambar panah lengkung.
  PLS tidak bisa memakainya, jadi buat varian model untuk versi CB-SEM.
- **Sintaks lavaan** di panel Model menggambar model dari sintaks tempelan. Label, nilai tetap, constraint, dan `:=` ditolak.
- **CB Compare (LRT)** hanya menerima dua varian dengan indikator sama dan salah satunya bersarang di yang lain.
- **Invarians parsial:** di dialog CB Invariance, centang loading atau intersep yang dibebaskan.
- GFI dan AGFI memakai rumus AMOS, dan kosong bila FIML atau WLSMV dipakai.
- **Hasil CB-SEM dari SEMatrix 0.1.0 jangan dipakai**: CR, AVE, GFI, HTMT, SE MLR/WLSMV, dan invariance bisa salah.
  Hitung ulang di versi ini.
- **CB Invariance** menguji invarians Configural → Metric → Scalar antar kelompok. Lihat ΔCFI (≤ 0,01 berarti invarian)
  dan uji Δχ².
- Indeks modifikasi (MI) adalah petunjuk, bukan perintah. Ubah model hanya bila ada alasan teoretis.

## 3a. Profil tim, tur, dan glosarium
- **File > Profil tim** mengatur ambang, setting awal, seed, folder pembaruan, dan batas tunggu analisis. **Simpan dan
  ekspor ZIP** untuk membagikannya, **Impor ZIP** untuk memakainya. Ambang yang diubah ditulis di Bab IV atas nama standar tim.
- **Help > Ikuti tur** mengulang tur singkat. **Help > Glosarium** mencari istilah.

## 4. Menyimpan, autosave, dan bekerja bersama
- **File > Proyek baru (Ctrl+N)** menutup proyek yang terbuka dan mulai dari kosong. Bila ada pekerjaan terbuka, SEMatrix
  bertanya dulu: **Simpan dulu**, **Jangan simpan**, atau **Batal**. Pertanyaan yang sama muncul saat menutup aplikasi
  dan saat membuka proyek lain. Status **Belum disimpan** tampil di bilah bawah.
- **Simpan proyek (Ctrl+S)** menyimpan data, semua varian model, hasil, dan narasi ke satu file `.smtr`.
- **Ganti data** dengan file lain melepas hasil lama, dan Simpan meminta nama file baru agar proyek lama tidak tertimpa.
- **Autosave** berjalan setiap 2 menit bila ada perubahan, juga sebelum dan sesudah setiap perhitungan. Simpanan ini disimpan terpisah, bukan di file proyek Anda. Bila
  SEMatrix tertutup tidak normal (listrik mati, crash), saat dibuka lagi muncul dialog **Pulihkan pekerjaan yang belum
  tersimpan?**:
  - **Pulihkan** membuka simpanan itu. Setelah itu tekan **Simpan** untuk menulisnya ke file asli.
  - **Buang** menghapus simpanan.
  - **Nanti** menunda pertanyaan sampai SEMatrix dibuka berikutnya.
- **Folder bersama:** simpan proyek di NAS/SMB tim. Bila orang lain sedang membuka proyek yang sama, muncul pemberitahuan file
  kunci. Bila file di disk berubah sejak Anda membukanya, SEMatrix menawarkan **Simpan sebagai salinan** atau **Timpa**.
  Folder sinkronisasi cloud (Google Drive, OneDrive, Dropbox) tidak dianjurkan.

## 5. Bila ada masalah
- **Mesin analisis berhenti:** klik **Nyalakan ulang mesin** di banner merah. Data dan hasil yang terbuka dipulihkan.
- **Ukuran sampel:** menu **Help > Kalkulator ukuran sampel**.
- Menu **Help > Paket diagnostik** membuat **paket diagnostik** ZIP berisi log dan informasi versi. Data
  responden **tidak** ikut, kecuali Anda mencentangnya. Kirim ZIP itu ke pengelola SEMatrix di tim.
- Log ada di `%APPDATA%\SEMatrix\logs`.
- Bila angka berbeda dari SmartPLS untuk data yang sama, cek dulu: (1) setting (weighting, jumlah subsample, seed, satu
  atau dua sisi), (2) penanganan missing, (3) jenis pengukuran setiap konstruk. Bila tetap berbeda, laporkan beserta paket
  diagnostik.

## 6. Glosarium
| Istilah | Arti singkat |
|---|---|
| Konstruk (variabel laten) | Konsep yang tidak diukur langsung, diwakili beberapa indikator |
| Indikator (item) | Pertanyaan/kolom data yang mengukur konstruk |
| Reflektif / Formatif | Reflektif: indikator adalah akibat konstruk (saling berkorelasi). Formatif: indikator membentuk konstruk |
| Eksogen / Endogen | Eksogen tidak dijelaskan konstruk lain; endogen dijelaskan (punya panah masuk) |
| Outer loading | Korelasi indikator reflektif dengan konstruknya; acuan ≥ 0,708 |
| Outer weight | Bobot indikator formatif terhadap konstruknya |
| Cronbach's α, rho_A, rho_c (CR) | Reliabilitas konsistensi internal; acuan 0,70–0,95 |
| AVE | Average variance extracted, validitas konvergen; acuan ≥ 0,50 |
| HTMT | Heterotrait-monotrait ratio, validitas diskriminan; acuan < 0,85 (atau < 0,90 untuk konsep mirip) |
| VIF | Variance inflation factor, kolinearitas; idealnya < 3 |
| Path coefficient (β) | Kekuatan dan arah pengaruh antar konstruk |
| R² | Proporsi varians konstruk endogen yang dijelaskan |
| f² | Ukuran efek satu konstruk prediktor terhadap R² |
| Q²predict | Daya prediksi out-of-sample (PLSpredict); > 0 berarti lebih baik dari rata-rata |
| Bootstrapping | Pengambilan sampel ulang untuk menghitung t, p, dan interval kepercayaan |
| Percentile / BCa | Jenis interval kepercayaan bootstrap; BCa mengoreksi bias dan kemencengan |
| Mediasi (specific indirect effect) | Pengaruh X ke Y lewat M; tipenya diklasifikasi menurut Zhao et al. (2010) |
| Moderasi | Kekuatan pengaruh X → Y bergantung pada variabel ketiga; dilihat lewat interaksi dan simple slope |
| HOC (two-stage) | Konstruk tingkat tinggi yang dibentuk dari beberapa dimensi |
| PLSc | Consistent PLS, mengoreksi bias korelasi konstruk reflektif |
| MGA / MICOM | Perbandingan jalur antar kelompok / uji invarians pengukuran komposit sebelum MGA |
| CVPAT | Uji apakah satu model memprediksi lebih baik dari model lain |
| SRMR | Standardized root mean square residual; ukuran fit (< 0,08) |
| CFI / TLI | Indeks fit komparatif CB-SEM; ≥ 0,95 baik, ≥ 0,90 dapat diterima |
| RMSEA | Indeks fit CB-SEM; ≤ 0,06 baik, ≤ 0,08 dapat diterima |
| FIML | Full information maximum likelihood, menangani data kosong tanpa membuang responden |
| MI (modification index) | Perkiraan penurunan χ² bila satu parameter dibebaskan |
| Seed | Angka awal pengacak; seed sama → hasil bootstrap sama |
| `verified_smartpls` / `r_only` | Status verifikasi tabel (lihat §2.4) |
