test_that("cb_run matches lavaan HolzingerSwineford1939 CFA", {
  skip_if_not_installed("lavaan")
  skip_if_not_installed("semTools")
  df <- lavaan::HolzingerSwineford1939[, c("x1", "x2", "x3", "x4", "x5", "x6", "x7", "x8", "x9", "school")]
  path <- tempfile(fileext = ".parquet")
  on.exit(unlink(path), add = TRUE)
  nanoparquet::write_parquet(df, path)
  model <- list(
    constructs = list(
      list(id = "visual", indicators = list("x1", "x2", "x3"), mode = "reflective"),
      list(id = "textual", indicators = list("x4", "x5", "x6"), mode = "reflective"),
      list(id = "speed", indicators = list("x7", "x8", "x9"), mode = "reflective")
    ),
    paths = list()
  )
  out <- cb_run(list(
    data_path = path,
    model = model,
    settings = list(estimator = "ML", missing = "fiml", se = "standard", seed = 1234)
  ))
  fm <- stats::setNames(
    vapply(out$tables$cb_fit_measures$data, function(r) as.numeric(r[[2]]), numeric(1)),
    vapply(out$tables$cb_fit_measures$data, function(r) as.character(r[[1]]), character(1))
  )
  expect_equal(unname(fm[["chisq"]]), 85.306, tolerance = 0.01)
  expect_equal(unname(fm[["cfi"]]), 0.931, tolerance = 0.002)
  expect_equal(unname(fm[["gfi"]]), 0.959, tolerance = 0.005)
  expect_true(out$meta$converged)

  inv <- cb_invariance(list(
    data_path = path,
    model = c(model, list(groups = list(variable = "school", levels = list("Pasteur", "Grant-White")))),
    settings = list(estimator = "ML", missing = "fiml")
  ))
  expect_length(inv$tables$cb_invariance$data, 3)
})
