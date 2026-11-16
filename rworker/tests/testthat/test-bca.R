bca_case <- function() {
  set.seed(11)
  n <- 60
  x <- rnorm(n)
  y <- 0.5 * x + rnorm(n)
  data <- data.frame(x1 = x + rnorm(n, sd = .5), x2 = x + rnorm(n, sd = .5),
                     y1 = y + rnorm(n, sd = .5), y2 = y + rnorm(n, sd = .5))
  model <- list(
    constructs = list(list(id = "X", indicators = list("x1", "x2"), mode = "reflective"),
                      list(id = "Y", indicators = list("y1", "y2"), mode = "reflective")),
    paths = list(list(from = "X", to = "Y"))
  )
  settings <- list(weighting = "path", max_iter = 3000, stop = 1e-7, missing = "mean_replacement")
  quiet <- function(expr) { utils::capture.output(r <- suppressMessages(expr)); r }
  fit <- quiet(estimate_seminr(data, model, settings))
  boot <- quiet(bootstrap_chunked(fit, 200L, 5L, 1L, 200L))
  list(data = data, model = model, settings = settings, fit = fit, s = summary(fit), boot = boot,
       quiet = quiet)
}

test_that("BCa equals boot.ci with a hand-written jackknife (path X -> Y)", {
  k <- bca_case()
  r <- k$quiet(bca_intervals(k$data, k$model, k$settings, k$fit, k$s, k$boot$arrays, 0.05, 2))
  n <- nrow(k$data)
  t0 <- k$fit$path_coef["X", "Y"]
  jk <- vapply(seq_len(n), function(i) {
    k$quiet(estimate_seminr(k$data[-i, ], k$model, k$settings))$path_coef["X", "Y"]
  }, numeric(1))
  bo <- structure(list(t0 = t0, t = matrix(k$boot$arrays$boot_paths["X", "Y", ]), R = 200L),
                  class = "boot")
  ref <- boot::boot.ci(bo, type = "bca", L = (n - 1) * (t0 - jk))$bca[4:5]
  expect_equal(c(r$ci_lo[1], r$ci_hi[1]), ref, tolerance = 1e-10)
  expect_equal(r$bias[1], mean(k$boot$arrays$boot_paths["X", "Y", ]) - t0)
})

test_that("one-tailed BCa uses conf = 1 - 2 alpha; tables keep the percentile keys", {
  k <- bca_case()
  two <- k$quiet(bca_intervals(k$data, k$model, k$settings, k$fit, k$s, k$boot$arrays, 0.10, 2))
  one <- k$quiet(bca_intervals(k$data, k$model, k$settings, k$fit, k$s, k$boot$arrays, 0.05, 1))
  expect_equal(one$ci_lo, two$ci_lo)
  expect_equal(one$ci_hi, two$ci_hi)
  tb <- bca_tables(two)
  expect_named(tb, c("boot_path_coefficients_bca", "boot_effects_indirect_total_bca",
                     "boot_effects_total_bca", "boot_outer_loadings_bca", "boot_outer_weights_bca",
                     "boot_htmt_bca"))
  expect_identical(tb$boot_path_coefficients_bca$data[[1]][1:2], list("X", "Y"))
  expect_length(tb$boot_outer_loadings_bca$data, 4)
  expect_false(is.na(tb$boot_htmt_bca$data[[1]][[6]]))
})

test_that("bca_summary gives the same total effects and HTMT as summary()", {
  k <- bca_case()
  light <- bca_summary(k$fit)
  expect_equal(unclass(light$total_effects), unclass(k$s$total_effects), ignore_attr = TRUE)
  expect_equal(unclass(light$total_indirect_effects), unclass(k$s$total_indirect_effects),
               ignore_attr = TRUE)
  lay <- bca_layout(k$model, k$s)
  expect_equal(bca_values(lay, k$fit, light), bca_values(lay, k$fit, k$s))
})
