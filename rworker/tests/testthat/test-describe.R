describe_df <- function(df) {
  path <- tempfile(fileext = ".parquet", tmpdir = Sys.getenv("TMPDIR", tempdir()))
  on.exit(unlink(path))
  nanoparquet::write_parquet(df, path)
  data_describe(list(data_path = path))
}

col <- function(out, table, name) {
  tbl <- out$tables[[table]]
  vapply(tbl$data, function(r) {
    v <- r[[match(name, tbl$columns)]]
    if (is.null(v)) NA_real_ else as.numeric(v)
  }, numeric(1))
}

test_that("counts, missing and moments per indicator on available cases", {
  set.seed(7)
  df <- data.frame(i0001 = c(rnorm(29), NA), i0002 = rnorm(30))
  out <- describe_df(df)
  expect_identical(as.character(out$tables$descriptives$columns)[1:3], c("indicator", "n", "missing"))
  expect_equal(col(out, "descriptives", "n"), c(29, 30))
  expect_equal(col(out, "descriptives", "missing"), c(1, 0))
  expect_equal(col(out, "descriptives", "mean")[1], mean(df$i0001, na.rm = TRUE))
  expect_equal(col(out, "missing_summary", "complete_rows"), 29)
  expect_identical(out$meta$n, 29L)
  expect_length(out$tables$mardia$data, 2)
})

test_that("constant column and n < 8 give no Cramer-von Mises p; one column skips Mardia", {
  out <- describe_df(data.frame(i0001 = rep(3, 20)))
  expect_true(is.na(col(out, "descriptives", "cvm_p")))
  expect_length(out$tables$mardia$data, 0)
  short <- describe_df(data.frame(i0001 = c(1, 2, 3, 5, 8), i0002 = c(2, 1, 4, 3, 5)))
  expect_true(all(is.na(col(short, "descriptives", "cvm_p"))))
})

test_that("no columns is a stable error", {
  expect_sematrix_error(describe_df(data.frame()), "DATA_NO_COLUMNS")
})
