# Run from rworker/ so renv is active:
#   ..\r\R-4.4.3\bin\x64\Rscript.exe tests\testthat.R
library(testthat)
suppressPackageStartupMessages(library(seminr))

result <- testthat::test_dir(file.path("tests", "testthat"), reporter = "summary", stop_on_failure = TRUE)
invisible(result)
