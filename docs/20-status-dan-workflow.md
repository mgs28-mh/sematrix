# 20: Status dan workflow lanjutan

Untuk agen AI atau developer yang melanjutkan SEMora tanpa riwayat percakapan. Status per **2026-11-22, v0.2.0**.

Dokumen ini sumber **status dan urutan kerja**. Bila bertentangan dengan centang di [12](12-roadmap.md) atau status dan
backlog di [17](17-handoff-agen.md), ikuti dokumen ini. Aturan tetap di [CLAUDE.md](../CLAUDE.md), cara kerja per fitur dan
jebakan tetap di [17 §2–5](17-handoff-agen.md).

## 1. Mulai di sini

1. Baca CLAUDE.md, dokumen ini, lalu docs/17 §2–5. Untuk keputusan terbaru baca ADR-044, 045, dan 046 di
   [15](15-decisions.md).
2. Jalankan `git status --short` dan bandingkan dengan §2. **Pekerjaan v0.2.0 belum di-commit:** jangan `reset`,
   `checkout`, `restore`, `stash`, atau `clean`, karena akan menghilangkannya.
3. Lihat §3 untuk yang belum diputuskan, lalu kerjakan hanya tahap yang diminta pemilik proyek (§4).
4. Dokumen ini **bukan izin**. Commit, push, merge, instalasi, aktivasi fitur Windows, dan penghapusan file milik pemilik
   proyek tetap harus diminta.
5. Setelah satu butir selesai, perbarui §2, centang butirnya di §4, dan tulis bukti (perintah + hasil) di §8.

## 2. Keadaan sekarang

**Ringkas:** siap menuju pilot PLS-SEM setelah tahap W1–W2. Belum bisa menggantikan AMOS/LISREL. Belum boleh disebut
"fitur v1 lengkap" atau "klon SmartPLS".

| Hal | Keadaan |
|---|---|
| Repo | akar `D:\project\sem`, branch `main` di `70eddc5` (sudah push ke `origin/main`; fast-forward dari `ui-redesign-antislop`) |
| Working tree | bersih untuk kode; hanya tersisa file untracked `.agents/`, `.claude/`, `skills-lock.json` dan 2 file terhapus `anti-slop/audit-001-*` (D5) |
| Audit 2026-11-22 | temuan P0, P1, dan CB-SEM diperbaiki; W1 dan W4.1–W4.8 selesai (ADR-044 s.d. ADR-054) |
| Installer | `build\installer\SEMora-Setup-0.2.0.exe` lokal dibangun sebelum W4.1–W4.8: **perlu build ulang** (dari CI `installer` atau `build-installer.ps1`) sebelum uji Windows bersih |
| Installer lama | cadangan di `.cache\release-0.1.0` |
| CI | push ke `main` (`70eddc5`) memicu `ci.yml`; pantau hasil run di tab Actions |

Bukti terakhir:

| Pemeriksaan | Hasil | Batas bukti |
|---|---|---|
| ruff, mypy, tsgen | bersih | |
| pytest orchestrator | 176 lulus | termasuk 7 kasus penolakan `MODEL_SYNTAX_UNSUPPORTED` |
| pytest validation | 102 lulus | termasuk 11 snapshot regresi dan AVE ketat ±0,001 |
| testthat, smoke | lulus | termasuk determinisme bootstrap `cores` 1/2/3 |
| `npm run check` | lulus, 78 Vitest | |
| Klik Electron | 69 skenario lulus | sebagian setup lewat store; sebelum perbaikan `update_check` terakhir |
| Engine di `win-unpacked` | `check-packaged.py` lulus | tanpa instalasi; versi `0.2.0`, PLS `0.504`, CB CR `0.856`, AVE `0.658`, Bab IV, DOCX |
| Bootstrap 5000 dari engine hasil paket | 36,6 dan 41,1 detik | 4 core, 4 konstruk, n = 344. Target docs/01 (2 core) belum diukur |

**Belum pernah diuji:** installer dan GUI terpasang, Windows bersih, menu native, dialog file, seret-lepas file, XLSX/SAV
lewat UI, DOCX di Word, tampilan halaman PDF, laptop 2 core, dan pemakaian oleh tim.

