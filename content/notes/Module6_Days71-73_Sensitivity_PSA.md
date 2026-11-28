# DAY 71 — Deterministic Sensitivity Analysis and Threshold Prices

Part B of Module 6 asks how sure we are. The Day 70 model gives one answer: the combination of Renavex and a generic SGLT2 inhibitor at $10,420 per QALY. Every input behind it was estimated with error, and some of the choices behind it could reasonably have been made differently. Today handles both deterministically:

- each input moved across its 95% interval (one-way analysis and a tornado);
- the values at which the decision flips (thresholds);
- the methods and structural choices that an interval cannot describe (scenarios).

Days 72–73 move to the probabilistic analysis, which CDA-AMC's reference case requires.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 71.1 Three kinds of uncertainty |
| 0:30 – 1:10 | 71.2 Inputs, ranges and sources |
| 1:10 – 1:25 | Break |
| 1:25 – 2:05 | 71.3 One-way analysis |
| 2:05 – 2:25 | 71.4 The tornado |
| 2:25 – 2:40 | Break |
| 2:40 – 3:05 | 71.5 Scenarios |
| 3:05 – 3:30 | 71.6 Thresholds |
| 3:30 – 3:50 | 71.7 The shape that moved alone |
| 3:50 – 4:10 | 71.8 Truth check |
| 4:10 – 4:45 | 71.9 Mini-project: the DSA section |
| 4:45 – 5:00 | 71.10 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 71.1 Three kinds of uncertainty (30 min)

- **Parameter uncertainty:** the inputs were estimated from samples (a hazard ratio from 3,000 patients, a utility from their questionnaires). It is described by standard errors and distributions.
- **Structural and methods uncertainty:** choices the data do not settle. Examples are the time horizon, the discount rate, the extrapolating distribution, nine cohorts or every patient. These are described by scenarios.
- **Heterogeneity:** real differences between patients (age, eGFR). This is not uncertainty; it is handled by subgroups or by standardizing over the population, as the model does.

The ISPOR-SMDM task force report on parameter estimation and uncertainty (Briggs and colleagues, 2012) uses these distinctions. The CDA-AMC guidelines ask for a probabilistic base case with scenario analyses run probabilistically (Day 48). One-way analyses remain the clearest way to show *which* inputs matter.

---

## 71.2 Inputs, ranges and sources (40 min)

A one-way range should be the 95% interval implied by the data that estimated the input, not an arbitrary ±20%. Every input below comes with its point estimate, standard error and source. The same numbers become the probabilistic distributions on Day 72.

One detail matters for utilities and costs: each patient contributes several visits, and a patient's visits are not independent. Their standard errors are therefore clustered by patient.

```r
# Standard error of a mean of repeated visits, clustered by patient (CR0): visits of one patient are not
# independent, so the naive sd / sqrt(n) is too small.
clustered_se <- function(x, id) { r <- x - mean(x); sqrt(sum(tapply(r, id, sum)^2)) / length(x) }
```

```r
# Day 71.2: every input with its point estimate, its uncertainty and where both came from. The 95% intervals
# are the ranges for the one-way analysis today and the distributions for the probabilistic analysis (Day 72).
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
tb <- inp$table
write.csv(tb[, c("name", "label", "dist", "point", "se", "se_naive", "low", "high", "source")], "docs/m6_inputs_uncertainty.csv", row.names = FALSE)
cat(sprintf("%-36s%-10s%12s%12s%22s\n", "input", "scale", "point", "SE", "95% interval"))
for (i in seq_len(nrow(tb))) {
  f <- if (tb$point[i] > 100) function(x) dollars(x) else function(x) sprintf("%.4f", x)
  cat(sprintf("%-36s%-10s%12s%12s%12s - %s\n", tb$label[i], tb$dist[i], f(tb$point[i]), sprintf(ifelse(tb$point[i] > 100, "%.0f", "%.4f"), tb$se[i]), f(tb$low[i]), f(tb$high[i])))
}
cat("(lognormal: SE on the log scale)\n")
cat(sprintf("utilities: SE clustered by patient %.4f / %.4f vs naive %.4f / %.4f (CKD / kidney failure)\n",
            tb$se[tb$name == "u_ckd"], tb$se[tb$name == "u_kf"], tb$se_naive[tb$name == "u_ckd"], tb$se_naive[tb$name == "u_kf"]))
b <- decision(run_inputs(inp))
cat(sprintf("base case (Day 70): combination vs generic SGLT2 inhibitor %+.0f costs, %+.4f QALYs, ICER $%s, incremental NMB at $50,000 $%s\n",
            b[["d_cost"]], b[["d_qaly"]], dollars(b[["icer"]]), dollars(b[["inmb"]])))
```

```text
input                               scale            point          SE          95% interval
Renavex HR, kidney failure          lognormal       0.7241      0.1233      0.5687 - 0.9221
Renavex HR, death                   lognormal       0.8686      0.1546      0.6416 - 1.1760
Weibull shape, kidney failure       lognormal       1.1345      0.0580      1.0126 - 1.2710
HR for death after kidney failure   lognormal       2.8472      0.2255      1.8302 - 4.4291
Utility, CKD                        beta            0.8134      0.0028      0.8079 - 0.8187
Utility, kidney failure             beta            0.5938      0.0243      0.5458 - 0.6410
Annual cost, any patient            gamma            3,525         166       3,208 - 3,858
Extra annual cost, Renavex          gamma            1,996         213       1,601 - 2,435
Extra annual cost, kidney failure   gamma           63,207        1601      60,107 - 66,384
SGLT2 inhibitor HR, kidney failure  lognormal       0.8500      0.0630      0.7513 - 0.9617
SGLT2 inhibitor HR, death           lognormal       0.9200      0.0582      0.8209 - 1.0311
(lognormal: SE on the log scale)
utilities: SE clustered by patient 0.0028 / 0.0243 vs naive 0.0021 / 0.0228 (CKD / kidney failure)
base case (Day 70): combination vs generic SGLT2 inhibitor +9543 costs, +0.9158 QALYs, ICER $10,420, incremental NMB at $50,000 $36,249
```

Clustering raises the standard error of the CKD utility by a third (0.0028 against 0.0021).

---

## 71.3 One-way analysis (40 min)

Move one input to each end of its interval, keep the rest at their point values, and record the outcome. The outcome is the **incremental net monetary benefit** of the combination against the generic SGLT2 inhibitor at $50,000 per QALY. That pair is the frontier step that decides the recommendation. The INMB is always used, because ICERs misbehave (see below).

```r
# Put one value of one named input into a copy of the model inputs. The SGLT2 hazard ratios scale every
# option that contains the SGLT2 inhibitor; kf_shape can keep the scale fixed (refit = FALSE) or refit the
# rest of the kidney-failure model to the trial with the shape held there (refit = TRUE).
set_input <- function(inp, name, value, tr = NULL, refit = TRUE) {
  s <- inp$options$kf_hr != 1
  switch(name,
    kf_rx = inp$p$kf_beta[["rx"]] <- log(value),
    death_rx = inp$p$death_beta[["rx"]] <- log(value),
    kf_shape = if (refit) { a <- fit_anchored(tr, value, inp$p$b, inp$p$hr_after_kf); inp$p[c("kf_shape", "kf_scale", "kf_beta")] <- a[c("kf_shape", "kf_scale", "kf_beta")] }
               else inp$p$kf_shape <- value,
    hr_after_kf = inp$p$hr_after_kf <- value,
    u_ckd = inp$u[["no_kf"]] <- value, u_kf = inp$u[["kf"]] <- value,
    c_base = inp$k[["base"]] <- value, c_renavex = inp$k[["renavex"]] <- value, c_dialysis = inp$k[["dialysis"]] <- value,
    sglt2_kf_hr = inp$options$kf_hr[s] <- inp$options$kf_hr[s] * value / inp$sglt2$kf_hr,
    sglt2_death_hr = inp$options$death_hr[s] <- inp$options$death_hr[s] * value / inp$sglt2$death_hr,
    stop("unknown input ", name))
  inp
}

run_inputs <- function(inp, rate = 0.015, horizon = 35) cohort_model(inp$p, inp$cells, inp$options, inp$u, inp$k, rate = rate, horizon = horizon)

# One-way sensitivity analysis: each input at the ends of its 95% interval, the others at their point values.
one_way <- function(inp, tr, wtp = 50000, ranges = inp$table[c("name", "low", "high")]) {
  base <- decision(run_inputs(inp), wtp)
  do.call(rbind, lapply(seq_len(nrow(ranges)), function(i) {
    lo <- decision(run_inputs(set_input(inp, ranges$name[i], ranges$low[i], tr)), wtp)
    hi <- decision(run_inputs(set_input(inp, ranges$name[i], ranges$high[i], tr)), wtp)
    data.frame(name = ranges$name[i], low = ranges$low[i], high = ranges$high[i], inmb_low = lo[["inmb"]], inmb_high = hi[["inmb"]],
               icer_low = lo[["icer"]], icer_high = hi[["icer"]], swing = abs(hi[["inmb"]] - lo[["inmb"]]), base_inmb = base[["inmb"]])
  }))
}
```

```r
# Day 71.3-71.4: one-way sensitivity analysis. Each input at the ends of its 95% interval, everything else at
# its point value; outcome = incremental NMB of the combination vs the generic SGLT2 inhibitor at $50,000.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
ow <- one_way(inp, tr)
ow$label <- inp$table$label[match(ow$name, inp$table$name)]
ow <- ow[order(-ow$swing), ]
write.csv(ow, "docs/m6_one_way.csv", row.names = FALSE)
cat(sprintf("base case incremental NMB at $50,000: $%s\n\n", dollars(ow$base_inmb[1])))
cat(sprintf("%-36s%22s%14s%14s%12s%12s%12s\n", "input", "range", "INMB low", "INMB high", "ICER low", "ICER high", "swing"))
fmt <- function(x) if (abs(x) > 100) dollars(x) else sprintf("%.3f", x)
for (i in seq_len(nrow(ow))) cat(sprintf("%-36s%10s - %-9s%14s%14s%12s%12s%12s\n", ow$label[i], fmt(ow$low[i]), fmt(ow$high[i]), dollars(ow$inmb_low[i]),
                                         dollars(ow$inmb_high[i]), dollars(ow$icer_low[i]), dollars(ow$icer_high[i]), dollars(ow$swing[i])))
```

```text
base case incremental NMB at $50,000: $36,249

input                                                range      INMB low     INMB high    ICER low   ICER high       swing
Renavex HR, kidney failure               0.569 - 0.922            76,471        -8,585     -12,017      65,190      85,056
Renavex HR, death                        0.642 - 1.176            40,222        27,345      29,137     360,193      12,877
Extra annual cost, Renavex               1,601 - 2,435            41,268        30,684       4,940      16,496      10,584
HR for death after kidney failure        1.830 - 4.429            38,914        34,208       4,334      14,609       4,706
SGLT2 inhibitor HR, death                0.821 - 1.031            38,271        34,282       9,274      11,504       3,989
SGLT2 inhibitor HR, kidney failure       0.751 - 0.962            34,839        37,372      11,514       9,554       2,532
Extra annual cost, kidney failure       60,107 - 66,384           35,270        37,251      11,489       9,326       1,981
Utility, kidney failure                  0.546 - 0.641            37,006        35,505      10,251      10,592       1,501
Utility, CKD                             0.808 - 0.819            35,880        36,614      10,505      10,338         734
Annual cost, any patient                 3,208 - 3,858            36,579        35,903      10,059      10,798         676
Weibull shape, kidney failure            1.013 - 1.271            35,155        35,623      11,260      10,831         468
```

Read the second row carefully. If Renavex *raised* the death rate (HR 1.18, the top of its interval), the "ICER" would be $360,193 per QALY, yet the INMB stays positive ($27,345). The combination is then in the south-west quadrant: it loses 0.09 QALYs and *saves* $31,757, because patients who die sooner spend fewer years on drugs and dialysis.

That shows two things:

- An ICER without its quadrant is unreadable, which is why tornados use net benefit.
- In this model a year on dialysis costs more than its QALYs are worth at $50,000 ($66,700 against 0.59 × $50,000). So a treatment that shortens life after kidney failure looks like a saving.

Agencies discuss such "costs of survival" openly. A model that rewards early death should prompt a sentence in the report, not silence.

---

## 71.4 The tornado (20 min)

