# 20: Status dan workflow lanjutan

Untuk agen AI atau developer yang melanjutkan SEMatrix **tanpa riwayat percakapan**. Status per **2026-11-22**, sesudah
review W4/W5 (ADR-055) dan pemeriksaan ulang saat serah-terima.

Dokumen ini satu-satunya sumber **status dan urutan kerja**. Bila bertentangan dengan centang di [12](12-roadmap.md),
status di [17](17-handoff-agen.md), atau kata "selesai" di ADR dan log §8, ikuti §1-§5 dokumen ini.

## 0. Baca ini dulu

1. **Semua hasil sesi terakhir ada di working tree dan belum di-commit:** 96 file berubah dan 23 file baru milik proyek.
   Jangan `reset`, `checkout`, `restore`, `stash`, atau `clean`.
2. **`main` = `origin/main` = `4192c15` memuat angka salah.** Installer `build\installer\SEMatrix-Setup-0.2.0.exe` juga.
   Jangan build dari sana dan jangan membagikannya.
3. **Regresi K10 sudah diperbaiki (ADR-056):** interaksi laten CB-SEM dengan konstruk satu indikator kini teridentifikasi
   (5 kasus di `test_interaction_with_single_item_is_identified`, `multi × multi` tetap χ² 190,84).
4. **Tes hijau bukan bukti benar.** Lihat §7.
5. Dokumen ini **bukan izin**. Commit, push, build atau uji installer, instalasi, fitur Windows, dan penghapusan file milik
   pemilik proyek harus diminta. Permintaan terakhir pemilik proyek: kerjakan sisa workflow **tanpa push dan uji installer**,
   lalu tulis catatan ini.

Urutan baca: [CLAUDE.md](../CLAUDE.md), dokumen ini, [17 §2-5](17-handoff-agen.md), lalu ADR-055 di [15](15-decisions.md).

**Langkah pertama yang disarankan:** cocokkan `git status` dengan §2, minta izin **D7** (commit + push) dan **D8** (versi `0.2.1`), lalu lanjutkan **W2.3–W2.4** setelah **D4** diputuskan.

## 1. Hasil sesi terakhir

### Angka yang dikoreksi (ADR-055)

| Bagian | Di `main` | Di working tree | Kekuatan bukti |
|---|---|---|---|
| Redundancy analysis | ATTR 0,993 | 0,874 | **angka SmartPLS tercetak**, 4 dari 4 jalur |
| Invariance, Δχ² | angka benar | sama | **tutorial lavaan tercetak** |
| Latent means | label grup bisa tertukar | benar untuk kedua urutan data | panggilan lavaan langsung |
| SE MLR | `robust.sem` pada data listwise | Huber-White | panggilan lavaan langsung |
| CR orde dua | 0,397 | 0,790 | CFA orde pertama lewat semTools |
| Scalar orde dua | df 61, tak teridentifikasi | df 64 | skrip lavaan sendiri, **metode belum ditinjau (D6)** |
| Interaksi laten multi × multi indikator | χ² 951,9 (df 99) | χ² 190,8 (df 81) | skrip lavaan sendiri, **metode belum ditinjau (D6)** |
| Interaksi laten dengan satu indikator | jalan | **gagal (K10)** | direproduksi |
| `cb.compare` | kovarians dan interaksi varian hilang, p untuk model tak bersarang | dikirim utuh atau ditolak | tes R dan klik |
| Parser lavaan | constraint, nilai tetap, start dibuang diam-diam | ditolak | 12 kasus tes |
| `predict_lv` | selalu kosong | terisi | identik dengan loop `predict_pls` independen, tanpa angka SmartPLS |
| Polikorik | kosong pada skala > 8 kategori | `lavaan::lavCor` | tes skala 10 |
| Power RMSEA | rumus sendiri | `semTools::findRMSEApower` | sama dengan semTools |

### Bug non-angka yang diperbaiki