**Peringatan untuk pengguna 0.1.0:** semua hasil CB-SEM dihitung ulang, Bab IV/DOCX dari proyek yang pernah dihitung ulang
diperiksa lagi, dan kode R hasil salinan jangan dipakai. Proyek 0.1.0 sengaja tampil usang sampai dihitung ulang.

## 3. Menunggu pemilik proyek

| ID | Keputusan | Saran | Status |
|---|---|---|---|
| D1 | Mulai W1 | ya | selesai (W1 dikerjakan tanpa commit) |
| D2 | Commit, push branch, buka PR | ya, setelah W1 | selesai (`70eddc5` di-push ke `origin/main`) |
| D3 | Tim dominan PLS atau sering CB-SEM | menentukan apakah W4.1 mendahului pilot | dijawab: keduanya dipakai → **W4.1 mendahului W3** |
| D4 | Windows Sandbox (admin + restart) atau laptop tim bersih | salah satu | belum dijawab; Sandbox tidak terpasang di mesin ini |
| D5 | Dua file `anti-slop/audit-001-*` yang terhapus sebelum audit | pulihkan, ADR-042 merujuk ke sana | belum dijawab; jangan disentuh |
| D6 | Tinjauan metodologi | periksa daftar di bawah | belum ditinjau |

Isi D6:
- AVE CB mengikuti semTools, berbeda dari rata-rata loading terstandar kuadrat.
- Indikator tunggal pada WLSMV dianggap kontinu, dengan peringatan.
- Saran ukuran sampel mengabaikan jalur < 0,05 (tanpa batas ini pernah menyarankan n = 73.424).
- Ambang loading CB 0,50, atribusi batas 0,05, dan entri pustaka baru di narasi CB ditulis dari ingatan agen. Cocokkan ke
  sumber asli.

## 4. Workflow

```
W1 rapikan bukti -> W2 commit, CI, Windows bersih -> W4.1 kovarians error -> W3 pilot -> W4.2+ CB-SEM -> W5 sisa v1
```
*(Sesuai D3: karena PLS-SEM dan CB-SEM sama-sama dipakai, W4.1 dikerjakan sebelum W3.)*

### W1. Rapikan bukti dan klaim (± 0,5–1 hari, mulai setelah D1)

- [x] **W1.1 Parser lavaan berhenti membuang isi diam-diam.** Lokasi: `orchestrator/semora/model/syntax.py`, lihat K1.
  Selesai bila `~~`, `:=`, `~ 1`, nilai tetap, label, dan faktor orde dua ditolak dengan `MODEL_SYNTAX_UNSUPPORTED`
  sampai benar-benar didukung, dengan tes untuk masing-masing.
- [x] **W1.2 Ketatkan tes AVE.** Lokasi: `validation/test_cbsem_integrity.py`, toleransi sekarang ±0,03.
  Selesai bila CUSL = 0,656 (listwise, n = 336) dan 0,658 (FIML, n = 344) dengan toleransi 0,001.
- [x] **W1.3 Perluas `scripts/check-packaged.py`.** Selesai bila memeriksa versi, nilai CB (CR 0,856; AVE 0,658 pada FIML),
  Bab IV, dan DOCX, serta keluar dengan kode bukan 0 saat gagal. Contoh ad hoc: `.cache/fix/packaged.py` (tidak
  menggagalkan exit code, jangan disalin mentah).
- [x] **W1.4 Snapshot regresi** untuk prinsip 4 CLAUDE.md. Selesai bila setiap jenis analisis punya snapshot di
  `validation/expected/snapshots/` dan satu angka yang diubah membuat tes gagal.
- [x] **W1.5 Determinisme lintas core.** Tes sekarang hanya pembagian potongan dan seed. Selesai bila `cores` 1, 2, dan 3
  memberi angka identik.
- [x] **W1.6 Betulkan klaim.** Komentar SHA-256 di `scripts/build-installer.ps1`, klaim "laptop mana pun" di docs/18
  sampai W1.5 lulus, centang keliru di docs/12, nama method di docs/09, dan katalog docs/16 (K3).
- [x] **W1.7** Jalankan seluruh checklist docs/17 §4, lalu bangun ulang installer bila kode berubah.

