# Bias-corrected and accelerated (BCa) bootstrap intervals (docs/04, ADR-014, ADR-015).

#' Estimates that get a BCa interval, as one named vector, in the same order for the original fit,
#' each jackknife fit, and the bootstrap arrays. `edges_*` and `htmt_pairs` are fixed from the
#' original fit so every fit yields the same elements.
bca_layout <- function(model, s) {
  paths <- lapply(model$paths, function(p) c(p$from, p$to))
  items <- outer_pairs(model)
  total <- lapply(matrix_to_edges(s$total_effects), function(e) c(e[[1]], e[[2]]))
  indirect <- lapply(matrix_to_edges(s$total_indirect_effects), function(e) c(e[[1]], e[[2]]))
  htmt <- unclass(as.matrix(s$validity$htmt))
  pairs <- list()
  for (r in rownames(htmt)) for (cc in colnames(htmt)) {
    v <- suppressWarnings(as.numeric(htmt[r, cc]))
    if (!is.na(v) && r != cc) pairs[[length(pairs) + 1]] <- c(r, cc)
  }
  list(paths = paths, loadings = items, weights = items, total = total, indirect = indirect, htmt = pairs)
}

#' The parts of summary(fit) that bca_values() reads, without the rest of summary() (VIF, f^2,
#' information criteria, ...), which made the n jackknife fits ~5x slower. seminr's own
#' internal helpers compute them; tests check equality with summary() (seminr is locked by renv).
bca_summary <- function(fit) {
  list(
    total_effects = seminr:::total_effects(fit$path_coef),
    total_indirect_effects = seminr:::total_indirect_effects(fit$path_coef),
    validity = list(htmt = seminr:::HTMT(fit))
  )
}

#' Values of every layout element for one fit (estimates as seminr reports them).
bca_values <- function(layout, fit, s) {
  cell <- function(m, k) unname(suppressWarnings(as.numeric(unclass(as.matrix(m))[k[1], k[2]])))
  c(
    vapply(layout$paths, function(k) cell(fit$path_coef, k), numeric(1)),
    vapply(layout$loadings, function(k) cell(fit$outer_loadings, k), numeric(1)),
    vapply(layout$weights, function(k) cell(fit$outer_weights, k), numeric(1)),
    vapply(layout$total, function(k) cell(s$total_effects, k), numeric(1)),
    vapply(layout$indirect, function(k) cell(s$total_indirect_effects, k), numeric(1)),
    # HTMT sits in the lower triangle of summary() but the upper one of seminr:::HTMT().
    vapply(layout$htmt, function(k) {
      v <- cell(s$validity$htmt, k)
      if (is.na(v)) cell(s$validity$htmt, rev(k)) else v
    }, numeric(1))
  )
}

#' Bootstrap replications (B x k) in layout order, from seminr's arrays.
bca_replicates <- function(layout, a) {
  b <- dim(a$boot_paths)[3]
  # One column per key; an empty key list (e.g. no indirect effects) gives a B x 0 matrix.
  cols <- function(keys, draws) {
    if (length(keys) == 0) return(matrix(numeric(0), nrow = b, ncol = 0))
    matrix(vapply(keys, draws, numeric(b)), nrow = b)
  }
  cbind(
    cols(layout$paths, function(k) a$boot_paths[k[1], k[2], ]),
    cols(layout$loadings, function(k) a$boot_loadings[k[1], k[2], ]),
    cols(layout$weights, function(k) a$boot_weights[k[1], k[2], ]),
    cols(layout$total, function(k) a$boot_total_paths[k[1], k[2], ]),
    cols(layout$indirect, function(k) a$boot_total_paths[k[1], k[2], ] - a$boot_paths[k[1], k[2], ]),
    cols(layout$htmt, function(k) htmt_draws(a$boot_HTMT, k[1], k[2]))
  )
}