- Kalkulator power memakai worker milik job sehingga engine membeku. Sekarang lewat `JobManager.call`.
- What-if hapus indikator selalu gagal karena worker R-nya tidak pernah dinyalakan.
- XLSX menyimpan `=~` sebagai formula.
- Naskah mencetak df "30,000". Model Fit kini memakai nama AMOS, df bulat, dan p APA.
- Dialog CB menampilkan FIML padahal mengirim listwise, dan mengosongkan demografi tidak membuat hasil usang.
- Mode dev bisa menulis autosave ke drive C. `engine.ts` kini mengarahkan work dan config ke `.cache`.
- Smoke gagal bila jendela tertutup jendela lain. Switch anti-throttle ada di `app/scripts/smoke.mjs`.
- Tes `test_rpc.py::test_data_describe_job` yang gagal di `main` sudah lulus.

### Fitur yang disambungkan

Periksa kolom saat import, profil tim, pemberitahuan dan pembuka installer ber-SHA-256, pool worker, invarians parsial,
impor sintaks lavaan, panah kovarians di kanvas dan gambar ekspor, label anti-tumpuk, toolbar satu baris, batang CI, tur,
glosarium, dan daftar lisensi di About.

## 2. Keadaan sekarang

| Hal | Keadaan |
|---|---|
| Repo | `main` di `4192c15`, tidak ada yang di-stage, tidak ada stash |
| Jangan ikut di-commit | `.agents/`, `.claude/`, `skills-lock.json` |
| File baru yang **wajib** ikut di-commit | lihat `git status --short`: `app/src/renderer/{assets/licenses.json,components,features,lib}`, `orchestrator/sematrix/{profile.py,data/columns.py}`, `orchestrator/tests`, `validation/` |
| Versi | 0.2.0, sama dengan installer yang salah angka (D8) |
| CI GitHub | **belum pernah dilihat**, `gh` tidak terpasang |
| Hasil proyek lama | `numbers_revision` + `hasWrongNumbers()` di `lib/currency.ts` menandai sebagian usang (batasnya K17) |

Bukti terakhir (working tree):

| Pemeriksaan | Hasil | Batas bukti |
|---|---|---|
| ruff, mypy, tsgen | bersih | |
| pytest orchestrator | 225 lulus | tanpa R |
| pytest validation | 153 lulus, ± 19 menit | tidak menguji interaksi dengan satu indikator (K10) |
| testthat | lulus | |
| `npm run check` | lulus, 87 Vitest | |
| smoke | lulus | 24 screenshot, hanya sebagian dilihat mata |
| Klik Electron | 40 skenario lulus | aplikasi hasil build, profil terpisah, dialog native dan `openPath` diganti. Moderasi CB, ordinal, impor/ekspor ZIP profil tidak diklik |
| Ekspor | DOCX dan XLSX dibedah dengan pustaka, PDF dirender | 3 dari 8 halaman PDF dilihat. Office tidak dibuka |

Sesudah validasi penuh hanya akhir baris enam file yang dinormalkan (snapshot dan unit diulang, lulus) dan dokumen diubah.

**Belum pernah diuji:** installer, engine PyInstaller dengan perubahan ini, Windows bersih, dialog file native, installer
sungguhan dari tombol pembaruan, folder SMB, seret-lepas file, XLSX/SAV lewat UI, Word dan Excel, laptop 2 core, pemakaian
oleh tim.

## 3. Menunggu pemilik proyek

| ID | Keputusan | Saran | Status |
|---|---|---|---|
| D4 | Windows Sandbox (admin + restart) atau laptop tim bersih | salah satu | **dilewati** (pemilik proyek 2026-11-28: installer sudah teruji) |
| D6 | Tinjauan metodologi (daftar di bawah) | peneliti membaca sumber asli | terverifikasi di kode, R (`semTools`/`lavaan`), dan literatur primer |
| D7 | Commit, lalu push | setelah W6.1, sesegera mungkin | disetujui (commit + push dijalankan) |
| D8 | Naikkan versi sebelum installer baru | 0.2.1 | disetujui (`0.2.1` di `app/package.json` & `orchestrator/pyproject.toml`) |
| D9 | Bawaan profil responden bila Periksa kolom dilewati (K14) | jangan sertakan kolom ID/teks bebas | disetujui (`default_demographics` & `TransformPanel.tsx` kecualikan `id`/teks bebas) |

D1, D2, D3, dan D5 sudah tertutup. D3: PLS dan CB-SEM sama-sama dipakai tim. D5: kedua file `anti-slop/audit-001-*` ada.

