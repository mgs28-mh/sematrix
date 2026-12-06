# Dokumentasi Perencanaan — SEMatrix

Aplikasi desktop tim untuk PLS-SEM & CB-SEM (GPL-3.0-or-later, ADR-063). Perhitungan memakai paket R (seminr, cSEM, lavaan, semTools),
Python sebagai orkestrator, dan Electron + React sebagai UI.

| # | Dokumen | Isi |
|---|---|---|
| 01 | [Visi produk](01-product-vision.md) | Masalah, pengguna tim, nilai, non-goals |
| 02 | [Arsitektur](02-architecture.md) | Electron ↔ Python ↔ R worker, alur job, pool, error |
| 03 | [Struktur repo](03-repo-structure.md) | Folder & modul lengkap |
| 04 | [Spesifikasi PLS-SEM](04-spec-pls-sem.md) | Setting, pemetaan fitur → seminr/cSEM, output |
| 05 | [Spesifikasi CB-SEM](05-spec-cb-sem.md) | Setting, pemetaan fitur → lavaan/semTools |
| 06 | [Data & preprocessing](06-data-preprocessing.md) | Import, missing value, deskriptif |
| 07 | [UI/UX](07-ui-ux.md) | Layout, kanvas, alur kerja, report, fitur tim |
| 08 | [Interpretasi & narasi](08-interpretation-narrative.md) | Rule threshold, rekomendasi, generator Bab IV |
| 09 | [RPC API](09-rpc-api.md) | Kontrak UI ↔ orkestrator ↔ R worker |
| 10 | [Format file proyek](10-project-file-format.md) | `.smtr` |
| 11 | [Validasi & testing](11-validation-testing.md) | Tes adapter, literatur, crosscheck, regresi |
| 12 | [Roadmap](12-roadmap.md) | Fase, milestone, v0.5, kriteria spike, estimasi (± 4,5–5 bulan) |
| 13 | [Packaging & distribusi](13-packaging-licensing.md) | Installer + R portable, distribusi internal, lisensi |
| 14 | [Referensi](14-references.md) | Literatur & sitasi paket R |
| 15 | [Keputusan (ADR)](15-decisions.md) | Log keputusan (ADR-001 s.d. ADR-055) |
| 16 | [Katalog tabel & glosarium](16-result-tables.md) | Bentuk tabel Result, susunan report ala SmartPLS/AMOS, istilah |
| 17 | [Serah-terima agen](17-handoff-agen.md) | Pola kerja per fitur, checklist, jebakan (status dan backlog di dalamnya: riwayat) |
| 18 | [Panduan pengguna](18-panduan-pengguna.md) | Panduan singkat untuk tim: alur PLS/CB-SEM, autosave, glosarium, contoh proyek |
| 19 | [Redesign UI/UX](19-ui-ux-redesign.md) | Diagnosis tampilan generik, arah desain "naskah yang bisa dilacak", wireframe, tahapan |
| 20 | [Status & workflow lanjutan](20-status-dan-workflow.md) | **Mulai di sini**: kondisi nyata, urutan kerja, keputusan tertunda, masalah yang diketahui |
| 21 | [Rencana rilis publik](21-rencana-rilis-publik.md) | Gerbang P0–P5 untuk membagikan aplikasi di luar tim: lisensi, angka, installer, dokumen, beta |
| 22 | [Rencana macOS](22-rencana-macos.md) | Fase M0–M7 untuk dukungan macOS arm64/x64: lapisan platform, CI, R portable, `.dmg`, signing |

Urutan baca untuk developer baru: 01 → 02 → 03 → 09 → 16 → 04/05 → 11 → 15.
Agen yang melanjutkan pekerjaan: CLAUDE.md → 20 → 17 §2–5 → 15.
