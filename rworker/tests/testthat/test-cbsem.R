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
  # Rosseel (2012), lavaan tutorial. Absolute tolerance: relative tolerance let a fiml-shifted
  # GFI (0.957) and AGFI (0.991) pass before cb_missing_method existed.
  # GFI is the Joreskog-Sorbom one AMOS prints (ADR-028); lavaan's own is gfi_lavaan.
  near <- function(got, want) expect_lt(abs(unname(got) - want), 0.0015)
  near(fm[["chisq"]], 85.306)
  near(fm[["cfi"]], 0.931)
  near(fm[["srmr"]], 0.065)
  near(fm[["gfi"]], 0.943)
  near(fm[["gfi_lavaan"]], 0.959)
  near(fm[["agfi"]], 0.894)
  near(fm[["aic"]], 7517.490)
  expect_identical(out$meta$missing, "listwise")
  expect_true(out$meta$converged)
  expect_identical(as.character(out$tables$cb_lv_scores$columns), c("visual", "textual", "speed"))
  expect_length(out$tables$cb_lv_scores$index, nrow(df))
  expect_identical(as.character(out$tables$cb_lv_scores$index)[[1]], "1")

  inv <- cb_invariance(list(
    data_path = path,
    model = c(model, list(groups = list(variable = "school", levels = list("Pasteur", "Grant-White")))),
    settings = list(estimator = "ML", missing = "fiml")
  ))
  rows <- inv$tables$cb_invariance$data
  expect_length(rows, 3)
  near(rows[[2]][[8]], 8.192)  # delta_chisq Metric vs Configural (lavTestLRT)
  expect_identical(rows[[2]][[9]], 6L)
  near(rows[[3]][[2]], 164.103)
})

test_that("cb_missing_method uses FIML only when model variables are missing", {
  df <- data.frame(a = c(1, 2, 3), b = c(2, 3, 4), z = c(NA, 1, 2))
  syn <- "f =~ a + b"
  expect_identical(cb_missing_method(df, syn, "ML", "fiml"), "listwise")
  df$a[1] <- NA
  expect_identical(cb_missing_method(df, syn, "ML", "fiml"), "fiml")
  expect_identical(cb_missing_method(df, syn, "WLSMV", "fiml"), "listwise")
  expect_identical(cb_missing_method(df, syn, "ML", "listwise"), "listwise")
})

test_that("cb_power computes RMSEA close-fit power and minimum sample size (W4.8)", {
  res <- cb_power(list(df = 35L, n = 200L, rmsea0 = 0.05, rmsea1 = 0.08, alpha = 0.05, target_power = 0.80))
  expect_true(res$meta$power > 0.5 && res$meta$power < 0.99)
  expect_true(res$meta$min_n >= 100L && res$meta$min_n <= 500L)
})

test_that("LISREL scaling frees the first loading of exogenous constructs only (ADR-057)", {
  model <- list(
    constructs = list(
      list(id = "X", indicators = list("x1", "x2")),
      list(id = "Y", indicators = list("y1", "y2")),
      list(id = "H", indicators = list(), higher_order = list(children = list("A", "B"))),
      list(id = "A", indicators = list("a1", "a2")),
      list(id = "B", indicators = list("b1", "b2")),
      list(id = "int_1", indicators = list("x1.y1"), is_interaction = TRUE)
    ),
    paths = list(list(from = "X", to = "Y"), list(from = "H", to = "Y"), list(from = "int_1", to = "Y"))
  )
  expect_setequal(cb_unit_variance(model), c("X", "H"))
  syn <- cb_measurement_syntax(model, cb_unit_variance(model))
  expect_match(syn, "X =~ NA*x1 + x2", fixed = TRUE)
  expect_match(syn, "H =~ NA*A + B", fixed = TRUE)
  expect_match(syn, "Y =~ y1 + y2", fixed = TRUE)
  expect_match(syn, "X ~~ 1*X", fixed = TRUE)
  expect_false(grepl("NA*a1", syn, fixed = TRUE))
  expect_identical(cb_measurement_syntax(model), cb_measurement_syntax(model, character(0)))
})

test_that("se_lv is |std_lv / z| and empty for a fixed parameter", {
  expect_equal(cb_se_lv(-0.484, -9.90), 0.484 / 9.90)
  expect_true(is.na(cb_se_lv(0.93, NA_real_)))
  expect_true(is.na(cb_se_lv(0, 0)))
  expect_identical(cb_likelihood(list(), "ML", "listwise"), "normal")
  expect_null(cb_likelihood(list(likelihood = "wishart"), "WLSMV", "listwise"))
  expect_error(cb_likelihood(list(likelihood = "wishart"), "ML", "fiml"), "Wishart")
})
