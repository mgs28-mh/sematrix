# Protocol and data I/O for the R worker (ADR-016, ADR-017).

SEMATRIX_MARK <- "@@SEMATRIX@@ "

#' Write one protocol line to stdout. Every protocol line carries the marker so the
#' orchestrator can tell it apart from stray package output.
emit <- function(x) {
  json <- jsonlite::toJSON(x, auto_unbox = TRUE, digits = NA, na = "null", null = "null")
  cat(SEMATRIX_MARK, json, "\n", sep = "")
  flush(stdout())
}

#' Report progress of the request being handled (fraction in 0..1, optional ETA in seconds).
#' Inside a stage set with progress_stage(), `fraction` is mapped onto that stage's share.
progress <- function(fraction, eta_seconds = NULL) {
  id <- get0(".sematrix_request_id", envir = globalenv())
  stage <- get0(".sematrix_progress_stage", envir = globalenv(), ifnotfound = c(0, 1))
  if (!is.null(id)) {
    emit(list(id = id, type = "progress", fraction = stage[1] + stage[2] * fraction,
              eta_seconds = eta_seconds))
  }
}

#' Map later progress() calls onto [offset, offset + span] of the job (e.g. bootstrap, then BCa).
progress_stage <- function(offset = 0, span = 1) {
  assign(".sematrix_progress_stage", c(offset, span), envir = globalenv())
}

#' Read the job data set. Column names are safe ids (i0001, ...), never original names.
read_data <- function(path) {
  as.data.frame(nanoparquet::read_parquet(path))
}

#' Signal an error with a stable code that the worker loop passes on to the orchestrator.
stop_code <- function(code, message) {
  stop(structure(
    class = c("sematrix_error", "error", "condition"),
    list(message = message, call = sys.call(-1), code = code)
  ))
}

worker_versions <- function() {
  pkgs <- c("seminr", "cSEM", "lavaan", "semTools", "psych", "nortest", "nanoparquet", "jsonlite")
  list(
    r = paste(R.version$major, R.version$minor, sep = "."),
    packages = stats::setNames(lapply(pkgs, function(p) as.character(utils::packageVersion(p))), pkgs)
  )
}
