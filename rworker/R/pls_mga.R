# Multi-group analysis (MGA) and MICOM via cSEM (docs/04-spec-pls-sem.md, ADR-036).

#' fn "pls_mga": args = list(data_path, model, settings).
pls_mga <- function(args) {
  model <- args$model
  settings <- args$settings
  g_var <- model$groups$variable
  levels <- unlist(model$groups$levels)
  raw <- read_data(args$data_path)
  raw <- raw[!is.na(raw[[g_var]]) & raw[[g_var]] %in% levels, , drop = FALSE]

  ind_cols <- setdiff(names(raw), g_var)
  if (identical(settings$missing, "casewise")) {
    keep <- stats::complete.cases(raw[, ind_cols, drop = FALSE])
    raw <- raw[keep, , drop = FALSE]
  }
  prep <- prepare_data(raw[, ind_cols, drop = FALSE], settings$missing)
  df <- prep$data
  df[[g_var]] <- as.character(raw[[g_var]])

  scheme <- switch(settings$weighting,
    path = "path",
    factor = "factorial",
    stop_code("SETTING_INVALID", paste0("unknown weighting scheme: ", settings$weighting))
  )
  nboot <- as.integer(settings$nboot)
  nperm <- as.integer(if (!is.null(settings$nperm)) settings$nperm else nboot)
  seed <- as.integer(settings$seed)
  alpha <- as.numeric(if (!is.null(settings$alpha)) settings$alpha else 0.05)

  res <- cSEM::csem(
    .data = df,
    .model = csem_syntax(model, common_factors = FALSE),
    .id = g_var,
    .approach_weights = "PLS-PM",
    .PLS_weight_scheme_inner = scheme,
    .iter_max = as.integer(settings$max_iter),
    .tolerance = settings$stop,
    .PLS_modes = csem_modes(model),
    .disattenuate = FALSE
  )

  progress(0.1, NULL)
  micom <- cSEM::testMICOM(res, .R = nperm, .seed = seed)
  progress(0.5, NULL)
  mgd <- cSEM::testMGD(
    res,
    .R_permutation = nperm,
    .R_bootstrap = nboot,
    .approach_mgd = c("Chin", "Keil", "Nitzl", "Henseler"),
    .seed = seed
  )
  progress(1.0, 0)

  # MICOM Step 2: compositional invariance (p >= alpha means invariance holds).
  s2_names <- names(micom$Step2$Test_statistic)
  micom_s2_rows <- list()
  for (k in seq_along(s2_names)) {
    pair <- strsplit(s2_names[k], "_", fixed = TRUE)[[1]]
    stat_vec <- micom$Step2$Test_statistic[[k]]
    p_vec <- micom$Step2$P_value$none[[k]]
    for (con in names(stat_vec)) {
      pv <- unname(p_vec[[con]])
      micom_s2_rows[[length(micom_s2_rows) + 1]] <- list(
        pair[1], pair[2], con, unname(stat_vec[[con]]), pv, is.finite(pv) && pv >= alpha
      )
    }
  }

  # MICOM Step 3: equality of composite means and variances.
  extract_s3 <- function(part) {
    pnames <- names(part$Test_statistic)
    rows <- list()
    for (k in seq_along(pnames)) {
      pair <- strsplit(pnames[k], "_", fixed = TRUE)[[1]]
      stat_vec <- part$Test_statistic[[k]]
      p_vec <- part$P_value$none[[k]]
      for (con in names(stat_vec)) {
        pv <- unname(p_vec[[con]])
        rows[[length(rows) + 1]] <- list(
          pair[1], pair[2], con, unname(stat_vec[[con]]), pv, is.finite(pv) && pv >= alpha
        )
      }
    }
    rows
  }
  micom_s3_mean_rows <- extract_s3(micom$Step3$Mean)
  micom_s3_var_rows <- extract_s3(micom$Step3$Var)

  # MGA group path comparisons across all pairs of levels.
  pair_names <- names(mgd$Henseler$P_value$none)
  mga_rows <- list()
  for (k in seq_along(pair_names)) {
    pname <- pair_names[k]
    pair <- strsplit(pname, "_", fixed = TRUE)[[1]]
    g1 <- pair[1]
    g2 <- pair[2]
    e1 <- res[[g1]]$Estimates$Path_estimates
    e2 <- res[[g2]]$Estimates$Path_estimates
    p_hen <- mgd$Henseler$P_value$none[[pname]]
    p_chi <- mgd$Chin$P_value$none[[pname]]
    p_kei <- mgd$Keil$P_value$none[[pname]]
    p_nit <- mgd$Nitzl$P_value$none[[pname]]
    for (p in model$paths) {
      param <- paste0(p$to, " ~ ", p$from)
      v1 <- unname(e1[p$to, p$from])
      v2 <- unname(e2[p$to, p$from])
      mga_rows[[length(mga_rows) + 1]] <- list(
        g1, g2, p$from, p$to, v1, v2, v1 - v2,
        unname(p_hen[[param]]), unname(p_chi[[param]]),
        unname(p_kei[[param]]), unname(p_nit[[param]])
      )
    }
  }

  list(
    tables = list(
      mga_group_paths = tbl_list(
        c("group_1", "group_2", "from", "to", "est_1", "est_2", "diff",
          "p_henseler", "p_chin", "p_keil", "p_nitzl"),
        mga_rows
      ),
      micom_step2 = tbl_list(
        c("group_1", "group_2", "construct", "correlation", "p", "invariant"),
        micom_s2_rows
      ),
      micom_step3_mean = tbl_list(
        c("group_1", "group_2", "construct", "diff", "p", "invariant"),
        micom_s3_mean_rows
      ),
      micom_step3_var = tbl_list(
        c("group_1", "group_2", "construct", "diff", "p", "invariant"),
        micom_s3_var_rows
      )
    ),
    meta = list(
      n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced,
      nboot = nboot, nperm = nperm, seed = seed
    )
  )
}
