# DAY 80 — Module 6 Capstone: A Reference-Case Cost-Utility Analysis

Module 6 ends with the main technical piece of the portfolio: a complete cost-utility analysis of Renavex in the CDA-AMC reference case, written up to CHEERS 2022. It has a probabilistic base case for five options, deterministic results with an Excel replica that matches them to the cent, one-way and probabilistic scenario analyses, a threshold price, the value of further research and a verification log. Almost nothing here is new code. The capstone is assembly, checking and writing, which is what the job mostly is.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 80.1 The brief |
| 0:20 – 1:00 | 80.2 Assembling the analysis |
| 1:00 – 1:30 | 80.3 Results |
| 1:30 – 1:45 | Break |
| 1:45 – 2:10 | 80.4 Price and confidence |
| 2:10 – 2:30 | 80.5 Value of further research |
| 2:30 – 2:55 | 80.6 Release checks |
| 2:55 – 3:10 | Break |
| 3:10 – 3:25 | 80.7 Scenarios that compare unlike things |
| 3:25 – 3:45 | 80.8 Truth check |
| 3:45 – 4:05 | 80.9 SAS tables |
| 4:05 – 4:40 | 80.10 The report |
| 4:40 – 5:00 | 80.11 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 80.1 The brief (20 min)

> *Brief (course scenario).* The sponsor's market-access team needs the economic evaluation for its CDA-AMC and INESSS submissions. The required elements are:
>
> - the reference case: probabilistic, lifetime, 1.5%, publicly funded payer, all relevant comparators;
> - the model as an unlocked Excel file;
> - the price at which Renavex would be cost-effective at common reference values;
> - an honest account of uncertainty, including whether further research would be worth funding.
>
> Everything must be reproducible from one command, and checked before it leaves the team.

`Rscript day80/build_capstone.R` writes `capstone/m6_output/` in under two minutes (see `capstone/README_m6.md`).

---

## 80.2 Assembling the analysis (40 min)

`build_m6()` calls the pieces built across the module:

| Piece | Source |
|---|---|
| Model | the Day 70 nine-cohort Markov model |
| Excel replica | `m6a_workbook()` |
| Inputs and distributions | `model_inputs()`, `psa_draws()` (Days 71–72) |
| Acceptability curves | `ceac()` (Day 73) |
| Value of information | `evpi()`, `evppi()`, `evsi_kf_trial()` (Days 77–78) |
| Verification | `techver_tests()` (Day 79) |
| Write-up | `cheers_screen()` (Day 59) |

```r
# Expected costs, QALYs and life-years by option from a PSA table (draw, option, cost, qaly[, ly]).
expected <- function(ps) { m <- aggregate(cbind(cost, qaly) ~ option, ps, mean); m[match(unique(ps$option), m$option), ] }

# The combination vs the generic SGLT2 inhibitor in each draw; delta = a change in Renavex's annual cost,
# which moves the combination's cost by delta x its discounted life-years in that draw.
combo_vs_sglt2 <- function(ps, wtp, delta = 0) {
  a <- ps[ps$option == COMBO, ]; b <- ps[ps$option == SGLT2, ]
  d_cost <- a$cost - b$cost + if (delta != 0) delta * a$ly else 0
  data.frame(d_cost = d_cost, d_qaly = a$qaly - b$qaly, inmb = wtp * (a$qaly - b$qaly) - d_cost)
}

build_m6 <- function(cfg = M6) {
  dir.create(cfg$out_dir, showWarnings = FALSE, recursive = TRUE)
  tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); o <- inp$options
  # deterministic base case (nine cohorts, Day 70) and its Excel replica
  det <- run_inputs(inp); fd <- frontier(det)
  m6a_workbook(file.path(cfg$out_dir, "markov_workbook.xlsx"), inp$p, inp$cells, o, inp$u, inp$k, M6A)
  # probabilistic base case
  draws <- psa_draws(inp, cfg$draws, seed = cfg$seed)
  ps <- run_psa_m6(draws, cols = c("option", "cost", "qaly", "ly"))
  write.csv(ps, file.path(cfg$out_dir, "psa_draws.csv"), row.names = FALSE)
  P <- draw_table(draws); write.csv(P, file.path(cfg$out_dir, "psa_inputs.csv"), row.names = FALSE)
  ex <- expected(ps); fp <- frontier(ex)
  di <- combo_vs_sglt2(ps, cfg$wtp)
  ac <- ceac(ps, cfg$ks); write.csv(ac, file.path(cfg$out_dir, "ceac.csv"), row.names = FALSE)
  sw <- ac[ac$on_frontier, ]; switch_k <- sw$k[which(sw$option == COMBO)[1]]
  p_best <- function(k, opt = COMBO) ac$probability[ac$k == k & ac$option == opt]
  res <- data.frame(option = det$option, det_cost = det$cost, det_qaly = det$qaly, det_status = fd$status[match(det$option, fd$option)],
                    det_icer = fd$icer[match(det$option, fd$option)], exp_cost = ex$cost, exp_qaly = ex$qaly,
                    exp_status = fp$status[match(det$option, fp$option)], exp_icer = fp$icer[match(det$option, fp$option)],
                    p_best_50k = sapply(det$option, function(x) p_best(50000, x)), p_best_100k = sapply(det$option, function(x) p_best(100000, x)))
  write.csv(res, file.path(cfg$out_dir, "results.csv"), row.names = FALSE)
```

Two decisions shape the build:

- **Scenarios are run probabilistically** on the same 1,000 draws (discount rate 0% and 3%, a 20-year horizon), as CDA-AMC asks. The calibrated-shapes scenario changes the survival models themselves, so it is reported deterministically and labelled as such.
- **The threshold price uses the PSA directly.** A change of δ in Renavex's annual cost changes each draw's combination cost by δ × its discounted life-years. The expected incremental net benefit is therefore linear in δ, and the threshold is solved exactly without rerunning the model.

