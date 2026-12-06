# SEMatrix

**SEMatrix** is an offline-first desktop workbench for **PLS-SEM**, **PLSc**, and **CB-SEM** research — from data import and model drawing to statistical estimation in R and a traceable Chapter IV draft in Indonesian or English.

- **Version:** `0.2.1`
- **Target platform:** Windows desktop (Electron + React UI, Python orchestrator, bundled R 4.4.3)
- **Web Docs & Landing Page:** [`site/`](site/index.html) (auto-deployed via [GitHub Pages workflow](.github/workflows/pages.yml))
- **User Guide (ID):** [docs/18-panduan-pengguna.md](docs/18-panduan-pengguna.md)
- **Project Status & Workflow:** [docs/20-status-dan-workflow.md](docs/20-status-dan-workflow.md)

---

## Key Capabilities

### PLS-SEM & PLSc (`seminr`, `cSEM`)
- **PLS Algorithm & Bootstrapping:** outer loadings/weights, composite reliability ($\alpha$, $\rho_A$, $\rho_c$), AVE, HTMT, VIF, path coefficients, $R^2$, $f^2$, model fit (SRMR, NFI), and Percentile / BCa confidence intervals.
- **Consistent PLS (PLSc):** disattenuated estimates and bootstrap inference for reflective constructs.
- **Prediction & Comparison:** **PLSpredict** ($Q^2_{\text{predict}}$, RMSE, MAE vs LM benchmark), **Redundancy Analysis** for formative constructs, **MGA / MICOM** multi-group comparison, and **CVPAT** model comparison.
- **Actionable Diagnostics:** indicator-drop what-if simulation, HTMT cross-loading lookup, and sample size calculator (Kock & Hadaya, 2018 inverse square root).

### CB-SEM (`lavaan`, `semTools`)
- **Estimators & Missing Data:** `ML`, `MLR` (Huber-White robust SE & scaled/robust fit indices), `WLSMV` (ordinal/polychoric with `lavCor`), `FIML`, and Bollen-Stine bootstrap $p$-value.
- **Advanced Models:** second-order CFA, error covariances (with Modification Indices suggestions), `lavaan` syntax import, latent interactions (`semTools::indProd` double-mean centering & residual centering), multi-group measurement invariance (Configural → Metric → Scalar + partial invariance & latent means), and nested LRT model comparison (`lavTestLRT`).

### Traceable Chapter IV & Exports
- **Interactive Manuscript:** every calculated number in the generated Indonesian/English Chapter IV draft links back to its exact table, row, column, and run settings.
- **Exports:** APA 7 Word (`.docx`), PDF (`.pdf`), full Excel workbook (`.xlsx` with formula-injection protection), and reproducible read-only R scripts (`seminr` / `lavaan`).

---

## Verification & Honesty Scope

- Core calculations delegate to established R packages (`lavaan`, `semTools`, `seminr`, `cSEM`, `psych`, `nortest`) and are verified by unit tests, R `testthat` suites, and literature/snapshot regression tests.
- Out of 90 output tables, **19** are currently cross-checked against printed SmartPLS 4 reference figures (`verified_smartpls`) and **71** are verified against R package behavior (`r_only`) on the reference dataset. SEMatrix does **not** claim to produce identical numbers to SmartPLS across all datasets.

---

## Repository Layout

| Path | Role |
|---|---|
| [`app/`](app/) | Electron + React + TypeScript desktop UI |
| [`orchestrator/`](orchestrator/) | Python 3.13 JSON-RPC orchestrator, validation, interpretation, narrative & DOCX/PDF/XLSX export |
| [`rworker/`](rworker/) | Persistent R 4.4.3 worker (`renv.lock`) wrapping `seminr`, `cSEM`, `lavaan`, `semTools` |
| [`validation/`](validation/) | End-to-end R literature, protocol, RPC, and snapshot regression tests |
| [`site/`](site/) | Static landing page and curated Web Docs (deployed to GitHub Pages) |
| [`docs/`](docs/README.md) | Architecture, specifications, ADRs, user guide, and workflow status |
| [`scripts/`](scripts/) | Dev environment isolation (`dev-env.ps1`), installer build, and license generation |

---

## Local Development (Windows)

Before running any dev or test command, dot-source `scripts\dev-env.ps1` so caches and temporary files stay inside the repo (`.cache/`) instead of `C:\`:

```powershell
. .\scripts\dev-env.ps1
```

### Run checks

```powershell
# Python lint, types, and unit tests (no R required)
.\.venv\Scripts\ruff.exe check orchestrator
.\.venv\Scripts\mypy.exe --config-file orchestrator\pyproject.toml orchestrator\sematrix
.\.venv\Scripts\python.exe -m pytest orchestrator -q

# Electron + React typecheck, lint, format, and Vitest
npm --prefix app run check

# R unit tests (requires local R 4.4.3 + renv library)
.\r\R-4.4.3\bin\x64\Rscript.exe --vanilla -e ".libPaths(c('rworker/renv/library/windows/R-4.4/x86_64-w64-mingw32', .libPaths())); source('rworker/tests/testthat.R')"
```

### Run desktop app in dev mode

```powershell
npm --prefix app run dev
```

---

## License & Third-Party Notices

SEMatrix is free software under the **GNU General Public License v3.0 or later** ([LICENSE](LICENSE)).
It comes with no warranty: researchers remain responsible for checking every number and the generated text.

- Bundled software, its licenses, and where to get the source of the bundled GPL R components: [NOTICE.md](NOTICE.md).
- Full generated list of Python, Node, and R packages: [docs/LICENSES-generated.txt](docs/LICENSES-generated.txt)
  ([scripts/generate-licenses.py](scripts/generate-licenses.py)).
- SmartPLS, LISREL, AMOS, and SPSS are trademarks of their owners. SEMatrix is independent and not affiliated with or
  endorsed by them; the names are used only to compare published numbers and describe compatibility.
