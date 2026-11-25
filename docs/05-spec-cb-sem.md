# 05 — Spesifikasi CB-SEM

Perhitungan dilakukan oleh **lavaan**, dengan **semTools** dan paket pendukung (ADR-009). Opsi `mimic` lavaan diekspos agar
hasil bisa disetarakan dengan gaya LISREL/EQS/Mplus.

> Nama fungsi dan argumen **wajib diverifikasi** terhadap `renv.lock` pada Fase 0.

## 1. Spesifikasi model
- Tiga cara input (ADR-019):
  1. kanvas (`input_mode: "canvas"`, default): konstruk, indikator, panah, kovarians dua arah, error covariance.
     Syntax lavaan di-generate read-only;
  2. **syntax lavaan langsung** (`input_mode: "syntax"`, editor Monaco): syntax menjadi sumber, diparse oleh
     `lavaan::lavParseModelString()`, lalu digambar di kanvas dengan struktur read-only. Label, constraint, nilai fixed, dan `:=`
     tampil sebagai badge. Kembali ke mode kanvas hanya bila semua elemen bisa digambar;
     sintaks LISREL SIMPLIS (`RD1-RD4 = RD`, `SK = RD RC`, `Paths`) juga diterima dan dikenali otomatis (ADR-058);
  3. konversi dari model PLS (reflektif saja), yang menghasilkan model `canvas` baru.
- Efek tidak langsung: parameter `:=` untuk setiap specific indirect dan total effect di-generate otomatis dari kanvas (ADR-028).
- Identifikasi: default marker variable; opsi `std.lv = TRUE`, atau konvensi LISREL (ADR-057): laten eksogen
  `NA*` + varians 1, laten endogen marker. Cek identifikasi memakai pesan lavaan, ditambah pemeriksaan
  awal t-rule di Python untuk umpan balik cepat di kanvas.

## 2. Setting & pemetaan
| Setting | Default | Argumen lavaan |
|---|---|---|
| Estimator | ML | `estimator = "ML" / "MLR" / "MLM" / "GLS" / "ULS" / "DWLS" / "WLSMV" / "WLS"` |
| Data ordinal | otomatis jika kolom bertipe ordinal | `ordered = c(...)` (memicu polikorik + WLSMV) |
| Missing | listwise | `missing = "listwise" / "pairwise" / "ml"` (FIML). Pairwise hanya untuk estimator yang didukung lavaan *(verifikasi)* |
| Mimic | lavaan | `mimic = "lavaan" / "EQS" / "Mplus"` |
| Identifikasi | marker | `std.lv`, atau `lisrel` (sintaks `X =~ NA*x1 + …`, `X ~~ 1*X` untuk konstruk eksogen, ADR-057) |
| Likelihood (ML) | normal (N) | `likelihood = "normal" / "wishart"` (N − 1 seperti LISREL; hanya ML + listwise) |
| SE | standard | `se = "standard" / "robust" / "bootstrap"` |
| Bootstrap | 2000, CI percentile (opsi bias-corrected) | `bootstrap = 2000`, `parallel = "no"`; `parameterEstimates(boot.ci.type = "perc" / "bca.simple")`; Bollen-Stine `test = "bollen.stine"` |
| Seed | fixed dari profil tim, disimpan | `set.seed(seed)` sebelum panggilan sekuensial (ADR-013) |

Report CB memakai istilah dan susunan AMOS (Regression Weights, Standardized Regression Weights, Squared Multiple
Correlations, Model Fit CMIN/DF, …), lihat [16-result-tables](16-result-tables.md) dan ADR-028.

