# 09 — RPC API (UI ↔ Orkestrator ↔ R worker)

Protokol: **JSON-RPC 2.0**, NDJSON (satu objek JSON per baris) lewat stdin/stdout sidecar Python. Log ditulis ke stderr.
Skema sumber kebenaran: JSON Schema di `orchestrator/sematrix/rpc/schemas/`, lalu di-generate ke TypeScript (`app/src/shared/rpc-schema.ts`, di-re-export oleh `rpc-types.ts`).

## Konvensi
- Method sinkron cepat (< 200 ms) langsung mengembalikan `result`.
- Method berat mengembalikan `{job_id}`, lalu engine mengirim notifikasi:
  - `job.progress {job_id, fraction, message}`
  - `job.done {job_id, result_id}`
  - `job.failed {job_id, error}`
- Hasil besar diambil terpisah dengan `result.get {result_id, tables?: [...]}` agar tidak memblok saluran.
- Error JSON-RPC: `code` standar, ditambah `data.code` stabil (`DATA_COLUMN_NOT_FOUND`, `MODEL_CYCLE`, `MODEL_NOT_IDENTIFIED`, ...).
- Versi protokol diperiksa saat start lewat `engine.hello` → `{app_version, protocol_version, r_version, r_packages: {seminr, cSEM, lavaan, ...}, capabilities[]}`.

## Status implementasi (2026-11-16)
Sudah ada: `engine.hello`, `engine.shutdown`, `data.import` (CSV/TXT/XLSX/XLS/SAV, sinkron), `data.preview`, `data.describe` (job),
`model.validate` (PLS), `pls.run`, `pls.bootstrap`, `pls.predict`, `job.cancel`, `result.get`, `result.release`,
`interpret.evaluate`, `narrative.generate`, `export.docx`, `export.xlsx` (sinkron), `project.save`, `project.open`,
`diagnostics.export` (ADR-027), `data.transform`, `pls.plsc`, `pls.plsc_bootstrap`, `pls.mga`, `pls.redundancy`,
`pls.cvpat`, `cb.run`, `cb.invariance`, `model.to_lavaan`, `model.from_lavaan`, `interpret.recommend`, `app.check_update`,
`project.autosave`, `project.recovery_list`, `project.recovery_discard` (ADR-040). Daftar lengkap = `schemas/methods.json`. Skema setiap method ada di `schemas/methods.json`; tipe TS di-generate ke
`app/src/shared/rpc-schema.ts` dengan `python -m sematrix.rpc.tsgen` (ADR-032). Perbedaan dari tabel di bawah:
- `data.import` saat ini sinkron dan mengembalikan `dataset_id`, `rows`, `columns[{name, type, missing}]`, `options`.
- `job.progress` membawa `{job_id, fraction, eta_seconds}`.
- `job.failed` membawa `error {code, message, detail}`; job yang dibatalkan berkode `JOB_CANCELLED`.
- Error aplikasi memakai `code` −32000 dengan `data.code` stabil.

## Daftar method
| Method | Tipe | Ringkas |
|---|---|---|
| `engine.hello` | sync | handshake versi |
| `engine.shutdown` | sync | |
| `data.import` | job | path + opsi → `dataset_id`, metadata |
| `data.describe` | job | deskriptif, normalitas, missing |
| `data.transform` | sync | reverse code, compute, filter |
| `model.validate` | sync | ModelSpec → errors/warnings |
| `model.to_lavaan` | sync | ModelSpec → syntax lavaan |
| `model.from_lavaan` | sync (thread) | **hanya lavaan** → ModelSpec lewat `lavParseModelString` dengan id aman; selain yang bisa digambar ditolak |
| `profile.get` / `profile.save` / `profile.import` / `profile.export` | sync | profil tim (ADR-055) |
| `app.check_update` / `app.prepare_update` | sync (thread) | `latest.json` + salinan installer ber-SHA-256 |
| `sample.cb_power` | sync (thread) | daya uji RMSEA |
| `pls.run` | job | algoritma PLS |
| `pls.bootstrap` | job | paling banyak 5 potongan, progress per potongan + perkiraan sisa waktu (ADR-013) |
| `pls.predict` / `pls.cvpat` | job | |
| `pls.blindfolding` | job | v1.5 (ADR-023) |
| `pls.plsc` | job | |
| `pls.mga` / `pls.micom` / `pls.redundancy` | job | v1 |
| `pls.ipma` / `pls.nca` / `pls.gsca` / ... | job | v1.5+ |
| `cb.run` | job | estimator sesuai settings (termasuk `se = "bootstrap"` dan Bollen-Stine) |
| `cb.bootstrap` | — | digabung ke `cb.run` (`se = "bootstrap"` / `bollen_stine`) |
| `cb.invariance` | job | berjenjang Configural → Metric → Scalar |
| `interpret.evaluate` | sync | Result + profil rule → status per sel |
| `interpret.recommend` | job | what-if |
| `narrative.generate` | sync | Result + hipotesis → dokumen terstruktur |
| `export.docx` / `export.xlsx` / `export.html` | job | |
| `power.sample_size` | sync | |
| `job.cancel` | sync | |
| `result.get` / `result.release` | sync | |