```r
# Day 71.4: the tornado diagram.
source("r/uncertainty.R")
suppressPackageStartupMessages(library(ggplot2))
ow <- read.csv("docs/m6_one_way.csv"); base <- ow$base_inmb[1]
ow$label <- factor(ow$label, rev(ow$label))
d <- rbind(data.frame(label = ow$label, end = "low end of the interval", lo = pmin(base, ow$inmb_low), hi = pmax(base, ow$inmb_low)),
           data.frame(label = ow$label, end = "high end of the interval", lo = pmin(base, ow$inmb_high), hi = pmax(base, ow$inmb_high)))
g <- ggplot(d) + geom_rect(aes(xmin = lo / 1000, xmax = hi / 1000, ymin = as.numeric(label) - 0.4, ymax = as.numeric(label) + 0.4, fill = end), alpha = 0.85) +
  geom_vline(xintercept = base / 1000, colour = "#e6ebf5", linewidth = 0.4) + geom_vline(xintercept = 0, colour = "#e5484d", linetype = 2) +
  scale_y_continuous(breaks = seq_along(levels(ow$label)), labels = levels(ow$label)) +
  scale_fill_manual(values = c(`low end of the interval` = "#4f9cf9", `high end of the interval` = "#f5a524")) +
  labs(x = "Incremental NMB at $50,000 per QALY ($ thousands): combination vs generic SGLT2 inhibitor", y = NULL, fill = NULL,
       title = "Tornado: each input at the ends of its 95% interval") + theme_minimal(base_size = 12) + theme(legend.position = "bottom")
ggsave("figures/day71_tornado.png", g, width = 9.5, height = 5.5, dpi = 110)
cat("figures/day71_tornado.png written\n")
```

![Tornado diagram: incremental NMB of the combination vs the generic SGLT2 inhibitor](figures/day71_tornado.png)

One input dominates. Renavex's hazard ratio for kidney failure swings the INMB from $76,471 to −$8,585, a range of $85,056; the next input swings it by $12,877. Only this input crosses zero within its interval. Renavex's effect on death and its annual cost come next (swings of $12,877 and $10,584). Everything else, including the dialysis cost of $63,000 a year and the utility after kidney failure, moves the INMB by less than $5,000. A committee needs to know how confident to be about Renavex's effect on kidney failure, and little else.

---

## 71.5 Scenarios (25 min)

```r
# Day 71.5: scenario analyses - methods and structural choices that a 95% interval cannot describe.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
cal <- inp; pc <- load_parameters("docs/m6_calibrated_parameters.csv"); cal$p <- pc
sc <- list(list("base case (Day 70)", inp, 0.015, 35), list("discount 0%", inp, 0, 35), list("discount 3%", inp, 0.03, 35),
           list("horizon 20 years", inp, 0.015, 20), list("horizon 10 years", inp, 0.015, 10),
           list("shapes calibrated to the registry (Day 67)", cal, 0.015, 35))
out <- do.call(rbind, lapply(sc, function(s) { r <- run_inputs(s[[2]], rate = s[[3]], horizon = s[[4]]); d <- decision(r)
  data.frame(scenario = s[[1]], d_cost = d[["d_cost"]], d_qaly = d[["d_qaly"]], icer = d[["icer"]], inmb = d[["inmb"]], best = r$option[d[["best"]]]) }))
pp <- markov_options(tr, inp$p, inp$options, inp$u, inp$k)
dp <- decision(pp)
out <- rbind(out, data.frame(scenario = "every patient instead of nine cohorts (Day 66)", d_cost = dp[["d_cost"]], d_qaly = dp[["d_qaly"]],
                             icer = dp[["icer"]], inmb = dp[["inmb"]], best = pp$option[dp[["best"]]]))
write.csv(out, "docs/m6_scenarios.csv", row.names = FALSE)
cat(sprintf("%-48s%12s%10s%12s%12s   %s\n", "scenario", "d cost", "d QALY", "ICER", "INMB 50k", "best at $50,000"))
for (i in seq_len(nrow(out))) cat(sprintf("%-48s%12s%10.4f%12s%12s   %s\n", out$scenario[i], dollars(out$d_cost[i]), out$d_qaly[i], dollars(out$icer[i]), dollars(out$inmb[i]), out$best[i]))
```

```text
scenario                                              d cost    d QALY        ICER    INMB 50k   best at $50,000
base case (Day 70)                                     9,543    0.9158      10,420      36,249   Renavex + SGLT2 inhibitor (generic)
discount 0%                                           12,976    1.1598      11,188      45,016   Renavex + SGLT2 inhibitor (generic)
discount 3%                                            7,204    0.7345       9,808      29,522   Renavex + SGLT2 inhibitor (generic)
horizon 20 years                                       3,646    0.6665       5,471      29,678   Renavex + SGLT2 inhibitor (generic)
horizon 10 years                                         494    0.2416       2,044      11,588   Renavex + SGLT2 inhibitor (generic)
shapes calibrated to the registry (Day 67)             9,379    0.8887      10,554      35,056   Renavex + SGLT2 inhibitor (generic)
every patient instead of nine cohorts (Day 66)         9,197    0.9091      10,117      36,258   Renavex + SGLT2 inhibitor (generic)
```

The combination stays best at $50,000 in every scenario. Shorter horizons *lower* its ICER (to $2,044 at 10 years): the drug's costs accrue for as long as patients live, and a 10-year model cuts off most of the extra years of life Renavex buys, along with their costs. Two methods choices sit close to the base case:

- the shapes calibrated to the registry ($10,554);
- every patient instead of nine cohorts ($10,117).

---

## 71.6 Thresholds (25 min)

A threshold analysis finds the value of an input at which the decision changes. It is the most useful single number for a committee or a price negotiation.

```r
# Day 71.6: threshold analysis - the value of an input at which the decision changes (incremental NMB = 0 at
# $50,000 and $100,000), for the inputs whose intervals cross zero or come close.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
inmb <- function(nm, x, wtp) decision(run_inputs(set_input(inp, nm, x, tr)), wtp)[["inmb"]]
rows <- list()
for (wtp in c(50000, 100000)) for (nm in c("kf_rx", "c_renavex")) {
  lim <- if (nm == "kf_rx") c(0.5, 0.999) else c(1000, 30000)
  x <- uniroot(function(z) inmb(nm, z, wtp), lim, tol = 1e-8)$root
  rows[[length(rows) + 1]] <- data.frame(input = nm, wtp = wtp, threshold = x, point = inp$table$point[inp$table$name == nm])
}
th <- do.call(rbind, rows)
write.csv(th, "docs/m6_thresholds.csv", row.names = FALSE)
for (i in seq_len(nrow(th))) cat(sprintf("$%s per QALY: %s %s (point estimate %s)\n", dollars(th$wtp[i]),
  ifelse(th$input[i] == "kf_rx", "Renavex's hazard ratio for kidney failure must be below", "Renavex's extra annual cost must be below"),
  ifelse(th$input[i] == "kf_rx", sprintf("%.3f", th$threshold[i]), paste0("$", dollars(th$threshold[i]))),
  ifelse(th$input[i] == "kf_rx", sprintf("%.3f", th$point[i]), paste0("$", dollars(th$point[i])))))
k <- inp$table[inp$table$name == "kf_rx", ]
cat(sprintf("the trial's 95%% interval for that hazard ratio is %.3f to %.3f: P(HR > %.3f) under the lognormal = %.3f\n", k$low, k$high,
            th$threshold[1], 1 - pnorm((log(th$threshold[1]) - log(k$point)) / k$se)))
```

```text
$50,000 per QALY: Renavex's hazard ratio for kidney failure must be below 0.882 (point estimate 0.724)
$50,000 per QALY: Renavex's extra annual cost must be below $4,851 (point estimate $1,996)
$100,000 per QALY: Renavex's hazard ratio for kidney failure must be below 0.991 (point estimate 0.724)
$100,000 per QALY: Renavex's extra annual cost must be below $8,456 (point estimate $1,996)
the trial's 95% interval for that hazard ratio is 0.569 to 0.922: P(HR > 0.882) under the lognormal = 0.055
```

At $50,000 per QALY, the combination remains the better choice as long as Renavex cuts the kidney-failure hazard by at least 12% (HR below 0.882; the trial estimate is 0.724). Under the trial's sampling distribution, the chance that the true HR is above 0.882 is about 5.5%. Day 72 turns that into a full probability.

**Try it (15 min).** Two inputs at once: Renavex's extra annual cost against its hazard ratio for kidney failure. Which option is best at $50,000?

<details><summary>Solution</summary>

```r
# Day 71 Try it: a two-way analysis - Renavex's extra annual cost against its hazard ratio for kidney failure.
# Which option has the highest NMB at $50,000?
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
hrs <- c(0.57, 0.65, 0.72, 0.80, 0.86, 0.92); costs <- c(1000, 2000, 3000, 4000, 6000)
short <- c("standard care" = "Std", "SGLT2 inhibitor (generic)" = "SGLT2", "SGLT2 inhibitor (brand)" = "brand", "Renavex" = "Ren", "Renavex + SGLT2 inhibitor (generic)" = "Combo")
cat(sprintf("%-14s%s\n", "HR \\ cost", paste(sprintf("%9s", paste0("$", dollars(costs))), collapse = "")))
for (h in hrs) {
  b <- sapply(costs, function(cc) { d <- set_input(set_input(inp, "kf_rx", h, tr), "c_renavex", cc, tr); r <- run_inputs(d); short[r$option[which.max(50000 * r$qaly - r$cost)]] })
  cat(sprintf("%-14s%s\n", sprintf("%.2f", h), paste(sprintf("%9s", b), collapse = "")))
}
```

```text
HR \ cost        $1,000   $2,000   $3,000   $4,000   $6,000
0.57              Combo    Combo    Combo    Combo    Combo
0.65              Combo    Combo    Combo    Combo    Combo
0.72              Combo    Combo    Combo    Combo    SGLT2
0.80              Combo    Combo    Combo    SGLT2    SGLT2
0.86              Combo    Combo    SGLT2    SGLT2    SGLT2
0.92              Combo    SGLT2    SGLT2    SGLT2    SGLT2
```

The boundary runs diagonally: a weaker effect needs a lower price. At the trial's effect (0.72) the combination stays best up to an extra $4,000 a year. At the weakest plausible effect (0.92) it needs to cost less than about $2,000. A two-way table like this is often what a pCPA negotiation actually uses: the price that keeps the drug cost-effective across the plausible range of its effect.

</details>

---

## 71.7 The shape that moved alone (20 min)

**Bug of the day.** The Weibull shape of kidney failure is moved to the ends of its interval on its own, with the scale left at its base-case value.

```r
# Day 71.7 bug of the day: the Weibull shape moved to the ends of its interval on its own, with the scale left
# where the base case put it. The curve no longer describes the trial.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
k <- inp$table[inp$table$name == "kf_shape", ]
km <- summary(survfit(Surv(t_kf, kf) ~ 1, data = tr[tr$rx == 0, ]), times = 2)$surv
X <- data.frame(rx = 0, age10 = inp$cells$age10, egfr10 = inp$cells$egfr10)
risk2 <- function(p) sum(inp$cells$weight * (1 - exp(-p$kf_scale * exp(drop(as.matrix(X) %*% p$kf_beta)) * 2^p$kf_shape)))
cat(sprintf("standard care, net risk of kidney failure by 2 years: trial Kaplan-Meier %.3f; base model %.3f\n", 1 - km, risk2(inp$p)))
for (x in c(k$low, k$high)) for (refit in c(FALSE, TRUE)) {
  d <- set_input(inp, "kf_shape", x, tr, refit = refit)
  cat(sprintf("shape %.3f, %-26s risk by 2 years %.3f; risk by 20 years %.3f; incremental NMB $%s\n", x,
              ifelse(refit, "scale refitted to trial:", "scale left alone (bug):"), risk2(d$p),
              sum(inp$cells$weight * (1 - exp(-d$p$kf_scale * exp(drop(as.matrix(X) %*% d$p$kf_beta)) * 20^d$p$kf_shape))),
              dollars(decision(run_inputs(d))[["inmb"]])))
}
```

```text
standard care, net risk of kidney failure by 2 years: trial Kaplan-Meier 0.096; base model 0.097
shape 1.013, scale left alone (bug):    risk by 2 years 0.090; risk by 20 years 0.604; incremental NMB $34,098
shape 1.013, scale refitted to trial:   risk by 2 years 0.098; risk by 20 years 0.636; incremental NMB $35,155
shape 1.271, scale left alone (bug):    risk by 2 years 0.107; risk by 20 years 0.851; incremental NMB $35,295
shape 1.271, scale refitted to trial:   risk by 2 years 0.097; risk by 20 years 0.822; incremental NMB $35,623
```

The shape and scale were estimated together and are correlated (−0.52; Day 72). Move the shape alone and the curve no longer fits the trial: the 2-year risk becomes 0.090 or 0.107, against the trial's 0.096. Refit the scale with the shape held fixed, as Day 67 did, and the 2-year risk stays at 0.097–0.098. The INMB barely changes here either way. The point is that a one-way analysis of a parameter estimated jointly with others tests combinations the data have already ruled out. The probabilistic analysis handles this properly, with a multivariate normal (Day 73).

---

## 71.8 Truth check (20 min)