## 3. Fitur & pemetaan paket
| Fitur | Rilis | Fungsi R |
|---|---|---|
| CFA, full SEM, MIMIC, second-order | v1 | `lavaan::cfa()`, `sem()` |
| Parameter estimates (est, SE, z, p, CI, std.lv, std.all) | v1 | `parameterEstimates(standardized = TRUE, ci = TRUE)` |
| R² | v1 | `lavInspect(fit, "r2")` |
| Fit indices lengkap (χ², CFI, TLI, RMSEA+CI, SRMR, GFI, AGFI, AIC, BIC, ..., robust/scaled) | v1 | `fitMeasures()` |
| Modification indices, EPC, SEPC | v1 | `modindices(sort. = TRUE, minimum.value = 3.84)` |
| Residuals (raw, normalized, standardized, korelasi) | v1 | `lavResiduals()` |
| Implied Σ̂ | v1 | `fitted()` |
| CR, AVE, ω | v1 | `semTools::compRelSEM()`, `AVE()` |
| HTMT (CB) | v1 | `semTools::htmt()` |
| Defined parameters (`:=`, indirect effect) + bootstrap CI | v1 | syntax `:=` + `se = "bootstrap"` |
| Bollen-Stine bootstrap | v1 | `bootstrapLavaan(type = "bollen.stine")` |
| Nested model comparison (Δχ², scaled SB) | v1 | `lavTestLRT()` |
| Multi-group | v1 | `group = "..."` |
| Measurement invariance berjenjang + tabel ΔCFI/ΔRMSEA | v1 | `group.equal` berjenjang + `semTools::compareFit()` |
| Partial invariance | v1 | `group.partial`, `lavTestScore()` |
| Latent mean | v1 | `meanstructure = TRUE` |
| Latent growth curve | v1.5 | `lavaan::growth()` |
| Latent interaction LMS / QML | v1.5 | paket `modsem` (`method = "lms" / "qml"`) |
| Latent interaction product indicator | v1 | `semTools::indProd()` |
| Power analysis RMSEA / sample size | v1 | paket `semPower` |
| Heywood & non-convergence warnings | v1 | `lavInspect(fit, "converged")`, cek varians negatif |

## 4. Hasil verifikasi spike (2026-11-14: R 4.4.3, lavaan 0.7-3, semTools 0.5-10)
| Yang dicek | Hasil |
|---|---|
| CFA HolzingerSwineford1939 | χ² 85.306, df 24, CFI 0.931, TLI 0.896, RMSEA 0.092, SRMR 0.065: sama dengan tutorial lavaan |
| SEM PoliticalDemocracy | χ² 38.125, df 35, CFI 0.995, TLI 0.993, RMSEA 0.035, SRMR 0.044: sama dengan tutorial lavaan |
| `fitMeasures` | `rmsea.ci.lower/upper`, `rmsea.pvalue` (PCLOSE), `gfi`, `agfi`, `aic`, `bic` ada. **GFI lavaan tidak sama dengan GFI AMOS**: CFA HolzingerSwineford memberi `gfi` 0.959, sedangkan rumus Jöreskog–Sörbom memberi 0.943 dan AGFI lavaan (0.894) konsisten dengan 0.943. GFI yang ditampilkan dihitung sendiri (ADR-028) |
| `parameterEstimates(standardized = TRUE, ci = TRUE)` | kolom `lhs, op, rhs, label, est, se, z, pvalue, ci.lower, ci.upper, std.lv, std.all`; baris `:=` ikut |
| `modindices` | kolom `mi, epc, sepc.lv, sepc.all, sepc.nox` |
| `lavResiduals` | `cov`, `cov.z`, `summary` |
| `mimic` | `lavaan`, `EQS`, `Mplus` diterima |
| `estimator` (data kontinu) | ML, MLR, MLM, GLS, ULS, WLS jalan. DWLS pada data kontinu menuntut `ordered = FALSE` eksplisit; adapter selalu mengirim `ordered` (daftar kolom ordinal atau `FALSE`). DWLS dan WLSMV dengan data ordinal jalan |
| `missing` | `listwise`, `pairwise`, `ml` diterima |
| Bootstrap `se = "bootstrap"`, `parallel = "no"`, `set.seed` | seed sama → identik; `boot.ci.type = "perc"` dan `"bca.simple"` jalan |
| Bollen-Stine `bootstrapLavaan(type = "bollen.stine")` | jalan |
| Invariance | `group.equal`, `lavTestLRT`, `semTools::compareFit`, `lavTestScore` jalan |
| semTools | `AVE()`, `htmt()`, `indProd()` jalan. `compRelSEM()` mengembalikan list berisi satu `lavaan.vector` per konstruk (0.612, 0.885, 0.686), jadi modul R memakai `unlist()` |

## 5. Perbandingan PLS vs CB-SEM
Model kanvas yang sama dijalankan via seminr dan lavaan. View `compare/` menampilkan path, loading, R², dan reliabilitas
berdampingan, menyorot selisih > 0.10, dan memberi penjelasan kapan PLS atau CB lebih tepat (Hair et al., 2017; Rigdon, 2016).
seminr juga menyediakan `estimate_cbsem()` (berbasis lavaan), yang dapat dipakai sebagai pengecekan silang.
