# CB-SEM RMSEA power analysis (MacCallum, Browne & Sugawara, 1996) via semTools (W4.8, ADR-055).

CB_POWER_MAX_N <- 1000000L

#' Smallest n (>= 5) at which semTools::findRMSEApower exceeds the target; NA above
#' CB_POWER_MAX_N. Same answer as semTools::findRMSEAsamplesize, which scans every n and never
#' returns when the target cannot be reached. Power rises with n, so the search can bisect.
cb_power_min_n <- function(df, rmsea0, rmsea1, alpha, target) {
  enough <- function(n) isTRUE(semTools::findRMSEApower(rmsea0, rmsea1, df, n, alpha) > target)
  lo <- 5L
  if (enough(lo)) return(lo)
  hi <- 10L
  while (!enough(hi)) {
    if (hi >= CB_POWER_MAX_N) return(NA_integer_)
    lo <- hi
    hi <- min(hi * 2L, CB_POWER_MAX_N)
  }
  while (hi - lo > 1L) {
    mid <- (lo + hi) %/% 2L
    if (enough(mid)) hi <- mid else lo <- mid
  }
  hi
}

cb_power <- function(args) {
  df <- as.integer(args$df)
  rmsea0 <- as.numeric(if (!is.null(args$rmsea0)) args$rmsea0 else 0.05)
  rmsea1 <- as.numeric(if (!is.null(args$rmsea1)) args$rmsea1 else 0.08)
  alpha <- as.numeric(if (!is.null(args$alpha)) args$alpha else 0.05)
  target_power <- as.numeric(if (!is.null(args$target_power)) args$target_power else 0.80)
  n <- if (!is.null(args$n)) as.integer(args$n) else NULL

  if (is.na(df) || df < 1L || df > 10000L) stop_code("SETTING_INVALID", "df must be 1 to 10000")
  if (abs(rmsea1 - rmsea0) < 1e-6) stop_code("SETTING_INVALID", "rmsea1 must differ from rmsea0")
  if (min(rmsea0, rmsea1) < 0 || max(rmsea0, rmsea1) >= 1) {
    stop_code("SETTING_INVALID", "RMSEA must be between 0 and 1")
  }
  if (!(alpha > 0 && alpha < 0.5) || !(target_power > alpha && target_power < 1)) {
    stop_code("SETTING_INVALID", "alpha or target power is out of range")
  }

  post_hoc <- if (!is.null(n) && n >= 2L) {
    semTools::findRMSEApower(rmsea0, rmsea1, df, n, alpha)
  } else {
    NA_real_
  }

  list(
    tables = list(),
    meta = list(
      df = df, n = n, power = post_hoc, alpha = alpha,
      min_n = cb_power_min_n(df, rmsea0, rmsea1, alpha, target_power)
    )
  )
}
