# CB-SEM estimation via lavaan + semTools (docs/05-spec-cb-sem.md, ADR-028, ADR-039, ADR-044).

#' Measurement model: one `=~` line per first-order construct (pure `=~` for HTMT).
cb_htmt_syntax <- function(model) {
  first_order <- Filter(function(con) is.null(con$higher_order), model$constructs)
  lines <- vapply(first_order, function(con) {
    paste0(con$id, " =~ ", paste(unlist(con$indicators), collapse = " + "))
  }, character(1))
  paste(lines, collapse = "\n")
}

#' Constructs that LISREL scales by fixing their variance to 1 (ADR-057): the exogenous ones, i.e.
#' no path points at them and they are no dimension of a higher-order construct. Every other
#' construct keeps its first loading fixed to 1, as LISREL does for an endogenous latent
#' variable. Latent interactions keep the marker; their identification is ADR-052/056.
cb_unit_variance <- function(model) {
  targets <- vapply(model$paths, function(p) p$to, character(1))
  children <- unlist(lapply(model$constructs, function(con) con$higher_order$children))
  ids <- vapply(Filter(function(con) !isTRUE(con$is_interaction), model$constructs), function(con) con$id, character(1))
  setdiff(ids, c(targets, children))
}

#' Measurement model: first-order `=~`, second-order `=~`, plus any freed error covariances (`a ~~ b`).
#' `unit_variance`: constructs whose first loading is freed (`NA*`) and whose variance is fixed to 1.
cb_measurement_syntax <- function(model, unit_variance = character(0)) {
  first_order <- Filter(function(con) is.null(con$higher_order), model$constructs)
  higher_order <- Filter(function(con) !is.null(con$higher_order), model$constructs)
  line <- function(id, members) {
    members <- unlist(members)
    if (id %in% unit_variance) members[1] <- paste0("NA*", members[1])
    paste0(id, " =~ ", paste(members, collapse = " + "))
  }
  lines <- vapply(first_order, function(con) line(con$id, con$indicators), character(1))
  if (length(higher_order) > 0) {
    ho_lines <- vapply(higher_order, function(con) line(con$id, con$higher_order$children), character(1))
    lines <- c(lines, ho_lines)
  }
  if (length(unit_variance) > 0) lines <- c(lines, paste0(unit_variance, " ~~ 1*", unit_variance))
  out <- paste(lines, collapse = "\n")
  if (length(model$covariances) > 0) {
    cov_lines <- vapply(model$covariances, function(cov) paste0(cov$a, " ~~ ", cov$b), character(1))
    out <- paste(c(out, cov_lines), collapse = "\n")
  }
  out
}

#' Full model for cb_run, with labelled paths and the effects defined from them (ADR-028):
#'   indirect = product of the paths along a route with 1..4 mediators
#'   total    = direct path (when drawn) + all indirect routes between the same two constructs
#' `defined` says which route and effect each `:=` name stands for.
#'
#' @return list(syntax, defined = list of list(name, route, effect))
cb_model <- function(model, unit_variance = character(0)) {
  lines <- paste(c(cb_measurement_syntax(model, unit_variance), model$constraints), collapse = "\n")
  paths <- model$paths
  defined <- list()
  if (length(paths) == 0) return(list(syntax = lines, defined = defined))

  labels <- list()
  by_to <- list()
  for (k in seq_along(paths)) {
    p <- paths[[k]]
    labels[[paste0(p$from, ">", p$to)]] <- paste0("b", k)
    by_to[[p$to]] <- c(by_to[[p$to]], paste0("b", k, "*", p$from))
  }
  for (to in names(by_to)) lines <- c(lines, paste0(to, " ~ ", paste(by_to[[to]], collapse = " + ")))

  # An interaction term is not part of a route, as in PLS (resample.R).
  routes <- mediation_routes(list(moderations = model$interaction_terms, paths = paths))
  sums <- list()
  for (k in seq_along(routes)) {
    route <- routes[[k]]
    steps <- vapply(seq_len(length(route) - 1), function(i) {
      labels[[paste0(route[i], ">", route[i + 1])]]
    }, character(1))
    name <- paste0("ind", k)
    lines <- c(lines, paste0(name, " := ", paste(steps, collapse = "*")))
    defined[[length(defined) + 1]] <- list(name = name, route = route_id(route), effect = "indirect")
    ends <- paste0(route[1], ">", route[length(route)])
    sums[[ends]] <- c(sums[[ends]], paste(steps, collapse = "*"))
  }
  for (k in seq_along(sums)) {
    ends <- names(sums)[k]
    name <- paste0("tot", k)
    lines <- c(lines, paste0(name, " := ", paste(c(labels[[ends]], sums[[ends]]), collapse = " + ")))
    defined[[length(defined) + 1]] <- list(
      name = name, route = route_id(strsplit(ends, ">", fixed = TRUE)[[1]]), effect = "total"
    )
  }
  list(syntax = paste(lines, collapse = "\n"), defined = defined)
}

