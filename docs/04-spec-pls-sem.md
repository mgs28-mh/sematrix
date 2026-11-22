# 04 — Spesifikasi PLS-SEM

Perhitungan dilakukan oleh paket R (ADR-009). Acuan utamanya **seminr**, dengan **cSEM** untuk fitur yang tidak ada di seminr.
Setting default meniru SmartPLS 4 dan dikirim **eksplisit** ke paket. Tag rilis: **[v1]**, **[v1.5]**, **[v2]**.

> Kolom "Fungsi R" adalah rencana awal. Nama fungsi dan argumennya **wajib diverifikasi** terhadap versi paket di `renv.lock`
> pada Fase 0 (spike). Hasil verifikasinya dicatat di tabel ini.

## 1. Model
- Konstruk reflektif (Mode A), formatif (Mode B), single-item, komposit vs common factor (PLSc).
- Model rekursif (DAG). Validasi sebelum run dilakukan di Python (`model/validate.py`).
- Penerjemahan ModelSpec → seminr: `constructs(composite(..., weights = mode_A/mode_B), reflective(...))` + `relationships(paths(...))`.
- Penerjemahan ModelSpec → cSEM (terverifikasi di spike, lihat §5): komposit Mode A ditulis `<~` **dengan**
  `.PLS_modes = "modeA"` (default cSEM untuk `<~` adalah Mode B dan hasilnya berbeda dari seminr); komposit Mode B ditulis `<~`
  dengan `.PLS_modes = "modeB"`; common factor (PLSc) ditulis `=~` dengan `.disattenuate = TRUE`; `~` untuk struktural.
  `.PLS_modes` selalu dikirim eksplisit per konstruk.

- Konstruk dan indikator dikirim ke R dengan id aman (`c001`, `i0001`), bukan nama kolom asli (ADR-016).
- Moderasi default **two-stage** dengan product term terstandar. HOC v1 memakai **two-stage** (satu-satunya
  yang benar-benar dijalankan seminr); repeated indicators ditunda ke v1.5 (ADR-020).

## 2. Setting default (meniru SmartPLS 4, ADR-012)
| Setting | Default | Dikirim ke |
|---|---|---|
| Weighting scheme | Path | seminr `inner_weights = path_weighting`; cSEM `.PLS_weight_scheme_inner = "path"` |
| Initial weights | 1 untuk semua indikator (SmartPLS) | *verifikasi* apakah seminr/cSEM bisa diatur; bila tidak, catat di ADR-005 |
| Max iterations | 3000 | seminr `maxIt`; cSEM `.iter_max` |
| Stop criterion | 1e-7 | seminr `stopCriterion = 7`; cSEM `.tolerance` |
| Missing | mean replacement (opsi: casewise) | `prepare_data()` sebelum paket dipanggil (ADR-015); seminr `missing = mean_replacement` |
| Bootstrap subsamples | 5000, dalam paling banyak 5 potongan | seminr `bootstrap_model(nboot = <ukuran potongan>, cores = max(1, min(3, core logis − 1)), seed = seed + <replikasi sebelumnya>)` (ADR-013) |
| Bootstrap CI | percentile 95%, two-tailed (opsi: BCa via cSEM, one-tailed) | ADR-014 |
| Signifikansi | α = 0,05 | |
| PLSpredict | 10 folds, 10 repetisi, benchmark LM | seminr `predict_pls(technique = predict_EA, noFolds = 10, reps = 10)` |
| Seed | fixed, dari profil tim (bawaan 1234), disimpan di Result | `RNGkind("L'Ecuyer-CMRG"); set.seed()` |

