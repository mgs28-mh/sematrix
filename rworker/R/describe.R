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
#' Outliers: Mahalanobis D2 with chi-square p < 0.001 (df = number of indicators), at most 20.
#' Polychoric: lavaan::lavCor (docs/06), the estimator WLSMV uses, on pairwise cases. Skipped with
#' a warning above DESCRIBE_MAX_POLYCHORIC items (the time grows with their square).
#' `args$demographics`: safe ids of categorical columns, counted in the frequencies table.
DESCRIBE_MAX_POLYCHORIC <- 60L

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
    shapiro_p <- if (length(obs) >= 3 && length(obs) <= 5000 && stats::sd(obs) > 0) {
      stats::shapiro.test(obs)$p.value
    } else {
      NA_real_
    }
    list(
      names(df)[j], length(obs), sum(is.na(x)), d$mean[j], d$median[j], d$min[j], d$max[j],
      d$sd[j], d$kurtosis[j], d$skew[j], cvm_p, shapiro_p
    )
  })

  complete <- stats::complete.cases(df)
  mardia_rows <- list()
  mahalanobis_rows <- list()
  if (ncol(df) >= 2 && sum(complete) > ncol(df)) {
    comp_df <- df[complete, , drop = FALSE]
    m <- psych::mardia(comp_df, plot = FALSE)
    mardia_rows <- list(
      list("skewness", m$b1p, m$skew, m$p.skew),
      list("kurtosis", m$b2p, m$kurtosis, m$p.kurt)
    )
    if (sum(complete) > ncol(df) + 2) {
      d2 <- tryCatch(
        stats::mahalanobis(comp_df, colMeans(comp_df), stats::cov(comp_df)),
        error = function(e) {
          warning("[DESCRIBE_MAHALANOBIS_FAILED] ", conditionMessage(e))
          numeric(0)
        }
      )
      if (length(d2) == nrow(comp_df)) {
        pvals <- stats::pchisq(d2, df = ncol(comp_df), lower.tail = FALSE)
        ord <- order(d2, decreasing = TRUE)
        top <- utils::head(ord[pvals[ord] < 0.001], 20)
        row_ids <- which(complete)[top]
        mahalanobis_rows <- lapply(seq_along(top), function(idx) {
          k <- top[idx]
          list(as.integer(row_ids[idx]), unname(d2[k]), unname(pvals[k]))
        })
      }
    }
  }

  cor_pearson <- if (ncol(df) >= 2) {
    stats::cor(df, use = "pairwise.complete.obs", method = "pearson")
  } else {
    matrix(numeric(0), 0, 0)
  }
  cor_spearman <- if (ncol(df) >= 2) {
    stats::cor(df, use = "pairwise.complete.obs", method = "spearman")
  } else {
    matrix(numeric(0), 0, 0)
  }
  likert_cols <- names(df)[vapply(df, function(x) {
    obs <- x[!is.na(x)]
    length(obs) > 0 && all(obs == floor(obs)) && min(obs) >= 0 && max(obs) <= 10
  }, logical(1))]
  varying <- Filter(function(col) length(unique(stats::na.omit(df[[col]]))) >= 2, likert_cols)
  cor_polychoric <- matrix(numeric(0), 0, 0)
  if (length(varying) > DESCRIBE_MAX_POLYCHORIC) {
    warning(sprintf(
      "[DESCRIBE_POLYCHORIC_SKIPPED] polychoric correlations need at most %d items, got %d",
      DESCRIBE_MAX_POLYCHORIC, length(varying)
    ))
  } else if (length(varying) >= 2) {
    cor_polychoric <- tryCatch(
      unclass(as.matrix(
        lavaan::lavCor(df[, varying, drop = FALSE], ordered = varying, missing = "pairwise")
      )),
      error = function(e) {
        warning("[DESCRIBE_POLYCHORIC_FAILED] ", conditionMessage(e))
        matrix(numeric(0), 0, 0)
      }
    )
  }
  likert_rows <- list()
  for (col in likert_cols) {
    obs <- df[[col]][!is.na(df[[col]])]
    counts <- table(obs)
    for (k in seq_along(counts)) {
      likert_rows[[length(likert_rows) + 1L]] <- list(
        col, as.integer(names(counts)[k]), as.integer(counts[[k]]), as.numeric(counts[[k]]) / length(obs)
      )
    }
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
          "skewness", "cvm_p", "shapiro_p"),
        rows
      ),
      mardia = tbl_list(c("measure", "value", "statistic", "p"), mardia_rows),
      mahalanobis = tbl_list(c("row", "d2", "p"), mahalanobis_rows),
      indicator_correlations = tbl_matrix(cor_pearson),
      indicator_correlations_spearman = tbl_matrix(cor_spearman),
      indicator_correlations_polychoric = tbl_matrix(cor_polychoric),
      likert_distribution = tbl_list(c("indicator", "value", "n", "share"), likert_rows),
      missing_summary = tbl_list(
        c("rows", "complete_rows", "missing_cells", "missing_share"),
        list(list(nrow(df), sum(complete), sum(is.na(df)), sum(is.na(df)) / (nrow(df) * ncol(df))))
      )
    ),
    meta = list(n = sum(complete), n_original = nrow(df), cells_replaced = 0L)
  )
}