# Standard errors actually passed to lavaan. se = "robust" is not what MLR means: lavaan turns
# it into robust.sem on listwise data, whereas MLR is defined by Huber-White SE
# (robust.huber.white, lavaan's own default for estimator = "MLR").
cb_se_method <- function(est, se) {
  if (identical(se, "robust") && identical(est, "MLR")) "robust.huber.white" else se
}

# `likelihood` passed to lavaan, always explicit for ML (principle 3): "normal" (N, the lavaan
# default) or "wishart" (N - 1, as LISREL computes its minimum fit function chi-square, ADR-057).
# NULL for the other estimators, which have no such choice. FIML has no Wishart likelihood.
cb_likelihood <- function(settings, est, miss) {
  if (!identical(est, "ML")) return(NULL)
  value <- if (!is.null(settings$likelihood)) settings$likelihood else "normal"
  if (identical(value, "wishart") && identical(miss, "fiml")) {
    stop_code("CB_WISHART_MISSING", "the Wishart likelihood needs listwise deletion")
  }
  value
}

#' Standard error on the std.lv scale, as LISREL prints it next to a solution in which every
#' latent variable has variance 1 (ADR-057):
#'   se_lv = |std_lv / z|, i.e. se * std_lv / est
#' lavaan's std.lv estimate keeps the z of the fitted parameter, so the t value LISREL prints is
#' lavaan's z. NA for a fixed parameter (no z), as LISREL prints no SE there.
#' (lavaan::standardizedSolution(type = "std.lv") gives delta-method SEs instead, which are not
#' what LISREL prints: 0.040 instead of 0.049 for the RC <- RD path of validation/datasets/lisrel_semmm.csv.)
cb_se_lv <- function(std_lv, z) {
  if (is.null(std_lv) || is.null(z) || is.na(std_lv) || is.na(z) || z == 0) NA_real_ else abs(std_lv / z)
}

# Missing-data method actually passed to lavaan.
#
# FIML (`missing = "ml"`) always adds a mean structure. On complete data this leaves chi-square,
# CFI, TLI and RMSEA unchanged but shifts SRMR, AGFI, AIC/BIC and the standard errors (observed
# instead of expected information): HolzingerSwineford1939 CFA gives SRMR 0.060 / AGFI 0.991
# instead of the 0.065 / 0.894 printed by Rosseel (2012, lavaan tutorial). AMOS likewise
# estimates means only when data are missing. So "fiml" is used only when an observed variable
# of the model has a missing value; otherwise "listwise", which drops nothing on complete data.
# WLSMV has no FIML in lavaan and always uses "listwise".
cb_missing_method <- function(df, syn, est, miss) {
  if (identical(miss, "pairwise")) {
    return("pairwise")
  }
  if (!(est %in% c("ML", "MLR"))) {
    return("listwise")
  }
  if (miss != "fiml") {
    return(miss)
  }
  ov <- intersect(lavaan::lavNames(lavaan::lavaanify(syn), "ov"), names(df))
  if (length(ov) > 0 && !anyNA(df[, ov, drop = FALSE])) "listwise" else "fiml"
}

