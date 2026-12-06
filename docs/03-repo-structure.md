# 03 — Struktur Repo

```
sem/
├─ CLAUDE.md
├─ README.md
├─ docs/
├─ app/                              # Electron + React (TypeScript)
│  ├─ package.json
│  ├─ electron-builder.yml           # extraResources: orchestrator/, r/ (R portable + library)
│  └─ src/
│     ├─ main/
│     │  ├─ index.ts
│     │  ├─ orchestrator-manager.ts  # spawn sidecar Python, RPC client, restart
│     │  ├─ ipc.ts
│     │  └─ project-io.ts            # .smtr
│     ├─ preload/index.ts
│     ├─ shared/rpc-types.ts         # generated dari JSON Schema
│     └─ renderer/
│        ├─ i18n/{id,en}.json
│        ├─ stores/
│        ├─ lib/format.ts            # satu-satunya pemformat angka di layar (ADR-021)
│        └─ features/
│           ├─ project-explorer/  data-view/  model-canvas/  syntax-editor/
│           ├─ run-dialogs/  results/  interpretation/  narrative/  compare/
│           └─ r-console/            # opsional: Run R script
├─ orchestrator/
│  ├─ pyproject.toml
│  └─ sematrix/
│     ├─ __main__.py
│     ├─ analysis.py                 # titik masuk analisis (run_pls, ...) untuk RPC dan tes validasi
│     ├─ errors.py  paths.py         # error berkode stabil; lokasi Rscript, rworker, tmp
│     ├─ sysdirs.py                  # satu-satunya cabang per OS: folder data, Rscript dev, kill tree (ADR-061)
│     ├─ rpc/{server.py, dispatcher.py, schemas/}
│     ├─ jobs/{queue.py, rworker_client.py}
│     ├─ data/{importers.py, cache.py, transforms.py, jobdata.py}   # jobdata.py: Parquet per job ber-id aman
│     ├─ model/{spec.py, validate.py, syntax_lavaan.py, syntax_seminr.py,
│     │         ids.py}              # ids.py: pemetaan nama kolom/konstruk ↔ id aman (ADR-016)
│     ├─ adapters/                   # satu file per (fitur × paket)
│     │  ├─ pls_seminr.py            # estimate, bootstrap, predict, HOC, moderasi
│     │  ├─ pls_csem.py              # PLSc, fit, MGA, MICOM, IPMA, GSCA, nonlinear
│     │  ├─ cb_lavaan.py             # cfa/sem, fit, MI, residual, bootstrap
│     │  ├─ cb_semtools.py           # invariance, reliability, power
│     │  └─ extras.py                # NCA, MVN, mice, semPower, modsem
│     ├─ result/{model.py, normalize.py, catalog/*.json}   # katalog tabel (ADR-018)
│     ├─ interpret/{rules/*.yaml, rules.schema.json, engine.py, recommend.py}
│     ├─ narrative/{templates/id/, templates/en/, generator.py}
│     ├─ export/{format.py, docx.py, xlsx.py, html.py}     # format.py: satu-satunya pemformat angka (ADR-021)
│     ├─ diagnostics.py              # paket diagnostik (ADR-027)
│     └─ settings.py                 # default meniru SmartPLS
├─ rworker/
│  ├─ renv.lock                      # versi paket terkunci
│  ├─ worker.R                       # loop NDJSON stdin/stdout, dispatch ke fungsi
│  ├─ R/
│  │  ├─ io.R                        # baca Parquet (nanoparquet), tulis hasil, penanda protokol @@SEMATRIX@@
│  │  ├─ prepare.R                   # prepare_data(): satu-satunya perlakuan missing (ADR-015)
│  │  ├─ resample.R                  # bootstrap berpotongan + statistik ringkas (ADR-013/014)
│  │  ├─ tables.R                    # helper: matriks/df → tabel standar
│  │  ├─ pls_estimate.R  pls_bootstrap.R  pls_predict.R  pls_cvpat.R  pls_quality.R
│  │  ├─ pls_fit.R  pls_plsc.R  pls_redundancy.R       # cSEM: model fit, PLSc, redundancy
│  │  ├─ pls_hoc.R  pls_moderation.R  pls_mga.R  pls_micom.R  pls_ipma.R  pls_gsca.R
│  │  ├─ cb_fit.R  cb_reliability.R  cb_bootstrap.R  cb_invariance.R  cb_modsem.R
│  │  ├─ data_describe.R  data_missing.R
│  │  └─ extra_nca.R  extra_power.R
│  └─ tests/testthat/
├─ validation/
│  ├─ datasets/
│  ├─ scenarios/*.yaml
│  ├─ r/                             # script R referensi independen untuk crosscheck
│  ├─ expected/
│  │  ├─ literature/                 # angka SmartPLS/lavaan tercetak: buku Hair, artikel (+ halaman/tabel, ADR-030)
│  │  └─ snapshots/                  # snapshot output app untuk tes regresi
│  └─ test_*.py
└─ scripts/
   ├─ build-r-portable.ps1           # unduh R, ekstrak, renv::restore ke library portable, pangkas
   ├─ build-orchestrator.ps1         # PyInstaller
   ├─ gen-rpc-types.ts
   ├─ build-installer.ps1
   ├─ write-latest.py                # gabung latest.json per platform (ADR-061)
   └─ mac/                           # macOS (ADR-061): build-r-portable.sh, relocate_macho.py, build-engine.sh, build-app.sh
```

## Catatan struktur yang sudah ada (2026-11-14)
- `app/`: main dan preload dikompilasi `tsc` (`tsconfig.node.json` → `dist-electron/`), renderer dibangun Vite
  (`vite.config.mts` → `dist/`). `scripts/{dev,start,smoke}.mjs` menyalakan Electron. Renderer saat ini:
  `App.tsx`, `store.ts` (Zustand), `features/{DataPanel,ModelPanel,Canvas,RunPanel,ResultPanel}.tsx`,
  `lib/{format,model,tables,layout,overlay}.ts`, `i18n/{id,en}.json`. Tipe RPC di `src/shared/rpc-types.ts` masih ditulis tangan.
- `scripts/dev-env.ps1` (Windows) dan `scripts/dev-env.sh` (macOS): mengarahkan semua cache dan file sementara ke
  `.cache/` di repo.
- Lapisan platform (ADR-061): `app/src/main/platform.ts` dan `orchestrator/sematrix/sysdirs.py` adalah satu-satunya tempat
  yang bercabang per OS. Kode analisis, adapter, interpretasi, narasi, ekspor, dan renderer tidak memuat `if platform`.
- `.cache/`, `.venv/`, `r/`, `node_modules/` tidak di-commit.

## Aturan dependensi
- `adapters/` adalah satu-satunya tempat yang tahu nama fungsi dan struktur output paket R.
  Jika paket R mengganti API, cukup adapter dan modul R terkait yang diubah.
- Modul R tidak tahu tentang `Result` atau i18n. Modul R mengembalikan tabel mentah bernama standar.
- `interpret/` dan `narrative/` hanya membaca `Result`. Pengecualiannya `recommend.py`, yang boleh memanggil ulang job untuk what-if.
