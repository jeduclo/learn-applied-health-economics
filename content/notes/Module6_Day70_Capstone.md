# DAY 70 — Mini-Capstone: A Markov Cost-Utility Analysis in R and Excel

Part A of Module 6 ends with the deliverable a Canadian submission actually requires: a deterministic cost-utility analysis whose model the agency can open, change and rerun. CDA-AMC's economic requirements checklist asks whether the model is programmed in Excel and whether it is fully unlocked and executable. So today you build the Renavex Markov model twice: once in R, and once as an Excel workbook containing nothing but inputs and formulas. Then you prove the two agree to the cent. Along the way you replace 3,000 individual patients with nine cohorts a spreadsheet can carry, and you measure what that costs.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 70.1 The brief |
| 0:20 – 0:55 | 70.2 From 3,000 patients to nine cohorts |
| 0:55 – 1:25 | 70.3 The R model and its results |
| 1:25 – 1:40 | Break |
| 1:40 – 2:30 | 70.4 The Excel replica |
| 2:30 – 3:00 | 70.5 Matching to the cent |
| 3:00 – 3:15 | Break |
| 3:15 – 3:35 | 70.6 Discounting by the month |
| 3:35 – 3:55 | 70.7 Truth check |
| 3:55 – 4:30 | 70.8 The report |
| 4:30 – 4:45 | 70.9 Check it in Python |
| 4:45 – 5:00 | 70.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 70.1 The brief (20 min)

> *Brief (course scenario).* The sponsor of Renavex needs the deterministic base case of its CDA-AMC submission: five options, publicly funded payer perspective, lifetime horizon, 1.5% discounting. The model must be delivered in Excel, fully unlocked, with every number traceable to an input. The R model is the team's reference implementation, and the two must agree before anything is sent.

`r/capstone_m6a.R` holds the whole build. `Rscript day70/build_capstone.R` writes `capstone/m6a_output/`: the report, results, the workbook, the cohorts, the model inputs at full precision, a trace summary and a figure.

---

## 70.2 From 3,000 patients to nine cohorts (35 min)

Days 42–69 ran the model for every trial patient and averaged (standardization). A spreadsheet cannot hold 3,000 × 420 monthly rows for five options. The usual compromise is a few cohorts that capture the covariates that matter. Here that means three age bands × three eGFR bands, each run with its mean age and eGFR and weighted by its share of the trial.