# `ordered` argument for lavaan, always explicit (docs/05 sec 2). With settings$ordered it is the
# indicators of the multi-indicator constructs. A single indicator stays continuous: lavaan
# identifies such a factor by fixing the residual variance to 0, which an ordinal variable does
# not have (the model was not identified; warning CB_SINGLE_ITEM_CONTINUOUS).
cb_ordered <- function(model, settings) {
  if (!isTRUE(settings$ordered)) {
    return(FALSE)
  }
  many <- Filter(function(con) length(unlist(con$indicators)) > 1, model$constructs)
  single <- Filter(function(con) length(unlist(con$indicators)) == 1, model$constructs)
  items <- unlist(lapply(many, function(con) unlist(con$indicators)))
  if (length(items) == 0) {
    stop_code("CB_NO_ORDINAL_ITEMS", "ordinal estimation needs a construct with two or more indicators")
  }
  if (length(single) > 0) {
    warning(sprintf(
      "[CB_SINGLE_ITEM_CONTINUOUS] %d single-indicator construct(s) were treated as continuous",
      length(single)
    ))
  }
  items
}

# Fit measures under their plain names. For MLR and WLSMV lavaan reports a scaled test statistic
# and robust indices next to the naive ML ones; the robust values are the ones to interpret
# (lavaan summary, Rosseel 2012; Savalei 2018 for robust CFI/RMSEA), so they are returned under
# the plain names. Falls back to the `.scaled` value when lavaan gives no robust one.
cb_fit_values <- function(fit, est, names) {
  robust <- est %in% c("MLR", "MLM", "WLSMV")
  alt <- c(
    chisq = "chisq.scaled", df = "df.scaled", pvalue = "pvalue.scaled",
    cfi = "cfi.robust", tli = "tli.robust", rmsea = "rmsea.robust",
    rmsea.ci.lower = "rmsea.ci.lower.robust", rmsea.ci.upper = "rmsea.ci.upper.robust",
    rmsea.pvalue = "rmsea.pvalue.robust"
  )
  scaled <- c(cfi = "cfi.scaled", tli = "tli.scaled", rmsea = "rmsea.scaled",
              rmsea.ci.lower = "rmsea.ci.lower.scaled", rmsea.ci.upper = "rmsea.ci.upper.scaled",
              rmsea.pvalue = "rmsea.pvalue.scaled")
  wanted <- if (robust) {
    unique(c(names, unname(alt[intersect(names, names(alt))]), unname(scaled[intersect(names, names(scaled))])))
  } else {
    names
  }
  all <- tryCatch(
    lavaan::fitMeasures(fit, wanted),
    error = function(e) {
      out <- numeric(0)
      for (k in wanted) {
        v <- tryCatch(lavaan::fitMeasures(fit, k), error = function(e2) NA_real_)
        if (length(v) == 1) out[[k]] <- v
      }
      out
    }
  )
  get <- function(key) if (key %in% names(all)) unname(as.numeric(all[[key]])) else NA_real_
  out <- vapply(names, function(nm) {
    if (!robust || !(nm %in% names(alt))) return(get(nm))
    v <- get(alt[[nm]])
    if (is.na(v) && nm %in% names(scaled)) v <- get(scaled[[nm]])
    v
  }, numeric(1))
  stats::setNames(out, names)
}

#' GFI and AGFI as AMOS reports them (ADR-028; Joreskog & Sorbom, 1986):
#'   GFI  = 1 - tr[(Sigma^-1 S - I)^2] / tr[(Sigma^-1 S)^2]
#'   AGFI = 1 - (p(p + 1) / 2 / df) (1 - GFI)
#' lavaan's `gfi` is another statistic (0.959 vs 0.943 for HolzingerSwineford1939). Defined for
#' maximum likelihood on covariances only: NA under FIML (AMOS prints none either) and WLSMV.
cb_gfi <- function(fit, est, miss) {
  none <- c(gfi = NA_real_, agfi = NA_real_)
  if (!(est %in% c("ML", "MLR")) || identical(miss, "fiml")) return(none)
  s <- unclass(lavaan::lavInspect(fit, "sampstat")$cov)
  sigma <- unclass(lavaan::fitted(fit)$cov)
  a <- solve(sigma, s)
  p <- nrow(s)
  d <- a - diag(p)
  gfi <- 1 - sum(diag(d %*% d)) / sum(diag(a %*% a))
  df <- as.numeric(lavaan::fitMeasures(fit, "df"))
  c(gfi = gfi, agfi = if (df > 0) 1 - (p * (p + 1) / 2 / df) * (1 - gfi) else NA_real_)
}

