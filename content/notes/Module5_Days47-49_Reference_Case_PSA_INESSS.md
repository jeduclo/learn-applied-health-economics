# DAY 47 — The CDA-AMC Reference Case I: Perspective, Comparators, Horizon

Every economic evaluation submitted to Canada's Drug Agency (CDA-AMC) is judged against a **reference case**: the set of methods in the *Guidelines for the Economic Evaluation of Health Technologies: Canada* (4th edition, 2017) that every analysis should use, so that different drugs and decisions can be compared. Today you read a sponsor's submission the way a CDA-AMC reviewer does. You list where it departs from the reference case, reproduce its base case, correct one choice at a time, and report a stepped reanalysis. The sponsor says Renavex is dominant. By the end of the day the reference case says something quite different.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 47.1 The reference case |
| 0:30 – 1:00 | 47.2 Audit the submission |
| 1:00 – 1:20 | 47.3 Reproduce the sponsor's base case |
| 1:20 – 1:35 | Break |
| 1:35 – 2:10 | 47.4 Perspective |
| 2:10 – 2:35 | 47.5 Is 35 years a lifetime? |
| 2:35 – 2:50 | Break |
| 2:50 – 3:20 | 47.6 Stratified analysis |
| 3:20 – 3:45 | 47.7 Truth check |
| 3:45 – 4:05 | 47.8 Lost earnings for retirees |
| 4:05 – 4:40 | 47.9 Mini-project: the stepped reanalysis |
| 4:40 – 4:50 | 47.10 Check it in Python |
| 4:50 – 5:00 | 47.11 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 47.1 The reference case (30 min)

The 4th edition of the guidelines (March 2017) is still CDA-AMC's economic guidance. Its clinical companion, a first *Methods Guide for Health Technology Assessment*, went through public consultation in late 2024 and early 2025. The guidelines define three kinds of analysis:

- **Reference case:** the recommended methods, used in every evaluation.
- **Non-reference case:** different *methods* (another perspective, another discount rate), reported beside the reference case with the effect of the departure stated.
- **Scenario analysis:** different *assumptions* within either case (for example, how long a treatment effect lasts), to explore structural uncertainty. One complete analysis is run per scenario.

The reference case, element by element:

| Element | Reference case | Course day |
|---|---|---|
| Type of evaluation | Cost-utility analysis | 41 |
| Target population | Specified by the decision problem; stratified analysis when costs or outcomes differ by subgroup | 47 |
| Comparators | Current care in Canada; there may be more than one | 44 |
| Perspective | The publicly funded health care payer | 47 |
| Time horizon | Long enough to capture all relevant differences in costs and outcomes | 42, 46, 47 |
| Discounting | 1.5% a year for costs and outcomes; 0% and 3% as non-reference analyses | 46 |
| Outcomes | QALYs; preferences of the general Canadian population, from a generic indirect instrument (EQ-5D, HUI, SF-6D) | 17, 42 |
| Uncertainty | Probabilistic: expected costs and QALYs from a Monte Carlo simulation; acceptability curves and frontier; value of information when more research is an option | 48, 77–78 |
| Several options | Sequential analysis excluding dominated options | 44 |
| Reporting | Tables and figures; quality assurance; the model available to reviewers | 48 |

---

## 47.2 Audit the submission (30 min)

The course sponsor's submission is summarized in `data/sponsor_submission.csv`.

```r
# Day 47.2: the sponsor's choices against the CDA-AMC reference case (Guidelines for the Economic
# Evaluation of Health Technologies: Canada, 4th edition, 2017).
options(width = 140)
sub <- read.csv("data/sponsor_submission.csv")
ref <- data.frame(
  item = c("comparators", "time_horizon_years", "discount_rate", "perspective", "analysis", "population"),
  reference_case = c("current care in Canada; all relevant comparators (here: SGLT2 inhibitors, the combination)",
                     "long enough to capture all relevant differences (lifetime here)",
                     "0.015 for costs and outcomes; 0 and 0.03 as non-reference analyses",
                     "publicly funded health care payer",
                     "probabilistic (expected costs and QALYs from a Monte Carlo simulation)",
                     "the target population; stratified results where subgroups differ"))
audit <- merge(sub, ref, by = "item", sort = FALSE)
audit$deviation <- c(TRUE, TRUE, FALSE, TRUE, TRUE, NA)[match(audit$item, ref$item)]
for (i in seq_len(nrow(audit)))
  cat(sprintf("%-20s sponsor: %-20s reference case: %s\n%20s %s\n", audit$item[i], audit$sponsor_choice[i],
              audit$reference_case[i], "", ifelse(is.na(audit$deviation[i]), "-> check for subgroups (47.6)",
                                                  ifelse(audit$deviation[i], "-> DEVIATION", "-> consistent"))))
cat(sprintf("\n%d of 6 choices deviate from the reference case; one needs a check.\n", sum(audit$deviation, na.rm = TRUE)))
```

```text
comparators          sponsor: standard care        reference case: current care in Canada; all relevant comparators (here: SGLT2 inhibitors, the combination)
                     -> DEVIATION
time_horizon_years   sponsor: 10                   reference case: long enough to capture all relevant differences (lifetime here)
                     -> DEVIATION
discount_rate        sponsor: 0.015                reference case: 0.015 for costs and outcomes; 0 and 0.03 as non-reference analyses
                     -> consistent
perspective          sponsor: societal             reference case: publicly funded health care payer
                     -> DEVIATION
analysis             sponsor: deterministic        reference case: probabilistic (expected costs and QALYs from a Monte Carlo simulation)
                     -> DEVIATION
population           sponsor: all trial patients   reference case: the target population; stratified results where subgroups differ
                     -> check for subgroups (47.6)

4 of 6 choices deviate from the reference case; one needs a check.
```

Four of the six choices depart from the reference case:

- **Comparator:** standard care only, although SGLT2 inhibitors are current care.
- **Horizon:** 10 years.
- **Perspective:** societal.
- **Analysis:** deterministic.

The population needs a check: Renavex's benefit could differ by kidney function or age. Each departure is defensible only if it is reported beside the reference case, not instead of it.

---

## 47.3 Reproduce the sponsor's base case (20 min)

A reviewer always starts by reproducing the sponsor's own result. If you cannot, nothing that follows is credible.

```r
# All options under one set of inputs. `extra` = annual costs outside the payer's budget to add (per year
# alive without KF and per year on dialysis; Day 47); drug_after_kf = FALSE stops Renavex at kidney failure.
evaluate_options <- function(tr, p, options, u, k, horizon = HORIZON, rate = 0.015, extra = c(ckd = 0, dialysis = 0),
                             drug_after_kf = TRUE, ages = FALSE, rows = NULL) {
  d <- if (is.null(rows)) tr else tr[rows, ]
  cache <- list()
  out <- lapply(seq_len(nrow(options)), function(i) {
    o <- options[i, ]
    key <- paste(o$renavex, o$kf_hr, o$death_hr)        # options that differ only in cost share a model run
    if (is.null(cache[[key]]))
      cache[[key]] <<- occupancy_matrix(p, everyone(d, p, o$renavex), kf_mult = o$kf_hr, death_mult = o$death_hr,
                                        horizon = horizon, rate = rate, ages = if (ages) d$age else NULL)
    s <- cache[[key]]
    drug_years <- if (drug_after_kf) s[["ly"]] else s[["ly_no_kf"]]
    cost <- (k[["base"]] + o$annual_cost) * s[["ly"]] + o$renavex * k[["renavex"]] * drug_years +
      k[["dialysis"]] * s[["ly_kf"]] + extra[["ckd"]] * s[["ly_no_kf"]] + extra[["dialysis"]] * s[["ly_kf"]]
    data.frame(option = o$option, t(s), qaly = u[["no_kf"]] * s[["ly_no_kf"]] + u[["kf"]] * s[["ly_kf"]], cost = cost)
  })
  do.call(rbind, out)
}
```

```r
# Day 47.3: reproduce the sponsor's base case before changing anything: Renavex vs standard care,
# 10 years, 1.5%, societal perspective (the sponsor's costs, including $15,000 of lost earnings per
# year on dialysis for every patient), deterministic.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
o <- read_options()
o <- o[o$option %in% c("standard care", "Renavex"), ]
r <- evaluate_options(tr, fit_lifetime(tr), o, state_utilities(v), state_costs(v), horizon = 10, rate = 0.015,
                      extra = perspective_extra("societal"))
d <- r[2, -1] - r[1, -1]
cat(sprintf("%-16s%12s%10s\n", "", "cost", "QALYs"))
for (i in 1:2) cat(sprintf("%-16s%12s%10.3f\n", r$option[i], dollars(r$cost[i]), r$qaly[i]))
cat(sprintf("%-16s%12s%10.3f   %s\n", "increment", dollars(d$cost), d$qaly, quadrant(d$cost, d$qaly)))
cat("\nThe sponsor's conclusion: 'Renavex is dominant: it improves health and saves money.'\n")
```

```text
                        cost     QALYs
standard care        160,089     5.834
Renavex              150,698     6.095
increment             -9,391     0.261   SE: dominant (more health, less cost)

The sponsor's conclusion: 'Renavex is dominant: it improves health and saves money.'
```

Over 10 years, from a societal perspective, Renavex gains 0.26 QALYs and saves $9,391 per patient: dominant, as the sponsor says. The choices behind that result are the ones flagged in 47.2.

---

## 47.4 Perspective (35 min)

The perspective decides whose costs count. The reference case counts the publicly funded health care payer's costs: drugs, physicians, hospitals and dialysis. Broader perspectives add costs that fall elsewhere:

- **Quebec's health and social services system (Day 49):** home support and transport to dialysis.
- **Patients and families:** travel, parking, time and caregiving.
- **Society:** production lost when people cannot work.

```r
# Annual costs outside the payer's budget that a perspective adds (data/perspective_costs.csv).
perspective_extra <- function(perspective, pc = read.csv("data/perspective_costs.csv")) {
  keep <- switch(perspective, payer = character(0), ssss = "health and social services",
                 societal = c("health and social services", "societal"))
  pc <- pc[pc$perspective %in% keep, ]
  c(ckd = sum(pc$annual_cost[pc$per_year_of == "ckd"]), dialysis = sum(pc$annual_cost[pc$per_year_of == "dialysis"]))
}
```

```r
# Day 47.4: perspective decides which costs count. Renavex + SGLT2 inhibitor vs the generic SGLT2
# inhibitor (the frontier step), lifetime, 1.5%.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
o <- read_options()
o <- o[o$option %in% c("SGLT2 inhibitor (generic)", "Renavex + SGLT2 inhibitor (generic)"), ]
pc <- read.csv("data/perspective_costs.csv")
print(pc, row.names = FALSE)
cat("\n")
labels <- c(payer = "publicly funded health care payer (reference case)", ssss = "+ health and social services",
            societal = "+ patients, caregivers, lost earnings (societal)")
for (pp in names(labels)) {
  r <- evaluate_options(tr, p, o, state_utilities(v), state_costs(v), extra = perspective_extra(pp, pc))
  d <- r[2, -1] - r[1, -1]
  cat(sprintf("%-52s inc. cost %8s  inc. QALYs %.3f  ICER %8s\n", labels[[pp]], dollars(d$cost), d$qaly,
              ifelse(d$cost < 0, "dominant", dollars(icer(d$cost, d$qaly)))))
}
cat("\nEvery cost added outside the payer's budget is a cost of dialysis, so each broader perspective\n")
cat("credits Renavex with more savings. The reference case counts only the payer's costs; broader\n")
cat("perspectives are reported separately (non-reference case).\n")
```

```text
                                   item per_year_of                perspective
 home support and transport to dialysis    dialysis health and social services
                home and community care         ckd health and social services
       patient travel, parking and time    dialysis                   societal
 caregiver time (6 hours a week at $25)    dialysis                   societal
        lost earnings (sponsor's value)    dialysis                   societal
 annual_cost
        4800
         250
        3500
        7800
       15000

publicly funded health care payer (reference case)   inc. cost    9,020  inc. QALYs 0.907  ICER    9,940
+ health and social services                         inc. cost    7,804  inc. QALYs 0.907  ICER    8,600
+ patients, caregivers, lost earnings (societal)     inc. cost     -713  inc. QALYs 0.907  ICER dominant

Every cost added outside the payer's budget is a cost of dialysis, so each broader perspective
credits Renavex with more savings. The reference case counts only the payer's costs; broader
perspectives are reported separately (non-reference case).
```

All the added costs are costs of dialysis, so every broader perspective credits Renavex with more savings. The societal perspective turns the combination from $9,940 per QALY (payer) into a dominant option. That is why the reference case fixes the perspective: otherwise every sponsor would choose the one that suits it. A societal analysis is still useful information, reported as a non-reference case with its costs listed.

---

## 47.5 Is 35 years a lifetime? (25 min)

Days 42–46 used a 35-year horizon because the average patient is 66. But the trial enrolled patients aged 40 to 85, and the reference case asks for a horizon long enough to capture *all* relevant differences.