```r
  # one-way analysis and scenarios (scenarios probabilistic, on the same draws)
  ow <- one_way(inp, tr, cfg$wtp); ow$label <- inp$table$label[match(ow$name, inp$table$name)]; ow <- ow[order(-ow$swing), ]
  write.csv(ow, file.path(cfg$out_dir, "one_way.csv"), row.names = FALSE)
  scen <- function(lab, rate = 0.015, horizon = 35) { s <- run_psa_m6(draws, rate = rate, horizon = horizon); d <- combo_vs_sglt2(s, cfg$wtp)
    data.frame(scenario = lab, icer = mean(d$d_cost) / mean(d$d_qaly), inmb = mean(d$inmb), p_positive = mean(d$inmb > 0)) }
  sc <- rbind(data.frame(scenario = "reference case (probabilistic)", icer = mean(di$d_cost) / mean(di$d_qaly), inmb = mean(di$inmb), p_positive = mean(di$inmb > 0)),
              scen("discount rate 0%", rate = 0), scen("discount rate 3%", rate = 0.03), scen("time horizon 20 years", horizon = 20))
  cal <- inp; cal$p <- load_parameters("docs/m6_calibrated_parameters.csv"); dc <- decision(run_inputs(cal), cfg$wtp)
  sc <- rbind(sc, data.frame(scenario = "survival shapes calibrated to registry data (deterministic)", icer = dc[["icer"]], inmb = dc[["inmb"]], p_positive = NA))
  write.csv(sc, file.path(cfg$out_dir, "scenarios.csv"), row.names = FALSE)
  # threshold price: Renavex's extra annual cost at which the combination's expected incremental NMB is 0
  th <- do.call(rbind, lapply(c(50000, 100000), function(k) {
    a <- ps[ps$option == COMBO, ]; e0 <- mean(combo_vs_sglt2(ps, k)$inmb)
    delta_p <- e0 / mean(a$ly)                                                   # probabilistic: E[INMB] linear in delta
    dd <- uniroot(function(x) decision(run_inputs(set_input(inp, "c_renavex", x, tr)), k)[["inmb"]], c(1000, 30000), tol = 1e-8)$root
    data.frame(wtp = k, renavex_cost_point = inp$k[["renavex"]], threshold_probabilistic = inp$k[["renavex"]] + delta_p, threshold_deterministic = dd,
               price_probabilistic = cfg$list_price + delta_p, price_deterministic = cfg$list_price + dd - inp$k[["renavex"]])
  }))
  write.csv(th, file.path(cfg$out_dir, "threshold_price.csv"), row.names = FALSE)
  # value of information
  pf <- population_factor(); nb50 <- nb_matrix(ps, cfg$wtp)
  groups <- list("Renavex effects" = c("renavex_kf_hr", "renavex_death_hr"), "SGLT2 inhibitor effects" = c("sglt2_kf_hr", "sglt2_death_hr"),
                 "Utilities" = c("u_ckd", "u_kf"), "Costs" = c("c_base", "c_renavex", "c_dialysis"), "Baseline hazards" = c("kf_shape", "kf_scale", "death_rate"))
  voi <- data.frame(analysis = c("EVPI", paste("EVPPI:", names(groups))), per_person = c(evpi(nb50), sapply(groups, function(g) evppi(nb50, P[g]))))
  voi$population <- voi$per_person * pf
  evs <- do.call(rbind, lapply(c(100, 200, 400, 800, 1600, 3200), function(d) { e <- evsi_kf_trial(nb50, log(P$renavex_kf_hr), d)
    data.frame(events = d, evsi = e, population_evsi = e * pf, cost = VOI$study_fixed + VOI$study_per_event * d) }))
  evs$enbs <- evs$population_evsi - evs$cost
  write.csv(voi, file.path(cfg$out_dir, "voi.csv"), row.names = FALSE); write.csv(evs, file.path(cfg$out_dir, "evsi.csv"), row.names = FALSE)
```

---

## 80.3 Results (30 min)

```r
# Day 80: build the Module 6 capstone - the full reference-case cost-utility analysis.
source("r/capstone_m6.R")
t0 <- Sys.time(); out <- build_m6(); el <- as.numeric(Sys.time() - t0, units = "secs")
for (f in c("ce_plane", "ceac", "tornado")) invisible(file.copy(file.path(M6$out_dir, paste0(f, ".png")), sprintf("figures/day80_%s.png", f), overwrite = TRUE))
r <- out$results; v <- out$values
cat(sprintf("built in %.0f seconds (1,000 draws x 5 options, three probabilistic scenarios, VOI, 17 tests)\n\n", el))
cat(sprintf("%-38s%12s%9s%22s%10s%14s\n", "option", "E[cost]", "E[QALY]", "status", "ICER", "P(best) 50k"))
for (i in seq_len(nrow(r))) cat(sprintf("%-38s%12s%9.3f%22s%10s%14.3f\n", r$option[i], dollars(r$exp_cost[i]), r$exp_qaly[i], r$exp_status[i],
                                        ifelse(is.na(r$exp_icer[i]), "", dollars(r$exp_icer[i])), r$p_best_50k[i]))
cat(sprintf("\ncombination vs generic SGLT2 inhibitor: ICER %s (deterministic %s); INMB at $50,000 %s (%s to %s); P(INMB > 0) %s\n",
            v$exp_icer, v$det_icer, v$inmb, v$inmb_lo, v$inmb_hi, v$p_inmb))
cat(sprintf("frontier switches to the combination at %s per QALY; P(best) %s at $50,000, %s at $100,000\n", v$switch_k, v$p50, v$p100))
cat(sprintf("threshold price %s at $50,000, %s at $100,000 (course list price %s)\n", v$price50, v$price100, v$list_price))
cat(sprintf("EVPI %s per person, %s population; best new trial %s events, ENBS %s\n", v$evpi, v$evpi_pop, v$evsi_events, v$enbs))
cat("\nscenarios:\n"); print(format(out$scenarios, digits = 4), row.names = FALSE)
cat(sprintf("\nverification: %d of %d tests pass\nfiles: %s\n", sum(out$techver$pass), nrow(out$techver), paste(list.files(M6$out_dir), collapse = ", ")))
```

