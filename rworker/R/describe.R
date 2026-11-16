# Descriptive statistics, normality, and missing values of the indicators (docs/06).

#' fn "data_describe": args = list(data_path).
#'
#' Computed on the raw data (before any missing-value treatment), each indicator on its available
#' cases, like the SmartPLS 4 "Descriptives" report:
#'   mean, median, min, max, sd             psych::describe (sd with denominator n - 1)
#'   skewness, excess kurtosis              psych::describe(type = 2): the bias-adjusted G1 / G2
#'                                          estimators of SPSS and Excel SKEW()/KURT(); whether
#'                                          SmartPLS uses the same estimator is not verified (r_only)
#'   Cramer-von Mises p value               nortest::cvm.test (the normality test SmartPLS shows);
#'                                          needs n >= 8, else NA. Its warning for p < 7.37e-10
#'                                          ("cannot be computed more accurately") is muffled
#' Multivariate normality: Mardia's skewness and kurtosis, psych::mardia on complete cases.
#' `args$demographics`: safe ids of categorical columns, counted in the frequencies table.
data_describe <- function(args) {
  all <- read_data(args$data_path)
  groups <- intersect(unlist(args$demographics), names(all))
  df <- all[, setdiff(names(all), groups), drop = FALSE]
  if (ncol(df) == 0) stop_code("DATA_NO_COLUMNS", "no numeric columns to describe")
  d <- psych::describe(df, type = 2)
  rows <- lapply(seq_along(df), function(j) {
    x <- df[[j]]
    obs <- x[!is.na(x)]
    cvm_p <- if (length(obs) >= 8 && stats::sd(obs) > 0) {
      suppressWarnings(nortest::cvm.test(obs)$p.value)
    } else {
      NA_real_
    }
    list(
      names(df)[j], length(obs), sum(is.na(x)), d$mean[j], d$median[j], d$min[j], d$max[j],
      d$sd[j], d$kurtosis[j], d$skew[j], cvm_p
    )
  })

  complete <- stats::complete.cases(df)
  mardia_rows <- list()
  if (ncol(df) >= 2 && sum(complete) > ncol(df)) {
    m <- psych::mardia(df[complete, , drop = FALSE], plot = FALSE)
    mardia_rows <- list(
      list("skewness", m$b1p, m$skew, m$p.skew),
      list("kurtosis", m$b2p, m$kurtosis, m$p.kurt)
    )
  }

  # Respondent profile ("Gambaran responden", docs/06): counts and shares per category.
  # Shares use all rows; a missing answer is its own category (null).
  freq_rows <- list()
  for (g in groups) {
    x <- all[[g]]
    counts <- table(x, useNA = "ifany")
    for (k in seq_along(counts)) {
      category <- names(counts)[k]
      freq_rows[[length(freq_rows) + 1]] <- list(
        g, if (is.na(category)) NA_character_ else category, as.integer(counts[[k]]),
        as.numeric(counts[[k]]) / length(x)
      )
    }
  }

  list(
    tables = list(
      frequencies = tbl_list(c("variable", "category", "n", "share"), freq_rows),
      descriptives = tbl_list(
        c("indicator", "n", "missing", "mean", "median", "min", "max", "sd", "excess_kurtosis",
          "skewness", "cvm_p"),
        rows
      ),
      mardia = tbl_list(c("measure", "value", "statistic", "p"), mardia_rows),
      missing_summary = tbl_list(
        c("rows", "complete_rows", "missing_cells", "missing_share"),
        list(list(nrow(df), sum(complete), sum(is.na(df)), sum(is.na(df)) / (nrow(df) * ncol(df))))
      )
    ),
    meta = list(n = sum(complete), n_original = nrow(df), cells_replaced = 0L)
  )
}