```r
# Day 47.5: is 35 years a lifetime? Patients are 40-85 at randomization, so the youngest are only 75 at
# 35 years. Check who is still alive at the horizon and whether a longer horizon changes the answer.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
for (band in list(c(40, 54), c(55, 69), c(70, 85))) {
  rows <- tr$age >= band[1] & tr$age <= band[2]
  o <- occupancy(p, everyone(tr[rows, ], p, 0), horizon = 35)
  cat(sprintf("age %d-%d (n %4d): alive at 35 years on standard care %5.1f%%\n", band[1], band[2], sum(rows),
              100 * (tail(o$p0, 1) + tail(o$p1, 1))))
}
cat("\nReference case (1.5%) by horizon: combination vs generic SGLT2 inhibitor\n")
for (h in c(35, 45, 60)) {
  f <- frontier(evaluate_options(tr, p, read_options(), state_utilities(v), state_costs(v), horizon = h))
  b <- f[f$option == "Renavex + SGLT2 inhibitor (generic)", ]
  cat(sprintf("  %d years: QALYs %.3f, ICER %s\n", h, b$qaly, dollars(b$icer)))
}
cat("\n35 years leaves 5% of the youngest patients (40-54) alive but moves the ICER by under 3%: long enough\n")
cat("for this decision, and the check belongs in the report.\n")
```

```text
age 40-54 (n  324): alive at 35 years on standard care   5.4%
age 55-69 (n 1673): alive at 35 years on standard care   0.4%
age 70-85 (n 1003): alive at 35 years on standard care   0.0%

Reference case (1.5%) by horizon: combination vs generic SGLT2 inhibitor
  35 years: QALYs 9.802, ICER 9,940
  45 years: QALYs 9.837, ICER 10,187
  60 years: QALYs 9.838, ICER 10,194

35 years leaves 5% of the youngest patients (40-54) alive but moves the ICER by under 3%: long enough
for this decision, and the check belongs in the report.
```

At 35 years, 5% of patients who started at 40–54 are still alive. Extending to 60 years captures them and raises the combination's ICER from $9,940 to $10,194 (2.6%), which changes nothing. Keeping 35 years is defensible because the check was done. A report should say so in one sentence: "a 60-year horizon changed the ICER by less than 3%". Choosing a lifetime horizon from the *mean* age is a common shortcut that this check guards against.

---

## 47.6 Stratified analysis (30 min)

The reference case asks for results by subgroup when there are reasons to expect costs or outcomes to differ. Kidney failure risk depends on eGFR, and mortality depends on age.

```r
# Day 47.6: stratified analysis. The reference case asks for results by subgroup when costs or outcomes
# are expected to differ. Kidney failure risk depends strongly on baseline eGFR, and age drives mortality.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
groups <- list("eGFR < 40" = tr$egfr < 40, "eGFR >= 40" = tr$egfr >= 40, "age < 65" = tr$age < 65, "age >= 65" = tr$age >= 65)
cat(sprintf("%-12s%6s%40s%14s%16s\n", "subgroup", "n", "best at $50,000 per QALY", "combo ICER", "combo QALY gain"))
rows <- lapply(names(groups), function(g) {
  f <- frontier(evaluate_options(tr, p, read_options(), state_utilities(v), state_costs(v), rows = groups[[g]]))
  b <- f[f$option == "Renavex + SGLT2 inhibitor (generic)", ]
  s <- f[f$option == "SGLT2 inhibitor (generic)", ]
  cat(sprintf("%-12s%6d%40s%14s%16.3f\n", g, sum(groups[[g]]), best_option(f, 50000),
              ifelse(is.na(b$icer), b$status, dollars(b$icer)), b$qaly - s$qaly))
  data.frame(subgroup = g, n = sum(groups[[g]]), best_at_50k = best_option(f, 50000), icer = round(b$icer))
})
write.csv(do.call(rbind, rows), "docs/m5_subgroups.csv", row.names = FALSE)
```

```text
subgroup         n                best at $50,000 per QALY    combo ICER combo QALY gain
eGFR < 40     1280     Renavex + SGLT2 inhibitor (generic)         9,427           0.887
eGFR >= 40    1720     Renavex + SGLT2 inhibitor (generic)        10,307           0.923
age < 65      1352     Renavex + SGLT2 inhibitor (generic)         4,653           1.043
age >= 65     1648     Renavex + SGLT2 inhibitor (generic)        15,617           0.797
```

The combination is the best option in every stratum, but its ICER is three times higher for patients 65 and over ($15,617) than for younger patients ($4,653). Older patients have fewer years in which to avoid dialysis. Kidney function makes little difference. A committee could reasonably ask for this table even when no stratum changes the decision, because it shows how much the result depends on who is treated.

> **Why it matters at work:** CDA-AMC reviewers produce their own base case for every submission, and the report shows how they got there: the sponsor's result, each correction, and the cumulative effect. Analysts at consultancies build the sponsor's model expecting those corrections. Knowing the reference case element by element is the basis of both jobs.
>
> **Where you'll meet this:** CDA-AMC Reimbursement Review reports ("CDA-AMC reanalyses" and stepped tables); manufacturers' submission dossiers; consultancy model QC checklists; INESSS evaluations (Day 49)

---

## 47.7 Truth check (25 min)

```r
# Day 47 truth check: the stratified results with the generator's true hazards, utilities and costs.
source("r/econ.R")
tr <- trial_load()
ti <- true_inputs(tr)
est <- read.csv("docs/m5_subgroups.csv")
groups <- list("eGFR < 40" = tr$egfr < 40, "eGFR >= 40" = tr$egfr >= 40, "age < 65" = tr$age < 65, "age >= 65" = tr$age >= 65)
cat(sprintf("%-12s%16s%16s%38s\n", "subgroup", "ICER model", "ICER truth", "best at $50,000 (truth)"))
for (g in names(groups)) {
  f <- frontier(evaluate_options(tr, ti$p, read_options(), ti$u, ti$k, rows = groups[[g]]))
  b <- f[f$option == "Renavex + SGLT2 inhibitor (generic)", ]
  cat(sprintf("%-12s%16s%16s%38s\n", g, dollars(est$icer[est$subgroup == g]), dollars(b$icer), best_option(f, 50000)))
}
```

```text
subgroup          ICER model      ICER truth               best at $50,000 (truth)
eGFR < 40              9,427           7,639   Renavex + SGLT2 inhibitor (generic)
eGFR >= 40            10,307           8,101   Renavex + SGLT2 inhibitor (generic)
age < 65               4,653           2,278   Renavex + SGLT2 inhibitor (generic)
age >= 65             15,617          13,835   Renavex + SGLT2 inhibitor (generic)
```

The true model makes the same choice in every stratum, and the ordering of the strata is the same: older patients have the highest ICER. The model's ICERs are $1,800–$2,400 higher than the truth throughout, the same overestimate found on Days 43–46.

---

## 47.8 Lost earnings for retirees (20 min)

**Bug of the day.** The sponsor's societal analysis adds $15,000 of lost earnings for every year a patient spends on dialysis, for every patient.

```r
# Day 47 bug: the sponsor's societal analysis counts $15,000 of lost earnings for every year on dialysis,
# for every patient. Most patients are over 65. Count lost earnings only for years on dialysis before 65,
# at the employment rate of people that age (human capital method; Day 49 compares the friction method).
source("r/econ.R")
tr <- trial_load()
p <- fit_lifetime(tr)
pr <- setNames(read.csv("data/productivity_inputs.csv")$value, read.csv("data/productivity_inputs.csv")$item)
o <- read_options()
s <- lapply(c("SGLT2 inhibitor (generic)", "Renavex + SGLT2 inhibitor (generic)"), function(opt) {
  oo <- o[o$option == opt, ]
  occupancy_matrix(p, everyone(tr, p, oo$renavex), kf_mult = oo$kf_hr, death_mult = oo$death_hr, rate = 0.015, ages = tr$age)
})
d <- s[[2]] - s[[1]]
sponsor <- 15000 * d[["ly_kf"]]
hc <- pr[["annual_earnings"]] * pr[["employment_rate_before_65"]] * d[["ly_kf_working"]]
cat(sprintf("Years on dialysis avoided per patient (discounted): %.3f, of which before age 65: %.3f\n",
            -d[["ly_kf"]], -d[["ly_kf_working"]]))
cat(sprintf("Lost earnings avoided, sponsor's method ($15,000 x all dialysis years):     %s\n", dollars(-sponsor)))
cat(sprintf("Lost earnings avoided, before 65 only ($62,000 x 45%% employed x years):   %s\n", dollars(-hc)))
cat(sprintf("\nThe sponsor's method credits Renavex with %.1f times the productivity gain.\n", sponsor / hc))
```

```text
Years on dialysis avoided per patient (discounted): 0.324, of which before age 65: 0.108
Lost earnings avoided, sponsor's method ($15,000 x all dialysis years):     4,857
Lost earnings avoided, before 65 only ($62,000 x 45% employed x years):   3,011

The sponsor's method credits Renavex with 1.6 times the productivity gain.
```

Only a third of the dialysis years avoided fall before age 65, and fewer than half of people that age are employed. Counting earnings for everyone credits Renavex with 1.6 times the productivity gain. Any productivity cost must say who works, for how long, and at what wage. Day 49 shows that INESSS also asks *how*: the friction cost method, which values much less than either figure here.

---

## 47.9 Mini-project: the stepped reanalysis (35 min)

Start from the sponsor's base case and correct one departure at a time, cumulatively, as CDA-AMC reports do. Save the table for the report on Day 48.

```r
# Day 47 mini-project: the stepped reanalysis, as CDA-AMC reports present it. Start from the sponsor's
# base case and correct one choice at a time, cumulatively.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
all <- read_options()
two <- all[all$option %in% c("standard care", "Renavex"), ]
step <- function(label, options, horizon, perspective) {
  f <- frontier(evaluate_options(tr, p, options, u, k, horizon = horizon, extra = perspective_extra(perspective)))
  r <- f[f$option == "Renavex", ]
  b <- f[f$option == "Renavex + SGLT2 inhibitor (generic)", ]
  result <- if (nrow(b)) sprintf("Renavex alone %s; combination %s", r$status, dollars(b$icer)) else
    if (is.na(r$icer)) "Renavex dominant" else sprintf("Renavex %s per QALY", dollars(r$icer))
  if (nrow(r) && !is.na(r$icer) && r$icer < 0) result <- "Renavex dominant"
  cat(sprintf("%-46s %s\n", label, result))
  data.frame(step = label, result = result)
}
cat("Stepped reanalysis (deterministic; Day 48 makes the last step probabilistic)\n\n")
rows <- list(
  step("0. Sponsor's base case", two, 10, "societal"),
  step("1. + lifetime horizon (35 years)", two, 35, "societal"),
  step("2. + publicly funded payer perspective", two, 35, "payer"),
  step("3. + all relevant comparators (sequential)", all, 35, "payer"))
write.csv(do.call(rbind, rows), "docs/m5_stepped_reanalysis.csv", row.names = FALSE)
```

```text
Stepped reanalysis (deterministic; Day 48 makes the last step probabilistic)

0. Sponsor's base case                         Renavex dominant
1. + lifetime horizon (35 years)               Renavex dominant
2. + publicly funded payer perspective         Renavex 9,107 per QALY
3. + all relevant comparators (sequential)     Renavex alone extendedly dominated; combination 9,940
```

The steps change the result as follows:

1. **The lifetime horizon** keeps Renavex dominant under the societal perspective.
2. **The payer perspective** makes it cost $9,107 per QALY.
3. **The relevant comparators** change the question. Renavex alone becomes extendedly dominated, and the recommendation is about Renavex *added to* an SGLT2 inhibitor, at $9,940 per QALY.

Day 48 adds the last step, the probabilistic analysis.

**Try it (10 min).** Which single correction matters most? Correct only the horizon, then only the perspective, keeping the sponsor's other choices.

<details><summary>Solution</summary>

```r
# Day 47 exercise: which single correction to the sponsor's base case matters most? Change one choice at a
# time, keeping the sponsor's other choices.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
two <- read_options(); two <- two[two$option %in% c("standard care", "Renavex"), ]
run <- function(horizon, perspective) {
  r <- evaluate_options(tr, p, two, u, k, horizon = horizon, extra = perspective_extra(perspective))
  d <- r[2, -1] - r[1, -1]
  sprintf("inc. cost %8s, inc. QALYs %.3f (%s)", dollars(d$cost), d$qaly, substr(quadrant(d$cost, d$qaly), 1, 2))
}
cat(sprintf("%-36s %s\n", "sponsor's base case", run(10, "societal")))
cat(sprintf("%-36s %s\n", "only the horizon corrected", run(35, "societal")))
cat(sprintf("%-36s %s\n", "only the perspective corrected", run(10, "payer")))
```

```text
sponsor's base case                  inc. cost   -9,391, inc. QALYs 0.261 (SE)
only the horizon corrected           inc. cost   -1,153, inc. QALYs 0.899 (SE)
only the perspective corrected       inc. cost     -961, inc. QALYs 0.261 (SE)
```