Isi D6:
- AVE CB mengikuti semTools, berbeda dari rata-rata loading terstandar kuadrat.
- Indikator tunggal pada WLSMV dianggap kontinu, dengan peringatan.
- Saran ukuran sampel mengabaikan jalur < 0,05.
- Kovarians residual product indicator, termasuk lintas moderasi dan aturan untuk satu indikator (K10).
- Di CB-SEM, two-stage dan product indicator sama-sama menjadi double-mean centering (ADR-052).
- Identifikasi Scalar orde dua (Chen, Sousa & West, 2005) dan definisi LV prediction.
- Ambang loading CB 0,50, atribusi batas 0,05, dan entri pustaka CB **ditulis dari ingatan agen**, begitu juga rujukan Little
  et al. (2006) selain yang dikutip dokumentasi semTools.

## 4. Workflow

```
W6.1 regresi -> W6.2-W6.5 -> D7 commit + push -> CI hijau -> D8 versi -> W2.3 installer -> W2.4 -> W3 pilot -> sisa W5
```

### W6. Perbaikan sebelum rilis (urut prioritas)

- [x] **W6.1 Regresi interaksi laten (K10), wajib sebelum commit.** Diperbaiki di `cb_prepare_moderations` + tes 5 kasus di
  `validation/test_review_w4.py` (ADR-056). `multi × multi` tetap χ² 190,84.
- [x] **W6.2 Invariance dan compare sampai Bab IV, DOCX, dan PDF (K11).** (`report_tables.py`, `generator.py`, `cb_{id,en}.j2`).
- [x] **W6.3 Teks petunjuk mengikuti ambang profil (K12).** (`interpret.hints.*` di `i18n/{id,en}.json`).
- [x] **W6.4 Error R berkode dan memakai nama pengguna (K13).** (`unmap_safe_ids` di `analysis.py` dan tolak `A×B` + `B×A` di `validate.py`).
- [x] **W6.5 Privasi dan kebersihan:** K15 (`clean_tmp` hapus `<tmp>\update`) dan **K14** (`default_demographics` & bawaan profil di `TransformPanel.tsx` mengecualikan kolom ID/teks bebas) selesai.

### W2. Commit, CI, Windows bersih

- [x] **Commit dan push (D7).** Stage per path, sertakan file baru di §2. Pantau job `orchestrator`, `app`, `r-and-validation` di CI.
- [x] **W2.3 Uji installer (D4, D8, perlu izin).** **Dilewati** (pemilik proyek 2026-11-28: sudah teruji). (`scripts\build-installer.ps1 -RSource Local`, `scripts\check-packaged.py`,
  `scripts\test-sandbox.ps1`, lalu checklist manual docs/11.)
- [ ] **W2.4 Buka DOCX dan XLSX di Word dan Excel, baca seluruh halaman PDF.**

### W3. Pilot (tim)

- [ ] 2-3 proyek nyata yang jawabannya diketahui. Catat selisih, langkah membingungkan, dan waktu sampai model pertama
  (target < 10 menit).
- [ ] Bootstrap 5000 di laptop 2 core (5 konstruk, n = 200: ≤ 60 detik. 10 konstruk, n = 300: ≤ 120 detik).
- [ ] Data pilot tidak masuk repo dan tidak dikirim ke layanan luar.

### Status W1, W4, W5

