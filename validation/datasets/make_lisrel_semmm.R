# Data with exactly the covariance matrix that LISREL 8.80 printed for validation/expected/literature/
# lisrel_semmm.json (N = 600). The team's raw data stay out of the repository; under ML with the
# Wishart likelihood and listwise deletion the estimates depend on the covariance matrix and N only.
# MASS::mvrnorm(empirical = TRUE) reproduces the matrix to machine precision. The matrix is printed
# with two decimals, so estimates differ from LISREL's by rounding (see the test tolerances).
#
# Run from rworker/ so renv is active:
#   ..\r\R-4.4.3\bin\x64\Rscript.exe ..\validation\datasets\make_lisrel_semmm.R
v <- c("RC1","RC2","RC3","RC4","SK1","SK2","SK3","SK4","NB1","NB2","NB3","NB4","RD1","RD2","RD3","RD4")
low <- c(
1.48,
0.86,1.46,
0.78,0.78,1.49,
0.90,0.85,0.82,1.49,
-0.28,-0.26,-0.39,-0.39,1.42,
-0.34,-0.34,-0.36,-0.41,0.80,1.40,
-0.41,-0.38,-0.47,-0.47,0.93,0.90,1.58,
-0.32,-0.31,-0.34,-0.37,0.71,0.75,0.90,1.54,
-0.42,-0.44,-0.41,-0.43,0.45,0.45,0.56,0.49,1.46,
-0.36,-0.45,-0.43,-0.45,0.49,0.46,0.52,0.46,0.96,1.49,
-0.33,-0.42,-0.39,-0.37,0.47,0.47,0.50,0.42,0.87,0.91,1.47,
-0.44,-0.45,-0.40,-0.47,0.39,0.45,0.52,0.39,1.01,0.99,0.85,1.61,
-0.40,-0.35,-0.32,-0.47,0.30,0.43,0.47,0.42,0.36,0.33,0.30,0.37,1.49,
-0.37,-0.38,-0.29,-0.40,0.28,0.31,0.34,0.26,0.38,0.32,0.34,0.36,0.82,1.33,
-0.46,-0.40,-0.39,-0.43,0.32,0.35,0.43,0.34,0.37,0.38,0.34,0.39,0.81,0.80,1.41,
-0.40,-0.34,-0.38,-0.36,0.25,0.32,0.30,0.27,0.34,0.35,0.33,0.32,0.76,0.76,0.74,1.42)
S <- lavaan::lav_matrix_lower2full(low); dimnames(S) <- list(v, v)
set.seed(20261125)
df <- as.data.frame(MASS::mvrnorm(600, mu = rep(3, 16), Sigma = S, empirical = TRUE))
out <- file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE))), "lisrel_semmm.csv")
utils::write.csv(round(df, 10), out, row.names = FALSE)
stopifnot(max(abs(stats::cov(utils::read.csv(out)) - S)) < 1e-9)
