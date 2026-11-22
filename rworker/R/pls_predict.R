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

#' seminr::predict_pls averages the item predictions over the repetitions but returns the
#' composite predictions of the last repetition only. This runs the same function and keeps the
#' composite predictions of each repetition on the way, so the RNG stream and the item numbers
#' stay those of seminr. Relies on the internal prediction_matrices (version locked, like
#' bca_summary).
#'
#' @return list(pred, composites = out-of-sample composite scores averaged over the repetitions,
#'   one row per row of pred$model$data)
predict_with_composites <- function(...) {
  inner <- get("prediction_matrices", envir = asNamespace("seminr"))
  runs <- list()
  env <- new.env(parent = environment(seminr::predict_pls))
  env$prediction_matrices <- function(noFolds, ordered_data, model, technique, cores) {
    out <- inner(noFolds, ordered_data, model, technique, cores)
    scores <- out$out_of_sample_construct
    if (is.null(rownames(scores))) rownames(scores) <- rownames(ordered_data)
    runs[[length(runs) + 1L]] <<- scores[rownames(model$data), , drop = FALSE]
    out
  }
  run <- seminr::predict_pls
  environment(run) <- env
  pred <- run(...)
  list(pred = pred, composites = Reduce(`+`, runs) / length(runs))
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
  predicted <- predict_with_composites(
    fit,
    technique = seminr::predict_EA,
    noFolds = as.integer(settings$folds),
    reps = as.integer(settings$reps),
    cores = 1
  )
  pred <- predicted$pred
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
  # Q2_predict of a construct: the formula of q2_predict() on composite scores. Actual values
  # are seminr's `actuals_star`, the scores of the model fitted to all rows.
  endogenous <- unique(vapply(model$paths, function(p) p$to, character(1)))
  lv_rows <- lapply(endogenous, function(lv) {
    actual <- pred$composites$actuals_star[, lv]
    yhat <- predicted$composites[, lv]
    err <- actual - yhat
    list(lv, q2_predict(actual, yhat), sqrt(mean(err^2)), mean(abs(err)))
  })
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