## 3. Fitur & pemetaan paket
| Fitur | Rilis | Paket / Fungsi R | Catatan |
|---|---|---|---|
| Algoritma PLS (path/factor/centroid) | v1 | seminr `estimate_pls` | |
| Outer loadings, weights, path, R², R² adj | v1 | seminr `summary()` | |
| α, rho_A, rho_C, AVE | v1 | seminr `summary()$reliability` | |
| Fornell-Larcker, HTMT, cross-loading | v1 | seminr `summary()$validity` | HTMT2: cSEM `calculateHTMT(.type_htmt = "htmt2")` |
| VIF outer & inner | v1 | seminr `summary()$validity$vif_items` (outer), `summary()$vif_antecedents` (inner, di level atas) | |
| f² | v1 | seminr `summary()$fSquare` | |
| Model selection (BIC, AIC, ...) | v1 | seminr `summary()$it_criteria` | |
| Model fit SRMR, d_ULS, d_G, χ², NFI | v1 | cSEM `assess()` + `testOMF()` | saturated (semua konstruk berkorelasi bebas) vs estimated, seperti SmartPLS *(verifikasi)* |
| Total, indirect, specific indirect + CI | v1 | seminr `summary(boot)$total_indirect_effects`, `specific_effect_significance()` | CI dari distribusi gabungan (ADR-013) |
| Bootstrapping (path, loading, weight, HTMT, efek) | v1 | seminr `bootstrap_model()` dalam paling banyak 5 potongan, digabung di `resample.R` | BCa: seluruh run via cSEM `resamplecSEMResults` + `infer()` (ADR-014). Tanpa studentized. Seed potongan digeser sebesar jumlah replikasi sebelumnya, karena seminr men-seed tiap replikasi dengan `seed + i` (terverifikasi, ADR-013) |
| Bootstrapping "Complete" (R², R² adj, f², α, rho_A, rho_C, AVE, model fit) | v1.5 | sumber diputuskan di spike (kandidat: cSEM `resamplecSEMResults(.user_funs = ...)`) | setara opsi "Complete (slower)" SmartPLS 4. Satu run tetap satu distribusi (ADR-014) |
| Latent variables: correlations, covariances, descriptives | v1 | seminr `summary()$descriptives` *(verifikasi)* | |
| Residual outer & inner (skor, korelasi, deskriptif) | v1.5 | R sendiri dari skor LV, berdocstring + tes | |
| Hasil unstandardized / mean-centered | v1.5 | *(verifikasi dukungan seminr/cSEM)* | v1 hanya standardized (default SmartPLS 4) |
| Blindfolding Q² | **v1.5** | implementasi R sendiri di `pls_quality.R` (D = 7) | v1 memakai Q²predict, mengikuti SmartPLS 4 (ADR-023) |
| PLSpredict (Q²predict, RMSE, MAE vs LM) | v1 | seminr `predict_pls(technique = predict_EA, noFolds = 10, reps = 10)` | `summary()` hanya memberi RMSE dan MAE (PLS dan LM). **Q²predict dihitung sendiri** di `pls_predict.R` dari error prediksi (rumus Shmueli et al., 2019; docstring + tes) |
| CVPAT | v1 | cSEM `testCVPAT(.object1, .object2, .cv_folds, .seed, .testtype)` (tersedia di 0.7.1) | fungsi ini membandingkan **dua model**. Perbandingan terhadap benchmark IA/LM ala SmartPLS belum dicek; bila tidak bisa, bagian itu mundur ke v1.5 |
| PLSc | v1 | cSEM `csem(.disattenuate = TRUE)` | |
| Moderasi: product indicator, orthogonal, two-stage | v1 | seminr `interaction_term(method = ...)` | simple slope: `slope_analysis()`. `doFloodlightAnalysis()` tidak ada di cSEM 0.7.1; floodlight lewat `doNonlinearEffectsAnalysis()` (v1.5) |
| Moderated mediation | v1.5 | bootstrap indirect × moderator (R sendiri dari distribusi bootstrap) | |
| Higher-order constructs, two-stage | v1 | seminr `higher_composite(method = two_stage)` | |
| Higher-order constructs, repeated indicators | v1.5 | penerjemahan ModelSpec: konstruk HOC memuat semua indikator LOC *(verifikasi)* | `higher_composite(method = "repeated_indicators")` diterima seminr tetapi hasilnya sama persis dengan two-stage |
| PLS-MGA, permutation, parametric, Welch | v1 | cSEM `testMGD(.approach_mgd = ...)` | |
| MICOM | v1 | cSEM `testMICOM()` | |
| IPMA / cIPMA | v1.5 | cSEM `doIPMA()` (verifikasi) | cIPMA = IPMA + NCA |
| NCA | v1.5 | paket `NCA` `nca_analysis()` pada skor LV | |
| GSCA | v1.5 | cSEM `.approach_weights = "GSCA"` | |
| Efek nonlinear / quadratic | v1.5 | cSEM `doNonlinearEffectsAnalysis()` | |
| Gaussian copula (endogeneity) | v1.5 | paket `REndo` `copulaCorrection()` atau implementasi R sendiri | verifikasi |
| WPLS (bobot observasi) | v1.5 | cSEM argumen weights (verifikasi) | |
| Redundancy analysis (formatif) | v1 | cSEM `csem()`: jalur konstruk → item global | bukan `doRedundancyAnalysis()` (ADR-055) |
| Regression & PROCESS models | v2 | lavaan (path model) | |
| FIMIX-PLS | v2 | **ditulis sendiri** (R) | tidak ada paket CRAN yang terawat |
| PLS-POS | v2 | **ditulis sendiri** | |
| CTA-PLS | v2 | **ditulis sendiri** | |