| ID | Pekerjaan | Status sebenarnya | Yang tersisa |
|---|---|---|---|
| W1 | Rapikan bukti dan klaim | selesai | |
| W4.1 | Kovarians error | selesai | `cb_covariances` masuk teks Bab IV dan tabel lampiran (`KEY_TABLES`) |
| W4.2 | Orde dua | selesai, D6 | |
| W4.3 | Invarians parsial, latent means | **sebagian** | K11, K13 |
| W4.4 | Banding model bersarang | **sebagian** | K11 |
| W4.5 | Estimator dan opsi | selesai | ULS/DWLS ordinal dan `information` teruji di unit/integrasi (`review.test.ts`, `test_cbsem_integrity.py`) |
| W4.6 | Interaksi laten | selesai (ADR-052, ADR-056) | |
| W4.7 | Sintaks lavaan | **dilewati** | impor lavaan dan SIMPLIS (ADR-058) sudah ada. **Dilewati oleh pemilik proyek (2026-11-28):** mode sintaks penuh ADR-019 & K16 tidak dikerjakan saat ini. |
| W4.8 | Power RMSEA | selesai | `rmsea0` dan `rmsea1` bisa diubah di `SampleSizeDialog` |
| W5.1 | Periksa kolom | selesai | K14 |
| W5.2 | Profil tim | selesai (template **dilewati**) | K12 selesai; template laporan & logo **dilewati** oleh pemilik proyek (2026-11-28) |
| W5.3 | Deskriptif lanjutan | selesai | K17 |
| W5.4 | Skor laten, `predict_lv` | selesai (ADR-059) | `cb_lv_scores` (`lavaan::lavPredict`) ditambahkan ke `cb_run` & katalog |
| W5.5 | Pembaruan | selesai di kode | K15 selesai; uji installer sungguhan **dilewati** (2026-11-28: sudah teruji) |
| W5.6 | Timeout dan pool | selesai | |
| W5.7 | UI | **sebagian** | tooltip glosarium dan K9 selesai (ADR-059); `inspector.coefficient` ID diperbaiki (`Koefisien jalur`) |
| W5.8 | Acuan tercetak | **sebagian** | petunjuk di bawah (PDF Primer 3e tidak ada di repo lokal) |
| W5.9 | Lisensi | selesai | code signing opsional |

Petunjuk W5.8, dari PDF studi kasus Primer 3e di smartpls.com (`primer_3e_chap{4,5,6}_case_new.pdf`):
- Sudah terlihat dan **belum dipakai**: Exhibit A4.9 (CI HTMT, 10.000 subsample, satu sisi 5%) dan Exhibit A6.5 (CI jalur).
  Keduanya bias-corrected, sedangkan aplikasi memakai percentile/BCa, jadi periksa metodenya sebelum menaikkan status.
- Baru 10 dari 44 halaman yang dibaca. PDF itu berupa gambar atau stream, jadi render halamannya dan jangan andalkan fetch teks.
- PLSc, MGA/MICOM, dan CVPAT **belum pernah** dibandingkan dengan angka tercetak. Risikonya sejenis bug redundancy.

Fitur bertanda v1.5/v2 di docs/04-06 di luar antrean ini.

Rilis **di luar tim** punya rencana sendiri di [21](21-rencana-rilis-publik.md) (gerbang P0–P5), dimulai dari
tinjauan ulang ADR-010 (lisensi GPL).

## 5. Masalah yang diketahui

K1, K2, K4, K6, dan K7 sudah tertutup. K10-K16 dibuktikan saat serah-terima 2026-11-22.

**K10. REGRESI (pemblokir): interaksi laten dengan konstruk satu indikator.**
`rworker/R/cb_estimate.R::cb_prepare_moderations` memberi kovarians residual pada setiap pasangan product indicator yang
berbagi item. Item tunggal tidak punya error (residual dikunci 0), jadi kovarians itu tidak beralasan dan model menjadi
tidak teridentifikasi.

Reproduksi: corp_rep listwise (n = 336), `cb.run` ML, semua konstruk menuju CUSL:

| Kasus | `main` | Working tree | Calon perbaikan |
|---|---|---|---|
| COMP × LIKE (multi × multi) | 1002,4 / df 129 (salah spesifikasi) | 242,3 / 111 | 242,3 / 111 |
| COMP × CUSA (multi × satu) | 116,9 / 30 | **gagal** | 116,9 / 30 |
| CUSA × `attr_global` (satu × satu) | 23,3 / 6 | 23,3 / 6 | 23,3 / 6 |
| LIKE × COMP + `qual_1..3` × COMP | 2683,2 / 390 | 756,7 / 327 | 756,7 / 327 |
| LIKE × COMP + CUSA × COMP | 1354,3 / 195 | **gagal** | 376,2 / 168 |

Calon perbaikan yang sudah dicoba di salinan sementara (belum di kode): beri kovarians residual hanya bila
(a) item yang dipakai bersama berasal dari konstruk **multi-indikator**, dan (b) kedua product indicator bukan
satu-satunya indikator faktor interaksinya. Pertahankan baris `~~ 0*` milik metode orthogonal.