### W2. Commit, CI, Windows bersih (butuh D4 untuk Windows Sandbox)

- [x] **W2.1 Commit.** Selesai (`70eddc5`, stage per path tanpa `.agents/`, `.claude/`, `skills-lock.json`, dan tanpa penghapusan D5).
- [x] **W2.2 Push ke `main`.** Selesai (`64d437c..70eddc5`). Pantau job CI `orchestrator`, `app`, dan `r-and-validation` di GitHub Actions.
- [ ] **W2.3 Uji installer terbaru.** Ambil artifact CI `installer` (atau bangun ulang `.\scripts\build-installer.ps1 -RSource Local`), lalu `.\scripts\test-sandbox.ps1` + checklist manual docs/11 dengan `-KeepOpen` atau di laptop tim bersih. Selesai bila laporan lulus dan checklist terisi.
- [ ] **W2.4 Periksa hasil ekspor** di Word, Excel, dan pembaca PDF.

### W3. Pilot (tim)

- [ ] 2–3 proyek nyata yang jawabannya sudah diketahui. Catat selisih angka, langkah yang membingungkan, dan waktu sampai
  model pertama (target < 10 menit).
- [ ] Ukur bootstrap 5000 di laptop 2 core (5 konstruk, n = 200, target ≤ 60 detik; 10 konstruk, n = 300, ≤ 120 detik).
- [ ] Sampai W4 selesai, batasi CB-SEM pada CFA/SEM reflektif sederhana.
- [ ] Data pilot tidak masuk repo dan tidak dikirim ke layanan luar.

### W4. CB-SEM (urut prioritas, satu butir satu ADR mulai ADR-047)

- [x] **W4.1 Kovarians error.** Alur lengkap: ModelSpec (`covariances`, sudah dirancang di docs/09), validasi, id aman,
  `cb_measurement_syntax`/`cb_model`, invariance, tabel kovarians, kanvas + tindakan dari tabel MI, provenance, simpan/buka,
  kode R, narasi. Selesai bila PoliticalDemocracy dengan kovarians residual cocok dengan tutorial lavaan
  (χ² 38,125; df 35; CFI 0,995). Jangan terapkan MI otomatis. (ADR-047)
- [x] **W4.2 Second-order.** Sekarang didukung di CB-SEM (ADR-048).
- [x] **W4.3 Multi-group, partial invariance, latent mean.** (`group_partial` dan `cb_latent_means` di `cb.invariance`, ADR-050).
- [x] **W4.4 Banding model bersarang** (`lavTestLRT` lewat `cb.compare`, ADR-051).
- [x] **W4.5 Estimator dan opsi:** MLM, GLS, ULS, WLS, DWLS, mimic, `std.lv`, pairwise, CI bias-corrected (`bca.simple`),
  serta `information` eksplisit di `cb_estimate.R` dan `cb_invariance.R` (ADR-049, menutup K6).
- [x] **W4.6 Interaksi laten** (`semTools::indProd`, ADR-052).
- [x] **W4.7 Input sintaks** lewat `lavaan::lavParseModelString` (ADR-019, ADR-053).
- [x] **W4.8 Power analysis** (MacCallum-Browne-Sugawara 1996 lewat `cb_power` / `sample.cb_power`, ADR-054).

### W5. Sisa v1 lain (urutkan menurut temuan pilot)

| ID | Pekerjaan | Acuan |
|---|---|---|
| W5.1 | Preview, tipe, dan peran kolom saat import | docs/06 |
| W5.2 | Profil tim: ambang, setting, seed, folder pembaruan (UI pengaturan); validasi file rule (`validate_profile_file`) & `setNumberLocale` sudah ada | docs/08, docs/13 |
| W5.3 | ~~Korelasi indikator (Pearson, Spearman, polikorik), Shapiro, Mahalanobis, distribusi Likert~~ (ADR-054) | docs/06 |
| W5.4 | ~~Skor dan deskriptif variabel laten, `predict_lv`~~ (ADR-054) | docs/16 |
| W5.5 | Pembaruan: cek SHA-256 selesai (`update_check.py`); sisa UI: folder di setting, pemberitahuan terlihat, tombol buka installer | docs/13, ADR-026 |
| W5.6 | Timeout per job dari `SEMORA_JOB_TIMEOUT` selesai; sisa: pool > 1 worker | docs/12 |
| W5.7 | UI: label bertumpuk di model besar, toolbar dua baris, istilah campur, batang CI dalam sel, tur, glosarium | docs/19 |
| W5.8 | Acuan tercetak untuk tabel `r_only` | ADR-030 |
| W5.9 | ~~Daftar lisensi dibangkitkan otomatis~~ (`scripts/generate-licenses.py`); sisa opsional: code signing | docs/13 |

