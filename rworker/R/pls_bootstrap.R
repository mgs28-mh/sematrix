# PLS bootstrapping via seminr (docs/04-spec-pls-sem.md, ADR-013, ADR-014).

#' fn "pls_bootstrap": args = list(data_path, model, settings).
#' settings adds nboot, seed, max_chunks, first_chunk, ci, tails, alpha to the algorithm settings.
pls_bootstrap <- function(args) {
  model <- args$model
  settings <- args$settings
  if (!(settings$ci %in% c("percentile", "bca"))) {
    stop_code("SETTING_INVALID", paste0("unknown confidence interval method: ", settings$ci))
  }
  alpha <- settings$alpha
  tails <- settings$tails
  prep <- prepare_data(read_data(args$data_path), settings$missing)
  fit <- estimate_seminr(prep$data, model, settings)
  s <- summary(fit)
  with_bca <- identical(settings$ci, "bca")
  # With BCa the jackknife (n extra fits) follows the bootstrap: 85 % / 15 % of the progress bar.
  progress_stage(0, if (with_bca) 0.85 else 1)
  on.exit(progress_stage(), add = TRUE)
  boot <- bootstrap_chunked(fit, as.integer(settings$nboot), as.integer(settings$seed),
                            as.integer(settings$max_chunks), as.integer(settings$first_chunk))
  a <- boot$arrays
  stat <- function(original, dist) boot_stats(original, dist, alpha, tails)

  path_rows <- lapply(model$paths, function(p) {
    c(list(p$from, p$to), stat(fit$path_coef[p$from, p$to], a$boot_paths[p$from, p$to, ]))
  })

  loading_rows <- list()
  weight_rows <- list()
  for (pair in outer_pairs(model)) {
    item <- pair[1]
    con <- pair[2]
    loading_rows[[length(loading_rows) + 1]] <- c(
      list(item, con), stat(fit$outer_loadings[item, con], a$boot_loadings[item, con, ])
    )
    weight_rows[[length(weight_rows) + 1]] <- c(
      list(item, con), stat(fit$outer_weights[item, con], a$boot_weights[item, con, ])
    )
  }

  total_rows <- lapply(matrix_to_edges(s$total_effects), function(e) {
    c(list(e[[1]], e[[2]]), stat(e[[3]], a$boot_total_paths[e[[1]], e[[2]], ]))
  })
  # Total indirect effect = total effect - direct effect, per bootstrap replication.
  indirect_rows <- lapply(matrix_to_edges(s$total_indirect_effects), function(e) {
    dist <- a$boot_total_paths[e[[1]], e[[2]], ] - a$boot_paths[e[[1]], e[[2]], ]
    c(list(e[[1]], e[[2]]), stat(e[[3]], dist))
  })

  htmt <- unclass(as.matrix(s$validity$htmt))
  htmt_rows <- list()
  for (r in rownames(htmt)) {
    for (cc in colnames(htmt)) {
      v <- suppressWarnings(as.numeric(htmt[r, cc]))
      if (!is.na(v) && r != cc) {
        htmt_rows[[length(htmt_rows) + 1]] <- c(list(r, cc), stat(v, htmt_draws(a$boot_HTMT, r, cc)))
      }
    }
  }

  specific_rows <- lapply(mediation_routes(model), function(route) {
    c(list(route_id(route), route[1], route[length(route)]),
      stat(route_product(fit$path_coef, route), route_product(a$boot_paths, route)))
  })

  keyed <- function(keys, rows) tbl_list(c(keys, BOOT_STAT_COLUMNS), rows)
  # BCa (opt-in): separate tables, like SmartPLS's "Confidence intervals bias corrected".
  bca <- if (with_bca) {
    progress_stage(0.85, 0.15)
    bca_tables(bca_intervals(prep$data, model, settings, fit, s, a, alpha, tails))
  } else {
    list()
  }
  list(
    tables = c(list(
      boot_path_coefficients = keyed(c("from", "to"), path_rows),
      boot_effects_indirect_total = keyed(c("from", "to"), indirect_rows),
      boot_effects_total = keyed(c("from", "to"), total_rows),
      boot_outer_loadings = keyed(c("indicator", "construct"), loading_rows),
      boot_outer_weights = keyed(c("indicator", "construct"), weight_rows),
      boot_htmt = keyed(c("construct_a", "construct_b"), htmt_rows),
      boot_specific_indirect = keyed(c("route", "from", "to"), specific_rows)
    ), bca),
    meta = list(
      n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced,
      converged = fit$iterations < as.integer(settings$max_iter), iterations = fit$iterations,
      nboot_requested = as.integer(settings$nboot), nboot = boot$nboot, chunks = I(boot$chunks),
      cores = boot$cores, elapsed_seconds = boot$elapsed
    )
  )
}