#' CR (omega, semTools::compRelSEM) and AVE (semTools::AVE) of the multi-indicator constructs,
#' always from the CFA of the measurement model. From a structural fit, compRelSEM counts only
#' the residual variance of an endogenous factor as true-score variance (0.58 instead of 0.86).
#'
#' AVE needs dropSingle = FALSE: with TRUE, semTools 0.5-10 indexes the sample variances by the
#' row numbers of the full loading matrix, so every construct after a single-indicator one gets
#' the variances of other indicators, or NA.
cb_reliability <- function(cfa_fit, model) {
  many <- Filter(function(con) length(unlist(con$indicators)) > 1, model$constructs)
  if (length(many) == 0) return(list())
  failed <- function(what) {
    function(e) {
      warning(sprintf("[CB_RELIABILITY_FAILED] %s: %s", what, conditionMessage(e)))
      list()
    }
  }
  cr <- tryCatch(semTools::compRelSEM(cfa_fit), error = failed("CR"))
  ave <- tryCatch(semTools::AVE(cfa_fit, dropSingle = FALSE), error = failed("AVE"))
  value <- function(x, id) if (id %in% names(x)) as.numeric(x[[id]])[1] else NA_real_
  lapply(many, function(con) list(con$id, value(cr, con$id), value(ave, con$id)))
}

#' HTMT (Henseler et al., 2015), lower triangle. semTools computes HTMT2 unless told otherwise.
cb_htmt_matrix <- function(measurement, df, ordered) {
  m <- tryCatch(
    as.matrix(unclass(semTools::htmt(
      measurement, data = df, missing = "listwise", absolute = TRUE, htmt2 = FALSE,
      ordered = if (is.character(ordered)) ordered else NULL
    ))),
    error = function(e) matrix(numeric(0), 0, 0)
  )
  if (nrow(m) > 0) m[upper.tri(m, diag = TRUE)] <- NA_real_
  m
}

#' A fit nobody can interpret is an error, an improper one a coded warning.
cb_check_fit <- function(fit) {
  if (!isTRUE(lavaan::lavInspect(fit, "converged"))) {
    stop_code("CB_NOT_CONVERGED", "lavaan did not converge; simplify the model or check the data")
  }
  if (!identical(lavaan::lavInspect(fit, "options")$se, "none")) {
    if (anyNA(lavaan::parameterEstimates(fit)$se)) {
      stop_code("CB_NOT_IDENTIFIED", "standard errors could not be computed; the model is not identified")
    }
  }
  if (!isTRUE(suppressWarnings(lavaan::lavInspect(fit, "post.check")))) {
    warning("[CB_IMPROPER] improper solution: a negative variance or a correlation beyond 1")
  }
}

