# lavaan syntax -> ModelSpec via lavaan::lavParseModelString (ADR-019, ADR-053, ADR-055).
# The text arrives under safe ids (sematrix/model/syntax.py, ADR-016).

#' Whatever a ModelSpec cannot hold is refused. lavaan keeps fixed values, start values and efa
#' blocks in attr(, "modifiers"), and :=, == and inequalities in attr(, "constraints"): neither
#' shows up in the rows.
cb_parse_syntax <- function(args) {
  syntax <- args$syntax
  if (!is.character(syntax) || length(syntax) != 1 || !nzchar(trimws(syntax))) {
    stop_code("MODEL_SYNTAX_INVALID", "lavaan syntax is empty")
  }
  refuse <- function(what) stop_code("MODEL_SYNTAX_UNSUPPORTED", paste(what, "are not supported"))
  pt <- tryCatch(
    lavaan::lavParseModelString(syntax, as.data.frame. = TRUE),
    error = function(e) stop_code("MODEL_SYNTAX_INVALID", conditionMessage(e))
  )
  if (length(attr(pt, "constraints")) > 0) refuse("defined parameters (:=) and constraints")
  if (nrow(pt) == 0) {
    stop_code("MODEL_SYNTAX_INVALID", "lavaan syntax produced no model terms")
  }
  bad_ops <- setdiff(unique(pt$op), c("=~", "~", "~~"))
  if (length(bad_ops) > 0) {
    refuse(paste0("intercepts and the operators ", paste(bad_ops, collapse = " ")))
  }
  if (any(pt$op == "~" & !nzchar(pt$rhs))) refuse("intercepts (~ 1)")
  if (length(attr(pt, "modifiers")) > 0 || any(pt$mod.idx != 0)) {
    refuse("fixed values, start values, labels and other modifiers")
  }
  if (length(unique(pt$block)) > 1) refuse("blocks (group:, level:)")

  meas <- pt[pt$op == "=~", , drop = FALSE]
  reg <- pt[pt$op == "~", , drop = FALSE]
  covs <- pt[pt$op == "~~", , drop = FALSE]
  con_ids <- unique(meas$lhs)
  if (length(con_ids) == 0) refuse("models without a latent construct (=~)")
  items <- setdiff(meas$rhs, con_ids)
  if (!all(c(reg$lhs, reg$rhs) %in% con_ids)) refuse("regressions (~) on observed variables")
  if (any(covs$lhs == covs$rhs)) refuse("variances (a ~~ a)")
  if (!all(c(covs$lhs, covs$rhs) %in% items)) refuse("covariances other than between two indicators")

  constructs <- lapply(con_ids, function(cid) {
    rhs <- unique(meas$rhs[meas$lhs == cid])
    is_child <- rhs %in% con_ids
    if (any(is_child) && !all(is_child)) refuse("factors measured by indicators and factors together")
    if (all(is_child)) {
      return(list(
        id = cid, indicators = list(), mode = "reflective",
        higher_order = list(children = as.list(rhs), method = "two_stage")
      ))
    }
    list(id = cid, indicators = as.list(rhs), mode = if (length(rhs) == 1L) "single_item" else "reflective")
  })

  list(
    tables = list(),
    meta = list(
      model = list(
        version = 1L,
        paradigm = "cb",
        constructs = constructs,
        paths = lapply(seq_len(nrow(reg)), function(i) list(from = reg$rhs[i], to = reg$lhs[i])),
        covariances = lapply(seq_len(nrow(covs)), function(i) list(a = covs$lhs[i], b = covs$rhs[i]))
      )
    )
  )
}