```text
built in 83 seconds (1,000 draws x 5 options, three probabilistic scenarios, VOI, 17 tests)

option                                     E[cost]  E[QALY]                status      ICER   P(best) 50k
standard care                              223,287    8.369             dominated                   0.000
SGLT2 inhibitor (generic)                  222,636    8.854              frontier                   0.060
SGLT2 inhibitor (brand)                    230,202    8.854             dominated                   0.000
Renavex                                    232,350    9.274  extendedly dominated                   0.014
Renavex + SGLT2 inhibitor (generic)        232,511    9.768              frontier    10,807         0.926

combination vs generic SGLT2 inhibitor: ICER $10,807 (deterministic $10,420); INMB at $50,000 $35,813 (-$9,881 to $83,556); P(INMB > 0) 0.94
frontier switches to the combination at $12,500 per QALY; P(best) 0.93 at $50,000, 0.97 at $100,000
threshold price $5,224 at $50,000, $8,827 at $100,000 (course list price $2,400)
EVPI $691 per person, $363 million population; best new trial 1,600 events, ENBS $116 million

scenarios:
                                                    scenario  icer  inmb
                              reference case (probabilistic) 10807 35813
                                            discount rate 0% 11602 44402
                                            discount rate 3% 10172 29212
                                       time horizon 20 years  5793 29479
 survival shapes calibrated to registry data (deterministic) 10554 35056
 p_positive
      0.940
      0.942
      0.937
      0.937
         NA

verification: 17 of 17 tests pass
files: MANIFEST.txt, ce_plane.png, ceac.csv, ceac.png, evsi.csv, inputs.csv, markov_workbook.xlsx, one_way.csv, psa_draws.csv, psa_inputs.csv, report.md, results.csv, scenarios.csv, techver.csv, threshold_price.csv, tornado.png, voi.csv
```

![Combination vs generic SGLT2 inhibitor: 1,000 draws](figures/day80_ce_plane.png)

![Acceptability curves and frontier](figures/day80_ceac.png)

The probabilistic reference case:

- **Frontier:** the generic SGLT2 inhibitor, then the combination with Renavex. Standard care and the brand SGLT2 inhibitor are dominated; Renavex alone is extendedly dominated.
- **The combination** costs $10,807 per QALY gained against the generic SGLT2 inhibitor ($10,420 deterministic). It is the best option in 93% of draws at $50,000 per QALY and 97% at $100,000. It becomes the choice from $12,500 per QALY.
- **Scenarios:** the conclusion holds in every one: 0% and 3% discounting, a 20-year horizon, and survival shapes calibrated to registry data.

![The six most influential inputs](figures/day80_tornado.png)

---

## 80.4 Price and confidence (25 min)

At $50,000 per QALY, Renavex could cost about $5,224 a year before the combination's expected net benefit reaches zero (course list price $2,400). The deterministic model gives $5,254; at $100,000 the threshold is $8,827.

**Try it (15 min).** A payer may want more than a positive expected value. Find the price at which the combination is the best option in at least 90%, 80% and 50% of draws.

<details><summary>Solution</summary>

```r
# Day 80 Try it: a payer wants more than the expected value - the price at which the combination is the best
# option in at least 90% (or 80%) of draws at $50,000 per QALY. Price changes move every Renavex option's cost by
# delta x its discounted life-years in each draw.
source("r/capstone_m6.R")
ps <- read.csv(file.path(M6$out_dir, "psa_draws.csv")); th <- read.csv(file.path(M6$out_dir, "threshold_price.csv"))
ren <- ps$option %in% c("Renavex", COMBO)
p_best <- function(delta) { q <- ps; q$cost[ren] <- q$cost[ren] + delta * q$ly[ren]
  nb <- nb_matrix(q, 50000); mean(colnames(nb)[apply(nb, 1, which.max)] == COMBO) }
for (target in c(0.9, 0.8, 0.5)) { dl <- uniroot(function(x) p_best(x) - target, c(-2000, 6000), tol = 1)$root
  cat(sprintf("P(combination best) >= %.0f%%: Renavex price up to about $%s a year\n", 100 * target, dollars(M6$list_price + dl))) }
cat(sprintf("expected net benefit zero (risk-neutral threshold): $%s a year\n", dollars(th$price_probabilistic[1])))
cat(sprintf("at the course list price ($%s): P(best) %.3f\n", dollars(M6$list_price), p_best(0)))
```

```text
P(combination best) >= 90%: Renavex price up to about $2,823 a year
P(combination best) >= 80%: Renavex price up to about $3,678 a year
P(combination best) >= 50%: Renavex price up to about $5,184 a year
expected net benefit zero (risk-neutral threshold): $5,224 a year
at the course list price ($2,400): P(best) 0.926
```

To be best in 90% of draws, Renavex could cost up to about $2,823 a year, barely above the list price. For 80% the limit is $3,678. The risk-neutral threshold of $5,224 leaves only about even odds (50% at $5,184).

Under CDA-AMC's framework the decision rests on expected values. Still, the gap between "cost-effective on average" and "cost-effective with high probability" is real money in a negotiation, and a payer facing an uncertain budget may ask about it. Report both.

</details>

---

## 80.5 Value of further research (20 min)

