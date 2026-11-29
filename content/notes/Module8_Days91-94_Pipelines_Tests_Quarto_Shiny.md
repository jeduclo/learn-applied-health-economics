# Module 8 — Delivery, Communication and Career

Modules 5 to 7 built the Renavex model and tested it against the evidence. Module 8 is about delivering it: to a reviewer who must rerun it, a committee that must read it, a payer who wants to try their own price, and an employer who wants to see what you can do.

- **Days 91–94** turn the model into a reproducible product. You build a pipeline that knows what to rerun, a test suite that catches bugs, a report rendered from one source into HTML, Word and PDF, and a Shiny app.
- **Days 95–99** are about communication and career: explaining uncertainty, a French day, briefing notes, consulting deliverables, and the portfolio and mock interview.
- **Day 100** is the final capstone, a mock HTA dossier defended before a mock committee.

Nothing new is estimated in Days 91–94. Every number comes from the Module 6 model, and each day checks that it still matches the Day 80 capstone.

---

# DAY 91 — Reproducible Pipelines: targets, renv, Git and Parameter Tables

The Day 80 capstone is a script of a few hundred lines that takes about two minutes. If you change one input, you rerun all of it, and you hope you remembered everything that depended on that input. A pipeline tool removes the hoping. It records what each result depends on (code, data files, settings) and reruns only what is out of date. Today you split the model into estimation and model steps joined by parameter tables. You run the model as a `targets` pipeline, record package versions with `renv`, and put parameters and results under version control.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 91.1 Why a pipeline |
| 0:30 – 1:05 | 91.2 Parameter tables |
| 1:05 – 1:20 | Break |
| 1:20 – 2:05 | 91.3 The targets pipeline |
| 2:05 – 2:30 | 91.4 Changing a setting |
| 2:30 – 2:45 | Break |
| 2:45 – 3:05 | 91.5 A path that is not a file |
| 3:05 – 3:30 | 91.6 Package versions with renv |
| 3:30 – 3:50 | 91.7 Parameters under version control |
| 3:50 – 4:10 | 91.8 Truth check |
| 4:10 – 5:00 | 91.9 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 91.1 Why a pipeline (30 min)

A health economic model is a chain of steps:

1. Fit survival models, utilities and costs to the trial.
2. Assemble the inputs.
3. Run the cohort model for five options.
4. Draw 1,000 probabilistic samples and run each one.
5. Summarize: frontier, acceptability curves, threshold price, EVPI.
6. Write tables, figures and a report.

The `targets` package (Landau, *Journal of Open Source Software*, 2021) treats each step as a *target*: a named R object built by a function call. It stores each target with a fingerprint (hash) of the code and inputs that made it. When you run `tar_make()`, it rebuilds a target only if one of those fingerprints changed, and skips the rest. Its predecessor was `drake`, and the idea goes back to GNU Make.

The model's functions do not change. `targets` only adds the bookkeeping that tells you whether your results are up to date with the current code, data and settings.

---

## 91.2 Parameter tables (35 min)

Until now, the model's inputs lived in an R list built from the trial each time a script ran. That is fine for a course, but awkward for a review. A reviewer has to rerun the estimation to see a single input, and the app and tests need the person-level trial data.

So the pipeline separates **estimation** from the **model**, with a set of small CSV files in between, `params/`:

| File | Contents |
|---|---|
| `model_params.csv` | 12 parameters: value, standard error, distribution, label, source |
| `survival_models.csv`, `survival_vcov.csv` | the Weibull and Gompertz coefficients and their covariance matrices (for the probabilistic analysis) |
| `cohorts.csv` | the nine age-by-eGFR cohorts: counts (all ≥ 190), weights, mean covariates |
| `options.csv` | the five options |
| `settings.csv` | discount rate, horizon, price, willingness to pay, draws, seed (edited by hand) |

All of them are aggregate. The model, tests, report and app need only these files, so they can run anywhere. The trial data stays in the secure environment.

`write_params()` writes the numbers with 17 significant digits, so that reading them back gives exactly the same doubles. `read_params()` runs checks before returning the inputs, and stops with every problem it finds:

- every required parameter is present;
- utilities lie between 0 and 1;
- costs are not negative;
- covariance matrices are positive definite;
- no cohort is below the small-cell rule (Day 6).

```r
# Checks on a set of parameter tables; returns a character vector of problems (empty = fine).
check_params <- function(mp, sm, sv, cl, op) {
  bad <- character(0); add <- function(ok, msg) if (!isTRUE(ok)) bad <<- c(bad, msg)
  miss <- setdiff(REQUIRED, mp$name); add(length(miss) == 0, paste("missing parameter:", paste(miss, collapse = ", ")))
  add(!anyDuplicated(mp$name), "duplicated parameter names")
  v <- setNames(mp$value, mp$name)
  add(all(is.finite(mp$value)), "non-numeric or missing value")
  add(all(is.na(mp$se) | mp$se >= 0), "negative standard error")
  for (u in c("u_ckd", "u_kf")) if (u %in% names(v)) add(v[[u]] > 0 && v[[u]] < 1, paste(u, "must lie between 0 and 1"))
  if (all(c("u_ckd", "u_kf") %in% names(v))) add(v[["u_kf"]] < v[["u_ckd"]], "utility with kidney failure must be below CKD")
  hr <- intersect(c("kf_rx", "death_rx", "kf_shape", "hr_after_kf", "sglt2_kf_hr", "sglt2_death_hr"), names(v))
  add(all(v[hr] > 0), "hazard ratios and the Weibull shape must be positive")
  add(all(v[intersect(c("c_base", "c_renavex", "c_dialysis"), names(v))] >= 0), "costs must not be negative")
  add(abs(sum(cl$weight) - 1) < 1e-9, "cohort weights must sum to 1")
  add(all(cl$n >= 6), "a cohort has fewer than 6 patients (small-cell rule)")
  for (m in unique(sm$model)) {
    S <- vcov_matrix(sv, m, sm$term[sm$model == m])
    add(isSymmetric(S, tol = 1e-12), paste("covariance matrix not symmetric:", m))
    add(all(eigen(S, symmetric = TRUE, only.values = TRUE)$values > 0), paste("covariance matrix not positive definite:", m))
  }
  add(all(c("option", "renavex", "kf_hr", "death_hr", "annual_cost") %in% names(op)), "options table is missing columns")
  bad
}
```

```text
name,value,description
discount_rate,0.015,"Annual discount rate for costs and QALYs (CDA-AMC reference case)"
horizon_years,35,"Time horizon in years"
wtp,50000,"Willingness to pay per QALY, main value"
wtp_high,100000,"Willingness to pay per QALY, second value"
renavex_price,2400,"Annual price of Renavex in dollars (course list price)"
psa_draws,1000,"Number of probabilistic draws"
seed,2026,"Random number seed for the draws"
```

---

## 91.3 The targets pipeline (45 min)

`_targets.R` at the root of the repository defines the pipeline: 22 targets in a list. The last one, the report, is Day 93's. Data files and the settings file are declared with `format = "file"`, so `targets` fingerprints their contents, not just their names.

```r
# The Renavex model as a targets pipeline (Day 91). Run from the repository root:
#   Rscript -e 'targets::tar_make()'
# targets works out what is out of date (code, data, parameter tables or settings changed) and reruns only
# that. Course exercise: every number is from invented data.
library(targets)
library(tarchetypes)
source("r/params.R")   # the model's functions; targets also watches them for changes

settings_path <- Sys.getenv("CORRIDOR_SETTINGS", "params/settings.csv")
results_dir <- Sys.getenv("CORRIDOR_RESULTS", "results")
GRID <- seq(0, 150000, by = 2500)

list(
  # Estimation: trial data -> parameter tables
  tar_target(data_files, c("data/renavex_trial.csv", "data/renavex_trial_visits.csv", "data/comparator_inputs.csv",
                           "data/psa_inputs.csv"), format = "file"),
  tar_target(fitted, fit_inputs(data_files)),
  tar_target(param_files, write_params(fitted), format = "file"),
  # Settings a user may change, one target each so that a change reruns only what depends on it
  tar_target(settings_file, settings_path, format = "file"),
  tar_target(settings, read_settings(settings_file)),
  tar_target(rate, settings$discount_rate),
  tar_target(horizon, settings$horizon_years),
  tar_target(price, settings$renavex_price),
  tar_target(wtp, c(settings$wtp, settings$wtp_high)),
  tar_target(n_draws, settings$psa_draws),
  tar_target(seed, settings$seed),
  # The model: parameter tables -> results
  tar_target(inputs, read_params(dirname(param_files[1]))),
  tar_target(base_case, run_inputs(at_price(inputs, price), rate, horizon)),
  tar_target(results, results_table(base_case, wtp[1])),
  tar_target(thresholds, data.frame(wtp = wtp, price = sapply(wtp, function(k) threshold_price(base_case, price, k)))),
  tar_target(psa_list_price, run_psa_m6(psa_draws(inputs, n_draws, seed), rate = rate, horizon = horizon,
                                        cols = c("option", "cost", "qaly", "ly"))),
  tar_target(psa, reprice_psa(psa_list_price, inputs$options, LIST_PRICE, price)),
  tar_target(psa_table, psa_summary(psa, wtp[1])),
  tar_target(ceac_table, ceac(psa, GRID)),
  tar_target(evpi_table, data.frame(wtp = wtp, per_person = sapply(wtp, function(k) evpi(nb_matrix(psa, k))))),
  tar_target(result_files, write_results(list(results = results, thresholds = thresholds, psa_summary = psa_table,
                                              ceac = ceac_table, evpi = evpi_table, psa_draws = psa), results_dir), format = "file"),
  # The report (Day 93): rendered again whenever a result it reads with tar_read() changes
  tar_quarto(report, path = "reports/renavex_report.qmd", quiet = TRUE)
)
```

```r
# Day 91: run the Renavex pipeline from an empty store, look at what it built, then run it again.
library(targets)
source("r/params.R")   # dollars() and the other helpers
unlink("_targets", recursive = TRUE)                     # start clean: nothing built yet
m <- tar_manifest(fields = c("name", "command"))
cat(sprintf("%d targets in _targets.R:\n", nrow(m)))
cat(sprintf("  %-15s %s\n", m$name, substr(gsub("\\s+", " ", m$command), 1, 75)), sep = "")

tar_make(reporter = "silent")                            # first run: builds every target
p <- tar_progress()
cat(sprintf("\nfirst run: %d completed, %d skipped, %d errored\n", sum(p$progress == "completed"),
            sum(p$progress == "skipped"), sum(p$progress == "errored")))
tar_make(reporter = "silent")                            # second run: nothing has changed
p <- tar_progress()
cat(sprintf("second run: %d completed, %d skipped; outdated now: %s\n", sum(p$progress == "completed"),
            sum(p$progress == "skipped"), if (length(tar_outdated())) paste(tar_outdated(), collapse = ", ") else "none"))

r <- tar_read(results)
cat("\nbase case (1.5%, 35 years, list price):\n")
cat(sprintf("  %-38s %10s %8s  %-21s %8s\n", "option", "cost", "QALYs", "status", "ICER"), sep = "")
cat(sprintf("  %-38s %10s %8.3f  %-21s %8s\n", r$option, dollars(r$cost), r$qaly, r$status,
            ifelse(is.na(r$icer), "", dollars(r$icer))), sep = "")
th <- tar_read(thresholds); pt <- tar_read(psa_table); cc <- tar_read(ceac_table)
cat(sprintf("threshold price at $%s: $%s; at $%s: $%s\n", dollars(th$wtp[1]), dollars(th$price[1]), dollars(th$wtp[2]), dollars(th$price[2])))
cat(sprintf("probabilistic (%d draws): ICER $%s; P(combination best) at $50,000 = %.3f\n", tar_read(n_draws),
            dollars(pt$icer[pt$status == "frontier" & !is.na(pt$icer)]), cc$probability[cc$k == 50000 & cc$option == COMBO]))
cat("files written:", paste(tar_read(result_files), collapse = ", "), "\n")
```

```text
22 targets in _targets.R:
  settings_file   settings_path
  data_files      c("data/renavex_trial.csv", "data/renavex_trial_visits.csv", "data/comparat
  settings        read_settings(settings_file)
  fitted          fit_inputs(data_files)
  horizon         settings$horizon_years
  n_draws         settings$psa_draws
  rate            settings$discount_rate
  seed            settings$seed
  price           settings$renavex_price
  wtp             c(settings$wtp, settings$wtp_high)
  param_files     write_params(fitted)
  inputs          read_params(dirname(param_files[1]))
  psa_list_price  run_psa_m6(psa_draws(inputs, n_draws, seed), rate = rate, horizon = horizon
  base_case       run_inputs(at_price(inputs, price), rate, horizon)
  psa             reprice_psa(psa_list_price, inputs$options, LIST_PRICE, price)
  results         results_table(base_case, wtp[1])
  thresholds      data.frame(wtp = wtp, price = sapply(wtp, function(k) threshold_price(base_
  ceac_table      ceac(psa, GRID)
  evpi_table      data.frame(wtp = wtp, per_person = sapply(wtp, function(k) evpi(nb_matrix(p
  psa_table       psa_summary(psa, wtp[1])
  result_files    write_results(list(results = results, thresholds = thresholds, psa_summary 
  report          tarchetypes::tar_quarto_run(args = list(input = "reports/renavex_report.qmd

first run: 22 completed, 0 skipped, 0 errored
second run: 0 completed, 22 skipped; outdated now: none

base case (1.5%, 35 years, list price):
  option                                       cost    QALYs  status                    ICER
  standard care                             221,685    8.382  dominated                     
  SGLT2 inhibitor (generic)                 221,185    8.876  frontier                      
  SGLT2 inhibitor (brand)                   228,764    8.876  dominated                     
  Renavex                                   230,396    9.289  extendedly dominated          
  Renavex + SGLT2 inhibitor (generic)       230,729    9.791  frontier                10,420
threshold price at $50,000: $5,254; at $100,000: $8,860
probabilistic (1000 draws): ICER $10,807; P(combination best) at $50,000 = 0.926
files written: results/results.csv, results/thresholds.csv, results/psa_summary.csv, results/ceac.csv, results/evpi.csv, results/psa_draws.csv 
```

The first run builds all 22 targets in about a minute. The second run skips every one. The results are the Day 80 capstone's to the cent: the combination at $10,420 per QALY, a threshold price of $5,254, and P(best) 0.926 at $50,000.

```r
# Day 91: draw the pipeline's dependency graph (what tar_visnetwork() shows interactively).
suppressPackageStartupMessages({ library(targets); library(igraph) })
e <- tar_network(targets_only = TRUE)$edges
g <- graph_from_data_frame(e)
group <- function(v) ifelse(v %in% c("data_files", "fitted", "param_files"), "estimation",
                     ifelse(v %in% c("settings_file", "settings", "rate", "horizon", "price", "wtp", "n_draws", "seed"), "settings", "model"))
col <- c(estimation = "#f5a524", settings = "#22b8cf", model = "#e93d82")[group(V(g)$name)]
lay <- layout_with_sugiyama(g)$layout
lay <- lay[, 2:1]; lay[, 1] <- -lay[, 1]                  # left to right
png("figures/day91_pipeline.png", width = 1500, height = 900, res = 130)
par(mar = c(0.5, 0.5, 2, 0.5))
plot(g, layout = lay, vertex.shape = "rectangle", vertex.size = 30, vertex.size2 = 6, vertex.color = col, vertex.frame.color = NA,
     vertex.label.cex = 0.7, vertex.label.color = "black", edge.arrow.size = 0.35, edge.color = "grey55",
     main = "The Renavex pipeline: estimation (orange), settings (blue), model (pink)")
invisible(dev.off())
cat(sprintf("%d targets, %d dependencies; longest path %d steps\n", vcount(g), ecount(g), diameter(g, directed = TRUE)))
cat("upstream of the threshold prices:", paste(sort(setdiff(names(subcomponent(g, "thresholds", "in")), "thresholds")), collapse = ", "), "\n")
```

```text
22 targets, 44 dependencies; longest path 6 steps
upstream of the threshold prices: base_case, data_files, fitted, horizon, inputs, param_files, price, rate, settings, settings_file, wtp 
```

