test_that("mediation routes: 1..4 mediators, no interaction terms, no cycles", {
  model <- list(
    paths = list(list(from = "A", to = "M1"), list(from = "M1", to = "M2"), list(from = "M2", to = "Y"),
                 list(from = "A", to = "Y"), list(from = "W", to = "Y"), list(from = "A*W", to = "Y")),
    moderations = list(list(term = "A*W"))
  )
  routes <- vapply(mediation_routes(model), route_id, character(1))
  expect_setequal(routes, c("A|M1|M2", "A|M1|M2|Y", "M1|M2|Y"))
})

test_that("route_product equals seminr::specific_effect_significance on the same draws", {
  set.seed(3)
  n <- 80
  x <- rnorm(n); m <- 0.5 * x + rnorm(n); y <- 0.4 * m + 0.2 * x + rnorm(n)
  data <- data.frame(x1 = x + rnorm(n, sd = .4), x2 = x + rnorm(n, sd = .4),
                     m1 = m + rnorm(n, sd = .4), m2 = m + rnorm(n, sd = .4),
                     y1 = y + rnorm(n, sd = .4), y2 = y + rnorm(n, sd = .4))
  model <- list(
    constructs = list(list(id = "X", indicators = list("x1", "x2"), mode = "reflective"),
                      list(id = "M", indicators = list("m1", "m2"), mode = "reflective"),
                      list(id = "Y", indicators = list("y1", "y2"), mode = "reflective")),
    paths = list(list(from = "X", to = "M"), list(from = "M", to = "Y"), list(from = "X", to = "Y"))
  )
  settings <- list(weighting = "path", max_iter = 3000, stop = 1e-7)
  utils::capture.output(suppressMessages({
    fit <- estimate_seminr(data, model, settings)
    b <- bootstrap_chunked(fit, 300L, 9L, 1L, 300L)
  }))
  ours <- route_product(b$arrays$boot_paths, c("X", "M", "Y"))
  ref <- seminr::specific_effect_significance(
    list(boot_paths = b$arrays$boot_paths, path_coef = fit$path_coef), from = "X", through = "M", to = "Y"
  )
  expect_equal(route_product(fit$path_coef, c("X", "M", "Y")), unname(ref[1, 1]))
  expect_equal(mean(ours), unname(ref[1, 2]))
  expect_equal(stats::sd(ours), unname(ref[1, 3]))
})