Either correction alone leaves Renavex dominant, at a much smaller saving. Only the two together reveal the trade-off, which is why the stepped table is cumulative and the order of steps is reported. The comparator change, the one that turns "dominant" into "extendedly dominated", matters most of all.

</details>

---

## 47.10 Check it in Python (10 min)

```python
"""Day 47: discounted life-years at 35 and 60 years in Python, from the R model's parameters."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.econ import discounted_area, occupancy  # noqa: E402

v = pd.read_csv("docs/m5_lifetime_parameters.csv").set_index("parameter").value
cov = ["rx", "age10", "egfr10"]
p = {"kf_shape": v.kf_shape, "kf_scale": v.kf_scale, "kf_beta": [v[f"kf_{c}"] for c in cov],
     "death_rate": v.death_rate, "death_beta": [v[f"death_{c}"] for c in cov], "hr_after_kf": v.hr_after_kf, "b": v.b}
tr = pd.read_csv("data/renavex_trial.csv")
X = np.column_stack([np.zeros(len(tr)), (tr.age - 66) / 10, (tr.egfr - 40) / 10])
for h in (35, 60):
    t, p0, p1, _ = occupancy(p, X, horizon=h)
    print(f"standard care, {h} years: life-years at 1.5% {discounted_area(t, p0 + p1, 0.015):.3f}")
```

```text
standard care, 35 years: life-years at 1.5% 11.127
standard care, 60 years: life-years at 1.5% 11.143
```

Python's month-by-month update now replaces the cumulative-sum shortcut of Day 42. Over 60 years, `exp(hr × H)` overflows for the oldest patients, and the shortcut returned `nan`. A new test (`test_occupancy_is_finite_over_long_horizons`) keeps it from coming back. Days 42 and 46's Python checks give identical output with the new code.

### 47.11 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 47: the CDA-AMC reference case, perspectives, horizon check and stepped reanalysis"
```

### Day 47 checklist

- [ ] I can list the elements of the CDA-AMC reference case and where each is decided
- [ ] I distinguish the reference case, non-reference analyses and scenario analyses
- [ ] I reproduce a sponsor's base case before changing anything
- [ ] I check that a "lifetime" horizon really captures the youngest patients
- [ ] I report a cumulative stepped reanalysis, one correction at a time

## Bloc français (30 min)

**Thème : l'analyse de référence.**

> L'Agence des médicaments du Canada définit une analyse de référence : la perspective est celle du payeur public des soins de santé, l'horizon temporel doit être assez long pour capter toutes les différences pertinentes, et les coûts et les effets sont actualisés à 1,5 % par année. Le promoteur a retenu une perspective sociétale et un horizon de dix ans. Dans la réanalyse, chaque écart est corrigé un à la fois.

| Français | English |
|---|---|
| l'analyse de référence | the reference case |
| l'analyse hors référence | the non-reference case |
| l'analyse de scénarios | scenario analysis |
| le promoteur (le fabricant) | the sponsor (the manufacturer) |
| le payeur public des soins de santé | the publicly funded health care payer |
| la perspective sociétale | the societal perspective |
| la réanalyse | the reanalysis |
| l'écart | the departure, the deviation |
| l'analyse stratifiée | stratified analysis |
| le sous-groupe | the subgroup |
| les soins courants | current care |
| la perte de productivité | productivity loss |

**Exercices**

1. Translate: "The sponsor's base case uses a 10-year horizon and a societal perspective."
2. Translate: « Renavex seul fait l'objet d'une dominance élargie dans la réanalyse. »
3. In three French sentences, summarize the stepped reanalysis for a committee.

<details><summary>Réponses</summary>

1. *Le scénario de base du promoteur utilise un horizon de dix ans et une perspective sociétale.*
2. "Renavex alone is extendedly dominated in the reanalysis."
3. Example: *Selon le promoteur, Renavex est dominant. Avec un horizon à vie et la perspective du payeur public, le ratio est d'environ 9 100 $ par AVAQ. Lorsque les inhibiteurs du SGLT2 sont inclus comme comparateurs, Renavex seul fait l'objet d'une dominance élargie et l'association coûte environ 9 900 $ par AVAQ gagnée.*

</details>

# DAY 48 — The CDA-AMC Reference Case II: Probabilistic Analysis and Reporting

The CDA-AMC reference case is **probabilistic**: every uncertain parameter gets a distribution, the model runs once per draw from those distributions, and the expected costs and QALYs are the averages over draws. Today you build the probabilistic analysis for all five options, read it as expected values, acceptability curves and an acceptability frontier, check that it has converged, run scenario analyses probabilistically, and write the results section of a report that meets the guidelines' reporting expectations.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 48.1 Why the reference case is probabilistic |
| 0:25 – 1:05 | 48.2 A distribution for every parameter |
| 1:05 – 1:20 | Break |
| 1:20 – 1:55 | 48.3 Expected values |
| 1:55 – 2:30 | 48.4 Acceptability curves and frontier |
| 2:30 – 2:45 | Break |
| 2:45 – 3:05 | 48.5 Convergence |
| 3:05 – 3:35 | 48.6 Scenario analyses |
| 3:35 – 3:55 | 48.7 Truth check |
| 3:55 – 4:15 | 48.8 Independent draws |
| 4:15 – 4:45 | 48.9 Mini-project: the results section |
| 4:45 – 4:55 | 48.10 Check it in Python |
| 4:55 – 5:00 | 48.11 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 48.1 Why the reference case is probabilistic (25 min)

There are two reasons:

1. **Expected values.** The model is not linear in its inputs: survival depends exponentially on hazards, and Day 42's average-patient bug was the same problem in another form. The cost at the average parameter value is therefore not the average cost. The guidelines ask for expected costs and outcomes, which need a simulation.
2. **Decision uncertainty.** A decision-maker needs to know how likely it is that the chosen option is wrong, and at what threshold that likelihood changes. Acceptability curves answer that; a point estimate cannot.

This is **parameter uncertainty**. **Structural uncertainty**, about the form of the model, is handled by scenario analyses, each of which should itself be probabilistic. **Methodological uncertainty**, about the choice of methods, is handled by non-reference analyses.

---

## 48.2 A distribution for every parameter (40 min)

Each parameter's distribution comes from how it was estimated:

| Parameter | Estimated by | Distribution |
|---|---|---|
| KF hazard (Weibull shape, scale, effects of Renavex, age, eGFR) | `flexsurvreg` | Multivariate normal on the estimation scale (log shape, log scale, coefficients), using the fit's covariance matrix, so correlations are kept |
| Death before KF (Gompertz rate and coefficients) | `flexsurvreg`, shape fixed | Multivariate normal, as above |
| Death after KF (hazard ratio) | Cox model | Normal on the log scale |
| Utilities by state | Means of visits | Beta (bounded at 1), method of moments |
| Annual costs (base, Renavex, dialysis) | Regression | Multivariate normal of the coefficients |
| SGLT2 inhibitor hazard ratios | External (course inputs) | Lognormal from the 95% interval |

One draw is a full set of parameters, and **all five options use the same draw**: 48.8 shows why that matters. The vectorized `occupancy_matrix()` (patients × months) makes 400 draws × 5 options feasible in under 4 minutes on two cores. A test checks that it gives exactly what Day 42's `occupancy()` gives.

```r
beta_draw <- function(n, m, se) {                   # beta distribution by the method of moments
  a <- m * (m * (1 - m) / se^2 - 1)
  rbeta(n, a, a * (1 - m) / m)
}

# n parameter sets for the probabilistic analysis: survival models from multivariate normal draws of
# their (transformed) coefficients, utilities from beta, state costs from the regression's multivariate
# normal, SGLT2 hazard ratios lognormal from their 95% intervals. One draw is used for all options.
draw_parameters <- function(tr, v, n, seed = 2026) {
  set.seed(seed)
  m <- fit_models(tr)
  kf_d <- MASS::mvrnorm(n, m$kf$res.t[, "est"], m$kf$cov)
  free <- setdiff(rownames(m$death$res.t), "shape")
  de_d <- MASS::mvrnorm(n, m$death$res.t[free, "est"], m$death$cov)
  hr_d <- rnorm(n, coef(m$cox)[["after_kf"]], sqrt(vcov(m$cox)["after_kf", "after_kf"]))
  vv <- v[!is.na(v$utility), ]
  u0 <- vv$utility[!vv$kf_now]; u1 <- vv$utility[vv$kf_now]
  ut <- cbind(no_kf = beta_draw(n, mean(u0), sd(u0) / sqrt(length(u0))), kf = beta_draw(n, mean(u1), sd(u1) / sqrt(length(u1))))
  cf <- lm(cost_12m ~ rx + dialysis_years, data = v[v$visit_month > 0 & !is.na(v$cost_12m), ])
  kd <- MASS::mvrnorm(n, coef(cf), vcov(cf))
  pi <- read.csv("data/psa_inputs.csv")
  lhr <- function(est, lo, hi) rnorm(n, log(est), (log(hi) - log(lo)) / (2 * 1.96))
  sg <- cbind(kf = exp(lhr(pi$kf_hr, pi$kf_hr_low, pi$kf_hr_high)), death = exp(lhr(pi$death_hr, pi$death_hr_low, pi$death_hr_high)))
  lapply(seq_len(n), function(i) list(
    p = list(covariates = c("rx", "age10", "egfr10"), b = m$b, kf_shape = exp(kf_d[i, "shape"]), kf_scale = exp(kf_d[i, "scale"]),
             kf_beta = kf_d[i, c("rx", "age10", "egfr10")], death_rate = exp(de_d[i, "rate"]),
             death_beta = de_d[i, c("rx", "age10", "egfr10")], hr_after_kf = exp(hr_d[i])),
    u = ut[i, ], k = c(base = unname(kd[i, 1]), renavex = unname(kd[i, 2]), dialysis = unname(kd[i, 3])), sglt2 = sg[i, ]))
}

# Options with one draw's SGLT2 hazard ratios: every option that includes the SGLT2 inhibitor (kf_hr not 1)
# has its hazard ratios scaled by drawn / point estimate, so a scenario can change an option's value.
options_for_draw <- function(options, d, point = read.csv("data/psa_inputs.csv")) {
  s <- options$kf_hr != 1
  options$kf_hr[s] <- options$kf_hr[s] * d$sglt2[["kf"]] / point$kf_hr
  options$death_hr[s] <- options$death_hr[s] * d$sglt2[["death"]] / point$death_hr
  options
}
```

```r
# Day 48.2: the probabilistic reference case. 400 parameter draws; every option under each draw;
# lifetime, 1.5%, payer perspective. Saves one row per draw x option (aggregate results, no patients).
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
t0 <- Sys.time()
draws <- draw_parameters(tr, v, 400)
psa <- run_psa(tr, draws, read_options())
psa <- psa[, c("draw", "option", "ly", "ly_kf", "qaly", "cost")]
write.csv(psa, "docs/m5_psa.csv", row.names = FALSE)
pars <- t(sapply(draws, function(d) c(kf_shape = unname(d$p$kf_shape), renavex_kf_hr = exp(d$p$kf_beta[["rx"]]),
                                       renavex_death_hr = exp(d$p$death_beta[["rx"]]), hr_after_kf = d$p$hr_after_kf,
                                       u_no_kf = d$u[["no_kf"]], u_kf = d$u[["kf"]], cost_base = d$k[["base"]],
                                       cost_renavex = d$k[["renavex"]], cost_dialysis = d$k[["dialysis"]],
                                       sglt2_kf_hr = d$sglt2[["kf"]], sglt2_death_hr = d$sglt2[["death"]])))
cat(sprintf("%-18s%10s%10s%12s%12s\n", "parameter", "mean", "sd", "2.5%", "97.5%"))
for (j in colnames(pars)) cat(sprintf("%-18s%10.4g%10.3g%12.4g%12.4g\n", j, mean(pars[, j]), sd(pars[, j]),
                                      quantile(pars[, j], 0.025), quantile(pars[, j], 0.975)))
cat(sprintf("\n%d draws x %d options saved to docs/m5_psa.csv\n", length(draws), nrow(read_options())))
invisible(t0)
```

```text
parameter               mean        sd        2.5%       97.5%
kf_shape               1.138    0.0651       1.026       1.281
renavex_kf_hr         0.7269    0.0888      0.5678      0.9172
renavex_death_hr      0.8806     0.136      0.6617       1.169
hr_after_kf            2.974     0.675       1.907       4.459
u_no_kf               0.8132   0.00207      0.8091      0.8173
u_kf                  0.5955    0.0237      0.5438      0.6413
cost_base               3538       151        3230        3821
cost_renavex            1990       215        1536        2371
cost_dialysis      6.319e+04       677   6.183e+04   6.447e+04
sglt2_kf_hr           0.8541    0.0578      0.7466      0.9792
sglt2_death_hr        0.9217    0.0546      0.8164       1.046

