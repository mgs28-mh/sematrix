# PLS algorithm via seminr (docs/04-spec-pls-sem.md). All statistics come from seminr;
# this module only translates the model and reshapes the output.

build_seminr_model <- function(model) {
  # Lower-order constructs first: seminr builds a two-stage HOC from their scores.
  ordered <- c(Filter(function(con) is.null(con$higher_order), model$constructs),
               Filter(function(con) !is.null(con$higher_order), model$constructs))
  constructs <- lapply(ordered, function(con) {
    weights <- if (identical(con$mode, "formative")) seminr::mode_B else seminr::mode_A
    if (!is.null(con$higher_order)) {
      return(seminr::higher_composite(
        con$id, dimensions = unlist(con$higher_order$children), method = seminr::two_stage,
        weights = weights
      ))
    }
    seminr::composite(con$id, unlist(con$indicators), weights = weights)
  })
  # Moderation (docs/04): seminr names the term "<iv>*<moderator>"; the orchestrator already added
  # the paths moderator -> dv and term -> dv to model$paths.
  for (m in model$moderations) {
    method <- switch(m$method,
      two_stage = seminr::two_stage,
      product_indicator = seminr::product_indicator,
      orthogonal = seminr::orthogonal,
      stop_code("MODEL_INVALID_MODERATION", paste0("unknown moderation method: ", m$method))
    )
    constructs[[length(constructs) + 1]] <- seminr::interaction_term(
      iv = m$iv, moderator = m$moderator, method = method
    )
  }
  paths <- lapply(model$paths, function(p) seminr::paths(from = p$from, to = p$to))
  list(
    measurement = do.call(seminr::constructs, constructs),
    structural = do.call(seminr::relationships, paths)
  )
}

inner_weighting <- function(name) {
  switch(name,
    path = seminr::path_weighting,
    factor = seminr::path_factorial,
    stop_code("SETTING_INVALID", paste0("unknown weighting scheme: ", name))
  )
}

estimate_seminr <- function(data, model, settings) {
  sm <- build_seminr_model(model)
  seminr::estimate_pls(
    data = data,
    measurement_model = sm$measurement,
    structural_model = sm$structural,
    inner_weights = inner_weighting(settings$weighting),
    missing = seminr::mean_replacement,
    missing_value = NA,
    maxIt = as.integer(settings$max_iter),
    stopCriterion = as.integer(round(-log10(settings$stop)))
  )
}