```r
# Day 71 truth check: do the intervals contain the generator's true values? And the true incremental NMB.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
tb <- inp$table
truth <- c(kf_rx = exp(ti$p$kf_beta[["rx"]]), death_rx = exp(ti$p$death_beta[["rx"]]), kf_shape = ti$p$kf_shape, hr_after_kf = ti$p$hr_after_kf,
           u_ckd = ti$u[["no_kf"]], u_kf = ti$u[["kf"]], c_base = ti$k[["base"]], c_renavex = ti$k[["renavex"]], c_dialysis = ti$k[["dialysis"]])
for (nm in names(truth)) { r <- tb[tb$name == nm, ]
  f <- if (r$point > 100) function(x) dollars(x) else function(x) sprintf("%.3f", x)
  cat(sprintf("%-36s truth %10s; interval %10s - %-10s %s\n", r$label, f(truth[[nm]]), f(r$low), f(r$high), ifelse(truth[[nm]] >= r$low & truth[[nm]] <= r$high, "inside", "OUTSIDE"))) }
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
d <- decision(run_inputs(t))
cat(sprintf("true incremental NMB at $50,000: $%s (model $%s); true ICER $%s\n", dollars(d[["inmb"]]), dollars(decision(run_inputs(inp))[["inmb"]]), dollars(d[["icer"]])))
```

```text
Renavex HR, kidney failure           truth      0.698; interval      0.569 - 0.922      inside
Renavex HR, death                    truth      0.887; interval      0.642 - 1.176      inside
Weibull shape, kidney failure        truth      1.250; interval      1.013 - 1.271      inside
HR for death after kidney failure    truth      3.500; interval      1.830 - 4.429      inside
Utility, CKD                         truth      0.795; interval      0.808 - 0.819      OUTSIDE
Utility, kidney failure              truth      0.516; interval      0.546 - 0.641      OUTSIDE
Annual cost, any patient             truth      3,581; interval      3,208 - 3,858      inside
Extra annual cost, Renavex           truth      2,089; interval      1,601 - 2,435      inside
Extra annual cost, kidney failure    truth     63,304; interval     60,107 - 66,384     inside
true incremental NMB at $50,000: $40,338 (model $36,249); true ICER $8,186
```

The intervals contain the true hazard ratios, shape and costs, but **not the true utilities**: 0.795 against an interval of 0.808–0.819, and 0.516 against 0.546–0.641. The trial's utilities are biased upward, because patients in worse health miss more questionnaires (Day 18). A confidence interval describes sampling error, not bias. No amount of sensitivity analysis around the trial's estimate would reveal it; only a different source (here, the truth) does. In practice, that is why reviewers compare a submission's utilities with published values.

---

## 71.9 Mini-project: the DSA section (35 min)

```r
# Day 71.8 mini-project: the deterministic sensitivity section of the report.
source("r/uncertainty.R")
tb <- read.csv("docs/m6_inputs_uncertainty.csv"); ow <- read.csv("docs/m6_one_way.csv"); sc <- read.csv("docs/m6_scenarios.csv"); th <- read.csv("docs/m6_thresholds.csv")
f <- function(x) ifelse(abs(x) > 100, paste0("$", dollars(x)), sprintf("%.3f", x))
txt <- c("# Deterministic sensitivity analysis (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  sprintf("Outcome: incremental net monetary benefit at $50,000 per QALY of Renavex + generic SGLT2 inhibitor vs the generic SGLT2 inhibitor alone (base case $%s; ICER $%s).",
          dollars(ow$base_inmb[1]), dollars(sc$icer[1])), "",
  "## Inputs and ranges (95% intervals from the data that estimated them)", "",
  "| Input | Point | 95% interval | Source |", "|---|---:|---:|---|",
  sprintf("| %s | %s | %s to %s | %s |", tb$label, f(tb$point), f(tb$low), f(tb$high), tb$source), "",
  "## One-way results (sorted by swing)", "", "| Input | INMB at low end | INMB at high end |", "|---|---:|---:|",
  sprintf("| %s | $%s | $%s |", ow$label, dollars(ow$inmb_low), dollars(ow$inmb_high)), "",
  sprintf("Only Renavex's hazard ratio for kidney failure crosses zero within its interval: the decision changes if it is above %.3f (point %.3f). Renavex's extra annual cost would have to exceed $%s.",
          th$threshold[th$input == "kf_rx" & th$wtp == 50000], th$point[th$input == "kf_rx"][1], dollars(th$threshold[th$input == "c_renavex" & th$wtp == 50000])), "",
  "## Scenarios", "", "| Scenario | ICER | INMB at $50,000 | Best option |", "|---|---:|---:|---|",
  sprintf("| %s | $%s | $%s | %s |", sc$scenario, dollars(sc$icer), dollars(sc$inmb), sc$best), "",
  "One-way analysis ignores correlation and joint uncertainty; the probabilistic analysis (Days 72-73) is the reference case.")
writeLines(txt, "docs/m6_dsa.md")
cat(sprintf("docs/m6_dsa.md written (%d lines)\n", length(txt)))
```

```markdown
# Deterministic sensitivity analysis (course scenario)

*Renavex, its trial and all course values are invented.*

Outcome: incremental net monetary benefit at $50,000 per QALY of Renavex + generic SGLT2 inhibitor vs the generic SGLT2 inhibitor alone (base case $36,249; ICER $10,420).

## Inputs and ranges (95% intervals from the data that estimated them)

| Input | Point | 95% interval | Source |
|---|---:|---:|---|
| Renavex HR, kidney failure | 0.724 | 0.569 to 0.922 | trial, Weibull model (SE of the log HR) |
| Renavex HR, death | 0.869 | 0.642 to 1.176 | trial, Gompertz model (SE of the log HR) |
| Weibull shape, kidney failure | 1.134 | 1.013 to 1.271 | trial, Weibull model (SE of the log shape) |
| HR for death after kidney failure | 2.847 | 1.830 to 4.429 | trial, Cox model with KF as a time-varying covariate |
| Utility, CKD | 0.813 | 0.808 to 0.819 | trial visits, SE clustered by patient |
| Utility, kidney failure | 0.594 | 0.546 to 0.641 | trial visits, SE clustered by patient |
| Annual cost, any patient | $ 3,525 | $ 3,208 to $ 3,858 | trial cost regression, SE clustered by patient |
| Extra annual cost, Renavex | $ 1,996 | $ 1,601 to $ 2,435 | trial cost regression, SE clustered by patient |
| Extra annual cost, kidney failure | $63,207 | $60,107 to $66,384 | trial cost regression, SE clustered by patient |
| SGLT2 inhibitor HR, kidney failure | 0.850 | 0.751 to 0.962 | course input (data/psa_inputs.csv), 95% interval |
| SGLT2 inhibitor HR, death | 0.920 | 0.821 to 1.031 | course input (data/psa_inputs.csv), 95% interval |

## One-way results (sorted by swing)

| Input | INMB at low end | INMB at high end |
|---|---:|---:|
| Renavex HR, kidney failure | $76,471 | $-8,585 |
| Renavex HR, death | $40,222 | $27,345 |
| Extra annual cost, Renavex | $41,268 | $30,684 |
| HR for death after kidney failure | $38,914 | $34,208 |
| SGLT2 inhibitor HR, death | $38,271 | $34,282 |
| SGLT2 inhibitor HR, kidney failure | $34,839 | $37,372 |
| Extra annual cost, kidney failure | $35,270 | $37,251 |
| Utility, kidney failure | $37,006 | $35,505 |
| Utility, CKD | $35,880 | $36,614 |
| Annual cost, any patient | $36,579 | $35,903 |
| Weibull shape, kidney failure | $35,155 | $35,623 |

Only Renavex's hazard ratio for kidney failure crosses zero within its interval: the decision changes if it is above 0.882 (point 0.724). Renavex's extra annual cost would have to exceed $4,851.

## Scenarios

| Scenario | ICER | INMB at $50,000 | Best option |
|---|---:|---:|---|
| base case (Day 70) | $10,420 | $36,249 | Renavex + SGLT2 inhibitor (generic) |
| discount 0% | $11,188 | $45,016 | Renavex + SGLT2 inhibitor (generic) |
| discount 3% | $ 9,808 | $29,522 | Renavex + SGLT2 inhibitor (generic) |
| horizon 20 years | $ 5,471 | $29,678 | Renavex + SGLT2 inhibitor (generic) |
| horizon 10 years | $ 2,044 | $11,588 | Renavex + SGLT2 inhibitor (generic) |
| shapes calibrated to the registry (Day 67) | $10,554 | $35,056 | Renavex + SGLT2 inhibitor (generic) |
| every patient instead of nine cohorts (Day 66) | $10,117 | $36,258 | Renavex + SGLT2 inhibitor (generic) |

One-way analysis ignores correlation and joint uncertainty; the probabilistic analysis (Days 72-73) is the reference case.
```

> **Why it matters at work:** tornado diagrams and threshold prices appear in almost every CDA-AMC pharmacoeconomic review and sponsor submission. Market-access teams use the threshold price and two-way tables to plan pCPA negotiations. Reviewers check that one-way ranges come from the data, not from an arbitrary ±20%.
>
> **Where you'll meet this:** the ISPOR-SMDM report on model parameter estimation and uncertainty (2012); CDA-AMC Guidelines for the Economic Evaluation of Health Technologies (4th edition); the "sensitivity and scenario analyses" sections of CDA-AMC reimbursement reviews

---

## 71.10 Check it in Python, save your work (15 min)

```python
"""Day 71: the tornado's order and the method-of-moments intervals, recomputed from the saved tables."""

import numpy as np
import pandas as pd
from scipy import stats

ow = pd.read_csv("docs/m6_one_way.csv")
swing = (ow.inmb_high - ow.inmb_low).abs()
assert (np.diff(swing) <= 1e-9).all()
print("tornado order:", " > ".join(ow.name))
tb = pd.read_csv("docs/m6_inputs_uncertainty.csv")
for _, r in tb.iterrows():
    if r.dist == "beta":
        a = r.point * (r.point * (1 - r.point) / r.se**2 - 1)
        lo, hi = stats.beta.ppf([0.025, 0.975], a, a * (1 - r.point) / r.point)
    elif r.dist == "gamma":
        lo, hi = stats.gamma.ppf([0.025, 0.975], (r.point / r.se) ** 2, scale=r.se**2 / r.point)
    else:
        lo, hi = np.exp(np.log(r.point) + np.array([-1, 1]) * 1.959964 * r.se)
    print(f"{r['name']:<16} {r.dist:<10} {lo:12.4f} {hi:12.4f}  (R {r.low:.4f} - {r.high:.4f})")
```

```text
tornado order: kf_rx > death_rx > c_renavex > hr_after_kf > sglt2_death_hr > sglt2_kf_hr > c_dialysis > u_kf > u_ckd > c_base > kf_shape
kf_rx            lognormal        0.5687       0.9221  (R 0.5687 - 0.9221)
death_rx         lognormal        0.6416       1.1760  (R 0.6416 - 1.1760)
kf_shape         lognormal        1.0126       1.2710  (R 1.0126 - 1.2710)
hr_after_kf      lognormal        1.8302       4.4291  (R 1.8302 - 4.4291)
u_ckd            beta             0.8079       0.8187  (R 0.8079 - 0.8187)
u_kf             beta             0.5458       0.6410  (R 0.5458 - 0.6410)
c_base           gamma         3207.9347    3857.8111  (R 3207.9347 - 3857.8111)
c_renavex        gamma         1601.1755    2434.5951  (R 1601.1755 - 2434.5951)
c_dialysis       gamma        60107.0596   66384.2262  (R 60107.0596 - 66384.2262)
sglt2_kf_hr      lognormal        0.7513       0.9617  (R 0.7513 - 0.9617)
sglt2_death_hr   lognormal        0.8209       1.0311  (R 0.8209 - 1.0311)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 71: one-way analysis from data-based ranges, tornado, scenarios, thresholds"
```

### Day 71 checklist

- [ ] I separate parameter uncertainty, structural and methods uncertainty, and heterogeneity
- [ ] I take one-way ranges from the data that estimated each input, with clustered standard errors where needed
- [ ] I draw a tornado on net monetary benefit, and read every ICER with its quadrant
- [ ] I find threshold values of the inputs that decide the recommendation
- [ ] I know that confidence intervals describe sampling error, not bias

## Bloc français (30 min)

**Thème : l'analyse de sensibilité déterministe.**

> Le diagramme en tornade montre qu'un seul paramètre domine : le rapport de risques de Renavex pour l'insuffisance rénale. La combinaison reste le meilleur choix à 50 000 $ par AVAQ tant que ce rapport est inférieur à 0,882. Les autres paramètres modifient peu le bénéfice net. Les intervalles de confiance des utilités ne contiennent pas les vraies valeurs, car ils ne décrivent pas le biais.

| Français | English |
|---|---|
| l'analyse de sensibilité déterministe | deterministic sensitivity analysis |
| l'analyse univariée | one-way analysis |
| le diagramme en tornade | the tornado diagram |
| l'analyse de seuil | threshold analysis |
| l'analyse de scénarios | scenario analysis |
| l'incertitude liée aux paramètres | parameter uncertainty |
| l'incertitude structurelle | structural uncertainty |
| l'hétérogénéité | heterogeneity |
| le bénéfice net monétaire différentiel | incremental net monetary benefit |
| le quadrant sud-ouest | the south-west quadrant |
| l'erreur-type groupée | the clustered standard error |
| le biais | bias |

