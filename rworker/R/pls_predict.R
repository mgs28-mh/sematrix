# PLSpredict via seminr (docs/04-spec-pls-sem.md).

#' Q2_predict per indicator.
#'
#' Q2_predict = 1 - sum((y - yhat_PLS)^2) / sum((y - ybar)^2)   (Shmueli et al., 2019)
#'
#' yhat_PLS are seminr's out-of-sample predictions (averaged over repetitions) and ybar is the
#' indicator mean of the whole sample. SmartPLS uses the mean of each training fold as the
#' naive benchmark; seminr does not expose fold membership, so values can differ slightly.
#' Not yet compared with SmartPLS numbers (status r_only, ADR-030).
q2_predict <- function(actual, predicted) {
  1 - sum((actual - predicted)^2) / sum((actual - mean(actual))^2)
}

#' fn "pls_predict": args = list(data_path, model, settings).
#' settings adds folds, reps, seed to the algorithm settings.
#' technique is always predict_EA (earliest antecedents): that is what matches SmartPLS 4;
#' seminr's default predict_DA gives different RMSE (docs/15, ADR-005).
pls_predict <- function(args) {
  hoc <- any(vapply(args$model$constructs, function(con) !is.null(con$higher_order), logical(1)))
  if (length(args$model$moderations) > 0 || hoc) {
    stop_code("MODEL_UNSUPPORTED",
              "PLSpredict is not available for models with moderation or higher-order constructs")
  }
  model <- args$model
  settings <- args$settings
  prep <- prepare_data(read_data(args$data_path), settings$missing)
  fit <- estimate_seminr(prep$data, model, settings)
  set.seed(as.integer(settings$seed))
  pred <- seminr::predict_pls(
    fit,
    technique = seminr::predict_EA,
    noFolds = as.integer(settings$folds),
    reps = as.integer(settings$reps),
    cores = 1
  )
  s <- summary(pred)
  owner <- list()
  for (con in model$constructs) for (item in unlist(con$indicators)) owner[[item]] <- con$id
  items <- colnames(s$PLS_out_of_sample)
  rows <- lapply(items, function(k) {
    list(
      k, owner[[k]],
      q2_predict(pred$items$item_actuals[, k], pred$items$PLS_out_of_sample[, k]),
      s$PLS_out_of_sample["RMSE", k], s$PLS_out_of_sample["MAE", k],
      s$LM_out_of_sample["RMSE", k], s$LM_out_of_sample["MAE", k]
    )
  })
  lv_rows <- list()
  if (!is.null(pred$composites$composite_actuals) && !is.null(pred$composites$PLS_out_of_sample)) {
    lv_names <- colnames(pred$composites$PLS_out_of_sample)
    for (lv in lv_names) {
      actual <- pred$composites$composite_actuals[, lv]
      predicted <- pred$composites$PLS_out_of_sample[, lv]
      err <- actual - predicted
      lv_rows[[length(lv_rows) + 1L]] <- list(
        lv, q2_predict(actual, predicted), sqrt(mean(err^2)), mean(abs(err))
      )
    }
  }
  list(
    tables = list(
      predict_mv = tbl_list(
        c("indicator", "construct", "q2_predict", "pls_rmse", "pls_mae", "lm_rmse", "lm_mae"), rows
      ),
      predict_lv = tbl_list(c("construct", "q2_predict", "rmse", "mae"), lv_rows)
    ),
    meta = list(
      n = prep$n, n_original = prep$n_original, cells_replaced = prep$cells_replaced,
      converged = fit$iterations < as.integer(settings$max_iter), iterations = fit$iterations
    )
  )
}
