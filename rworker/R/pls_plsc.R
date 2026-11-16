# Consistent PLS-SEM (PLSc) and PLSc bootstrapping via cSEM (docs/04-spec-pls-sem.md, ADR-035).

estimate_csem_plsc <- function(data, model, settings) {
  scheme <- switch(settings$weighting,
    path = "path",
    factor = "factorial",
    stop_code("SETTING_INVALID", paste0("unknown weighting scheme: ", settings$weighting))
  )
  cSEM::csem(
    .data = data,
    .model = csem_syntax(model, common_factors = TRUE),
    .approach_weights = "PLS-PM",
    .PLS_weight_scheme_inner = scheme,
    .iter_max = as.integer(settings$max_iter),
    .tolerance = settings$stop,
    .PLS_modes = csem_modes(model),
    .disattenuate = TRUE
  )
}

csem_effect_rows <- function(df) {
  if (is.null(df) || nrow(df) == 0) return(list())
  lapply(seq_len(nrow(df)), function(i) {
    parts <- strsplit(as.character(df$Name[i]), " ~ ", fixed = TRUE)[[1]]
    list(parts[2], parts[1], unname(as.numeric(df$Estimate[i])))
  })
}

#' Fornell-Larcker criterion matrix following SmartPLS 4 / Hair et al. (2022, ch. 4):
#' sqrt(AVE) on the diagonal (NA for formative constructs), construct correlations below.
plsc_fornell_larcker <- function(ids, vcv, ave_vec) {
  k <- length(ids)
  m <- matrix(NA_real_, nrow = k, ncol = k, dimnames = list(ids, ids))
  for (i in seq_len(k)) {
    id_i <- ids[i]
    if (id_i %in% names(ave_vec) && is.finite(ave_vec[[id_i]])) {
      m[i, i] <- sqrt(unname(ave_vec[[id_i]]))
    }
    if (i > 1) {
      for (j in seq_len(i - 1)) {
        m[i, j] <- unname(vcv[id_i, ids[j]])
      }
    }
  }
  m
}

plsc_htmt_matrix <- function(res) {
  htmt <- cSEM::calculateHTMT(res)$htmts
  if (is.null(htmt)) {
    return(matrix(numeric(0), nrow = 0, ncol = 0, dimnames = list(character(0), character(0))))
  }
  m <- unclass(as.matrix(htmt))
  m[upper.tri(m, diag = TRUE)] <- NA_real_
  m
}

