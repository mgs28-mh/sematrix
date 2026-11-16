# The only place where missing values are treated for PLS jobs (ADR-015).

#' Apply the missing-value treatment once, so every package in a job sees the same matrix.
#'
#' mean_replacement: each missing cell is replaced by the mean of the available values of
#'   its indicator (SmartPLS 4 "mean replacement").
#' casewise: rows with any missing cell are dropped (SmartPLS 4 "casewise deletion").
#'
#' @return list(data, n, n_original, cells_replaced)
prepare_data <- function(df, missing = "mean_replacement") {
  n_original <- nrow(df)
  cells_replaced <- 0L
  if (identical(missing, "mean_replacement")) {
    for (j in seq_along(df)) {
      na <- is.na(df[[j]])
      if (all(na)) stop_code("DATA_COLUMN_EMPTY", paste0("column ", names(df)[j], " has no values"))
      if (any(na)) {
        cells_replaced <- cells_replaced + sum(na)
        df[[j]] <- as.numeric(df[[j]])
        df[[j]][na] <- mean(df[[j]], na.rm = TRUE)
      }
    }
  } else if (identical(missing, "casewise")) {
    df <- df[stats::complete.cases(df), , drop = FALSE]
  } else {
    stop_code("SETTING_INVALID", paste0("unknown missing treatment: ", missing))
  }
  list(data = df, n = nrow(df), n_original = n_original, cells_replaced = cells_replaced)
}