400 draws x 5 options saved to docs/m5_psa.csv
```

Renavex's hazard ratio for kidney failure ranges from 0.57 to 0.92 across draws, and the post-KF utility from 0.54 to 0.64. The utility before KF is almost fixed (0.809–0.817). Its standard error treats 6,500 visits as independent, although they come from about 3,000 patients. Day 17 showed that clustering by patient widens such errors. That is a limitation to report, and a correction to make before a real submission.

---

## 48.3 Expected values (35 min)

```r
# Day 48.3: expected costs and QALYs from the simulation, the sequential analysis on expected values,
# and how they compare with the deterministic analysis.
source("r/econ.R")
psa <- read.csv("docs/m5_psa.csv")
tr <- trial_load()
v <- trial_visits(tr)
det <- frontier(evaluate_options(tr, fit_lifetime(tr), read_options(), state_utilities(v), state_costs(v)))
ev <- aggregate(cbind(ly, qaly, cost) ~ option, psa, mean)
f <- frontier(ev)
q <- function(o, x, pr) quantile(psa[[x]][psa$option == o], pr)
cat(sprintf("%-38s%12s%22s%10s%18s\n", "option", "E[cost]", "95% interval", "E[QALYs]", "95% interval"))
for (o in f$option)
  cat(sprintf("%-38s%12s%11s-%-10s%10.3f%9.3f-%-8.3f\n", o, dollars(f$cost[f$option == o]), dollars(q(o, "cost", .025)),
              dollars(q(o, "cost", .975)), f$qaly[f$option == o], q(o, "qaly", .025), q(o, "qaly", .975)))
cat("\nSequential analysis on expected values (probabilistic) vs deterministic:\n")
for (o in f$option) {
  a <- f[f$option == o, ]; b <- det[det$option == o, ]
  cat(sprintf("  %-38s%22s %8s   |  %22s %8s\n", o, a$status, ifelse(is.na(a$icer), "", dollars(a$icer)),
              b$status, ifelse(is.na(b$icer), "", dollars(b$icer))))
}
b <- psa$option == "Renavex + SGLT2 inhibitor (generic)"; s <- psa$option == "SGLT2 inhibitor (generic)"
dq <- psa$qaly[b] - psa$qaly[s]; dc <- psa$cost[b] - psa$cost[s]
cat(sprintf("\nCombination vs generic SGLT2 inhibitor: incremental QALYs %.3f (95%% %.3f to %.3f), cost %s (%s to %s)\n",
            mean(dq), quantile(dq, .025), quantile(dq, .975), dollars(mean(dc)), dollars(quantile(dc, .025)), dollars(quantile(dc, .975))))
```

```text
option                                     E[cost]          95% interval  E[QALYs]      95% interval
SGLT2 inhibitor (generic)                  226,089    161,988-308,724        8.889    7.919-9.900   
standard care                              226,306    164,913-301,851        8.407    7.503-9.312   
SGLT2 inhibitor (brand)                    233,688    169,076-317,003        8.889    7.919-9.900   
Renavex                                    233,925    176,694-300,894        9.300    8.442-10.244  
Renavex + SGLT2 inhibitor (generic)        234,418    175,438-303,769        9.790    8.801-10.898  

Sequential analysis on expected values (probabilistic) vs deterministic:
  SGLT2 inhibitor (generic)                           frontier            |                frontier         
  standard care                                      dominated            |               dominated         
  SGLT2 inhibitor (brand)                            dominated            |               dominated         
  Renavex                                 extendedly dominated            |    extendedly dominated         
  Renavex + SGLT2 inhibitor (generic)                 frontier    9,241   |                frontier    9,940

Combination vs generic SGLT2 inhibitor: incremental QALYs 0.901 (95% -0.082 to 1.815), cost 8,329 (-49,676 to 61,213)
```

The sequential analysis on expected values keeps the deterministic structure: the generic SGLT2 inhibitor, then the combination, with Renavex alone extendedly dominated. The combination's ICER is $9,241 per QALY rather than the deterministic $9,940. The 95% intervals for each option's total cost are wide ($162,000–$309,000 for the generic SGLT2 inhibitor), and so are the increments. The combination's incremental cost over the generic SGLT2 inhibitor runs from −$49,700 to +$61,200, because the dialysis savings scale with Renavex's uncertain effect. Wide intervals on increments are normal. The decision question is how often the choice changes.

---

## 48.4 Acceptability curves and frontier (35 min)

A **cost-effectiveness acceptability curve (CEAC)** shows, for each threshold, the share of draws in which an option has the highest net benefit. The **acceptability frontier (CEAF)** marks, at each threshold, the option with the highest *expected* net benefit: the one a decision-maker should choose. The two can differ. The option most likely to be best is not always the one with the highest expected value, when its losses in some draws are large.

```r
# Acceptability: share of draws in which each option has the highest net benefit, at each threshold;
# the frontier (CEAF) marks the option with the highest expected net benefit.
ceac <- function(psa, ks) {
  do.call(rbind, lapply(ks, function(k) {
    nb <- tapply(k * psa$qaly - psa$cost, list(psa$draw, psa$option), identity)
    best <- colnames(nb)[apply(nb, 1, which.max)]
    expected <- colnames(nb)[which.max(colMeans(nb))]
    data.frame(k = k, option = colnames(nb), probability = as.numeric(table(factor(best, levels = colnames(nb)))) / nrow(nb),
               on_frontier = colnames(nb) == expected)
  }))
}
```

```r
# Day 48.4: cost-effectiveness acceptability curves (CEAC) and the acceptability frontier (CEAF).
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
psa <- read.csv("docs/m5_psa.csv")
ks <- seq(0, 100000, by = 1000)
cc <- ceac(psa, ks)
for (k in c(0, 5000, 10000, 20000, 50000, 100000)) {
  r <- cc[cc$k == k, ]
  cat(sprintf("k = $%7s: %s  | highest expected NB: %s\n", dollars(k),
              paste(sprintf("%s %.2f", c("R", "R+S", "S-brand", "S-gen", "std")[match(r$option, sort(unique(psa$option)))], r$probability), collapse = ", "),
              r$option[r$on_frontier]))
}
cat("(R = Renavex, R+S = combination, S = SGLT2 inhibitor, std = standard care)\n")
fr <- cc[cc$on_frontier, ]
g <- ggplot(cc, aes(k / 1000, probability, colour = option)) + geom_line(linewidth = 0.9) +
  geom_point(data = fr, aes(k / 1000, probability), colour = "black", size = 0.6) +
  geom_vline(xintercept = 50, linetype = "dashed") +
  labs(x = "Threshold ($ thousands per QALY)", y = "Probability the option has the highest net benefit", colour = NULL,
       title = "Acceptability curves; black dots = the acceptability frontier (highest expected net benefit)") +
  theme_minimal(base_size = 12) + theme(legend.position = "bottom") + guides(colour = guide_legend(ncol = 2))
ggsave("figures/day48_ceac.png", g, width = 9, height = 5.5, dpi = 110)
```

```text
k = $      0: R 0.20, R+S 0.18, S-brand 0.00, S-gen 0.32, std 0.29  | highest expected NB: SGLT2 inhibitor (generic)
k = $  5,000: R 0.20, R+S 0.23, S-brand 0.00, S-gen 0.34, std 0.22  | highest expected NB: SGLT2 inhibitor (generic)
k = $ 10,000: R 0.19, R+S 0.33, S-brand 0.00, S-gen 0.35, std 0.14  | highest expected NB: Renavex + SGLT2 inhibitor (generic)
k = $ 20,000: R 0.12, R+S 0.55, S-brand 0.00, S-gen 0.28, std 0.05  | highest expected NB: Renavex + SGLT2 inhibitor (generic)
k = $ 50,000: R 0.03, R+S 0.91, S-brand 0.00, S-gen 0.06, std 0.00  | highest expected NB: Renavex + SGLT2 inhibitor (generic)
k = $100,000: R 0.01, R+S 0.97, S-brand 0.00, S-gen 0.02, std 0.00  | highest expected NB: Renavex + SGLT2 inhibitor (generic)
(R = Renavex, R+S = combination, S = SGLT2 inhibitor, std = standard care)
```

![Acceptability curves for the five options, with the acceptability frontier](figures/day48_ceac.png)

At $0 per QALY (choosing on cost alone), every option except the brand SGLT2 inhibitor has a real chance of being cheapest. From about $10,000 per QALY the combination has the highest expected net benefit, and at $50,000 it is best in 91% of draws. Renavex alone is best in 3% of draws at $50,000. Extendedly dominated in expectation does not mean never best, but a payer chooses on expectations.

> **Why it matters at work:** the CEAC and CEAF figure appears in every CDA-AMC economic review, and committee members read it to judge how risky a recommendation is. Analysts are asked "what is the probability it is cost-effective at $50,000?" in nearly every meeting. Building the probabilistic analysis correctly, with shared draws and enough of them, is routine work in HEOR consulting.
>
> **Where you'll meet this:** CDA-AMC Reimbursement Review reports (probabilistic base case, CEAC); manufacturers' submissions; NICE appraisals; any model built in R, Excel (Day 70) or TreeAge

---

## 48.5 Convergence (20 min)

```r
# Day 48.5: are 400 draws enough? The running mean of the combination's incremental net benefit
# (vs the generic SGLT2 inhibitor, $50,000 per QALY) and its Monte Carlo standard error.
source("r/econ.R")
psa <- read.csv("docs/m5_psa.csv")
b <- psa[psa$option == "Renavex + SGLT2 inhibitor (generic)", ]
s <- psa[psa$option == "SGLT2 inhibitor (generic)", ]
inb <- 50000 * (b$qaly - s$qaly) - (b$cost - s$cost)
cat(sprintf("%-8s%16s%14s%22s\n", "draws", "mean inc. NMB", "MC s.e.", "P(combination best)"))
nb <- tapply(50000 * psa$qaly - psa$cost, list(psa$draw, psa$option), identity)
best <- colnames(nb)[apply(nb, 1, which.max)] == "Renavex + SGLT2 inhibitor (generic)"
for (n in c(25, 50, 100, 200, 400))
  cat(sprintf("%-8d%16s%14s%22.3f\n", n, dollars(mean(inb[1:n])), dollars(sd(inb[1:n]) / sqrt(n)), mean(best[1:n])))
cat("\nThe mean moves by less than its Monte Carlo error after about 200 draws, and its error is small next\n")
cat("to the mean itself: 400 draws are enough for this decision. A decision closer to the threshold needs more.\n")
```

```text
draws      mean inc. NMB       MC s.e.   P(combination best)
25                30,426         4,467                 0.840
50                36,553         3,174                 0.900
100               34,471         2,317                 0.910
200               37,066         1,614                 0.925
400               36,735         1,134                 0.912

The mean moves by less than its Monte Carlo error after about 200 draws, and its error is small next
to the mean itself: 400 draws are enough for this decision. A decision closer to the threshold needs more.
```

After 200 draws the running mean of the incremental net benefit moves less than its Monte Carlo standard error ($1,134 at 400 draws, against a mean of $36,735). For a decision this far from the threshold, 400 draws are enough. The guidelines do not fix a number of draws: they ask that results be stable, and showing that is the analyst's job.

**Try it (10 min).** How many draws would estimate P(combination best at $50,000) to within ±0.01?

<details><summary>Solution</summary>

```r
# Day 48 exercise: how many draws would you need to estimate P(combination best at $50,000) to within
# +/- 0.01 (95%)? And how precise is the 400-draw estimate?
psa <- read.csv("docs/m5_psa.csv")
nb <- tapply(50000 * psa$qaly - psa$cost, list(psa$draw, psa$option), identity)
p <- mean(colnames(nb)[apply(nb, 1, which.max)] == "Renavex + SGLT2 inhibitor (generic)")
n <- nrow(nb)
cat(sprintf("P(best) = %.3f from %d draws; Monte Carlo 95%% interval +/- %.3f\n", p, n, 1.96 * sqrt(p * (1 - p) / n)))
cat(sprintf("Draws for +/- 0.01: %.0f\n", ceiling((1.96 / 0.01)^2 * p * (1 - p))))
cat("\nThe Monte Carlo error is about the simulation, not the decision: it shrinks with more draws, while the\n")
cat("parameter uncertainty that the probability describes does not.\n")
```

```text
P(best) = 0.912 from 400 draws; Monte Carlo 95% interval +/- 0.028
Draws for +/- 0.01: 3068

