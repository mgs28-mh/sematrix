# PLS model fit via cSEM (docs/04): SRMR, d_ULS, d_G, chi-square, NFI for the saturated and the
# estimated model, as SmartPLS 4 reports them. seminr has no model fit, so cSEM is the source of
# this one table (ADR-015). cSEM re-estimates the model on the same prepared data matrix; its
# path coefficients are compared with seminr's and a difference is reported as ENGINE_MISMATCH.

#' cSEM model syntax. For PLS model fit (`common_factors = FALSE`), every construct is a composite
#' (`<~`) with Mode A / B set by .PLS_modes, reproducing seminr (spike, docs/04 sec. 5).
#' For PLSc (`common_factors = TRUE`), reflective and single-item constructs are common factors
#' (`=~`) so cSEM disattenuates them, while formative constructs remain composites (`<~`).
csem_syntax <- function(model, common_factors = FALSE) {
  measurement <- vapply(model$constructs, function(con) {
    op <- if (common_factors && !identical(con$mode, "formative")) " =~ " else " <~ "
    paste0(con$id, op, paste(unlist(con$indicators), collapse = " + "))
  }, character(1))
  targets <- unique(vapply(model$paths, function(p) p$to, character(1)))
  structural <- vapply(targets, function(to) {
    from <- vapply(Filter(function(p) identical(p$to, to), model$paths), function(p) p$from, character(1))
    paste0(to, " ~ ", paste(from, collapse = " + "))
  }, character(1))
  paste(c(measurement, structural), collapse = "\n")
}

csem_modes <- function(model) {
  stats::setNames(
    lapply(model$constructs, function(con) if (identical(con$mode, "formative")) "modeB" else "modeA"),
    vapply(model$constructs, function(con) con$id, character(1))
  )
}

csem_model_fit <- function(res) {
  measure <- function(f) c(f(res, .saturated = TRUE), f(res, .saturated = FALSE))
  rows <- list(
    c(list("SRMR"), as.list(measure(cSEM::calculateSRMR))),
    c(list("d_ULS"), as.list(measure(cSEM::calculateDL))),
    c(list("d_G"), as.list(measure(cSEM::calculateDG))),
    c(list("Chi-square"), as.list(measure(cSEM::calculateChiSquare))),
    # cSEM computes NFI for the estimated model only.
    list("NFI", NA_real_, cSEM::calculateNFI(res))
  )
  lapply(rows, function(r) lapply(r, function(v) if (is.numeric(v)) unname(v) else v))
}

csem_htmt2 <- function(res) {
  htmt <- tryCatch(
    cSEM::calculateHTMT(res, .type_htmt = "htmt2", .only_common_factors = FALSE)$htmts,
    error = function(e) NULL
  )
  if (is.null(htmt)) {
    return(matrix(numeric(0), nrow = 0, ncol = 0, dimnames = list(character(0), character(0))))
  }
  m <- unclass(as.matrix(htmt))
  m[upper.tri(m, diag = TRUE)] <- NA_real_
  m
}

FIT_TOLERANCE <- 1e-5

#' Model fit and HTMT2 via a single cSEM estimation. Models with moderation or HOC are skipped.
pls_csem_extras <- function(data, model, settings, fit) {
  empty_mat <- matrix(numeric(0), nrow = 0, ncol = 0, dimnames = list(character(0), character(0)))
  hoc <- any(vapply(model$constructs, function(con) !is.null(con$higher_order), logical(1)))
  if (length(model$moderations) > 0 || hoc) {
    return(list(model_fit = list(), htmt2 = empty_mat))
  }
  scheme <- switch(settings$weighting, path = "path", factor = "factorial", "path")
  res <- cSEM::csem(
    .data = data, .model = csem_syntax(model), .approach_weights = "PLS-PM",
    .PLS_weight_scheme_inner = scheme, .iter_max = as.integer(settings$max_iter),
    .tolerance = settings$stop, .PLS_modes = csem_modes(model), .disattenuate = FALSE
  )
  est <- res$Estimates$Path_estimates
  diffs <- vapply(model$paths, function(p) abs(est[p$to, p$from] - fit$path_coef[p$from, p$to]), numeric(1))
  if (max(diffs) > FIT_TOLERANCE) {
    warning(sprintf("[ENGINE_MISMATCH] cSEM and seminr path coefficients differ by up to %.2g", max(diffs)))
  }
  list(model_fit = csem_model_fit(res), htmt2 = csem_htmt2(res))
}

pls_model_fit <- function(data, model, settings, fit) {
  pls_csem_extras(data, model, settings, fit)$model_fit
}