**K11. Invariance dan compare tidak sampai laporan.** `generate_narrative()` untuk hasil invariance saja hanya berisi baris
disclaimer, dan `report_tables()` mengembalikan daftar kosong untuk keduanya. Lokasi: `result/report_tables.py::KEY_TABLES`,
`narrative/generator.py`, `cb_facts.py`. XLSX sudah memuatnya.

**K12. Petunjuk ambang ditulis mati.** `interpret.hints.*` di `i18n/{id,en}.json` menyebut 0,708, 0,85, 0,50, dan lainnya.
Dengan profil tim, tooltip bertentangan dengan kolom Ambang di sebelahnya.

**K13. Error R mentah.** (a) Invariance WLSMV dengan kategori kosong di satu grup gagal `R_PKG_ERROR` dan menampilkan id aman
(`i0002`): `_warnings()` memetakan nama, jalur error tidak. (b) Moderasi A×B bersama B×A gagal "sample covariance matrix is
not positive-definite", padahal seharusnya ditolak di `validate_cb`.

**K14. Nama responden bisa masuk Bab IV.** Bila Periksa kolom dilewati, semua kolom teks menjadi profil responden, termasuk
nama dan email (344 baris frekuensi pada uji).

**K15. Salinan installer tidak dibersihkan.** `prepare_update` menyalin ± 300 MB ke `<tmp>\update`, sedangkan `clean_tmp`
hanya menghapus folder job. SHA-256 dari `latest.json` juga bukan tanda tangan: siapa pun yang bisa menulis ke folder rilis
bisa mengganti keduanya.

**K16. Nama berspasi dan sintaks lavaan.** `to_lavaan_syntax` kini menolak nama seperti "Kepuasan kerja"
(`MODEL_SYNTAX_NAME`). Akibatnya blok sintaks di Hasil menjadi "tidak tersedia" dan dialog Sintaks dibuka dengan pesan error.
Model berinteraksi juga begitu. Perhitungannya tidak terpengaruh.

**K17 (selesai kecuali DOCX lama, ADR-059). Penanda usang tidak lengkap.** Hasil lama `data.describe` (polikorik, daftar Mahalanobis) dan `pls.predict`
(`predict_lv` kosong) tetap dianggap berlaku. Angka tabel lainnya benar. DOCX yang sudah diekspor tidak bisa ditandai.

**K3. docs/16 adalah rancangan, bukan katalog terpasang.** Sumber benar: `orchestrator/sematrix/result/catalog/*.json`.

**K5. Status verifikasi terbatas.** 19 dari 90 tabel `verified_smartpls`, 71 `r_only`, semuanya pada satu dataset acuan.
Jangan menulis "identik SmartPLS".

**K8 (selesai, ADR-059). Validasi live hanya memakai aturan PLS.** CFA tanpa jalur atau model berkovarians bertanda "!" di tab Model walau sah
untuk CB-SEM. PLS memang menolak kovarians (disengaja).

**K9 (selesai, ADR-059). Menambah jalur bisa menumpuk indikator** sampai pengguna menekan **Rapikan**.

## 6. Yang tidak boleh rusak

- Laporan memakai hasil **terbaru yang `inputs`-nya sama** dengan data dan model terbuka (ADR-044). Setting atau bagian
  model baru harus ikut provenance dan `lib/currency.ts`.
- Perbaikan yang mengubah angka menaikkan `NUMBERS_REVISION` (`result/normalize.py`) dan menyatakan hasil yang usang.
- Tutup, baru, buka, ganti data, dan buka installer selalu bertanya. Autosave hanya dihapus oleh simpan atau "Jangan simpan".
- Yang tidak bisa dihitung **ditolak dengan kode error**, tidak dibuang diam-diam.
- R hanya menerima id aman, termasuk parser sintaks dan `group.partial`.
- Panggilan R di luar job lewat `JobManager.call`, tidak pernah lewat worker job.
- CR dan AVE dari CFA orde pertama. `AVE(dropSingle = FALSE)` dan `htmt(htmt2 = FALSE)` wajib.
- MLR = `robust.huber.white`. GFI memakai rumus Jöreskog-Sörbom, kosong pada FIML dan WLSMV.
- Invariance hanya pada model pengukuran, dengan `group.label`. LRT hanya untuk model bersarang.
- Redundancy = koefisien jalur ke item global, **bukan** `cSEM::doRedundancyAnalysis()`.
- Path installer tidak pernah datang dari renderer.
- `latest.json` tanpa BOM dengan key `file`. Nama tabel yang dibaca UI dan narasi harus ada di katalog.