The Monte Carlo error is about the simulation, not the decision: it shrinks with more draws, while the
parameter uncertainty that the probability describes does not.
```

About 3,100 draws would be needed for ±0.01, against ±0.03 with 400. More draws sharpen the estimate of the probability. They do not shrink the parameter uncertainty that the probability describes. Only more data does that, which is what value-of-information analysis prices (Days 77–78).

</details>

---

## 48.6 Scenario analyses (30 min)

The guidelines ask for structural uncertainty to be explored with scenarios, each analysed probabilistically. The same 200 draws are used in every scenario, so differences between scenarios are not Monte Carlo noise.

```r
# Day 48.6: scenario analyses (structural uncertainty) and a non-reference analysis, each probabilistic
# (200 draws, the same draws in every scenario).
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
draws <- draw_parameters(tr, v, 200, seed = 48)
o <- read_options()
weaker <- o
weaker$kf_hr[weaker$option == "Renavex + SGLT2 inhibitor (generic)"] <- 0.92     # the SGLT2 adds less on top of Renavex
summ <- function(label, psa) {
  ev <- frontier(aggregate(cbind(qaly, cost) ~ option, psa, mean))
  b <- ev[ev$option == "Renavex + SGLT2 inhibitor (generic)", ]
  nb <- tapply(50000 * psa$qaly - psa$cost, list(psa$draw, psa$option), identity)
  p <- mean(colnames(nb)[apply(nb, 1, which.max)] == "Renavex + SGLT2 inhibitor (generic)")
  cat(sprintf("%-50s%14s%26s\n", label, ifelse(is.na(b$icer), b$status, dollars(b$icer)), sprintf("%.2f", p)))
  data.frame(scenario = label, icer = round(b$icer), p_best_50k = round(p, 3))
}
cat(sprintf("%-50s%14s%26s\n", "", "combo ICER", "P(combo best at $50,000)"))
out <- rbind(
  summ("reference case (200 draws)", run_psa(tr, draws, o)),
  summ("scenario: Renavex stopped at kidney failure", run_psa(tr, draws, o, drug_after_kf = FALSE)),
  summ("scenario: combination KF HR 0.92 (effects overlap)", run_psa(tr, draws, weaker)),
  summ("non-reference: 3% discount rate", run_psa(tr, draws, o, rate = 0.03)))
write.csv(out, "docs/m5_psa_scenarios.csv", row.names = FALSE)
```

```text
                                                      combo ICER  P(combo best at $50,000)
reference case (200 draws)                                 8,515                      0.94
scenario: Renavex stopped at kidney failure                3,117                      0.94
scenario: combination KF HR 0.92 (effects overlap)        23,397                      0.72
non-reference: 3% discount rate                            7,814                      0.94
```

- **Renavex stopped at kidney failure** (no drug cost on dialysis) lowers the ICER to $3,117.
- **Effects that overlap** matter most. If adding an SGLT2 inhibitor to Renavex reduces kidney failure by 8% rather than 15%, the ICER nearly triples ($23,397) and the probability that the combination is best at $50,000 falls from 0.94 to 0.72. The combination's value rests on an assumption no trial has tested. That is exactly what a committee needs to see, and what a real review would ask the sponsor to support with evidence.
- **The 3% discount rate** (non-reference) lowers the ICER slightly, as Day 46 predicted.

The 200-draw reference case gives $8,515, against $9,241 with 400 draws. Expected ICERs from a few hundred draws still carry Monte Carlo error, which is why 48.5 checks convergence on net benefit.

---

## 48.7 Truth check (20 min)

```r
# Day 48 truth check: the true reference-case increments (generator hazards, complete-data utilities and
# costs) against the probabilistic analysis's 95% intervals, and the true best option against P(best).
source("r/econ.R")
tr <- trial_load()
ti <- true_inputs(tr)
tf <- evaluate_options(tr, ti$p, read_options(), ti$u, ti$k)
psa <- read.csv("docs/m5_psa.csv")
b <- psa$option == "Renavex + SGLT2 inhibitor (generic)"; s <- psa$option == "SGLT2 inhibitor (generic)"
dq <- psa$qaly[b] - psa$qaly[s]; dc <- psa$cost[b] - psa$cost[s]
tq <- tf$qaly[tf$option == "Renavex + SGLT2 inhibitor (generic)"] - tf$qaly[tf$option == "SGLT2 inhibitor (generic)"]
tc <- tf$cost[tf$option == "Renavex + SGLT2 inhibitor (generic)"] - tf$cost[tf$option == "SGLT2 inhibitor (generic)"]
cat("Combination vs generic SGLT2 inhibitor\n")
cat(sprintf("  incremental QALYs: truth %.3f; PSA mean %.3f, 95%% %.3f to %.3f; truth at percentile %.0f\n",
            tq, mean(dq), quantile(dq, .025), quantile(dq, .975), 100 * mean(dq < tq)))
cat(sprintf("  incremental cost:  truth %s; PSA mean %s, 95%% %s to %s; truth at percentile %.0f\n",
            dollars(tc), dollars(mean(dc)), dollars(quantile(dc, .025)), dollars(quantile(dc, .975)), 100 * mean(dc < tc)))
for (k in c(10000, 50000)) {
  nb <- tapply(k * psa$qaly - psa$cost, list(psa$draw, psa$option), identity)
  best <- colnames(nb)[apply(nb, 1, which.max)]
  tb <- best_option(tf, k)
  cat(sprintf("At $%s: true best option %s; the PSA gave it probability %.2f\n", dollars(k), tb, mean(best == tb)))
}
```

```text
Combination vs generic SGLT2 inhibitor
  incremental QALYs: truth 0.955; PSA mean 0.901, 95% -0.082 to 1.815; truth at percentile 52
  incremental cost:  truth 7,431; PSA mean 8,329, 95% -49,676 to 61,213; truth at percentile 48
At $10,000: true best option Renavex + SGLT2 inhibitor (generic); the PSA gave it probability 0.33
At $50,000: true best option Renavex + SGLT2 inhibitor (generic); the PSA gave it probability 0.91
```

The true increments (0.955 QALYs, $7,431) fall at about the 50th percentile of the simulated distributions, so the probabilistic analysis is well centred. At $50,000 the true best option is the combination, and the PSA gave it a 0.91 probability. At $10,000 the truth still picks the combination, but the PSA gives it only 0.33. Close to the switch point, an honest analysis is uncertain even when it is right.

---

## 48.8 Independent draws (20 min)

**Bug of the day.** Each option was simulated in its own loop with its own random draws, for example by calling the model per option with a fresh seed.

```r
# Day 48 bug: each option was simulated with its own, independent parameter draws (for example, by
# running the model separately per option with a new seed). Options share most parameters - the same
# patients' kidney failure and death risks - so their results move together. Independent draws throw
# that correlation away. Shuffle the draw numbers within each option to see what that does.
source("r/econ.R")
psa <- read.csv("docs/m5_psa.csv")
set.seed(1)
shuffled <- do.call(rbind, lapply(split(psa, psa$option), function(d) transform(d, draw = sample(draw))))
inc <- function(p) {
  b <- p[p$option == "Renavex + SGLT2 inhibitor (generic)", ]; s <- p[p$option == "SGLT2 inhibitor (generic)", ]
  b <- b[order(b$draw), ]; s <- s[order(s$draw), ]
  50000 * (b$qaly - s$qaly) - (b$cost - s$cost)
}
pb <- function(p) {
  nb <- tapply(50000 * p$qaly - p$cost, list(p$draw, p$option), identity)
  mean(colnames(nb)[apply(nb, 1, which.max)] == "Renavex + SGLT2 inhibitor (generic)")
}
for (x in list(list("shared draws (right)", psa), list("independent draws (bug)", shuffled))) {
  i <- inc(x[[2]])
  cat(sprintf("%-26s inc. NMB mean %8s, sd %8s; P(combination best at $50,000) %.2f\n", x[[1]], dollars(mean(i)),
              dollars(sd(i)), pb(x[[2]])))
}
cat("\nThe expected values are unchanged, so the bug hides in the uncertainty: the spread of the increment\n")
cat("nearly doubles and the probability that the combination comes out best falls from 0.91 to 0.60.\n")
```

```text
shared draws (right)       inc. NMB mean   36,735, sd   22,677; P(combination best at $50,000) 0.91
independent draws (bug)    inc. NMB mean   36,735, sd   43,390; P(combination best at $50,000) 0.60

The expected values are unchanged, so the bug hides in the uncertainty: the spread of the increment
nearly doubles and the probability that the combination comes out best falls from 0.91 to 0.60.
```

The options share almost all their parameters: the same baseline risks, the same costs, the same utilities. When one draw has high mortality, it is high for every option. With shared draws, those common shocks cancel in the increments. With independent draws they do not. The expected values are unchanged, which is why the bug survives review of the base case. But the spread of the increment nearly doubles, and the probability that the combination is best at $50,000 falls from 0.91 to 0.60. Always draw parameters once per iteration and run every option on that draw.

---

## 48.9 Mini-project: the results section (30 min)

Write the reference-case results section from the saved results, then check it against the reporting items the guidelines expect: methods, expected values, sequential ICERs, figures, scenario and non-reference analyses, stratified results, limitations and model availability.

```r
# Day 48 mini-project: the reference-case results section, written from the saved results, then checked
# against the reporting items the CDA-AMC guidelines ask for.
source("r/econ.R")
psa <- read.csv("docs/m5_psa.csv")
ev <- frontier(aggregate(cbind(ly, qaly, cost) ~ option, psa, mean))
cc <- ceac(psa, c(50000, 100000))
sc <- read.csv("docs/m5_psa_scenarios.csv")
sg <- read.csv("docs/m5_subgroups.csv")
st <- read.csv("docs/m5_stepped_reanalysis.csv")
pb <- function(k) cc$probability[cc$k == k & cc$option == "Renavex + SGLT2 inhibitor (generic)"]
fmt_icer <- function(i) ifelse(ev$status[i] != "frontier", ev$status[i], ifelse(is.na(ev$icer[i]), "reference", paste0("$", dollars(ev$icer[i]))))
lines <- c(
  "# Renavex for CKD in type 2 diabetes: reference-case cost-utility analysis",
  "", "*Course scenario: simulated data, invented drug and prices.*", "",
  "## Methods", "",
  "| Element | Choice |", "|---|---|",
  "| Population | Adults with type 2 diabetes and CKD stage 3-4 (the Renavex trial population) |",
  "| Comparators | Standard care; generic and brand SGLT2 inhibitor; Renavex; Renavex + generic SGLT2 inhibitor |",
  "| Perspective | Publicly funded health care payer |",
  "| Time horizon | 35 years (lifetime; a 60-year horizon changes the ICER by under 3%) |",
  "| Discount rate | 1.5% a year for costs and QALYs |",
  "| Outcomes | QALYs (Canadian EQ-5D-5L value set); life-years |",
  "| Model | Illness-death model fitted to the trial, standardized over trial patients |",
  sprintf("| Uncertainty | Probabilistic: %d Monte Carlo draws; scenario analyses each probabilistic |", length(unique(psa$draw))),
  "", "## Results", "",
  "Table 1. Expected costs and QALYs (probabilistic reference case), sequential analysis", "",
  "| Option | Expected cost | Expected QALYs | Expected life-years | Sequential ICER ($/QALY) |", "|---|---|---|---|---|",
  sprintf("| %s | $%s | %.3f | %.3f | %s |", ev$option, dollars(ev$cost), ev$qaly, ev$ly, sapply(seq_len(nrow(ev)), fmt_icer)),
  "", sprintf("Renavex added to a generic SGLT2 inhibitor has the highest expected net benefit at $50,000 per QALY, with probability %.2f (%.2f at $100,000). Renavex alone is extendedly dominated: for patients who can take an SGLT2 inhibitor it is never the best use of resources. Figure 1 shows the cost-effectiveness acceptability curves and frontier.", pb(50000), pb(1e5)),
  "", "![Figure 1. Cost-effectiveness acceptability curves and frontier](figures/day48_ceac.png)", "",
  "Table 2. Scenario and non-reference analyses (each probabilistic, 200 draws)", "",
  "| Analysis | ICER, combination vs generic SGLT2 inhibitor | P(combination best at $50,000) |", "|---|---|---|",
  sprintf("| %s | $%s | %.2f |", sc$scenario, dollars(sc$icer), sc$p_best_50k),
  "", "Table 3. Stratified results (deterministic)", "",
  "| Subgroup | n | Best at $50,000 | ICER, combination |", "|---|---|---|---|",
  sprintf("| %s | %d | %s | $%s |", sg$subgroup, sg$n, sg$best_at_50k, dollars(sg$icer)),
  "", "Table 4. Reanalysis of the sponsor's submission (stepped, deterministic)", "",
  "| Step | Result |", "|---|---|", sprintf("| %s | %s |", st$step, st$result),
  "", "## Limitations", "",
  "- Effects of Renavex and SGLT2 inhibitors are assumed to combine multiplicatively; a scenario with overlapping effects is reported.",
  "- The SGLT2 inhibitor's effects are external inputs, not trial evidence; they carry no trial-based uncertainty beyond their intervals.",
  "- Utility standard errors ignore repeated visits per patient, so utility uncertainty is understated.",
  "- Costs come from trial records; Canadian unit costs (Days 51-52) and drug markups and dispensing fees are not yet applied.",
  "", "## Model availability", "", "The model is `r/econ.R`; every number above is produced by `day48/` scripts from the repository.")
writeLines(lines, "docs/m5_reference_case_report.md")
required <- c("Population", "Comparators", "Perspective", "Time horizon", "Discount rate", "Outcomes", "Uncertainty",
              "Expected cost", "Sequential ICER", "acceptability curves", "Scenario", "non-reference", "Stratified",
              "Limitations", "Model availability")