#' BCa intervals for every layout element.
#'
#' Resamples: seminr's bootstrap replications, the same ones behind the percentile columns, so all
#' bootstrap tables come from one set of resamples (ADR-015). The interval is computed by
#' boot::boot.ci(type = "bca") (Efron, 1987; Davison & Hinkley, 1997, sec. 5.3):
#'   z0 = qnorm(#{t* < t0} / B),  a = sum(L^3) / (6 * sum(L^2)^1.5),
#'   bounds = quantiles of t* at pnorm(z0 + (z0 + z) / (1 - a (z0 + z))), z = qnorm(alpha/2, 1 - alpha/2)
#' with jackknife influence values L from boot::empinf(type = "jack"). The n leave-one-out fits
#' are seminr fits with the same settings; they are cached, so each runs once for all elements.
#' The jackknife has no random part, so BCa adds no seed dependence beyond the bootstrap.
#' One-tailed tests use conf = 1 - 2 alpha (bounds at alpha and 1 - alpha), as for percentile.
#' bias = mean(t*) - t0, as printed by boot. Elements whose BCa cannot be formed (constant
#' distribution, z0 or a not finite) get NA bounds. boot's notice about extreme order statistics
#' used as endpoints is muffled.
#'
#' @return list(original, mean, bias, ci_lo, ci_hi) of vectors in layout order.
bca_intervals <- function(data, model, settings, fit, s, arrays, alpha, tails) {
  layout <- bca_layout(model, s)
  t0 <- bca_values(layout, fit, s)
  t <- bca_replicates(layout, arrays)
  n <- nrow(data)
  cache <- new.env()
  statistic <- function(d, i) {
    left_out <- if (length(i) == n) 0L else which(!(seq_len(n) %in% i))
    key <- as.character(left_out)
    if (is.null(cache[[key]])) {
      if (left_out == 0L) {
        cache[[key]] <- t0
      } else {
        # seminr prints a few lines per fit; keep n fits of chatter out of the protocol log.
        utils::capture.output(suppressMessages({
          f <- estimate_seminr(d[i, , drop = FALSE], model, settings)
          v <- bca_values(layout, f, bca_summary(f))
        }))
        cache[[key]] <- v
      }
      progress(min(1, length(ls(cache)) / (n + 1)), eta_seconds = NULL)
    }
    cache[[key]]
  }
  boot_out <- structure(
    list(t0 = t0, t = t, R = nrow(t), data = data, seed = NULL, statistic = statistic,
         sim = "ordinary", call = quote(boot::boot()), stype = "i", strata = rep(1, n),
         weights = rep(1 / n, n)),
    class = "boot"
  )
  conf <- if (tails == 2) 1 - alpha else 1 - 2 * alpha
  lo <- hi <- rep(NA_real_, length(t0))
  for (j in seq_along(t0)) {
    tj <- t[, j]
    spread <- stats::sd(tj[is.finite(tj)])
    if (!is.finite(t0[j]) || !is.finite(spread) || spread <= 1e-12) next
    L <- boot::empinf(data = data, statistic = statistic, type = "jack", stype = "i", index = j)
    ci <- tryCatch(
      withCallingHandlers(
        boot::boot.ci(boot_out, conf = conf, type = "bca", index = j, L = L)$bca,
        warning = function(w) invokeRestart("muffleWarning")
      ),
      error = function(e) NULL
    )
    if (!is.null(ci)) {
      lo[j] <- ci[1, 4]
      hi[j] <- ci[1, 5]
    }
  }
  m <- colMeans(t, na.rm = TRUE)
  list(layout = layout, original = t0, mean = m, bias = m - t0, ci_lo = lo, ci_hi = hi)
}

BCA_COLUMNS <- c("original", "mean", "bias", "ci_lo", "ci_hi")

#' The six BCa tables, keyed like the percentile tables.
bca_tables <- function(b) {
  sizes <- vapply(b$layout, length, integer(1))
  ends <- cumsum(sizes)
  part <- function(name, keys) {
    k <- match(name, names(b$layout))
    idx <- if (sizes[k] == 0) integer(0) else (ends[k] - sizes[k] + 1):ends[k]
    rows <- lapply(seq_along(idx), function(r) {
      j <- idx[r]
      c(as.list(b$layout[[k]][[r]]), list(b$original[j], b$mean[j], b$bias[j], b$ci_lo[j], b$ci_hi[j]))
    })
    tbl_list(c(keys, BCA_COLUMNS), rows)
  }
  list(
    boot_path_coefficients_bca = part("paths", c("from", "to")),
    boot_effects_indirect_total_bca = part("indirect", c("from", "to")),
    boot_effects_total_bca = part("total", c("from", "to")),
    boot_outer_loadings_bca = part("loadings", c("indicator", "construct")),
    boot_outer_weights_bca = part("weights", c("indicator", "construct")),
    boot_htmt_bca = part("htmt", c("construct_a", "construct_b"))
  )
}