#' Latent interactions from product indicators (semTools::indProd, ADR-052, ADR-055).
#'
#' All products of the two sets of items. Two products that share an item share that item's error,
#' so their residuals covary (Little, Bovaird & Widaman, 2006); without those covariances the
#' model is misspecified. A residual-centered (orthogonal) interaction has a covariance of 0 with
#' its two parts (semTools::probe2WayRC example).
#'
#' `constraints` are lavaan lines for both; cb_model() adds them to the syntax.
cb_prepare_moderations <- function(model, df) {
  if (length(model$moderations) == 0) {
    return(list(model = model, df = df, orig_model = model, int_map = list(), prod_map = list()))
  }
  orig_model <- model
  con_by_id <- stats::setNames(model$constructs, vapply(model$constructs, function(c) c$id, character(1)))
  int_map <- list()
  prod_map <- list()
  extra_constructs <- list()
  parts <- list()
  fixed <- character(0)
  for (k in seq_along(model$moderations)) {
    m <- model$moderations[[k]]
    v1 <- unlist(con_by_id[[m$iv]]$indicators)
    v2 <- unlist(con_by_id[[m$moderator]]$indicators)
    if (length(v1) == 0 || length(v2) == 0) {
      stop_code("MODEL_CB_MODERATION", "CB-SEM moderation requires indicator-level constructs")
    }
    before <- names(df)
    ortho <- identical(m$method, "orthogonal")
    df <- semTools::indProd(
      df, var1 = v1, var2 = v2, match = FALSE, meanC = TRUE, residualC = ortho, doubleMC = !ortho
    )
    prod_cols <- setdiff(names(df), before)
    for (pcol in prod_cols) {
      prod_map[[pcol]] <- sub(".", "*", pcol, fixed = TRUE)
      parts[[pcol]] <- strsplit(pcol, ".", fixed = TRUE)[[1]]
    }
    safe_term <- paste0("int_", k)
    if (ortho) fixed <- c(fixed, paste0(safe_term, " ~~ 0*", m$iv, " + 0*", m$moderator))
    int_map[[safe_term]] <- m$term
    extra_constructs[[length(extra_constructs) + 1L]] <- list(
      id = safe_term, indicators = as.list(prod_cols), mode = "reflective", is_interaction = TRUE
    )
    for (i in seq_along(model$paths)) {
      if (identical(model$paths[[i]]$from, m$term)) model$paths[[i]]$from <- safe_term
      if (identical(model$paths[[i]]$to, m$term)) model$paths[[i]]$to <- safe_term
    }
  }
  multi_items <- unlist(lapply(
    Filter(function(con) length(unlist(con$indicators)) > 1L, orig_model$constructs),
    function(con) unlist(con$indicators)
  ))
  lone_products <- unlist(lapply(extra_constructs, function(con) {
    if (length(unlist(con$indicators)) == 1L) unlist(con$indicators)
  }))
  model$constructs <- c(model$constructs, extra_constructs)
  products <- names(parts)
  for (i in seq_along(products)) {
    for (j in seq_along(products)) {
      if (j > i && !(products[i] %in% lone_products) && !(products[j] %in% lone_products)) {
        shared <- intersect(parts[[i]], parts[[j]])
        if (any(shared %in% multi_items)) {
          fixed <- c(fixed, paste0(products[i], " ~~ ", products[j]))
        }
      }
    }
  }
  model$constraints <- fixed
  model$interaction_terms <- lapply(names(int_map), function(term) list(term = term))
  list(model = model, df = df, orig_model = orig_model, int_map = int_map, prod_map = prod_map)
}