![The pipeline's dependency graph](figures/day91_pipeline.png)

Two design choices in `_targets.R` matter:

- **One target per setting.** `rate`, `horizon` and `price` are each their own target. If you change the price, `rate` is rebuilt but its value is unchanged, so `targets` skips everything that depends only on `rate`.
- **Probabilistic draws at the list price.** The PSA (`psa_list_price`) is run at the list price, and `psa` reprices it. Cost is linear in the price: each option with Renavex costs (new price − list price) × its discounted life-years more in every draw. So a price change reruns the repricing, not the 1,000 model runs.

The store, `_targets/`, holds every target, including `fitted`, whose survival models contain the trial data. It is git-ignored and stays in the secure environment. Commit only `params/` and `results/`.

---

## 91.4 Changing a setting (25 min)

**Try it (25 min).** A payer asks for results at $150,000 per QALY as well. Change `wtp_high` in a copy of the settings and let `targets` decide what to rerun.

<details><summary>Solution</summary>

```r
# Day 91 exercise: a payer asks for results at $150,000 per QALY as well. Change one setting and let targets
# work out what to rerun. Works on a copy of the store and writes to a scratch folder, so the course's
# own results stay as they are.
library(targets)
source("r/params.R")   # dollars() and the other helpers
tmp <- tempfile("day91_"); dir.create(tmp)
store <- file.path(tmp, "_targets"); invisible(file.copy("_targets", tmp, recursive = TRUE))
s <- read.csv("params/settings.csv"); s$value[s$name == "wtp_high"] <- 150000
write.csv(s, file.path(tmp, "settings.csv"), row.names = FALSE)
Sys.setenv(CORRIDOR_SETTINGS = file.path(tmp, "settings.csv"), CORRIDOR_RESULTS = file.path(tmp, "results"))
cat("outdated before the run:", paste(tar_outdated(store = store), collapse = ", "), "\n")
# (the report target is left out: it writes into reports/, which this scratch run must not overwrite)
tar_make(names = setdiff(tar_manifest()$name, "report"), store = store, reporter = "silent")
p <- tar_progress(store = store)
cat("rebuilt:", paste(p$name[p$progress == "completed"], collapse = ", "), "\n")
cat("skipped:", paste(p$name[p$progress == "skipped"], collapse = ", "), "\n")
th <- tar_read(thresholds, store = store); ev <- tar_read(evpi_table, store = store)
cat(sprintf("threshold price at $%s per QALY: $%s; EVPI per person $%s\n", trimws(dollars(th$wtp)), trimws(dollars(th$price)), trimws(dollars(ev$per_person))), sep = "")
```

```text
outdated before the run: psa_list_price, result_files, price, horizon, report, rate, wtp, thresholds, evpi_table, psa, seed, settings_file, base_case, psa_table, results, n_draws, ceac_table, settings 
rebuilt: settings_file, settings, horizon, n_draws, rate, seed, price, wtp, results, thresholds, evpi_table, psa_table, result_files 
skipped: data_files, fitted, param_files, inputs, psa_list_price, base_case, psa, ceac_table 
threshold price at $50,000 per QALY: $5,254; EVPI per person $691
threshold price at $150,000 per QALY: $12,466; EVPI per person $616
```

`tar_outdated()` lists everything downstream of the settings, because it cannot know in advance which values will change. `tar_make()` reruns the settings targets, sees that `rate`, `horizon` and `price` have the same values as before, and so skips the model, the 1,000-draw analysis and the acceptability curves. Only the tables that use the willingness to pay are rebuilt.

At $150,000 per QALY the threshold price is $12,466.

</details>

One caution: `targets` fingerprints the saved file, and an R object saved on a system whose text encoding differs (UTF-8 against a plain C locale) produces a different file. Run a pipeline in one consistent environment, which is also what `renv` (91.6) is for.

---

## 91.5 A path that is not a file (20 min)

**Bug of the day.** A target reads a unit-cost file by its path, but the path is not declared as a file. The file changes; the pipeline says nothing is out of date.

```r
# Day 91 bug of the day: a pipeline reads a data file by its path, but does not tell targets that the
# path is a file. The file changes; targets sees the same text "unit_costs.csv" and keeps the old result.
library(targets)
run <- function(script) {
  tmp <- tempfile("toy_"); dir.create(tmp); old <- setwd(tmp); on.exit(setwd(old))
  write.csv(data.frame(item = c("dialysis", "clinic visit"), cost = c(60159, 85)), "unit_costs.csv", row.names = FALSE)
  writeLines(c("library(targets)", script), "_targets.R")
  tar_make(reporter = "silent")
  before <- tar_read(total)
  write.csv(data.frame(item = c("dialysis", "clinic visit"), cost = c(63207, 85)), "unit_costs.csv", row.names = FALSE)   # updated cost
  out <- tar_outdated()
  tar_make(reporter = "silent")
  cat(sprintf("  total before the edit %s, after the edit and a rerun %s (should be 63,292); outdated: %s\n",
              format(before, big.mark = ","), format(tar_read(total), big.mark = ","), if (length(out)) paste(out, collapse = ", ") else "nothing"))
}
cat("bug - the path is just text:\n")
run('list(tar_target(costs, read.csv("unit_costs.csv")), tar_target(total, sum(costs$cost)))')
cat("fix - the path is a file target, so targets hashes the file's contents:\n")
run('list(tar_target(costs_file, "unit_costs.csv", format = "file"), tar_target(costs, read.csv(costs_file)),
          tar_target(total, sum(costs$cost)))')
```

```text
bug - the path is just text:
  total before the edit 60,244, after the edit and a rerun 60,244 (should be 63,292); outdated: nothing
fix - the path is a file target, so targets hashes the file's contents:
  total before the edit 60,244, after the edit and a rerun 63,292 (should be 63,292); outdated: total, costs, costs_file
```

Without `format = "file"`, the target's command is the text `read.csv("unit_costs.csv")`. That text did not change, so `targets` keeps the old total, which is now wrong by $3,048. With the file declared, `targets` hashes its contents and reruns the three targets that depend on it. Every input file a pipeline reads needs its own `format = "file"` target.

---

## 91.6 Package versions with renv (25 min)

A model rerun with a newer version of `flexsurv` or `survival` can give slightly different numbers, and a few years later the old versions may not install at all. `renv` records the exact version of every package a project uses in a lockfile, `renv.lock`. `renv::restore()` installs those versions into a project library on another computer.

The course repository lists its R packages in `DESCRIPTION`. It is not a package; the file only tells `renv` what to record.

```r
# Day 91: record the exact R package versions the course was tested with, in renv.lock. renv reads the
# packages listed in DESCRIPTION ("explicit" snapshot) and their dependencies.
lock <- renv::lockfile_create(type = "explicit", project = ".")
invisible(capture.output(suppressMessages(renv::lockfile_write(lock, "renv.lock"))))
pk <- lock$Packages
cat(sprintf("renv.lock: R %s, %d packages (the %d in DESCRIPTION and their dependencies)\n", lock$R$Version, length(pk),
            length(trimws(strsplit(read.dcf("DESCRIPTION", "Imports"), ",")[[1]]))))
for (p in c("targets", "tarchetypes", "renv", "testthat", "quarto", "shiny", "flexsurv", "survival"))
  cat(sprintf("  %-12s %-9s %s\n", p, pk[[p]]$Version, pk[[p]]$Repository))
cat("on another computer: renv::restore() installs these versions into a project library\n")
```

```text
renv.lock: R 4.5.3, 206 packages (the 41 in DESCRIPTION and their dependencies)
  targets      1.12.1    CRAN
  tarchetypes  0.14.2    CRAN
  renv         1.3.1     CRAN
  testthat     3.3.2     CRAN
  quarto       1.5.1     CRAN
  shiny        1.14.0    CRAN
  flexsurv     2.3.2     CRAN
  survival     3.8-12    CRAN
on another computer: renv::restore() installs these versions into a project library
```

On your own project, the usual steps are:

1. `renv::init()` once, which creates a project library and `renv.lock`.
2. `renv::snapshot()` after installing or updating packages.
3. `renv::restore()` on a new machine.

Commit `renv.lock` with the code.

---

## 91.7 Parameters under version control (20 min)

Git records every change to the parameter tables and results. A tag marks the version sent to a review team, so it can be recovered exactly when a reviewer asks about it months later.

```r
# Day 91: put the parameter tables and results under version control, tag the base case, change a price
# and see exactly what changed. Runs git in a scratch folder (fixed names and dates so the output repeats).
tmp <- tempfile("repo_"); dir.create(tmp)
invisible(file.copy(c("params", "results"), tmp, recursive = TRUE))
invisible(Sys.setenv(GIT_AUTHOR_NAME = "Analyst", GIT_AUTHOR_EMAIL = "analyst@example.org", GIT_COMMITTER_NAME = "Analyst",
           GIT_COMMITTER_EMAIL = "analyst@example.org", GIT_AUTHOR_DATE = "2026-11-28T09:00:00", GIT_COMMITTER_DATE = "2026-11-28T09:00:00"))
git <- function(...) system2("git", c("-C", tmp, ...), stdout = TRUE, stderr = TRUE)
invisible(git("init", "-q", "-b", "main")); invisible(git("add", ".")); invisible(git("commit", "-q", "-m", shQuote("Base case: list price")))
invisible(git("tag", "-a", "v1.0", "-m", shQuote("Base case submitted to the review team")))
s <- file.path(tmp, "params", "settings.csv"); x <- readLines(s)
writeLines(sub("^renavex_price,2400,", "renavex_price,1940,", x), s)
cat("git diff --word-diff:\n"); cat(paste0("  ", git("diff", "--word-diff", "--unified=0", "params/settings.csv")[-(1:4)]), sep = "\n")
invisible(Sys.setenv(GIT_AUTHOR_DATE = "2026-11-28T15:00:00", GIT_COMMITTER_DATE = "2026-11-28T15:00:00"))
invisible(git("commit", "-q", "-am", shQuote("Scenario: price at the substitution threshold ($1,940)")))
cat("\ngit log --oneline --decorate:\n"); cat(paste0("  ", git("log", "--oneline", "--decorate")), sep = "\n")
cat("\nthe tagged base case can always be recovered (git show v1.0:params/settings.csv):\n")
cat(paste0("  ", grep("price", git("show", "v1.0:params/settings.csv"), value = TRUE)), sep = "\n")
```

```text
git diff --word-diff:
  @@ -6 +6 @@ wtp_high,100000,"Willingness to pay per QALY, second value"
  [-renavex_price,2400,"Annual-]{+renavex_price,1940,"Annual+} price of Renavex in dollars (course list price)"

git log --oneline --decorate:
  0551af9 (HEAD -> main) Scenario: price at the substitution threshold ($1,940)
  26f2d02 (tag: v1.0) Base case: list price

the tagged base case can always be recovered (git show v1.0:params/settings.csv):
  renavex_price,2400,"Annual price of Renavex in dollars (course list price)"
```

A parameter change is a one-line diff with a commit message that says why. That is also why parameters belong in CSV tables rather than in the code or a binary file. In Git Bash or the VS Code terminal on Windows, the same commands work as written.

---

## 91.8 Truth check (20 min)

```r
# Day 91 truth check. Two questions: does the pipeline reproduce the Day 80 capstone exactly (it should:
# same functions, same inputs, same seed), and how far is its answer from the model run on the
# generator's true parameters?
library(targets)
source("r/params.R")
r <- tar_read(results); ps <- tar_read(psa); cc <- tar_read(ceac_table)
m6 <- read.csv("capstone/m6_output/results.csv"); d6 <- read.csv("capstone/m6_output/psa_draws.csv")
cat(sprintf("deterministic costs: largest difference from Day 80 $%.2e; QALYs %.2e\n", max(abs(r$cost - m6$det_cost)), max(abs(r$qaly - m6$det_qaly))))
cat(sprintf("probabilistic draws: %d rows, largest cost difference $%.2e, QALY difference %.2e\n", nrow(ps),
            max(abs(ps$cost - d6$cost)), max(abs(ps$qaly - d6$qaly))))
cat(sprintf("P(combination best) at $50,000: pipeline %.3f, Day 80 %.3f\n", cc$probability[cc$k == 50000 & cc$option == COMBO], m6$p_best_50k[m6$option == COMBO]))
th <- read.csv("capstone/m6_output/threshold_price.csv")
cat(sprintf("threshold price at $50,000: pipeline $%s, Day 80 $%s\n", dollars(tar_read(thresholds)$price[1]), dollars(th$price_deterministic[1])))
tr <- trial_load(); ti <- true_inputs(tr); inp <- tar_read(inputs)
t <- cohort_model(ti$p, inp$cells, inp$options, ti$u, ti$k)
ft <- frontier(t)
cat(sprintf("truth: frontier %s; combination vs SGLT2 inhibitor $%s per QALY (pipeline $%s)\n",
            paste(ft$option[ft$status == "frontier"], collapse = " > "), dollars(decision(t)[["icer"]]), dollars(decision(tar_read(base_case))[["icer"]])))
```

```text
deterministic costs: largest difference from Day 80 $4.66e-10; QALYs 5.33e-15
probabilistic draws: 5000 rows, largest cost difference $5.24e-10, QALY difference 4.97e-14
P(combination best) at $50,000: pipeline 0.926, Day 80 0.926
threshold price at $50,000: pipeline $5,254, Day 80 $5,254
truth: frontier standard care > SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic); combination vs SGLT2 inhibitor $8,186 per QALY (pipeline $10,420)
```

The pipeline reproduces Day 80 to within $10⁻⁹. The deterministic results, all 5,000 probabilistic rows and the threshold price all match. Reorganizing the code changed nothing.

Against the truth, the answer is the same as on Day 80: the true frontier includes standard care, and the true ICER is $8,186. A pipeline makes a model reproducible, not right.

---

## 91.9 Mini-project and Python check (50 min)

```r
# Day 91 mini-project: a parameter table a reviewer can check, with the version (MD5) of every file the
# results came from. Writes docs/m8_parameters.md.
library(targets)
source("r/params.R")
inp <- read_params(); s <- read.csv("params/settings.csv")
tb <- inp$table
fmt <- function(x, n) ifelse(abs(x) >= 100, trimws(dollars(x)), formatC(x, digits = n, format = "f"))
md <- c("# Renavex model: parameters and settings", "",
        "Generated by `day91/mini_project_parameter_report.R` from `params/`. Course exercise: invented data.", "",
        "## Model parameters", "",
        md_table(data.frame(Parameter = tb$label, Value = fmt(tb$point, 3), `95% interval` = paste(fmt(tb$low, 3), "to", fmt(tb$high, 3)),
                            Distribution = tb$dist, Source = tb$source, check.names = FALSE)), "",
        "Survival model coefficients and their covariance are in `params/survival_models.csv` and `params/survival_vcov.csv`; the nine",
        "cohorts (age by eGFR) and their weights in `params/cohorts.csv`; the five options in `params/options.csv`.", "",
        "## Settings", "", md_table(data.frame(Setting = s$name, Value = format(s$value, scientific = FALSE, trim = TRUE, drop0trailing = TRUE), Meaning = s$description)), "",
        "## File versions (MD5)", "",
        md_table(data.frame(File = c(list.files("params", full.names = TRUE), tar_read(result_files)),
                            MD5 = unname(substr(tools::md5sum(c(list.files("params", full.names = TRUE), tar_read(result_files))), 1, 12)))))
writeLines(md, "docs/m8_parameters.md")
cat(sprintf("docs/m8_parameters.md: %d parameters, %d settings, %d files fingerprinted\n", nrow(tb), nrow(s),
            length(list.files("params")) + length(tar_read(result_files))))
```

```markdown
# Renavex model: parameters and settings

Generated by `day91/mini_project_parameter_report.R` from `params/`. Course exercise: invented data.

## Model parameters

| Parameter | Value | 95% interval | Distribution | Source |
|---|---|---|---|---|
| Renavex HR, kidney failure | 0.724 | 0.569 to 0.922 | lognormal | trial, Weibull model (SE of the log HR) |
| Renavex HR, death | 0.869 | 0.642 to 1.176 | lognormal | trial, Gompertz model (SE of the log HR) |
| Weibull shape, kidney failure | 1.134 | 1.013 to 1.271 | lognormal | trial, Weibull model (SE of the log shape) |
| HR for death after kidney failure | 2.847 | 1.830 to 4.429 | lognormal | trial, Cox model with KF as a time-varying covariate |
| Utility, CKD | 0.813 | 0.808 to 0.819 | beta | trial visits, SE clustered by patient |
| Utility, kidney failure | 0.594 | 0.546 to 0.641 | beta | trial visits, SE clustered by patient |
| Annual cost, any patient | 3,525 | 3,208 to 3,858 | gamma | trial cost regression, SE clustered by patient |
| Extra annual cost, Renavex | 1,996 | 1,601 to 2,435 | gamma | trial cost regression, SE clustered by patient |
| Extra annual cost, kidney failure | 63,207 | 60,107 to 66,384 | gamma | trial cost regression, SE clustered by patient |
| SGLT2 inhibitor HR, kidney failure | 0.850 | 0.751 to 0.962 | lognormal | course input (data/psa_inputs.csv), 95% interval |
| SGLT2 inhibitor HR, death | 0.920 | 0.821 to 1.031 | lognormal | course input (data/psa_inputs.csv), 95% interval |

Survival model coefficients and their covariance are in `params/survival_models.csv` and `params/survival_vcov.csv`; the nine
cohorts (age by eGFR) and their weights in `params/cohorts.csv`; the five options in `params/options.csv`.

## Settings

| Setting | Value | Meaning |
|---|---|---|
| discount_rate | 0.015 | Annual discount rate for costs and QALYs (CDA-AMC reference case) |
| horizon_years | 35 | Time horizon in years |
| wtp | 50000 | Willingness to pay per QALY, main value |
| wtp_high | 100000 | Willingness to pay per QALY, second value |
| renavex_price | 2400 | Annual price of Renavex in dollars (course list price) |
| psa_draws | 1000 | Number of probabilistic draws |
| seed | 2026 | Random number seed for the draws |

## File versions (MD5)

| File | MD5 |
|---|---|
| params/cohorts.csv | 33b72af2bf05 |
| params/model_params.csv | 47fc13e0758f |
| params/options.csv | 70053836187d |
| params/settings.csv | 3631e836cd6c |
| params/survival_models.csv | 758f770da41b |
| params/survival_vcov.csv | 01a48c2c3981 |
| results/results.csv | 5d2e4edcd13c |
| results/thresholds.csv | ed18d16ca871 |
| results/psa_summary.csv | 905d667e320c |
| results/ceac.csv | 3f220d9fdfdd |
| results/evpi.csv | f1833cf7626d |
| results/psa_draws.csv | 3437bfc3856b |
```

> **Why it matters at work:** reviewers at CDA-AMC and INESSS, and journal referees, must be able to rerun a model and trace every input to its source. Consultancies run the same model many times for different countries, prices and comparators. A pipeline with parameter tables, locked package versions and version control makes those reruns cheap and auditable. It also lets a second analyst take over a project.
>
> **Where you'll meet this:** the `targets` manual (Landau); the `renv` documentation; the R packages for health economic evaluation tutorials by Smith, Mohammed and Schneider (*Wellcome Open Research*, 2023); team Git workflows.

The pipeline's results, recomputed in pandas from the CSV files alone:

```python
"""Day 91 check in Python: read the pipeline's parameter tables and results (no R) and recompute the
frontier, the threshold price and the acceptability at $50,000."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.econ import frontier  # noqa: E402

mp = pd.read_csv("params/model_params.csv")
print(f"parameters: {len(mp)}; utilities CKD {mp.value[mp.name == 'u_ckd'].item():.4f}, kidney failure {mp.value[mp.name == 'u_kf'].item():.4f}")
r = pd.read_csv("results/results.csv")
f = frontier(r[["option", "cost", "qaly"]].copy())
combo = "Renavex + SGLT2 inhibitor (generic)"
print("frontier:", " > ".join(f.option[f.status == "frontier"]), f"(ICER ${f.icer[f.option == combo].item():,.0f})")
a, b = r[r.option == combo].iloc[0], r[r.option == "SGLT2 inhibitor (generic)"].iloc[0]
inmb = 50000 * (a.qaly - b.qaly) - (a.cost - b.cost)
print(f"threshold price = 2,400 + INMB / life-years = 2,400 + {inmb:,.0f} / {a.ly:.3f} = ${2400 + inmb / a.ly:,.0f}")
ps = pd.read_csv("results/psa_draws.csv")
nb = ps.assign(nb=50000 * ps.qaly - ps.cost).pivot(index="draw", columns="option", values="nb")
print(f"P(combination best) at $50,000: {(nb.idxmax(axis=1) == combo).mean():.3f}")
print(f"EVPI per person at $50,000: ${nb.max(axis=1).mean() - nb.mean().max():,.0f}")
```

```text
parameters: 12; utilities CKD 0.8134, kidney failure 0.5938
frontier: SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic) (ICER $10,420)
threshold price = 2,400 + INMB / life-years = 2,400 + 36,249 / 12.700 = $5,254
P(combination best) at $50,000: 0.926
EVPI per person at $50,000: $691
```

```text
Rscript -e "targets::tar_make()"
python -m pytest -q
git add params results _targets.R DESCRIPTION renv.lock
git commit -m "Day 91: the Renavex model as a targets pipeline with parameter tables and renv.lock"
```

### Day 91 checklist

- [ ] I separate estimation from the model with aggregate parameter tables, and validate them when they are read
- [ ] I write a targets pipeline, run it, and read which targets were rebuilt and why
- [ ] I declare every input file with format = "file"
- [ ] I record package versions with renv and restore them on another computer
- [ ] I version parameters and results with Git and tag the version sent for review

## Bloc français (30 min)

**Thème : la reproductibilité.**

> Le modèle est maintenant un pipeline : les paramètres sont dans des tableaux, chaque résultat sait de quoi il dépend, et seules les étapes touchées par un changement sont refaites. Les versions des packages sont enregistrées dans un fichier de verrouillage. Un évaluateur peut donc refaire exactement nos calculs, même dans plusieurs années.

| Français | English |
|---|---|
| la reproductibilité | reproducibility |
| le pipeline de calcul | computational pipeline |
| le tableau de paramètres | parameter table |
| la dépendance | dependency |
| à jour | up to date |
| refaire un calcul | to rerun a calculation |
| le fichier de verrouillage | lockfile |
| la gestion de versions | version control |
| la version enregistrée (le commit) | commit |
| l'étiquette (de version) | (version) tag |
| la traçabilité | traceability |
| l'évaluateur, l'évaluatrice | reviewer |

**Exercices**

1. Translate: "Only the targets that depend on the price were rebuilt."
2. Translate: « Chaque paramètre du modèle est accompagné de sa source et de son intervalle de confiance. »
3. In three French sentences, explain to a reviewer how to rerun the model on their own computer.

<details><summary>Réponses</summary>

1. *Seules les cibles qui dépendent du prix ont été refaites.*
2. "Every model parameter comes with its source and its confidence interval."
3. Example: *Installez R et les packages enregistrés avec renv::restore(). Ouvrez le projet et lancez targets::tar_make(). Les résultats apparaissent dans le dossier results, avec les mêmes valeurs que dans notre rapport.*

</details>

---

# DAY 92 — Testing Models: testthat, Known Answers and Mutation Testing

On Day 79 you ran TECH-VER checks once, by hand. Today they become a test suite that runs in five seconds after every change, and on GitHub after every push. The suite also has to be tested. Mutation testing plants known bugs in a copy of the code and checks that the suite fails on each one.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 92.1 What to test in a model |
| 0:25 – 1:05 | 92.2 The test suite |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 92.3 Known answers and invariants |
| 1:50 – 2:20 | 92.4 Testing the probabilistic analysis |
| 2:20 – 2:35 | Break |
| 2:35 – 2:55 | 92.5 A tolerance that tolerates everything |
| 2:55 – 3:15 | 92.6 An invariance test |
| 3:15 – 3:50 | 92.7 Truth check: mutation testing |
| 3:50 – 4:10 | 92.8 Continuous integration |
| 4:10 – 5:00 | 92.9 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 92.1 What to test in a model (25 min)

A model has no single correct output to compare against, so model tests check properties instead:

| Kind | Example | TECH-VER domain (Day 79) |
|---|---|---|
| input checks | an impossible utility is rejected | input calculations |
| conservation | every cycle of the trace sums to one; nobody leaves *Dead* | event-state calculations |
| known answer | a constant death rate gives life expectancy (1 − e^{−λT})/λ | event-state calculations |
| direction | a higher price raises cost only for options with Renavex | result calculations |
| null case | a drug with no effect and no cost equals standard care | result calculations |
| invariance | the order of the cohorts does not matter | result calculations |
| regression | the base case has not changed since it was reviewed | other overall checks |
| uncertainty | draws stay in range, are centred on the point estimates, and keep their correlations | uncertainty analysis |

Each test should fail for one kind of bug and say which.

---

## 92.2 The test suite (40 min)

The suite uses `testthat`, R's standard testing package, in its third edition. A helper file loads the model and the parameter tables before the tests run:

```r
# Loaded by testthat before the tests (Day 92). Sources the model from the repository root and reads the
# parameter tables: the tests need no person-level data, so they can run anywhere, including CI.
# CORRIDOR_ROOT points the tests at another copy of the code (Day 92's mutation testing).
ROOT <- Sys.getenv("CORRIDOR_ROOT", normalizePath(file.path("..", "..", "..")))
withr::with_dir(ROOT, source("r/params.R"))
P <- read_params(file.path(ROOT, "params"))

# A copy of the parameter tables in a temporary folder, with one value changed (for the validation tests).
params_with <- function(name, value, file = "model_params.csv", column = "value", env = parent.frame()) {
  tmp <- withr::local_tempdir(.local_envir = env)
  file.copy(list.files(file.path(ROOT, "params"), full.names = TRUE), tmp)
  d <- read.csv(file.path(tmp, file), stringsAsFactors = FALSE)
  key <- if ("name" %in% names(d)) d$name else seq_len(nrow(d))
  if (is.na(value)) d <- d[key != name, ] else d[[column]][key == name] <- value
  write.csv(d, file.path(tmp, file), row.names = FALSE)
  tmp
}
row_of <- function(r, option) r[r$option == option, ]
```

The runner prints one line per test and exits with status 1 if any test fails, so a script or CI job can stop on it:

```r
# Run the model's testthat suite (Day 92) and print one line per test. Exit status 1 if any test fails, so
# a CI job or a release script can stop on it. Run from the repository root:  Rscript r/tests/run_tests.R
# Third edition everywhere (waldo comparisons, snapshots). NOT_CRAN: outside devtools, testthat assumes it
# runs on CRAN and skips snapshot tests unless told otherwise.
Sys.setenv(TESTTHAT_EDITION = "3", NOT_CRAN = "true")
res <- as.data.frame(testthat::test_dir("r/tests/testthat", reporter = "silent", stop_on_failure = FALSE))
ok <- res$failed == 0 & !res$error & !res$skipped
status <- ifelse(res$skipped, "skip", ifelse(ok, "ok", "FAIL"))
cat(sprintf("%-5s %-10s %-80s %2d\n", status, sub("^test-(.*)\\.R$", "\\1", res$file), res$test, res$nb), sep = "")
cat(sprintf("%d tests, %d expectations: %d passed, %d failed, %d skipped\n", nrow(res), sum(res$nb), sum(ok),
            sum(status == "FAIL"), sum(res$skipped)))
if (!interactive() && any(status == "FAIL")) quit(status = 1)
```

```r
# Day 92: run the model's testthat suite the way CI does (a separate R process; exit status 1 on failure).
out <- system2(file.path(R.home("bin"), "Rscript"), "r/tests/run_tests.R", stdout = TRUE, stderr = TRUE)
cat(out, sep = "\n")
cat(sprintf("exit status: %s\n", if (is.null(attr(out, "status"))) 0 else attr(out, "status")))
```

```text
ok    model      every cycle of the trace sums to one                                             10
ok    model      known answer: a constant death rate and no kidney failure                         4
ok    model      discounting lowers costs and QALYs, and 0% is no discounting                      2
ok    model      a drug with no effect and no cost changes nothing                                 1
ok    model      a higher price raises costs only for options with Renavex                         4
ok    model      a more effective SGLT2 inhibitor gives more QALYs to the options that contain it  2
ok    model      at the threshold price the incremental net benefit is zero                        1
ok    model      the frontier of a known example                                                   2
ok    model      the base case has not changed (regression snapshot)                               1
ok    params     the parameter tables pass their checks                                            2
ok    params     an impossible utility is rejected                                                 2
ok    params     a missing parameter is named                                                      1
ok    params     a negative cost or hazard ratio is rejected                                       2
ok    params     a covariance matrix that is not positive definite is rejected                     1
ok    params     a cohort below the small-cell rule is rejected                                    1
ok    params     settings outside their range are rejected                                         1
ok    psa        drawn values stay inside their possible ranges                                    4
ok    psa        draws are centred on the point estimates                                          2
ok    psa        the same seed gives the same draws, another seed different ones                   2
ok    psa        survival coefficients are drawn together, keeping their correlation               2
ok    psa        repricing a probabilistic analysis equals rerunning it at the new price           2
21 tests, 49 expectations: 21 passed, 0 failed, 0 skipped
exit status: 0
```

The parameter tests change one value in a temporary copy of the tables and expect a specific error message:

```r
testthat::local_edition(3)

test_that("the parameter tables pass their checks", {
  expect_no_error(read_params(file.path(ROOT, "params")))
  expect_equal(sum(P$cells$weight), 1)
})

test_that("an impossible utility is rejected", {
  expect_error(read_params(params_with("u_ckd", 1.2)), "u_ckd must lie between 0 and 1")
  expect_error(read_params(params_with("u_kf", 0.9)), "kidney failure must be below CKD")
})

test_that("a missing parameter is named", {
  expect_error(read_params(params_with("c_dialysis", NA)), "missing parameter: c_dialysis")
})

test_that("a negative cost or hazard ratio is rejected", {
  expect_error(read_params(params_with("c_base", -1)), "costs must not be negative")
  expect_error(read_params(params_with("kf_rx", 0)), "must be positive")
})

test_that("a covariance matrix that is not positive definite is rejected", {
  d <- read.csv(file.path(ROOT, "params", "survival_vcov.csv"))
  i <- which(d$model == "death" & d$term1 == "rx" & d$term2 == "rx")
  expect_error(read_params(params_with(i, -0.01, "survival_vcov.csv")), "not positive definite: death")
})

test_that("a cohort below the small-cell rule is rejected", {
  expect_error(read_params(params_with(1, 4, "cohorts.csv", "n")), "small-cell rule")
})

test_that("settings outside their range are rejected", {
  s <- withr::local_tempfile(fileext = ".csv")
  d <- read.csv(file.path(ROOT, "params", "settings.csv")); d$value[d$name == "discount_rate"] <- 0.5
  write.csv(d, s, row.names = FALSE)
  expect_error(read_settings(s))
})
```

---

## 92.3 Known answers and invariants (30 min)

```r
testthat::local_edition(3)

test_that("every cycle of the trace sums to one", {
  for (i in seq_len(nrow(P$options))) {
    o <- P$options[i, ]
    m <- markov_model(P$p, data.frame(rx = o$renavex, age10 = P$cells$age10, egfr10 = P$cells$egfr10), 1 / 12, 35,
                      o$kf_hr, o$death_hr, weights = P$cells$weight)
    expect_equal(rowSums(m[c("CKD", "KF_first", "KF_later", "Dead")]), rep(1, nrow(m)))
    expect_true(all(diff(m$Dead) >= 0))                 # nobody comes back from the dead
  }
})

test_that("known answer: a constant death rate and no kidney failure", {
  p <- P$p; p$kf_scale <- 1e-12; p$death_rate <- 0.05; p$b <- 1e-9
  p$kf_beta[] <- 0; p$death_beta[] <- 0
  o <- P$options[1, ]
  m <- markov_model(p, data.frame(rx = 0, age10 = 0, egfr10 = 0), 1 / 12, 35)
  r <- markov_outcomes(m, o, P$u, P$k, rate = 0)
  ly <- (1 - exp(-0.05 * 35)) / 0.05                   # area under exp(-0.05 t) from 0 to 35
  expect_equal(r$ly, ly, tolerance = 1e-5)
  expect_equal(r$qaly, P$u[["no_kf"]] * ly, tolerance = 1e-5)
  expect_equal(r$cost, P$k[["base"]] * ly, tolerance = 1e-5)
  r3 <- markov_outcomes(m, o, P$u, P$k, rate = 0.03)   # continuous discounting at log(1.03) per year
  d <- 0.05 + log(1.03)
  expect_equal(r3$ly, (1 - exp(-d * 35)) / d, tolerance = 1e-5)
})

test_that("discounting lowers costs and QALYs, and 0% is no discounting", {
  r0 <- run_inputs(P, rate = 0); r1 <- run_inputs(P, rate = 0.015); r3 <- run_inputs(P, rate = 0.03)
  expect_true(all(r3$qaly < r1$qaly & r1$qaly < r0$qaly))
  expect_true(all(r3$cost < r1$cost & r1$cost < r0$cost))
})

test_that("a drug with no effect and no cost changes nothing", {
  q <- P
  q$p$kf_beta[["rx"]] <- 0; q$p$death_beta[["rx"]] <- 0; q$k[["renavex"]] <- 0
  r <- run_inputs(q)
  expect_equal(row_of(r, "Renavex")[c("cost", "qaly", "ly")], row_of(r, "standard care")[c("cost", "qaly", "ly")], ignore_attr = TRUE)
})

test_that("a higher price raises costs only for options with Renavex", {
  a <- run_inputs(at_price(P, 2400)); b <- run_inputs(at_price(P, 3000))
  rx <- P$options$renavex == 1
  expect_true(all(b$cost[rx] > a$cost[rx]))
  expect_equal(b$cost[!rx], a$cost[!rx])
  expect_equal(b$qaly, a$qaly)
  expect_gt(decision(b)[["icer"]], decision(a)[["icer"]])
})

test_that("a more effective SGLT2 inhibitor gives more QALYs to the options that contain it", {
  a <- run_inputs(P); b <- run_inputs(set_input(P, "sglt2_kf_hr", 0.75))
  s <- P$options$kf_hr != 1
  expect_true(all(b$qaly[s] > a$qaly[s]))
  expect_equal(b$qaly[!s], a$qaly[!s])
})

test_that("at the threshold price the incremental net benefit is zero", {
  r <- run_inputs(P); th <- threshold_price(r, LIST_PRICE, 50000)
  expect_equal(decision(run_inputs(at_price(P, th)), 50000)[["inmb"]], 0, tolerance = 1e-6)
})

test_that("the frontier of a known example", {
  f <- frontier(data.frame(option = LETTERS[1:5], cost = c(0, 100, 500, 1000, 1200), qaly = c(0, 1, 1, 1.2, 2)))
  expect_equal(f$status, c("frontier", "frontier", "dominated", "extendedly dominated", "frontier"))
  expect_equal(f$icer[f$option == "E"], 1100)
})

test_that("the base case has not changed (regression snapshot)", {
  r <- run_inputs(P)
  expect_snapshot_value(data.frame(option = r$option, cost = round(r$cost, 2), qaly = round(r$qaly, 5)), style = "deparse")
})
```

The known-answer test sets kidney failure to (almost) never and death to a constant 5% a year. Life expectancy over 35 years is then the area under e^{−0.05t}:

$$\text{LY} = \int_0^{35} e^{-0.05t}\,dt = \frac{1 - e^{-0.05 \times 35}}{0.05} = 16.5245$$

The monthly model with trapezoid counting matches to 10⁻⁵. With discounting the rate simply adds: the model discounts continuously at ln(1.03) per year, so the known answer uses 0.05 + ln(1.03).

The last test is a *snapshot*. The first run saves the base-case results to `_snaps/model.md`, and later runs compare against that file. It catches any change to the results, intended or not. An intended change means reviewing the difference and accepting the new snapshot with `testthat::snapshot_accept()`.

---

## 92.4 Testing the probabilistic analysis (30 min)

```r
testthat::local_edition(3)

D <- psa_draws(P, 300, seed = 1)

test_that("drawn values stay inside their possible ranges", {
  u <- t(sapply(D, function(d) d$u)); k <- t(sapply(D, function(d) d$k))
  expect_true(all(u > 0 & u < 1))
  expect_true(all(k >= 0))
  expect_true(all(sapply(D, function(d) d$p$hr_after_kf) > 0))
  expect_equal(sapply(D, function(d) sum(d$cells$weight)), rep(1, length(D)))
})

test_that("draws are centred on the point estimates", {
  hr <- exp(sapply(D, function(d) d$p$kf_beta[["rx"]]))
  se <- P$table$se[P$table$name == "kf_rx"]
  expect_lt(abs(log(median(hr)) - log(P$table$point[P$table$name == "kf_rx"])), 3 * se / sqrt(length(D)) * 1.25)
  u <- sapply(D, function(d) d$u[["no_kf"]])
  expect_lt(abs(mean(u) - P$u[["no_kf"]]), 4 * sd(u) / sqrt(length(u)))
})

test_that("the same seed gives the same draws, another seed different ones", {
  a <- psa_draws(P, 20, seed = 1)
  expect_identical(psa_draws(P, 20, seed = 1)[[20]]$k, a[[20]]$k)
  expect_false(identical(psa_draws(P, 20, seed = 2)[[20]]$k, a[[20]]$k))
})

test_that("survival coefficients are drawn together, keeping their correlation", {
  x <- t(sapply(D, function(d) c(log(d$p$kf_scale), d$p$kf_beta[["rx"]])))
  S <- P$fits$kf$cov[c("scale", "rx"), c("scale", "rx")]
  expect_lt(cor(x)[1, 2], 0)
  expect_equal(cor(x)[1, 2], cov2cor(S)[1, 2], tolerance = 0.25)
})

test_that("repricing a probabilistic analysis equals rerunning it at the new price", {
  d <- D[1:10]
  a <- reprice_psa(run_psa_m6(d, cores = 1, cols = c("option", "cost", "qaly", "ly")), P$options, LIST_PRICE, 1940)
  b <- run_psa_m6(lapply(d, at_price, 1940), cores = 1, cols = c("option", "cost", "qaly", "ly"))
  expect_equal(a$cost, b$cost)
  expect_equal(a$qaly, b$qaly)
})
```

Random draws need tolerances that reflect Monte Carlo error. The centring test allows three standard errors of the median of 300 draws, not an arbitrary number. The correlation test catches Day 73's bug of drawing survival coefficients independently. The repricing test checks the shortcut that the pipeline and the app depend on: repricing 10 draws gives exactly the costs of rerunning them at $1,940.

---

## 92.5 A tolerance that tolerates everything (20 min)

**Bug of the day.** A regression test is written with `tolerance = 1`, meant as "within a dollar".

```r
# Day 92 bug of the day: a regression test with tolerance = 1, meant as "within a dollar". In testthat's
# third edition the tolerance is relative (like all.equal()), so 1 means "within 100%". A model that
# counts dialysis twice still passes.
Sys.setenv(TESTTHAT_EDITION = "3")                      # third edition (waldo, relative tolerance)
library(testthat)
source("r/params.R")
P <- read_params()
expected <- 221185.38                                    # generic SGLT2 inhibitor, cost per patient
bad <- P; bad$k[["dialysis"]] <- 2 * bad$k[["dialysis"]] # the bug the test should catch
cost <- function(inp) run_inputs(inp)$cost[2]
cat(sprintf("cost with dialysis counted twice: $%s (expected $%s)\n", dollars(cost(bad)), dollars(expected)))
check <- function(label, code) {
  r <- tryCatch({ code; "passes" }, expectation_failure = function(e) "FAILS")
  cat(sprintf("  %-55s %s\n", label, r))
}
check("expect_equal(cost, expected, tolerance = 1)", expect_equal(cost(bad), expected, tolerance = 1))
check("expect_equal(cost, expected, tolerance = 0.01)", expect_equal(cost(bad), expected, tolerance = 0.01))
check("expect_lt(abs(cost - expected), 1)          # absolute", expect_lt(abs(cost(bad) - expected), 1))
check("the right model, expect_lt(abs(cost - expected), 1)", expect_lt(abs(cost(P) - expected), 1))
cat(sprintf("relative difference of the bug: %.2f\n", abs(cost(bad) - expected) / expected))
```

```text
cost with dialysis counted twice: $396,021 (expected $221,185)
  expect_equal(cost, expected, tolerance = 1)             passes
  expect_equal(cost, expected, tolerance = 0.01)          FAILS
  expect_lt(abs(cost - expected), 1)          # absolute  FAILS
  the right model, expect_lt(abs(cost - expected), 1)     passes
relative difference of the bug: 0.79
```

In `testthat`'s third edition, `expect_equal()` compares with the `waldo` package and its tolerance is usually *relative*, like `all.equal()`. A tolerance of 1 allows a 100% difference. So the model that counts dialysis twice, 79% too expensive, passes. For money, test the absolute difference; for most model outputs, the default tolerance (about 1.5 × 10⁻⁸) is right.

---

## 92.6 An invariance test (20 min)

**Try it (20 min).** Write a test that the results do not depend on the order of the rows in `cohorts.csv`, and a second one showing that moving the weights without their cohorts does change them.

<details><summary>Solution</summary>

```r
# Day 92 exercise: write a test that the results do not depend on the order of the nine cohorts in
# params/cohorts.csv (they should not: the cohorts are weighted and summed).
Sys.setenv(TESTTHAT_EDITION = "3")                      # third edition (waldo, relative tolerance)
library(testthat)
source("r/params.R")
P <- read_params()
check <- function(label, code) {
  r <- tryCatch({ force(code); "passes" }, expectation_failure = function(e) "FAILS")
  cat(sprintf("%-50s %s\n", label, r))
}
check("the order of the cohorts does not matter", {
  set.seed(92)
  q <- P; q$cells <- q$cells[sample(nrow(q$cells)), ]
  a <- run_inputs(P); b <- run_inputs(q)
  expect_equal(b$cost, a$cost)
  expect_equal(b$qaly, a$qaly)
})
check("but the weights must move with their cohorts", {
  q <- P; q$cells$weight <- rev(q$cells$weight)          # weights detached from their cohorts: a bug
  expect_false(isTRUE(all.equal(run_inputs(q)$qaly, run_inputs(P)$qaly)))
})
# In r/tests/testthat/test-model.R the same check is written as
#   test_that("the order of the cohorts does not matter", { ... })
```

```text
the order of the cohorts does not matter           passes
but the weights must move with their cohorts       passes
```

The second test is the reason for the first. When a table is re-sorted in Excel and one column is left behind, the numbers still look plausible.

</details>

---

## 92.7 Truth check: mutation testing (35 min)

How do you know the tests are any good? Plant bugs whose existence you know about, and see whether the suite catches them. Each mutant below is a copy of the code with one change, most of them bugs from earlier days.

```r
# Day 92 truth check: mutation testing. Each mutant copies the code and plants one known bug (most of them
# bugs of earlier days); the test suite should fail on every one. We know the truth here: every mutant is wrong.
mutants <- list(
  list("discount per monthly cycle (Day 70)", "r/dm.R", "w * dt * (1 + rate)^(-(0:cycles) * dt)", "w * dt * (1 + rate)^(-(0:cycles))"),
  list("count at the start of each cycle", "r/dm.R", "trapezoid = c(0.5, rep(1, cycles - 1), 0.5),", "trapezoid = c(1, rep(1, cycles - 1), 0),"),
  list("Renavex cost charged to every option", "r/dm.R", "o$renavex * k[[\"renavex\"]] * ly", "k[[\"renavex\"]] * ly"),
  list("dialysis cost counted twice (Day 51)", "r/dm.R", "k[[\"dialysis\"]] * ly_kf +", "2 * k[[\"dialysis\"]] * ly_kf +"),
  list("utilities of the two states swapped", "r/dm.R", "u[[\"no_kf\"]] * ly_no_kf + u[[\"kf\"]] * ly_kf", "u[[\"kf\"]] * ly_no_kf + u[[\"no_kf\"]] * ly_kf"),
  list("hazard ratio divides instead of multiplies", "r/dm.R", "rk <- p$kf_scale * kf_mult *", "rk <- p$kf_scale / kf_mult *"),
  list("PSA draws survival coefficients independently (Day 73)", "r/uncertainty.R", "seed = 2026, correlated = TRUE,", "seed = 2026, correlated = FALSE,"),
  list("negative standard errors no longer rejected", "r/params.R", "add(all(is.na(mp$se) | mp$se >= 0), \"negative standard error\")", "add(TRUE, \"negative standard error\")"))
rscript <- file.path(R.home("bin"), "Rscript")
killed <- 0
for (m in mutants) {
  tmp <- tempfile("mutant_"); dir.create(tmp)
  invisible(file.copy(c("r", "params"), tmp, recursive = TRUE))
  f <- file.path(tmp, m[[2]]); x <- readLines(f)
  hit <- grepl(m[[3]], x, fixed = TRUE); stopifnot(sum(hit) == 1)          # the mutation must apply exactly once
  x[hit] <- sub(m[[3]], m[[4]], x[hit], fixed = TRUE); writeLines(x, f)
  out <- withr::with_dir(tmp, system2(rscript, "r/tests/run_tests.R", stdout = TRUE, stderr = TRUE, env = paste0("CORRIDOR_ROOT=", tmp)))
  fails <- sub("^FAIL\\s+\\S+\\s+(.*?)\\s+\\d+$", "\\1", grep("^FAIL", out, value = TRUE))
  killed <- killed + (length(fails) > 0)
  cat(sprintf("%-56s %s\n", m[[1]], if (length(fails)) sprintf("caught by %d test(s)", length(fails)) else "SURVIVED"))
  if (length(fails)) cat(sprintf("    - %s\n", fails), sep = "")
}
cat(sprintf("mutation score: %d of %d mutants caught\n", killed, length(mutants)))
```

```text
discount per monthly cycle (Day 70)                      caught by 2 test(s)
    - known answer: a constant death rate and no kidney failure
    - the base case has not changed (regression snapshot)
count at the start of each cycle                         caught by 2 test(s)
    - known answer: a constant death rate and no kidney failure
    - the base case has not changed (regression snapshot)
Renavex cost charged to every option                     caught by 5 test(s)
    - known answer: a constant death rate and no kidney failure
    - a higher price raises costs only for options with Renavex
    - at the threshold price the incremental net benefit is zero
    - the base case has not changed (regression snapshot)
    - repricing a probabilistic analysis equals rerunning it at the new price
dialysis cost counted twice (Day 51)                     caught by 1 test(s)
    - the base case has not changed (regression snapshot)
utilities of the two states swapped                      caught by 2 test(s)
    - known answer: a constant death rate and no kidney failure
    - the base case has not changed (regression snapshot)
hazard ratio divides instead of multiplies               caught by 2 test(s)
    - a more effective SGLT2 inhibitor gives more QALYs to the options that contain it
    - the base case has not changed (regression snapshot)
PSA draws survival coefficients independently (Day 73)   caught by 1 test(s)
    - survival coefficients are drawn together, keeping their correlation
negative standard errors no longer rejected              SURVIVED
mutation score: 7 of 8 mutants caught
```

Seven of eight mutants are caught. Two things stand out:

- **The snapshot catches every mutant that changes the base case**, but it can only say that something changed. The targeted tests say *what* is wrong. Dialysis counted twice is caught only by the snapshot, which suggests one more targeted test: total costs equal the sum of their parts.
- **One mutant survives.** It removes the check that rejects negative standard errors. No test feeds one in, so nothing notices. The fix is one more line in `test-params.R`, and that is what mutation testing is for.

---

## 92.8 Continuous integration (20 min)

The tests read only `params/`, so they can run on GitHub's servers without any data leaving the secure environment. This workflow runs them on every push and pull request. It uses `r-lib/actions/setup-r@v2` and `setup-renv@v2`, which install the package versions in `renv.lock`:

```yaml
# Day 92: run the model's tests on every push and pull request (GitHub Actions). The tests read only the
# aggregate parameter tables in params/, so no data has to leave the secure environment.
name: model-tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: r-lib/actions/setup-r@v2
        with:
          r-version: "4.5.3"
      - uses: r-lib/actions/setup-renv@v2      # installs the versions recorded in renv.lock
      - run: Rscript r/tests/run_tests.R
```

The course environment cannot run GitHub Actions, so this file is untested here. Push the repository to GitHub and the **Actions** tab shows the run. A red cross on a pull request means a change broke a test before anyone merges it.

---

## 92.9 Mini-project and Python check (50 min)

```r
# Day 92 mini-project: a verification log a reviewer can read. Runs the suite and maps each test to its
# TECH-VER domain (Day 79). Writes docs/m8_verification_log.md.
Sys.setenv(TESTTHAT_EDITION = "3", NOT_CRAN = "true")
source("r/params.R")
res <- as.data.frame(testthat::test_dir("r/tests/testthat", reporter = "silent", stop_on_failure = FALSE))
domain <- c("the parameter tables pass their checks" = "input calculations", "an impossible utility is rejected" = "input calculations",
            "a missing parameter is named" = "input calculations", "a negative cost or hazard ratio is rejected" = "input calculations",
            "a covariance matrix that is not positive definite is rejected" = "input calculations", "a cohort below the small-cell rule is rejected" = "input calculations",
            "settings outside their range are rejected" = "input calculations", "every cycle of the trace sums to one" = "event-state calculations",
            "known answer: a constant death rate and no kidney failure" = "event-state calculations", "discounting lowers costs and QALYs, and 0% is no discounting" = "result calculations",
            "a drug with no effect and no cost changes nothing" = "result calculations", "a higher price raises costs only for options with Renavex" = "result calculations",
            "a more effective SGLT2 inhibitor gives more QALYs to the options that contain it" = "result calculations",
            "at the threshold price the incremental net benefit is zero" = "result calculations", "the frontier of a known example" = "result calculations",
            "the base case has not changed (regression snapshot)" = "other overall checks", "drawn values stay inside their possible ranges" = "uncertainty analysis",
            "draws are centred on the point estimates" = "uncertainty analysis", "the same seed gives the same draws, another seed different ones" = "uncertainty analysis",
            "survival coefficients are drawn together, keeping their correlation" = "uncertainty analysis",
            "repricing a probabilistic analysis equals rerunning it at the new price" = "uncertainty analysis")
res$domain <- domain[res$test]
res$result <- ifelse(res$failed == 0 & !res$error & !res$skipped, "pass", "FAIL")
md <- c("# Renavex model: verification log", "", sprintf("Test suite `r/tests/testthat/` run by `day92/mini_project_verification_log.R`; model files MD5 `r/dm.R` %s, `r/uncertainty.R` %s, `r/params.R` %s.",
        substr(tools::md5sum("r/dm.R"), 1, 12), substr(tools::md5sum("r/uncertainty.R"), 1, 12), substr(tools::md5sum("r/params.R"), 1, 12)), "",
        md_table(data.frame(`TECH-VER domain` = res$domain, Test = res$test, Expectations = res$nb, Result = res$result, check.names = FALSE)[order(match(res$domain, unique(domain))), ]), "",
        "Not covered by automated tests: face validity (clinical review of structure and inputs) and external validation against data the model was not fitted to (Day 79).")
writeLines(md, "docs/m8_verification_log.md")
tab <- table(factor(res$domain, levels = unique(domain)))
cat(sprintf("docs/m8_verification_log.md: %d tests, all %s\n", nrow(res), if (all(res$result == "pass")) "pass" else "NOT passing"))
cat(sprintf("  %-26s %d\n", names(tab), as.integer(tab)), sep = "")
```

```markdown
# Renavex model: verification log

Test suite `r/tests/testthat/` run by `day92/mini_project_verification_log.R`; model files MD5 `r/dm.R` 44ed7be248d2, `r/uncertainty.R` 32f26d823cda, `r/params.R` 708d39da5490.

| TECH-VER domain | Test | Expectations | Result |
|---|---|---|---|
| input calculations | the parameter tables pass their checks |  2 | pass |
| input calculations | an impossible utility is rejected |  2 | pass |
| input calculations | a missing parameter is named |  1 | pass |
| input calculations | a negative cost or hazard ratio is rejected |  2 | pass |
| input calculations | a covariance matrix that is not positive definite is rejected |  1 | pass |
| input calculations | a cohort below the small-cell rule is rejected |  1 | pass |
| input calculations | settings outside their range are rejected |  1 | pass |
| event-state calculations | every cycle of the trace sums to one | 10 | pass |
| event-state calculations | known answer: a constant death rate and no kidney failure |  4 | pass |
| result calculations | discounting lowers costs and QALYs, and 0% is no discounting |  2 | pass |
| result calculations | a drug with no effect and no cost changes nothing |  1 | pass |
| result calculations | a higher price raises costs only for options with Renavex |  4 | pass |
| result calculations | a more effective SGLT2 inhibitor gives more QALYs to the options that contain it |  2 | pass |
| result calculations | at the threshold price the incremental net benefit is zero |  1 | pass |
| result calculations | the frontier of a known example |  2 | pass |
| other overall checks | the base case has not changed (regression snapshot) |  1 | pass |
| uncertainty analysis | drawn values stay inside their possible ranges |  4 | pass |
| uncertainty analysis | draws are centred on the point estimates |  2 | pass |
| uncertainty analysis | the same seed gives the same draws, another seed different ones |  2 | pass |
| uncertainty analysis | survival coefficients are drawn together, keeping their correlation |  2 | pass |
| uncertainty analysis | repricing a probabilistic analysis equals rerunning it at the new price |  2 | pass |

Not covered by automated tests: face validity (clinical review of structure and inputs) and external validation against data the model was not fitted to (Day 79).
```

> **Why it matters at work:** model errors are common and costly. A wrong ICER in a submission can lead to a wrong price, and a review team that finds one error trusts nothing else in the model. Automated tests catch errors when they are introduced, document what the model is supposed to do, and are evidence of quality a reviewer can rerun. Teams that hand models between analysts or countries rely on them.
>
> **Where you'll meet this:** TECH-VER (Büyükkaramikli et al., *PharmacoEconomics*, 2019); the `testthat` documentation and its third-edition article; *R Packages* (Wickham and Bryan), chapters on testing; R-based HTA model templates in consultancies.

The known answer by hand, and the snapshot against the pipeline's results file:

```python
"""Day 92 check in Python: the known-answer test by hand (a monthly two-state model with a constant death
rate, trapezoid counting), and the regression snapshot against the pipeline's results file."""
import re

import numpy as np
import pandas as pd

lam, horizon, dt = 0.05, 35, 1 / 12
t = np.arange(0, horizon + dt / 2, dt)
alive = np.exp(-lam * t)                                   # exact survival at each cycle boundary
w = np.full(len(t), dt)
w[0] = w[-1] = dt / 2                                      # trapezoid
print(f"life-years: trapezoid {np.sum(w * alive):.6f}, closed form {(1 - np.exp(-lam * horizon)) / lam:.6f}")
start = np.sum(np.where(np.arange(len(t)) < len(t) - 1, dt, 0) * alive)
print(f"start-of-cycle counting (a mutant): {start:.6f} - off by {start - (1 - np.exp(-lam * horizon)) / lam:+.4f}")

snap = open("r/tests/testthat/_snaps/model.md").read()
cost = [float(x) for x in re.search(r"cost = c\(([^)]*)\)", snap).group(1).split(",")]
r = pd.read_csv("results/results.csv")
print(f"largest difference between the snapshot and results/results.csv: ${np.max(np.abs(r.cost.round(2) - cost)):.2f}")
```

```text
life-years: trapezoid 16.524545, closed form 16.524521
start-of-cycle counting (a mutant): 16.558971 - off by +0.0344
largest difference between the snapshot and results/results.csv: $0.00
```

The Python version also shows the start-of-cycle mutant's error: +0.034 life-years, about 0.2%. That is small enough to look plausible and large enough for the known-answer test to catch.

```text
Rscript r/tests/run_tests.R
python -m pytest -q
git add r/tests .github
git commit -m "Day 92: testthat suite for the Renavex model, mutation testing, CI workflow"
```

### Day 92 checklist

- [ ] I write tests for a model's inputs, conservation, known answers, directions, null cases and invariances
- [ ] I test a probabilistic analysis with tolerances based on Monte Carlo error
- [ ] I use absolute differences for money and know that testthat's tolerance is relative
- [ ] I check a test suite by mutation testing and add tests for the mutants that survive
- [ ] I run the tests automatically on every change, without any data leaving the secure environment

## Bloc français (30 min)

**Thème : les tests.**

> Notre suite de 21 tests vérifie les entrées, les sommes de la trace, une réponse connue, le sens des effets et l'analyse probabiliste. Pour évaluer les tests eux-mêmes, nous avons introduit huit erreurs connues dans une copie du code : sept ont été détectées. La huitième nous a montré quel test manquait.

| Français | English |
|---|---|
| le test unitaire | unit test |
| la suite de tests | test suite |
| la réponse connue | known answer |
| la tolérance | tolerance |
| l'écart absolu, l'écart relatif | absolute, relative difference |
| le test de non-régression | regression test |
| l'instantané | snapshot |
| le mutant | mutant |
| détecter une erreur | to catch an error |
| l'intégration continue | continuous integration |
| le dépôt | repository |
| le journal de vérification | verification log |

**Exercices**

1. Translate: "A test that cannot fail tells you nothing."
2. Translate: « La tolérance de testthat est relative : une tolérance de 1 accepte un écart de 100 %. »
3. In three French sentences, describe one test of the Renavex model and the error it would catch.

<details><summary>Réponses</summary>

1. *Un test qui ne peut pas échouer ne vous apprend rien.*
2. "testthat's tolerance is relative: a tolerance of 1 accepts a 100% difference."
3. Example: *Le test de la réponse connue fixe un taux de décès constant de 5 % par année. L'espérance de vie sur 35 ans doit alors être égale à 16,52 années. Si le modèle compte les cycles au début plutôt qu'au milieu, le test échoue.*

</details>

---

# DAY 93 — Quarto Technical Reports: One Source, Three Formats

A committee member reads a PDF, a reviewer wants a Word file to comment on, and the team's site shows HTML. If the three are typed separately they drift apart, and one typed number left over from last month's run is enough to undermine the whole report. Quarto renders one source file, with the R code that reads the results, into all three formats. Today you write the Renavex technical report that way and add it to the pipeline, so it is rendered again whenever a result it uses changes.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 93.1 Why reports are rendered, not typed |
| 0:25 – 1:05 | 93.2 The report source |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 93.3 Rendering in the pipeline |
| 1:50 – 2:20 | 93.4 Parameters: one report, other readers |
| 2:20 – 2:35 | Break |
| 2:35 – 2:55 | 93.5 A number typed by hand |
| 2:55 – 3:20 | 93.6 Quality checks |
| 3:20 – 3:45 | 93.7 Truth check |
| 3:45 – 4:30 | 93.8 Mini-project, Python check |
| 4:30 – 5:00 | 93.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 93.1 Why reports are rendered, not typed (25 min)

Quarto is Posit's open-source publishing system. A `.qmd` file mixes Markdown text with code chunks. Rendering runs the code and passes the result to Pandoc, which writes HTML, Word, PDF and other formats. Since version 1.4 (January 2024), Quarto bundles the Typst typesetting program, so PDFs need no LaTeX installation. The same version introduced its current inline-code syntax and overhauled cross-references.

Three features matter for a technical report:

- **Inline code.** In the source, `` `r usd(combo$icer)` `` becomes $10,420 when rendered, every time, from the current results.
- **Cross-references.** A label such as `tbl-results` lets the text say "@tbl-results", which becomes "Table 1" and stays right if tables are added or moved.
- **Citations** come from a `.bib` file in the style chosen.

A rendered report is reproducible: anyone with the pipeline can render the same document. It is also consistent: the summary, tables and figures come from the same numbers.

---

## 93.2 The report source (40 min)

````markdown
---
title: "Renavex for CKD in type 2 diabetes: cost-utility results"
subtitle: "Technical report generated from the Renavex pipeline. Course exercise: all data are invented."
date: today
lang: en
params:
  wtp: 50000
bibliography: references.bib
format:
  html:
    embed-resources: true
    toc: true
  docx:
    toc: false
  typst:
    citeproc: true
    papersize: us-letter
    margin:
      x: 2.2cm
      y: 2cm
execute:
  echo: false
  warning: false
---

```{r}
#| label: setup
library(targets)
source("r/params.R")
r <- tar_read(results); s <- tar_read(settings); th <- tar_read(thresholds)
pt <- tar_read(psa_table); cc <- tar_read(ceac_table); ev <- tar_read(evpi_table)
k <- params$wtp
usd <- function(x) paste0("$", formatC(round(x), format = "d", big.mark = ","))
pc <- function(x) paste0(formatC(100 * x, format = "f", digits = 0), "%")
combo <- r[r$option == COMBO, ]; sglt2 <- r[r$option == SGLT2, ]
inmb <- k * (combo$qaly - sglt2$qaly) - (combo$cost - sglt2$cost)
p_best <- cc$probability[cc$k == k & cc$option == COMBO]
price_k <- th$price[th$wtp == k]
icer_prob <- pt$icer[pt$option == COMBO]
best <- r$option[which.max(k * r$qaly - r$cost)]
best_text <- if (best == COMBO) "Renavex added to the generic SGLT2 inhibitor" else best
```

## Summary

Renavex added to a generic SGLT2 inhibitor costs `r usd(combo$icer)` per QALY gained compared with the SGLT2 inhibitor alone (`r usd(icer_prob)` in the probabilistic analysis). At `r usd(k)` per QALY, the option with the highest net benefit is `r best_text`, with a probability of `r pc(p_best)` of being the best option. Renavex alone is extendedly dominated. The combination remains cost-effective at `r usd(k)` per QALY up to an annual Renavex price of `r usd(price_k)`, against the list price of `r usd(s$renavex_price)`.

## Methods

A cohort state-transition model (CKD, kidney failure, death; monthly cycles) compares five options over `r s$horizon_years` years from the perspective of the public payer, with costs and QALYs discounted at `r paste0(100 * s$discount_rate, "%")` a year, following the CDA-AMC reference case [@cadth2017]. Effects, utilities and costs come from the REN-301 trial; the SGLT2 inhibitor's effects are course values. The probabilistic analysis uses `r format(s$psa_draws, big.mark = ",")` draws. Every number in this report is read from the pipeline's results when the report is rendered [@landau2021]; reporting follows CHEERS 2022 [@husereau2022].

## Results

```{r}
#| label: tbl-results
#| tbl-cap: "Deterministic base case: expected costs and QALYs per patient (discounted)."
d <- data.frame(Option = r$option, Cost = usd(r$cost), QALYs = formatC(r$qaly, format = "f", digits = 3),
                Status = r$status, `ICER (per QALY)` = ifelse(is.na(r$icer), "", usd(r$icer)), check.names = FALSE)
knitr::kable(d, align = "lrrlr")
```

@tbl-results shows the efficiency frontier: the generic SGLT2 inhibitor, then Renavex added to it. Standard care and the brand SGLT2 inhibitor are dominated. The incremental net monetary benefit of the combination at `r usd(k)` per QALY is `r usd(inmb)` per patient.

```{r}
#| label: fig-ceac
#| fig-cap: "Cost-effectiveness acceptability curves: probability that each option has the highest net benefit."
#| fig-width: 7
#| fig-height: 3.6
library(ggplot2)
ggplot(cc, aes(k / 1000, probability, colour = option)) + geom_line(linewidth = 0.8) +
  geom_vline(xintercept = k / 1000, linetype = "dashed", colour = "grey50") +
  labs(x = "Willingness to pay ($ thousand per QALY)", y = "Probability best", colour = NULL) +
  theme_minimal(base_size = 10) + theme(legend.position = "bottom") + guides(colour = guide_legend(nrow = 2))
```

@fig-ceac shows that the combination becomes the most likely best option from about `r usd(min(cc$k[cc$option == COMBO & cc$on_frontier]))` per QALY. The expected value of perfect information is `r usd(ev$per_person[ev$wtp == k])` per patient at `r usd(k)` per QALY.

## Price

```{r}
#| label: tbl-price
#| tbl-cap: "Annual Renavex price at which the combination's incremental net benefit is zero."
knitr::kable(data.frame(`Willingness to pay (per QALY)` = usd(th$wtp), `Threshold price (per year)` = usd(th$price),
                        `Change from list price` = pc(th$price / s$renavex_price - 1), check.names = FALSE), align = "rrr")
```

## Limitations

The SGLT2 inhibitor's effects are course values rather than trial estimates (Module 7 replaces them with a network meta-analysis). Results are for the trial population's mix of age and kidney function.

## References

::: {#refs}
:::
````

Notes on the source:

- The `setup` chunk reads the results with `tar_read()` from the pipeline's store. It computes nothing new, apart from formatting and one subtraction (the INMB).
- `params: wtp: 50000` declares a parameter the reader can change when rendering (93.4).
- `_quarto.yml` at the repository root sets `execute-dir: project`, so the code runs from the root, where `_targets/` and `r/` are.
- `references.bib` holds the three references. Under Typst, `citeproc: true` makes the PDF use the same citation style as HTML and Word.

```yaml
# Day 93: a Quarto project at the repository root, so that every report runs its R code from here (where
# _targets/ and r/ are), whatever folder the .qmd file is in.
project:
  execute-dir: project
```

---

## 93.3 Rendering in the pipeline (30 min)

`tarchetypes::tar_quarto()` adds the report as a target. It scans the `.qmd` for `tar_read()` calls and makes the report depend on exactly those targets.

```r
# Day 93: render the report as part of the pipeline. tar_quarto() found the tar_read() calls in the .qmd,
# so the report depends on exactly the results it reads.
library(targets)
tar_invalidate(report)                                   # render again, to see what reruns
tar_make(reporter = "silent")
p <- tar_progress()
cat("rebuilt in this run:", if (any(p$progress == "completed")) paste(p$name[p$progress == "completed"], collapse = ", ") else "nothing (up to date)", "\n")
deps <- tar_network(targets_only = TRUE)$edges
cat("the report depends on:", paste(sort(deps$from[deps$to == "report"]), collapse = ", "), "\n")
f <- tar_read(report)
cat("files:", paste(f, collapse = ", "), "\n")
pages <- sub(".*:\\s+", "", grep("^Pages:", system2("pdfinfo", "reports/renavex_report.pdf", stdout = TRUE, stderr = FALSE), value = TRUE))
cat(sprintf("PDF (Typst): %s pages; Word: %s; HTML: one self-contained file (images embedded)\n", pages,
            if (file.exists("reports/renavex_report.docx")) "yes" else "missing"))
# a picture of the PDF's first two pages for the notes
system2("pdftoppm", c("-png", "-r", "90", "-f", "1", "-l", "2", "reports/renavex_report.pdf", file.path(tempdir(), "page")), stderr = FALSE)
pg <- lapply(list.files(tempdir(), "^page-.*png$", full.names = TRUE), png::readPNG)
png("figures/day93_report.png", width = 2 * ncol(pg[[1]]) + 30, height = nrow(pg[[1]]))
par(mar = c(0, 0, 0, 0)); plot.new(); plot.window(c(0, 2 * ncol(pg[[1]]) + 30), c(0, nrow(pg[[1]])), xaxs = "i", yaxs = "i")
rasterImage(pg[[1]], 0, 0, ncol(pg[[1]]), nrow(pg[[1]])); rasterImage(pg[[2]], ncol(pg[[1]]) + 30, 0, 2 * ncol(pg[[1]]) + 30, nrow(pg[[1]]))
invisible(dev.off())
```

```text
rebuilt in this run: report 
the report depends on: ceac_table, evpi_table, psa_table, results, settings, thresholds 
files: reports/renavex_report.docx, reports/renavex_report.html, reports/renavex_report.pdf, reports/renavex_report.qmd 
PDF (Typst): 2 pages; Word: yes; HTML: one self-contained file (images embedded)
```

![The PDF report, pages 1 and 2](figures/day93_report.png)

The report depends on six targets. A change to the price reruns the model and then the report. A change to the cohort weights reruns everything from `inputs` onwards. Nothing can be out of date without `tar_outdated()` saying so.

Students need the Quarto program itself (from quarto.org) as well as the R package `quarto`. From Day 93, `tar_make()` stops with "Quarto CLI not found" without it.

---

## 93.4 Parameters: one report, other readers (30 min)

**Try it (30 min).** Render the report for a reader who uses $100,000 per QALY, without editing it.

<details><summary>Solution</summary>

```r
# Day 93 exercise: the same report for a reader who uses $100,000 per QALY. One parameter, no copy-editing:
#   quarto render reports/renavex_report.qmd -P wtp:100000 --to html --output renavex_report_100k.html
quarto::quarto_render("reports/renavex_report.qmd", output_format = "html", output_file = "renavex_report_100k.html",
                      execute_params = list(wtp = 100000), quiet = TRUE)
summary_text <- function(f) {
  h <- paste(readLines(f, warn = FALSE), collapse = " ")
  s <- regmatches(h, regexpr('<section id="summary".*?</section>', h, perl = TRUE))
  trimws(gsub("\\s+", " ", gsub("<[^>]+>", " ", sub("<h2[^>]*>.*?</h2>", "", s, perl = TRUE))))
}
for (f in c("reports/renavex_report.html", "reports/renavex_report_100k.html"))
  cat(sprintf("%s:\n%s\n\n", basename(f), paste(strwrap(summary_text(f), 100, prefix = "  "), collapse = "\n")))
```

```text
renavex_report.html:
  Renavex added to a generic SGLT2 inhibitor costs $10,420 per QALY gained compared with the SGLT2
  inhibitor alone ($10,807 in the probabilistic analysis). At $50,000 per QALY, the option with the
  highest net benefit is Renavex added to the generic SGLT2 inhibitor, with a probability of 93% of
  being the best option. Renavex alone is extendedly dominated. The combination remains
  cost-effective at $50,000 per QALY up to an annual Renavex price of $5,254, against the list
  price of $2,400.

renavex_report_100k.html:
  Renavex added to a generic SGLT2 inhibitor costs $10,420 per QALY gained compared with the SGLT2
  inhibitor alone ($10,807 in the probabilistic analysis). At $100,000 per QALY, the option with
  the highest net benefit is Renavex added to the generic SGLT2 inhibitor, with a probability of
  98% of being the best option. Renavex alone is extendedly dominated. The combination remains
  cost-effective at $100,000 per QALY up to an annual Renavex price of $8,860, against the list
  price of $2,400.
```

The summary changes in four places: the threshold, the probability (93% to 98%), the threshold price ($5,254 to $8,860) and the wording. The ICERs do not change, because they do not depend on the willingness to pay. A parameterized report is how one source serves several jurisdictions or scenarios, for example Ontario and Quebec costs.

</details>

---

## 93.5 A number typed by hand (20 min)

**Bug of the day.** One sentence in the summary was typed: it was true for $50,000 per QALY when it was written.

```r
# Day 93 bug of the day: one number in the summary was typed, not computed. It was right when written. The
# report is then rendered for $100,000 per QALY (or after a price change): every computed number moves,
# the typed one does not, and the report contradicts itself.
src <- readLines("reports/renavex_report.qmd")
i <- grep("^Renavex added to a generic SGLT2 inhibitor costs", src)
src <- append(src, c("", "The combination has a 93% probability of being the best option at the decision threshold."), i)   # typed
writeLines(src, "reports/bug_typed.qmd")
quarto::quarto_render("reports/bug_typed.qmd", output_format = "html", execute_params = list(wtp = 100000), quiet = TRUE)
h <- gsub("<[^>]+>", " ", paste(readLines("reports/bug_typed.html", warn = FALSE), collapse = " "))
grab <- function(pattern) trimws(gsub("\\s+", " ", regmatches(h, regexpr(pattern, h, perl = TRUE))))
cat("computed:", grab("At \\$100,000 per QALY, the option[^.]*\\."), "\n")
cat("typed:   ", grab("The combination has a 93% probability[^.]*\\."), "\n")
unlink(c("reports/bug_typed.qmd", "reports/bug_typed.html"))
```

```text
computed: At $100,000 per QALY, the option with the highest net benefit is Renavex added to the generic SGLT2 inhibitor, with a probability of 98% of being the best option. 
typed:    The combination has a 93% probability of being the best option at the decision threshold. 
```

Rendered for $100,000 per QALY, the report now says 98% in one sentence and 93% in the next. The same happens after a price change or an updated analysis. The rule is simple: every number in the prose comes from inline code. The quality check in 93.6 searches the source for numbers typed outside code.

---

## 93.6 Quality checks (25 min)

```r
# Day 93 mini-project: quality checks on the rendered report, the kind a second analyst runs before a
# report goes out. Writes docs/m8_report_qc.md.
library(targets)
source("r/params.R")
q <- readLines("reports/renavex_report.qmd")
body <- q[(which(q == "---")[2] + 1):length(q)]
fence <- cumsum(grepl("^```", body)) %% 2 == 1 | grepl("^```", body)          # lines inside code chunks
prose <- gsub("`r [^`]*`", "", body[!fence])                                     # drop inline R
typed <- grep("\\$[0-9]|[0-9]+(\\.[0-9]+)?%|[0-9],[0-9]{3}", prose, value = TRUE)
txt_html <- gsub("\\s+", " ", gsub("<[^>]+>", " ", paste(readLines("reports/renavex_report.html", warn = FALSE), collapse = " ")))
x <- readLines(unz("reports/renavex_report.docx", "word/document.xml"), warn = FALSE)
txt_docx <- gsub("\\s+", " ", gsub("<[^>]+>", "", paste(x, collapse = " ")))
txt_pdf <- gsub("\\s+", " ", paste(system2("pdftotext", c("reports/renavex_report.pdf", "-"), stdout = TRUE, stderr = FALSE), collapse = " "))
r <- tar_read(results); th <- tar_read(thresholds)
key <- c(dollars(decision(r)[["icer"]]), dollars(th$price[1]), dollars(th$price[2]))
key <- paste0("$", trimws(key))
in_all <- sapply(key, function(k) all(sapply(list(txt_html, txt_docx, txt_pdf), function(t) grepl(k, t, fixed = TRUE))))
newer <- all(file.mtime(c("reports/renavex_report.html", "reports/renavex_report.docx", "reports/renavex_report.pdf")) >=
             max(file.mtime(tar_read(result_files))))
checks <- data.frame(
  check = c("no numbers typed into the prose of the .qmd", "cross-references resolved (no '?@' left)", "citations resolved",
            "key numbers identical in HTML, Word and PDF", "all three outputs newer than the results they read"),
  result = c(length(typed) == 0, !grepl("?@", txt_html, fixed = TRUE), !grepl("?@", txt_pdf, fixed = TRUE) && grepl("Husereau", txt_docx),
             all(in_all), newer))
writeLines(c("# Renavex report: quality checks", "", "Run by `day93/mini_project_report_qc.R` on `reports/renavex_report.*`.", "",
             md_table(data.frame(Check = checks$check, Result = ifelse(checks$result, "pass", "FAIL"))), "",
             paste("Key numbers checked:", paste(key, collapse = ", "))), "docs/m8_report_qc.md")
cat(sprintf("%-52s %s\n", checks$check, ifelse(checks$result, "pass", "FAIL")), sep = "")
cat("key numbers checked:", paste(key, collapse = ", "), "\n")
```

```text
no numbers typed into the prose of the .qmd          pass
cross-references resolved (no '?@' left)             pass
citations resolved                                   pass
key numbers identical in HTML, Word and PDF          pass
all three outputs newer than the results they read   pass
key numbers checked: $10,420, $5,254, $8,860 
```

These checks take seconds and catch the errors that embarrass a team:

- a number typed into the text;
- a "??" where a cross-reference failed;
- a missing reference;
- formats that disagree with each other;
- a report older than the results it describes.

They are the report's equivalent of Day 92's tests.

---

## 93.7 Truth check (25 min)

```r
# Day 93 truth check: the report's main claims against the model run on the generator's true parameters.
library(targets)
source("r/params.R")
r <- tar_read(results); inp <- tar_read(inputs); th <- tar_read(thresholds)
tr <- trial_load(); ti <- true_inputs(tr)
t <- cohort_model(ti$p, inp$cells, inp$options, ti$u, ti$k)
claims <- data.frame(
  claim = c("best option at $50,000", "best option at $100,000", "combination vs SGLT2 inhibitor, $ per QALY",
            "threshold price at $50,000", "threshold price at $100,000", "Renavex alone on the frontier"),
  report = c(r$option[which.max(50000 * r$qaly - r$cost)], r$option[which.max(1e5 * r$qaly - r$cost)], dollars(decision(r)[["icer"]]),
             dollars(th$price[1]), dollars(th$price[2]), ifelse(r$status[r$option == "Renavex"] == "frontier", "yes", "no")),
  truth = c(t$option[which.max(50000 * t$qaly - t$cost)], t$option[which.max(1e5 * t$qaly - t$cost)], dollars(decision(t)[["icer"]]),
            dollars(threshold_price(t, LIST_PRICE, 50000)), dollars(threshold_price(t, LIST_PRICE, 1e5)),
            ifelse(frontier(t)$status[frontier(t)$option == "Renavex"] == "frontier", "yes", "no")))
claims$direction <- ifelse(claims$report == claims$truth, "same", "differs")
cat(sprintf("%-44s %-38s %-38s %s\n", "claim", "report", "truth", ""), sep = "")
cat(sprintf("%-44s %-38s %-38s %s\n", claims$claim, trimws(claims$report), trimws(claims$truth), claims$direction), sep = "")
```

```text
claim                                        report                                 truth                                  
best option at $50,000                       Renavex + SGLT2 inhibitor (generic)    Renavex + SGLT2 inhibitor (generic)    same
best option at $100,000                      Renavex + SGLT2 inhibitor (generic)    Renavex + SGLT2 inhibitor (generic)    same
combination vs SGLT2 inhibitor, $ per QALY   10,420                                 8,186                                  differs
threshold price at $50,000                   5,254                                  5,636                                  differs
threshold price at $100,000                  8,860                                  9,506                                  differs
Renavex alone on the frontier                no                                     no                                     same
```

The report's *decisions* match the truth: the combination is the best option at $50,000 and $100,000, and Renavex alone is not on the frontier. Its *numbers* do not. The ICER is $10,420 against a true $8,186, and the threshold prices are 7% too low. A report can be perfectly consistent with its pipeline and still wrong about the world. The uncertainty sections, the acceptability curves and the EVPI are how it says so.

---

## 93.8 Mini-project, Python check (45 min)

The mini-project is the quality check in 93.6. Its record is in `docs/m8_report_qc.md`.

```markdown
# Renavex report: quality checks

Run by `day93/mini_project_report_qc.R` on `reports/renavex_report.*`.

| Check | Result |
|---|---|
| no numbers typed into the prose of the .qmd | pass |
| cross-references resolved (no '?@' left) | pass |
| citations resolved | pass |
| key numbers identical in HTML, Word and PDF | pass |
| all three outputs newer than the results they read | pass |

Key numbers checked: $10,420, $5,254, $8,860
```

> **Why it matters at work:** technical reports, appendices and dossier sections are rewritten many times as analyses change. Consultancies and agencies that render them from code avoid a whole class of errors, and can produce country or scenario versions in minutes. Word output matters because reviewers and clients comment in Word. PDF matters because committees file it.
>
> **Where you'll meet this:** the Quarto documentation (quarto.org); the Quarto 1.4 release notes on Typst; CHEERS 2022 for what a report must contain; the `tarchetypes` documentation for `tar_quarto()`.

The Word file opened as what it is, a zip of XML files:

```python
"""Day 93 check in Python: open the Word version of the report (a zip of XML files), read its summary
paragraph and compare its numbers with the pipeline's results files."""
import re
import zipfile

import pandas as pd

xml = zipfile.ZipFile("reports/renavex_report.docx").read("word/document.xml").decode("utf-8")
paras = ["".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", p)) for p in re.findall(r"<w:p[ >].*?</w:p>", xml)]
summary = next(p for p in paras if p.startswith("Renavex added to a generic"))
print("summary paragraph in the .docx:", summary[:110], "...")
found = [int(x.replace(",", "")) for x in re.findall(r"\$([\d,]+)", summary)]
r = pd.read_csv("results/results.csv")
th = pd.read_csv("results/thresholds.csv")
ps = pd.read_csv("results/psa_summary.csv")
combo = "Renavex + SGLT2 inhibitor (generic)"
expect = {"ICER": round(r.icer[r.option == combo].item()), "probabilistic ICER": round(ps.icer[ps.option == combo].item()),
          "threshold price": round(th.price[th.wtp == 50000].item())}
for name, v in expect.items():
    print(f"{name:20s} results file ${v:,}  in the Word summary: {'yes' if v in found else 'NO'}")
```

```text
summary paragraph in the .docx: Renavex added to a generic SGLT2 inhibitor costs $10,420 per QALY gained compared with the SGLT2 inhibitor alo ...
ICER                 results file $10,420  in the Word summary: yes
probabilistic ICER   results file $10,807  in the Word summary: yes
threshold price      results file $5,254  in the Word summary: yes
```

---

## 93.9 Save your work (30 min)

The rendered files are aggregate and small, so commit them with their source. A reader can then open the PDF without installing anything.

```text
Rscript -e "targets::tar_make()"
python -m pytest -q
git add _quarto.yml reports
git commit -m "Day 93: Quarto report rendered to HTML, Word and PDF by the pipeline"
```

### Day 93 checklist

- [ ] I write a Quarto report whose every number comes from inline code reading the pipeline's results
- [ ] I render one source to HTML, Word and PDF (Typst) with cross-references and citations
- [ ] I add the report to the pipeline so that it is rendered again when a result it uses changes
- [ ] I render a parameterized report for another reader without editing it
- [ ] I check a rendered report for typed numbers, broken references and disagreement between formats

## Bloc français (30 min)

**Thème : le rapport technique.**

> Le rapport technique est produit à partir d'une seule source, en HTML, en Word et en PDF. Aucun chiffre n'est saisi à la main : chaque valeur est lue dans les résultats du pipeline au moment du rendu. Si le prix change, le rapport est refait automatiquement.

| Français | English |
|---|---|
| le rapport technique | technical report |
| le document source | source document |
| le rendu | rendering |
| le code en ligne | inline code |
| le renvoi | cross-reference |
| la bibliographie | bibliography |
| le tableau, la figure | table, figure |
| la légende | caption |
| saisir à la main | to type by hand |
| la mise en page | layout |
| la version Word annotée | commented Word version |
| le contrôle de qualité | quality check |

**Exercices**

1. Translate: "No number in the report is typed by hand."
2. Translate: « Le tableau 1 présente les coûts et les QALY attendus par patient, actualisés à 1,5 %. »
3. In three French sentences, explain why a report rendered from code is safer than a typed one.

<details><summary>Réponses</summary>

1. *Aucun chiffre du rapport n'est saisi à la main.*
2. "Table 1 shows the expected costs and QALYs per patient, discounted at 1.5%."
3. Example: *Un rapport saisi à la main garde les anciens chiffres quand l'analyse change. Un rapport produit à partir du code relit les résultats à chaque rendu. Ainsi, le texte, les tableaux et les figures disent toujours la même chose.*

</details>

---

# DAY 94 — A Shiny Model App

A payer wants to know what happens at their price, with a shorter horizon or another discount rate, and does not want to wait a week for each answer. A Shiny app puts the model behind a few controls in a web page. Today you build one for the Renavex model, test its server logic without a browser, and make it efficient. You also catch the bug that makes shared apps dangerous: one user's choices leaking into another's results.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 94.1 Apps in HTA |
| 0:25 – 1:15 | 94.2 The app |
| 1:15 – 1:30 | Break |
| 1:30 – 2:00 | 94.3 Testing the server |
| 2:00 – 2:25 | 94.4 What reruns, and the cache |
| 2:25 – 2:40 | Break |
| 2:40 – 3:00 | 94.5 Shared state |
| 3:00 – 3:25 | 94.6 Truth check |
| 3:25 – 3:45 | 94.7 Sharing the app |
| 3:45 – 4:30 | 94.8 Mini-project and Python check |
| 4:30 – 5:00 | 94.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 94.1 Apps in HTA (25 min)

Smith and Schneider's tutorial (*Wellcome Open Research*, 2020) showed how to wrap an R health economic model in a Shiny app. Users set their own assumptions and run scenarios in seconds. Consultancies now build such apps for companies, alongside or in place of Excel tools.

In Canada, the app does not replace the submission model. CDA-AMC states that the economic model must be programmed in Excel, and a sponsor considering other software must contact it in advance (as recorded in the HTA acceptance living document, September 2024). NACI's criteria for model-based economic evaluations of vaccines list Excel, TreeAge and R. So the R model, Day 70's Excel replica and an app are complementary:

- the R model is where the analysis is done;
- the Excel file is what CDA-AMC can open;
- the app is how a payer or clinician explores the results.

---

## 94.2 The app (50 min)

```r
# The Renavex model as a Shiny app (Day 94): a payer changes the price, discount rate, horizon and
# willingness to pay, and sees the deterministic results at once and the probabilistic ones repriced.
# Run from the repository root:  Rscript -e 'shiny::runApp("app")'
# The app reads only aggregate files: params/ (the parameter tables) and results/psa_draws.csv (the
# pipeline's probabilistic results). Course exercise: every number is from invented data.
library(shiny)
library(bslib)
ROOT <- normalizePath(Sys.getenv("CORRIDOR_ROOT", ".."))
withr::with_dir(ROOT, source("r/params.R"))
P <- read_params(file.path(ROOT, "params"))
PSA <- read.csv(file.path(ROOT, "results", "psa_draws.csv"))
REF <- read_settings(file.path(ROOT, "params", "settings.csv"))          # the settings the PSA was run with
usd <- function(x) ifelse(is.na(x), "", paste0(ifelse(x < 0, "-$", "$"), formatC(abs(round(x)), format = "d", big.mark = ",")))

ui <- page_sidebar(
  title = "Renavex cost-utility model (course exercise: invented data)",
  sidebar = sidebar(
    numericInput("price", "Renavex price ($ per year)", value = REF$renavex_price, min = 0, max = 20000, step = 50),
    sliderInput("rate", "Discount rate (% per year)", min = 0, max = 5, value = 100 * REF$discount_rate, step = 0.5),
    sliderInput("horizon", "Time horizon (years)", min = 5, max = 35, value = REF$horizon_years, step = 5),
    numericInput("wtp", "Willingness to pay ($ per QALY)", value = REF$wtp, min = 0, max = 300000, step = 5000),
    helpText("Deterministic results are recomputed for every change; the probabilistic results are",
             "repriced from the pipeline's draws and shown for its discount rate and horizon only.")),
  layout_columns(fill = FALSE,
    value_box("Combination vs SGLT2 inhibitor", textOutput("icer"), "cost per QALY gained"),
    value_box("Best option at this threshold", textOutput("best")),
    value_box("Threshold price", textOutput("threshold"), "Renavex price at which INMB = 0")),
  navset_card_tab(
    nav_panel("Results", tableOutput("table")),
    nav_panel("Frontier", plotOutput("frontier", height = "340px")),
    nav_panel("Acceptability", plotOutput("ceac", height = "340px"), textOutput("psa_note")))
)

server <- function(input, output, session) {
  # The model reruns only when price, rate or horizon change (not the willingness to pay), and repeated
  # settings come from the cache.
  model <- reactive({
    validate(need(is.numeric(input$price) && input$price >= 0, "Enter a price of $0 or more."))
    run_inputs(at_price(P, input$price), rate = input$rate / 100, horizon = input$horizon)
  }) |> bindCache(input$price, input$rate, input$horizon)
  wtp <- reactive({ validate(need(is.numeric(input$wtp) && input$wtp >= 0, "Enter a willingness to pay of $0 or more.")); input$wtp })
  table <- reactive(results_table(model(), wtp()))
  psa <- reactive(reprice_psa(PSA, P$options, REF$renavex_price, input$price))
  psa_valid <- reactive(isTRUE(all.equal(input$rate / 100, REF$discount_rate)) && input$horizon == REF$horizon_years)

  output$icer <- renderText(usd(decision(model(), wtp())[["icer"]]))
  output$best <- renderText(table()$option[which.max(table()$nmb)])
  output$threshold <- renderText(usd(threshold_price(model(), input$price, wtp())))
  output$table <- renderTable({
    d <- table()
    data.frame(Option = d$option, Cost = usd(d$cost), QALYs = sprintf("%.3f", d$qaly), Status = d$status,
               ICER = usd(d$icer), `Net benefit` = usd(d$nmb), check.names = FALSE)
  })
  output$frontier <- renderPlot({
    d <- table(); f <- d[d$status == "frontier", ]; f <- f[order(f$cost), ]
    par(mar = c(4.2, 4.5, 1, 1))
    plot(d$qaly, d$cost / 1000, pch = 19, col = ifelse(d$status == "frontier", "#e93d82", "grey55"), xlab = "QALYs per patient",
         ylab = "Cost per patient ($ thousand)", xlim = range(d$qaly) + c(-0.1, 0.25))
    lines(f$qaly, f$cost / 1000, col = "#e93d82", lwd = 2)
    text(d$qaly, d$cost / 1000, d$option, pos = 4, cex = 0.75)
  })
  output$ceac <- renderPlot({
    req(psa_valid())
    ks <- seq(0, 150000, by = 2500); a <- ceac(psa(), ks)
    a <- a[a$option %in% c(COMBO, SGLT2, "standard care"), ]
    par(mar = c(4.2, 4.5, 1, 1))
    plot(NA, xlim = range(ks) / 1000, ylim = c(0, 1), xlab = "Willingness to pay ($ thousand per QALY)", ylab = "Probability best")
    cols <- c("#e93d82", "#22b8cf", "grey45"); names(cols) <- c(COMBO, SGLT2, "standard care")
    for (o in names(cols)) lines(a$k[a$option == o] / 1000, a$probability[a$option == o], col = cols[[o]], lwd = 2)
    abline(v = wtp() / 1000, lty = 2, col = "grey50")
    legend("right", names(cols), col = cols, lwd = 2, bty = "n", cex = 0.8)
  })
  output$psa_note <- renderText(if (psa_valid()) {
    nb <- nb_matrix(psa(), wtp())
    sprintf("%s draws at %s per year. P(combination best) at %s per QALY: %.0f%%.", format(length(unique(psa()$draw)), big.mark = ","),
            usd(input$price), usd(wtp()), 100 * mean(colnames(nb)[apply(nb, 1, which.max)] == COMBO))
  } else "Probabilistic results are shown for the pipeline's discount rate (1.5%) and horizon (35 years) only: run the pipeline for others.")
}

shinyApp(ui, server)
```

The structure is the usual Shiny one: a `ui` that lays out inputs and outputs, and a `server` function with *reactive* expressions. Shiny reruns a reactive only when one of the inputs it uses changes:

- `model()` uses the price, the discount rate and the horizon. It reruns the cohort model, which takes about 0.1 s.
- `table()` uses `model()` and the willingness to pay.
- `psa()` reprices the pipeline's 1,000 draws with Day 91's shortcut. Probabilistic results are shown only for the discount rate and horizon the draws were run with. Anything else would need the pipeline.
- `validate(need(...))` turns an impossible input, such as a negative price, into a message instead of an error.

![The app](figures/day94_app.png)

```r
# Day 94: start the app in the background, open it in headless Chrome (chromote, the browser driver that
# shinytest2 uses), wait until the outputs have rendered, save a screenshot, stop the app.
if (!nzchar(chromote::find_chrome())) { cat("Chrome not found: no screenshot (open the app with shiny::runApp(\"app\") instead)\n"); quit(save = "no") }
app <- processx::process$new(file.path(R.home("bin"), "Rscript"), c("-e", "shiny::runApp('app', port = 3839, launch.browser = FALSE)"),
                             stdout = "|", stderr = "|")
on.exit(app$kill())
for (i in 1:60) { if (!inherits(try(suppressWarnings(readLines("http://127.0.0.1:3839", warn = FALSE)), silent = TRUE), "try-error")) break; Sys.sleep(0.5) }
b <- chromote::ChromoteSession$new(width = 1400, height = 900)
invisible(b$Page$navigate("http://127.0.0.1:3839"))
for (i in 1:60) {                                         # wait for the server's first results to arrive
  done <- b$Runtime$evaluate("document.querySelector('#table table') !== null")$result$value
  if (isTRUE(done)) break; Sys.sleep(0.5)
}
Sys.sleep(1)
invisible(b$screenshot("figures/day94_app.png", show = FALSE))
invisible(b$close())
cat(if (isTRUE(done)) "figures/day94_app.png written (outputs rendered)\n" else "screenshot taken before the outputs rendered\n")
```

```text
figures/day94_app.png written (outputs rendered)
```

---

## 94.3 Testing the server (30 min)

`shiny::testServer()` runs the server function without a browser. It sets inputs and reads reactives and outputs directly, so the app's logic can be tested like any other code.

```r
# Server tests for the Renavex app (Day 94): shiny::testServer() runs the server function without a
# browser, sets inputs, and reads the server's reactives and outputs directly.
testthat::local_edition(3)
root <- normalizePath(file.path("..", "..", ".."))
pipe <- read.csv(file.path(root, "results", "results.csv"))
draws <- read.csv(file.path(root, "results", "psa_draws.csv"))
combo <- "Renavex + SGLT2 inhibitor (generic)"
icer_of <- function(d) d$icer[d$option == combo]

test_that("at the default inputs the app reproduces the pipeline", {
  testServer(expr = {
    session$setInputs(price = 2400, rate = 1.5, horizon = 35, wtp = 50000)
    expect_equal(model()$cost, pipe$cost)
    expect_equal(icer_of(table()), icer_of(pipe))
    expect_equal(output$best, combo)
    expect_equal(output$threshold, "$5,254")
  })
})

test_that("a price change moves the ICER and reprices the draws", {
  testServer(expr = {
    session$setInputs(price = 1940, rate = 1.5, horizon = 35, wtp = 50000)
    expect_lt(icer_of(table()), icer_of(pipe))
    expect_true(psa_valid())
    rx <- draws$option == combo
    expect_equal(psa()$cost[rx], draws$cost[rx] - 460 * draws$ly[rx])
  })
})

test_that("another discount rate or horizon switches the probabilistic results off", {
  testServer(expr = {
    session$setInputs(price = 2400, rate = 3, horizon = 35, wtp = 50000)
    expect_false(psa_valid())
    expect_match(output$psa_note, "only")
  })
})

test_that("a negative price is refused with a message", {
  testServer(expr = {
    session$setInputs(price = -100, rate = 1.5, horizon = 35, wtp = 50000)
    expect_error(model(), "Enter a price of \\$0 or more")
  })
})
```

```r
# Day 94: run the app's server tests (app/tests/testthat/test-server.R) the way shiny::runTests() does:
# no browser, the server function driven directly.
Sys.setenv(NOT_CRAN = "true")
res <- suppressMessages(shiny::runTests("app", assert = FALSE))
cat(sprintf("%s: %s\n", basename(res$file), ifelse(res$pass, "all tests pass", "FAILURES")))
tests <- grep("^test_that\\(", readLines("app/tests/testthat/test-server.R"), value = TRUE)
cat(sprintf("  - %s\n", sub('^test_that\\("([^"]*)".*', "\\1", tests)), sep = "")
```

```text
[ FAIL 0 | WARN 0 | SKIP 0 | PASS 10 ]
testthat.R: all tests pass
  - at the default inputs the app reproduces the pipeline
  - a price change moves the ICER and reprices the draws
  - another discount rate or horizon switches the probabilistic results off
  - a negative price is refused with a message
```

The first test ties the app to the pipeline: at the default inputs it must show exactly the results in `results/results.csv`. Browser-level tests (clicking, screenshots) use the `shinytest2` package, which drives Chrome through `chromote`, the same tool as the screenshot above.

---

## 94.4 What reruns, and the cache (25 min)

**Try it (25 min).** Count how often the app reruns the model as a user changes the willingness to pay, then the price, then goes back to the first price.

<details><summary>Solution</summary>

```r
# Day 94 exercise: count how often the app reruns the model. Changing the willingness to pay should rerun
# nothing (only the net benefit and the decision change); returning to a price seen before should come from
# the cache.
Sys.setenv(CORRIDOR_ROOT = getwd())
app <- suppressMessages(shiny::shinyAppDir("app"))
runs <- 0
orig <- get("run_inputs", envir = globalenv())
assign("run_inputs", function(...) { runs <<- runs + 1; orig(...) }, envir = globalenv())   # count every model run
shiny::testServer(app, {
  step <- function(label, ...) {
    before <- runs; session$setInputs(...); invisible(output$icer)
    cat(sprintf("%-38s model runs: %d   ICER %s\n", label, runs - before, output$icer))
  }
  step("start: $2,400, 1.5%, 35 years, $50,000", price = 2400, rate = 1.5, horizon = 35, wtp = 50000)
  step("willingness to pay $100,000", wtp = 100000)
  step("willingness to pay $50,000", wtp = 50000)
  step("price $1,940", price = 1940)
  step("price back to $2,400 (cached)", price = 2400)
  step("discount rate 3%", rate = 3)
})
```

```text
start: $2,400, 1.5%, 35 years, $50,000 model runs: 1   ICER $10,420
willingness to pay $100,000            model runs: 0   ICER $10,420
willingness to pay $50,000             model runs: 0   ICER $10,420
price $1,940                           model runs: 1   ICER $4,042
price back to $2,400 (cached)          model runs: 0   ICER $10,420
discount rate 3%                       model runs: 1   ICER $9,808
```

Changing the willingness to pay reruns nothing: only the net benefit and the decision are recomputed from the same model results. Returning to a price seen before comes from `bindCache()`. On a server with many users, the cache is shared, so the second person to try $2,400 waits for nothing.

At $1,940, the substitution threshold price from Day 88, the combination costs $4,042 per QALY.

</details>

---

## 94.5 Shared state (20 min)

**Bug of the day.** The server applies the price to the app's global parameters (`P <<- at_price(P, input$price)`) instead of to a copy.

```r
# Day 94 bug of the day: the server applies the price to the app's global parameters (P <<- ...) instead of
# to a copy. On a server every user shares one R process, so each price anyone tries is added on top of the
# last, for everyone.
tmp <- tempfile("buggy_app_"); dir.create(tmp)
x <- readLines("app/app.R")
i <- grep("run_inputs(at_price(P, input$price)", x, fixed = TRUE); stopifnot(length(i) == 1)
x[i] <- "    P <<- at_price(P, input$price)   # BUG: changes the shared parameters\n    run_inputs(P, rate = input$rate / 100, horizon = input$horizon)"
writeLines(x, file.path(tmp, "app.R"))
Sys.setenv(CORRIDOR_ROOT = getwd(), NOT_CRAN = "true")
app_icer <- function(app, price) {
  out <- NULL                                            # testServer() returns nothing: keep the value with <<-
  shiny::testServer(app, {
    session$setInputs(price = price, rate = 1.5, horizon = 35, wtp = 50000)
    d <- table(); out <<- d$icer[d$option == "Renavex + SGLT2 inhibitor (generic)"]
  })
  out
}
for (label in c("buggy app", "correct app")) {
  app <- suppressMessages(shiny::shinyAppDir(if (label == "buggy app") tmp else "app"))   # one app, many sessions
  a <- app_icer(app, 2400); b <- app_icer(app, 3000); c <- app_icer(app, 2400)
  cat(sprintf("%-12s user 1 at $2,400: $%s per QALY; user 2 at $3,000: $%s; user 3 at $2,400 again: $%s\n", label,
              format(round(a), big.mark = ","), format(round(b), big.mark = ","), format(round(c), big.mark = ",")))
}
```

```text
buggy app    user 1 at $2,400: $10,420 per QALY; user 2 at $3,000: $18,740; user 3 at $2,400 again: $18,740
correct app  user 1 at $2,400: $10,420 per QALY; user 2 at $3,000: $18,740; user 3 at $2,400 again: $10,420
```

On a server, one R process serves many users, and code outside the `server` function runs once for all of them. User 2's price of $3,000 is written into the shared parameters. User 3, at $2,400, then gets $18,740 per QALY instead of $10,420, with no error and no warning. The rule: never change global objects from inside the server; compute from them. The pytest for Day 94 fails if `<<-` appears in `app.R`.

---

## 94.6 Truth check (25 min)

```r
# Day 94 truth check: what the app tells a payer at a range of prices, against the model run on the
# generator's true parameters.
source("r/params.R")
Sys.setenv(CORRIDOR_ROOT = getwd())
app <- suppressMessages(shiny::shinyAppDir("app"))
tr <- trial_load(); ti <- true_inputs(tr); P <- read_params()
truth <- function(price) { t <- cohort_model(ti$p, P$cells, P$options, ti$u, c(ti$k[1], renavex = ti$k[["renavex"]] - LIST_PRICE + price, ti$k[3]))
  t$option[which.max(50000 * t$qaly - t$cost)] }
cat(sprintf("%-8s %-38s %-38s\n", "price", "app: best at $50,000", "truth: best at $50,000"))
for (p in c(2400, 4000, 5000, 5400, 5600, 6000)) {
  a <- NULL
  shiny::testServer(app, { session$setInputs(price = p, rate = 1.5, horizon = 35, wtp = 50000); a <<- output$best })
  t <- truth(p)
  cat(sprintf("$%-7s %-38s %-38s %s\n", format(p, big.mark = ","), a, t, if (a == t) "" else "<- differs"))
}
cat(sprintf("threshold price: app $%s, truth $%s\n", format(round(threshold_price(run_inputs(P), LIST_PRICE, 50000)), big.mark = ","),
            format(round(threshold_price(cohort_model(ti$p, P$cells, P$options, ti$u, ti$k), LIST_PRICE, 50000)), big.mark = ",")))
```

```text
price    app: best at $50,000                   truth: best at $50,000                
$2,400   Renavex + SGLT2 inhibitor (generic)    Renavex + SGLT2 inhibitor (generic)    
$4,000   Renavex + SGLT2 inhibitor (generic)    Renavex + SGLT2 inhibitor (generic)    
$5,000   Renavex + SGLT2 inhibitor (generic)    Renavex + SGLT2 inhibitor (generic)    
$5,400   SGLT2 inhibitor (generic)              Renavex + SGLT2 inhibitor (generic)    <- differs
$5,600   SGLT2 inhibitor (generic)              Renavex + SGLT2 inhibitor (generic)    <- differs
$6,000   SGLT2 inhibitor (generic)              SGLT2 inhibitor (generic)              
threshold price: app $5,254, truth $5,636
```

Between $5,254 and $5,636 a year, the app tells a payer the combination is not cost-effective at $50,000 per QALY when, in truth, it is. An app makes a model's answers easy to get, including its errors. So the app should show the uncertainty: the acceptability curve, and the 48% probability that the combination is best at $5,254 (Python check below). The decision near the threshold is close to a coin toss.

---

## 94.7 Sharing the app (20 min)

The app reads three kinds of files, all aggregate: `params/`, `results/psa_draws.csv` and the R code. So it can be deployed outside the secure environment. The usual options are:

- a Shiny server run by the organization, or Posit Connect;
- a hosted service such as shinyapps.io (for public, invented or approved data only);
- running it locally with `shiny::runApp("app")`.

Before sharing, check four things:

1. **No person-level data.** The mini-project checks the code for paths to data, m2 or m3.
2. **Pinned versions.** The app runs on the versions in `renv.lock`.
3. **A user guide.** It says what the app does and does not do.
4. **A visible label.** The app says what the numbers are; here, "course exercise: invented data".

---

## 94.8 Mini-project and Python check (45 min)

```r
# Day 94 mini-project: a one-page guide that goes with the app when it is shared: what each input does,
# what is recomputed, what the app does not do, and the versions of the files it reads. Writes
# docs/m8_app_guide.md.
source("r/params.R")
files <- c("app/app.R", list.files("params", full.names = TRUE), "results/psa_draws.csv")
inputs <- data.frame(Input = c("Renavex price ($ per year)", "Discount rate (% per year)", "Time horizon (years)", "Willingness to pay ($ per QALY)"),
                     Default = c("$2,400", "1.5%", "35", "$50,000"), Range = c("$0 to $20,000", "0% to 5%", "5 to 35", "$0 to $300,000"),
                     `What reruns` = c("deterministic model; draws repriced", "deterministic model", "deterministic model", "net benefit and decision only"),
                     check.names = FALSE)
md <- c("# Renavex model app: user guide", "", "Course exercise: every number comes from invented data.", "",
        "## Inputs", "", md_table(inputs), "",
        "## Outputs", "",
        "- Cost per QALY of Renavex added to the generic SGLT2 inhibitor, compared with the inhibitor alone.",
        "- The option with the highest net benefit at the chosen willingness to pay, and the threshold price.",
        "- Results table for all five options, the efficiency frontier, and the acceptability curves.", "",
        "## What the app does not do", "",
        "- It does not re-estimate anything: the inputs are the parameter tables in `params/`, fitted by the pipeline (Day 91).",
        "- Probabilistic results come from the pipeline's 1,000 draws. They are repriced exactly (cost is linear in the price) but are shown only for a 1.5% discount rate and a 35-year horizon.",
        "- It reads no person-level data and stores nothing a user enters.", "",
        "## File versions (MD5)", "", md_table(data.frame(File = files, MD5 = unname(substr(tools::md5sum(files), 1, 12)))))
writeLines(md, "docs/m8_app_guide.md")
cat(sprintf("docs/m8_app_guide.md: %d inputs, %d files fingerprinted\n", nrow(inputs), length(files)))
cat("person-level paths referenced by the app:", if (any(grepl("data/|m2/|m3/|sas_extract", readLines("app/app.R")))) "YES" else "none", "\n")
```

```markdown
# Renavex model app: user guide

Course exercise: every number comes from invented data.

## Inputs

| Input | Default | Range | What reruns |
|---|---|---|---|
| Renavex price ($ per year) | $2,400 | $0 to $20,000 | deterministic model; draws repriced |
| Discount rate (% per year) | 1.5% | 0% to 5% | deterministic model |
| Time horizon (years) | 35 | 5 to 35 | deterministic model |
| Willingness to pay ($ per QALY) | $50,000 | $0 to $300,000 | net benefit and decision only |

## Outputs

- Cost per QALY of Renavex added to the generic SGLT2 inhibitor, compared with the inhibitor alone.
- The option with the highest net benefit at the chosen willingness to pay, and the threshold price.
- Results table for all five options, the efficiency frontier, and the acceptability curves.

## What the app does not do

- It does not re-estimate anything: the inputs are the parameter tables in `params/`, fitted by the pipeline (Day 91).
- Probabilistic results come from the pipeline's 1,000 draws. They are repriced exactly (cost is linear in the price) but are shown only for a 1.5% discount rate and a 35-year horizon.
- It reads no person-level data and stores nothing a user enters.

## File versions (MD5)

| File | MD5 |
|---|---|
| app/app.R | 41b18d974694 |
| params/cohorts.csv | 33b72af2bf05 |
| params/model_params.csv | 47fc13e0758f |
| params/options.csv | 70053836187d |
| params/settings.csv | 3631e836cd6c |
| params/survival_models.csv | 758f770da41b |
| params/survival_vcov.csv | 01a48c2c3981 |
| results/psa_draws.csv | 3437bfc3856b |
```

> **Why it matters at work:** market access teams use apps to show payers how value changes with price and population. Consultancies build them for value demonstrations and budget impact tools. Agencies and academic groups use them to share models openly. Building one that is tested, efficient and safe for many users is a distinct skill from building the model.
>
> **Where you'll meet this:** Smith and Schneider, "Making health economic models Shiny" (*Wellcome Open Research*, 2020); *Mastering Shiny* (Wickham); the Shiny documentation on `testServer()` and caching; company value tools at ISPOR meetings.

The repricing shortcut in pandas, and the price at which the combination stops being the most likely best option:

```python
"""Day 94 check in Python: reprice the pipeline's probabilistic draws the way the app does, and find the
price at which the combination stops being the most likely best option at $50,000 per QALY."""
import numpy as np
import pandas as pd

ps = pd.read_csv("results/psa_draws.csv")
combo = "Renavex + SGLT2 inhibitor (generic)"
rx = ps.option.str.startswith("Renavex")


def p_best(price, k=50000):
    cost = ps.cost + np.where(rx, (price - 2400) * ps.ly, 0)
    nb = ps.assign(nb=k * ps.qaly - cost).pivot(index="draw", columns="option", values="nb")
    return (nb.idxmax(axis=1) == combo).mean()


for price in (1940, 2400, 4000, 5254):
    print(f"price ${price:,}: P(combination best) at $50,000 = {p_best(price):.3f}")
lo, hi = 2400.0, 10000.0
for _ in range(40):
    mid = (lo + hi) / 2
    lo, hi = (mid, hi) if p_best(mid) >= 0.5 else (lo, mid)
print(f"price at which P(combination best) falls to 0.5: ${lo:,.0f}")
```

```text
price $1,940: P(combination best) at $50,000 = 0.948
price $2,400: P(combination best) at $50,000 = 0.926
price $4,000: P(combination best) at $50,000 = 0.752
price $5,254: P(combination best) at $50,000 = 0.483
price at which P(combination best) falls to 0.5: $5,185
```

The probabilistic threshold, the price at which P(best) falls to 0.5, is $5,185. That is a little below the deterministic $5,254, consistent with Day 80's probabilistic threshold of $5,224, which used expected net benefit rather than the probability.

---

## 94.9 Save your work (30 min)

```text
Rscript -e "shiny::runTests('app')"
Rscript -e "shiny::runApp('app')"
python -m pytest -q
git add app docs/m8_app_guide.md
git commit -m "Day 94: Shiny app for the Renavex model with server tests and a user guide"
```

### Day 94 checklist

- [ ] I build a Shiny app whose reactives rerun only what an input change requires
- [ ] I test an app's server logic with testServer() and tie its defaults to the pipeline's results
- [ ] I cache model runs and reprice probabilistic results instead of rerunning them
- [ ] I never change global objects from inside the server, and I know why
- [ ] I prepare an app for sharing: aggregate data only, pinned versions, a user guide and a visible label

## Bloc français (30 min)

**Thème : l'application interactive.**

> L'application permet à un payeur de changer le prix de Renavex, le taux d'actualisation, l'horizon temporel et le seuil de disposition à payer. Les résultats déterministes sont recalculés à chaque changement ; les résultats probabilistes sont ajustés au nouveau prix. L'application n'utilise aucune donnée individuelle.

| Français | English |
|---|---|
| l'application interactive | interactive app |
| l'interface utilisateur | user interface |
| le serveur | server |
| l'entrée, la sortie | input, output |
| le curseur | slider |
| recalculer | to recompute |
| la mémoire cache | cache |
| la session | session |
| l'état partagé | shared state |
| le déploiement | deployment |
| le guide d'utilisation | user guide |
| la donnée individuelle | person-level data |

**Exercices**

1. Translate: "Changing the willingness to pay does not rerun the model."
2. Translate: « Une variable globale modifiée par un utilisateur change les résultats de tous les autres. »
3. In three French sentences, explain to a payer what the app can and cannot do.

<details><summary>Réponses</summary>

1. *Changer la disposition à payer ne relance pas le modèle.*
2. "A global variable changed by one user changes the results of all the others."
3. Example: *L'application recalcule les résultats du modèle pour le prix, le taux d'actualisation et l'horizon que vous choisissez. Elle ne réestime pas les paramètres : ceux-ci viennent de l'essai et de nos tableaux. Les résultats probabilistes ne sont affichés que pour le taux de 1,5 % et l'horizon de 35 ans.*

</details>