At $50,000 per QALY the expected value of perfect information is $691 per person, or $363 million for the two provinces over ten years (course population assumptions). Most of it ($298 million) concerns Renavex's own effects. A new trial with about 1,600 kidney-failure events would have an expected net benefit of $116 million after its cost.

That supports a recommendation to list the combination now, with a request for longer-term evidence on kidney failure. It does not support delaying the decision: the expected loss from deciding now is small compared with the benefit forgone by waiting.

---

## 80.6 Release checks (25 min)

```r
# Day 80: release checks for the Module 6 capstone.
source("r/capstone_m6.R")
out <- build_m6(); rep <- out$report; v <- out$values
checks <- list()
checks[["1. report filled; summary numbers match the result tables"]] <- !grepl("\\{[a-z_0-9]+\\}", rep) &&
  all(sapply(c(v$exp_icer, v$p50, v$price50, v$evpi, v$inmb, v$switch_k), function(x) grepl(x, rep, fixed = TRUE)))
x <- recalc_results(file.path(M6$out_dir, "markov_workbook.xlsx"))
d <- max(abs(as.numeric(x[2:6, 6]) - out$det$cost))
cat(sprintf("Excel workbook vs R deterministic results: largest cost difference $%.1e\n", d))
checks[["2. the Excel replica reproduces the deterministic results to the cent"]] <- d < 0.005
ac <- out$ac; vo <- out$voi
checks[["3. PSA: acceptability curves add to 1; 0 <= EVPPI <= EVPI; EVSI <= EVPPI"]] <- max(abs(tapply(ac$probability, ac$k, sum) - 1)) < 1e-12 &&
  all(vo$per_person >= 0 & vo$per_person <= vo$per_person[1] + 1e-6) && all(out$evsi$evsi <= vo$per_person[2] + 1e-6)
checks[["4. all TECH-VER black-box tests pass"]] <- all(out$techver$pass)
cs <- cheers_screen(strsplit(rep, "\n")[[1]])
checks[["5. CHEERS 2022: the keyword screen finds all 28 topics in the report"]] <- all(cs$mentioned)
tmp <- tempfile(); cfg <- M6; cfg$out_dir <- tmp
invisible(build_m6(cfg))
strip <- function(f) { m <- readLines(f); m[!grepl("xlsx$", m)] }
checks[["6. a rebuild in a new folder gives identical files (workbook: check 2)"]] <- identical(strip(file.path(M6$out_dir, "MANIFEST.txt")), strip(file.path(tmp, "MANIFEST.txt")))
for (n in names(checks)) cat(sprintf("%-80s %s\n", n, ifelse(checks[[n]], "PASS", "FAIL")))
if (!all(unlist(checks))) quit(status = 1)
```

```text
Excel workbook vs R deterministic results: largest cost difference $1.5e-09
1. report filled; summary numbers match the result tables                        PASS
2. the Excel replica reproduces the deterministic results to the cent            PASS
3. PSA: acceptability curves add to 1; 0 <= EVPPI <= EVPI; EVSI <= EVPPI         PASS
4. all TECH-VER black-box tests pass                                             PASS
5. CHEERS 2022: the keyword screen finds all 28 topics in the report             PASS
6. a rebuild in a new folder gives identical files (workbook: check 2)           PASS
```

Six checks, each of which could fail:

- the report's numbers come from the results;
- the Excel workbook, recalculated by LibreOffice, reproduces R to the cent;
- the probabilistic outputs obey their inequalities;
- the 17 verification tests pass;
- the keyword screen finds all 28 CHEERS 2022 topics;
- a rebuild in an empty folder gives identical files.

The screen only shows that each topic is *mentioned*. Whether it is *adequately* reported still needs a reader (Day 59).

---

## 80.7 Scenarios that compare unlike things (15 min)

**Bug of the day.** A scenario is run deterministically and compared with the probabilistic base case.

```r
# Day 80 bug of the day: a scenario run deterministically compared with the probabilistic base case. The
# apparent effect of the scenario mixes the scenario with the gap between deterministic and probabilistic results.
source("r/capstone_m6.R")
sc <- read.csv(file.path(M6$out_dir, "scenarios.csv"))
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
d0 <- decision(run_inputs(inp)); d3 <- decision(run_inputs(inp, rate = 0.03))
pb <- sc$icer[1]; p3 <- sc$icer[sc$scenario == "discount rate 3%"]
cat(sprintf("probabilistic base case $%s; probabilistic 3%% scenario $%s -> the scenario changes the ICER by %+.1f%%\n", dollars(pb), dollars(p3), 100 * (p3 / pb - 1)))
cat(sprintf("deterministic 3%% scenario $%s reported against the probabilistic base -> %+.1f%% (bug)\n", dollars(d3[["icer"]]), 100 * (d3[["icer"]] / pb - 1)))
cat(sprintf("deterministic base $%s vs deterministic 3%% $%s -> %+.1f%%\n", dollars(d0[["icer"]]), dollars(d3[["icer"]]), 100 * (d3[["icer"]] / d0[["icer"]] - 1)))
cat("Compare like with like: CDA-AMC asks for scenario analyses run probabilistically, as the base case is.\n")
```

```text
probabilistic base case $10,807; probabilistic 3% scenario $10,172 -> the scenario changes the ICER by -5.9%
deterministic 3% scenario $9,808 reported against the probabilistic base -> -9.2% (bug)
deterministic base $10,420 vs deterministic 3% $9,808 -> -5.9%
Compare like with like: CDA-AMC asks for scenario analyses run probabilistically, as the base case is.
```

Discounting at 3% lowers the ICER by 5.9%, whether both sides of the comparison are probabilistic or both deterministic. Mixing them reports a 9.2% change: the extra 3.3 percentage points are the gap between deterministic and probabilistic results (Day 72), wrongly credited to the discount rate. In a table of a dozen scenarios, such errors make small structural choices look important or important ones look small.

