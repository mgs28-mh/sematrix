# Multi-group measurement invariance (Configural, Metric, Scalar) via lavaan (ADR-028).

cb_invariance <- function(args) {
  settings <- args$settings
  df <- read_data(args$data_path)
  # The measurement model only: a labelled path would be held equal across the groups.
  syn <- cb_measurement_syntax(args$model)
  g_var <- args$model$groups$variable
  est <- if (!is.null(settings$estimator)) settings$estimator else "ML"
  miss_requested <- if (!is.null(settings$missing)) settings$missing else "fiml"
  miss <- cb_missing_method(df, syn, est, miss_requested)
  mimic_opt <- if (!is.null(settings$mimic)) settings$mimic else "lavaan"
  std_lv <- isTRUE(settings$std_lv)
  info_opt <- if (!is.null(settings$information)) settings$information else "default"

  partial_opt <- if (length(settings$group_partial) > 0) unlist(settings$group_partial) else character(0)

  ordered <- cb_ordered(args$model, settings)
  fit_step <- function(eq, partial = character(0)) {
    fit <- lavaan::cfa(
      model = syn,
      data = df,
      group = g_var,
      group.equal = eq,
      group.partial = partial,
      estimator = est,
      missing = miss,
      mimic = mimic_opt,
      std.lv = std_lv,
      information = info_opt,
      ordered = ordered
    )
    if (!isTRUE(lavaan::lavInspect(fit, "converged"))) {
      stop_code("CB_NOT_CONVERGED", "a step of the invariance test did not converge")
    }
    fit
  }

  f_conf <- fit_step(character(0))
  f_metr <- fit_step(c("loadings"), partial_opt)
  # Ordinal indicators have thresholds instead of intercepts (lavaan tutorial, ordered groups).
  f_scal <- fit_step(c("loadings", if (isTRUE(settings$ordered)) "thresholds" else "intercepts"), partial_opt)

  steps <- list(
    list(name = "Configural", fit = f_conf, prev = NULL),
    list(name = "Metric", fit = f_metr, prev = f_conf),
    list(name = "Scalar", fit = f_scal, prev = f_metr)
  )

  rows <- list()
  for (st in steps) {
    fm <- cb_fit_values(st$fit, est, c("chisq", "df", "cfi", "rmsea", "srmr"))
    d_cfi <- NA_real_
    d_chisq <- NA_real_
    d_df <- NA_integer_
    d_p <- NA_real_
    if (!is.null(st$prev)) {
      pfm <- cb_fit_values(st$prev, est, c("cfi"))
      d_cfi <- as.numeric(fm[["cfi"]] - pfm[["cfi"]])
      # The chi-square difference test comes from lavaan: plain difference for ML,
      # Satorra-Bentler (2001) scaled difference for MLR, Satorra (2000) for WLSMV.
      lrt <- lavaan::lavTestLRT(st$prev, st$fit)
      d_chisq <- as.numeric(lrt[2, "Chisq diff"])
      d_df <- as.integer(lrt[2, "Df diff"])
      d_p <- as.numeric(lrt[2, "Pr(>Chisq)"])
    }
    rows[[length(rows) + 1L]] <- list(
      st$name,
      unname(as.numeric(fm[["chisq"]])),
      as.integer(round(fm[["df"]])),
      unname(as.numeric(fm[["cfi"]])),
      unname(as.numeric(fm[["rmsea"]])),
      unname(as.numeric(fm[["srmr"]])),
      d_cfi,
      d_chisq,
      d_df,
      d_p
    )
  }

  group_levels <- unlist(args$model$groups$levels)
  construct_ids <- vapply(args$model$constructs, function(con) con$id, character(1))
  pe_scal <- lavaan::parameterEstimates(f_scal)
  lm_part <- pe_scal[pe_scal$op == "~1" & pe_scal$lhs %in% construct_ids, , drop = FALSE]
  lm_rows <- lapply(seq_len(nrow(lm_part)), function(i) {
    r <- lm_part[i, ]
    g_idx <- as.integer(r$group)
    g_label <- if (!is.na(g_idx) && g_idx >= 1L && g_idx <= length(group_levels)) group_levels[g_idx] else as.character(r$group)
    list(g_label, r$lhs, r$est, r$se, r$z, r$pvalue)
  })

  list(
    tables = list(
      cb_invariance = tbl_list(
        c("step", "chisq", "df", "cfi", "rmsea", "srmr", "delta_cfi", "delta_chisq", "delta_df", "delta_p"),
        rows
      ),
      cb_latent_means = tbl_list(
        c("group", "construct", "est", "se", "z", "p"),
        lm_rows
      )
    ),
    meta = list(
      n = as.integer(lavaan::lavInspect(f_conf, "ntotal")),
      n_original = nrow(df),
      cells_replaced = 0L,
      converged = isTRUE(lavaan::lavInspect(f_scal, "converged")),
      missing = miss
    )
  )
}
