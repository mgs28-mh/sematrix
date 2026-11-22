# Bootstrap chunking and summary statistics (ADR-013, ADR-014).

#' Summary of one bootstrap distribution, following SmartPLS 4 conventions (ADR-014).
#'
#' M     = mean of the bootstrap estimates
#' STDEV = sample standard deviation of the bootstrap estimates (denominator B - 1)
#' T     = |O| / STDEV
#' P     = 2 * (1 - F_t(T; df = B - 1)) for two-tailed tests, half of that for one-tailed
#' CI    = percentile interval, quantile type 7; alpha/2 and 1 - alpha/2 for two-tailed,
#'         alpha and 1 - alpha for one-tailed
#'
#' df = B - 1 was confirmed against 44 printed t/p pairs of SmartPLS 4 (docs/15, ADR-014).
#' A constant distribution (e.g. the loading of a single item) has no T, P.
#'
#' @return list(original, mean, stdev, t, p, ci_lo, ci_hi)
boot_stats <- function(original, dist, alpha = 0.05, tails = 2) {
  dist <- dist[is.finite(dist)]
  b <- length(dist)
  m <- mean(dist)
  s <- stats::sd(dist)
  if (is.finite(s) && s > 1e-12) {
    t <- abs(original) / s
    p <- stats::pt(-t, df = b - 1)
    if (tails == 2) p <- 2 * p
  } else {
    t <- NA_real_
    p <- NA_real_
  }
  probs <- if (tails == 2) c(alpha / 2, 1 - alpha / 2) else c(alpha, 1 - alpha)
  ci <- stats::quantile(dist, probs, type = 7, names = FALSE)
  list(original, m, s, t, p, ci[1], ci[2])
}

#' Bootstrap draws of HTMT(r, cc). seminr keeps the bootstrap HTMT in the upper triangle while
#' summary()$validity$htmt reports the lower one, so read whichever side holds the draws.
htmt_draws <- function(arr, r, cc) {
  x <- arr[r, cc, ]
  if (all(is.na(x))) arr[cc, r, ] else x
}

BOOT_STAT_COLUMNS <- c("original", "mean", "stdev", "t", "p", "ci_lo", "ci_hi")

#' Sizes of the chunks after the first one: about `target_seconds` each, at most
#' `max_more` chunks, sizes as equal as possible. The split never affects the numbers.
plan_remaining_chunks <- function(remaining, seconds_per_rep, max_more, target_seconds = 20) {
  if (remaining <= 0 || max_more <= 0) return(integer(0))
  k <- min(max_more, max(1L, ceiling(remaining * seconds_per_rep / target_seconds)), remaining)
  base <- remaining %/% k
  sizes <- rep(base, k)
  extra <- remaining - base * k
  if (extra > 0) sizes[seq_len(extra)] <- sizes[seq_len(extra)] + 1L
  as.integer(sizes)
}

#' Append bootstrap arrays (items x constructs x replications) along the third dimension.
bind_boot <- function(a, b) {
  if (is.null(a)) return(b)
  array(c(a, b), dim = c(dim(a)[1:2], dim(a)[3] + dim(b)[3]), dimnames = dimnames(a)[1:2])
}

boot_cores <- function() {
  max(1L, min(3L, parallel::detectCores() - 1L))
}

#' Run seminr's bootstrap in at most `max_chunks` chunks.
#'
#' seminr seeds replication i with `seed + i`, so a chunk that starts after `o` replications
#' is called with `seed + o`. The combined arrays are identical to one call with all
#' replications, for any split and any number of cores (verified in the spike, ADR-013).
bootstrap_chunked <- function(fit, nboot, seed, max_chunks = 5L, first_chunk = 500L, cores = boot_cores()) {
  arrays <- c("boot_paths", "boot_loadings", "boot_weights", "boot_HTMT", "boot_total_paths")
  combined <- stats::setNames(vector("list", length(arrays)), arrays)
  cores <- as.integer(cores)
  first <- if (max_chunks <= 1L) nboot else min(as.integer(first_chunk), nboot)
  sizes <- first
  done <- 0L
  k <- 1L
  started <- proc.time()[["elapsed"]]
  while (k <= length(sizes)) {
    size <- sizes[k]
    b <- seminr::bootstrap_model(fit, nboot = size, cores = cores, seed = as.integer(seed + done))
    for (nm in arrays) combined[[nm]] <- bind_boot(combined[[nm]], b[[nm]])
    done <- done + size
    elapsed <- proc.time()[["elapsed"]] - started
    if (k == 1L) {
      sizes <- c(sizes, plan_remaining_chunks(nboot - done, elapsed / size, max_chunks - 1L))
    }
    progress(done / nboot, eta_seconds = if (done < nboot) elapsed / done * (nboot - done) else 0)
    k <- k + 1L
  }
  list(arrays = combined, chunks = sizes, cores = cores, nboot = dim(combined$boot_paths)[3],
       elapsed = proc.time()[["elapsed"]] - started)
}

#' Mediation routes of the structural model: every chain from -> m1 [-> m2 ...] -> to with 1 to 4
#' mediators (the limit of seminr::specific_effect_significance). Interaction terms are not
#' part of a route. Each route is a character vector of construct ids.
mediation_routes <- function(model) {
  terms <- vapply(model$moderations, function(m) m$term, character(1))
  edges <- Filter(function(p) !(p$from %in% terms), model$paths)
  out <- list()
  walk <- function(route) {
    last <- route[length(route)]
    for (p in edges) {
      if (identical(p$from, last) && !(p$to %in% route)) {
        nxt <- c(route, p$to)
        if (length(nxt) >= 3) out[[length(out) + 1]] <<- nxt
        if (length(nxt) < 6) walk(nxt)
      }
    }
  }
  starts <- unique(vapply(edges, function(p) p$from, character(1)))
  for (s in starts) walk(s)
  out
}

#' Product of coefficients along a route: for one fit (matrix) or per replication (array).
#' Same definition as seminr::specific_effect_significance(): a * b [* c ...].
route_product <- function(coef, route) {
  steps <- seq_len(length(route) - 1)
  if (length(dim(coef)) == 3) {
    Reduce(`*`, lapply(steps, function(i) coef[route[i], route[i + 1], ]))
  } else {
    prod(vapply(steps, function(i) coef[route[i], route[i + 1]], numeric(1)))
  }
}

#' Route as one id cell: ids joined by "|" (the orchestrator shows "A -> M -> B").
route_id <- function(route) paste(route, collapse = "|")
