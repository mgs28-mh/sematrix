# Nested CB-SEM model comparison via lavaan::lavTestLRT (W4.4).

cb_compare <- function(args) {
  settings <- args$settings
  model1 <- args$model1
  model2 <- args$model2
  df <- read_data(args$data_path)
  syn1 <- cb_model(model1)$syntax
  syn2 <- cb_model(model2)$syntax
  est <- if (!is.null(settings$estimator)) settings$estimator else "ML"
  miss_requested <- if (!is.null(settings$missing)) settings$missing else "fiml"
  miss <- cb_missing_method(df, syn1, est, miss_requested)
  ordered <- cb_ordered(model1, settings)
  mimic_opt <- if (!is.null(settings$mimic)) settings$mimic else "lavaan"
  std_lv <- isTRUE(settings$std_lv)
  info_opt <- if (!is.null(settings$information)) settings$information else "default"

  fit_one <- function(model, syn) {
    fit <- do.call(
      if (length(model$paths) > 0) lavaan::sem else lavaan::cfa,
      list(
        model = syn, data = df, estimator = est, missing = miss, ordered = ordered,
        mimic = mimic_opt, std.lv = std_lv, information = info_opt
      )
    )
    cb_check_fit(fit)
    fit
  }

  fit1 <- fit_one(model1, syn1)
  fit2 <- fit_one(model2, syn2)
  lrt <- lavaan::lavTestLRT(fit1, fit2)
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
