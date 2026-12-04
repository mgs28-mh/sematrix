# 06 — Data & Preprocessing

## Import [v1]
| Format | Library | Catatan |
|---|---|---|
| CSV / TXT | pandas | auto-detect delimiter (`,` `;` `\t`) dan desimal (`.` / `,`, penting untuk Excel Indonesia) |
| XLSX / XLS | openpyxl | pilih sheet, baris header |
| SAV (SPSS) | pyreadstat | membawa value labels dan missing codes SPSS |
| DTA (Stata) | pyreadstat | v1.5 |
| Clipboard paste | — | v1.5 |

Setelah import, user mendapat dialog preview yang berisi:
- tipe kolom (numerik, ordinal, kategori, ID);
- peran kolom: `indicator` (default untuk numerik/ordinal), `demographic` (dipakai di narasi "Gambaran responden", dengan
  value label dari SPSS atau diisi manual), `group` (kandidat MGA/invariance), atau `ignore`;
- missing value marker custom (misalnya `-99`, `999`, kosong);
- kolom yang diabaikan.

## Dataset di memori
- Cache di engine dengan key `dataset_id` (hash konten + opsi import). Di UI tersimpan sebagai metadata saja.
- Data asli **disalin** ke dalam `.smtr` (opsi: simpan path saja) agar proyek portabel.

## Missing value [v1]
| Metode | PLS | CB-SEM |
|---|---|---|
| Mean replacement (default PLS, seperti SmartPLS) | ✓ | – |
| Casewise / listwise deletion | ✓ | ✓ (default CB) |
| Pairwise deletion | v1.5 *(verifikasi dukungan seminr/cSEM)* | ✓ |
| EM imputation | v1.5 | – (pakai FIML) |
| FIML | – | ✓ |
| Multiple imputation | v2 | v2 |

Perlakuan missing untuk PLS dijalankan **sekali** di `rworker/R/prepare.R::prepare_data()`, dan matriks hasilnya dipakai
oleh semua paket dalam job itu (ADR-015). Result mencatat n efektif dan jumlah sel yang diganti.

Laporan missing berisi % per kolom, % per responden, dan pola, ditambah Little's MCAR test [v1.5].

## Statistik deskriptif [v1]
Per indikator: n, missing, mean, median, min, max, SD, skewness, excess kurtosis, Shapiro-Wilk / Cramér-von Mises,
dan distribusi frekuensi untuk skala Likert.

Multivariat: Mardia's skewness & kurtosis (penting untuk memilih ML vs MLR), Mahalanobis outliers.

Korelasi: Pearson, Spearman, dan polikorik (untuk data ordinal).

## Data cleaning helper [v1.5]
- Deteksi **straight-lining** (SD per responden = 0), yang umum di survei mahasiswa.
- Deteksi outlier univariat (|z| > 3) dan multivariat.
- Reverse coding item negatif.
- Membuat skor rata-rata atau jumlah sebagai variabel baru.
- **Pilih kasus (filter)** [v1, ADR-062]: hanya baris yang memenuhi syarat dipakai untuk analisis, setara Select Cases
  SPSS, `SC` PRELIS, dan group value AMOS.

Semua operasi cleaning dicatat dalam **log transformasi** di proyek (reproducible, bisa di-undo).

## Pembagian kerja Python vs R
- **Python:** import file, preview, tipe & peran kolom, cache Parquet, transformasi (reverse code, compute, filter), log transformasi,
  pemetaan nama kolom ke id aman (ADR-016).
- **R:** frekuensi kolom demografi (tabel "Gambaran responden") dihitung di `data_describe.R`.
- **R:** statistik deskriptif & normalitas (`MVN` untuk Mardia/Henze-Zirkler; `psych::describe`), korelasi polikorik
  (`lavaan::lavCor`), EM imputation (`norm`/`Amelia`, perlu diverifikasi), Little's MCAR (`naniar::mcar_test`),
  multiple imputation (`mice`, v2). FIML ditangani langsung oleh lavaan (`missing = "ml"`).
