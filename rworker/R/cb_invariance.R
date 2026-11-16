# Multi-group measurement invariance (Configural, Metric, Scalar) via lavaan (ADR-028).

cb_invariance <- function(args) {
  settings <- args$settings
  df <- read_data(args$data_path)
  syn <- cb_build_syntax(args$model)
  g_var <- args$model$groups$variable
  est <- if (!is.null(settings$estimator)) settings$estimator else "ML"
  miss <- if (!is.null(settings$missing)) settings$missing else "fiml"
  if (est == "WLSMV" && miss == "fiml") miss <- "listwise"

  fit_step <- function(eq) {
    lavaan::cfa(
      model = syn,
      data = df,
      group = g_var,
      group.equal = eq,
      estimator = est,
      missing = miss
    )
  }

  f_conf <- fit_step(character(0))
  f_metr <- fit_step(c("loadings"))
  f_scal <- fit_step(c("loadings", "intercepts"))

  steps <- list(
    list(name = "Configural", fit = f_conf, prev = NULL),
    list(name = "Metric", fit = f_metr, prev = f_conf),
    list(name = "Scalar", fit = f_scal, prev = f_metr)
  )

  rows <- list()
  for (st in steps) {
    fm <- lavaan::fitMeasures(st$fit, c("chisq", "df", "cfi", "rmsea", "srmr"))
    d_cfi <- NA_real_
    d_chisq <- NA_real_
    if (!is.null(st$prev)) {
      pfm <- lavaan::fitMeasures(st$prev, c("chisq", "cfi"))
      d_cfi <- as.numeric(fm[["cfi"]] - pfm[["cfi"]])
      d_chisq <- as.numeric(fm[["chisq"]] - pfm[["chisq"]])
    }
    rows[[length(rows) + 1L]] <- list(
      st$name,
      unname(as.numeric(fm[["chisq"]])),
      as.integer(fm[["df"]]),
      unname(as.numeric(fm[["cfi"]])),
      unname(as.numeric(fm[["rmsea"]])),
      unname(as.numeric(fm[["srmr"]])),
      d_cfi,
      d_chisq
    )
  }

  list(
    tables = list(
      cb_invariance = tbl_list(
        c("step", "chisq", "df", "cfi", "rmsea", "srmr", "delta_cfi", "delta_chisq"),
        rows
      )
    ),
    meta = list(
      n = as.integer(lavaan::lavInspect(f_conf, "ntotal")),
      n_original = nrow(df),
      cells_replaced = 0L,
      converged = isTRUE(lavaan::lavInspect(f_scal, "converged"))
    )
  )
}
