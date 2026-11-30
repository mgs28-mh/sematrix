test_that("mean replacement fills each column with its own mean and counts cells", {
  df <- data.frame(i0001 = c(1, NA, 3), i0002 = c(NA, NA, 6))
  out <- prepare_data(df, "mean_replacement")
  expect_equal(out$data$i0001, c(1, 2, 3))
  expect_equal(out$data$i0002, c(6, 6, 6))
  expect_identical(out$cells_replaced, 3L)
  expect_identical(out$n, 3L)
  expect_identical(out$n_original, 3L)
})

test_that("casewise deletion drops incomplete rows", {
  df <- data.frame(i0001 = c(1, NA, 3, 4), i0002 = c(5, 6, NA, 8))
  out <- prepare_data(df, "casewise")
  expect_identical(out$n, 2L)
  expect_identical(out$n_original, 4L)
  expect_identical(out$cells_replaced, 0L)
})

test_that("an empty column and an unknown treatment give stable error codes", {
  expect_sematrix_error(prepare_data(data.frame(i0001 = c(NA_real_, NA_real_))), "DATA_COLUMN_EMPTY")
  expect_sematrix_error(prepare_data(data.frame(i0001 = 1), "pairwise"), "SETTING_INVALID")
})

test_that("tables keep their JSON shape for one-element vectors", {
  m <- matrix(c(1, 0.5), nrow = 1, dimnames = list("c001", c("c001", "c002")))
  json <- jsonlite::toJSON(tbl_matrix(m), auto_unbox = TRUE, digits = NA)
  expect_match(json, '"index":["c001"]', fixed = TRUE)
  expect_match(json, '"data":[[1,0.5]]', fixed = TRUE)
  lst <- jsonlite::toJSON(tbl_list("value", list(list(1))), auto_unbox = TRUE)
  expect_match(lst, '"columns":["value"]', fixed = TRUE)
})

test_that("matrix_to_edges keeps only non-zero, non-missing paths", {
  m <- matrix(c(0, 0.4, NA, 0), 2, dimnames = list(c("c001", "c002"), c("c001", "c002")))
  expect_identical(matrix_to_edges(m), list(list("c002", "c001", 0.4)))
})

test_that("q2_predict is 1 - SSE / SST (Shmueli et al., 2019)", {
  y <- c(1, 2, 3, 4)
  expect_equal(q2_predict(y, y), 1)
  expect_equal(q2_predict(y, rep(mean(y), 4)), 0)
  expect_equal(q2_predict(y, c(1.5, 2, 3, 3.5)), 1 - 0.5 / 5)
})

test_that("emit writes one marked JSON line (ADR-017)", {
  out <- capture.output(emit(list(id = 1L, ok = TRUE)))
  expect_identical(out, '@@SEMATRIX@@ {"id":1,"ok":true}')
})