Fitur bertanda v1.5/v2 di docs/04–06 di luar antrean ini.

## 5. Masalah yang diketahui

**K1. ~~`model.from_lavaan` merusak model tanpa pesan.~~** Sudah diperbaiki di W1.1 (`MODEL_SYNTAX_UNSUPPORTED`) dan W4.7 (`lavaan::lavParseModelString` di `cb_parse.R`); tinggal disambungkan ke UI bila editor sintaks dibuka.

**K2. ~~MI bisa dibaca tetapi tidak bisa ditindaklanjuti.~~** Sudah diperbaiki di W4.1 (tombol **Bebaskan kovarians** di `cb_mi` dan panel `ErrorCovariances` di Inspector).

**K3. docs/16 adalah rancangan, bukan katalog terpasang.** Sumber benar: `orchestrator/semora/result/catalog/*.json`.
Belum ada antara lain `lv_scores`, `lv_descriptives`, `lv_covariances`, `indicator_correlations`, `predict_lv`,
`cb_covariances`, `cb_variances`. Sebagian tabel lain ada dengan nama berbeda (`latent_correlations`,
`specific_indirect`, `cb_paths`, `cb_r2`).

**K4. Cek pembaruan sudah memeriksa SHA-256** (`update_check.py`), namun UI pengaturan folder di Settings dan tombol buka installer langsung belum dibuat (W5.5).

**K5. Status verifikasi terbatas.** 16 dari 79 tabel `verified_smartpls`, 63 `r_only`. Yang 16 pun diuji pada satu dataset,
sebagian hanya pada beberapa sel atau secara statistik (SE ±5–10%, keputusan sama). Jangan menulis "identik SmartPLS".

**K6. ~~Setting lavaan belum semuanya eksplisit.~~** Sudah diperbaiki di W4.5 (ADR-049): `mimic`, `std.lv`, dan `information` dikirim eksplisit di `cb_estimate.R` dan `cb_invariance.R`.

**K7. ~~Mengganti kolom demografi tidak membuat hasil deskriptif usang.~~** Sudah diperbaiki di `currency.ts` & `hooks.ts`.

## 6. Yang tidak boleh rusak

- Laporan memakai hasil **terbaru yang `inputs`-nya sama** dengan data dan model terbuka (ADR-044). Setting atau bagian
  model baru harus ikut provenance.
- Tutup, baru, buka, dan ganti data selalu bertanya. Autosave hanya dihapus oleh simpan atau "Jangan simpan".
- Yang tidak bisa dihitung **ditolak dengan kode error**, tidak dibuang diam-diam.
- CR dan AVE dari CFA. `semTools::AVE(dropSingle = FALSE)` wajib selama semTools 0.5-10. `htmt2 = FALSE` wajib.
- MLR/WLSMV memakai SE robust. GFI memakai rumus Jöreskog–Sörbom dan kosong pada FIML/WLSMV.
- Invariance hanya pada model pengukuran.
- `latest.json` ditulis tanpa BOM dengan key `file`.
- Nama tabel yang dibaca UI, narasi, atau rekomendasi harus ada di katalog JSON.

## 7. Cara membuktikan selesai

1. Tulis tes yang gagal, perbaiki, lalu jalankan checklist docs/17 §4 (dot-source `scripts\dev-env.ps1` dulu).
2. Uji urutan pemakaian: **hitung, ubah, hitung lagi, simpan, buka, tutup**. Tes satu run pernah hijau saat laporan salah.
3. CB-SEM diuji pada model struktural berisi konstruk satu indikator dan pada data ber-missing, bukan hanya CFA.
4. Cocokkan angka dengan panggilan paket R langsung dan sebutkan setting missing-nya.
5. Untuk UI, lihat screenshot di dua tema dan lebar 1000/1366 px. Ikuti skill antislop dan docs/19.
6. Centang fitur hanya bila tersambung dari UI sampai ekspor. RPC yang ada belum berarti fitur selesai.
7. Laporkan ke pemilik proyek dalam bahasa Indonesia, termasuk yang tidak diuji.