**Exercices**

1. Translate: "A one-way range should come from the data, not from an arbitrary plus or minus 20%."
2. Translate: « Un intervalle de confiance décrit l'erreur d'échantillonnage, pas le biais. »
3. In three French sentences, explain why the tornado uses net monetary benefit rather than the ICER.

<details><summary>Réponses</summary>

1. *L'étendue d'une analyse univariée doit provenir des données, et non d'un écart arbitraire de plus ou moins 20 %.*
2. "A confidence interval describes sampling error, not bias."
3. Example: *Un RCED de 360 000 $ peut signifier qu'on dépense beaucoup par AVAQ gagnée ou qu'on économise beaucoup par AVAQ perdue. Sans le quadrant, le ratio ne se lit pas. Le bénéfice net monétaire, lui, a toujours le même sens : positif, la combinaison est préférable.*

</details>

---

# DAY 72 — Probabilistic Analysis I: Choosing Distributions from Data

The CDA-AMC reference case is probabilistic. The base-case results are expected values over the joint uncertainty in every input, not the model run once at point estimates. Today you give every input a distribution that respects what it is: a probability, a cost, a hazard ratio, a set of correlated coefficients, a set of shares. You set its parameters from the data that estimated it, then run 1,000 draws through the Day 70 model. The draws are only as honest as the standard errors behind them, and the bug of the day shows how easily they go wrong.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 72.1 Why probabilistic |
| 0:25 – 1:05 | 72.2 Which distribution for which input |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 72.3 Method of moments |
| 1:50 – 2:20 | 72.4 Correlated coefficients and Dirichlet weights |
| 2:20 – 2:35 | Break |
| 2:35 – 3:10 | 72.5 1,000 draws |
| 3:10 – 3:30 | 72.6 The cost-effectiveness plane |
| 3:30 – 3:50 | 72.7 Spread or uncertainty? |
| 3:50 – 4:10 | 72.8 Truth check |
| 4:10 – 4:45 | 72.9 Mini-project: the PSA input table |
| 4:45 – 5:00 | 72.10 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 72.1 Why probabilistic (25 min)

Two reasons:

1. **The decision maker needs to know how likely a decision is to be wrong,** and what being wrong would cost. Day 77 turns this into the value of information.
2. **The model is nonlinear.** The expected value of its outputs over the uncertain inputs is not the model evaluated at the expected inputs. The difference can be small or large; only the probabilistic analysis tells you which.

---

## 72.2 Which distribution for which input (40 min)

| Input | Constraint | Distribution |
|---|---|---|
| probability, utility | between 0 and 1 | beta |
| cost | positive, often skewed | gamma (or lognormal) |
| hazard ratio, Weibull shape | positive, estimated on the log scale | lognormal |
| regression coefficients estimated together | correlated | multivariate normal, on the scale they were estimated |
| shares that must add to 1 (case mix, multinomial transitions) | sum to 1 | Dirichlet |

These rules come from Briggs, Claxton and Sculpher's *Decision Modelling for Health Economic Evaluation* and the ISPOR-SMDM report. A utility drawn from a normal can exceed 1, and a cost drawn from a normal can be negative. Both happen in real submissions, and reviewers notice.

---

## 72.3 Method of moments (30 min)

Each distribution's parameters are chosen so that its mean and standard deviation equal the estimate and its standard error.

- **Beta:** α = m (m(1 − m)/se² − 1), β = α(1 − m)/m.
- **Gamma:** shape = (m/se)², rate = m/se².
- **Lognormal (HRs):** the standard error is already on the log scale.

```r
# Method of moments. Lognormal: the SE is already on the log scale (log HRs, log shape).
beta_par <- function(m, se) { a <- m * (m * (1 - m) / se^2 - 1); c(a = a, b = a * (1 - m) / m) }
gamma_par <- function(m, se) c(shape = (m / se)^2, rate = m / se^2)
dist_ci <- function(dist, m, se, q = c(0.025, 0.975)) switch(dist,
  lognormal = exp(log(m) + qnorm(q) * se),
  beta = { b <- beta_par(m, se); qbeta(q, b[["a"]], b[["b"]]) },
  gamma = { g <- gamma_par(m, se); qgamma(q, g[["shape"]], g[["rate"]]) },
  normal = m + qnorm(q) * se)
```

```r
# Day 72.2-72.4: a distribution for every input, with parameters from its estimate and standard error
# (method of moments), plus the survival models' coefficients as multivariate normals and the cohort weights
# as a Dirichlet.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); tb <- inp$table
rows <- lapply(seq_len(nrow(tb)), function(i) {
  r <- tb[i, ]
  par <- switch(r$dist, lognormal = sprintf("meanlog %.4f, sdlog %.4f", log(r$point), r$se),
                beta = { b <- beta_par(r$point, r$se); sprintf("alpha %.1f, beta %.1f", b[["a"]], b[["b"]]) },
                gamma = { g <- gamma_par(r$point, r$se); sprintf("shape %.1f, rate %.5f", g[["shape"]], g[["rate"]]) })
  data.frame(name = r$name, label = r$label, dist = r$dist, point = r$point, se = r$se, parameters = par, low = r$low, high = r$high)
})
d <- do.call(rbind, rows)
cat(sprintf("%-36s%-10s%-34s\n", "input", "dist", "parameters"))
for (i in seq_len(nrow(d))) cat(sprintf("%-36s%-10s%-34s\n", d$label[i], d$dist[i], d$parameters[i]))
k <- inp$fits$kf; de <- inp$fits$death
cat("\nkidney-failure model (Weibull PH), correlation of the transformed coefficients:\n"); print(round(cov2cor(k$cov), 2))
cat("\ndeath model (Gompertz, shape fixed), correlation:\n"); print(round(cov2cor(de$cov), 2))
cat(sprintf("\ncohort weights: Dirichlet with the nine cohorts' patient counts (%s)\n", paste(inp$cells$n, collapse = ", ")))
d <- rbind(d, data.frame(name = c("kf_model", "death_model", "cohort_weights"), label = c("Kidney-failure model coefficients", "Death model coefficients", "Cohort weights"),
                         dist = c("multivariate normal", "multivariate normal", "Dirichlet"), point = NA, se = NA,
                         parameters = c("flexsurv estimates and covariance (log shape, log scale, rx, age10, egfr10)", "flexsurv estimates and covariance (log rate, rx, age10, egfr10)",
                                        paste("alpha =", paste(inp$cells$n, collapse = ", "))), low = NA, high = NA))
write.csv(d, "docs/m6_psa_distributions.csv", row.names = FALSE)
```

```text
input                               dist      parameters                        
Renavex HR, kidney failure          lognormal meanlog -0.3228, sdlog 0.1233     
Renavex HR, death                   lognormal meanlog -0.1408, sdlog 0.1546     
Weibull shape, kidney failure       lognormal meanlog 0.1262, sdlog 0.0580      
HR for death after kidney failure   lognormal meanlog 1.0463, sdlog 0.2255      
Utility, CKD                        beta      alpha 16199.6, beta 3717.5        
Utility, kidney failure             beta      alpha 242.5, beta 165.8           
Annual cost, any patient            gamma     shape 452.0, rate 0.12822         
Extra annual cost, Renavex          gamma     shape 88.0, rate 0.04408          
Extra annual cost, kidney failure   gamma     shape 1557.8, rate 0.02465        
SGLT2 inhibitor HR, kidney failure  lognormal meanlog -0.1625, sdlog 0.0630     
SGLT2 inhibitor HR, death           lognormal meanlog -0.0834, sdlog 0.0582     

kidney-failure model (Weibull PH), correlation of the transformed coefficients:
       shape scale    rx age10 egfr10
shape   1.00 -0.52 -0.01  0.01   0.00
scale  -0.52  1.00 -0.55 -0.01   0.05
rx     -0.01 -0.55  1.00  0.01   0.00
age10   0.01 -0.01  0.01  1.00   0.02
egfr10  0.00  0.05  0.00  0.02   1.00

death model (Gompertz, shape fixed), correlation:
        rate    rx age10 egfr10
rate    1.00 -0.62 -0.43  -0.01
rx     -0.62  1.00  0.00  -0.03
age10  -0.43  0.00  1.00  -0.01
egfr10 -0.01 -0.03 -0.01   1.00

cohort weights: Dirichlet with the nine cohorts' patient counts (190, 213, 336, 362, 377, 519, 279, 308, 416)
```

---

## 72.4 Correlated coefficients and Dirichlet weights (30 min)

The survival models' coefficients were estimated together, and the output shows they are correlated:

- the Weibull log-shape and log-scale at −0.52;
- the log-scale and Renavex's coefficient at −0.55;
- in the death model, the log-rate and Renavex's coefficient at −0.62.

Drawing them from a multivariate normal with the estimated covariance keeps every drawn curve consistent with the trial.

The nine cohort weights are shares estimated from 3,000 patients. A Dirichlet with parameters equal to the cohorts' patient counts describes their uncertainty and always adds to 1.

```r
# Draws for the probabilistic analysis (Days 72-73).
#   survival models: multivariate normal on flexsurv's transformed scale (correlated = FALSE draws each
#     coefficient from its own normal, ignoring the covariance: Day 73's comparison)
#   HR after kidney failure, SGLT2 HRs: lognormal; utilities: beta (utility_se: "cluster", "naive", or
#     "sd" = the patient-level SD, Day 72's bug); costs: gamma, or multivariate normal regression coefficients
#     (costs = "mvn"); cohort weights: Dirichlet with the cohorts' patient counts (weights = "dirichlet").
psa_draws <- function(inp, n, seed = 2026, correlated = TRUE, utility_se = "cluster", costs = "gamma", weights = "dirichlet") {
  set.seed(seed)
  tb <- inp$table; g <- function(nm, col = "point") tb[[col]][tb$name == nm]
  mv <- function(fit, keep) {
    mu <- fit$res.t[keep, "est"]; S <- fit$cov[keep, keep]
    if (correlated) MASS::mvrnorm(n, mu, S) else sapply(keep, function(j) rnorm(n, mu[[j]], sqrt(S[j, j])))
  }
  kf <- mv(inp$fits$kf, rownames(inp$fits$kf$res.t))
  de <- mv(inp$fits$death, setdiff(rownames(inp$fits$death$res.t), "shape"))
  ln <- function(nm) exp(rnorm(n, log(g(nm)), g(nm, "se")))
  hr <- ln("hr_after_kf"); s_kf <- ln("sglt2_kf_hr"); s_de <- ln("sglt2_death_hr")
  se_col <- switch(utility_se, cluster = "se", naive = "se_naive", sd = "sd_patient")
  bd <- function(nm) { b <- beta_par(g(nm), g(nm, se_col)); rbeta(n, b[["a"]], b[["b"]]) }
  u0 <- bd("u_ckd"); u1 <- bd("u_kf")
  if (costs == "gamma") {
    gd <- function(nm) { q <- gamma_par(g(nm), g(nm, "se")); rgamma(n, q[["shape"]], q[["rate"]]) }
    kc <- cbind(gd("c_base"), gd("c_renavex"), gd("c_dialysis"))
  } else kc <- MASS::mvrnorm(n, coef(inp$cost_fit), inp$cost_vcov)
  w <- if (weights == "dirichlet") { x <- sapply(inp$cells$n, function(a) rgamma(n, a)); x / rowSums(x) } else matrix(inp$cells$weight, n, nrow(inp$cells), byrow = TRUE)
  lapply(seq_len(n), function(i) {
    d <- inp
    d$p$kf_shape <- exp(kf[i, "shape"]); d$p$kf_scale <- exp(kf[i, "scale"]); d$p$kf_beta <- kf[i, c("rx", "age10", "egfr10")]
    d$p$death_rate <- exp(de[i, "rate"]); d$p$death_beta <- de[i, c("rx", "age10", "egfr10")]; d$p$hr_after_kf <- hr[i]
    d$u <- c(no_kf = u0[i], kf = u1[i]); d$k <- c(base = unname(kc[i, 1]), renavex = unname(kc[i, 2]), dialysis = unname(kc[i, 3]))
    d <- set_input(d, "sglt2_kf_hr", s_kf[i]); d <- set_input(d, "sglt2_death_hr", s_de[i])
    d$cells$weight <- w[i, ]
    d
  })
}
```

```r
# Day 72.4: what the draws look like.
source("r/uncertainty.R")
suppressPackageStartupMessages(library(ggplot2))
pr <- read.csv("docs/m6_psa_parameters.csv")
lab <- c(renavex_kf_hr = "Renavex HR, kidney failure (lognormal)", u_kf = "Utility, kidney failure (beta)",
         c_dialysis = "Extra annual cost, kidney failure (gamma)", weight_cell1 = "Weight, cohort 'under 60, eGFR under 35' (Dirichlet)")
d <- do.call(rbind, lapply(names(lab), function(n) data.frame(input = lab[[n]], value = pr[[n]])))
g <- ggplot(d, aes(value)) + geom_histogram(bins = 40, fill = "#4f9cf9", colour = NA) + facet_wrap(~input, scales = "free", ncol = 2) +
  labs(x = NULL, y = "Draws", title = "1,000 draws of four inputs") + theme_minimal(base_size = 11)
ggsave("figures/day72_distributions.png", g, width = 9, height = 5.5, dpi = 110)
cat("figures/day72_distributions.png written\n")
```