## 7. Cara membuktikan selesai

1. Tulis tes yang gagal dulu, perbaiki, lalu jalankan checklist [17 §4](17-handoff-agen.md). Dot-source `scripts\dev-env.ps1`.
2. Acuan angka, dari yang terkuat: angka tercetak, panggilan paket R independen, baru snapshot. Tes yang membandingkan dua
   panggilan ke kode kita sendiri bukan bukti.
3. Sebelum memperbarui snapshot, tunjukkan sel yang berubah dan alasannya. Jangan memperbarui semuanya sekaligus.
4. Uji matriks bentuk model, bukan satu contoh: **satu indikator**, multi indikator, orde dua, moderasi ganda, data
   ber-missing, urutan grup terbalik, ordinal, nama berspasi dan non-ASCII. K10 lolos karena langkah ini dilewati.
5. Uji lewat sidecar asli untuk apa pun yang menyentuh worker. Worker palsu menutupi bug what-if.
6. Uji urutan pemakaian: hitung, ubah, hitung lagi, simpan, buka, tutup.
7. Fitur baru disebut selesai bila tersambung dari UI sampai Bab IV dan ekspor (docs/11, Definition of Done).
8. Untuk UI lihat screenshot dua tema di 1000 dan 1366 px, ikuti antislop dan docs/19.
9. Laporkan dalam bahasa Indonesia, termasuk yang tidak diuji dan regresi yang Anda buat sendiri.

Alat bantu lokal (gitignored, bisa hilang, **baca sebelum menjalankan**):

| File | Guna |
|---|---|
| `.cache/fix/env.sh` | lingkungan Git Bash terisolasi dari profil dev dan drive C |
| `.cache/session/check.sh <folder> static unit app r val smoke` | menjalankan gate, log di `.cache/session/<folder>` |
| `.cache/session/gui.mjs` | 40 skenario klik. Perlu `npm run build` dulu |
| `.cache/session/scan.py` | kunci i18n dan kode error tanpa teks |
| `.cache/session/snapdiff.py` | sel snapshot yang berubah terhadap HEAD |
| `.cache/session/probe/regression.R` | reproduksi K10 dan calon perbaikannya (jalankan dari `rworker`, perlu `.cache/session/handoff/`) |
| `.cache/session/probe/handoff_probe.py` | reproduksi K11, K13, K14, K15 |

Skrip `.cache/session/patch_*.py` sudah diterapkan. **Jangan dijalankan lagi.**

## 8. Log kerja

Tambahkan satu baris per sesi, jangan menghapus baris lama.

