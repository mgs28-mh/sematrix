# 08 — Interpretasi Otomatis & Narasi

Fitur pembeda utama. Prinsip: **transparan dan bisa disitasi**. Setiap status ✓/⚠/✗ harus menyebut threshold dan sumbernya.

## Rule engine
Rule disimpan sebagai YAML di `orchestrator/sematrix/interpret/rules/` agar mudah direvisi tanpa mengubah kode. Kondisi ditulis
dengan **operator terstruktur**, tanpa string ekspresi dan tanpa `eval` (ADR-022). Contoh:
```yaml
- id: pls.outer_loading
  table: outer_loadings
  column: value
  applies_to: reflective
  levels:                      # dievaluasi berurutan; level pertama yang cocok dipakai
    - {status: pass, min: 0.708}
    - {status: warn, min: 0.40, hint: consider_removal_if_improves_ave_cr}
    - {status: fail}
  source: "Hair et al. (2022)"
```
Operator yang tersedia: `min`, `max` (inklusif), `min_exclusive`, `max_exclusive`, `abs: true`, `ci_upper_lt` (untuk HTMT CI),
dan `significant: true|false` (dari kolom P values bootstrap). File rule dan profil yang diimpor divalidasi dengan
`interpret/rules.schema.json`. File yang tidak valid ditolak beserta pesan barisnya.

## Threshold default (dapat diganti user via "profil rule")
| Kriteria | Threshold | Sumber |
|---|---|---|
| Outer loading | ≥ 0.708 (0.40–0.70 pertimbangkan) | Hair et al. (2022) |
| Cronbach α, rho_A, rho_c | 0.70–0.95 (0.60 eksploratori; > 0.95 redundansi) | Hair et al. (2022) |
| AVE | ≥ 0.50 | Fornell & Larcker (1981) |
| HTMT | < 0.85 (konstruk berbeda konsep) / < 0.90 (mirip) dan CI bootstrap < 1 | Henseler et al. (2015) |
| VIF | < 3 ideal, < 5 batas | Hair et al. (2022) |
| Outer weight formatif | signifikan, atau loading ≥ 0.50 | Hair et al. (2022) |
| R² | 0.75 / 0.50 / 0.25 (substansial/moderat/lemah) | Hair et al. (2011) |
| f² | 0.02 / 0.15 / 0.35 | Cohen (1988) |
| Q²predict | > 0; 0.25 / 0.50 (kecil/sedang/besar) | Hair et al. (2022); Shmueli et al. (2019) |
| PLSpredict RMSE/MAE vs LM | semua/mayoritas/minoritas/tidak ada indikator lebih rendah dari LM → tinggi/sedang/rendah/tidak ada | Shmueli et al. (2019) |
| SRMR (PLS) | < 0.08 | Henseler et al. (2016) |
| CB: CFI, TLI | ≥ 0.95 (≥ 0.90 acceptable) | Hu & Bentler (1999) |
| CB: RMSEA | ≤ 0.06 (≤ 0.08 acceptable) | Hu & Bentler (1999); Browne & Cudeck (1993) |
| CB: SRMR | ≤ 0.08 | Hu & Bentler (1999) |
| CB: ΔCFI invariance | ≤ 0.01 | Cheung & Rensvold (2002) |

Profil yang tersedia: "Hair et al. 2022 (default)", "Ketat", "Eksploratori", "Standar tim" (dari team-profile), dan "Custom" (disimpan di proyek).

## Rekomendasi perbaikan [v1]
- **What-if hapus indikator**: untuk loading < 0.708, engine menjalankan ulang model tanpa indikator itu
  lalu menampilkan perubahan AVE, rho_c, dan HTMT. Engine **tidak** pernah menghapus indikator secara otomatis.
- Konstruk gagal discriminant validity: tampilkan pasangan dan indikator dengan cross-loading tertinggi.
- CB-SEM fit buruk: tampilkan 5 MI teratas beserta peringatan agar hanya mengikuti yang punya justifikasi teori.
- Peringatan sampel kecil: bandingkan n dengan inverse square root method (Kock & Hadaya, 2018) atau aturan 10 kali.

## Generator narasi Bab IV [v1]
- Template Jinja2 per bagian, dalam bahasa Indonesia formal akademik dan bahasa Inggris:
  1. Gambaran responden & statistik deskriptif
  2. Evaluasi model pengukuran (validitas konvergen, reliabilitas, validitas diskriminan)
  3. Evaluasi model struktural (kolinearitas, R², f², Q², fit)
  4. Pengujian hipotesis (tabel H1..Hn: path, T statistics, P values, CI, keputusan diterima/ditolak)
  5. Analisis mediasi (klasifikasi Zhao et al., 2010: full/partial/no mediation)
  6. Analisis moderasi (efek interaksi + simple slope), bila ada
- **Urutan untuk CB-SEM** (ADR-028): fit model → model pengukuran (loading terstandar, CR, AVE, HTMT) → struktural
  (β terstandar, R²) → hipotesis → mediasi (dari parameter `:=` otomatis).
- Hipotesis bertipe `direct`, `indirect`, atau `moderation` (ModelSpec, lihat 09), misalnya "H1: KP → KK positif" atau
  "H2: KP → KK → LY". Keputusan "diterima" mensyaratkan signifikan dan tanda koefisien sesuai arah.
- **Format angka** (ADR-021): pemformatan hanya lewat filter `num`, `pval`, `ci` dari `export/format.py`. Setting `number_locale`
  (`dot` default / `comma`) berlaku sama untuk tabel dan narasi dalam satu dokumen. p ditulis `p < 0.001` atau 3 desimal,
  dengan opsi "APA ketat".
- Angka di narasi **selalu diambil dari Result** (tidak diketik manual), sehingga konsisten.
- Variasi kalimat (beberapa template per bagian) supaya narasi tidak terasa template.
- Output dapat diedit di UI, lalu diekspor ke DOCX dengan style heading dan tabel APA 7.
- Disclaimer: narasi adalah draf yang wajib ditinjau peneliti.
- Bagian metode otomatis menyebut software dan paket beserta versinya, misalnya "Analisis PLS-SEM dilakukan dengan paket
  seminr versi x.y.z (Ray et al., 2022) pada R versi 4.4.2", lalu menambahkan entri daftar pustakanya.
