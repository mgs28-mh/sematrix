# Load the worker modules the same way worker.R does (without starting the stdin loop).
local({
  r_dir <- normalizePath(file.path(testthat::test_path(), "..", "..", "R"))
  for (f in sort(list.files(r_dir, pattern = "\\.R$", full.names = TRUE))) {
    source(f, encoding = "UTF-8", local = globalenv())
  }
})

expect_sematrix_error <- function(expr, code) {
  err <- tryCatch(expr, sematrix_error = function(e) e)
  testthat::expect_s3_class(err, "sematrix_error")
  testthat::expect_identical(err$code, code)
}