---

## 80.8 Truth check (20 min)

```r
# Day 80 truth check: the capstone's conclusions against the course world's truth.
source("r/capstone_m6.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
r <- run_inputs(t); f <- frontier(r); res <- read.csv(file.path(M6$out_dir, "results.csv")); ac <- read.csv(file.path(M6$out_dir, "ceac.csv"))
th <- read.csv(file.path(M6$out_dir, "threshold_price.csv")); ps <- read.csv(file.path(M6$out_dir, "psa_draws.csv"))
cat(sprintf("truth: frontier %s; combination's sequential ICER $%s (capstone probabilistic $%s)\n",
            paste(f$option[f$status == "frontier"], collapse = " > "), dollars(f$icer[f$option == COMBO]), dollars(res$exp_icer[res$option == COMBO])))
for (k in c(20000, 50000, 100000)) cat(sprintf("$%7s: true best %-36s capstone P(that option best) %.3f\n", dollars(k), r$option[which.max(k * r$qaly - r$cost)],
                                               ac$probability[ac$k == k & ac$option == r$option[which.max(k * r$qaly - r$cost)]]))
tp <- uniroot(function(x) decision(run_inputs(set_input(t, "c_renavex", x, tr)), 50000)[["inmb"]], c(1000, 40000), tol = 1e-6)$root
cat(sprintf("true threshold price at $50,000: about $%s a year (capstone $%s)\n", dollars(M6$list_price + tp - ti$k[["renavex"]]), dollars(th$price_probabilistic[1])))
d <- combo_vs_sglt2(ps, 50000); dt <- decision(r, 50000)
cat(sprintf("true incremental NMB at $50,000 $%s: percentile %.0f of the capstone's PSA\n", dollars(dt[["inmb"]]), 100 * mean(d$inmb < dt[["inmb"]])))
```

```text
truth: frontier standard care > SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic); combination's sequential ICER $8,186 (capstone probabilistic $10,807)
$ 20,000: true best Renavex + SGLT2 inhibitor (generic)  capstone P(that option best) 0.531
$ 50,000: true best Renavex + SGLT2 inhibitor (generic)  capstone P(that option best) 0.926
$100,000: true best Renavex + SGLT2 inhibitor (generic)  capstone P(that option best) 0.975
true threshold price at $50,000: about $5,636 a year (capstone $5,224)
true incremental NMB at $50,000 $40,338: percentile 57 of the capstone's PSA
```

The capstone's recommendation is the truly right one at every willingness to pay a Canadian payer would use. The truth's best option at $20,000, $50,000 and $100,000 is the combination; the capstone gives it a probability of 0.53, 0.93 and 0.97. The true incremental net benefit sits at the 57th percentile of the PSA.

The model is pessimistic in one respect: it puts the combination's ICER at $10,807 against a true $8,186, and the threshold price at $5,224 against a true $5,636. Day 70 traced most of that to the fitted kidney-failure and death curves. Two years of trial data could not pin them down, and the probabilistic analysis was honest about it.

---

## 80.9 SAS tables (20 min)

Every module capstone has a SAS version of its tables. Here SAS summarizes the PSA output: expected values with intervals, the probability each option is best, the combination's incremental net benefit, and the sampled inputs.

```text
python day80/build_sas_extract.py
```

```text
sas_extract/m6_psa_outputs.csv: 5,000 rows; sas_extract/m6_psa_inputs.csv: 1,000 rows
```

```sas
/* Day 80: the capstone's probabilistic results in SAS. Upload sas_extract/m6_psa_outputs.csv and
   sas_extract/m6_psa_inputs.csv to your corridor folder.
   1. Expected cost, QALYs and life-years by option, with 95% intervals across draws.
   2. Probability that each option has the highest net monetary benefit at $50,000 per QALY.
   3. Incremental NMB of the combination vs the generic SGLT2 inhibitor.
   4. Summary of the sampled inputs. */
%let path = /home/u00000000/corridor;
%let wtp = 50000;

data work.psa;
  infile "&path/m6_psa_outputs.csv" dsd firstobs=2 truncover;
  length option $40;
  input draw option $ cost qaly ly;
  nmb = &wtp * qaly - cost;
run;

proc means data=work.psa mean p2_5 p97_5 maxdec=3;
  class option;
  var cost qaly ly;
  title "Expected costs, QALYs and life-years by option (1,000 draws, 1.5%)";
run;

proc sql;
  create table work.best as
  select a.draw, a.option from work.psa as a
  where a.nmb = (select max(b.nmb) from work.psa as b where b.draw = a.draw);
  title "Probability of the highest NMB at $50,000 per QALY";
  select option, count(*) / 1000 as probability format=5.3 from work.best group by option;
quit;

proc sql;
  create table work.inmb as
  select c.draw, c.nmb - s.nmb as inmb
  from work.psa(where=(option = "Renavex + SGLT2 inhibitor (generic)")) as c,
       work.psa(where=(option = "SGLT2 inhibitor (generic)")) as s
  where c.draw = s.draw;
quit;

proc univariate data=work.inmb noprint;
  var inmb;
  output out=work.inmb_sum mean=mean p2_5=p2_5 p97_5=p97_5 pctlpts=50 pctlpre=p;
run;
proc print data=work.inmb_sum noobs; title "Incremental NMB: combination vs generic SGLT2 inhibitor"; run;

data work.inputs;
  infile "&path/m6_psa_inputs.csv" dsd firstobs=2 truncover;
  input draw renavex_kf_hr renavex_death_hr hr_after_kf u_ckd u_kf c_base c_renavex c_dialysis;
run;

proc means data=work.inputs mean std p2_5 p97_5 maxdec=4;
  var renavex_kf_hr renavex_death_hr hr_after_kf u_ckd u_kf c_base c_renavex c_dialysis;
  title "Sampled inputs";
run;
```