#' fn "pls_plsc": args = list(data_path, model, settings).
pls_plsc <- function(args) {
  model <- args$model
  settings <- args$settings
  prep <- prepare_data(read_data(args$data_path), settings$missing)
  res <- estimate_csem_plsc(prep$data, model, settings)
  a <- cSEM::assess(res)
  ids <- vapply(model$constructs, function(con) con$id, character(1))

  est_paths <- res$Estimates$Path_estimates
  path_rows <- lapply(model$paths, function(p) list(p$from, p$to, unname(est_paths[p$to, p$from])))
  f2_mat <- cSEM::calculatef2(res)
  f2_rows <- lapply(model$paths, function(p) list(p$from, p$to, unname(f2_mat[p$to, p$from])))

  est_load <- res$Estimates$Loading_estimates
  est_wt <- res$Estimates$Weight_estimates
  loading_rows <- list()
  weight_rows <- list()
  items <- character(0)
  for (pair in outer_pairs(model)) {
    item <- pair[1]
    con <- pair[2]
    items <- c(items, item)
    loading_rows[[length(loading_rows) + 1]] <- list(item, con, unname(est_load[con, item]))
    weight_rows[[length(weight_rows) + 1]] <- list(item, con, unname(est_wt[con, item]))
  }

  r2 <- res$Estimates$R2
  r2_adj <- res$Estimates$R2adj
  r2_rows <- lapply(names(r2), function(k) list(k, unname(r2[[k]]), unname(r2_adj[[k]])))

  vif_inner_rows <- list()
  for (to in names(res$Estimates$VIF)) {
    v <- res$Estimates$VIF[[to]]
    for (from in names(v)) {
      vif_inner_rows[[length(vif_inner_rows) + 1]] <- list(from, to, unname(v[[from]]))
    }
  }

  ave_vec <- cSEM::calculateAVE(res)
  rhoc_vec <- cSEM::calculateRhoC(res)
  rhot_vec <- cSEM::calculateRhoT(res)
  rhoa_vec <- res$Estimates$Reliabilities
  pick_rel <- function(vec, k) {
    if (!is.null(vec) && k %in% names(vec) && is.finite(vec[[k]])) unname(vec[[k]]) else NA_real_
  }
  rel_rows <- lapply(ids, function(k) {
    list(k, pick_rel(rhot_vec, k), pick_rel(rhoa_vec, k), pick_rel(rhoc_vec, k), pick_rel(ave_vec, k))
  })

  # Path_estimates is [to, from]; transpose to [from, to] for route_product().
  path_from_to <- t(est_paths)
  specific_rows <- lapply(mediation_routes(model), function(route) {
    list(route_id(route), route[1], route[length(route)], route_product(path_from_to, route))
  })

  cross_mat <- stats::cor(
    as.matrix(prep$data[, items, drop = FALSE]),
    as.matrix(res$Estimates$Construct_scores[, ids, drop = FALSE])
  )

  winfo <- res$Information$Weight_info
  iters <- as.integer(winfo$Number_iterations)
  converged <- isTRUE(winfo$Convergence_status)

  list(
    tables = list(
      plsc_path_coefficients = tbl_list(c("from", "to", "value"), path_rows),
      plsc_effects_indirect_total = tbl_list(c("from", "to", "value"), csem_effect_rows(a$Effects$Indirect_effect)),
      plsc_effects_total = tbl_list(c("from", "to", "value"), csem_effect_rows(a$Effects$Total_effect)),
      plsc_outer_loadings = tbl_list(c("indicator", "construct", "value"), loading_rows),
      plsc_outer_weights = tbl_list(c("indicator", "construct", "value"), weight_rows),
      plsc_r_squared = tbl_list(c("construct", "r2", "r2_adj"), r2_rows),
      plsc_f_squared = tbl_list(c("from", "to", "value"), f2_rows),
      plsc_reliability = tbl_list(c("construct", "alpha", "rho_a", "rho_c", "ave"), rel_rows),
      plsc_htmt = tbl_matrix(plsc_htmt_matrix(res)),
      plsc_htmt2 = tbl_matrix(csem_htmt2(res)),
      plsc_fornell_larcker = tbl_matrix(plsc_fornell_larcker(ids, res$Estimates$Construct_VCV, ave_vec)),
      plsc_cross_loadings = tbl_matrix(cross_mat),
      plsc_vif_inner = tbl_list(c("from", "to", "vif"), vif_inner_rows),
      plsc_specific_indirect = tbl_list(c("route", "from", "to", "value"), specific_rows),
      plsc_latent_correlations = tbl_matrix(res$Estimates$Construct_VCV),
      plsc_model_fit = tbl_list(c("measure", "saturated", "estimated"), csem_model_fit(res)),
      plsc_algorithm = tbl_list(
        c("iterations", "converged", "stop_criterion"),
        list(list(iters, converged, settings$stop))
      )
    ),
    meta = list(
      n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced,
      converged = converged, iterations = iters
    )
  )
}

plsc_resample_chunked <- function(res, nboot, seed, max_chunks = 5L, first_chunk = 500L) {
  n1 <- min(nboot, first_chunk)
  t0 <- proc.time()[["elapsed"]]
  b1 <- cSEM::resamplecSEMResults(
    res, .R = n1, .seed = seed, .handle_inadmissibles = "replace"
  )$Estimates$Estimates_resample$Estimates1
  dt <- max(proc.time()[["elapsed"]] - t0, 0.01)
  done <- n1
  acc <- list(
    path = b1$Path_estimates$Resampled,
    loading = b1$Loading_estimates$Resampled,
    weight = b1$Weight_estimates$Resampled,
    indirect = b1$Indirect_effect$Resampled,
    total = b1$Total_effect$Resampled
  )
  append_mat <- function(a, b) if (is.null(a) || is.null(b)) b else rbind(a, b)

  chunks <- plan_remaining_chunks(nboot - done, dt / n1, max_chunks - 1L)
  progress(done / nboot, if (length(chunks) > 0) (nboot - done) * (dt / n1) else 0)
  for (sz in chunks) {
    tc <- proc.time()[["elapsed"]]
    bc <- cSEM::resamplecSEMResults(
      res, .R = sz, .seed = seed + done, .handle_inadmissibles = "replace"
    )$Estimates$Estimates_resample$Estimates1
    acc$path <- append_mat(acc$path, bc$Path_estimates$Resampled)
    acc$loading <- append_mat(acc$loading, bc$Loading_estimates$Resampled)
    acc$weight <- append_mat(acc$weight, bc$Weight_estimates$Resampled)
    acc$indirect <- append_mat(acc$indirect, bc$Indirect_effect$Resampled)
    acc$total <- append_mat(acc$total, bc$Total_effect$Resampled)
    done <- done + sz
    rate <- (proc.time()[["elapsed"]] - tc) / sz
    progress(done / nboot, (nboot - done) * rate)
  }
  acc
}