## 4. Format output
Modul R mengembalikan tabel bernama standar (bukan objek seminr mentah). Python menormalisasinya menjadi `Result` (lihat 09).
Nama, jenis, kolom, dan sumber paket setiap tabel ada di [16-result-tables](16-result-tables.md) (ADR-018).

Bootstrap: kolom O, M, STDEV, T statistics (|O/STDEV|), P values, dan CI, dengan rumus di ADR-014 (df untuk p
diputuskan di spike).

Satu sumber per tabel (ADR-015): seminr untuk semua tabel yang ia sediakan, cSEM hanya untuk sisanya. Bila satu Result
memakai cSEM, path dan loading cSEM dibandingkan dengan seminr. Selisih > 1e-5 memunculkan warning `ENGINE_MISMATCH`.
Pembanding selalu estimasi cSEM **tanpa** koreksi (`.disattenuate = FALSE`) pada model yang sama. Hasil PLSc sendiri memang
berbeda dari seminr dan tidak ikut dibandingkan.

## 5. Hasil verifikasi spike (2026-11-14: R 4.4.3, seminr 2.6.0, cSEM 0.7.1)
Dijalankan pada `seminr::corp_rep_data` dengan setting default §2.

| Yang dicek | Hasil |
|---|---|
| Argumen `estimate_pls` (`inner_weights`, `missing`, `missing_value`, `maxIt`, `stopCriterion`) | ada; model sederhana konvergen dalam 4 iterasi |
| Argumen `csem` (`.PLS_weight_scheme_inner`, `.iter_max`, `.tolerance`, `.disattenuate`, `.PLS_modes`, `.eval_plan`, `.seed`, `.R`) | ada |
| cSEM vs seminr, `<~` + `.PLS_modes = "modeA"` | selisih maksimum path 4e-15, loading 3e-16 |
| cSEM vs seminr, `<~` tanpa `.PLS_modes` | **berbeda** (path 0.053, loading 0.219) karena default Mode B |
| cSEM `=~` + `.disattenuate = FALSE` | sama dengan seminr (4e-15) |
| HTMT seminr vs cSEM | sama sampai 3 desimal; HTMT2 tersedia |
| Model fit cSEM | `assess()` memberi SRMR, DG, DL, DML, Chi_square, NFI. `.saturated` ada di `calculateSRMR/DG/DL/DML/ChiSquare`, **tidak** ada di `calculateNFI`. Pada model lengkap: SRMR 0.053 (estimated) vs 0.049 (saturated), d_ULS 1.405 vs 1.205, d_G 0.384 vs 0.370, χ² 661.4 vs 640.5, NFI 0.885 (estimated). NFI saturated dihitung sendiri dari χ² saturated dan χ² model nol (docstring + tes) |
| Fungsi cSEM | ada: `testCVPAT`, `testOMF`, `testMGD`, `testMICOM`, `doIPMA`, `doRedundancyAnalysis`, `doNonlinearEffectsAnalysis`. Tidak ada: `doFloodlightAnalysis` |
| `testMGD(.approach_mgd)` | Klesel, Chin, Sarstedt, Keil, Nitzl, Henseler, CI_para, CI_overlap |
| Bootstrap cSEM, `.eval_plan = "sequential"` + `.seed` | seed sama → identik; `infer()` memberi `sd`, `CI_percentile`, `CI_bca` |
| Bootstrap seminr | array `boot_paths`, `boot_loadings`, `boot_weights`, `boot_HTMT`, `boot_total_paths`; CI = `quantile(type = 7)`; SD berpenyebut B − 1 |
| `summary()$descriptives` | statistik dan korelasi untuk item dan konstruk. Kovarians LV tidak disediakan |
| Moderasi two-stage (`CUSA*SC → CUSL`) | −0.071; skor interaksi **tidak** distandarkan ulang (SD 1.18) |
| HOC | default `higher_composite` adalah `two_stage`. `method = "repeated_indicators"` diterima tetapi memberi hasil **identik** dengan two-stage (path 0.602, R² 0.363, item HOC tetap skor LOC), jadi seminr praktis hanya punya two-stage |
| cSEM model lengkap (formatif + reflektif), `.PLS_modes` per konstruk | selisih path maksimum terhadap seminr 1e-9 |
| Q²predict | objek `predict_pls` memuat `items$item_actuals` dan `items$PLS_out_of_sample`, tanpa id fold. Dihitung sebagai 1 − SSE_PLS / SSE_rata-rata; contoh cusl_1..3: 0.254, 0.230, 0.138. Benchmark SmartPLS memakai rata-rata sampel latih per fold, jadi angka bisa sedikit berbeda; belum ada angka pembanding |
| CVPAT | `testCVPAT(model1, model2, .seed, .cv_folds)` jalan (t = −1.324, p = 0.186, df = 343 pada dua varian model). Perbandingan terhadap IA/LM tidak tersedia |
| MGA / MICOM | `testMGD` (Henseler, Chin, Keil, Nitzl) dan `testMICOM` jalan dengan `.eval_plan = "sequential"` + `.seed`; seed sama → identik. 200 resample ± 16 detik |
| PLSpredict | `summary()` memberi RMSE dan MAE untuk PLS dan LM, tanpa Q²predict. Teknik **`predict_EA`** (earliest antecedents) yang cocok dengan SmartPLS; `predict_DA` (default seminr) memberi RMSE yang jauh berbeda |