What SAS should print, computed in pandas from the same files:

```text
--- PROC MEANS
cost:
                                           mean        p2_5       p97_5
option                                                                 
Renavex                              232349.557  168721.954  306504.280
Renavex + SGLT2 inhibitor (generic)  232511.421  172440.359  307777.243
SGLT2 inhibitor (brand)              230202.430  166663.483  312638.408
SGLT2 inhibitor (generic)            222635.743  159753.044  304829.936
standard care                        223286.781  160065.541  301414.722
qaly:
                                      mean   p2_5   p97_5
option                                                   
Renavex                              9.274  8.297  10.332
Renavex + SGLT2 inhibitor (generic)  9.768  8.695  10.819
SGLT2 inhibitor (brand)              8.854  7.800   9.944
SGLT2 inhibitor (generic)            8.854  7.800   9.944
standard care                        8.369  7.406   9.364
ly:
                                       mean    p2_5   p97_5
option                                                     
Renavex                              12.111  10.721  13.529
Renavex + SGLT2 inhibitor (generic)  12.680  11.234  14.182
SGLT2 inhibitor (brand)              11.641  10.236  13.170
SGLT2 inhibitor (generic)            11.641  10.236  13.170
standard care                        11.078   9.741  12.533
--- PROC SQL: probability of the highest NMB
option
Renavex + SGLT2 inhibitor (generic)    0.926
SGLT2 inhibitor (generic)              0.060
Renavex                                0.014
--- PROC UNIVARIATE: mean 35,813; P2.5 -9,881; median 36,062; P97.5 83,556
--- PROC MEANS: inputs
                        mean        std
renavex_kf_hr         0.7287     0.0888
renavex_death_hr      0.8785     0.1417
hr_after_kf           2.9252     0.6739
u_ckd                 0.8133     0.0027
u_kf                  0.5933     0.0244
c_base             3524.3943   166.2613
c_renavex          2003.1347   207.7400
c_dialysis        63259.1155  1561.3253
```

---

## 80.10 The report (35 min)

