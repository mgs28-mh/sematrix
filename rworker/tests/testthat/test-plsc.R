test_that("plsc_fornell_larcker puts sqrt(AVE) on diagonal and correlations below", {
  vcv <- matrix(c(1, 0.4, 0.2, 0.4, 1, 0.5, 0.2, 0.5, 1), nrow = 3,
                dimnames = list(c("A", "B", "C"), c("A", "B", "C")))
  ave <- c(A = 0.64, C = 0.81)
  m <- plsc_fornell_larcker(c("A", "B", "C"), vcv, ave)
  expect_equal(unname(diag(m)), c(0.8, NA_real_, 0.9))
  expect_equal(m["B", "A"], 0.4)
  expect_equal(m["C", "A"], 0.2)
  expect_equal(m["C", "B"], 0.5)
  expect_true(all(is.na(m[upper.tri(m)])))
})

test_that("csem_syntax uses =~ for reflective/single_item and <~ for formative in PLSc", {
  model <- list(
    constructs = list(
      list(id = "A", indicators = list("a1", "a2"), mode = "reflective"),
      list(id = "B", indicators = list("b1", "b2"), mode = "formative"),
      list(id = "C", indicators = list("c1"), mode = "single_item")
    ),
    paths = list(list(from = "A", to = "C"), list(from = "B", to = "C"))
  )
  syn <- csem_syntax(model, common_factors = TRUE)
  expect_true(grepl("A =~ a1 \\+ a2", syn))
  expect_true(grepl("B <~ b1 \\+ b2", syn))
  expect_true(grepl("C =~ c1", syn))
})

test_that("estimate_csem_plsc disattenuates reflective constructs and is deterministic on bootstrap", {
  set.seed(11)
  n <- 120
  x <- rnorm(n)
  y <- 0.6 * x + rnorm(n, sd = 0.8)
  df <- data.frame(
    x1 = x + rnorm(n, sd = 0.5), x2 = x + rnorm(n, sd = 0.5), x3 = x + rnorm(n, sd = 0.5),
    y1 = y + rnorm(n, sd = 0.5), y2 = y + rnorm(n, sd = 0.5), y3 = y + rnorm(n, sd = 0.5)
  )
  model <- list(
    constructs = list(
      list(id = "X", indicators = list("x1", "x2", "x3"), mode = "reflective"),
      list(id = "Y", indicators = list("y1", "y2", "y3"), mode = "reflective")
    ),
    paths = list(list(from = "X", to = "Y"))
  )
  settings <- list(weighting = "path", max_iter = 3000, stop = 1e-7)
  res_plsc <- estimate_csem_plsc(df, model, settings)
  res_pls <- cSEM::csem(
    .data = df, .model = csem_syntax(model, common_factors = FALSE),
    .approach_weights = "PLS-PM", .PLS_weight_scheme_inner = "path",
    .iter_max = 3000L, .tolerance = 1e-7, .PLS_modes = csem_modes(model),
    .disattenuate = FALSE
  )
  # Disattenuated path coefficient is larger in magnitude than un-disattenuated PLS.
  expect_gt(abs(res_plsc$Estimates$Path_estimates["Y", "X"]),
            abs(res_pls$Estimates$Path_estimates["Y", "X"]))

  a1 <- plsc_resample_chunked(res_plsc, 30L, 42L, 2L, 15L)
  a2 <- plsc_resample_chunked(res_plsc, 30L, 42L, 2L, 15L)
  expect_equal(a1$path, a2$path)
})
