test_that("boot_stats follows ADR-014 (t = |O|/STDEV, df = B - 1, percentile type 7)", {
  dist <- c(0.1, 0.2, 0.3, 0.4, 0.5)
  s <- boot_stats(-0.3, dist, alpha = 0.05, tails = 2)
  names(s) <- BOOT_STAT_COLUMNS
  expect_equal(s$original, -0.3)
  expect_equal(s$mean, 0.3)
  expect_equal(s$stdev, sd(dist))
  expect_equal(s$t, 0.3 / sd(dist))
  expect_equal(s$p, 2 * pt(-0.3 / sd(dist), df = 4))
  expect_equal(s$ci_lo, unname(quantile(dist, 0.025, type = 7)))
  expect_equal(s$ci_hi, unname(quantile(dist, 0.975, type = 7)))
})

test_that("one-tailed p is half of two-tailed and CI uses alpha, 1 - alpha", {
  set.seed(1)
  dist <- rnorm(200, 0.2, 0.1)
  two <- boot_stats(0.2, dist, tails = 2)
  one <- boot_stats(0.2, dist, tails = 1)
  expect_equal(one[[5]], two[[5]] / 2)
  expect_equal(one[[6]], unname(quantile(dist, 0.05, type = 7)))
  expect_equal(one[[7]], unname(quantile(dist, 0.95, type = 7)))
})

test_that("a constant distribution has no T and P, and non-finite draws are dropped", {
  s <- boot_stats(1, c(1, 1, 1, NA, Inf))
  expect_true(is.na(s[[4]]))
  expect_true(is.na(s[[5]]))
  expect_equal(s[[2]], 1)
})

test_that("plan_remaining_chunks splits evenly and respects the cap", {
  expect_identical(plan_remaining_chunks(0, 0.01, 4), integer(0))
  expect_identical(plan_remaining_chunks(4500, 0, 4), 4500L)
  sizes <- plan_remaining_chunks(4500, 1, 4)
  expect_length(sizes, 4)
  expect_identical(sum(sizes), 4500L)
  expect_lte(max(sizes) - min(sizes), 1L)
  expect_identical(plan_remaining_chunks(3, 100, 4), c(1L, 1L, 1L))
})

test_that("bind_boot appends replications along the third dimension", {
  a <- array(1:8, dim = c(2, 2, 2), dimnames = list(c("x", "y"), c("A", "B")))
  b <- array(9:12, dim = c(2, 2, 1), dimnames = list(c("x", "y"), c("A", "B")))
  ab <- bind_boot(a, b)
  expect_identical(dim(ab), c(2L, 2L, 3L))
  expect_identical(ab[, , 3], b[, , 1])
  expect_identical(dimnames(ab)[1:2], dimnames(a)[1:2])
  expect_identical(bind_boot(NULL, b), b)
})

test_that("htmt_draws reads the triangle that holds seminr's bootstrap HTMT", {
  arr <- array(NA_real_, dim = c(2, 2, 3), dimnames = list(c("A", "B"), c("A", "B")))
  arr["A", "B", ] <- c(0.5, 0.6, 0.7)
  expect_equal(htmt_draws(arr, "B", "A"), c(0.5, 0.6, 0.7))
  expect_equal(htmt_draws(arr, "A", "B"), c(0.5, 0.6, 0.7))
})

test_that("bootstrap_chunked is deterministic across 1, 2, and 3 cores (ADR-013)", {
  set.seed(11)
  n <- 40
  x <- rnorm(n)
  y <- 0.5 * x + rnorm(n)
  data <- data.frame(
    x1 = x + rnorm(n, sd = 0.5), x2 = x + rnorm(n, sd = 0.5),
    y1 = y + rnorm(n, sd = 0.5), y2 = y + rnorm(n, sd = 0.5)
  )
  model <- list(
    constructs = list(
      list(id = "X", indicators = list("x1", "x2"), mode = "reflective"),
      list(id = "Y", indicators = list("y1", "y2"), mode = "reflective")
    ),
    paths = list(list(from = "X", to = "Y"))
  )
  settings <- list(weighting = "path", max_iter = 3000, stop = 1e-7, missing = "mean_replacement")
  quiet <- function(expr) {
    utils::capture.output(r <- suppressMessages(expr))
    r
  }
  fit <- quiet(estimate_seminr(data, model, settings))
  b1 <- quiet(bootstrap_chunked(fit, 12L, 1234L, 2L, 6L, cores = 1L))
  b2 <- quiet(bootstrap_chunked(fit, 12L, 1234L, 2L, 6L, cores = 2L))
  b3 <- quiet(bootstrap_chunked(fit, 12L, 1234L, 2L, 6L, cores = 3L))
  expect_identical(b2$arrays, b1$arrays)
  expect_identical(b3$arrays, b1$arrays)
})