![Draws of four inputs](figures/day72_distributions.png)

**Try it (15 min).** How much uncertainty do the cohort weights add? Compare Dirichlet weights with fixed ones.

<details><summary>Solution</summary>

```r
# Day 72 Try it: how much uncertainty do the cohort weights add? Compare Dirichlet weights with fixed ones.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
for (w in c("dirichlet", "fixed")) {
  di <- draw_inmb(run_psa_m6(psa_draws(inp, 1000, seed = 2026, weights = w)))
  cat(sprintf("%-10s SD of incremental NMB $%s; SD of incremental QALYs %.4f\n", w, dollars(sd(di$inmb)), sd(di$d_qaly)))
}
cat("With 3,000 patients the case mix is known precisely; the weights matter when cohorts are small (a subgroup analysis).\n")
```

```text
dirichlet  SD of incremental NMB $22,867; SD of incremental QALYs 0.5398
fixed      SD of incremental NMB $22,843; SD of incremental QALYs 0.5397
With 3,000 patients the case mix is known precisely; the weights matter when cohorts are small (a subgroup analysis).
```

Almost none: the SD of the incremental NMB is $22,867 with uncertain weights and $22,843 without. With 3,000 patients the case mix is known precisely. The Dirichlet matters when the shares come from small numbers: a subgroup, a market-share survey, transitions observed in a few dozen patients.

</details>

---

## 72.5 1,000 draws (35 min)

```r
# Day 72.5: the probabilistic analysis - 1,000 draws of every input together, five options each.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
draws <- psa_draws(inp, 1000, seed = 2026)
t0 <- Sys.time(); ps <- run_psa_m6(draws); el <- as.numeric(Sys.time() - t0, units = "secs")
write.csv(ps, "docs/m6_psa_draws.csv", row.names = FALSE)
pr <- do.call(rbind, lapply(seq_along(draws), function(i) { d <- draws[[i]]
  data.frame(draw = i, renavex_kf_hr = exp(d$p$kf_beta[["rx"]]), kf_shape = d$p$kf_shape, u_kf = d$u[["kf"]], c_dialysis = d$k[["dialysis"]],
             weight_cell1 = d$cells$weight[1]) }))
write.csv(pr, "docs/m6_psa_parameters.csv", row.names = FALSE)
cat(sprintf("1,000 draws x 5 options in %.0f seconds (2 cores)\n\n", el))
det <- run_inputs(inp)
m <- aggregate(cbind(cost, qaly) ~ option, ps, mean); m <- m[match(det$option, m$option), ]
cat(sprintf("%-38s%14s%12s%14s%12s\n", "option", "E[cost]", "E[QALYs]", "deterministic", "QALYs"))
for (i in seq_len(nrow(m))) cat(sprintf("%-38s%14s%12.4f%14s%12.4f\n", m$option[i], dollars(m$cost[i]), m$qaly[i], dollars(det$cost[i]), det$qaly[i]))
f <- frontier(m)
cat(sprintf("\nprobabilistic frontier: %s\n", paste(sprintf("%s%s", f$option[f$status == "frontier"], ifelse(is.na(f$icer[f$status == "frontier"]), "", paste0(" ($", dollars(f$icer[f$status == "frontier"]), ")"))), collapse = " > ")))
di <- draw_inmb(ps)
cat(sprintf("combination vs generic SGLT2 inhibitor: E[d cost] $%s (95%% %s to %s), E[d QALY] %.3f (%.3f to %.3f)\n", dollars(mean(di$d_cost)),
            dollars(quantile(di$d_cost, .025)), dollars(quantile(di$d_cost, .975)), mean(di$d_qaly), quantile(di$d_qaly, .025), quantile(di$d_qaly, .975)))
cat(sprintf("probabilistic ICER (ratio of means) $%s vs deterministic $%s; incremental NMB at $50,000 $%s (95%% %s to %s); P(INMB > 0) %.3f\n",
            dollars(mean(di$d_cost) / mean(di$d_qaly)), dollars(decision(det)[["icer"]]), dollars(mean(di$inmb)),
            dollars(quantile(di$inmb, .025)), dollars(quantile(di$inmb, .975)), mean(di$inmb > 0)))
```

```text
1,000 draws x 5 options in 25 seconds (2 cores)

option                                       E[cost]    E[QALYs] deterministic       QALYs
standard care                                223,287      8.3688       221,685      8.3818
SGLT2 inhibitor (generic)                    222,636      8.8541       221,185      8.8756
SGLT2 inhibitor (brand)                      230,202      8.8541       228,764      8.8756
Renavex                                      232,350      9.2744       230,396      9.2893
Renavex + SGLT2 inhibitor (generic)          232,511      9.7679       230,729      9.7914

probabilistic frontier: SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic) ($10,807)
combination vs generic SGLT2 inhibitor: E[d cost] $9,876 (95% -46,299 to 63,373), E[d QALY] 0.914 (-0.127 to 1.955)
probabilistic ICER (ratio of means) $10,807 vs deterministic $10,420; incremental NMB at $50,000 $35,813 (95% -9,881 to 83,556); P(INMB > 0) 0.940
```

The probabilistic results are close to the deterministic ones, but not equal. Expected costs are $1,400–$2,000 higher for every option, and the probabilistic ICER is $10,807 against $10,420. This is the nonlinearity of 72.1: averaging the model's outputs over the draws is not the same as running the model once at the average inputs. The frontier is unchanged.

The combination's INMB at $50,000 is $35,813, with a 95% interval from −$9,881 to $83,556. It beats the generic SGLT2 inhibitor in 94.0% of draws.

---

## 72.6 The cost-effectiveness plane (20 min)

```r
# Day 72.6: the incremental cost-effectiveness plane, combination vs generic SGLT2 inhibitor.
source("r/uncertainty.R")
suppressPackageStartupMessages(library(ggplot2))
di <- draw_inmb(read.csv("docs/m6_psa_draws.csv"))
g <- ggplot(di, aes(d_qaly, d_cost / 1000)) + geom_hline(yintercept = 0, colour = "#9aa6bf") + geom_vline(xintercept = 0, colour = "#9aa6bf") +
  geom_point(alpha = 0.35, size = 1.2, colour = "#4f9cf9") + geom_abline(slope = 50, intercept = 0, colour = "#e5484d", linetype = 2) +
  annotate("point", x = mean(di$d_qaly), y = mean(di$d_cost) / 1000, colour = "#f5a524", size = 3.5) +
  labs(x = "Incremental QALYs", y = "Incremental cost ($ thousands)", title = "1,000 draws: combination vs generic SGLT2 inhibitor (dashed: $50,000 per QALY)") +
  theme_minimal(base_size = 12)
ggsave("figures/day72_ce_plane.png", g, width = 9, height = 5.5, dpi = 110)
cat(sprintf("figures/day72_ce_plane.png written; quadrants NE %.3f, SE %.3f, NW %.3f, SW %.3f\n", mean(di$d_qaly > 0 & di$d_cost > 0), mean(di$d_qaly > 0 & di$d_cost <= 0),
            mean(di$d_qaly <= 0 & di$d_cost > 0), mean(di$d_qaly <= 0 & di$d_cost <= 0)))
```

```text
figures/day72_ce_plane.png written; quadrants NE 0.645, SE 0.314, NW 0.003, SW 0.038
```

![1,000 draws on the incremental cost-effectiveness plane](figures/day72_ce_plane.png)

Almost a third of draws (31.4%) are in the south-east quadrant, where the combination both saves money and gains QALYs. In those draws, kidney failure is prevented often enough that dialysis savings exceed the drug's cost. A further 3.8% are in the south-west quadrant (Day 71's shorter-lives effect). The cloud is wide in both directions, but 94% of it lies below the $50,000 line.

---

## 72.7 Spread or uncertainty? (20 min)

**Bug of the day.** The utilities' beta distributions are built from the patient-level standard deviation (how much patients differ) instead of the standard error of the mean (how uncertain the average is).

```r
# Day 72.7 bug of the day: the utilities' beta distributions built from the patient-level SD (how much
# patients differ) instead of the standard error (how uncertain the mean is).
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); tb <- inp$table
for (nm in c("u_ckd", "u_kf")) { r <- tb[tb$name == nm, ]
  cat(sprintf("%-24s mean %.3f; SE %.4f; patient SD %.3f -> 95%% of draws: right %.3f - %.3f, bug %.3f - %.3f\n", r$label, r$point, r$se, r$sd_patient,
              qbeta(.025, beta_par(r$point, r$se)[1], beta_par(r$point, r$se)[2]), qbeta(.975, beta_par(r$point, r$se)[1], beta_par(r$point, r$se)[2]),
              qbeta(.025, beta_par(r$point, r$sd_patient)[1], beta_par(r$point, r$sd_patient)[2]), qbeta(.975, beta_par(r$point, r$sd_patient)[1], beta_par(r$point, r$sd_patient)[2]))) }
for (s in c("cluster", "sd")) {
  di <- draw_inmb(run_psa_m6(psa_draws(inp, 500, seed = 72, utility_se = s)))
  cat(sprintf("%-10s 500 draws: SD of incremental NMB $%s; P(INMB > 0) %.3f\n",
              s, dollars(sd(di$inmb)), mean(di$inmb > 0)))
}
d <- psa_draws(inp, 2000, seed = 72, utility_se = "sd")
cat(sprintf("with the bug, %.1f%% of draws value a year with kidney failure above a year with CKD\n", 100 * mean(sapply(d, function(x) x$u[["kf"]] > x$u[["no_kf"]]))))
```

```text
Utility, CKD             mean 0.813; SE 0.0028; patient SD 0.169 -> 95% of draws: right 0.808 - 0.819, bug 0.384 - 0.997
Utility, kidney failure  mean 0.594; SE 0.0243; patient SD 0.275 -> 95% of draws: right 0.546 - 0.641, bug 0.065 - 0.988
cluster    500 draws: SD of incremental NMB $24,027; P(INMB > 0) 0.942
sd         500 draws: SD of incremental NMB $28,965; P(INMB > 0) 0.914
with the bug, 24.1% of draws value a year with kidney failure above a year with CKD
```

With the bug, the CKD utility ranges from 0.38 to 1.00 and the kidney-failure utility from 0.07 to 0.99. In 24.1% of draws, a year on dialysis is worth more than a year without kidney failure. The model's uncertainty is inflated by heterogeneity, which is not uncertainty (71.1). The SD of the INMB rises by a fifth and the probability that the combination is better falls from 0.94 to 0.91. Always ask of a standard deviation: of what?

---

## 72.8 Truth check (20 min)

```r
# Day 72 truth check: where do the true increments fall in the PSA's distribution?
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
di <- draw_inmb(read.csv("docs/m6_psa_draws.csv"))
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
d <- decision(run_inputs(t))
for (x in list(c("d_cost", "incremental cost"), c("d_qaly", "incremental QALYs"), c("inmb", "incremental NMB at $50,000"))) {
  cat(sprintf("%-28s truth %10s; PSA mean %10s, 95%% %10s to %-10s truth at percentile %.0f\n", x[2],
              if (x[1] == "d_qaly") sprintf("%.3f", d[[x[1]]]) else dollars(d[[x[1]]]),
              if (x[1] == "d_qaly") sprintf("%.3f", mean(di[[x[1]]])) else dollars(mean(di[[x[1]]])),
              if (x[1] == "d_qaly") sprintf("%.3f", quantile(di[[x[1]]], .025)) else dollars(quantile(di[[x[1]]], .025)),
              if (x[1] == "d_qaly") sprintf("%.3f", quantile(di[[x[1]]], .975)) else dollars(quantile(di[[x[1]]], .975)), 100 * mean(di[[x[1]]] < d[[x[1]]])))
}
```

```text
incremental cost             truth      7,898; PSA mean      9,876, 95%    -46,299 to 63,373     truth at percentile 46
incremental QALYs            truth      0.965; PSA mean      0.914, 95%     -0.127 to 1.955      truth at percentile 54
incremental NMB at $50,000   truth     40,338; PSA mean     35,813, 95%     -9,881 to 83,556     truth at percentile 57
```

The true incremental cost, QALYs and INMB all fall near the middle of the PSA's distributions (percentiles 46, 54 and 57). The probabilistic analysis is well calibrated for the *increments*, even though Day 71 showed that the utility *levels* are biased. Biases common to both options largely cancel in the comparison. That is lucky here, not guaranteed.

---

## 72.9 Mini-project: the PSA input table (35 min)

