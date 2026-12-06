# SEMatrix R worker: reads one JSON request per line from stdin, writes marked JSON lines
# to stdout (ADR-017). Started by the orchestrator with the working directory set to rworker/.

invisible(suppressWarnings(try(Sys.setlocale("LC_CTYPE", "UTF-8"), silent = TRUE)))
options(warn = 1)
suppressPackageStartupMessages({
  library(jsonlite)
  library(nanoparquet)
  library(seminr)
})

local({
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  base <- if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else getwd()
  for (f in sort(list.files(file.path(base, "R"), pattern = "\\.R$", full.names = TRUE))) {
    source(f, encoding = "UTF-8")
  }
})

REGISTRY <- list(
  ping = function(args) list(pong = TRUE),
  # Test helper: writes unmarked text to stdout on purpose (validation: protocol channel).
  selftest_stray = function(args) {
    cat("stray cat() line\n")
    print(1:3)
    message("stray message() line")
    list(echo = args$echo)
  },
  pls_estimate = pls_estimate,
  pls_bootstrap = pls_bootstrap,
  pls_predict = pls_predict,
  pls_plsc = pls_plsc,
  pls_plsc_bootstrap = pls_plsc_bootstrap,
  pls_mga = pls_mga,
  pls_redundancy = pls_redundancy,
  pls_cvpat = pls_cvpat,
  cb_run = cb_run,
  cb_invariance = cb_invariance,
  cb_compare = cb_compare,
  cb_parse_syntax = cb_parse_syntax,
  cb_power = cb_power,
  data_describe = data_describe
)

handle <- function(req) {
  warnings <- list()
  assign(".sematrix_request_id", req$id, envir = globalenv())
  on.exit(assign(".sematrix_request_id", NULL, envir = globalenv()), add = TRUE)
  out <- tryCatch(
    withCallingHandlers(
      {
        fn <- REGISTRY[[req$fn]]
        if (is.null(fn)) stop_code("R_UNKNOWN_FN", paste0("unknown function: ", req$fn))
        fn(req$args)
      },
      warning = function(w) {
        warnings[[length(warnings) + 1]] <<- conditionMessage(w)
        invokeRestart("muffleWarning")
      }
    ),
    error = function(e) {
      structure(list(
        code = if (is.null(e$code)) "R_PKG_ERROR" else e$code,
        message = conditionMessage(e),
        call = paste(deparse(conditionCall(e)), collapse = " ")
      ), class = "worker_failure")
    }
  )
  if (inherits(out, "worker_failure")) {
    emit(list(id = req$id, type = "error", code = out$code, message = out$message, call = out$call))
  } else {
    emit(c(list(id = req$id, type = "result"), out, list(warnings = warnings)))
  }
}

con <- file("stdin", encoding = "UTF-8")
open(con, "r")
emit(list(type = "ready", versions = worker_versions()))
while (length(line <- readLines(con, n = 1, warn = FALSE)) == 1) {
  if (!nzchar(trimws(line))) next
  req <- tryCatch(jsonlite::fromJSON(line, simplifyVector = FALSE), error = function(e) NULL)
  if (is.null(req)) {
    emit(list(id = NULL, type = "error", code = "R_BAD_REQUEST", message = "request is not valid JSON"))
    next
  }
  handle(req)
}
