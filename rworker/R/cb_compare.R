# Nested CB-SEM model comparison via lavaan::lavTestLRT (W4.4, ADR-055).

#' Stops unless the model with more df is nested in the other one. lavTestLRT prints a chi-square
#' difference and a p value for any two models, also where they have no meaning.
#'
#' Nesting is tested by semTools::net (Bentler & Satorra, 2010). It is a property of the two
#' models, not of the estimator, and net cannot refit WLS, so WLS models are tested on ML fits.
cb_check_nested <- function(fit1, fit2, syn1, syn2, common) {
  df1 <- lavaan::fitMeasures(fit1, "df")
  df2 <- lavaan::fitMeasures(fit2, "df")
  if (df1 == df2) {
    stop_code("CB_COMPARE_SAME_DF", "both models have the same df; there is nothing to test")
  }
  fits <- list(fit1, fit2)
  if (identical(common$estimator, "WLS")) {
    common$estimator <- "ML"
    common$missing <- "listwise"
    fits <- lapply(list(syn1, syn2), function(syn) {
      do.call(lavaan::sem, c(list(model = syn), common))
    })
  }
  if (df2 < df1) fits <- rev(fits)
  # fits: fewer df first. net@test[2, 1]: is the second nested within the first?
  nested <- tryCatch(semTools::net(fits[[1]], fits[[2]])@test[2, 1], error = function(e) NA)
  if (is.na(nested)) {
    stop_code("CB_NESTING_UNKNOWN", "semTools::net could not tell whether the models are nested")
  }
  if (!isTRUE(as.logical(nested))) {
    stop_code("CB_NOT_NESTED", "the models are not nested; a chi-square difference test does not apply")
  }
}

cb_compare <- function(args) {
  settings <- args$settings
  model1 <- args$model1
  model2 <- args$model2
  df <- read_data(args$data_path)
  syn1 <- cb_model(model1)$syntax
  syn2 <- cb_model(model2)$syntax
  observed <- function(syn) sort(lavaan::lavNames(lavaan::lavaanify(syn), "ov"))
  if (!identical(observed(syn1), observed(syn2))) {
    stop_code("CB_COMPARE_VARIABLES", "both models must use the same indicators")
  }
  est <- if (!is.null(settings$estimator)) settings$estimator else "ML"
  miss_requested <- if (!is.null(settings$missing)) settings$missing else "fiml"
  miss <- cb_missing_method(df, syn1, est, miss_requested)
  mimic_opt <- if (!is.null(settings$mimic)) settings$mimic else "lavaan"
  std_lv <- isTRUE(settings$std_lv)
  info_opt <- if (!is.null(settings$information)) settings$information else "default"
  common <- list(
    data = df, estimator = est, missing = miss, ordered = cb_ordered(model1, settings),
    mimic = mimic_opt, std.lv = std_lv, information = info_opt
  )
  likelihood <- cb_likelihood(settings, est, miss)
  if (!is.null(likelihood)) common$likelihood <- likelihood

  fit_one <- function(model, syn) {
    fit <- do.call(
      if (length(model$paths) > 0) lavaan::sem else lavaan::cfa,
      c(list(model = syn), common)
    )
    cb_check_fit(fit)
    fit
  }

  fit1 <- fit_one(model1, syn1)
  fit2 <- fit_one(model2, syn2)
  cb_check_nested(fit1, fit2, syn1, syn2, common)
  # lavTestLRT sorts by df, so each row has to carry the name of its model.
  lrt <- lavaan::lavTestLRT(fit1, fit2, model.names = c("model_1", "model_2"))
  num <- function(x) if (is.null(x) || is.na(x)) NA_real_ else as.numeric(x)
  int <- function(x) if (is.null(x) || is.na(x)) NA_integer_ else as.integer(round(as.numeric(x)))

  rows <- lapply(seq_len(nrow(lrt)), function(i) {
    list(
      rownames(lrt)[i],
      int(lrt[i, "Df"]),
      num(lrt[i, "AIC"]),
      num(lrt[i, "BIC"]),
      num(lrt[i, "Chisq"]),
      num(lrt[i, "Chisq diff"]),
      int(lrt[i, "Df diff"]),
      num(lrt[i, "Pr(>Chisq)"])
    )
  })

  list(
    tables = list(
      cb_lrt = tbl_list(
        c("model", "df", "aic", "bic", "chisq", "chisq_diff", "df_diff", "p"),
        rows
      )
    ),
    meta = list(
      n = as.integer(lavaan::lavInspect(fit1, "nobs")),
      n_original = nrow(df),
      cells_replaced = 0L,
      converged = TRUE,
      estimator = est,
      missing = miss
    )
  )
}