## ModelSpec v1 (ADR-020)
```json
{
  "version": 1,
  "paradigm": "pls",
  "input_mode": "canvas",
  "syntax": null,
  "constructs": [
    {"id": "KP", "label": "Kualitas Produk", "mode": "reflective", "type": "composite",
     "indicators": ["KP1","KP2","KP3"]},
    {"id": "KUAL", "label": "Kualitas", "mode": "reflective", "type": "composite", "indicators": [],
     "higher_order": {"children": ["KP","KL"], "method": "two_stage"}}
  ],
  "paths": [{"from": "KP", "to": "KK"}, {"from": "KK", "to": "LY"}],
  "covariances": [{"a": "KP1", "b": "KP2"}],
  "moderations": [{"id": "M1", "moderator": "HG", "path": ["KP","KK"], "method": "two_stage"}],
  "groups": {"variable": "gender", "levels": ["L","P"]},
  "hypotheses": [
    {"id": "H1", "type": "direct",     "path": ["KP","KK"],       "direction": "positive"},
    {"id": "H2", "type": "indirect",   "path": ["KP","KK","LY"],  "direction": "positive"},
    {"id": "H3", "type": "moderation", "moderation": "M1",        "direction": "negative"}
  ],
  "layout": {"KP": {"x": 120, "y": 200}}
}
```
- `paradigm`: `pls` | `cb`. `input_mode`: `canvas` | `syntax` (`syntax` hanya untuk `cb`, berisi string lavaan asli).
- `mode`: `reflective` | `formative` | `single_item`. `type`: `composite` | `common_factor` (PLSc).
- `higher_order.method`: `two_stage` (default, v1) | `repeated_indicators` (v1.5). `moderations[].method`: `two_stage` (default) |
  `product_indicator` | `orthogonal`.
- `hypotheses[].direction`: `positive` | `negative` | `none` (two-tailed). Hipotesis berarah tetap diuji two-tailed kecuali
  setting one-tailed dipilih (ADR-014). Keputusan "diterima" mensyaratkan signifikan **dan** tanda sesuai arah.
- `id` konstruk ditentukan user, tetapi ke R selalu dikirim id aman (ADR-016).

## Result (ringkas)
```json
{
  "result_id": "r_...", "kind": "pls.run", "app_version": "1.0.0", "r_version": "4.4.2", "r_packages": {"seminr": "x.y.z"},
  "settings": {...}, "seed": 1234, "converged": true, "iterations": 7,
  "tables": {
    "outer_loadings": {"kind": "list", "columns": ["indicator","construct","value"],
                        "data": [["KP1","KP",0.81], ...],
                        "meta": {"format": "0.000", "source": "seminr"}},
    "htmt":           {"kind": "matrix", "columns": ["KP","KK"], "index": ["KP","KK"],
                        "data": [[null,null],[0.62,null]],
                        "meta": {"format": "0.000", "source": "seminr"}}
  },
  "warnings": [{"code": "PLS_LOW_LOADING", "params": {"indicator": "KP3", "value": 0.52}}]
}
```
`null` di tabel berarti sel tidak berlaku (bukan 0). Tabel `list` tidak punya `index`; tabel `matrix` punya `index` dan
`columns`. Angka di Result selalu mentah (presisi penuh); `meta.format` hanya petunjuk tampilan (ADR-021). Bentuk setiap tabel (`list` / `matrix`, kolom, sumber) ditetapkan oleh
katalog di [16-result-tables](16-result-tables.md). Result yang tidak sesuai katalog ditolak di normalisasi.

## Protokol internal Python ↔ R worker
UI tidak pernah berbicara langsung dengan R. Orkestrator mengirim satu request per baris ke `worker.R`:
```json
{"id": 17, "fn": "pls_bootstrap",
 "args": {"data_path": "C:/.../tmp/a1b2c3d4/data.parquet",
          "model": {"constructs": [{"id": "c001", "indicators": ["i0001","i0002"]}], "paths": [...]},
          "settings": {"weighting": "path", "max_iter": 3000, "stop": 1e-7, "missing": "mean_replacement",
                       "nboot": 5000, "max_chunks": 5, "ci": "percentile", "tails": 2, "alpha": 0.05, "seed": 1234},
          "out_dir": "C:/.../tmp/a1b2c3d4/"}}
```
Tidak ada `cores` di request. Jumlah core dan pembagian potongan adalah urusan worker dan tidak memengaruhi angka (ADR-013).

Setiap baris balasan R diawali penanda `@@SEMATRIX@@ ` (ADR-017). R membalas:
- `{"id": 17, "type": "progress", "fraction": 0.4}` (bila tersedia);
- `{"id": 17, "type": "result", "tables": {...}, "large_tables": {"lv_scores": "out_dir/lv_scores.parquet"}, "warnings": [...], "versions": {...}}`;
- `{"id": 17, "type": "error", "code": "R_PKG_ERROR", "message": "...", "call": "..."}`.

Aturan:
- Satu worker memproses satu request pada satu waktu. Paralelisme diatur oleh worker (potongan bootstrap), bukan oleh paket.
- Data selalu lewat file Parquet, bukan JSON.
- Semua angka dikirim dengan presisi penuh (`jsonlite::toJSON(digits = NA)`).
- `NA` di R menjadi `null`.