```r
# Day 72.8 mini-project: the PSA input table - every input, its distribution, parameters and source.
source("r/uncertainty.R")
d <- read.csv("docs/m6_psa_distributions.csv"); tb <- read.csv("docs/m6_inputs_uncertainty.csv")
d$source <- tb$source[match(d$name, tb$name)]
d$source[is.na(d$source)] <- c("trial, flexsurv fit", "trial, flexsurv fit", "trial, patients per cohort")
f <- function(x) ifelse(is.na(x), "", ifelse(abs(x) > 100, paste0("$", dollars(x)), sprintf("%.3f", x)))
txt <- c("# Probabilistic analysis: inputs and distributions (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  "| Input | Distribution | Point | 95% interval | Parameters | Source |", "|---|---|---:|---:|---|---|",
  sprintf("| %s | %s | %s | %s | %s | %s |", d$label, d$dist, f(d$point), ifelse(is.na(d$low), "", paste(f(d$low), "to", f(d$high))), d$parameters, d$source), "",
  "Rules used: probabilities and utilities between 0 and 1 → beta; costs (positive, skewed) → gamma; hazard ratios and shapes → lognormal; regression coefficients estimated together → multivariate normal on the scale they were estimated; shares that must add to 1 → Dirichlet. Parameters by the method of moments from each estimate and its standard error (clustered by patient where patients contribute several records).",
  "", "Not varied: the Gompertz shape of death (external, structural: see the scenarios), the discount rate and horizon (methods choices).")
writeLines(txt, "docs/m6_psa_inputs.md")
cat(sprintf("docs/m6_psa_inputs.md written (%d lines)\n", length(txt)))
```

```markdown
# Probabilistic analysis: inputs and distributions (course scenario)

*Renavex, its trial and all course values are invented.*

| Input | Distribution | Point | 95% interval | Parameters | Source |
|---|---|---:|---:|---|---|
| Renavex HR, kidney failure | lognormal | 0.724 | 0.569 to 0.922 | meanlog -0.3228, sdlog 0.1233 | trial, Weibull model (SE of the log HR) |
| Renavex HR, death | lognormal | 0.869 | 0.642 to 1.176 | meanlog -0.1408, sdlog 0.1546 | trial, Gompertz model (SE of the log HR) |
| Weibull shape, kidney failure | lognormal | 1.134 | 1.013 to 1.271 | meanlog 0.1262, sdlog 0.0580 | trial, Weibull model (SE of the log shape) |
| HR for death after kidney failure | lognormal | 2.847 | 1.830 to 4.429 | meanlog 1.0463, sdlog 0.2255 | trial, Cox model with KF as a time-varying covariate |
| Utility, CKD | beta | 0.813 | 0.808 to 0.819 | alpha 16199.6, beta 3717.5 | trial visits, SE clustered by patient |
| Utility, kidney failure | beta | 0.594 | 0.546 to 0.641 | alpha 242.5, beta 165.8 | trial visits, SE clustered by patient |
| Annual cost, any patient | gamma | $ 3,525 | $ 3,208 to $ 3,858 | shape 452.0, rate 0.12822 | trial cost regression, SE clustered by patient |
| Extra annual cost, Renavex | gamma | $ 1,996 | $ 1,601 to $ 2,435 | shape 88.0, rate 0.04408 | trial cost regression, SE clustered by patient |
| Extra annual cost, kidney failure | gamma | $63,207 | $60,107 to $66,384 | shape 1557.8, rate 0.02465 | trial cost regression, SE clustered by patient |
| SGLT2 inhibitor HR, kidney failure | lognormal | 0.850 | 0.751 to 0.962 | meanlog -0.1625, sdlog 0.0630 | course input (data/psa_inputs.csv), 95% interval |
| SGLT2 inhibitor HR, death | lognormal | 0.920 | 0.821 to 1.031 | meanlog -0.0834, sdlog 0.0582 | course input (data/psa_inputs.csv), 95% interval |
| Kidney-failure model coefficients | multivariate normal |  |  | flexsurv estimates and covariance (log shape, log scale, rx, age10, egfr10) | trial, flexsurv fit |
| Death model coefficients | multivariate normal |  |  | flexsurv estimates and covariance (log rate, rx, age10, egfr10) | trial, flexsurv fit |
| Cohort weights | Dirichlet |  |  | alpha = 190, 213, 336, 362, 377, 519, 279, 308, 416 | trial, patients per cohort |

Rules used: probabilities and utilities between 0 and 1 → beta; costs (positive, skewed) → gamma; hazard ratios and shapes → lognormal; regression coefficients estimated together → multivariate normal on the scale they were estimated; shares that must add to 1 → Dirichlet. Parameters by the method of moments from each estimate and its standard error (clustered by patient where patients contribute several records).

Not varied: the Gompertz shape of death (external, structural: see the scenarios), the discount rate and horizon (methods choices).
```

> **Why it matters at work:** the table of PSA inputs, distributions and sources is a required part of every CDA-AMC submission and the first thing a reviewer checks. Wrong distributions (normal utilities, SDs in place of SEs, independent draws of correlated coefficients) are among the most common critiques in published reviews.
>
> **Where you'll meet this:** Briggs, Claxton and Sculpher, *Decision Modelling for Health Economic Evaluation* (chapter on probabilistic analysis); the ISPOR-SMDM parameter estimation and uncertainty report (2012); CDA-AMC Guidelines, 4th edition (probabilistic reference case)

---

## 72.10 Check it in Python, save your work (15 min)

```python
"""Day 72: the method-of-moments parameters and the PSA summary, recomputed."""

import numpy as np
import pandas as pd

d = pd.read_csv("docs/m6_psa_distributions.csv")
for _, r in d[d.dist.isin(["beta", "gamma"])].iterrows():
    if r.dist == "beta":
        a = r.point * (r.point * (1 - r.point) / r.se**2 - 1)
        print(f"{r['name']:<12} alpha {a:.1f}, beta {a * (1 - r.point) / r.point:.1f}   (R: {r.parameters})")
    else:
        print(f"{r['name']:<12} shape {(r.point / r.se) ** 2:.1f}, rate {r.point / r.se**2:.5f}   (R: {r.parameters})")
ps = pd.read_csv("docs/m6_psa_draws.csv")
w = ps.pivot(index="draw", columns="option", values=["cost", "qaly"])
c, s = "Renavex + SGLT2 inhibitor (generic)", "SGLT2 inhibitor (generic)"
inmb = 50000 * (w["qaly"][c] - w["qaly"][s]) - (w["cost"][c] - w["cost"][s])
print(f"incremental NMB at $50,000: mean {inmb.mean():,.0f}; P(> 0) {(inmb > 0).mean():.3f}")
```

```text
u_ckd        alpha 16199.6, beta 3717.5   (R: alpha 16199.6, beta 3717.5)
u_kf         alpha 242.5, beta 165.8   (R: alpha 242.5, beta 165.8)
c_base       shape 452.0, rate 0.12822   (R: shape 452.0, rate 0.12822)
c_renavex    shape 88.0, rate 0.04408   (R: shape 88.0, rate 0.04408)
c_dialysis   shape 1557.8, rate 0.02465   (R: shape 1557.8, rate 0.02465)
incremental NMB at $50,000: mean 35,813; P(> 0) 0.940
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 72: distributions from data - beta, gamma, lognormal, multivariate normal, Dirichlet; 1,000 draws"
```

### Day 72 checklist

- [ ] I choose each input's distribution from what it is: beta, gamma, lognormal, multivariate normal, Dirichlet
- [ ] I set parameters by the method of moments from an estimate and its standard error
- [ ] I draw jointly estimated coefficients from a multivariate normal on their estimation scale
- [ ] I use standard errors, never patient-level standard deviations, for parameter uncertainty
- [ ] I report expected costs and QALYs, and know why they differ from the deterministic results

## Bloc français (30 min)

**Thème : les distributions de l'analyse probabiliste.**

> Chaque paramètre suit une distribution adaptée : bêta pour les utilités, gamma pour les coûts, log-normale pour les rapports de risques. Les coefficients estimés ensemble sont tirés d'une loi normale multivariée. Après 1 000 tirages, la combinaison est préférable dans 94 % des cas à 50 000 $ par AVAQ. Il faut utiliser l'erreur-type, et non l'écart-type des patients.

| Français | English |
|---|---|
| l'analyse de sensibilité probabiliste | probabilistic sensitivity analysis |
| le tirage (la simulation) | the draw |
| la loi bêta | the beta distribution |
| la loi gamma | the gamma distribution |
| la loi log-normale | the lognormal distribution |
| la loi normale multivariée | the multivariate normal distribution |
| la loi de Dirichlet | the Dirichlet distribution |
| la méthode des moments | the method of moments |
| l'erreur-type | the standard error |
| l'écart-type | the standard deviation |
| la valeur espérée | the expected value |
| le plan coût-efficacité | the cost-effectiveness plane |

**Exercices**

1. Translate: "A utility drawn from a normal distribution can exceed 1."
2. Translate: « L'écart-type décrit les différences entre les patients ; l'erreur-type décrit l'incertitude sur la moyenne. »
3. In three French sentences, explain why the expected costs differ from the deterministic costs.

<details><summary>Réponses</summary>

1. *Une utilité tirée d'une loi normale peut dépasser 1.*
2. "The standard deviation describes differences between patients; the standard error describes the uncertainty about the mean."
3. Example: *Le modèle n'est pas linéaire. Un tirage avec un risque d'insuffisance rénale plus élevé ajoute plus de coûts de dialyse qu'un tirage plus faible n'en retire. La moyenne des coûts dépasse donc le coût calculé avec les valeurs moyennes.*

</details>

---

# DAY 73 — Probabilistic Analysis II: Correlation, Acceptability Curves and Convergence

Yesterday's 1,000 draws are raw material. Today you turn them into what a committee reads:

- the probability that each of the five options is the best at each willingness to pay (acceptability curves);
- the option to choose (the frontier);
- how many draws make those numbers stable.

First you check what correlation between inputs does to them. Last, you compare the analysis with the course world's true best option.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 73.1 Correlation |
| 0:25 – 1:05 | 73.2 Independent vs correlated draws |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 73.3 Acceptability curves for five options |
| 1:50 – 2:20 | 73.4 The frontier |
| 2:20 – 2:35 | Break |
| 2:35 – 3:05 | 73.5 Convergence |
| 3:05 – 3:25 | 73.6 Pairwise is not multi-option |
| 3:25 – 3:50 | 73.7 Truth check |
| 3:50 – 4:30 | 73.8 Mini-project: the PSA results section |
| 4:30 – 5:00 | 73.9 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 73.1 Correlation (25 min)

Inputs estimated from the same data are correlated. Two examples are the coefficients of one survival model, and the intercept and Renavex coefficient of the cost regression (−0.81). Inputs from different sources (the trial's utilities, the course's SGLT2 hazard ratios) are usually treated as independent. Correlation can narrow or widen the uncertainty in outputs, depending on whether correlated inputs push the outputs the same way. The only way to know is to draw them correctly and compare.

Day 48's bug was a different independence: each *option* got its own draw, which destroyed the comparison between options. Here every option always shares the same draw. The question is only whether the coefficients *within* a draw keep their estimated covariance.

---

## 73.2 Independent vs correlated draws (40 min)

```r
# Day 73.2-73.3: correlated parameters. The same 1,000 draws with each survival coefficient drawn on its own
# (ignoring the covariance), and with the cost regression's coefficients as a correlated multivariate normal
# instead of independent gammas.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
km <- summary(survfit(Surv(t_kf, kf) ~ rx, data = tr), times = 2)
cat(sprintf("trial, net risk of kidney failure by 2 years (Kaplan-Meier): standard care %.3f, Renavex %.3f\n\n", 1 - km$surv[1], 1 - km$surv[2]))
X <- function(rx) data.frame(rx = rx, age10 = inp$cells$age10, egfr10 = inp$cells$egfr10)
risk2 <- function(d, rx) sum(d$cells$weight * (1 - exp(-d$p$kf_scale * exp(drop(as.matrix(X(rx)) %*% d$p$kf_beta)) * 2^d$p$kf_shape)))
rows <- list()
for (s in list(c("correlated (multivariate normal)", TRUE, "gamma"), c("independent survival coefficients", FALSE, "gamma"), c("costs: correlated regression coefficients", TRUE, "mvn"))) {
  d <- psa_draws(inp, 1000, seed = 2026, correlated = as.logical(s[2]), costs = s[3])
  di <- draw_inmb(run_psa_m6(d)); r0 <- sapply(d, risk2, rx = 0); r1 <- sapply(d, risk2, rx = 1)
  rows[[length(rows) + 1]] <- data.frame(draws = s[1], risk2_sd_std = sd(r0), risk2_lo = quantile(r0, .025), risk2_hi = quantile(r0, .975), risk2_sd_ren = sd(r1),
                                         inmb_mean = mean(di$inmb), inmb_sd = sd(di$inmb), p_positive = mean(di$inmb > 0), d_cost_sd = sd(di$d_cost))
}
out <- do.call(rbind, rows)
write.csv(out, "docs/m6_psa_correlation.csv", row.names = FALSE)
cat(sprintf("%-42s%22s%12s%14s%12s%12s\n", "draws", "2-y risk, std (95%)", "SD Ren", "INMB mean", "INMB SD", "P(INMB>0)"))
for (i in seq_len(nrow(out))) cat(sprintf("%-42s%10.3f - %.3f%12.4f%14s%12s%12.3f\n", out$draws[i], out$risk2_lo[i], out$risk2_hi[i], out$risk2_sd_ren[i],
                                          dollars(out$inmb_mean[i]), dollars(out$inmb_sd[i]), out$p_positive[i]))
cf <- inp$cost_vcov
cat(sprintf("\ncost regression: correlation intercept-Renavex %.2f, intercept-dialysis %.2f\n", cov2cor(cf)[1, 2], cov2cor(cf)[1, 3]))
```