```r
# Nine cohorts (age band x eGFR band) replace the 3,000 individual patients: each runs as its own cohort with
# its mean covariates, and results are weighted by its share of the trial. A spreadsheet can hold nine.
cohort_cells <- function(tr, cfg = M6A) {
  a <- cut(tr$age, cfg$age_breaks, right = FALSE, labels = c("under 60", "60-69", "70+"))
  e <- cut(tr$egfr, cfg$egfr_breaks, right = FALSE, labels = c("eGFR under 35", "eGFR 35-44", "eGFR 45+"))
  g <- interaction(a, e, sep = ", ", lex.order = TRUE)
  d <- data.frame(label = levels(g), n = as.vector(table(g)),
                  age10 = as.vector(tapply(tr$age10, g, mean)), egfr10 = as.vector(tapply(tr$egfr10, g, mean)))
  d$weight <- d$n / sum(d$n); d$id <- seq_len(nrow(d))
  d[, c("id", "label", "n", "weight", "age10", "egfr10")]
}

# The stratified model: every option x cell is a cohort; traces are weighted by the cells' shares.
stratified_model <- function(p, cells, options, u, k, cfg = M6A, rate = cfg$rate) {
  res <- lapply(seq_len(nrow(options)), function(i) {
    o <- options[i, ]
    tr_w <- NULL
    for (j in seq_len(nrow(cells))) {
      X <- data.frame(rx = o$renavex, age10 = cells$age10[j], egfr10 = cells$egfr10[j])
      m <- markov_model(p, X, dt = cfg$dt, horizon = cfg$horizon, kf_mult = o$kf_hr, death_mult = o$death_hr)
      m[, -1] <- m[, -1] * cells$weight[j]
      tr_w <- if (is.null(tr_w)) m else { tr_w[, -1] <- tr_w[, -1] + m[, -1]; tr_w }
    }
    list(out = markov_outcomes(tr_w, o, u, k, rate), trace = tr_w)
  })
  list(results = do.call(rbind, lapply(res, `[[`, "out")), traces = lapply(res, `[[`, "trace"))
}
```

Every cohort holds at least 190 patients, and the cohort file holds only counts and means, so nothing in the output identifies anyone.

---

## 70.3 The R model and its results (30 min)

```r
# Day 70: build the Module 6 Part A mini-capstone (R model, Excel replica, report).
source("r/capstone_m6a.R")
out <- build_m6a()
invisible(file.copy(file.path(M6A$out_dir, "frontier.png"), "figures/day70_frontier.png", overwrite = TRUE))
r <- out$results
cat("Nine cohorts (age band x eGFR band):\n")
for (i in seq_len(nrow(out$cells))) cat(sprintf("  %-30s n %4d  weight %.3f  mean age %.1f  mean eGFR %.1f\n", out$cells$label[i], out$cells$n[i],
                                                out$cells$weight[i], 66 + 10 * out$cells$age10[i], 40 + 10 * out$cells$egfr10[i]))
cat(sprintf("\n%-38s%10s%10s%12s%12s%22s%12s\n", "option", "LY", "QALYs", "cost", "NMB 50k", "status", "ICER"))
for (i in seq_len(nrow(r))) cat(sprintf("%-38s%10.3f%10.4f%12s%12s%22s%12s\n", r$option[i], r$life_years[i], r$qalys[i], dollars(r$cost[i]), dollars(r$nmb[i]),
                                        r$status[i], ifelse(is.na(r$sequential_icer[i]), "", dollars(r$sequential_icer[i]))))
ipp <- (r$per_patient_cost[5] - r$per_patient_cost[2]) / (r$per_patient_qalys[5] - r$per_patient_qalys[2])
cat(sprintf("\ncombination vs generic SGLT2 inhibitor: $%s per QALY (per-patient model, Day 66: $%s)\n", dollars(out$icer_combo), dollars(ipp)))
cat(sprintf("nine cohorts vs per-patient: largest difference $%.0f in cost, %.4f QALYs\n", max(abs(r$cost - r$per_patient_cost)), max(abs(r$qalys - r$per_patient_qalys))))
cat(sprintf("files: %s\n", paste(list.files(M6A$out_dir), collapse = ", ")))
```

```text
Nine cohorts (age band x eGFR band):
  under 60, eGFR under 35        n  190  weight 0.063  mean age 54.1  mean eGFR 30.1
  under 60, eGFR 35-44           n  213  weight 0.071  mean age 54.2  mean eGFR 39.9
  under 60, eGFR 45+             n  336  weight 0.112  mean age 54.2  mean eGFR 52.6
  60-69, eGFR under 35           n  362  weight 0.121  mean age 64.4  mean eGFR 29.9
  60-69, eGFR 35-44              n  377  weight 0.126  mean age 64.4  mean eGFR 40.0
  60-69, eGFR 45+                n  519  weight 0.173  mean age 64.8  mean eGFR 52.7
  70+, eGFR under 35             n  279  weight 0.093  mean age 75.4  mean eGFR 30.2
  70+, eGFR 35-44                n  308  weight 0.103  mean age 75.8  mean eGFR 39.9
  70+, eGFR 45+                  n  416  weight 0.139  mean age 75.3  mean eGFR 52.1

option                                        LY     QALYs        cost     NMB 50k                status        ICER
standard care                             11.085    8.3818     221,685     197,404             dominated            
SGLT2 inhibitor (generic)                 11.659    8.8756     221,185     222,593              frontier            
SGLT2 inhibitor (brand)                   11.659    8.8756     228,764     215,015             dominated            
Renavex                                   12.119    9.2893     230,396     234,070  extendedly dominated            
Renavex + SGLT2 inhibitor (generic)       12.700    9.7914     230,729     258,842              frontier      10,420

combination vs generic SGLT2 inhibitor: $10,420 per QALY (per-patient model, Day 66: $10,117)
nine cohorts vs per-patient: largest difference $2333 in cost, 0.0167 QALYs
files: MANIFEST.txt, cohort_cells.csv, frontier.png, markov_results.csv, markov_workbook.xlsx, model_inputs.csv, report.md, trace_summary.csv
```

The frontier is unchanged from Day 66. The generic SGLT2 inhibitor dominates standard care. Renavex alone is extendedly dominated. The combination costs $10,420 per QALY more than the generic SGLT2 inhibitor alone, and it has the highest net monetary benefit at $50,000 per QALY.

Nine cohorts give the same frontier as 3,000 patients. Their ICER is 3% higher ($10,420 against $10,117), and costs and QALYs are within $2,333 and 0.017 for every option. Hazards are nonlinear in the covariates, so a cohort with average covariates is not the average of its members (Day 42's average-patient bug, in a milder form). Report the difference rather than hiding it.

**Try it (15 min).** How much more could Renavex cost each year before the combination's ICER reaches $50,000 or $100,000 per QALY? In the workbook, this is Goal Seek on `Inputs!c_renavex`; in R, a root-finder.

<details><summary>Solution</summary>

```r
# Day 70 Try it: how much more could Renavex cost each year before the combination's ICER reaches $50,000 or
# $100,000 per QALY? (In the workbook: Goal Seek on Inputs!c_renavex so that Results!B9 = 50000.)
source("r/capstone_m6a.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
o <- read_options(); cells <- cohort_cells(tr)
icer <- function(kr) { kk <- k; kk[["renavex"]] <- kr; r <- stratified_model(p, cells, o, u, kk)$results; (r$cost[5] - r$cost[2]) / (r$qaly[5] - r$qaly[2]) }
for (th in c(50000, 100000)) {
  kr <- uniroot(function(x) icer(x) - th, c(k[["renavex"]], 30000), tol = 1e-6)$root
  cat(sprintf("ICER $%s: Renavex's extra annual cost %s (now %s), +%.0f%%; at the course price of $2,400 a year, a price of about %s\n",
              dollars(th), money(kr), money(k[["renavex"]]), 100 * (kr / k[["renavex"]] - 1), money(2400 + kr - k[["renavex"]])))
}
cat("Cost is linear in the price, so the threshold can also be solved by hand from two runs of the model.\n")
```

```text
ICER $50,000: Renavex's extra annual cost $4,851 (now $1,996), +143%; at the course price of $2,400 a year, a price of about $5,254
ICER $100,000: Renavex's extra annual cost $8,456 (now $1,996), +324%; at the course price of $2,400 a year, a price of about $8,860
Cost is linear in the price, so the threshold can also be solved by hand from two runs of the model.
```

Renavex's extra annual cost could rise from $1,996 to $4,851 before the combination's ICER reaches $50,000. At the course list price of $2,400 a year, that is a price of about $5,254. At $100,000 the price could be about $8,860. These are the numbers a market-access team takes into pCPA negotiations: the price at which the drug meets a threshold, not just the ICER at the submitted price.

</details>

---

## 70.4 The Excel replica (50 min)

The workbook (`markov_workbook.xlsx`) has seven sheets:

| Sheet | Contents |
|---|---|
| Read me | what the model is, how to use it, where the checks are |
| Inputs | 20 named inputs (blue): hazard parameters, utilities, costs, discount rate, cycle length, willingness to pay |
| Options | the five options: Renavex yes/no, hazard ratios, annual cost (blue) |
| Cells | the nine cohorts: weight, mean covariates (blue) |
| Cohorts | 45 option × cohort rows: hazard rates from the linear predictors; life-years summed from the trace |
| Trace | 18,945 rows: one per cohort per month, with the transition probabilities, the state shares, weights and a row check |
| Results | life-years, QALYs, costs, NMB, ICERs, the best option, the largest trace error |

Each Trace row computes exactly what `markov_model()` does:

- the hazard increments over the month;
- the chance of staying in CKD, and of moving to kidney failure, with the two exits converted together;
- the chance of surviving the month with kidney failure;
- the new state shares, from the previous row's.

```r
  # Trace: blocks of N + 1 rows per cohort
  openxlsx::addWorksheet(wb, "Trace")
  cols <- c("cohort", "cycle", "t", "dH_kf", "dH_death", "p_stay_ckd", "p_ckd_to_kf", "p_survive_kf", "CKD", "KF", "Dead", "weight", "ly_ckd", "ly_kf", "check")
  openxlsx::writeData(wb, "Trace", as.data.frame(setNames(replicate(length(cols), character(), simplify = FALSE), cols)), headerStyle = hdr)
  rows <- 2:last
  coh <- rep(seq_len(nc), each = N + 1); cyc <- rep(0:N, nc); first <- cyc == 0; pr <- rows - 1
  openxlsx::writeData(wb, "Trace", data.frame(coh, cyc), startRow = 2, colNames = FALSE)
  f <- function(x) ifelse(first, "0", x)
  rk <- sprintf("INDEX(Cohorts!$E$2:$E$%d,A%d)", nc + 1, rows); rd <- sprintf("INDEX(Cohorts!$F$2:$F$%d,A%d)", nc + 1, rows)
  openxlsx::writeFormula(wb, "Trace", sprintf("B%d*dt", rows), startCol = 3, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", f(sprintf("%s*(C%d^kf_shape-(C%d-dt)^kf_shape)", rk, rows, rows)), startCol = 4, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", f(sprintf("%s/b*(EXP(b*C%d)-EXP(b*(C%d-dt)))", rd, rows, rows)), startCol = 5, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", f(sprintf("EXP(-D%d-E%d)", rows, rows)), startCol = 6, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", f(sprintf("D%d/(D%d+E%d)*(1-F%d)", rows, rows, rows, rows)), startCol = 7, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", f(sprintf("EXP(-hr_kf*E%d)", rows)), startCol = 8, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", ifelse(first, "1", sprintf("I%d*F%d", pr, rows)), startCol = 9, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", ifelse(first, "0", sprintf("J%d*H%d+I%d*G%d", pr, rows, pr, rows)), startCol = 10, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", ifelse(first, "0", sprintf("K%d+I%d*(1-F%d-G%d)+J%d*(1-H%d)", pr, pr, rows, rows, pr, rows)), startCol = 11, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", sprintf("dt*IF(OR(B%d=0,B%d=n_cycles),0.5,1)*(1+disc)^(-C%d)", rows, rows, rows), startCol = 12, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", sprintf("L%d*I%d", rows, rows), startCol = 13, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", sprintf("L%d*J%d", rows, rows), startCol = 14, startRow = 2)
  openxlsx::writeFormula(wb, "Trace", sprintf("ABS(I%d+J%d+K%d-1)", rows, rows, rows), startCol = 15, startRow = 2)
  openxlsx::freezePane(wb, "Trace", firstRow = TRUE)
```

Three habits make a spreadsheet model reviewable. Every input is typed once, on one sheet, in blue. Every other cell is a formula that refers to inputs by name (`kf_shape`, `disc`), not by address. And the model checks itself: the Trace's last column and `Results!B10`.

---

## 70.5 Matching to the cent (30 min)

The release checks recalculate the workbook in LibreOffice (as on Day 58), read back the Results sheet, and compare it with R.

```r
# Recalculate a workbook with LibreOffice and read back the Results sheet (values, not formulas).
recalc_results <- function(file) {
  tmp <- tempfile(); dir.create(tmp)
  src <- file.path(tmp, "in.xlsx"); file.copy(file, src)
  system2("soffice", c("--headless", "--calc", "--convert-to", "xlsx:\"Calc MS Excel 2007 XML\"", "--outdir", file.path(tmp, "out"), src), stdout = FALSE, stderr = FALSE)
  out <- file.path(tmp, "out", "in.xlsx")
  if (!file.exists(out)) stop("LibreOffice did not recalculate the workbook")
  res <- openxlsx::read.xlsx(out, sheet = "Results", colNames = FALSE, skipEmptyRows = FALSE)
  unlink(tmp, recursive = TRUE)
  res
}
```

```r
# Day 70: release checks for the Module 6 Part A mini-capstone.
source("r/capstone_m6a.R")
out <- build_m6a()
r <- out$results; rep <- out$report
checks <- list()
x <- recalc_results(file.path(M6A$out_dir, "markov_workbook.xlsx"))
xl <- data.frame(option = x[2:6, 1], qalys = as.numeric(x[2:6, 5]), cost = as.numeric(x[2:6, 6]))
d_cost <- max(abs(xl$cost - r$cost)); d_qaly <- max(abs(xl$qalys - r$qalys)); d_icer <- abs(as.numeric(x[9, 2]) - out$icer_combo)
cat(sprintf("Excel (recalculated by LibreOffice) vs R: largest difference $%.2e in cost, %.2e QALYs, $%.2e in the combination's ICER\n", d_cost, d_qaly, d_icer))
checks[["1. the Excel replica matches R to the cent (costs, QALYs, ICER, best option)"]] <- all(xl$option == r$option) && d_cost < 0.005 && d_qaly < 1e-8 &&
  d_icer < 0.005 && x[8, 2] == r$option[which.max(r$nmb)]
checks[["2. every trace row sums to 1, in R and in Excel"]] <- all(sapply(out$traces, function(m) max(abs(m$CKD + m$KF_first + m$KF_later + m$Dead - 1))) < 1e-12) &&
  as.numeric(x[10, 2]) < 1e-12
pp <- frontier(out$per_patient); f <- frontier(data.frame(option = r$option, cost = r$cost, qaly = r$qalys))
ipp <- pp$icer[pp$option == "Renavex + SGLT2 inhibitor (generic)"]
checks[["3. nine cohorts give the per-patient model's frontier, ICER within 5%"]] <- identical(f$status, pp$status) && abs(out$icer_combo / ipp - 1) < 0.05
checks[["4. report filled; its ICER and best option match the results"]] <- !grepl("\\{[a-z_0-9]+\\}", rep) && grepl(out$values$icer_combo, rep, fixed = TRUE) &&
  grepl(paste("highest net monetary benefit is", out$values$best), rep, fixed = TRUE)
files <- list.files(M6A$out_dir, pattern = "csv$", full.names = TRUE)
checks[["5. outputs are aggregate: no identifiers, smallest cohort at least 6 patients"]] <- min(out$cells$n) >= 6 &&
  !any(sapply(files, function(f) any(grepl("patient_id|person_id", readLines(f, n = 1)))))
tmp <- tempfile(); cfg <- M6A; cfg$out_dir <- tmp
invisible(build_m6a(cfg))
strip <- function(f) { m <- readLines(f); m[!grepl("xlsx$", m)] }            # the workbook carries a creation time
checks[["6. a rebuild in a new folder gives identical files (workbook: check 1)"]] <-
  identical(strip(file.path(M6A$out_dir, "MANIFEST.txt")), strip(file.path(tmp, "MANIFEST.txt")))
for (n in names(checks)) cat(sprintf("%-80s %s\n", n, ifelse(checks[[n]], "PASS", "FAIL")))
if (!all(unlist(checks))) quit(status = 1)
```

```text
Excel (recalculated by LibreOffice) vs R: largest difference $1.43e-09 in cost, 1.24e-14 QALYs, $1.00e-10 in the combination's ICER
1. the Excel replica matches R to the cent (costs, QALYs, ICER, best option)     PASS
2. every trace row sums to 1, in R and in Excel                                  PASS
3. nine cohorts give the per-patient model's frontier, ICER within 5%            PASS
4. report filled; its ICER and best option match the results                     PASS
5. outputs are aggregate: no identifiers, smallest cohort at least 6 patients    PASS
6. a rebuild in a new folder gives identical files (workbook: check 1)           PASS
```

The two implementations agree to $0.0000000014 in cost. Agreement to the cent is the standard because anything looser hides bugs. A wrong reference that moves one cohort's costs by $50 changes the average by about $3, which looks like rounding. "Matches to the cent" leaves nowhere for that to hide.

---

## 70.6 Discounting by the month (20 min)

**Bug of the day.** The spreadsheet discounts each row by `(1+disc)^(-cycle)`: by the cycle number instead of the time in years. That is the most common error when an annual-cycle template is converted to monthly cycles.

```r
# Day 70 bug of the day: the spreadsheet discounts by cycle number, (1 + 1.5%)^(-cycle), instead of by years,
# (1 + 1.5%)^(-cycle x cycle length). With monthly cycles that is 1.5% a month: about 20% a year.
source("r/capstone_m6a.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
o <- read_options(); cells <- cohort_cells(tr)
sm <- stratified_model(p, cells, o, u, k, rate = 0)
N <- nrow(sm$traces[[1]]) - 1
wrong <- function(m, oo) { w <- cycle_weights(N, M6A$dt, "trapezoid") * (1 + M6A$rate)^(-(0:N))
  ly0 <- sum(w * m$CKD); ly1 <- sum(w * (m$KF_first + m$KF_later))
  c(qaly = u[["no_kf"]] * ly0 + u[["kf"]] * ly1, cost = (k[["base"]] + oo$annual_cost + oo$renavex * k[["renavex"]]) * (ly0 + ly1) + k[["dialysis"]] * ly1) }
b <- t(sapply(seq_len(nrow(o)), function(i) wrong(sm$traces[[i]], o[i, ])))
r <- read.csv(file.path(M6A$out_dir, "markov_results.csv"))
cat(sprintf("effective annual rate of the bug: %.1f%%\n", 100 * ((1 + M6A$rate)^12 - 1)))
cat(sprintf("%-38s%12s%12s%14s%14s\n", "option", "QALYs", "bug", "cost", "bug"))
for (i in seq_len(nrow(o))) cat(sprintf("%-38s%12.3f%12.3f%14s%14s\n", o$option[i], r$qalys[i], b[i, "qaly"], dollars(r$cost[i]), dollars(b[i, "cost"])))
fb <- frontier(data.frame(option = o$option, cost = b[, "cost"], qaly = b[, "qaly"]))
cat(sprintf("combination vs generic SGLT2 inhibitor: $%s per QALY (bug) vs $%s\n", dollars(fb$icer[fb$option == "Renavex + SGLT2 inhibitor (generic)"]),
            dollars(r$sequential_icer[5])))
cat(sprintf("frontier (bug): %s\n", paste(fb$option[fb$status == "frontier"], collapse = " > ")))
```

```text
effective annual rate of the bug: 19.6%
option                                       QALYs         bug          cost           bug
standard care                                8.382       3.419       221,685        59,778
SGLT2 inhibitor (generic)                    8.876       3.500       221,185        58,077
SGLT2 inhibitor (brand)                      8.876       3.500       228,764        60,986
Renavex                                      9.289       3.564       230,396        61,206
Renavex + SGLT2 inhibitor (generic)          9.791       3.636       230,729        60,141
combination vs generic SGLT2 inhibitor: $15,186 per QALY (bug) vs $10,420
frontier (bug): SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic)
```

The bug discounts at 1.5% a month, 19.6% a year. Lifetime costs fall to about a quarter of their value and QALYs to under half. The ICER rises from $10,420 to $15,186, because the drug's costs come early and the dialysis it prevents comes late. The frontier looks the same, so the bug survives a glance at the decision. It does not survive a comparison with an independent implementation, or a look at total QALYs (3.4 over a lifetime, for patients who live 11 years).

---

## 70.7 Truth check (20 min)

```r
# Day 70 truth check: the same nine-cohort Markov model with the generator's true hazards, utilities and costs.
source("r/capstone_m6a.R")
tr <- trial_load(); ti <- true_inputs(tr); o <- read_options(); cells <- cohort_cells(tr)
r <- read.csv(file.path(M6A$out_dir, "markov_results.csv"))
t <- stratified_model(ti$p, cells, o, ti$u, ti$k)$results
ft <- frontier(t)
ic <- function(c, q) (c[5] - c[2]) / (q[5] - q[2])
cat(sprintf("%-38s%12s%12s%14s%14s\n", "option", "QALYs", "truth", "cost", "truth"))
for (i in seq_len(nrow(r))) cat(sprintf("%-38s%12.3f%12.3f%14s%14s\n", r$option[i], r$qalys[i], t$qaly[i], dollars(r$cost[i]), dollars(t$cost[i])))
cat(sprintf("frontier, truth: %s\n", paste(sprintf("%s%s", ft$option[ft$status == "frontier"], ifelse(is.na(ft$icer[ft$status == "frontier"]), "", paste0(" ($", dollars(ft$icer[ft$status == "frontier"]), ")"))), collapse = " > ")))
cat(sprintf("combination vs generic SGLT2 inhibitor: model $%s per QALY, truth $%s\n", dollars(ic(r$cost, r$qalys)), dollars(ic(t$cost, t$qaly))))
cat(sprintf("best option at $50,000: model %s; truth %s\n", r$option[which.max(r$nmb)], t$option[which.max(50000 * t$qaly - t$cost)]))
```

```text
option                                       QALYs       truth          cost         truth
standard care                                8.382       7.696       221,685       235,233
SGLT2 inhibitor (generic)                    8.876       8.199       221,185       237,723
SGLT2 inhibitor (brand)                      8.876       8.199       228,764       245,117
Renavex                                      9.289       8.641       230,396       242,761
Renavex + SGLT2 inhibitor (generic)          9.791       9.164       230,729       245,620
frontier, truth: standard care > SGLT2 inhibitor (generic) ($4,944) > Renavex + SGLT2 inhibitor (generic) ($8,186)
combination vs generic SGLT2 inhibitor: model $10,420 per QALY, truth $8,186
best option at $50,000: model Renavex + SGLT2 inhibitor (generic); truth Renavex + SGLT2 inhibitor (generic)
```

With the generator's true hazards, utilities and costs, the same nine-cohort model puts standard care back on the frontier (the generic SGLT2 inhibitor at $4,944 per QALY). The combination costs $8,186 per QALY against the model's $10,420. Both give the same decision at $50,000. Swapping one block of inputs at a time shows where the gap comes from. With the true hazards and the trial's utilities and costs, the ICER is $6,973. With the fitted hazards and the true utilities and costs, it is $11,736. The hazards account for most of the gap; the utilities pull the other way (the trial's utility after kidney failure, 0.594, is above the truth's 0.516). The model's structure and arithmetic were verified in 70.5; what remains is estimation error, which is the subject of Part B.

---

## 70.8 The report (35 min)

The report is filled from `capstone/m6a_template.md`, so every number in it comes from the results.

```markdown
# Renavex for chronic kidney disease in type 2 diabetes: a deterministic cohort Markov cost-utility analysis

*Course exercise (Module 6 Part A mini-capstone). Renavex, its trial and every input are invented.*

## Decision problem

Five options for adults with CKD and type 2 diabetes like those in the Renavex trial: standard care, a generic SGLT2 inhibitor, a brand SGLT2 inhibitor, Renavex, and Renavex with the generic SGLT2 inhibitor. Perspective: publicly funded health care payer. Horizon: 35 years (lifetime). Discounting: 1.5% a year for costs and QALYs (CDA-AMC reference case).

## Model

A cohort state-transition (Markov) model with three states (CKD, kidney failure, dead) and monthly cycles, with a half-cycle correction. Each month's transition probabilities come from the cumulative hazards fitted to the trial (Day 42): a Weibull model of kidney failure, a Gompertz model of death before kidney failure with its shape anchored to an external age gradient, and a hazard ratio for death after kidney failure. The two ways out of CKD are converted together. Comparators' effects are hazard ratios on the same curves (course inputs).

The trial's patients are represented by 9 cohorts, one per age band and eGFR band, each run with its mean covariates and weighted by its share of the trial (smallest cohort: 190 patients):

| label | n | weight | age | egfr |
|---|---|---|---|---|
| under 60, eGFR under 35 | 190 | 0.063 | 54.1 | 30.1 |
| under 60, eGFR 35-44 | 213 | 0.071 | 54.2 | 39.9 |
| under 60, eGFR 45+ | 336 | 0.112 | 54.2 | 52.6 |
| 60-69, eGFR under 35 | 362 | 0.121 | 64.4 | 29.9 |
| 60-69, eGFR 35-44 | 377 | 0.126 | 64.4 | 40.0 |
| 60-69, eGFR 45+ | 519 | 0.173 | 64.8 | 52.7 |
| 70+, eGFR under 35 | 279 | 0.093 | 75.4 | 30.2 |
| 70+, eGFR 35-44 | 308 | 0.103 | 75.8 | 39.9 |
| 70+, eGFR 45+ | 416 | 0.139 | 75.3 | 52.1 |

## Results (deterministic base case)

| option | life_years | qalys | cost | nmb | status | sequential_icer |
|---|---|---|---|---|---|---|
| standard care | 11.085 | 8.3818 | $221,685 | $197,404 | dominated |  |
| SGLT2 inhibitor (generic) | 11.659 | 8.8756 | $221,185 | $222,593 | frontier |  |
| SGLT2 inhibitor (brand) | 11.659 | 8.8756 | $228,764 | $215,015 | dominated |  |
| Renavex | 12.119 | 9.2893 | $230,396 | $234,070 | extendedly dominated |  |
| Renavex + SGLT2 inhibitor (generic) | 12.700 | 9.7914 | $230,729 | $258,842 | frontier | $10,420 |

NMB at $50,000 per QALY. The efficiency frontier is SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic). The combination of Renavex and the generic SGLT2 inhibitor costs $10,420 per QALY gained compared with the generic SGLT2 inhibitor alone. At $50,000 per QALY the option with the highest net monetary benefit is Renavex + SGLT2 inhibitor (generic).

## Verification

- **Excel replica.** `markov_workbook.xlsx` rebuilds the model from the same inputs with spreadsheet formulas only (18,945 rows of monthly trace). After recalculation in LibreOffice it matches the R model to the cent for every option (`day70/release_checks.R`).
- **Nine cohorts vs 3,000 patients.** The per-patient model of Day 66 gives the same frontier (SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic)) and an ICER for the combination of $10,117; the nine-cohort model differs by +3.0%, with costs within $2,333 and QALYs within 0.0167 for every option.
- **Traces.** Every row of every trace sums to 1 in both R and Excel.
- **Earlier checks.** The same engine matches the Day 42-49 model exactly when it counts kidney failure the same way (Day 66), and its life-years converge as cycles shorten (Day 65).

## Limitations

- Deterministic: parameter uncertainty is the subject of Days 71-73.
- The extrapolation rests on the Weibull and anchored Gompertz shapes; calibration to registry data (Day 67) lowers the QALY gains slightly and leaves the decision unchanged.
- Nine cohorts approximate standardization over individual patients; the difference is reported above.
- No tunnel states or background-mortality floor in the base case (Day 66 scenarios).
```

> **Why it matters at work:** CDA-AMC's economic requirements ask for a model programmed in Excel that is fully unlocked and executable, so reviewers can vary parameters, view the calculations and rerun it. Consultancies in Toronto and Montreal build R and Excel versions side by side for exactly this reason. "The Excel model reproduces the R model to the cent" is a sentence clients and reviewers trust.
>
> **Where you'll meet this:** CDA-AMC Procedures for Reimbursement Reviews and its economic requirements checklist; the TECH-VER checklist for model verification (Day 79); every "model validation" section of a sponsor submission

---

## 70.9 Check it in Python (15 min)

A third implementation, in numpy, reads only the capstone's own input files. It then counts formulas in the workbook: every number outside the three input sheets should be a formula or an index.

```python
"""Day 70: an independent numpy version of the nine-cohort Markov model, from the capstone's own input files;
and a look inside the workbook: how many cells are formulas, and where the typed-in numbers are."""

import os
import shutil
import subprocess
import tempfile

import numpy as np
import openpyxl
import pandas as pd

d = "capstone/m6a_output/"
v = pd.read_csv(d + "model_inputs.csv").set_index("parameter").value
cells = pd.read_csv(d + "cohort_cells.csv")
opts = pd.read_csv("data/comparator_inputs.csv")
res = pd.read_csv(d + "markov_results.csv")
dt, N, rate = 1 / 12, 420, 0.015
t = np.arange(N + 1) * dt
w = np.full(N + 1, dt)
w[[0, -1]] = dt / 2
w *= (1 + rate) ** (-t)
for i, o in opts.iterrows():
    ly0 = ly1 = 0.0
    for _, c in cells.iterrows():
        rk = v.kf_scale * o.kf_hr * np.exp(v.kf_rx * o.renavex + v.kf_age10 * c.age10 + v.kf_egfr10 * c.egfr10)
        rd = v.death_rate * o.death_hr * np.exp(v.death_rx * o.renavex + v.death_age10 * c.age10 + v.death_egfr10 * c.egfr10)
        dk = rk * np.diff(t ** v.kf_shape)
        dd = rd / v.b * np.diff(np.exp(v.b * t))
        ckd, kf = [1.0], [0.0]
        for j in range(N):
            stay = np.exp(-dk[j] - dd[j])
            to_kf = dk[j] / (dk[j] + dd[j]) * (1 - stay)
            kf.append(kf[-1] * np.exp(-v.hr_after_kf * dd[j]) + ckd[-1] * to_kf)
            ckd.append(ckd[-1] * stay)
        ly0 += c.weight * (w * np.array(ckd)).sum()
        ly1 += c.weight * (w * np.array(kf)).sum()
    q = v.u_ckd * ly0 + v.u_kf * ly1
    cost = (v.c_base + o.annual_cost + o.renavex * v.c_renavex) * (ly0 + ly1) + v.c_dialysis * ly1
    r = res.iloc[i]
    print(f"{o.option:<38} QALYs {q:.6f} (R {r.qalys:.6f})  cost {cost:,.4f} (R {r.cost:,.4f})")
tmp = tempfile.mkdtemp()                       # LibreOffice re-saves openxlsx's file in a form openpyxl can open
src = os.path.join(tmp, "in.xlsx")
shutil.copy(d + "markov_workbook.xlsx", src)
subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", os.path.join(tmp, "out"), src],
               check=True, capture_output=True, timeout=300)
wb = openpyxl.load_workbook(os.path.join(tmp, "out", "in.xlsx"))
for ws in wb.worksheets:
    f = n = 0
    for row in ws.iter_rows(min_row=2):
        for c in row:
            if isinstance(c.value, str) and c.value.startswith("="):
                f += 1
            elif isinstance(c.value, (int, float)):
                n += 1
    print(f"sheet {ws.title:<8} formulas {f:>7,}  typed-in numbers {n:>6,}")
shutil.rmtree(tmp)
```

```text
standard care                          QALYs 8.381787 (R 8.381787)  cost 221,685.2169 (R 221,685.2169)
SGLT2 inhibitor (generic)              QALYs 8.875576 (R 8.875576)  cost 221,185.3835 (R 221,185.3835)
SGLT2 inhibitor (brand)                QALYs 8.875576 (R 8.875576)  cost 228,763.6585 (R 228,763.6585)
Renavex                                QALYs 9.289335 (R 9.289335)  cost 230,396.2868 (R 230,396.2868)
Renavex + SGLT2 inhibitor (generic)    QALYs 9.791422 (R 9.791422)  cost 230,728.8409 (R 230,728.8409)
sheet Read me  formulas       0  typed-in numbers      0
sheet Inputs   formulas       0  typed-in numbers     20
sheet Options  formulas       0  typed-in numbers     25
sheet Cells    formulas       0  typed-in numbers     45
sheet Cohorts  formulas     225  typed-in numbers    135
sheet Trace    formulas 246,285  typed-in numbers 37,890
sheet Results  formulas      43  typed-in numbers      0
```

### 70.10 Save your work

```text
Rscript day70/release_checks.R
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 70: Module 6 Part A mini-capstone - deterministic Markov CUA in R with an Excel replica matching to the cent"
```

### Day 70 checklist

- [ ] I build a deterministic cost-utility analysis with a cohort Markov model for several options
- [ ] I replace individual patients with a few weighted cohorts, and report what that changes
- [ ] I build an Excel replica with inputs typed once, named, and every other cell a formula
- [ ] I verify a spreadsheet against an independent implementation to the cent, automatically
- [ ] I find the price at which a drug meets a willingness-to-pay threshold

## Bloc français (30 min)

**Thème : le modèle Excel et la vérification.**

> Le modèle de Markov a été programmé deux fois : en R et dans un classeur Excel qui ne contient que des intrants et des formules. Après un nouveau calcul, le classeur reproduit les résultats de R au cent près. La combinaison de Renavex et d'un inhibiteur du SGLT2 générique coûte 10 420 $ par AVAQ gagnée. Le prix de Renavex pourrait augmenter jusqu'à environ 5 254 $ par année avant d'atteindre 50 000 $ par AVAQ.

| Français | English |
|---|---|
| le classeur | the workbook |
| la feuille de calcul | the worksheet |
| l'intrant (le paramètre d'entrée) | the input |
| la formule | the formula |
| la plage nommée | the named range |
| entièrement déverrouillé et exécutable | fully unlocked and executable |
| la reproduction (la réplique) | the replica |
| au cent près | to the cent |
| la valeur recherchée (Excel) | Goal Seek |
| le prix seuil | the threshold price |
| la cohorte pondérée | the weighted cohort |
| l'analyse déterministe | the deterministic analysis |

**Exercices**

1. Translate: "Every input is typed once, on one sheet, in blue."
2. Translate: « Le classeur reproduit les résultats de R au cent près. »
3. In three French sentences, explain why nine cohorts replace the 3,000 patients, and what that changes.

<details><summary>Réponses</summary>

1. *Chaque intrant est saisi une seule fois, sur une seule feuille, en bleu.*
2. "The workbook reproduces R's results to the cent."
3. Example: *Un classeur ne peut pas contenir 3 000 patients sur 420 cycles mensuels pour cinq options. Nous utilisons donc neuf cohortes, selon l'âge et le DFGe, pondérées selon leur part dans l'essai. La frontière ne change pas, mais le RCED augmente d'environ 3 %.*

</details>