#' fn "pls_estimate": args = list(data_path, model, settings).
pls_estimate <- function(args) {
  model <- args$model
  settings <- args$settings
  prep <- prepare_data(read_data(args$data_path), settings$missing)
  fit <- estimate_seminr(prep$data, model, settings)
  s <- summary(fit)
  ids <- vapply(model$constructs, function(con) con$id, character(1))

  path_rows <- lapply(model$paths, function(p) list(p$from, p$to, fit$path_coef[p$from, p$to]))
  f2_rows <- lapply(model$paths, function(p) list(p$from, p$to, s$fSquare[p$from, p$to]))

  loading_rows <- list()
  weight_rows <- list()
  vif_outer_rows <- list()
  for (pair in outer_pairs(model)) {
    item <- pair[1]
    con <- pair[2]
    vif <- s$validity$vif_items[[con]]
    loading_rows[[length(loading_rows) + 1]] <- list(item, con, fit$outer_loadings[item, con])
    weight_rows[[length(weight_rows) + 1]] <- list(item, con, fit$outer_weights[item, con])
    v <- if (!is.null(vif) && item %in% names(vif)) unname(vif[[item]]) else NA_real_
    vif_outer_rows[[length(vif_outer_rows) + 1]] <- list(item, con, v)
  }

  endogenous <- colnames(s$paths)
  r2_rows <- lapply(endogenous, function(k) list(k, s$paths["R^2", k], s$paths["AdjR^2", k]))
  ic_rows <- lapply(endogenous, function(k) list(k, s$it_criteria["BIC", k], s$it_criteria["AIC", k]))

  vif_inner_rows <- list()
  for (to in names(s$vif_antecedents)) {
    v <- s$vif_antecedents[[to]]
    for (from in names(v)) vif_inner_rows[[length(vif_inner_rows) + 1]] <- list(from, to, unname(v[[from]]))
  }

  rel <- unclass(s$reliability)
  rel_rows <- lapply(ids, function(k) {
    list(k, rel[k, "alpha"], rel[k, "rhoA"], rel[k, "rhoC"], rel[k, "AVE"])
  })

  slope_rows <- simple_slopes(model, fit)
  specific_rows <- lapply(mediation_routes(model), function(route) {
    list(route_id(route), route[1], route[length(route)], route_product(fit$path_coef, route))
  })

  scores <- fit$construct_scores
  lv_desc <- psych::describe(scores, type = 2)
  lv_names <- colnames(scores)
  lv_desc_rows <- lapply(seq_along(lv_names), function(j) {
    list(
      lv_names[j], as.integer(lv_desc$n[j]), lv_desc$mean[j], lv_desc$median[j],
      lv_desc$min[j], lv_desc$max[j], lv_desc$sd[j], lv_desc$kurtosis[j], lv_desc$skew[j]
    )
  })
  lv_cov <- stats::cov(scores)
  # Scores per case, labelled with the row number in the data file: casewise deletion keeps the
  # row names of the cases it keeps, so a row still points at its respondent (W5.4).
  case_scores <- scores
  rownames(case_scores) <- rownames(prep$data)

  max_iter <- as.integer(settings$max_iter)
  converged <- fit$iterations < max_iter
  extras <- pls_csem_extras(prep$data, model, settings, fit)
  list(
    tables = list(
      path_coefficients = tbl_list(c("from", "to", "value"), path_rows),
      effects_indirect_total = tbl_list(c("from", "to", "value"), matrix_to_edges(s$total_indirect_effects)),
      effects_total = tbl_list(c("from", "to", "value"), matrix_to_edges(s$total_effects)),
      outer_loadings = tbl_list(c("indicator", "construct", "value"), loading_rows),
      outer_weights = tbl_list(c("indicator", "construct", "value"), weight_rows),
      r_squared = tbl_list(c("construct", "r2", "r2_adj"), r2_rows),
      f_squared = tbl_list(c("from", "to", "value"), f2_rows),
      reliability = tbl_list(c("construct", "alpha", "rho_a", "rho_c", "ave"), rel_rows),
      htmt = tbl_matrix(s$validity$htmt),
      htmt2 = tbl_matrix(extras$htmt2),
      fornell_larcker = tbl_matrix(s$validity$fl_criteria),
      cross_loadings = tbl_matrix(s$validity$cross_loadings),
      vif_outer = tbl_list(c("indicator", "construct", "vif"), vif_outer_rows),
      vif_inner = tbl_list(c("from", "to", "vif"), vif_inner_rows),
      model_selection = tbl_list(c("construct", "bic", "aic"), ic_rows),
      specific_indirect = tbl_list(c("route", "from", "to", "value"), specific_rows),
      latent_correlations = tbl_matrix(s$descriptives$correlations$constructs),
      lv_descriptives = tbl_list(
        c("construct", "n", "mean", "median", "min", "max", "sd", "excess_kurtosis", "skewness"),
        lv_desc_rows
      ),
      lv_covariances = tbl_matrix(lv_cov),
      lv_scores = tbl_matrix(case_scores),
      model_fit = tbl_list(c("measure", "saturated", "estimated"), extras$model_fit),
      simple_slopes = tbl_list(c("moderator", "iv", "dv", "level", "slope"), slope_rows),
      algorithm = tbl_list(
        c("iterations", "converged", "stop_criterion"),
        list(list(fit$iterations, converged, settings$stop))
      )
    ),
    meta = list(
      n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced,
      converged = converged, iterations = fit$iterations
    )
  )
}

#' Simple slopes of iv -> dv at moderator = -1 SD, mean, +1 SD (standardized scores):
#'   slope(w) = b_iv + b_interaction * w,  w in {-1, 0, 1}
#' (Hair et al., 2022, ch. 7; Aiken & West, 1991). seminr's slope_analysis() only draws a plot,
#' so the three slopes are computed here from seminr's path coefficients.
simple_slopes <- function(model, fit) {
  rows <- list()
  for (m in model$moderations) {
    dv <- NULL
    for (p in model$paths) if (identical(p$from, m$term)) dv <- p$to
    b_iv <- fit$path_coef[m$iv, dv]
    b_int <- fit$path_coef[m$term, dv]
    for (w in c(-1, 0, 1)) {
      rows[[length(rows) + 1]] <- list(m$moderator, m$iv, dv, w, b_iv + b_int * w)
    }
  }
  rows
}

#' (indicator, construct) pairs of the measurement model. For a two-stage higher-order construct
#' the "indicators" are its lower-order constructs (seminr reports their loadings on the HOC).
outer_pairs <- function(model) {
  out <- list()
  for (con in model$constructs) {
    items <- if (!is.null(con$higher_order)) unlist(con$higher_order$children) else unlist(con$indicators)
    for (item in items) out[[length(out) + 1]] <- c(item, con$id)
  }
  out
}
