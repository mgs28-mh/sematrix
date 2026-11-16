# CB-SEM estimation via lavaan + semTools (docs/05-spec-cb-sem.md, ADR-028).

cb_build_syntax <- function(model) {
  if (!is.null(model$lavaan_syntax) && nzchar(model$lavaan_syntax)) {
    return(model$lavaan_syntax)
  }
  lines <- character()
  for (c in model$constructs) {
    inds <- unlist(c$indicators)
    lines <- c(lines, paste0(c$id, " =~ ", paste(inds, collapse = " + ")))
  }
  paths <- model$paths
  if (length(paths) > 0) {
    # Map each edge to a unique parameter label p1, p2, ... for auto mediation `:=`
    edge_labels <- list()
    by_to <- list()
    for (idx in seq_along(paths)) {
      p <- paths[[idx]]
      lbl <- paste0("p", idx)
      edge_labels[[paste0(p$from, "->", p$to)]] <- lbl
      by_to[[p$to]] <- c(by_to[[p$to]], paste0(lbl, "*", p$from))
    }
    for (target in names(by_to)) {
      lines <- c(lines, paste0(target, " ~ ", paste(by_to[[target]], collapse = " + ")))
    }
    # Auto-generate two-step mediation `:=` parameters (X -> M -> Y)
    med_idx <- 0L
    for (p1 in paths) {
      for (p2 in paths) {
        if (identical(p1$to, p2$from)) {
          med_idx <- med_idx + 1L
          l1 <- edge_labels[[paste0(p1$from, "->", p1$to)]]
          l2 <- edge_labels[[paste0(p2$from, "->", p2$to)]]
          lines <- c(lines, paste0("ind_", p1$from, "_", p1$to, "_", p2$to, " := ", l1, "*", l2))
        }
      }
    }
  }
  paste(lines, collapse = "\n")
}

cb_run <- function(args) {
  settings <- args$settings
  df <- read_data(args$data_path)
  syn <- cb_build_syntax(args$model)
  est <- if (!is.null(settings$estimator)) settings$estimator else "ML"
  miss <- if (!is.null(settings$missing)) settings$missing else "fiml"
  if (est == "WLSMV" && miss == "fiml") {
    miss <- "listwise"
  }
  se_opt <- if (!is.null(settings$se)) settings$se else "standard"
  nboot <- as.integer(if (!is.null(settings$bootstrap)) settings$bootstrap else 200L)
  seed <- as.integer(if (!is.null(settings$seed)) settings$seed else 1234L)
  bollen <- isTRUE(settings$bollen_stine)

  fit_args <- list(
    model = syn,
    data = df,
    estimator = est,
    missing = miss,
    se = if (bollen) "bootstrap" else se_opt
  )
  if (se_opt == "bootstrap" || bollen) {
    fit_args$bootstrap <- nboot
    fit_args$iseed <- seed
    if (bollen) fit_args$test <- "bollen.stine"
  }
  has_paths <- length(args$model$paths) > 0
  fit <- if (has_paths) {
    do.call(lavaan::sem, fit_args)
  } else {
    do.call(lavaan::cfa, fit_args)
  }

  conv <- isTRUE(lavaan::lavInspect(fit, "converged"))
  iters <- as.integer(lavaan::lavInspect(fit, "iterations"))
  n_used <- as.integer(lavaan::lavInspect(fit, "nobs"))

  fm_names <- c("chisq", "df", "pvalue", "cfi", "tli", "rmsea", "rmsea.ci.lower", "rmsea.ci.upper", "srmr", "gfi", "agfi", "aic", "bic", "nfi")
  fm_raw <- lavaan::fitMeasures(fit, fm_names)
  fm_rows <- lapply(names(fm_raw), function(nm) list(nm, unname(as.numeric(fm_raw[[nm]]))))

  pe <- lavaan::parameterEstimates(fit, standardized = TRUE)
  load_df <- pe[pe$op == "=~", , drop = FALSE]
  load_rows <- lapply(seq_len(nrow(load_df)), function(i) {
    r <- load_df[i, ]
    list(r$rhs, r$lhs, r$est, r$se, r$z, r$pvalue, r$std.all)
  })
  path_df <- pe[pe$op == "~", , drop = FALSE]
  path_rows <- lapply(seq_len(nrow(path_df)), function(i) {
    r <- path_df[i, ]
    list(r$rhs, r$lhs, r$est, r$se, r$z, r$pvalue, r$std.all)
  })
  def_df <- pe[pe$op == ":=", , drop = FALSE]
  def_rows <- lapply(seq_len(nrow(def_df)), function(i) {
    r <- def_df[i, ]
    list(r$lhs, r$rhs, r$est, r$se, r$z, r$pvalue, r$std.all)
  })

  r2_raw <- lavaan::lavInspect(fit, "r2")
  r2_rows <- if (length(r2_raw) > 0) {
    lapply(names(r2_raw), function(nm) list(nm, unname(as.numeric(r2_raw[[nm]]))))
  } else {
    list()
  }

  cr_vals <- tryCatch(semTools::compRelSEM(fit), error = function(e) numeric(0))
  ave_vals <- tryCatch(semTools::AVE(fit), error = function(e) numeric(0))
  con_names <- unique(c(names(cr_vals), names(ave_vals)))
  rel_rows <- lapply(con_names, function(nm) {
    cr_v <- if (nm %in% names(cr_vals)) as.numeric(cr_vals[[nm]]) else NA_real_
    ave_v <- if (nm %in% names(ave_vals)) as.numeric(ave_vals[[nm]]) else NA_real_
    list(nm, cr_v, ave_v)
  })

  htmt_mat <- tryCatch(
    as.matrix(semTools::htmt(syn, data = df)),
    error = function(e) matrix(numeric(0), 0, 0)
  )

  mi_df <- tryCatch(
    utils::head(lavaan::modificationIndices(fit, sort. = TRUE), 20),
    error = function(e) data.frame()
  )
  mi_rows <- if (nrow(mi_df) > 0) {
    lapply(seq_len(nrow(mi_df)), function(i) {
      r <- mi_df[i, ]
      list(r$lhs, r$op, r$rhs, r$mi, r$epc, r$sepc.all)
    })
  } else {
    list()
  }

  res_mat <- tryCatch(
    as.matrix(lavaan::residuals(fit, type = "standardized")$cov),
    error = function(e) matrix(numeric(0), 0, 0)
  )

  list(
    tables = list(
      cb_fit_measures = tbl_list(c("measure", "value"), fm_rows),
      cb_loadings = tbl_list(c("indicator", "construct", "est", "se", "z", "p", "std_all"), load_rows),
      cb_paths = tbl_list(c("from", "to", "est", "se", "z", "p", "std_all"), path_rows),
      cb_defined = tbl_list(c("name", "formula", "est", "se", "z", "p", "std_all"), def_rows),
      cb_r2 = tbl_list(c("construct", "r2"), r2_rows),
      cb_reliability = tbl_list(c("construct", "cr", "ave"), rel_rows),
      cb_htmt = tbl_matrix(htmt_mat),
      cb_mi = tbl_list(c("lhs", "op", "rhs", "mi", "epc", "sepc_all"), mi_rows),
      cb_residuals = tbl_matrix(res_mat)
    ),
    meta = list(
      n = n_used,
      n_original = nrow(df),
      cells_replaced = 0L,
      iterations = iters,
      converged = conv,
      estimator = est,
      seed = seed
    )
  )
}
