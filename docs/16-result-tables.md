# 16 — Katalog Tabel Result & Glosarium

Sumber kebenaran tabel adalah file JSON di `orchestrator/sematrix/result/catalog/` (ADR-018), satu file per kelompok analisis
(`pls_algorithm.json`, `pls_bootstrap.json`, `pls_predict.json`, `pls_plsc.json`, `pls_plsc_bootstrap.json`, `pls_mga.json`,
`pls_redundancy.json`, `pls_cvpat.json`, `cb_sem.json`, `cb_invariance.json`, `cb_compare.json`, `data_describe.json`). Tabel bootstrap memakai
kolom `original, mean, stdev, t, p, ci_lo, ci_hi`; `boot_htmt` berkunci `construct_a, construct_b`; `predict_mv` punya kolom
`construct`.

> **Catatan (K3):** Dokumen di bawah adalah rancangan awal. Tabel yang **belum ada** di katalog terpasang antara lain
> `lv_scores` dan `cb_variances`. Beberapa tabel sudah ada dengan nama berbeda: `latent_correlations` (bukan `lv_correlations`),
> `specific_indirect` (bukan `effects_indirect_specific`), `cb_paths` (bukan `cb_regression`), `cb_r2` (bukan `cb_r_squared`),
> dan `cb_fit_measures` (bukan `cb_fit`). Bila berbeda, selalu rujuk `orchestrator/sematrix/result/catalog/*.json`.

## Bentuk tabel
| Jenis | Bentuk | Contoh |
|---|---|---|
| `list` | satu baris per relasi atau item; kolom tetap | path coefficients (`from`, `to`, `value`), hasil bootstrap |
| `matrix` | index × columns, sel `null` bila tidak berlaku | Fornell-Larcker, HTMT, cross loadings |

- Tabel `list` yang punya padanan matriks di SmartPLS (path coefficients, outer loadings, outer weights) disimpan sebagai `list`,
  dan UI menyediakan tombol "Tampilan matriks".
- Identifier di tabel memakai id internal (`c001`, `i0001`). Kolom `label` diisi saat normalisasi (ADR-016).
- Setiap tabel punya `meta.source` (`seminr` / `cSEM` / `lavaan` / `semTools` / `sematrix`) dan `meta.source_fn`.

## PLS-SEM v1 — susunan Report (mengikuti SmartPLS 4)
| Grup Report | Judul UI | `table` | Jenis | Kolom utama | Sumber |
|---|---|---|---|---|---|
| Final results | Path coefficients | `path_coefficients` | list | from, to, value | seminr |
| | Indirect effects (total) | `effects_indirect_total` | list | from, to, value | seminr |
| | Specific indirect effects | `effects_indirect_specific` | list | path[], value | seminr |
| | Total effects | `effects_total` | list | from, to, value | seminr |
| | Outer loadings | `outer_loadings` | list | indicator, construct, value | seminr |
| | Outer weights | `outer_weights` | list | indicator, construct, value | seminr |
| | Latent variables (scores) | `lv_scores` | matrix (`index_kind: "case"`, ADR-059) | nomor baris data × konstruk | seminr |
| | Latent variables — Correlations | `lv_correlations` | matrix | konstruk × konstruk | seminr `summary()$descriptives$correlations$constructs` |
| | Latent variables — Covariances | `lv_covariances` | matrix | konstruk × konstruk | R `stats::cov` pada skor LV (seminr tidak menyediakan) |
| | Latent variables — Descriptives | `lv_descriptives` | list | construct, n, missing, mean, median, min, max, sd, kurtosis, skewness | seminr `summary()$descriptives$statistics$constructs` |
| | Residuals (outer, inner) **[v1.5]** | `residuals_outer`, `residuals_inner` | matrix (Parquet) | observasi × indikator / konstruk | sematrix |
| Quality criteria | R-square | `r_squared` | list | construct, r2, r2_adj | seminr |
| | f-square | `f_squared` | list | from, to, value | seminr |
| | Construct reliability and validity | `reliability` | list | construct, alpha, rho_a, rho_c, ave | seminr |
| | Discriminant validity — HTMT | `htmt` | matrix | konstruk × konstruk (segitiga bawah) | seminr |
| | Discriminant validity — HTMT2 (opsional) | `htmt2` | matrix | | cSEM |
| | Discriminant validity — Fornell-Larcker | `fornell_larcker` | matrix | diagonal = √AVE | seminr |
| | Discriminant validity — Cross loadings | `cross_loadings` | matrix | indikator × konstruk | seminr |
| | Collinearity statistics (VIF) — outer | `vif_outer` | list | indicator, construct, vif | seminr |
| | Collinearity statistics (VIF) — inner | `vif_inner` | list | from, to, vif | seminr |
| | Model fit | `model_fit` | list | measure (SRMR, d_ULS, d_G, Chi-square, NFI), saturated, estimated | cSEM `calculateSRMR/DL/DG/ChiSquare(.saturated = TRUE/FALSE)`, `calculateNFI`; NFI saturated: sematrix |
| | Model selection criteria | `model_selection` | list | construct, BIC, AIC, … | seminr |
| Algorithm | Iterations / converged | `algorithm` | list | iterations, converged, stop_criterion | seminr |
| | Stop criterion changes **[v1.5]** | `algorithm_changes` | matrix | iterasi × indikator | *(verifikasi)* |
| Model and data | Indicator data (correlations) | `indicator_correlations` | matrix | indikator × indikator | R `stats::cor` |
| Bootstrapping | Path coefficients (+ loadings, weights, HTMT, effects) | `boot_<table>` | list | key…, O, M, STDEV, T, P, ci_lo, ci_hi[, bias] | sematrix (`resample.R`, ADR-014) |
| | "Complete" **[v1.5]**: R-square, R-square adjusted, f-square, reliability, AVE, model fit | `boot_<table>` | list | sama | diputuskan di spike (04) |
| PLSpredict | MV prediction summary | `predict_mv` | list | indicator, q2_predict, pls_rmse, pls_mae, lm_rmse, lm_mae | seminr (RMSE, MAE); `q2_predict`: sematrix |
| | LV prediction summary | `predict_lv` | list | construct, q2_predict, rmse, mae | seminr |
| CVPAT | PLS-SEM vs IA / LM | `cvpat` | list | construct, avg_loss_diff, t, p | cSEM |