### Pencocokan dengan SmartPLS 4
Pembanding: studi kasus buku Primer edisi 3 yang diterbitkan SmartPLS (bab 3–7, gratis), diketik ke
`validation/expected/literature/smartpls_primer3e_cases.json`. Toleransi 0.0005.

| Kelompok | Cocok |
|---|---|
| Model sederhana: path, R² | 5/5 |
| Reflektif: loading, AVE, α, rho_A, rho_C, √AVE, HTMT | 25/25 |
| Formatif: outer weight, loading, VIF maksimum | 42/43 |
| Model lengkap: 13 path, R², f², BIC | 22/22 |
| Efek tidak langsung | 9/10 |
| Moderasi two-stage: interaksi −0.071, CUSA → CUSL 0.467, AVE dan rho_A SC | 4/4 |
| **Total** | **107/109** |

Dua selisih (dicatat di ADR-005): loading `attr_1` 0.7544993 vs 0.755 (tepat di batas pembulatan) dan efek tidak langsung
ATTR → CUSA 0.0853 vs 0.086 (belum terjelaskan; 13 path penyusunnya cocok).

Hasil resampling (RNG berbeda, jadi dibandingkan secara statistik):
- Bootstrap 5000 vs 10.000 SmartPLS: rasio SE 0.98–1.03, keputusan p < 0.05 sama untuk 13/13 path. CI kita percentile, yang
  tercetak bias-corrected, selisih batas maksimum 0.014.
- PLSpredict RMSE (`predict_EA`): 1.301 / 1.521 / 1.529 vs SmartPLS 1.300 / 1.523 / 1.531; LM 1.314 / 1.536 / 1.563 vs
  1.310 / 1.542 / 1.569.
- Nilai p: 44 pasangan t/p tercetak konsisten dengan distribusi normal dan t(df = B − 1); hanya 34 yang konsisten dengan
  df = n − 1 (ADR-014).

Sudah dijalankan tetapi **tanpa angka SmartPLS pembanding** (status `r_only`, ADR-030): Q²predict, CVPAT, model fit, HOC, MGA,
MICOM, PLSc. Materi gratis SmartPLS tidak mencetak angkanya.

## 6. Visualisasi di kanvas
Overlay yang bisa ditoggle: path coefficient (+ p atau t), loading/weight, R². Panah tidak signifikan digambar putus-putus,
dan ketebalan panah sebanding dengan |koefisien|.
