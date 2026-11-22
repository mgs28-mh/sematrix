# Parse lavaan model syntax into ModelSpec structure via lavaan::lavParseModelString (ADR-019, W4.7).

cb_parse_syntax <- function(args) {
  syntax <- args$syntax
  if (!is.character(syntax) || length(syntax) != 1 || !nzchar(trimws(syntax))) {
    stop_code("MODEL_SYNTAX_INVALID", "lavaan syntax is empty")
  }
  pt <- tryCatch(
    lavaan::lavParseModelString(syntax, as.data.frame. = TRUE),
    error = function(e) stop_code("MODEL_SYNTAX_INVALID", conditionMessage(e))
  )
  if (nrow(pt) == 0) {
    stop_code("MODEL_SYNTAX_INVALID", "lavaan syntax produced no model terms")
  }
  if ("ustart" %in% names(pt) && any(!is.na(pt$ustart))) {
    stop_code("MODEL_SYNTAX_UNSUPPORTED", "fixed parameter values are not supported")
  }
  if ("label" %in% names(pt) && any(nzchar(pt$label))) {
    stop_code("MODEL_SYNTAX_UNSUPPORTED", "parameter labels are not supported")
  }
  bad_ops <- setdiff(unique(pt$op), c("=~", "~", "~~"))
  if (length(bad_ops) > 0) {
    stop_code("MODEL_SYNTAX_UNSUPPORTED", paste0("unsupported lavaan operator(s): ", paste(bad_ops, collapse = ", ")))
  }
  if (any(pt$op == "~" & !nzchar(pt$rhs))) {
    stop_code("MODEL_SYNTAX_UNSUPPORTED", "intercepts (~ 1) are not supported")
  }

  meas <- pt[pt$op == "=~", , drop = FALSE]
  con_ids <- unique(meas$lhs)
  constructs <- lapply(con_ids, function(cid) {
    rhs <- unique(meas$rhs[meas$lhs == cid])
    is_hoc <- any(rhs %in% con_ids)
    if (is_hoc) {
      list(id = cid, indicators = list(), mode = "reflective", higher_order = list(children = as.list(rhs), method = "two_stage"))
    } else {
      list(id = cid, indicators = as.list(rhs), mode = if (length(rhs) == 1L) "single_item" else "reflective")
    }
  })

  reg <- pt[pt$op == "~", , drop = FALSE]
  paths <- lapply(seq_len(nrow(reg)), function(i) list(from = reg$rhs[i], to = reg$lhs[i]))

  covs <- pt[pt$op == "~~" & pt$lhs != pt$rhs, , drop = FALSE]
  covariances <- lapply(seq_len(nrow(covs)), function(i) list(a = covs$lhs[i], b = covs$rhs[i]))

  list(
    tables = list(),
    meta = list(
      model = list(
        version = 1L,
        paradigm = "cb",
        constructs = constructs,
        paths = paths,
        covariances = covariances
      )
    )
  )
}