```text
trial, net risk of kidney failure by 2 years (Kaplan-Meier): standard care 0.096, Renavex 0.068

draws                                        2-y risk, std (95%)      SD Ren     INMB mean     INMB SD   P(INMB>0)
correlated (multivariate normal)               0.085 - 0.114      0.0063        35,813      22,867       0.940
independent survival coefficients              0.081 - 0.119      0.0109        35,108      22,355       0.941
costs: correlated regression coefficients      0.085 - 0.114      0.0063        35,887      22,655       0.941

cost regression: correlation intercept-Renavex -0.81, intercept-dialysis -0.09
```

Drawing the kidney-failure model's coefficients independently changes the *curves* substantially:

- the 95% range of the 2-year risk on standard care widens from 0.085–0.114 to 0.081–0.119;
- the SD of the 2-year risk on Renavex rises from 0.0063 to 0.0109.

That range is no longer consistent with the trial's own Kaplan–Meier estimates. In this model the decision outputs hardly move (P(INMB > 0) 0.940 against 0.941), because the INMB is dominated by Renavex's effect, whose marginal distribution is the same either way. Correlated cost coefficients change nothing either. That is a finding about this model, not a rule. Check correlation, report it, and keep the correct version.

---

## 73.3 Acceptability curves for five options (30 min)

For each willingness to pay k, the cost-effectiveness acceptability curve (CEAC) gives the share of draws in which each option has the highest net monetary benefit, k × QALYs − cost. With several options, all are compared at once, and the curves add to 1 at every k. Fenwick, Claxton and Sculpher set out this multi-option approach (*Health Economics*, 2001).

```r
# Day 73.4-73.5: cost-effectiveness acceptability curves for all five options, and the frontier (the option with
# the highest expected NMB) at each willingness to pay.
source("r/uncertainty.R")
ps <- read.csv("docs/m6_psa_draws.csv")
ks <- seq(0, 150000, by = 2500)
short <- c("standard care" = "std", "SGLT2 inhibitor (generic)" = "SGLT2", "SGLT2 inhibitor (brand)" = "brand", "Renavex" = "Ren", "Renavex + SGLT2 inhibitor (generic)" = "combo")
ac <- ceac(ps, ks)
write.csv(ac, "docs/m6_ceac.csv", row.names = FALSE)
for (k in c(0, 5000, 10000, 20000, 50000, 100000, 150000)) { a <- ac[ac$k == k, ]
  cat(sprintf("$%7s: %s | highest expected NMB: %s\n", dollars(k), paste(sprintf("%s %.3f", short[a$option], a$probability), collapse = ", "),
              a$option[a$on_frontier])) }
sw <- ac[ac$on_frontier, ]; ch <- which(sw$option[-1] != sw$option[-nrow(sw)])
cat(sprintf("\nthe frontier (CEAF) switches at: %s\n", paste(sprintf("$%s (%s -> %s)", dollars(sw$k[ch + 1]), sw$option[ch], sw$option[ch + 1]), collapse = "; ")))
x <- ac[ac$on_frontier, ]; y <- aggregate(probability ~ k, ac, max)
diff <- x$k[x$probability < y$probability[match(x$k, y$k)] - 1e-12]
cat(sprintf("willingness to pay where the option most likely to be best is NOT the one with the highest expected NMB: %s\n",
            if (length(diff)) paste0("$", dollars(diff), collapse = ", ") else "none"))
```

```text
$      0: Ren 0.196, combo 0.158, brand 0.000, SGLT2 0.339, std 0.307 | highest expected NMB: SGLT2 inhibitor (generic)
$  5,000: Ren 0.174, combo 0.237, brand 0.000, SGLT2 0.361, std 0.228 | highest expected NMB: SGLT2 inhibitor (generic)
$ 10,000: Ren 0.164, combo 0.311, brand 0.000, SGLT2 0.377, std 0.148 | highest expected NMB: SGLT2 inhibitor (generic)
$ 20,000: Ren 0.108, combo 0.531, brand 0.000, SGLT2 0.314, std 0.047 | highest expected NMB: Renavex + SGLT2 inhibitor (generic)
$ 50,000: Ren 0.014, combo 0.926, brand 0.000, SGLT2 0.060, std 0.000 | highest expected NMB: Renavex + SGLT2 inhibitor (generic)
$100,000: Ren 0.006, combo 0.975, brand 0.000, SGLT2 0.019, std 0.000 | highest expected NMB: Renavex + SGLT2 inhibitor (generic)
$150,000: Ren 0.006, combo 0.971, brand 0.000, SGLT2 0.023, std 0.000 | highest expected NMB: Renavex + SGLT2 inhibitor (generic)

the frontier (CEAF) switches at: $12,500 (SGLT2 inhibitor (generic) -> Renavex + SGLT2 inhibitor (generic))
willingness to pay where the option most likely to be best is NOT the one with the highest expected NMB: $12,500
```

```r
# Day 73.5: CEAC and CEAF.
source("r/uncertainty.R")
suppressPackageStartupMessages(library(ggplot2))
ac <- read.csv("docs/m6_ceac.csv")
g <- ggplot(ac, aes(k / 1000, probability, colour = option)) + geom_line(linewidth = 0.8) +
  geom_point(data = ac[ac$on_frontier, ], size = 1.3, shape = 16) +
  scale_colour_manual(values = c("#9aa6bf", "#3ecf8e", "#22b8cf", "#f5a524", "#e5484d")) +
  labs(x = "Willingness to pay ($ thousands per QALY)", y = "Probability of the highest NMB", colour = NULL,
       title = "Acceptability curves (lines) and the frontier (dots: the option with the highest expected NMB)") +
  theme_minimal(base_size = 12) + theme(legend.position = "bottom") + guides(colour = guide_legend(nrow = 2))
ggsave("figures/day73_ceac.png", g, width = 9, height = 5.5, dpi = 110)
cat("figures/day73_ceac.png written\n")
```

![Acceptability curves and the frontier for five options](figures/day73_ceac.png)

---

## 73.4 The frontier (30 min)

The **cost-effectiveness acceptability frontier** (CEAF), introduced in the same paper, marks at each k the option with the highest *expected* net benefit. That is the option a decision maker should choose. The CEAC's highest curve is the option most *likely* to be best, which is not always the same thing. Here they differ at $12,500 per QALY, just above the probabilistic ICER ($10,807). At that k, the generic SGLT2 inhibitor is more often the best option, but the combination is best on average, because when it wins it wins by more.

From $12,500 upward the frontier is the combination. At $50,000 it is best in 92.6% of draws, and at $100,000 in 97.5%. Renavex alone never has more than a 20% chance. The brand SGLT2 inhibitor never wins: it is the generic with a higher price.

---

## 73.5 Convergence (30 min)

How many draws are enough? Watch the running mean and its Monte Carlo standard error (SD / √n), and rerun with different seeds.

```r
# Day 73.6: convergence - running means with their Monte Carlo error, and five seeds of 1,000 draws.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
di <- draw_inmb(read.csv("docs/m6_psa_draws.csv")); n <- seq_len(nrow(di))
run <- data.frame(n = n, mean_inmb = cumsum(di$inmb) / n, mcse_inmb = sapply(n, function(i) if (i < 2) NA else sd(di$inmb[1:i]) / sqrt(i)),
                  p_positive = cumsum(di$inmb > 0) / n)
run$mcse_p <- sqrt(run$p_positive * (1 - run$p_positive) / n)
write.csv(run, "docs/m6_psa_convergence.csv", row.names = FALSE)
for (i in c(50, 100, 250, 500, 1000)) cat(sprintf("%5d draws: mean INMB $%s (MC SE $%s); P(INMB > 0) %.3f (MC SE %.3f)\n", i, dollars(run$mean_inmb[i]), dollars(run$mcse_inmb[i]),
                                                  run$p_positive[i], run$mcse_p[i]))
seeds <- t(sapply(c(1, 2, 3, 4, 5), function(s) { d <- draw_inmb(run_psa_m6(psa_draws(inp, 1000, seed = 7300 + s))); c(mean(d$inmb), mean(d$inmb > 0)) }))
cat(sprintf("\nfive more seeds of 1,000 draws: mean INMB $%s to $%s; P(INMB > 0) %.3f to %.3f\n", dollars(min(seeds[, 1])), dollars(max(seeds[, 1])), min(seeds[, 2]), max(seeds[, 2])))
write.csv(data.frame(seed = 7301:7305, mean_inmb = seeds[, 1], p_positive = seeds[, 2]), "docs/m6_psa_seeds.csv", row.names = FALSE)
```

```text
   50 draws: mean INMB $35,829 (MC SE $3,225); P(INMB > 0) 0.920 (MC SE 0.038)
  100 draws: mean INMB $34,067 (MC SE $2,329); P(INMB > 0) 0.930 (MC SE 0.026)
  250 draws: mean INMB $37,399 (MC SE $1,461); P(INMB > 0) 0.944 (MC SE 0.015)
  500 draws: mean INMB $36,604 (MC SE $1,077); P(INMB > 0) 0.924 (MC SE 0.012)
 1000 draws: mean INMB $35,813 (MC SE $723); P(INMB > 0) 0.940 (MC SE 0.008)

five more seeds of 1,000 draws: mean INMB $34,208 to $36,010; P(INMB > 0) 0.930 to 0.951
```

```r
# Day 73.6: running mean of the incremental NMB with a Monte Carlo 95% band.
source("r/uncertainty.R")
suppressPackageStartupMessages(library(ggplot2))
r <- read.csv("docs/m6_psa_convergence.csv"); r <- r[r$n >= 20, ]
g <- ggplot(r, aes(n, mean_inmb / 1000)) + geom_ribbon(aes(ymin = (mean_inmb - 1.96 * mcse_inmb) / 1000, ymax = (mean_inmb + 1.96 * mcse_inmb) / 1000), fill = "#4f9cf9", alpha = 0.25) +
  geom_line(colour = "#4f9cf9", linewidth = 0.8) + labs(x = "Draws", y = "Mean incremental NMB ($ thousands)", title = "Running mean and its Monte Carlo 95% band") + theme_minimal(base_size = 12)
ggsave("figures/day73_convergence.png", g, width = 9, height = 4.5, dpi = 110)
cat("figures/day73_convergence.png written\n")
```

![Running mean of the incremental NMB with its Monte Carlo band](figures/day73_convergence.png)

After 1,000 draws the mean INMB is known to ±$1,400 (95%) and P(INMB > 0) to ±0.016. Five other seeds give means of $34,208–$36,010, about the spread that error predicts. The decision does not need more draws. Reporting P(best) to two decimals does.

**Try it (15 min).** How many draws are needed to report P(combination is best at $50,000) to within ±0.01, or ±0.005?

<details><summary>Solution</summary>

```r
# Day 73 Try it: how many draws are needed to report P(combination best at $50,000) to within +/- 0.01 or
# +/- 0.005 (95% Monte Carlo interval)? And the mean incremental NMB to within +/- $1,000?
source("r/uncertainty.R")
ac <- read.csv("docs/m6_ceac.csv"); di <- draw_inmb(read.csv("docs/m6_psa_draws.csv"))
p <- ac$probability[ac$k == 50000 & ac$option == COMBO]
for (h in c(0.01, 0.005)) cat(sprintf("P(best) = %.3f to within +/- %.3f: %s draws\n", p, h, format(ceiling(p * (1 - p) * (1.96 / h)^2), big.mark = ",")))
cat(sprintf("mean incremental NMB to within +/- $1,000: %s draws (SD $%s)\n", format(ceiling((1.96 * sd(di$inmb) / 1000)^2), big.mark = ","), dollars(sd(di$inmb))))
```

```text
P(best) = 0.926 to within +/- 0.010: 2,633 draws
P(best) = 0.926 to within +/- 0.005: 10,530 draws
mean incremental NMB to within +/- $1,000: 2,009 draws (SD $22,867)
```