Tabel v1 lainnya (PLSc, MGA, MICOM, moderasi/slope, HOC, redundancy) ditambahkan ke katalog bersama adapter-nya di Fase 2,
dengan kolom mengikuti judul SmartPLS 4.

## CB-SEM v1 — susunan Report (istilah AMOS, angka lavaan)
> Sejak ADR-057 `cb_loadings`, `cb_paths`, `cb_covariances`, dan `cb_defined` diakhiri kolom `std_lv` (lavaan) dan
> `se_lv` = |std_lv / z|, yaitu solusi dan SE yang dicetak LISREL. Kolom itu tidak masuk tabel Word.

| Grup | Judul UI | `table` | Kolom utama | Sumber |
|---|---|---|---|---|
| Estimates | Regression Weights | `cb_regression` | lhs, op, rhs, est, se, z (C.R.), p | lavaan `parameterEstimates` |
| | Standardized Regression Weights | `cb_regression_std` | lhs, rhs, std_all | lavaan |
| | Covariances / Correlations | `cb_covariances` | lhs, rhs, est, se, z, p, std_all | lavaan |
| | Variances | `cb_variances` | var, est, se, z, p | lavaan |
| | Squared Multiple Correlations | `cb_r_squared` | var, r2 | lavaan `lavInspect(, "r2")` |
| | Defined parameters (indirect/total) | `cb_defined` | label, est, se, ci_lo, ci_hi, p | lavaan (`:=`, ADR-028) |
| Model Fit | CMIN, DF, P, CMIN/DF, GFI, AGFI, CFI, TLI, RMSEA (+ CI, PCLOSE), SRMR, AIC, BIC | `cb_fit` | measure, value[, scaled, robust] | lavaan `fitMeasures`; CMIN/DF: sematrix |
| Reliability | CR, AVE, ω | `cb_reliability` | construct, cr, ave, omega | semTools |
| | HTMT | `cb_htmt` | matrix | semTools |
| Diagnostik | Modification Indices | `cb_mi` | lhs, op, rhs, mi, epc, sepc_all | lavaan |
| | Standardized Residual Covariances | `cb_residuals_std` | matrix | lavaan `lavResiduals` |

## Glosarium (UI → padanan)
| Istilah di app | SmartPLS 4 | AMOS | Penjelasan singkat (ID) |
|---|---|---|---|
| Outer loadings | Outer loadings | Standardized Regression Weights (indikator) | korelasi indikator–konstruk |
| Path coefficients | Path coefficients | Standardized Regression Weights (struktural) | pengaruh antar konstruk |
| R-square | R-square | Squared Multiple Correlations | varians yang dijelaskan |
| Construct reliability and validity | sama | — (CR/AVE dihitung manual oleh user AMOS) | α, rho_A, rho_C, AVE |
| T statistics (\|O/STDEV\|) | sama | C.R. (critical ratio, untuk estimasi ML) | statistik uji |
| CMIN | — | CMIN | χ² model |
| Q²predict | Q²predict | — | relevansi prediktif (pengganti Q² blindfolding, ADR-023) |
