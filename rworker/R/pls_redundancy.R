# Redundancy analysis for formative constructs via cSEM (docs/04-spec-pls-sem.md).

#' fn "pls_redundancy": args = list(data_path, pairs, settings).
#' Each pair is list(construct = <id>, indicators = list(...), global_item = <item_id>).
pls_redundancy <- function(args) {
  settings <- args$settings
  prep <- prepare_data(read_data(args$data_path), settings$missing)
  scheme <- switch(settings$weighting,
    path = "path",
    factor = "factorial",
    stop_code("SETTING_INVALID", paste0("unknown weighting scheme: ", settings$weighting))
  )
  rows <- list()
  for (pair in args$pairs) {
    con <- pair$construct
    inds <- unlist(pair$indicators)
    g_item <- pair$global_item
    syn <- paste0(
      con, " <~ ", paste(inds, collapse = " + "), "\n",
      "GLOBAL <~ ", g_item, "\n",
      "GLOBAL ~ ", con
    )
    modes <- stats::setNames(list("modeB", "modeA"), c(con, "GLOBAL"))
    res <- cSEM::csem(
      .data = prep$data,
      .model = syn,
      .approach_weights = "PLS-PM",
      .PLS_weight_scheme_inner = scheme,
      .iter_max = as.integer(settings$max_iter),
      .tolerance = settings$stop,
      .PLS_modes = modes,
      .disattenuate = FALSE
    )
    ra <- cSEM::doRedundancyAnalysis(res)
    conv <- isTRUE(res$Information$Weight_info$Convergence_status)
    rows[[length(rows) + 1]] <- list(con, g_item, unname(ra[[con]]), conv)
  }
  list(
    tables = list(
      redundancy_analysis = tbl_list(
        c("construct", "global_item", "path_coef", "converged"), rows
      )
    ),
    meta = list(n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced)
  )
}