txt <- paste(lines, collapse = "\n")
found <- sapply(required, function(r) grepl(r, txt, ignore.case = TRUE))
cat(sprintf("Reporting items present: %d of %d\n", sum(found), length(found)))
if (!all(found)) cat("Missing:", names(found)[!found], "\n")
cat("Saved docs/m5_reference_case_report.md\n")
```

```text
Reporting items present: 15 of 15
Saved docs/m5_reference_case_report.md
```

```markdown
# Renavex for CKD in type 2 diabetes: reference-case cost-utility analysis

*Course scenario: simulated data, invented drug and prices.*

## Methods

| Element | Choice |
|---|---|
| Population | Adults with type 2 diabetes and CKD stage 3-4 (the Renavex trial population) |
| Comparators | Standard care; generic and brand SGLT2 inhibitor; Renavex; Renavex + generic SGLT2 inhibitor |
| Perspective | Publicly funded health care payer |
| Time horizon | 35 years (lifetime; a 60-year horizon changes the ICER by under 3%) |
| Discount rate | 1.5% a year for costs and QALYs |
| Outcomes | QALYs (Canadian EQ-5D-5L value set); life-years |
| Model | Illness-death model fitted to the trial, standardized over trial patients |
| Uncertainty | Probabilistic: 400 Monte Carlo draws; scenario analyses each probabilistic |

## Results

Table 1. Expected costs and QALYs (probabilistic reference case), sequential analysis

| Option | Expected cost | Expected QALYs | Expected life-years | Sequential ICER ($/QALY) |
|---|---|---|---|---|
| SGLT2 inhibitor (generic) | $226,089 | 8.889 | 11.691 | reference |
| standard care | $226,306 | 8.407 | 11.130 | dominated |
| SGLT2 inhibitor (brand) | $233,688 | 8.889 | 11.691 | dominated |
| Renavex | $233,925 | 9.300 | 12.142 | extendedly dominated |
| Renavex + SGLT2 inhibitor (generic) | $234,418 | 9.790 | 12.710 | $9,241 |

Renavex added to a generic SGLT2 inhibitor has the highest expected net benefit at $50,000 per QALY, with probability 0.91 (0.97 at $100,000). Renavex alone is extendedly dominated: for patients who can take an SGLT2 inhibitor it is never the best use of resources. Figure 1 shows the cost-effectiveness acceptability curves and frontier.

![Figure 1. Cost-effectiveness acceptability curves and frontier](figures/day48_ceac.png)

Table 2. Scenario and non-reference analyses (each probabilistic, 200 draws)

| Analysis | ICER, combination vs generic SGLT2 inhibitor | P(combination best at $50,000) |
|---|---|---|
| reference case (200 draws) | $ 8,515 | 0.94 |
| scenario: Renavex stopped at kidney failure | $ 3,117 | 0.94 |
| scenario: combination KF HR 0.92 (effects overlap) | $23,397 | 0.72 |
| non-reference: 3% discount rate | $ 7,814 | 0.94 |

Table 3. Stratified results (deterministic)

| Subgroup | n | Best at $50,000 | ICER, combination |
|---|---|---|---|
| eGFR < 40 | 1280 | Renavex + SGLT2 inhibitor (generic) | $ 9,427 |
| eGFR >= 40 | 1720 | Renavex + SGLT2 inhibitor (generic) | $10,307 |
| age < 65 | 1352 | Renavex + SGLT2 inhibitor (generic) | $ 4,653 |
| age >= 65 | 1648 | Renavex + SGLT2 inhibitor (generic) | $15,617 |

Table 4. Reanalysis of the sponsor's submission (stepped, deterministic)

| Step | Result |
|---|---|
| 0. Sponsor's base case | Renavex dominant |
| 1. + lifetime horizon (35 years) | Renavex dominant |
| 2. + publicly funded payer perspective | Renavex 9,107 per QALY |
| 3. + all relevant comparators (sequential) | Renavex alone extendedly dominated; combination 9,940 |

## Limitations

- Effects of Renavex and SGLT2 inhibitors are assumed to combine multiplicatively; a scenario with overlapping effects is reported.
- The SGLT2 inhibitor's effects are external inputs, not trial evidence; they carry no trial-based uncertainty beyond their intervals.
- Utility standard errors ignore repeated visits per patient, so utility uncertainty is understated.
- Costs come from trial records; Canadian unit costs (Days 51-52) and drug markups and dispensing fees are not yet applied.

## Model availability