#' fn "pls_plsc_bootstrap": args = list(data_path, model, settings).
pls_plsc_bootstrap <- function(args) {
  model <- args$model
  settings <- args$settings
  alpha <- settings$alpha
  tails <- settings$tails
  prep <- prepare_data(read_data(args$data_path), settings$missing)
  res <- estimate_csem_plsc(prep$data, model, settings)
  a <- cSEM::assess(res)

  acc <- plsc_resample_chunked(
    res, as.integer(settings$nboot), as.integer(settings$seed),
    as.integer(settings$max_chunks), as.integer(settings$first_chunk)
  )
  stat <- function(original, dist) boot_stats(original, dist, alpha, tails)

  est_paths <- res$Estimates$Path_estimates
  path_rows <- lapply(model$paths, function(p) {
    col <- paste0(p$to, " ~ ", p$from)
    c(list(p$from, p$to), stat(unname(est_paths[p$to, p$from]), acc$path[, col]))
  })

  est_load <- res$Estimates$Loading_estimates
  est_wt <- res$Estimates$Weight_estimates
  loading_rows <- list()
  weight_rows <- list()
  for (pair in outer_pairs(model)) {
    item <- pair[1]
    con <- pair[2]
    l_col <- paste0(con, " =~ ", item)
    if (!(l_col %in% colnames(acc$loading))) l_col <- paste0(con, " <~ ", item)
    w_col <- paste0(con, " <~ ", item)
    if (!(w_col %in% colnames(acc$weight))) w_col <- paste0(con, " =~ ", item)
    loading_rows[[length(loading_rows) + 1]] <- c(
      list(item, con), stat(unname(est_load[con, item]), acc$loading[, l_col])
    )
    weight_rows[[length(weight_rows) + 1]] <- c(
      list(item, con), stat(unname(est_wt[con, item]), acc$weight[, w_col])
    )
  }

  effect_boot_rows <- function(df, mat) {
    if (is.null(df) || nrow(df) == 0 || is.null(mat)) return(list())
    lapply(seq_len(nrow(df)), function(i) {
      nm <- as.character(df$Name[i])
      parts <- strsplit(nm, " ~ ", fixed = TRUE)[[1]]
      c(list(parts[2], parts[1]), stat(unname(as.numeric(df$Estimate[i])), mat[, nm]))
    })
  }
  indirect_rows <- effect_boot_rows(a$Effects$Indirect_effect, acc$indirect)
  total_rows <- effect_boot_rows(a$Effects$Total_effect, acc$total)

  path_from_to <- t(est_paths)
  specific_rows <- lapply(mediation_routes(model), function(route) {
    orig <- route_product(path_from_to, route)
    dist <- rep(1, nrow(acc$path))
    for (k in seq_len(length(route) - 1L)) {
      col <- paste0(route[k + 1L], " ~ ", route[k])
      dist <- dist * acc$path[, col]
    }
    c(list(route_id(route), route[1], route[length(route)]), stat(orig, dist))
  })

  keyed <- function(keys, rows) tbl_list(c(keys, BOOT_STAT_COLUMNS), rows)
  winfo <- res$Information$Weight_info
  list(
    tables = list(
      plsc_boot_path_coefficients = keyed(c("from", "to"), path_rows),
      plsc_boot_effects_indirect_total = keyed(c("from", "to"), indirect_rows),
      plsc_boot_effects_total = keyed(c("from", "to"), total_rows),
      plsc_boot_outer_loadings = keyed(c("indicator", "construct"), loading_rows),
      plsc_boot_outer_weights = keyed(c("indicator", "construct"), weight_rows),
      plsc_boot_specific_indirect = keyed(c("route", "from", "to"), specific_rows)
    ),
    meta = list(
      n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced,
      converged = isTRUE(winfo$Convergence_status),
      iterations = as.integer(winfo$Number_iterations),
      nboot = as.integer(settings$nboot), seed = as.integer(settings$seed)
    )
  )
}
