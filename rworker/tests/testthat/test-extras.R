test_that("redundancy analysis returns path > 0.7 on QUAL -> qual_global", {
  skip_if_not_installed("cSEM")
  df <- seminr::corp_rep_data[, c(paste0("qual_", 1:8), "qual_global")]
  path <- tempfile(fileext = ".parquet")
  on.exit(unlink(path), add = TRUE)
  nanoparquet::write_parquet(df, path)
  out <- pls_redundancy(list(
    data_path = path,
    pairs = list(list(construct = "QUAL", indicators = as.list(paste0("qual_", 1:8)), global_item = "qual_global")),
    settings = list(weighting = "path", max_iter = 3000, stop = 1e-7, missing = "mean_replacement")
  ))
  row <- out$tables$redundancy_analysis$data[[1]]
  expect_gt(row[[3]], 0.7)
  expect_true(row[[4]])
})

test_that("cvpat compares two models cleanly", {
  skip_if_not_installed("cSEM")
  cols <- c("comp_1", "comp_2", "comp_3", "like_1", "like_2", "like_3", "cusa", "cusl_1", "cusl_2", "cusl_3")
  df <- seminr::corp_rep_data[, cols]
  path <- tempfile(fileext = ".parquet")
  on.exit(unlink(path), add = TRUE)
  nanoparquet::write_parquet(df, path)
  cons <- list(
    list(id = "COMP", indicators = list("comp_1", "comp_2", "comp_3"), mode = "reflective"),
    list(id = "LIKE", indicators = list("like_1", "like_2", "like_3"), mode = "reflective"),
    list(id = "CUSA", indicators = list("cusa"), mode = "single_item"),
    list(id = "CUSL", indicators = list("cusl_1", "cusl_2", "cusl_3"), mode = "reflective")
  )
  m1 <- list(constructs = cons, paths = list(
    list(from = "COMP", to = "CUSA"), list(from = "LIKE", to = "CUSA"),
    list(from = "COMP", to = "CUSL"), list(from = "LIKE", to = "CUSL"),
    list(from = "CUSA", to = "CUSL")
  ))
  m2 <- list(constructs = cons, paths = list(
    list(from = "COMP", to = "CUSA"), list(from = "LIKE", to = "CUSA"),
    list(from = "CUSA", to = "CUSL")
  ))
  out <- pls_cvpat(list(
    data_path = path,
    model = m1,
    model2 = m2,
    settings = list(weighting = "path", max_iter = 3000, stop = 1e-7, missing = "mean_replacement", folds = 5, seed = 1234)
  ))
  expect_length(out$tables$cvpat_comparison$data, 1)
  expect_true(is.numeric(out$tables$cvpat_comparison$data[[1]][[2]]))
})