Alat bantu lokal (gitignored, bisa hilang, baca sebelum menjalankan): `.cache/audit/LAPORAN.md` (audit),
`.cache/fix/env.sh` (lingkungan Git Bash terisolasi), `.cache/fix/gui_p0.mjs` dan `gui_ux.mjs` (skenario klik),
`.cache/fix/packaged.py` (cek engine hasil paket).

## 8. Log kerja

Tambahkan satu baris per sesi, jangan menghapus baris lama.

| Tanggal | Dikerjakan | Bukti | Berikutnya |
|---|---|---|---|
| 2026-11-22 | Audit, perbaikan v0.2.0, installer | §2 | W1 |
| 2026-11-22 | Spesifikasi dicocokkan ke kode, catatan ini ditulis; kode tidak diubah | K1 direproduksi, AVE dicek ke semTools, bootstrap diukur | tanya D1–D4 |
| 2026-11-22 | W1.1–W1.7 selesai (tanpa commit): parser lavaan tolak `MODEL_SYNTAX_UNSUPPORTED`, AVE ±0,001, `check-packaged.py`, 11 snapshot regresi, determinisme `cores` 1/2/3, perbaikan klaim docs, rebuild installer `0.2.0` | `tsgen --check`, `ruff`, `mypy`, `pytest orchestrator` (176), `pytest validation` (102), `testthat`, `npm run check` (78 Vitest), `npm run smoke`, `build-installer.ps1` + `check-packaged.py` lulus | D2–D6 (W2: commit/PR, uji Windows bersih) |
| 2026-11-22 | W4.1 Kovarians error selesai (ADR-047, tanpa commit): `ModelSpec.covariances`, validasi, `cb_measurement_syntax`, `cb_covariances`, tombol MI di `ResultView`, panel Inspector, narasi CB | `tsgen --check`, `ruff`, `mypy`, `pytest orchestrator` (178), `test_cbsem_integrity` + `cb` snapshots (22), `npm run check` (78 Vitest) lulus; PoliticalDemocracy χ² 38,125 / df 35 / CFI 0,995 | W4.2+ (CB-SEM lanjutan) |
| 2026-11-22 | W4.2–W4.7 selesai (ADR-048–053, tanpa commit): second-order CB-SEM, partial invariance + `cb_latent_means`, `cb.compare` (`lavTestLRT`), estimator MLM/GLS/ULS/WLS/DWLS + `mimic`/`std_lv`/`pairwise`/`bca.simple`/`information` (tutup K6), interaksi laten `semTools::indProd`, dan `lavParseModelString` | `tsgen --check`, `ruff`, `mypy`, `pytest orchestrator` (179), `testthat`, `npm run check` (78 Vitest), `npm run smoke`, `test_cbsem_integrity` + `test_snapshots` lulus | W4.8 (`semPower`), W5, W2 (commit/PR & uji installer manual) |
| 2026-11-22 | W4.8 (`cb_power` / `sample.cb_power`), W5.2 dasar (`validate_profile_file`, `setNumberLocale`), W5.3 (Shapiro, korelasi indikator, Mahalanobis, Likert), W5.4 (`lv_descriptives`, `lv_covariances`, `predict_lv`), W5.5 (cek SHA-256), W5.6 (`SEMORA_JOB_TIMEOUT`), W5.9 (`generate-licenses.py`), K7 (demografi), lalu commit `70eddc5` + push ke `main` | `npm run check` (78 Vitest), `testthat`, snapshot `data.describe`/`pls.run`/`pls.predict`, `ruff`, `mypy`, `test_rpc_schema` (6) lulus; `main` di `70eddc5` | Pantau CI `main`, W2.3–W2.4 (rebuild/uji installer & ekspor), W3 (pilot), D5–D6, dan sisa W5 (W5.1, UI W5.2/W5.5/W5.7, pool W5.6, acuan W5.8) |
