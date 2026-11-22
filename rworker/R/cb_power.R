# CB-SEM RMSEA power analysis (MacCallum, Browne, & Sugawara, 1996, W4.8).
# Computes post-hoc power and a-priori minimum sample size using the exact
# non-central chi-square distribution without requiring extra CRAN dependencies.

cb_power_rmsea <- function(df, n, rmsea0 = 0.05, rmsea1 = 0.08, alpha = 0.05) {
  ncp0 <- (n - 1) * df * (rmsea0^2)
  ncp1 <- (n - 1) * df * (rmsea1^2)
  if (rmsea1 >= rmsea0) {
    crit <- stats::qchisq(1 - alpha, df = df, ncp = ncp0)
    stats::pchisq(crit, df = df, ncp = ncp1, lower.tail = FALSE)
  } else {
    crit <- stats::qchisq(alpha, df = df, ncp = ncp0)
    stats::pchisq(crit, df = df, ncp = ncp1, lower.tail = TRUE)
  }
}

cb_power <- function(args) {
  df <- as.integer(args$df)
  rmsea0 <- as.numeric(if (!is.null(args$rmsea0)) args$rmsea0 else 0.05)
  rmsea1 <- as.numeric(if (!is.null(args$rmsea1)) args$rmsea1 else 0.08)
  alpha <- as.numeric(if (!is.null(args$alpha)) args$alpha else 0.05)
  target_power <- as.numeric(if (!is.null(args$target_power)) args$target_power else 0.80)
  n <- if (!is.null(args$n)) as.integer(args$n) else NULL

  if (is.na(df) || df < 1L) stop_code("SETTING_INVALID", "df must be >= 1")
  if (abs(rmsea1 - rmsea0) < 1e-6) stop_code("SETTING_INVALID", "rmsea1 must differ from rmsea0")

  post_hoc <- if (!is.null(n) && n >= 2L) cb_power_rmsea(df, n, rmsea0, rmsea1, alpha) else NA_real_
  fn <- function(x) cb_power_rmsea(df, x, rmsea0, rmsea1, alpha) - target_power
  min_n <- tryCatch({
    hi <- 50000
    while (fn(hi) < 0 && hi < 500000) hi <- hi * 2
    as.integer(ceiling(stats::uniroot(fn, lower = 10, upper = hi)$root))
  }, error = function(e) NA_integer_)

  list(
    tables = list(),
    meta = list(df = df, n = n, power = post_hoc, min_n = min_n, alpha = alpha)
  )
}