The model is `r/econ.R`; every number above is produced by `day48/` scripts from the repository.
```

A keyword check cannot judge quality, but it catches the missing section that a reviewer would flag in the first five minutes. Day 59 applies the full CHEERS 2022 checklist.

---

## 48.10 Check it in Python (10 min)

```python
"""Day 48: expected values, the sequential analysis and the acceptability at $50,000 and $100,000 per QALY,
recomputed in Python from the saved draws (docs/m5_psa.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.econ import frontier  # noqa: E402

psa = pd.read_csv("docs/m5_psa.csv")
ev = frontier(psa.groupby("option", as_index=False)[["qaly", "cost"]].mean())
for _, r in ev.iterrows():
    icer = "" if pd.isna(r.icer) else f"{r.icer:,.0f}"
    print(f"{r.option:<38}{r.cost:>12,.0f}{r.qaly:>8.3f}  {r.status:<22}{icer:>8}")
for k in (50_000, 100_000):
    nb = (k * psa.qaly - psa.cost).groupby([psa.draw, psa.option]).sum().unstack()
    share = nb.idxmax(axis=1).value_counts(normalize=True)
    print(f"k = {k:,}: P(best) combination {share.get('Renavex + SGLT2 inhibitor (generic)', 0):.3f}")
```

```text
SGLT2 inhibitor (generic)                  226,089   8.889  frontier                      
standard care                              226,306   8.407  dominated                     
SGLT2 inhibitor (brand)                    233,688   8.889  dominated                     
Renavex                                    233,925   9.300  extendedly dominated          
Renavex + SGLT2 inhibitor (generic)        234,418   9.790  frontier                 9,241
k = 50,000: P(best) combination 0.912
k = 100,000: P(best) combination 0.975
```

### 48.11 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 48: probabilistic reference case, CEAC/CEAF, convergence, scenarios and the results section"
```

### Day 48 checklist

- [ ] I give every uncertain parameter a distribution that matches how it was estimated, keeping correlations
- [ ] I run every option on the same parameter draw
- [ ] I report expected costs and QALYs, the sequential analysis on expected values, CEACs and the CEAF
- [ ] I show convergence and run scenario analyses probabilistically with common draws
- [ ] I write a results section that covers the reporting items reviewers expect

## Bloc français (30 min)

**Thème : l'analyse probabiliste.**

> Dans l'analyse de référence, chaque paramètre incertain suit une distribution, et le modèle est exécuté pour 400 tirages. Les coûts et les AVAQ moyens sont les valeurs attendues. À 50 000 $ par AVAQ, l'association de Renavex et d'un inhibiteur du SGLT2 générique présente le bénéfice net le plus élevé dans 91 % des simulations. Si les effets des deux médicaments se recoupent, cette probabilité baisse à 72 %.

| Français | English |
|---|---|
| l'analyse probabiliste | probabilistic analysis |
| l'analyse déterministe | deterministic analysis |
| la simulation de Monte-Carlo | Monte Carlo simulation |
| le tirage | the draw |
| la valeur attendue (espérée) | the expected value |
| la courbe d'acceptabilité | the acceptability curve |
| la frontière d'acceptabilité | the acceptability frontier |
| l'incertitude paramétrique | parameter uncertainty |
| l'incertitude structurelle | structural uncertainty |
| la convergence | convergence |
| la loi bêta / la loi gamma | the beta / gamma distribution |
| l'intervalle de crédibilité | the credible interval |

**Exercices**

1. Translate: "All options are run on the same parameter draw."
2. Translate: « La probabilité que l'association soit l'option optimale est de 0,91 à 50 000 $ par AVAQ. »
3. Explain in two French sentences why independent draws for each option are a mistake.

<details><summary>Réponses</summary>

1. *Toutes les options sont évaluées avec le même tirage de paramètres.*
2. "The probability that the combination is the optimal option is 0.91 at $50,000 per QALY."
3. Example: *Les options partagent presque tous leurs paramètres, donc leurs résultats varient ensemble. Des tirages indépendants ajoutent un bruit artificiel aux différences et sous-estiment la probabilité que la bonne option soit choisie.*

</details>

# DAY 49 — INESSS: What Differs in Quebec

Quebec does not use CDA-AMC's recommendations for its public drug plan. The **Institut national d'excellence en santé et en services sociaux (INESSS)** advises Quebec's Minister of Health on which drugs to list, under criteria set in law, and in April 2025 it published new guidelines for economic evaluation. Today you redo the Renavex analysis the INESSS way:

- Quebec drug prices and unit costs;
- the perspective of Quebec's public health *and social services* system;
- productivity valued by the friction cost method in the societal analysis;
- reference points instead of a threshold.

You end by writing the economic part of a notice in French.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 49.1 INESSS and CDA-AMC: what differs |
| 0:35 – 1:05 | 49.2 Quebec costs |
| 1:05 – 1:20 | Break |
| 1:20 – 2:05 | 49.3 The INESSS reference case |
| 2:05 – 2:45 | 49.4 Productivity: friction cost vs human capital |
| 2:45 – 3:00 | Break |
| 3:00 – 3:20 | 49.5 Reference points, not a threshold |
| 3:20 – 3:45 | 49.6 Truth check |
| 3:45 – 4:05 | 49.7 Ingredient cost only |
| 4:05 – 4:40 | 49.8 Mini-project: the notice, in French |
| 4:40 – 4:50 | 49.9 Check it in Python |
| 4:50 – 5:00 | 49.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 49.1 INESSS and CDA-AMC: what differs (35 min)

By law, INESSS's advice to the Minister on listing a drug considers several aspects:

- its therapeutic value;
- whether the price is fair (*justesse du prix*);
- the relation between cost and effectiveness;
- the consequences of listing for the population's health and for the other components of the health system.

Therapeutic value comes first: a drug without demonstrated therapeutic value is not considered further. INESSS's 2025 guidelines for economic evaluation (*Lignes directrices d'évaluation économique des interventions en santé et en services sociaux*) cover drugs and every other intervention it assesses. Compared with CDA-AMC's reference case:

| Element | CDA-AMC (2017) | INESSS (2025) |
|---|---|---|
| Perspective | Publicly funded health care payer | Quebec's public **health and social services** system (SSSS); societal as the base case only when societal costs are large relative to direct costs and the intervention changes them substantially |
| Discount rate | 1.5% | 1.5% for drug reimbursement submissions (comparability with CDA-AMC); **3%** for other interventions; same rate for costs and outcomes |
| Horizon | Long enough to capture all relevant differences | Same principle, usually lifetime |
| Type, outcome | CUA, QALYs | CUA, QALYs; result reported as an incremental cost-utility ratio (*RCUD*) |
| Utilities | Generic indirect instrument, Canadian general-population preferences | Generic instrument (EQ-5D, HUI, SF-6D), Quebec or Canadian preferences; ASCOT for social services, ICECAP or CORE-6D where relevant |
| Comparators | Current care in Canada | Interventions in current use in Quebec |
| Uncertainty | Probabilistic | Probabilistic for parameters; scenarios for structural and methodological uncertainty; scatter plot and acceptability curve |
| Productivity (societal analyses) | — | **Friction cost** method; unpaid work at its opportunity cost; leisure excluded |
| Threshold | $50,000 per QALY referred to in reports | **No decision threshold**; $50,000 and $100,000 per QALY as reference points for interpreting results |
| Equity | — | Outcomes weighted equally; qualitative analysis and deliberation when equity concerns are documented |

INESSS's notices (*avis*) are published in French. Day 96 practises presenting a model in French, and today's mini-project writes the economic summary of one.

---

## 49.2 Quebec costs (30 min)

INESSS notices list drug costs as the plan pays them: the drug's acquisition cost, plus the wholesaler's margin and the pharmacist's professional services. The course uses Day 7's pharmacy pricing (a 6.5% markup and a $9.25 fee per fill in Quebec) and Day 20's finding that, adjusted for case mix, Quebec's costs are 0.881 times Ontario's.

```r
# Quebec (Day 49): state costs and drug costs in Quebec. Care other than drugs costs base_care_multiplier
# times the trial's costs, dialysis dialysis_multiplier times; every drug is priced with Quebec's pharmacy
# markup and dispensing fee (data/pharmacy_pricing.csv) on its ingredient cost.
quebec_inputs <- function(k, options, qi = read.csv("data/quebec_inputs.csv"), ph = read.csv("data/pharmacy_pricing.csv")) {
  q <- setNames(as.numeric(qi$value), qi$item)
  mk <- ph$markup_rate[ph$province == "QC"]; fee <- ph$dispensing_fee[ph$province == "QC"]
  drug <- function(ingredient) ifelse(ingredient > 0, ingredient * (1 + mk) + q[["fills_per_year"]] * fee, 0)
  care_change <- k[["renavex"]] - q[["renavex_ingredient_cost"]]          # other care avoided on Renavex
  kq <- c(base = k[["base"]] * q[["base_care_multiplier"]],
          renavex = care_change * q[["base_care_multiplier"]] + drug(q[["renavex_ingredient_cost"]]),
          dialysis = k[["dialysis"]] * q[["dialysis_multiplier"]])
  options$annual_cost <- drug(options$annual_cost)
  list(k = kq, options = options)
}
```

```r
# Day 49.2: the same model with Quebec costs. Drugs are priced as the public plan pays them (ingredient
# cost + Quebec pharmacy markup + dispensing fee per 90-day fill); other care at Quebec's lower unit costs.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
k <- state_costs(v)
qc <- quebec_inputs(k, read_options())
print(read.csv("data/quebec_inputs.csv"), row.names = FALSE)
cat("\n")
print(read.csv("data/pharmacy_pricing.csv"), row.names = FALSE)
cat(sprintf("\n%-36s%14s%14s\n", "annual cost", "trial (Day 43)", "Quebec"))
for (n in c("base", "renavex", "dialysis")) cat(sprintf("%-36s%14s%14s\n", n, dollars(k[[n]]), dollars(qc$k[[n]])))
o <- read_options()
for (i in which(o$annual_cost > 0)) cat(sprintf("%-36s%14s%14s\n", o$option[i], dollars(o$annual_cost[i]), dollars(qc$options$annual_cost[i])))
cat(sprintf("\nRenavex in Quebec: $2,400 ingredient + 6.5%% markup + 4 fills x $9.25 = $%s a year to the plan\n",
            dollars(2400 * 1.065 + 4 * 9.25)))
```

```text
                    item    value                                     source
    base_care_multiplier    0.881 Day 20: adjusted Quebec/Ontario cost ratio
     dialysis_multiplier    0.930                               course value
          fills_per_year    4.000                       90-day prescriptions
 renavex_ingredient_cost 2400.000                               course price

 province markup_rate dispensing_fee
       ON       0.080           8.83
       QC       0.065           9.25

annual cost                         trial (Day 43)        Quebec
base                                         3,525         3,106
renavex                                      1,996         2,237
dialysis                                    63,207        58,783
SGLT2 inhibitor (generic)                      450           516
SGLT2 inhibitor (brand)                      1,100         1,208
Renavex + SGLT2 inhibitor (generic)            450           516

Renavex in Quebec: $2,400 ingredient + 6.5% markup + 4 fills x $9.25 = $2,593 a year to the plan
```

Renavex costs the plan $2,593 a year in Quebec, not $2,400, while a year of ordinary care or dialysis costs less than in the trial's mix of countries. Both changes make Renavex look *less* attractive: it costs more, and dialysis avoided saves less.

---

## 49.3 The INESSS reference case (45 min)

```r
# Day 49.3: the INESSS reference case for a drug: Quebec's public health and social services system
options(width = 120)
# (SSSS) perspective, lifetime, 1.5% (as for CDA-AMC, for drug submissions), QALYs, probabilistic.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
qc <- quebec_inputs(state_costs(v), read_options())
show <- function(label, f) {
  b <- f[f$option == "Renavex + SGLT2 inhibitor (generic)", ]
  cat(sprintf("%-58s best at $50,000: %-36s combo ICER %s\n", label, best_option(f, 50000), dollars(b$icer)))
}
show("Quebec costs, health care payer only", frontier(evaluate_options(tr, p, qc$options, u, qc$k)))
f <- frontier(evaluate_options(tr, p, qc$options, u, qc$k, extra = perspective_extra("ssss")))
show("Quebec costs, SSSS perspective (INESSS reference case)", f)
cat("\n")
print(f[, c("option", "cost", "qaly", "status", "icer")], row.names = FALSE)
draws <- draw_parameters(tr, v, 200, seed = 49)
draws <- lapply(draws, function(d) { d$k <- quebec_inputs(d$k, read_options())$k; d })
psa <- run_psa(tr, draws, qc$options, extra = perspective_extra("ssss"))
ev <- frontier(aggregate(cbind(qaly, cost) ~ option, psa, mean))
cc <- ceac(psa, c(50000, 100000))
cat(sprintf("\nProbabilistic (200 draws): combination ICER %s; P(combination best) %.2f at $50,000 and %.2f at $100,000\n",
            dollars(ev$icer[ev$option == "Renavex + SGLT2 inhibitor (generic)"]),
            cc$probability[cc$k == 50000 & cc$option == "Renavex + SGLT2 inhibitor (generic)"],
            cc$probability[cc$k == 1e5 & cc$option == "Renavex + SGLT2 inhibitor (generic)"]))
write.csv(transform(ev, cost = round(cost), qaly = round(qaly, 4), icer = round(icer)), "docs/m5_quebec_reference_case.csv", row.names = FALSE)
```

```text
Quebec costs, health care payer only                       best at $50,000: Renavex + SGLT2 inhibitor (generic)  combo ICER 14,498
Quebec costs, SSSS perspective (INESSS reference case)     best at $50,000: Renavex + SGLT2 inhibitor (generic)  combo ICER 13,158

                              option     cost     qaly               status     icer
           SGLT2 inhibitor (generic) 223183.1 8.895037             frontier       NA
                       standard care 223306.3 8.405646            dominated       NA
             SGLT2 inhibitor (brand) 231278.5 8.895037            dominated       NA
                             Renavex 234211.8 9.304893 extendedly dominated       NA
 Renavex + SGLT2 inhibitor (generic) 235122.6 9.802441             frontier 13157.86

Probabilistic (200 draws): combination ICER 14,068; P(combination best) 0.90 at $50,000 and 0.94 at $100,000
```

The steps, from CDA-AMC's reference case to INESSS's:

- **Quebec costs, payer only:** the combination costs $14,498 per QALY, against $9,940 with the trial's costs.
- **Adding social services (the SSSS perspective):** home support and transport to dialysis lower it to $13,158, because Renavex avoids dialysis years.
- **Probabilistic, 200 draws:** $14,068 per QALY, with a 0.90 probability that the combination is best at $50,000 and 0.94 at $100,000.

In the probabilistic analysis standard care rejoins the frontier, because the generic SGLT2 inhibitor's saving in the deterministic analysis is fragile (Days 44–46).

The conclusion is the same as CDA-AMC's: list Renavex as an add-on to an SGLT2 inhibitor. The number is 40% higher, though, and a price negotiation in Quebec starts from the Quebec number.

---

## 49.4 Productivity: friction cost vs human capital (40 min)

When the societal perspective is used, lost production must be valued. There are two methods:

- **Human capital:** every working year lost, valued at the person's earnings, until retirement.
- **Friction cost:** only the period until an employer has replaced the worker (the *friction period*). After that, society's production is restored. INESSS's 2025 guidelines use this method.

```r
# Day 49.4: a societal analysis the INESSS way. Patients' and caregivers' costs, plus lost production
# valued by the friction cost method (INESSS 2025) instead of the human capital method.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
qc <- quebec_inputs(state_costs(v), read_options())
pr <- read.csv("data/productivity_inputs.csv"); pr <- setNames(pr$value, pr$item)
pc <- read.csv("data/perspective_costs.csv")
pc <- pc[!grepl("lost earnings", pc$item), ]                       # productivity is valued below
extra <- c(ckd = sum(pc$annual_cost[pc$per_year_of == "ckd"]), dialysis = sum(pc$annual_cost[pc$per_year_of == "dialysis"]))
r <- evaluate_options(tr, p, qc$options, u, qc$k, extra = extra, ages = TRUE)
earn <- pr[["annual_earnings"]] * pr[["employment_rate_before_65"]]
r$human_capital <- earn * r$ly_kf_working                            # every working year lost on dialysis before 65
r$friction <- earn * pr[["friction_period_years"]] * r$kf_working    # only until an employer replaces the worker
write.csv(r[, c("option", "qaly", "cost", "ly_kf_working", "kf_working")], "docs/m5_productivity.csv", row.names = FALSE)
cat(sprintf("%-38s%14s%12s%14s%12s\n", "option", "dialysis yrs<65", "KF <65", "human capital", "friction"))
for (i in seq_len(nrow(r))) cat(sprintf("%-38s%14.3f%12.4f%14s%12s\n", r$option[i], r$ly_kf_working[i], r$kf_working[i],
                                         dollars(r$human_capital[i]), dollars(r$friction[i])))
cat("\nCombination vs generic SGLT2 inhibitor, Quebec, societal:\n")
for (m in c("none", "friction", "human_capital")) {
  cost <- r$cost + if (m == "none") 0 else r[[m]]
  f <- frontier(data.frame(option = r$option, qaly = r$qaly, cost = cost))
  cat(sprintf("  productivity %-14s combo ICER %s\n", m, dollars(f$icer[f$option == "Renavex + SGLT2 inhibitor (generic)"])))
}
```

```text
option                                dialysis yrs<65      KF <65 human capital    friction
standard care                                  0.558      0.1235        15,563         862
SGLT2 inhibitor (generic)                      0.498      0.1096        13,888         765
SGLT2 inhibitor (brand)                        0.498      0.1096        13,888         765
Renavex                                        0.441      0.0969        12,303         676
Renavex + SGLT2 inhibitor (generic)            0.390      0.0853        10,878         595

Combination vs generic SGLT2 inhibitor, Quebec, societal:
  productivity none           combo ICER 9,125
  productivity friction       combo ICER 8,938
  productivity human_capital  combo ICER 5,807
```

The two methods differ by a factor of about 18 here ($13,888 vs $765 per patient on the generic SGLT2 inhibitor). With friction costs, adding productivity barely moves the combination's ICER ($9,125 → $8,938). With human capital it falls to $5,807. The method is a value judgement about whether lost work is a loss to society if someone else does the job. That is why guidelines fix it rather than leaving it to each sponsor.

**Try it (15 min).** How sensitive is the societal result to the friction period?

<details><summary>Solution</summary>

```r
# Day 49 exercise: how sensitive is the societal result to the friction period?
source("r/econ.R")
r <- read.csv("docs/m5_productivity.csv")
pr <- read.csv("data/productivity_inputs.csv"); pr <- setNames(pr$value, pr$item)
earn <- pr[["annual_earnings"]] * pr[["employment_rate_before_65"]]
pc <- read.csv("data/perspective_costs.csv")
for (fp in c(0.25, 0.5, 1)) {
  f <- frontier(data.frame(option = r$option, qaly = r$qaly, cost = r$cost + earn * fp * r$kf_working))
  cat(sprintf("friction period %.2f years: combo ICER %s\n", fp, dollars(f$icer[f$option == "Renavex + SGLT2 inhibitor (generic)"])))
}
```

```text
friction period 0.25 years: combo ICER 8,938
friction period 0.50 years: combo ICER 8,750
friction period 1.00 years: combo ICER 8,376
```

Even a full year of friction moves the ICER only from $8,938 to $8,376. With friction costs, productivity is a small part of the societal analysis whatever the period, unlike with human capital.

</details>

---

## 49.5 Reference points, not a threshold (20 min)

INESSS does not apply a decision threshold. Its guidelines give $50,000 and $100,000 per QALY as reference points for *interpreting* results, and its recommendations weigh the economic evidence with the other legal criteria. At $14,068 per QALY the combination sits well below both reference points. INESSS would still discuss:

- the uncertainty about combining the drugs (48.6);
- the budget impact (Days 57–58);
- equity.

On equity, INESSS weighs QALYs equally whoever gains them and adds qualitative analysis and deliberation when equity concerns are documented. Day 38 showed how unequally a kidney-related benefit can fall across income groups, the kind of evidence that would enter that deliberation. Day 89 covers distributional cost-effectiveness analysis.

> **Why it matters at work:** Montreal's HEOR roles in pharma, consulting and INESSS itself expect analysts to adapt a pan-Canadian model to Quebec: Quebec prices and fees, the SSSS perspective, social services costs, and a French summary. Knowing exactly where INESSS differs from CDA-AMC, and that the drug-submission discount rate is still 1.5%, is basic competence in the role.
>
> **Where you'll meet this:** INESSS *avis au ministre* and their *extraits*; INESSS's submission guide for drugs; RAMQ's list of medications; Quebec adaptations of global models at HEOR consultancies

---

## 49.6 Truth check (25 min)

```r
# Day 49 truth check: the INESSS reference case (Quebec costs, SSSS perspective) with the generator's
# true hazards, utilities and costs.
source("r/econ.R")
tr <- trial_load()
ti <- true_inputs(tr)
qc <- quebec_inputs(ti$k, read_options())
f <- frontier(evaluate_options(tr, ti$p, qc$options, ti$u, qc$k, extra = perspective_extra("ssss")))
m <- read.csv("docs/m5_quebec_reference_case.csv")
cat(sprintf("%-38s%22s%12s%22s%12s\n", "option", "status (probabilistic)", "ICER", "status (truth)", "ICER"))
for (o in f$option) {
  a <- m[m$option == o, ]; b <- f[f$option == o, ]
  cat(sprintf("%-38s%22s%12s%22s%12s\n", o, a$status, ifelse(is.na(a$icer), "", dollars(a$icer)), b$status,
              ifelse(is.na(b$icer), "", dollars(b$icer))))
}
```

```text
option                                status (probabilistic)        ICER        status (truth)        ICER
standard care                                       frontier                          frontier            
SGLT2 inhibitor (generic)                           frontier       3,016              frontier       5,884
Renavex                                 extendedly dominated              extendedly dominated            
SGLT2 inhibitor (brand)                            dominated                         dominated            
Renavex + SGLT2 inhibitor (generic)                 frontier      14,068              frontier      10,618
```

The true model has the same frontier: standard care, the generic SGLT2 inhibitor, then the combination, with Renavex alone extendedly dominated and the brand dominated. The combination's true ICER in Quebec is $10,618, against the probabilistic estimate of $14,068. The model overstates it, as in every truth check this module, because it extrapolates slightly too many years alive on the drug.

---

## 49.7 Ingredient cost only (20 min)

**Bug of the day.** A Quebec adaptation prices every drug at its ingredient cost: $2,400 a year for Renavex, $450 for the generic SGLT2 inhibitor.

```r
# Day 49 bug: drugs priced at their ingredient cost. The public plan pays the ingredient cost plus the
# pharmacy markup and a dispensing fee per fill; INESSS's submission guide asks for both.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
right <- quebec_inputs(k, read_options())
wrong <- quebec_inputs(k, read_options(), ph = data.frame(province = "QC", markup_rate = 0, dispensing_fee = 0))
for (x in list(list("ingredient cost only (bug)", wrong), list("ingredient + markup + dispensing fee", right))) {
  f <- frontier(evaluate_options(tr, p, x[[2]]$options, u, x[[2]]$k, extra = perspective_extra("ssss")))
  cat(sprintf("%-40s Renavex $%s a year; combo ICER %s\n", x[[1]], dollars(x[[2]]$k[["renavex"]]),
              dollars(f$icer[f$option == "Renavex + SGLT2 inhibitor (generic)"])))
}
cat("\nThe markup and fees are paid every year a patient takes the drug, so leaving them out understates the\n")
cat("incremental cost of every year of extra life on Renavex.\n")
```

```text
ingredient cost only (bug)               Renavex $2,044 a year; combo ICER 10,377
ingredient + markup + dispensing fee     Renavex $2,237 a year; combo ICER 13,158

The markup and fees are paid every year a patient takes the drug, so leaving them out understates the
incremental cost of every year of extra life on Renavex.
```

Leaving out the markup and dispensing fees understates the combination's ICER by a fifth ($10,377 instead of $13,158). The fees are paid every year a patient takes the drug, including every extra year of life the drug buys.

A related trap concerns the discount rate. INESSS's 2025 guidelines name 3% as their rate for interventions in general, but a *drug reimbursement* submission uses 1.5%, so that it is comparable with CDA-AMC's review of the same drug. Here the 3% rate would move the ICER by only 2%, but a submission at the wrong rate is not comparable.

---

## 49.8 Mini-project: the notice, in French (35 min)

Write the economic part of an INESSS-style notice from the results, in French, in the layout INESSS uses: a table of the analysis retained (perspective, horizon and discount rate, main costs), the results, and the uncertainties. It is labelled as a course exercise, because it is not an INESSS notice.

```r
# Day 49 mini-project: the economic part of an INESSS-style notice, in French, written from the results.
# Course exercise: this is not an INESSS notice; the drug, data and prices are invented.
source("r/econ.R")
ev <- read.csv("docs/m5_quebec_reference_case.csv")
fr <- function(x, d = 0) formatC(x, format = "f", digits = d, big.mark = " ", decimal.mark = ",")
b <- ev[ev$option == "Renavex + SGLT2 inhibitor (generic)", ]
s <- ev[ev$option == "SGLT2 inhibitor (generic)", ]
lines <- c(
  "# Renavex - insuffisance rénale chronique associée au diabète de type 2",
  "", "*Exercice de cours : scénario simulé. Ceci n'est pas un avis de l'INESSS.*", "",
  "## Analyse économique", "",
  "| Élément | Analyse retenue |", "|---|---|",
  "| Type d'analyse | Analyse coût-utilité |",
  "| Population | Adultes atteints de diabète de type 2 et d'insuffisance rénale chronique de stade 3 ou 4 |",
  "| Traitements comparés | Soins usuels; inhibiteur du SGLT2 générique ou de marque; Renavex; Renavex en ajout à un inhibiteur du SGLT2 générique |",
  "| Perspective de l'analyse retenue | Système public de santé et de services sociaux (SSSS) |",
  "| Horizon temporel et taux d'actualisation (coûts et effets de santé) | 35 ans (à vie) et 1,5 % |",
  "| Principaux coûts considérés | Acquisition des médicaments, marge bénéficiaire et services professionnels du pharmacien; soins médicaux et hospitaliers; dialyse; soutien à domicile et transport vers la dialyse |",
  "| Utilités | EQ-5D-5L, jeu de valeurs canadien |",
  "| Analyse de l'incertitude | Analyse probabiliste (200 simulations) |",
  "", "## Résultats (analyse probabiliste)", "",
  "| Option | Coût moyen ($) | AVAQ | RCUD ($/AVAQ gagnée) |", "|---|---|---|---|",
  sprintf("| %s | %s | %s | %s |", c("Inhibiteur du SGLT2 générique", "Renavex + inhibiteur du SGLT2 générique"),
          fr(c(s$cost, b$cost)), fr(c(s$qaly, b$qaly), 3), c("Comparateur", fr(b$icer))),
  "",
  sprintf("En ajout à un inhibiteur du SGLT2 générique, Renavex procure %s AVAQ de plus pour un coût additionnel de %s $, soit un ratio coût-utilité différentiel (RCUD) d'environ %s $ par AVAQ gagnée. Renavex utilisé seul fait l'objet d'une dominance élargie : il n'est pas une option efficiente chez les personnes qui peuvent recevoir un inhibiteur du SGLT2.",
          fr(b$qaly - s$qaly, 2), fr(b$cost - s$cost), fr(round(b$icer, -2))),
  "",
  "Ce ratio se situe sous les repères de 50 000 $ et de 100 000 $ par AVAQ gagnée utilisés pour interpréter les résultats; l'INESSS n'applique pas de seuil décisionnel.",
  "", "## Incertitudes", "",
  "- L'effet de l'association repose sur l'hypothèse d'effets multiplicatifs; si les effets se recoupent, le RCUD augmente nettement.",
  "- Les effets de l'inhibiteur du SGLT2 proviennent de sources externes à l'essai.",
  sprintf("- Dans une perspective sociétale, avec les pertes de productivité évaluées par la méthode des coûts de friction, le RCUD diminue légèrement."))
writeLines(lines, "docs/m5_extrait_avis_fr.md")
cat(paste(lines, collapse = "\n"), "\n")
```

```markdown
# Renavex - insuffisance rénale chronique associée au diabète de type 2

*Exercice de cours : scénario simulé. Ceci n'est pas un avis de l'INESSS.*

## Analyse économique

| Élément | Analyse retenue |
|---|---|
| Type d'analyse | Analyse coût-utilité |
| Population | Adultes atteints de diabète de type 2 et d'insuffisance rénale chronique de stade 3 ou 4 |
| Traitements comparés | Soins usuels; inhibiteur du SGLT2 générique ou de marque; Renavex; Renavex en ajout à un inhibiteur du SGLT2 générique |
| Perspective de l'analyse retenue | Système public de santé et de services sociaux (SSSS) |
| Horizon temporel et taux d'actualisation (coûts et effets de santé) | 35 ans (à vie) et 1,5 % |
| Principaux coûts considérés | Acquisition des médicaments, marge bénéficiaire et services professionnels du pharmacien; soins médicaux et hospitaliers; dialyse; soutien à domicile et transport vers la dialyse |
| Utilités | EQ-5D-5L, jeu de valeurs canadien |
| Analyse de l'incertitude | Analyse probabiliste (200 simulations) |

## Résultats (analyse probabiliste)

| Option | Coût moyen ($) | AVAQ | RCUD ($/AVAQ gagnée) |
|---|---|---|---|
| Inhibiteur du SGLT2 générique | 223 507 | 8,887 | Comparateur |
| Renavex + inhibiteur du SGLT2 générique | 236 339 | 9,799 | 14 068 |

En ajout à un inhibiteur du SGLT2 générique, Renavex procure 0,91 AVAQ de plus pour un coût additionnel de 12 832 $, soit un ratio coût-utilité différentiel (RCUD) d'environ 14 100 $ par AVAQ gagnée. Renavex utilisé seul fait l'objet d'une dominance élargie : il n'est pas une option efficiente chez les personnes qui peuvent recevoir un inhibiteur du SGLT2.

Ce ratio se situe sous les repères de 50 000 $ et de 100 000 $ par AVAQ gagnée utilisés pour interpréter les résultats; l'INESSS n'applique pas de seuil décisionnel.

## Incertitudes

- L'effet de l'association repose sur l'hypothèse d'effets multiplicatifs; si les effets se recoupent, le RCUD augmente nettement.
- Les effets de l'inhibiteur du SGLT2 proviennent de sources externes à l'essai.
- Dans une perspective sociétale, avec les pertes de productivité évaluées par la méthode des coûts de friction, le RCUD diminue légèrement.
```

Notice the French conventions the script applies: a space as the thousands separator, a comma as the decimal mark, and the dollar sign after the number with a space ("14 068 $"). These are the details a Quebec reader notices first.

---

## 49.9 Check it in Python (10 min)

```python
"""Day 49: friction cost and human capital valuations recomputed in Python (docs/m5_productivity.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.econ import frontier  # noqa: E402

r = pd.read_csv("docs/m5_productivity.csv")
pr = pd.read_csv("data/productivity_inputs.csv").set_index("item").value
earn = pr.annual_earnings * pr.employment_rate_before_65
for name, extra in (("friction", earn * pr.friction_period_years * r.kf_working), ("human capital", earn * r.ly_kf_working)):
    f = frontier(r.assign(cost=r.cost + extra)[["option", "qaly", "cost"]]).set_index("option")
    print(f"{name:<14} combo ICER {f.icer['Renavex + SGLT2 inhibitor (generic)']:,.0f}")
```

```text
friction       combo ICER 8,938
human capital  combo ICER 5,807
```

### 49.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 49: the INESSS reference case, Quebec costs, friction costs and a notice in French"
```

### Day 49 checklist

- [ ] I can list where INESSS's 2025 guidelines differ from CDA-AMC's reference case
- [ ] I price drugs as the Quebec plan pays them, with markup and dispensing fees
- [ ] I use the SSSS perspective and 1.5% for a drug submission (3% for other interventions)
- [ ] I value productivity with the friction cost method in a Quebec societal analysis
- [ ] I can write the economic summary of a notice in French, with French number formats

## Bloc français (30 min)

**Thème : l'avis de l'INESSS.**

> L'INESSS évalue chaque médicament selon sa valeur thérapeutique, la justesse de son prix, son rapport coût-efficacité et les conséquences de son inscription sur la santé de la population et sur les autres composantes du système. L'analyse est faite dans la perspective du système public de santé et de services sociaux. Il n'y a pas de seuil décisionnel : des repères de 50 000 $ et de 100 000 $ par AVAQ gagnée servent à interpréter le ratio.

| Français | English |
|---|---|
| l'avis au ministre | the notice (recommendation) to the Minister |
| l'inscription sur la Liste | listing on the formulary (the RAMQ List) |
| la valeur thérapeutique | therapeutic value |
| la justesse du prix | whether the price is fair |
| le système de santé et de services sociaux (SSSS) | the health and social services system |
| les services sociaux | social services |
| la méthode des coûts de friction | the friction cost method |
| la méthode du capital humain | the human capital method |
| la marge bénéficiaire du grossiste | the wholesaler's margin |
| les honoraires du pharmacien | the pharmacist's professional fees |
| le repère | the reference point |
| le seuil décisionnel | the decision threshold |

**Exercices**

1. Translate: "For a drug submission, INESSS discounts costs and outcomes at 1.5% a year."
2. Translate: « Les pertes de productivité sont évaluées selon la méthode des coûts de friction. »
3. Write three French sentences explaining to a colleague in Toronto how a Quebec adaptation changes the Renavex result.

<details><summary>Réponses</summary>

1. *Pour une demande d'inscription d'un médicament, l'INESSS actualise les coûts et les effets à 1,5 % par année.*
2. "Productivity losses are valued with the friction cost method."
3. Example: *Au Québec, le médicament coûte plus cher au régime public à cause de la marge et des honoraires, et la dialyse évitée coûte un peu moins. Le ratio de l'association passe donc d'environ 9 900 $ à environ 14 000 $ par AVAQ gagnée. La conclusion ne change pas, mais la négociation de prix part de ce chiffre.*

</details>
