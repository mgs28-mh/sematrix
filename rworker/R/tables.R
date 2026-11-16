# Helpers that turn package output into the standard table shapes (docs/16-result-tables.md).
# `I()` keeps one-element vectors as JSON arrays, so the schema does not depend on the data.

tbl_list <- function(columns, rows) {
  list(kind = "list", columns = I(columns), data = rows)
}

tbl_matrix <- function(m) {
  m <- unclass(as.matrix(m))
  storage.mode(m) <- "double"
  idx <- rownames(m)
  cols <- colnames(m)
  if (is.null(idx)) idx <- character(0)
  if (is.null(cols)) cols <- character(0)
  list(
    kind = "matrix",
    index = I(idx),
    columns = I(cols),
    data = lapply(seq_len(nrow(m)), function(i) as.list(unname(m[i, ])))
  )
}

#' Non-zero cells of a from x to matrix as rows (from, to, value).
matrix_to_edges <- function(m) {
  m <- unclass(as.matrix(m))
  rows <- list()
  for (from in rownames(m)) {
    for (to in colnames(m)) {
      v <- m[from, to]
      if (!is.na(v) && v != 0) rows[[length(rows) + 1]] <- list(from, to, v)
    }
  }
  rows
}