About 2,600 draws for ±0.01, and four times as many (10,500) for ±0.005: halving the error costs four times the draws. At about 0.05 seconds a draw on two cores, even 10,000 draws take under 5 minutes. For a heavier model (Day 74's microsimulation), this arithmetic decides whether a PSA is feasible at all.

</details>

---

## 73.6 Pairwise is not multi-option (20 min)

**Bug of the day.** Each option's acceptability curve is computed against standard care alone: the share of draws in which it beats standard care.

```r
# Day 73.7 bug of the day: acceptability curves computed pairwise - each option against standard care
# ("probability its ICER vs standard care is below k") - instead of across all options at once.
source("r/uncertainty.R")
ps <- read.csv("docs/m6_psa_draws.csv"); ac <- read.csv("docs/m6_ceac.csv")
w <- reshape(ps, idvar = "draw", timevar = "option", direction = "wide")
for (k in c(20000, 50000)) {
  std <- k * w$`qaly.standard care` - w$`cost.standard care`
  pw <- sapply(unique(ps$option)[-1], function(o) mean(k * w[[paste0("qaly.", o)]] - w[[paste0("cost.", o)]] > std))
  right <- ac[ac$k == k, ]
  cat(sprintf("$%s per QALY - pairwise vs standard care (bug): %s; sum %.2f\n", dollars(k), paste(sprintf("%s %.3f", names(pw), pw), collapse = "; "), sum(pw)))
  cat(sprintf("               all options together (right): %s; sum %.2f\n", paste(sprintf("%s %.3f", right$option, right$probability), collapse = "; "), sum(right$probability)))
}
```

```text
$20,000 per QALY - pairwise vs standard care (bug): SGLT2 inhibitor (generic) 0.842; SGLT2 inhibitor (brand) 0.613; Renavex 0.650; Renavex + SGLT2 inhibitor (generic) 0.776; sum 2.88
               all options together (right): Renavex 0.108; Renavex + SGLT2 inhibitor (generic) 0.531; SGLT2 inhibitor (brand) 0.000; SGLT2 inhibitor (generic) 0.314; standard care 0.047; sum 1.00
$50,000 per QALY - pairwise vs standard care (bug): SGLT2 inhibitor (generic) 0.981; SGLT2 inhibitor (brand) 0.935; Renavex 0.940; Renavex + SGLT2 inhibitor (generic) 0.992; sum 3.85
               all options together (right): Renavex 0.014; Renavex + SGLT2 inhibitor (generic) 0.926; SGLT2 inhibitor (brand) 0.000; SGLT2 inhibitor (generic) 0.060; standard care 0.000; sum 1.00
```

At $50,000, four options each "beat standard care" in 94–99% of draws, and the curves add to 3.85. The chart suggests that every treatment is a safe choice. It answers a question nobody is asking, and hides that only one option should be chosen. With more than two options, the curves must come from comparing all of them at once.

---

## 73.7 Truth check (25 min)

```r
# Day 73 truth check: the true best option at each willingness to pay against the PSA's frontier.
source("r/uncertainty.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
r <- run_inputs(t); ac <- read.csv("docs/m6_ceac.csv")
ks <- unique(ac$k)
tb <- sapply(ks, function(k) r$option[which.max(k * r$qaly - r$cost)])
pb <- ac$option[ac$on_frontier]
agree <- tb == pb
cat(sprintf("true best option = PSA frontier option at %d of %d willingness-to-pay values (0 to $150,000)\n", sum(agree), length(ks)))
if (any(!agree)) cat(sprintf("they differ at: %s\n", paste(sprintf("$%s (truth %s, PSA %s)", dollars(ks[!agree]), tb[!agree], pb[!agree]), collapse = "; ")))
cat(sprintf("PSA probability that the true best option is best, at $50,000: %.3f; at $10,000: %.3f\n",
            ac$probability[ac$k == 50000 & ac$option == tb[ks == 50000]], ac$probability[ac$k == 10000 & ac$option == tb[ks == 10000]]))
```

```text
true best option = PSA frontier option at 58 of 61 willingness-to-pay values (0 to $150,000)
they differ at: $     0 (truth standard care, PSA SGLT2 inhibitor (generic)); $ 2,500 (truth standard care, PSA SGLT2 inhibitor (generic)); $10,000 (truth Renavex + SGLT2 inhibitor (generic), PSA SGLT2 inhibitor (generic))
PSA probability that the true best option is best, at $50,000: 0.926; at $10,000: 0.311
```

Across 61 willingness-to-pay values from $0 to $150,000, the PSA's frontier picks the true best option at 58. The misses are all at very low values:

- at $0 and $2,500 the truth prefers standard care (the cheapest option);
- at $10,000 the truth already prefers the combination, whose true ICER ($8,186) is lower than the model's.

At $50,000 the PSA gives the true best option a 92.6% probability. At $10,000 it gives it only 31.1%, an honest signal that the decision there is uncertain. A well-specified probabilistic analysis does not always pick the right option, but it says how likely it is to be wrong.

---

## 73.8 Mini-project: the PSA results section (40 min)

```r
# Day 73.8 mini-project: the probabilistic results section of the report.
source("r/uncertainty.R")
ps <- read.csv("docs/m6_psa_draws.csv"); ac <- read.csv("docs/m6_ceac.csv"); co <- read.csv("docs/m6_psa_correlation.csv")
cv <- read.csv("docs/m6_psa_convergence.csv"); sd5 <- read.csv("docs/m6_psa_seeds.csv")
m <- aggregate(cbind(cost, qaly) ~ option, ps, mean); m <- m[match(unique(ps$option), m$option), ]; f <- frontier(m)
di <- draw_inmb(ps)
pr <- function(k) { a <- ac[ac$k == k, ]; paste(sprintf("%s %.2f", a$option, a$probability), collapse = "; ") }
txt <- c("# Probabilistic analysis: results (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  "1,000 draws of every input together (Day 72 distributions; survival coefficients correlated as estimated). Expected costs and QALYs (1.5%):", "",
  "| Option | Expected cost | Expected QALYs | Status | Sequential ICER |", "|---|---:|---:|---|---:|",
  sprintf("| %s | $%s | %.3f | %s | %s |", f$option, dollars(f$cost), f$qaly, f$status, ifelse(is.na(f$icer), "", paste0("$", dollars(f$icer)))), "",
  sprintf("Combination vs generic SGLT2 inhibitor: incremental NMB at $50,000 of $%s (95%% interval $%s to $%s); probability it is the better of the two %.2f.",
          dollars(mean(di$inmb)), dollars(quantile(di$inmb, .025)), dollars(quantile(di$inmb, .975)), mean(di$inmb > 0)), "",
  sprintf("Probability each option has the highest NMB: at $50,000 per QALY - %s. At $100,000 - %s.", pr(50000), pr(100000)), "",
  sprintf("Convergence: after 1,000 draws the Monte Carlo standard error is $%s for the mean incremental NMB and %.3f for the probability; five further seeds give means of $%s to $%s.",
          dollars(cv$mcse_inmb[1000]), cv$mcse_p[1000], dollars(min(sd5$mean_inmb)), dollars(max(sd5$mean_inmb))), "",
  sprintf("Correlation: drawing the kidney-failure model's coefficients independently widens the 2-year risk on standard care to %.3f-%.3f (correlated %.3f-%.3f) and changes P(INMB > 0) from %.3f to %.3f.",
          co$risk2_lo[2], co$risk2_hi[2], co$risk2_lo[1], co$risk2_hi[1], co$p_positive[1], co$p_positive[2]))
writeLines(txt, "docs/m6_psa.md")
cat(sprintf("docs/m6_psa.md written (%d lines)\n", length(txt)))
```

```markdown
# Probabilistic analysis: results (course scenario)

*Renavex, its trial and all course values are invented.*

1,000 draws of every input together (Day 72 distributions; survival coefficients correlated as estimated). Expected costs and QALYs (1.5%):

| Option | Expected cost | Expected QALYs | Status | Sequential ICER |
|---|---:|---:|---|---:|
| SGLT2 inhibitor (generic) | $222,636 | 8.854 | frontier |  |
| standard care | $223,287 | 8.369 | dominated |  |
| SGLT2 inhibitor (brand) | $230,202 | 8.854 | dominated |  |
| Renavex | $232,350 | 9.274 | extendedly dominated |  |
| Renavex + SGLT2 inhibitor (generic) | $232,511 | 9.768 | frontier | $10,807 |

Combination vs generic SGLT2 inhibitor: incremental NMB at $50,000 of $35,813 (95% interval $-9,881 to $83,556); probability it is the better of the two 0.94.

Probability each option has the highest NMB: at $50,000 per QALY - Renavex 0.01; Renavex + SGLT2 inhibitor (generic) 0.93; SGLT2 inhibitor (brand) 0.00; SGLT2 inhibitor (generic) 0.06; standard care 0.00. At $100,000 - Renavex 0.01; Renavex + SGLT2 inhibitor (generic) 0.97; SGLT2 inhibitor (brand) 0.00; SGLT2 inhibitor (generic) 0.02; standard care 0.00.

Convergence: after 1,000 draws the Monte Carlo standard error is $723 for the mean incremental NMB and 0.008 for the probability; five further seeds give means of $34,208 to $36,010.

Correlation: drawing the kidney-failure model's coefficients independently widens the 2-year risk on standard care to 0.081-0.119 (correlated 0.085-0.114) and changes P(INMB > 0) from 0.940 to 0.941.
```

> **Why it matters at work:** CDA-AMC's reference case reports probabilistic results with acceptability curves and the frontier for all comparators. Reviewers check that the curves add to 1, that enough draws were run, and that correlated parameters were drawn jointly. The value-of-information analysis (Days 77–78) is built from the same draws.
>
> **Where you'll meet this:** Fenwick, Claxton and Sculpher, "Representing uncertainty: the role of cost-effectiveness acceptability curves" (*Health Economics* 2001); Barton, Briggs and Fenwick on CEACs and the CEAF; CDA-AMC Guidelines, 4th edition

---

## 73.9 Check it in Python, save your work (30 min)

```python
"""Day 73: the acceptability curves recomputed with pandas from the saved draws."""

import numpy as np
import pandas as pd

ps = pd.read_csv("docs/m6_psa_draws.csv")
ac = pd.read_csv("docs/m6_ceac.csv")
w = ps.pivot(index="draw", columns="option", values=["cost", "qaly"])
for k in (10000, 50000, 100000):
    nmb = k * w["qaly"] - w["cost"]
    best = nmb.idxmax(axis=1).value_counts(normalize=True)
    r = ac[ac.k == k].set_index("option").probability
    print(f"${k:>7,}: largest difference from R {max(abs(best.get(o, 0) - r[o]) for o in r.index):.1e}; "
          f"highest expected NMB: {nmb.mean().idxmax()}")
```

```text
$ 10,000: largest difference from R 0.0e+00; highest expected NMB: SGLT2 inhibitor (generic)
$ 50,000: largest difference from R 0.0e+00; highest expected NMB: Renavex + SGLT2 inhibitor (generic)
$100,000: largest difference from R 0.0e+00; highest expected NMB: Renavex + SGLT2 inhibitor (generic)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 73: correlated draws, acceptability curves and frontier for five options, convergence"
```

### Day 73 checklist

- [ ] I draw correlated parameters jointly and check what independence would change
- [ ] I compute acceptability curves across all options at once, adding to 1 at every willingness to pay
- [ ] I mark the frontier as the option with the highest expected net benefit, not the most likely winner
- [ ] I check convergence with Monte Carlo standard errors and different seeds
- [ ] I work out how many draws a stated precision needs

## Bloc français (30 min)

**Thème : courbes d'acceptabilité et convergence.**

> Les courbes d'acceptabilité donnent, pour chaque disposition à payer, la probabilité que chaque option soit la meilleure. La frontière indique l'option dont le bénéfice net espéré est le plus élevé. À 50 000 $ par AVAQ, la combinaison est la meilleure option dans 93 % des tirages. Après 1 000 tirages, l'erreur de Monte-Carlo sur le bénéfice net moyen est d'environ 700 $.

| Français | English |
|---|---|
| la courbe d'acceptabilité (CEAC) | the acceptability curve |
| la frontière d'acceptabilité (CEAF) | the acceptability frontier |
| la disposition à payer | willingness to pay |
| la corrélation | correlation |
| les tirages indépendants | independent draws |
| la matrice de covariance | the covariance matrix |
| la convergence | convergence |
| l'erreur-type de Monte-Carlo | the Monte Carlo standard error |
| la graine (du générateur aléatoire) | the random seed |
| la moyenne cumulative | the running mean |
| la comparaison par paires | the pairwise comparison |
| le bénéfice net espéré | the expected net benefit |

**Exercices**

1. Translate: "With several options, the acceptability curves must add to 1 at every willingness to pay."
2. Translate: « L'option la plus probable n'est pas toujours celle dont le bénéfice net espéré est le plus élevé. »
3. In three French sentences, explain how many draws are needed and why.

<details><summary>Réponses</summary>

1. *Avec plusieurs options, la somme des courbes d'acceptabilité doit être égale à 1 pour chaque disposition à payer.*
2. "The most likely option is not always the one with the highest expected net benefit."
3. Example: *L'erreur de Monte-Carlo diminue avec la racine carrée du nombre de tirages. Pour estimer une probabilité de 0,93 à ±0,01 près, il faut environ 2 600 tirages. Pour diviser l'erreur par deux, il faut quatre fois plus de tirages.*

</details>