```markdown
# Renavex added to a generic SGLT2 inhibitor for chronic kidney disease in type 2 diabetes: a cost-utility analysis in the CDA-AMC reference case

*Course exercise (Module 6 capstone). Renavex, its trial, the registry and every input are invented; no part of this document is a real submission.*

## Summary

**Question.** Is Renavex, alone or with a generic SGLT2 inhibitor, cost-effective for adults with CKD (eGFR 25-60) and type 2 diabetes, from the perspective of the publicly funded health care payer in Ontario and Quebec?

**Methods.** Cohort state-transition model (CKD, kidney failure, dead), monthly cycles, 35-year (lifetime) horizon, 1.5% discounting, five options. Transitions from survival models fitted to the Renavex trial; utilities from the trial's EQ-5D-5L (Canadian value set); costs in 2025 Canadian dollars. Probabilistic base case (1,000 draws), one-way and scenario analyses, threshold price, value of information.

**Results.** The efficiency frontier is SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic). Renavex with the generic SGLT2 inhibitor costs $10,807 per QALY gained compared with the generic SGLT2 inhibitor alone (incremental cost $9,876, incremental QALYs 0.914); it has the highest expected net benefit from $12,500 per QALY, with a probability of 0.93 of being the best option at $50,000 per QALY and 0.97 at $100,000. Results depend mostly on Renavex's effect on kidney failure. At $50,000 per QALY, Renavex's price could rise to about $5,224 a year (course list price $2,400). The expected value of perfect information is $691 per person ($363 million for the two provinces).

**Conclusion.** At commonly used reference values, Renavex is cost-effective as an add-on to a generic SGLT2 inhibitor, not instead of one.

## 1. Background and objectives

Renavex is a (fictional) drug that slows progression to kidney failure in people with CKD and type 2 diabetes. A randomized trial of 3,000 patients followed for up to three years showed fewer kidney failures on Renavex (hazard ratio 0.72). Public drug plans in Ontario and Quebec need to know whether its benefits justify its cost, compared with care they already fund. The objective is to estimate its cost-effectiveness in the CDA-AMC reference case.

## 2. Decision problem

- **Population and setting:** adults like the trial's patients (mean age 66, eGFR 25-60) covered by the Ontario Drug Benefit and the RAMQ public plan (Quebec).
- **Comparators:** standard care; a generic SGLT2 inhibitor; a brand SGLT2 inhibitor; Renavex; Renavex with the generic SGLT2 inhibitor.
- **Perspective:** publicly funded health care payer. **Time horizon:** 35 years (lifetime). **Discount rate:** 1.5% a year for costs and outcomes.
- **Outcomes:** quality-adjusted life-years (QALYs) and life-years. Utilities by health state from the trial's EQ-5D-5L, valued with the Canadian value set (preference weights of the general population).
- **Costs:** unit costs from the trial's cost records (care, Renavex, dialysis), in 2025 Canadian dollars (CAD); SGLT2 inhibitor prices as course inputs.

## 3. Model

A cohort state-transition model with three states and monthly cycles, with half-cycle correction. Monthly transition probabilities come from the fitted cumulative hazards: Weibull for kidney failure; Gompertz for death before kidney failure, with its shape anchored to an external age gradient for extrapolation; a hazard ratio for death after kidney failure. Competing exits from CKD are converted together. The trial's patients are represented by nine cohorts (age band x eGFR band) weighted by their share of the trial. The model was chosen over a partitioned survival model because it keeps the structural link between kidney failure and survival (Days 61, 69); a version calibrated to registry data is a scenario. The model is available as R code and an unlocked Excel workbook (`markov_workbook.xlsx`) that reproduces the deterministic results to the cent.

## 4. Analysis plan, engagement, heterogeneity and distributional effects

No health economic analysis plan was registered (course exercise). No patients or members of the public were engaged in the design. Heterogeneity by age and eGFR is reported separately (Day 75: the combination's net benefit is positive in all nine cohorts, largest for patients under 60). Distributional effects (equity by income quintile or region) were not analysed.

## 5. Inputs

| Input | Distribution | Point | 95% interval | Source |
|---|---|---|---|---|
| Renavex HR, kidney failure | lognormal | 0.724 | 0.569 to 0.922 | trial, Weibull model (SE of the log HR) |
| Renavex HR, death | lognormal | 0.869 | 0.642 to 1.176 | trial, Gompertz model (SE of the log HR) |
| Weibull shape, kidney failure | lognormal | 1.134 | 1.013 to 1.271 | trial, Weibull model (SE of the log shape) |
| HR for death after kidney failure | lognormal | 2.847 | 1.830 to 4.429 | trial, Cox model with KF as a time-varying covariate |
| Utility, CKD | beta | 0.813 | 0.808 to 0.819 | trial visits, SE clustered by patient |
| Utility, kidney failure | beta | 0.594 | 0.546 to 0.641 | trial visits, SE clustered by patient |
| Annual cost, any patient | gamma | $3,525 | $3,208 to $3,858 | trial cost regression, SE clustered by patient |
| Extra annual cost, Renavex | gamma | $1,996 | $1,601 to $2,435 | trial cost regression, SE clustered by patient |
| Extra annual cost, kidney failure | gamma | $63,207 | $60,107 to $66,384 | trial cost regression, SE clustered by patient |
| SGLT2 inhibitor HR, kidney failure | lognormal | 0.850 | 0.751 to 0.962 | course input (data/psa_inputs.csv), 95% interval |
| SGLT2 inhibitor HR, death | lognormal | 0.920 | 0.821 to 1.031 | course input (data/psa_inputs.csv), 95% interval |

Survival model coefficients are drawn from multivariate normal distributions with their estimated covariances; cohort weights from a Dirichlet distribution. Utilities and costs have standard errors clustered by patient.

## 6. Results

### 6.1 Probabilistic base case (reference case)

| Option | Expected cost | Expected QALYs | Status | Sequential ICER | P(best) at $50,000 |
|---|---|---|---|---|---|
| standard care | $223,287 | 8.369 | dominated |  | 0.00 |
| SGLT2 inhibitor (generic) | $222,636 | 8.854 | frontier |  | 0.06 |
| SGLT2 inhibitor (brand) | $230,202 | 8.854 | dominated |  | 0.00 |
| Renavex | $232,350 | 9.274 | extendedly dominated |  | 0.01 |
| Renavex + SGLT2 inhibitor (generic) | $232,511 | 9.768 | frontier | $10,807 | 0.93 |

Combination vs generic SGLT2 inhibitor: incremental net monetary benefit at $50,000 per QALY of $35,813 (95% interval -$9,881 to $83,556); probability positive 0.94.

![Cost-effectiveness plane](ce_plane.png)

### 6.2 Deterministic results

| Option | Cost | QALYs | Status | Sequential ICER |
|---|---|---|---|---|
| standard care | $221,685 | 8.382 | dominated |  |
| SGLT2 inhibitor (generic) | $221,185 | 8.876 | frontier |  |
| SGLT2 inhibitor (brand) | $228,764 | 8.876 | dominated |  |
| Renavex | $230,396 | 9.289 | extendedly dominated |  |
| Renavex + SGLT2 inhibitor (generic) | $230,729 | 9.791 | frontier | $10,420 |

The deterministic frontier is SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic); the combination's sequential ICER is $10,420.

### 6.3 Acceptability curves

![Acceptability curves and frontier](ceac.png)

The option with the highest expected net benefit switches from the generic SGLT2 inhibitor to the combination at $12,500 per QALY.

### 6.4 One-way and scenario analyses

The most sensitive input is Renavex HR, kidney failure: across its 95% interval the incremental NMB ranges from -$8,585 to $76,471.

| Input | INMB at low end | INMB at high end |
|---|---|---|
| Renavex HR, kidney failure | $76,471 | -$8,585 |
| Renavex HR, death | $40,222 | $27,345 |
| Extra annual cost, Renavex | $41,268 | $30,684 |
| HR for death after kidney failure | $38,914 | $34,208 |
| SGLT2 inhibitor HR, death | $38,271 | $34,282 |
| SGLT2 inhibitor HR, kidney failure | $34,839 | $37,372 |

![Tornado](tornado.png)

| Scenario | ICER | Incremental NMB at $50,000 | P(INMB > 0) |
|---|---|---|---|
| reference case (probabilistic) | $10,807 | $35,813 | 0.94 |
| discount rate 0% | $11,602 | $44,402 | 0.94 |
| discount rate 3% | $10,172 | $29,212 | 0.94 |
| time horizon 20 years | $5,793 | $29,479 | 0.94 |
| survival shapes calibrated to registry data (deterministic) | $10,554 | $35,056 | - |

### 6.5 Threshold price

Renavex's annual price at which the combination's expected incremental net benefit is zero: $5,224 at $50,000 per QALY ($5,254 deterministic) and $8,827 at $100,000 (course list price $2,400).

### 6.6 Value of information

| Analysis | Per person | Population |
|---|---|---|
| EVPI | $691 | $363 million |
| EVPPI: Renavex effects | $568 | $298 million |
| EVPPI: SGLT2 inhibitor effects | $94 | $49 million |
| EVPPI: Utilities | $0 | $0 million |
| EVPPI: Costs | $0 | $0 million |
| EVPPI: Baseline hazards | $22 | $12 million |

Population of 525,262 people (Ontario and Quebec public plans, 10-year decision, 1.5%). A new trial of Renavex's effect on kidney failure would have its highest expected net benefit of sampling at about 1,600 kidney-failure events ($116 million after a study cost of $85 million).

## 7. Validation

17 of 17 black-box verification tests pass (TECH-VER domains); the Excel replica matches R to the cent; the microsimulation and cohort versions agree within Monte Carlo error; the structure was compared with partitioned survival models, and the extrapolation with registry data. Face validity with clinical experts and predictive validation have not been done.

## 8. Discussion and limitations

The combination is the preferred option at willingness-to-pay values used in Canadian HTA, with a decision that is secure at $50,000 per QALY and uncertain near $12,500. Limitations: the trial is short (up to three years) and long-term survival is extrapolated; the trial's utilities are above external values for people with kidney failure (Day 71); nine cohorts approximate the trial population; uptake, adherence and implementation are assumed perfect; equity effects were not assessed. The findings apply to adults like the trial's patients in Ontario and Quebec public plans.

## 9. Funding and conflicts of interest

No funding; course exercise. The author declares no competing interests.
```