cb_run <- function(args) {
  settings <- args$settings
  prep <- cb_prepare_moderations(args$model, read_data(args$data_path))
  model <- prep$model
  orig_model <- prep$orig_model
  df <- prep$df
  lisrel <- isTRUE(settings$lisrel)
  built <- cb_model(model, if (lisrel) cb_unit_variance(model) else character(0))
  syn <- built$syntax
  # The first-order CFA: with a second-order factor in it, semTools::compRelSEM counts only the
  # variance explained by that factor as true-score variance (0.40 instead of 0.79).
  first_order <- orig_model
  first_order$constructs <- Filter(function(con) is.null(con$higher_order), orig_model$constructs)
  measurement <- cb_measurement_syntax(first_order)
  htmt_syn <- cb_htmt_syntax(orig_model)
  est <- if (!is.null(settings$estimator)) settings$estimator else "ML"
  miss_requested <- if (!is.null(settings$missing)) settings$missing else "fiml"
  miss <- cb_missing_method(df, syn, est, miss_requested)
  se_opt <- if (!is.null(settings$se)) settings$se else "standard"
  nboot <- as.integer(if (!is.null(settings$bootstrap)) settings$bootstrap else 2000L)
  seed <- as.integer(if (!is.null(settings$seed)) settings$seed else 1234L)
  bollen <- isTRUE(settings$bollen_stine)
  if (bollen && identical(miss, "fiml")) {
    stop_code("CB_BOLLEN_MISSING", "Bollen-Stine needs complete data; choose listwise deletion")
  }
  if (isTRUE(settings$ordered) && length(orig_model$moderations) > 0) {
    stop_code(
      "CB_MODERATION_ORDINAL",
      "product indicators are continuous; a latent interaction needs a continuous-data estimator"
    )
  }
  ordered <- cb_ordered(model, settings)

  mimic_opt <- if (!is.null(settings$mimic)) settings$mimic else "lavaan"
  std_lv <- isTRUE(settings$std_lv)
  info_opt <- if (!is.null(settings$information)) settings$information else "default"
  boot_ci <- if (!is.null(settings$boot_ci_type)) settings$boot_ci_type else "perc"
  likelihood <- cb_likelihood(settings, est, miss)

  common <- list(
    data = df, estimator = est, missing = miss, ordered = ordered,
    mimic = mimic_opt, std.lv = std_lv, information = info_opt
  )
  if (!is.null(likelihood)) common$likelihood <- likelihood
  fit_args <- c(list(model = syn, se = cb_se_method(est, se_opt)), common)
  if (se_opt == "bootstrap" || bollen) {
    fit_args$bootstrap <- nboot
    fit_args$iseed <- seed
    fit_args$parallel <- "no"
    if (bollen) fit_args$test <- "bollen.stine"
  }
  has_paths <- length(model$paths) > 0
  fit <- do.call(if (has_paths) lavaan::sem else lavaan::cfa, fit_args)
  cb_check_fit(fit)
  higher <- length(first_order$constructs) < length(orig_model$constructs)
  cfa_fit <- if (has_paths || higher || length(orig_model$moderations) > 0) {
    do.call(lavaan::cfa, c(list(model = measurement, se = "none"), common))
  } else {
    fit
  }

  fm <- cb_fit_values(fit, est, c(
    "chisq", "df", "pvalue", "cfi", "tli", "rmsea", "rmsea.ci.lower", "rmsea.ci.upper",
    "rmsea.pvalue", "srmr", "gfi", "aic", "bic", "nfi"
  ))
  amos <- cb_gfi(fit, est, miss)
  v <- function(name) unname(fm[name])
  fm_values <- list(
    chisq = v("chisq"), df = v("df"),
    # CMIN/DF = chi-square / df (AMOS, ADR-028)
    cmin_df = if (isTRUE(v("df") > 0)) v("chisq") / v("df") else NA_real_,
    pvalue = v("pvalue"), cfi = v("cfi"), tli = v("tli"),
    rmsea = v("rmsea"), rmsea.ci.lower = v("rmsea.ci.lower"), rmsea.ci.upper = v("rmsea.ci.upper"),
    pclose = v("rmsea.pvalue"), srmr = v("srmr"),
    gfi = unname(amos["gfi"]), agfi = unname(amos["agfi"]), gfi_lavaan = v("gfi"),
    aic = v("aic"), bic = v("bic"), nfi = v("nfi")
  )
  if (bollen) {
    fm_values$pvalue_bollen_stine <- as.numeric(lavaan::lavInspect(fit, "test")$bollen.stine$pvalue)
  }
  fm_rows <- lapply(names(fm_values), function(nm) list(nm, as.numeric(fm_values[[nm]])))

  map_name <- function(nm) {
    s <- as.character(nm)
    if (s %in% names(prep$int_map)) return(prep$int_map[[s]])
    if (s %in% names(prep$prod_map)) return(prep$prod_map[[s]])
    s
  }
  pe <- lavaan::parameterEstimates(fit, standardized = TRUE, ci = TRUE, level = 0.95, boot.ci.type = boot_ci)
  stats_of <- function(r) {
    list(r$est, r$se, r$z, r$pvalue, r$std.all, r$ci.lower, r$ci.upper, r$std.lv, cb_se_lv(r$std.lv, r$z))
  }
  regressions <- function(op) {
    part <- pe[pe$op == op, , drop = FALSE]
    lapply(seq_len(nrow(part)), function(i) c(list(map_name(part$rhs[i]), map_name(part$lhs[i])), stats_of(part[i, ])))
  }
  cov_part <- pe[pe$op == "~~" & pe$lhs != pe$rhs, , drop = FALSE]
  cov_rows <- lapply(seq_len(nrow(cov_part)), function(i) {
    c(list(map_name(cov_part$lhs[i]), map_name(cov_part$rhs[i])), stats_of(cov_part[i, ]))
  })
  def_rows <- list()
  for (d in built$defined) {
    r <- pe[pe$op == ":=" & pe$lhs == d$name, , drop = FALSE]
    if (nrow(r) == 1) def_rows[[length(def_rows) + 1]] <- c(list(d$route, d$effect), stats_of(r))
  }

  r2_raw <- lavaan::lavInspect(fit, "r2")
  construct_ids <- vapply(orig_model$constructs, function(con) con$id, character(1))
  # lavaan lists the indicators too; the table is about constructs.
  r2_rows <- lapply(intersect(names(r2_raw), construct_ids), function(nm) list(nm, unname(as.numeric(r2_raw[[nm]]))))

  mi_df <- tryCatch(lavaan::modificationIndices(fit, sort. = TRUE), error = function(e) data.frame())
  if (nrow(mi_df) > 0) {
    # Intercepts and thresholds have no second variable and are not suggestions to show.
    mi_df <- utils::head(mi_df[mi_df$op %in% c("=~", "~~", "~"), , drop = FALSE], 20)
  }
  mi_rows <- lapply(seq_len(nrow(mi_df)), function(i) {
    r <- mi_df[i, ]
    list(map_name(r$lhs), r$op, map_name(r$rhs), r$mi, r$epc, r$sepc.all)
  })

  res_mat <- tryCatch(
    as.matrix(lavaan::residuals(fit, type = "standardized")$cov),
    error = function(e) matrix(numeric(0), 0, 0)
  )
  if (nrow(res_mat) > 0 && length(prep$prod_map) > 0) {
    keep_rc <- intersect(rownames(res_mat), unlist(lapply(orig_model$constructs, function(c) c$indicators)))
    res_mat <- res_mat[keep_rc, keep_rc, drop = FALSE]
  }

  lv_scores_mat <- tryCatch({
    fs <- lavaan::lavPredict(fit)
    if (is.matrix(fs) && nrow(fs) > 0 && ncol(fs) > 0) {
      idx <- lavaan::lavInspect(fit, "case.idx")
      if (length(idx) == nrow(fs)) rownames(fs) <- as.character(idx)
      colnames(fs) <- vapply(colnames(fs), map_name, character(1))
      fs
    } else {
      matrix(numeric(0), 0, 0)
    }
  }, error = function(e) matrix(numeric(0), 0, 0))

  columns <- c("est", "se", "z", "p", "std_all", "ci_lo", "ci_hi", "std_lv", "se_lv")
  list(
    tables = list(
      cb_fit_measures = tbl_list(c("measure", "value"), fm_rows),
      cb_loadings = tbl_list(c("indicator", "construct", columns), regressions("=~")),
      cb_paths = tbl_list(c("from", "to", columns), regressions("~")),
      cb_covariances = tbl_list(c("lhs", "rhs", columns), cov_rows),
      cb_defined = tbl_list(c("route", "effect", columns), def_rows),
      cb_r2 = tbl_list(c("construct", "r2"), r2_rows),
      cb_reliability = tbl_list(c("construct", "cr", "ave"), cb_reliability(cfa_fit, orig_model)),
      cb_htmt = tbl_matrix(cb_htmt_matrix(htmt_syn, df, ordered)),
      cb_lv_scores = tbl_matrix(lv_scores_mat),
      cb_mi = tbl_list(c("lhs", "op", "rhs", "mi", "epc", "sepc_all"), mi_rows),
      cb_residuals = tbl_matrix(res_mat)
    ),
    meta = list(
      n = as.integer(lavaan::lavInspect(fit, "nobs")),
      n_original = nrow(df),
      cells_replaced = 0L,
      iterations = as.integer(lavaan::lavInspect(fit, "iterations")),
      converged = TRUE,
      estimator = est,
      missing = miss,
      seed = seed
    )
  )
}
