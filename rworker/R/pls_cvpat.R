# Two-model CVPAT comparison via cSEM::testCVPAT (ADR-033).

#' fn "pls_cvpat": args = list(data_path, model, model2, settings).
pls_cvpat <- function(args) {
  settings <- args$settings
  prep <- prepare_data(read_data(args$data_path), settings$missing)
  scheme <- switch(settings$weighting,
    path = "path",
    factor = "factorial",
    stop_code("SETTING_INVALID", paste0("unknown weighting scheme: ", settings$weighting))
  )
  fit_csem <- function(m) {
    cSEM::csem(
      .data = prep$data,
      .model = csem_syntax(m, common_factors = FALSE),
      .approach_weights = "PLS-PM",
      .PLS_weight_scheme_inner = scheme,
      .iter_max = as.integer(settings$max_iter),
      .tolerance = settings$stop,
      .PLS_modes = csem_modes(m),
      .disattenuate = FALSE
    )
  }
  res1 <- fit_csem(args$model)
  res2 <- fit_csem(args$model2)
  folds <- as.integer(if (!is.null(settings$folds)) settings$folds else 10L)
  seed <- as.integer(settings$seed)
  cv <- cSEM::testCVPAT(
    .object1 = res1,
    .object2 = res2,
    .cv_folds = folds,
    .seed = seed
  )
  rows <- list(list(
    "Model 1 vs Model 2",
    unname(as.numeric(cv$test_statistic)),
    as.integer(cv[["degrees of freedom"]]),
    unname(as.numeric(cv$p_value)),
    as.character(cv$Testtype)
  ))
  list(
    tables = list(
      cvpat_comparison = tbl_list(c("comparison", "t", "df", "p", "test_type"), rows)
    ),
    meta = list(
      n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced,
      folds = folds, seed = seed
    )
  )
}