> **Why it matters at work:** this is the shape of the economic section of a CDA-AMC or INESSS submission, and of the technical report a consultancy delivers with its model. Hiring managers for HEOR and pharmacoeconomics roles in Toronto and Montreal ask candidates to walk through exactly this: the structure, the frontier, the PSA, the threshold price and what further research would be worth. A clean, reproducible example is the strongest portfolio piece.
>
> **Where you'll meet this:** CDA-AMC Guidelines for the Economic Evaluation of Health Technologies (4th edition) and its economic requirements checklist; INESSS's guidelines for economic evaluation (2025); CHEERS 2022

---

## 80.11 Check it in Python, save your work (20 min)

```python
"""Day 80: EVPI, P(best) and the probabilistic threshold price recomputed from the capstone's draws."""

import pandas as pd

d = "capstone/m6_output/"
ps = pd.read_csv(d + "psa_draws.csv")
voi = pd.read_csv(d + "voi.csv")
th = pd.read_csv(d + "threshold_price.csv")
w = ps.pivot(index="draw", columns="option", values=["cost", "qaly", "ly"])
nb = 50000 * w["qaly"] - w["cost"]
print(f"EVPI {nb.max(axis=1).mean() - nb.mean().max():,.2f} (R {voi.per_person.iloc[0]:,.2f})")
print(f"P(combination best) {(nb.idxmax(axis=1) == 'Renavex + SGLT2 inhibitor (generic)').mean():.3f}")
c, s = "Renavex + SGLT2 inhibitor (generic)", "SGLT2 inhibitor (generic)"
inmb = (nb[c] - nb[s]).mean()
delta = inmb / w["ly"][c].mean()
print(f"probabilistic threshold price {2400 + delta:,.2f} (R {th.price_probabilistic.iloc[0]:,.2f})")
```

```text
EVPI 691.16 (R 691.16)
P(combination best) 0.926
probabilistic threshold price 5,224.30 (R 5,224.30)
```

```text
Rscript day80/release_checks.R
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 80: Module 6 capstone - reference-case CUA with PSA, Excel replica, threshold price, VOI and verification"
```

### Day 80 checklist

- [ ] I assemble a reference-case cost-utility analysis from tested components with one command
- [ ] I report probabilistic results first, with the frontier, acceptability curves and the probability of each option being best
- [ ] I run scenarios the same way as the base case, and compare like with like
- [ ] I give a threshold price, and the price needed for a stated confidence
- [ ] I check the release automatically, including an Excel replica, verification tests and the CHEERS topics

## Bloc français (30 min)

**Thème : la présentation de l'évaluation économique.**

> Dans le cas de référence probabiliste, la combinaison de Renavex et d'un inhibiteur du SGLT2 générique coûte 10 807 $ par AVAQ gagnée par rapport à l'inhibiteur du SGLT2 seul. À 50 000 $ par AVAQ, elle est la meilleure option dans 93 % des simulations. Le prix de Renavex pourrait atteindre environ 5 224 $ par année avant que le bénéfice net attendu ne devienne nul. Nous recommandons l'inscription, avec une demande de données à plus long terme sur l'insuffisance rénale.

| Français | English |
|---|---|
| le cas de référence | the reference case |
| l'analyse coût-utilité | cost-utility analysis |
| le prix seuil | the threshold price |
| l'inscription (sur la liste) | listing |
| la demande de données supplémentaires | the request for further evidence |
| le classeur déverrouillé | the unlocked workbook |
| le bénéfice net attendu | the expected net benefit |
| la négociation de prix | price negotiation |
| le rapport technique | the technical report |
| la reproductibilité | reproducibility |
| la vérification avant diffusion | the release check |
| la liste de contrôle CHEERS | the CHEERS checklist |

**Exercices**

1. Translate: "Scenario analyses must be run the same way as the base case."
2. Translate: « Pour être la meilleure option dans 90 % des simulations, le prix ne devrait pas dépasser environ 2 823 $. »
3. In four French sentences, present the capstone's recommendation to an INESSS committee.

<details><summary>Réponses</summary>

1. *Les analyses de scénarios doivent être faites de la même façon que le cas de référence.*
2. "To be the best option in 90% of simulations, the price should not exceed about $2,823."
3. Example: *Nous avons comparé cinq options pour les adultes atteints d'IRC et de diabète de type 2. La combinaison de Renavex et d'un inhibiteur du SGLT2 générique coûte environ 10 800 $ par AVAQ gagnée par rapport à l'inhibiteur seul. Elle est la meilleure option dans 93 % des simulations à 50 000 $ par AVAQ, et le résultat tient dans tous les scénarios. Nous recommandons l'inscription de Renavex en association, avec une demande de données à plus long terme sur l'insuffisance rénale.*

</details>