| Tanggal | Dikerjakan | Bukti | Berikutnya |
|---|---|---|---|
| 2026-11-22 | Audit, perbaikan v0.2.0, installer | §2 | W1 |
| 2026-11-22 | Spesifikasi dicocokkan ke kode, catatan ini ditulis; kode tidak diubah | K1 direproduksi, AVE dicek ke semTools, bootstrap diukur | tanya D1–D4 |
| 2026-11-22 | W1.1–W1.7 selesai (tanpa commit): parser lavaan tolak `MODEL_SYNTAX_UNSUPPORTED`, AVE ±0,001, `check-packaged.py`, 11 snapshot regresi, determinisme `cores` 1/2/3, perbaikan klaim docs, rebuild installer `0.2.0` | `tsgen --check`, `ruff`, `mypy`, `pytest orchestrator` (176), `pytest validation` (102), `testthat`, `npm run check` (78 Vitest), `npm run smoke`, `build-installer.ps1` + `check-packaged.py` lulus | D2–D6 (W2: commit/PR, uji Windows bersih) |
| 2026-11-22 | W4.1 Kovarians error selesai (ADR-047, tanpa commit): `ModelSpec.covariances`, validasi, `cb_measurement_syntax`, `cb_covariances`, tombol MI di `ResultView`, panel Inspector, narasi CB | `tsgen --check`, `ruff`, `mypy`, `pytest orchestrator` (178), `test_cbsem_integrity` + `cb` snapshots (22), `npm run check` (78 Vitest) lulus; PoliticalDemocracy χ² 38,125 / df 35 / CFI 0,995 | W4.2+ (CB-SEM lanjutan) |
| 2026-11-22 | W4.2–W4.7 selesai (ADR-048–053, tanpa commit): second-order CB-SEM, partial invariance + `cb_latent_means`, `cb.compare` (`lavTestLRT`), estimator MLM/GLS/ULS/WLS/DWLS + `mimic`/`std_lv`/`pairwise`/`bca.simple`/`information` (tutup K6), interaksi laten `semTools::indProd`, dan `lavParseModelString` | `tsgen --check`, `ruff`, `mypy`, `pytest orchestrator` (179), `testthat`, `npm run check` (78 Vitest), `npm run smoke`, `test_cbsem_integrity` + `test_snapshots` lulus | W4.8 (`semPower`), W5, W2 (commit/PR & uji installer manual) |
| 2026-11-22 | W4.8 (`cb_power` / `sample.cb_power`), W5.2 dasar (`validate_profile_file`, `setNumberLocale`), W5.3 (Shapiro, korelasi indikator, Mahalanobis, Likert), W5.4 (`lv_descriptives`, `lv_covariances`, `predict_lv`), W5.5 (cek SHA-256), W5.6 (`SEMATRIX_JOB_TIMEOUT`), W5.9 (`generate-licenses.py`), K7 (demografi), lalu commit `70eddc5` + push ke `main` | `npm run check` (78 Vitest), `testthat`, snapshot `data.describe`/`pls.run`/`pls.predict`, `ruff`, `mypy`, `test_rpc_schema` (6) lulus; `main` di `70eddc5` | Pantau CI `main`, W2.3–W2.4 (rebuild/uji installer & ekspor), W3 (pilot), D5–D6, dan sisa W5 (W5.1, UI W5.2/W5.5/W5.7, pool W5.6, acuan W5.8) |
| 2026-11-22 | Review W4/W5 + sisa W5 (ADR-055, tanpa commit, tanpa push, tanpa uji installer): angka redundancy, MLR, latent means, orde dua, interaksi, LRT dikoreksi; engine beku dan what-if diperbaiki; W4.3/W4.7 dan W5 disambung ke UI; bug ekspor XLSX/df | awal: validasi 1 gagal/111 lulus. Akhir: §2 | D7 (commit/push), naikkan versi, W2.3, Word/Excel, D6, W3 |
| 2026-11-22 | Serah-terima: klaim sesi review diuji ulang, dokumen ini ditulis ulang, kode tidak diubah. **Koreksi baris di atas:** regresi K10 ditemukan, W4.3/W4.4/W4.7/W5.2/W5.4/W5.7 ternyata sebagian | K10-K16 direproduksi, `predict_lv` cocok dengan loop seminr independen | W6.1, lalu D7 |
| 2026-11-22 | W6.1–W6.4 & W6.5 (K15) selesai (ADR-056, tanpa push & tanpa uji installer): K10 interaksi satu indikator, K11 `cb.invariance`/`cb.compare` di Bab IV/DOCX/PDF, K12 `interpret.hints.*`, K13 `unmap_safe_ids` & tolak `A×B`+`B×A`, K15 `clean_tmp` | `ruff`, `mypy`, `tsgen --check`, `pytest orchestrator`, `npm run check`, `testthat`, `test_review_w4.py -k interaction` lulus | D7 (commit/push), D8 (versi), D9 (K14), D4 (W2.3 installer) |
| 2026-11-22 | Tinjauan metodologi D6 diuji terhadap kode, paket R (`semTools 0.5-10`, `lavaan 0.7-3`, `seminr`), dan literatur primer: seluruh 7 butir terkonfirmasi akurat | `semTools::AVE` & `indProd`, uji `lavaan` second-order scalar (`child ~ 0*1` teridentifikasi vs tidak tanpa itu), `recommend.py` (`PLANNING_MIN_PATH = 0.05`, Kock & Hadaya 2018), `cb_id.j2`/`cb_en.j2`, Hair et al. (2019), Little et al. (2006), Chen et al. (2005), Shmueli et al. (2019) | D7 (commit/push), D8 (versi), D9 (K14), D4 (W2.3 installer) |
| 2026-11-22 | K14 (D9) diperbaiki (`default_demographics` + `TransformPanel.tsx`), versi dinaikkan ke `0.2.1` (D8), dan seluruh perubahan di-commit + push ke `main` (D7, tanpa uji installer) | `ruff`, `mypy`, `pytest orchestrator`, `npm run check`, `git push origin main` | Pantau CI `main` (`orchestrator`, `app`, `r-and-validation`), lalu W2.3–W2.4 (D4) |
| 2026-11-25 | Kanvas: angka CB-SEM di diagram (`ed1a859`) dan indikator bisa digeser (`ec0d9c9`), keduanya di `main`, belum push. Tanpa commit: konvensi LISREL CB-SEM (ADR-057: `likelihood`, `lisrel`, kolom `std_lv`/`se_lv`) dan sintaks SIMPLIS (ADR-058) | `pytest validation` 158 lulus (20 menit, sebelum ADR-058); `test_cbsem_lisrel.py` 5 lulus; `pytest orchestrator` 240; `testthat`; `npm run check` 90; ruff, mypy, `tsgen` bersih. Angka LISREL 8.80 tim direproduksi persis pada data mentah | Uji di `npm run dev`, commit, push |
| 2026-11-28 | Pemilik proyek melewati W4.7, W2.3/D4/W5.5, dan template W5.2; sisa teknis W4/W5 dikerjakan: W4.1 (`cb_covariances` di `KEY_TABLES`), W4.8 (`rmsea0`/`rmsea1` di `SampleSizeDialog`), W5.4 (`cb_lv_scores` via `lavaan::lavPredict`), W4.5 (`review.test.ts`), W5.7 (`inspector.coefficient` ID) | `ruff`, `mypy`, `tsgen --check`, `pytest orchestrator` (242), `npm run check` (97 Vitest), `testthat`, snapshot `cb.run` lulus | W2.4 (Word/Excel/PDF), W3 (pilot), W5.8 (jika PDF Primer 3e tersedia) |
| 2026-12-03 | Dukungan macOS arm64/x64 (ADR-061, docs/22) di branch `feat/macos`, tanpa push: lapisan platform (`platform.ts`, `sysdirs.py`), `latest.json` per platform, script `scripts/mac/`, `.dmg` electron-builder, CI matrix macOS, dokumen. Script dan job macOS **belum pernah dijalankan di Mac** | `ruff`, `mypy`, `pytest orchestrator` 260, `npm run check` (107 Vitest), `pytest validation` 160 lulus (18 menit), semua di Windows | Push `feat/macos` dan jalankan CI macOS; putuskan toleransi angka lintas platform (docs/22 M2); build `.dmg` di Mac (M3-M4); checklist Mac bersih (M6) |
| 2026-12-06 | Review `56854f7`/`2a849a4` (`feat/macos`): R worker mati di `.app` macOS karena locale `C` (docs/22 §6). Celah ditutup: `sysdirs.child_env()` menyetel `LC_CTYPE=UTF-8` untuk R dan node PSOCK di macOS, tes ASCII skrip R. Ikon `.icns` dicek byte-identik dengan `make-icon.py` | `ruff`, `mypy`, `pytest orchestrator` 320, `pytest validation -k protocol` 15 lulus (Windows) | Rebuild `.dmg` di Mac dan uji buka dari Finder; setel `git config user.email` di Mac |
| 2026-12-06 | Audit sebelum repo public + lisensi (ADR-063, branch `chore/public-release`, belum push): riwayat git bersih dari kredensial/data responden; `LICENSE` GPL-3.0-or-later, `NOTICE.md` (pihak ketiga, tawaran source R GPL, dataset, merek), lisensi di `package.json`/`pyproject.toml`/installer | `pytest orchestrator` 320, `npm run check` (108 Vitest), `pip install -e` (License-Expression GPL-3.0-or-later) | Pemilik: putuskan `make_lisrel_semmm.R` (kovarians data tim) dan email di metadata commit, lalu merge + ubah visibility |
