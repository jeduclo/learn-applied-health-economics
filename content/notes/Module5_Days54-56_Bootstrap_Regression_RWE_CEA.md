# DAY 54 — Trial-Based CEA II: Bootstrapped ICERs, the CE Plane and the CEAC

Day 53 produced one number per arm: two-year QALYs and costs for everyone randomized, with missing records imputed and censoring weighted. A committee needs to know how sure that number is. In a trial-based analysis the uncertainty is sampling uncertainty: another 3,000 patients would have given other means. Today you bootstrap the whole Day 53 pipeline, draw the cost-effectiveness plane, put an interval around the ICER, and build the acceptability curve by hand. These are the outputs the R package BCEA produces, written out so you can see what it computes.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 54.1 What is uncertain in a trial-based analysis |
| 0:25 – 1:10 | 54.2 Bootstrap the whole pipeline |
| 1:10 – 1:25 | Break |
| 1:25 – 2:05 | 54.3 The CE plane and an interval for the ICER |
| 2:05 – 2:40 | 54.4 The acceptability curve |
| 2:40 – 2:55 | Break |
| 2:55 – 3:15 | 54.5 Percentiles of ratios |
| 3:15 – 3:40 | 54.6 Truth check |
| 3:40 – 4:30 | 54.7 Mini-project: results with uncertainty |
| 4:30 – 4:45 | 54.8 Check it in Python |
| 4:45 – 5:00 | 54.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 54.1 What is uncertain in a trial-based analysis (25 min)

In the lifetime model (Day 48), uncertainty lives in parameters: hazard ratios, utilities, unit costs. Each has a distribution, and the probabilistic analysis samples them. In a within-trial analysis there are no model parameters to sample. The estimate is a function of 3,000 patients, and the question is how much it would move with a different 3,000. The nonparametric bootstrap answers that by resampling the patients themselves.

Three rules make a trial bootstrap correct:

- **Resample patients, not visits.** A patient's costs and QALYs belong together. Their correlation is part of the answer.
- **Resample within arm.** Each replicate keeps the trial's arm sizes, as randomization fixed them.
- **Repeat every step that used the data.** Here that means imputing the resample again and re-estimating the censoring weights, not just recomputing a mean.

Costs are skewed, so the bootstrap's percentile intervals are preferred to mean ± 1.96 SE, though with 3,000 patients the two are close.

---

## 54.2 Bootstrap the whole pipeline (45 min)

How to combine multiple imputation with the bootstrap is a research question in its own right. A simulation study of cost-effectiveness trial data (Brand, van Buuren, le Cessie and van den Hout, *Statistics in Medicine* 2019) compared the options. Imputing inside each bootstrap replicate had the best properties there (in their study, a single imputation with added noise in each replicate). The course nests the imputation the same way: each replicate imputes its own resample, with five imputations.

```r
# ---------------------------------------------------------------- uncertainty within the trial (Day 54)
# One bootstrap replicate of the whole Day 53 pipeline: resample patients with replacement within each arm,
# impute the resampled data (m imputations), weight, average. Seeded by replicate number, so the result
# does not depend on how many cores run it.
boot_within_trial <- function(w, b, m = 5) {
  set.seed(10000 + b)
  i <- unlist(lapply(split(seq_len(nrow(w)), w$arm), function(s) s[sample.int(length(s), replace = TRUE)]))
  wb <- w[i, ]
  imps <- impute_items(wb, m = m, seed = b)
  rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x), x$arm, ipcw(x))))
}
```

```r
# Day 54.2: bootstrap the whole Day 53 pipeline. Each replicate resamples patients within arm, imputes the
# resample (5 imputations), weights for censoring and averages: 400 replicates, about 7 minutes on 2 cores.
# Only the replicate means are saved (docs/m5_bootstrap.csv), never resampled patients.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr)
w <- trial_wide(tr, v)
B <- 400
t0 <- Sys.time()
boot <- do.call(rbind, parallel::mclapply(seq_len(B), function(b) boot_within_trial(w, b), mc.cores = 2))
boot <- data.frame(replicate = seq_len(B), boot)
write.csv(boot, "docs/m5_bootstrap.csv", row.names = FALSE)
cat(sprintf("%d replicates in %.1f minutes\n", B, as.numeric(difftime(Sys.time(), t0, units = "mins"))))
pt <- read.csv("docs/m5_within_trial.csv"); pt <- pt[pt$method == "MI + IPCW", ]
ci <- function(x) quantile(x, c(0.025, 0.975))
cat(sprintf("\n%-16s%12s%14s%26s\n", "", "estimate", "bootstrap SE", "95% percentile interval"))
for (n in c("qaly_placebo", "qaly_renavex", "d_qaly")) cat(sprintf("%-16s%12.4f%14.4f%14.4f to %8.4f\n", n, pt[[n]], sd(boot[[n]]), ci(boot[[n]])[1], ci(boot[[n]])[2]))
for (n in c("cost_placebo", "cost_renavex", "d_cost")) cat(sprintf("%-16s%12s%14s%14s to %8s\n", n, dollars(pt[[n]]), dollars(sd(boot[[n]])),
                                                                 dollars(ci(boot[[n]])[1]), dollars(ci(boot[[n]])[2])))
cat(sprintf("\ncorrelation of the increments: %.3f\n", cor(boot$d_qaly, boot$d_cost)))
```

```text
400 replicates in 5.2 minutes

                    estimate  bootstrap SE   95% percentile interval
qaly_placebo          1.5125        0.0130        1.4860 to   1.5354
qaly_renavex          1.5591        0.0119        1.5348 to   1.5818
d_qaly                0.0466        0.0175        0.0146 to   0.0815
cost_placebo          11,675           745        10,327 to   13,274
cost_renavex          14,151           627        12,980 to   15,395
d_cost                 2,476           924           735 to    4,268

correlation of the increments: -0.274
```

Each replicate is seeded by its own number, so the results are the same on one core or eight. Renavex gains 0.047 QALYs (95% interval 0.015 to 0.082) and costs $2,476 more (735 to 4,268) over two years. Both intervals exclude zero.

The increments are negatively correlated (−0.27). A replicate that happens to draw more patients who reach dialysis in one arm draws more cost *and* fewer QALYs at the same time. This is why the costs and QALYs must be resampled together, and why their covariance appears in every formula below.

---

## 54.3 The CE plane and an interval for the ICER (40 min)

```r
# Fieller's interval for the ICER from the means, variances and covariance of the increments
# (normal approximation). Returns c(low, high), or NA bounds when the interval is unbounded.
fieller <- function(dc, dq, vc, vq, cqc, level = 0.95) {
  z2 <- qnorm(1 - (1 - level) / 2)^2
  a <- dq^2 - z2 * vq
  if (a <= 0) return(c(low = NA, high = NA))                     # dQALY not significantly different from 0
  b <- dc * dq - z2 * cqc
  c0 <- dc^2 - z2 * vc
  r <- sqrt(b^2 - a * c0)
  c(low = (b - r) / a, high = (b + r) / a)
}
```

```r
# Day 54.3: the cost-effectiveness plane, where the replicates fall, and an interval for the ICER.
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
boot <- read.csv("docs/m5_bootstrap.csv")
pt <- read.csv("docs/m5_within_trial.csv"); pt <- pt[pt$method == "MI + IPCW", ]
q <- table(factor(substr(quadrant(boot$d_cost, boot$d_qaly), 1, 2), levels = c("NE", "NW", "SE", "SW"))) / nrow(boot)
cat("share of replicates by quadrant:\n"); print(round(q, 3))
f <- fieller(pt$d_cost, pt$d_qaly, var(boot$d_cost), var(boot$d_qaly), cov(boot$d_cost, boot$d_qaly))
cat(sprintf("\nICER %s per QALY\nFieller 95%% interval: %s\n", dollars(pt$icer),
            if (any(is.na(f))) "unbounded (the QALY gain is not significantly different from zero)"
            else paste(dollars(f[["low"]]), "to", dollars(f[["high"]]))))
z <- pt$d_qaly / sd(boot$d_qaly)
cat(sprintf("QALY gain / bootstrap SE = %.2f (Fieller is bounded only above 1.96)\n", z))
g <- ggplot(boot, aes(d_qaly, d_cost)) + geom_hline(yintercept = 0, colour = "grey60") + geom_vline(xintercept = 0, colour = "grey60") +
  geom_point(alpha = 0.35, size = 1.3, colour = "#f5a524") +
  geom_abline(slope = 50000, intercept = 0, linetype = "dashed") + geom_abline(slope = 100000, intercept = 0, linetype = "dotted") +
  annotate("point", x = pt$d_qaly, y = pt$d_cost, size = 3.5) +
  annotate("text", x = 0.06, y = 50000 * 0.06, label = "$50,000 per QALY", hjust = -0.1, vjust = 1.4, size = 3.4) +
  scale_y_continuous(labels = function(x) paste0("$", format(x, big.mark = ",", scientific = FALSE))) +
  labs(x = "QALYs gained over two years (Renavex - placebo)", y = "extra cost over two years",
       title = "400 bootstrap replicates of the within-trial analysis (MI + IPCW)") + theme_minimal(base_size = 12)
ggsave("figures/day54_ce_plane.png", g, width = 8.5, height = 5.5, dpi = 110)
```

```text
share of replicates by quadrant:

   NE    NW    SE    SW 
0.993 0.005 0.002 0.000 

ICER 53,140 per QALY
Fieller 95% interval: 11,232 to 256,594
QALY gain / bootstrap SE = 2.66 (Fieller is bounded only above 1.96)
```

![Bootstrap replicates on the cost-effectiveness plane, almost all in the north-east quadrant, with the $50,000 and $100,000 lines](figures/day54_ce_plane.png)

Almost every replicate lies in the north-east quadrant: Renavex costs more and gains more. The cloud straddles the $50,000 line, so the decision there is uncertain even though the direction of each increment is not.

An ICER interval needs care, because a ratio's distribution misbehaves when the denominator can be near zero. **Fieller's method** finds the set of ICERs R for which ΔC − R·ΔQ is not significantly different from zero. It uses the variances and the covariance of the increments:

$$(\Delta Q^2 - z^2 V_Q)\,R^2 - 2(\Delta C\,\Delta Q - z^2 C_{CQ})\,R + (\Delta C^2 - z^2 V_C) = 0$$

Here the interval is $11,232 to $256,594 per QALY. It is bounded because the QALY gain is 2.66 standard errors from zero. When the QALY gain is not significant, the interval is unbounded and the ICER interval is not a useful summary. Use the acceptability curve instead.

---

## 54.4 The acceptability curve (35 min)

At each willingness to pay k, the acceptability curve is the share of replicates in which Renavex has the higher net benefit, k·ΔQ − ΔC > 0. With two options, that is all a CEAC is.

```r
# Day 54.4: the acceptability curve by hand, from the bootstrap replicates: at each willingness to pay k,
# the share of replicates in which Renavex has the higher net benefit (k x dQALY - dCost > 0).
# With BCEA installed from CRAN the same curve is: m <- BCEA::bcea(e, c, ref = 2); BCEA::ceac.plot(m)
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
boot <- read.csv("docs/m5_bootstrap.csv")
ks <- seq(0, 200000, by = 5000)
p <- ceac_increments(boot$d_qaly, boot$d_cost, ks)
write.csv(data.frame(k = ks, probability = p), "docs/m5_within_trial_ceac.csv", row.names = FALSE)
for (k in c(0, 20000, 50000, 100000, 150000, 200000)) cat(sprintf("k = %7s  P(Renavex cost-effective) = %.3f\n", dollars(k), p[ks == k]))
cat(sprintf("\nthe curve crosses 0.5 near k = %s (the ICER is %s)\n", dollars(ks[which(p >= 0.5)[1]]),
            dollars(with(read.csv("docs/m5_within_trial.csv"), icer[method == "MI + IPCW"]))))
cat(sprintf("upper limit as k grows: P(dQALY > 0) = %.3f\n", mean(boot$d_qaly > 0)))
g <- ggplot(data.frame(k = ks, p = p), aes(k, p)) + geom_line(linewidth = 1, colour = "#f5a524") +
  geom_hline(yintercept = mean(boot$d_qaly > 0), linetype = "dotted") +
  scale_x_continuous(labels = function(x) paste0("$", format(x / 1000), "k")) + ylim(0, 1) +
  labs(x = "willingness to pay per QALY", y = "probability Renavex is cost-effective",
       title = "Within-trial acceptability curve (two years)") + theme_minimal(base_size = 12)
ggsave("figures/day54_ceac.png", g, width = 8, height = 4.5, dpi = 110)
```

```text
k =       0  P(Renavex cost-effective) = 0.003
k =  20,000  P(Renavex cost-effective) = 0.075
k =  50,000  P(Renavex cost-effective) = 0.475
k = 100,000  P(Renavex cost-effective) = 0.848
k = 150,000  P(Renavex cost-effective) = 0.935
k = 200,000  P(Renavex cost-effective) = 0.963

the curve crosses 0.5 near k = 55,000 (the ICER is 53,140)
upper limit as k grows: P(dQALY > 0) = 0.995
```

![Within-trial acceptability curve rising from near 0 to about 0.96 at $200,000](figures/day54_ceac.png)

Read the curve's shape:

- **At k = 0**, it is the share of replicates in which Renavex *saves* money: 0.3%.
- **It crosses 0.5 close to the ICER**, here about $55,000 against $53,140. With a symmetric cloud the crossing and the ICER coincide.
- **As k grows**, it approaches the share of replicates with a QALY gain, 0.995, not 1.

Over two years Renavex has a 47% chance of being cost-effective at $50,000 and 85% at $100,000. Day 48's lifetime analysis gave 0.91 at $50,000 for the combination. The difference is the horizon, not the uncertainty: two years hold Renavex's cost but very little of the dialysis it delays.

With BCEA installed from CRAN (`install.packages("BCEA")`), `bcea()` on the replicates' effects and costs, then `ceac.plot()`, draws the same curve. The build environment for this course cannot install it, which is a good reason to know the three lines it replaces.

> **Why it matters at work:** the CE plane and the CEAC are the two figures every trial-based economic evaluation reports, and reviewers at CDA-AMC and INESSS read them before the tables. Analysts at trial units and consultancies build them for every economic analysis plan. Knowing that the curve's limit is P(ΔQ > 0), and that its crossing sits near the ICER, lets you spot a wrong curve at a glance.
>
> **Where you'll meet this:** economic evaluations alongside Canadian trials; BCEA and dampack outputs; the uncertainty sections of CDA-AMC reimbursement reviews

---

## 54.5 Percentiles of ratios (20 min)

**Bug of the day.** The analyst reports a 95% interval for the ICER as the 2.5th and 97.5th percentiles of the 400 bootstrapped ratios.

```r
# Day 54.5 bug: a "95% interval for the ICER" from the 2.5th and 97.5th percentiles of the bootstrapped
# ratios. Ratios from different quadrants are sorted together as if they were on one scale.
source("r/econ.R")
boot <- read.csv("docs/m5_bootstrap.csv")
r <- boot$d_cost / boot$d_qaly
cat(sprintf("percentiles of bootstrapped ICERs: %s to %s\n", dollars(quantile(r, 0.025)), dollars(quantile(r, 0.975))))
cat(sprintf("replicates with a negative ICER: %d (NW: %d costlier and worse, SE: %d cheaper and better)\n", sum(r < 0),
            sum(boot$d_qaly < 0 & boot$d_cost > 0), sum(boot$d_qaly > 0 & boot$d_cost < 0)))
nw <- boot$d_qaly < 0 & boot$d_cost > 0
cat(sprintf("a NW replicate (worse and costlier) sorts below every NE one: e.g. %s per QALY\n", dollars(r[which(nw)[1]])))
```

```text
percentiles of bootstrapped ICERs: 10,207 to 221,207
replicates with a negative ICER: 3 (NW: 2 costlier and worse, SE: 1 cheaper and better)
a NW replicate (worse and costlier) sorts below every NE one: e.g. -298,198 per QALY
```

The interval looks reasonable here only because 397 of 400 replicates are in one quadrant. A negative ratio means two opposite things. A south-east replicate (cheaper and better) is the best possible result. A north-west replicate (costlier and worse) is the worst. Yet both sort *below* every positive ICER, so the worst result is ranked as the most cost-effective. When replicates spread across quadrants, as in Day 43's complete-case bootstrap (12 negative), the percentile interval is meaningless. Use Fieller's interval when it is bounded, and the acceptability curve or net benefit otherwise.

**Try it (15 min).** Impute once (five data sets), then bootstrap each completed data set without imputing again. Compare the standard errors with the full pipeline's.

<details><summary>Solution</summary>

```r
# Day 54 Try it: impute once (5 imputations), then bootstrap each completed data set without imputing
# again, and compare the standard errors with the full pipeline's.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
imps <- impute_items(w, m = 5)
B <- 200
res <- do.call(rbind, lapply(seq_len(B), function(b) {
  set.seed(20000 + b)
  i <- unlist(lapply(split(seq_len(nrow(w)), w$arm), function(s) s[sample.int(length(s), replace = TRUE)]))
  rowMeans(sapply(imps, function(x) { x <- x[i, ]; arm_means(patient_outcomes(x), x$arm, ipcw(x)) }))
}))
boot <- read.csv("docs/m5_bootstrap.csv")
cat(sprintf("%-22s%14s%14s\n", "", "SE dQALY", "SE dCost"))
cat(sprintf("%-22s%14.4f%14s\n", "bootstrap, then MI", sd(boot$d_qaly), dollars(sd(boot$d_cost))))
cat(sprintf("%-22s%14.4f%14s\n", "MI once, then bootstrap", sd(res[, "d_qaly"]), dollars(sd(res[, "d_cost"]))))
```

```text
                            SE dQALY      SE dCost
bootstrap, then MI            0.0175           924
MI once, then bootstrap        0.0167           957
```

Here the two give similar standard errors: imputing once is slightly smaller for QALYs and slightly larger for costs. Imputing once treats the imputed values as data in every replicate. That tends to understate uncertainty when much is missing. Here two in five of the analysed patients have an imputed record, and still the difference is small. The nested pipeline costs five minutes instead of fifteen seconds, and it is the one to report.

</details>

---

## 54.6 Truth check (25 min)

```r
# Day 54 truth check: where do the complete-data increments (Day 53's truth) fall in the bootstrap
# distribution, and do the 95% intervals cover them?
source("r/econ.R")
tr <- trial_load()
et <- read.csv("data/truth/trial_event_times.csv"); et <- et[match(tr$patient_id, et$patient_id), ]
tt <- tr; tt$died <- et$t_death < 2; tt$t_end <- ifelse(tt$died, et$t_death, 2.5)
tt$kf <- !is.na(et$t_kidney_failure) & et$t_kidney_failure < tt$t_end; tt$t_kf <- ifelse(tt$kf, et$t_kidney_failure, tt$t_end)
wf <- trial_wide(tt, trial_visits(tt, file = "data/truth/trial_visits_complete.csv"))
truth <- arm_means(patient_outcomes(wf), wf$arm)
boot <- read.csv("docs/m5_bootstrap.csv")
for (n in c("d_qaly", "d_cost")) {
  ci <- quantile(boot[[n]], c(0.025, 0.975))
  cat(sprintf("%-7s truth %10.4f  interval %10.4f to %10.4f  covered: %s  percentile of truth: %.0f\n", n, truth[[n]], ci[1], ci[2],
              truth[[n]] >= ci[1] & truth[[n]] <= ci[2], 100 * mean(boot[[n]] <= truth[[n]])))
}
for (k in c(50000, 100000)) cat(sprintf("truth incremental net benefit at %s: %s (bootstrap P > 0: %.2f)\n", dollars(k),
                                        dollars(k * truth[["d_qaly"]] - truth[["d_cost"]]), mean(k * boot$d_qaly - boot$d_cost > 0)))
```

```text
d_qaly  truth     0.0548  interval     0.0146 to     0.0815  covered: TRUE  percentile of truth: 70
d_cost  truth  2194.1373  interval   735.1811 to  4267.5162  covered: TRUE  percentile of truth: 44
truth incremental net benefit at 50,000: 546 (bootstrap P > 0: 0.47)
truth incremental net benefit at 100,000: 3,287 (bootstrap P > 0: 0.85)
```

Both intervals cover Day 53's complete-data truth. The true QALY gain sits at the 70th percentile of the bootstrap distribution, and the true cost increment at the 44th. At $50,000 the true incremental net benefit is +$546, close to zero. The bootstrap's 47% chance of cost-effectiveness is exactly the kind of answer such a case deserves.

---

## 54.7 Mini-project: results with uncertainty (50 min)

Write the within-trial results table with its uncertainty: increments with intervals, the ICER with Fieller's interval, the quadrants and the acceptability at the two reference points.

```r
# Day 54.7 mini-project: the within-trial results with their uncertainty, in the form a CDA-AMC reviewer
# expects: point estimates, intervals, the plane's quadrants and the acceptability at $50,000 and $100,000.
source("r/econ.R")
boot <- read.csv("docs/m5_bootstrap.csv")
pt <- read.csv("docs/m5_within_trial.csv"); pt <- pt[pt$method == "MI + IPCW", ]
ac <- read.csv("docs/m5_within_trial_ceac.csv")
ci <- function(x, f) paste(f(quantile(x, 0.025)), "to", f(quantile(x, 0.975)))
d <- function(x) trimws(dollars(x)); q4 <- function(x) sprintf("%.4f", x)
fl <- fieller(pt$d_cost, pt$d_qaly, var(boot$d_cost), var(boot$d_qaly), cov(boot$d_cost, boot$d_qaly))
quad <- table(factor(substr(quadrant(boot$d_cost, boot$d_qaly), 1, 2), levels = c("NE", "NW", "SE", "SW"))) / nrow(boot)
md <- c("# Within-trial cost-utility analysis, two years: uncertainty (course exercise)", "",
        "| | Placebo | Renavex | Increment (95% interval) |", "|---|---|---|---|",
        sprintf("| QALYs | %.3f | %.3f | %s (%s) |", pt$qaly_placebo, pt$qaly_renavex, q4(pt$d_qaly), ci(boot$d_qaly, q4)),
        sprintf("| Costs | %s | %s | %s (%s) |", d(pt$cost_placebo), d(pt$cost_renavex), d(pt$d_cost), ci(boot$d_cost, d)),
        sprintf("| ICER | | | %s per QALY (Fieller 95%% interval %s to %s) |", d(pt$icer), d(fl[["low"]]), d(fl[["high"]])), "",
        sprintf("Bootstrap: %d replicates, patients resampled within arm, missing records re-imputed in every replicate (5 imputations), censoring weights re-estimated. Quadrants: NE %.1f%%, NW %.1f%%, SE %.1f%%, SW %.1f%%.",
                nrow(boot), 100 * quad[["NE"]], 100 * quad[["NW"]], 100 * quad[["SE"]], 100 * quad[["SW"]]),
        sprintf("Probability that Renavex is cost-effective over two years: %.2f at $50,000 per QALY, %.2f at $100,000.",
                ac$probability[ac$k == 50000], ac$probability[ac$k == 100000]),
        "Two years capture Renavex's cost but little of the dialysis it delays; the lifetime model (Days 42-49) is the reference case.")
writeLines(md, "docs/m5_within_trial_uncertainty.md")
cat(md, sep = "\n")
```

```markdown
# Within-trial cost-utility analysis, two years: uncertainty (course exercise)

| | Placebo | Renavex | Increment (95% interval) |
|---|---|---|---|
| QALYs | 1.512 | 1.559 | 0.0466 (0.0146 to 0.0815) |
| Costs | 11,675 | 14,151 | 2,476 (735 to 4,268) |
| ICER | | | 53,140 per QALY (Fieller 95% interval 11,232 to 256,594) |

Bootstrap: 400 replicates, patients resampled within arm, missing records re-imputed in every replicate (5 imputations), censoring weights re-estimated. Quadrants: NE 99.2%, NW 0.5%, SE 0.2%, SW 0.0%.
Probability that Renavex is cost-effective over two years: 0.47 at $50,000 per QALY, 0.85 at $100,000.
Two years capture Renavex's cost but little of the dialysis it delays; the lifetime model (Days 42-49) is the reference case.
```

---

## 54.8 Check it in Python (15 min)

```python
"""Day 54: the acceptability curve and the quadrant shares recomputed in Python from docs/m5_bootstrap.csv."""

import numpy as np
import pandas as pd

b = pd.read_csv("docs/m5_bootstrap.csv")
for k in (50000, 100000):
    print(f"k = {k:>7,}  P(cost-effective) = {np.mean(k * b.d_qaly - b.d_cost > 0):.3f}")
ne = np.mean((b.d_qaly > 0) & (b.d_cost > 0))
print(f"NE share {ne:.3f}; correlation of increments {np.corrcoef(b.d_qaly, b.d_cost)[0, 1]:.3f}")
```

```text
k =  50,000  P(cost-effective) = 0.475
k = 100,000  P(cost-effective) = 0.848
NE share 0.993; correlation of increments -0.274
```

### 54.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 54: bootstrapped within-trial CEA, CE plane, Fieller interval and CEAC"
```

### Day 54 checklist

- [ ] I bootstrap patients within arm, keeping each patient's costs and QALYs together
- [ ] I repeat every data-dependent step (imputation, censoring weights) inside each replicate
- [ ] I draw the CE plane and report the share of replicates in each quadrant
- [ ] I give Fieller's interval for the ICER when the QALY gain is significant, and never percentiles of ratios
- [ ] I build the acceptability curve by hand and can explain its value at zero and its limit

## Bloc français (30 min)

**Thème : l'incertitude dans une analyse fondée sur un essai.**

> Nous avons rééchantillonné les patients 400 fois, à l'intérieur de chaque bras, en refaisant l'imputation et la pondération à chaque réplication. Presque toutes les réplications se situent dans le quadrant nord-est du plan coût-efficacité. La probabilité que Renavex soit coût-efficace sur deux ans est de 0,47 à 50 000 $ par AVAQ et de 0,85 à 100 000 $.

| Français | English |
|---|---|
| le rééchantillonnage (bootstrap) | bootstrap resampling |
| la réplication | the replicate |
| le plan coût-efficacité | the cost-effectiveness plane |
| le quadrant nord-est | the north-east quadrant |
| la courbe d'acceptabilité | the acceptability curve (CEAC) |
| la volonté de payer | willingness to pay |
| l'intervalle de Fieller | Fieller's interval |
| l'intervalle percentile | the percentile interval |
| le bénéfice net incrémental | incremental net benefit |
| l'écart-type | the standard deviation |
| l'erreur-type | the standard error |
| la covariance | the covariance |

**Exercices**

1. Translate: "Almost every replicate lies in the north-east quadrant."
2. Translate: « Les percentiles des ratios bootstrappés ne forment pas un intervalle de confiance valide. »
3. In three French sentences, explain the acceptability curve to a committee member.

<details><summary>Réponses</summary>

1. *Presque toutes les réplications se situent dans le quadrant nord-est.*
2. "The percentiles of bootstrapped ratios do not form a valid confidence interval."
3. Example: *Pour chaque valeur de la volonté de payer, la courbe donne la proportion des réplications où Renavex a le bénéfice net le plus élevé. À 50 000 $ par AVAQ, cette proportion est de 47 % : la décision est très incertaine sur deux ans. La courbe ne dépasse jamais 99,5 %, la proportion des réplications où Renavex procure un gain d'AVAQ.*

</details>

---

# DAY 55 — Regression-Based CEA: Net-Benefit Regression, SUR and Subgroups

Day 54 compared arm means. Regression does the same comparison while adjusting for baseline differences that randomization left by chance, gives standard errors directly, and makes subgroup analysis a matter of adding an interaction. Two approaches are standard. **Net-benefit regression** (Hoch, Briggs and Willan, *Health Economics* 2002) puts each patient's net benefit on the left-hand side. **Seemingly unrelated regression** (SUR; Willan, Briggs and Hoch, *Health Economics* 2004) estimates the cost and QALY equations together. Both come largely from Canadian health economists (Jeffrey Hoch and Andrew Willan in Ontario, with Andrew Briggs), and both are in every trial-based CEA textbook.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 55.1 Why regression |
| 0:20 – 1:10 | 55.2 Net-benefit regression |
| 1:10 – 1:25 | Break |
| 1:25 – 2:05 | 55.3 Seemingly unrelated regression |
| 2:05 – 2:45 | 55.4 Subgroups |
| 2:45 – 3:00 | Break |
| 3:00 – 3:20 | 55.5 Truth check |
| 3:20 – 3:40 | 55.6 Adjusting for an outcome |
| 3:40 – 4:30 | 55.7 Mini-project: the regression results table |
| 4:30 – 4:45 | 55.8 Check it in Python |
| 4:45 – 5:00 | 55.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 55.1 Why regression (20 min)

Randomization balances arms on average, not in every trial. Start from the same 20 imputations as Day 53:

```r
# Day 55.1: the completed data sets every Day 55 regression uses: Day 53's imputation (20 data sets, same
# seed), kept in memory only by each script; this builder just checks they reproduce Day 53's estimate.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
imps <- impute_items(w, m = 20)
r <- rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x), x$arm, ipcw(x))))
cat(sprintf("MI + IPCW, 20 imputations: dQALY %.4f, dCost %s (Day 53: 0.0466, 2,476)\n", r[["d_qaly"]], dollars(r[["d_cost"]])))
cat(sprintf("baseline utility: placebo %.4f, Renavex %.4f (difference %+.4f)\n", mean(w$u0[w$rx == 0]), mean(w$u0[w$rx == 1]),
            mean(w$u0[w$rx == 1]) - mean(w$u0[w$rx == 0])))
```

```text
MI + IPCW, 20 imputations: dQALY 0.0466, dCost 2,476 (Day 53: 0.0466, 2,476)
baseline utility: placebo 0.8072, Renavex 0.8172 (difference +0.0100)
```

The Renavex arm started 0.010 higher on utility. Utility is persistent, so part of the arm's 0.047 QALY "gain" was there before the first dose. Adjusting for baseline utility is standard practice for trial-based QALYs (Manca, Hawkins and Sculpher, *Health Economics* 2005). Regression also tightens the estimates, because baseline utility explains much of each patient's QALYs.

---

## 55.2 Net-benefit regression (50 min)

For a given willingness to pay k, each patient's net benefit is NB = k·QALYs − cost. Regress it on the arm indicator and baseline covariates:

$$NB_i(k) = \alpha + \beta\,\text{Renavex}_i + \gamma' x_i + \varepsilon_i$$

β is the incremental net benefit (INB) at k, adjusted for x. Run the regression over a grid of k, and the one-sided probability that β > 0 traces an acceptability curve. The value of k where β = 0 is the adjusted ICER. Here each regression is weighted for censoring, run on each of the 20 imputed data sets with a robust (sandwich) variance, and combined by Rubin's rules.

```r
# ---------------------------------------------------------------- regression-based CEA (Day 55)
# Net-benefit regression on each completed data set: NB_i = k QALY_i - cost_i on Renavex and covariates,
# weighted by the censoring weights; combined over imputations by Rubin's rules. Returns the coefficient
# of `term`, its standard error and the one-sided probability that it is positive.
nb_regression <- function(imps, k, rhs = "rx + age10 + egfr10 + u0", term = "rx") {
  est <- sapply(imps, function(x) {
    o <- patient_outcomes(x); x$nb <- k * o$qaly - o$cost; x$wt <- ipcw(x)
    f <- lm(as.formula(paste("nb ~", rhs)), data = x[x$wt > 0, ], weights = wt)
    c(coef(f)[[term]], sandwich_var(f)[term, term])
  })
  rubin(est[1, ], est[2, ])
}

# Heteroskedasticity-robust (HC0) variance of a weighted lm fit, by hand.
sandwich_var <- function(f) {
  X <- model.matrix(f); w <- weights(f); e <- residuals(f)
  bread <- solve(crossprod(X * sqrt(w)))
  meat <- crossprod(X * (w * e))
  bread %*% meat %*% bread
}

# Rubin's rules for m point estimates and their variances.
rubin <- function(q, u) {
  m <- length(q); qbar <- mean(q); b <- var(q); t <- mean(u) + (1 + 1 / m) * b
  c(estimate = qbar, se = sqrt(t), p_positive = pnorm(qbar / sqrt(t)))
}
```

```r
# Day 55.2: net-benefit regression. For each willingness to pay k, regress each patient's net benefit
# k x QALYs - cost on Renavex (and baseline covariates), weighted for censoring, on each completed data set;
# combine with Rubin's rules. The Renavex coefficient is the incremental net benefit (INB).
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
imps <- impute_items(w, m = 20)
ks <- seq(0, 200000, by = 10000)
res <- do.call(rbind, lapply(ks, function(k) {
  u <- nb_regression(imps, k, rhs = "rx"); a <- nb_regression(imps, k)
  data.frame(k = k, inb_unadjusted = u[["estimate"]], se_unadjusted = u[["se"]], p_unadjusted = u[["p_positive"]],
             inb_adjusted = a[["estimate"]], se_adjusted = a[["se"]], p_adjusted = a[["p_positive"]])
}))
write.csv(res, "docs/m5_nb_regression.csv", row.names = FALSE)
cat(sprintf("%9s%14s%10s%9s%14s%10s%9s\n", "k", "INB unadj.", "SE", "P>0", "INB adjusted", "SE", "P>0"))
for (k in c(0, 20000, 50000, 100000, 150000)) with(res[res$k == k, ], cat(sprintf("%9s%14s%10s%9.3f%14s%10s%9.3f\n", dollars(k),
  dollars(inb_unadjusted), dollars(se_unadjusted), p_unadjusted, dollars(inb_adjusted), dollars(se_adjusted), p_adjusted)))
boot <- read.csv("docs/m5_bootstrap.csv")
cat(sprintf("\nDay 54 bootstrap at $50,000: INB %s, SE %s, P %.3f\n", dollars(mean(50000 * boot$d_qaly - boot$d_cost)),
            dollars(sd(50000 * boot$d_qaly - boot$d_cost)), mean(50000 * boot$d_qaly - boot$d_cost > 0)))
be <- uniroot(function(k) nb_regression(imps, k)[["estimate"]], c(10000, 200000))$root
cat(sprintf("adjusted INB = 0 at k = %s: the adjusted ICER\n", dollars(be)))
cc <- w[w$complete & !w$died_in, ]; o <- patient_outcomes(cc); ok <- !is.na(o$qaly + o$cost)
f <- lm(I(50000 * o$qaly - o$cost)[ok] ~ rx + age10 + egfr10 + u0, data = cc[ok, ])
cat(sprintf("\ncheck for Python: complete case, unweighted, k = $50,000: INB %.2f (n %d)\n", coef(f)[["rx"]], sum(ok)))
```

```text
        k    INB unadj.        SE      P>0  INB adjusted        SE      P>0
        0        -2,476       963    0.005        -2,503       958    0.004
   20,000        -1,544     1,095    0.079        -1,728     1,034    0.047
   50,000          -146     1,450    0.460          -565     1,233    0.323
  100,000         2,184     2,219    0.837         1,372     1,694    0.791
  150,000         4,514     3,065    0.930         3,309     2,227    0.931

Day 54 bootstrap at $50,000: INB -79, SE 1,438, P 0.475
adjusted INB = 0 at k = 64,595: the adjusted ICER

check for Python: complete case, unweighted, k = $50,000: INB -1996.91 (n 991)
```

Unadjusted, the regression reproduces Day 54: at $50,000 the INB is about zero and P(INB > 0) is 0.46 (the bootstrap gave 0.475). Adjusting for age, eGFR and baseline utility does two things:

- **It moves the estimate.** The INB at $50,000 falls from −$146 to −$565, because part of the QALY gain was baseline imbalance. The adjusted ICER is $64,595.
- **It shrinks the standard errors**, from $1,450 to $1,233 at $50,000, because baseline utility explains much of the variation.

At k = 0 the INB is minus the cost increment (−$2,503 adjusted), so the cost equation is a special case of the same regression.

---

## 55.3 Seemingly unrelated regression (40 min)

Net-benefit regression needs a new regression for every k. SUR estimates the cost and QALY equations once, each with its own covariates, and allows their errors to be correlated. The output is the two increments and their covariance, which is all the ICER, Fieller's interval and the acceptability curve need.

```r
# Seemingly unrelated regression (FGLS, two equations, by hand): cost and QALYs with their own regressors,
# weighted. Returns both coefficient vectors and the covariance of the two `rx` coefficients.
sur2 <- function(d, f_cost, f_qaly, w = rep(1, nrow(d))) {
  Xc <- model.matrix(f_cost, d); Xq <- model.matrix(f_qaly, d)
  yc <- model.response(model.frame(f_cost, d)); yq <- model.response(model.frame(f_qaly, d))
  ec <- lm.wfit(Xc, yc, w)$residuals; eq <- lm.wfit(Xq, yq, w)$residuals
  S <- matrix(c(sum(w * ec^2), sum(w * ec * eq), sum(w * ec * eq), sum(w * eq^2)), 2) / sum(w)
  Si <- solve(S)
  Xs <- list(Xc, Xq)
  blk <- function(i, j) Si[i, j] * crossprod(Xs[[i]] * w, Xs[[j]])            # X_i' diag(w) X_j
  A <- rbind(cbind(blk(1, 1), blk(1, 2)), cbind(blk(2, 1), blk(2, 2)))
  r <- c(Si[1, 1] * crossprod(Xc * w, yc) + Si[1, 2] * crossprod(Xc * w, yq),
         Si[2, 1] * crossprod(Xq * w, yc) + Si[2, 2] * crossprod(Xq * w, yq))
  V <- solve(A)
  b <- V %*% r
  nc <- ncol(Xc)
  list(cost = setNames(b[1:nc], colnames(Xc)), qaly = setNames(b[-(1:nc)], colnames(Xq)),
       var_cost = V[2, 2], var_qaly = V[nc + 2, nc + 2], cov = V[2, nc + 2])
}
```

```r
# Day 55.3: seemingly unrelated regression. Costs and QALYs each get their own regression (baseline utility
# only in the QALY equation), estimated together so that the correlation of the two errors is used and the
# covariance of the two increments comes out of the model. Weighted for censoring; Rubin's rules over 20
# imputations, applied to the variances and to the covariance.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
imps <- impute_items(w, m = 20)
fits <- lapply(imps, function(x) {
  o <- patient_outcomes(x); x$qaly <- o$qaly; x$cost <- o$cost; x$wt <- ipcw(x); x <- x[x$wt > 0 & !is.na(x$qaly + x$cost), ]
  s <- sur2(x, cost ~ rx + age10 + egfr10, qaly ~ rx + age10 + egfr10 + u0, w = x$wt)
  ols_c <- coef(lm(cost ~ rx + age10 + egfr10, data = x, weights = wt))[["rx"]]
  ols_q <- coef(lm(qaly ~ rx + age10 + egfr10 + u0, data = x, weights = wt))[["rx"]]
  c(dc = s$cost[["rx"]], dq = s$qaly[["rx"]], vc = s$var_cost, vq = s$var_qaly, cv = s$cov, ols_c = ols_c, ols_q = ols_q)
})
f <- do.call(rbind, fits); m <- nrow(f)
pool <- function(est, within) mean(within) + (1 + 1 / m) * var(est)
dc <- mean(f[, "dc"]); dq <- mean(f[, "dq"])
vc <- pool(f[, "dc"], f[, "vc"]); vq <- pool(f[, "dq"], f[, "vq"])
cv <- mean(f[, "cv"]) + (1 + 1 / m) * cov(f[, "dc"], f[, "dq"])
cat(sprintf("SUR: dCost %s (SE %s), dQALY %.4f (SE %.4f), correlation of the increments %.3f\n", dollars(dc), dollars(sqrt(vc)),
            dq, sqrt(vq), cv / sqrt(vc * vq)))
cat(sprintf("OLS equation by equation: dCost %s, dQALY %.4f\n", dollars(mean(f[, "ols_c"])), mean(f[, "ols_q"])))
fl <- fieller(dc, dq, vc, vq, cv)
cat(sprintf("adjusted ICER %s, Fieller 95%% interval %s to %s\n", dollars(dc / dq), dollars(fl[["low"]]), dollars(fl[["high"]])))
for (k in c(50000, 100000)) cat(sprintf("P(INB > 0) at %s: %.3f\n", dollars(k), pnorm((k * dq - dc) / sqrt(k^2 * vq + vc - 2 * k * cv))))
write.csv(data.frame(d_cost = dc, d_qaly = dq, var_cost = vc, var_qaly = vq, cov = cv), "docs/m5_sur.csv", row.names = FALSE)
```

```text
SUR: dCost 2,464 (SE 757), dQALY 0.0388 (SE 0.0108), correlation of the increments -0.143
OLS equation by equation: dCost 2,464, dQALY 0.0387
adjusted ICER 63,448, Fieller 95% interval 21,816 to 167,708
P(INB > 0) at 50,000: 0.299
P(INB > 0) at 100,000: 0.843
```

SUR's estimates equal equation-by-equation OLS here to the dollar. When both equations have the same regressors, SUR *is* OLS. Here the cost equation's regressors are a subset of the QALY equation's, so only the cost equation could gain, and it does not visibly. SUR's value is the covariance: the increments' correlation is −0.14, and it enters Fieller's interval ($21,816 to $167,708) and the acceptability.

SUR's model-based standard errors are smaller than the robust ones in 55.2: $757 against $958 for the cost increment. They assume constant error variance, which skewed costs do not have, and they treat the censoring weights as known. Report robust or bootstrap standard errors. The bootstrap of Day 54 can be wrapped around SUR the same way.

---

## 55.4 Subgroups (40 min)

A subgroup analysis in net-benefit regression is an interaction: Renavex × subgroup. The interaction's coefficient is the difference in INB between the subgroups, and its test asks whether the subgroups really differ. Day 47's stratified analysis used eGFR below 40 and age below 65, so use the same two, pre-specified.

```r
# Day 55.4: subgroups by interaction in the net-benefit regression at $50,000 per QALY. The INB in each
# subgroup, and the p-value of the interaction (does the INB differ between the two groups?).
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
w$low_egfr <- as.numeric(tr$egfr < 40); w$under65 <- as.numeric(tr$age < 65)
imps <- impute_items(w, m = 20)
imps <- lapply(imps, function(x) { x$low_egfr <- w$low_egfr; x$under65 <- w$under65; x })
rows <- list()
for (g in c("low_egfr", "under65")) {
  rhs <- sprintf("rx * %s + age10 + egfr10 + u0", g)
  base <- nb_regression(imps, 50000, rhs = rhs, term = "rx")                  # INB when g = 0
  inter <- nb_regression(imps, 50000, rhs = rhs, term = paste0("rx:", g))     # difference g = 1 vs 0
  both <- sapply(imps, function(x) {                                            # INB when g = 1, with its variance
    o <- patient_outcomes(x); x$nb <- 50000 * o$qaly - o$cost; x$wt <- ipcw(x)
    f <- lm(as.formula(paste("nb ~", rhs)), data = x[x$wt > 0, ], weights = wt)
    V <- sandwich_var(f); l <- c("rx", paste0("rx:", g))
    c(sum(coef(f)[l]), sum(V[l, l]))
  })
  one <- rubin(both[1, ], both[2, ])
  lab <- c(low_egfr = "eGFR", under65 = "age")[[g]]
  cut <- c(low_egfr = c("40 or more", "below 40"), under65 = c("65 or older", "under 65"))
  rows[[g]] <- data.frame(subgroup = lab, level = c(cut[[paste0(g, 1)]], cut[[paste0(g, 2)]]),
                          n = c(sum(w[[g]] == 0), sum(w[[g]] == 1)), inb = c(base[["estimate"]], one[["estimate"]]),
                          se = c(base[["se"]], one[["se"]]), interaction_p = 2 * pnorm(-abs(inter[["estimate"]] / inter[["se"]])))
}
s <- do.call(rbind, rows); rownames(s) <- NULL
write.csv(s, "docs/m5_nb_subgroups.csv", row.names = FALSE)
cat(sprintf("%-8s%-14s%7s%12s%10s%16s\n", "", "", "n", "INB @ $50k", "SE", "interaction p"))
for (i in seq_len(nrow(s))) cat(sprintf("%-8s%-14s%7d%12s%10s%16.3f\n", s$subgroup[i], s$level[i], s$n[i], dollars(s$inb[i]), dollars(s$se[i]), s$interaction_p[i]))
```

```text
                            n  INB @ $50k        SE   interaction p
eGFR    40 or more       1720      -2,671     1,470           0.064
eGFR    below 40         1280       2,116     2,111           0.064
age     65 or older      1648      -1,282     1,675           0.535
age     under 65         1352         278     1,854           0.535
```

At $50,000 the INB is positive for patients with eGFR below 40 (+$2,116) and negative above (−$2,671). The interaction p-value is 0.06. That is suggestive, and it agrees with the lifetime model's direction (Day 47: a lower ICER below 40), but it is not strong evidence on its own. Age shows no interaction (p = 0.54). Report the interaction test, not just the subgroup estimates: two subgroup INBs on either side of zero do not show that the subgroups differ.

**Try it (15 min).** Committees in Canada ask whether patients randomized in Canada did differently. Test a Renavex × Canada interaction.

<details><summary>Solution</summary>

```r
# Day 55 Try it: does the INB differ for patients randomized in Canada? A Canadian committee often asks.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
imps <- impute_items(w, m = 20)
imps <- lapply(imps, function(x) { x$canada <- as.numeric(tr$region == "Canada"); x })
rhs <- "rx * canada + age10 + egfr10 + u0"
a <- nb_regression(imps, 50000, rhs = rhs, term = "rx")
i <- nb_regression(imps, 50000, rhs = rhs, term = "rx:canada")
cat(sprintf("patients in Canada: %d of %d\nINB at $50,000 outside Canada: %s (SE %s)\nCanada minus elsewhere: %s (SE %s), p = %.3f\n",
            sum(tr$region == "Canada"), nrow(tr), dollars(a[["estimate"]]), dollars(a[["se"]]), dollars(i[["estimate"]]),
            dollars(i[["se"]]), 2 * pnorm(-abs(i[["estimate"]] / i[["se"]]))))
```

```text
patients in Canada: 555 of 3000
INB at $50,000 outside Canada: -542 (SE 1,376)
Canada minus elsewhere: -124 (SE 3,145), p = 0.969
```

There is no difference (p = 0.97), as there should not be: the generator gives every region the same effect. Note the interaction's standard error ($3,145): with 555 Canadian patients, a real difference of a few thousand dollars would also go undetected. Absence of evidence from a subgroup this size is weak evidence of absence.

</details>

> **Why it matters at work:** net-benefit regression is how health economists at Canadian trial groups (CCTG, PHRI and the hospital research institutes) adjust trial-based CEAs and test subgroups. CDA-AMC reviewers ask for subgroup results with interaction tests when a sponsor claims a population where the drug works better. Being able to say "the interaction p is 0.06, pre-specified, consistent with the model" is the difference between a credible and an opportunistic subgroup claim.
>
> **Where you'll meet this:** Hoch, Briggs and Willan (2002) and Willan, Briggs and Hoch (2004); trial-based economic evaluations in Canadian journals; subgroup sections of CDA-AMC reviews

---

## 55.5 Truth check (20 min)

```r
# Day 55 truth check: the incremental net benefit at $50,000 overall and by subgroup, from the complete data
# of all 3,000 patients, against the regression estimates.
source("r/econ.R")
tr <- trial_load()
et <- read.csv("data/truth/trial_event_times.csv"); et <- et[match(tr$patient_id, et$patient_id), ]
tt <- tr; tt$died <- et$t_death < 2; tt$t_end <- ifelse(tt$died, et$t_death, 2.5)
tt$kf <- !is.na(et$t_kidney_failure) & et$t_kidney_failure < tt$t_end; tt$t_kf <- ifelse(tt$kf, et$t_kidney_failure, tt$t_end)
wf <- trial_wide(tt, trial_visits(tt, file = "data/truth/trial_visits_complete.csv"))
o <- patient_outcomes(wf); nb <- 50000 * o$qaly - o$cost
inb <- function(s) mean(nb[s & wf$rx == 1]) - mean(nb[s & wf$rx == 0])
est <- read.csv("docs/m5_nb_regression.csv"); sg <- read.csv("docs/m5_nb_subgroups.csv")
cat(sprintf("%-22s%14s%14s\n", "INB at $50,000", "estimate", "truth"))
cat(sprintf("%-22s%14s%14s\n", "all patients", dollars(est$inb_adjusted[est$k == 50000]), dollars(inb(TRUE))))
truth <- c(inb(tr$egfr >= 40), inb(tr$egfr < 40), inb(tr$age >= 65), inb(tr$age < 65))
for (i in seq_len(nrow(sg))) cat(sprintf("%-22s%14s%14s\n", paste(sg$subgroup[i], sg$level[i]), dollars(sg$inb[i]), dollars(truth[i])))
```

```text
INB at $50,000              estimate         truth
all patients                    -565           546
eGFR 40 or more               -2,671        -1,302
eGFR below 40                  2,116         2,633
age 65 or older               -1,282           427
age under 65                     278           851
```

The true INBs at $50,000 have the same ordering as the estimates. eGFR below 40 is far better than 40 or more (+$2,633 vs −$1,302), and age matters less. Every estimate is within about one standard error of its truth. The overall truth (+$546) is above the adjusted estimate (−$565) by about one standard error. At $50,000, Renavex over two years is a near-tie whichever way you look.

---

## 55.6 Adjusting for an outcome (20 min)

**Bug of the day.** To "improve precision", the analyst adds the 12-month utility as a covariate.

```r
# Day 55.6 bug: "adjusting" the QALY comparison for the 12-month utility. The 12-month utility is measured
# after randomization and is partly the effect of Renavex, so adjusting for it removes part of the effect.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
imps <- impute_items(w, m = 20)
ok <- nb_regression(imps, 50000)
bad <- nb_regression(imps, 50000, rhs = "rx + age10 + egfr10 + u0 + u12")
cat(sprintf("INB at $50,000, adjusted for baseline utility:        %s (SE %s)\n", dollars(ok[["estimate"]]), dollars(ok[["se"]])))
cat(sprintf("INB at $50,000, also adjusted for 12-month utility:   %s (SE %s)\n", dollars(bad[["estimate"]]), dollars(bad[["se"]])))
q_ok <- nb_regression(imps, 1, rhs = "rx + age10 + egfr10 + u0")[["estimate"]] - nb_regression(imps, 0, rhs = "rx + age10 + egfr10 + u0")[["estimate"]]
q_bad <- nb_regression(imps, 1, rhs = "rx + age10 + egfr10 + u0 + u12")[["estimate"]] - nb_regression(imps, 0, rhs = "rx + age10 + egfr10 + u0 + u12")[["estimate"]]
cat(sprintf("implied QALY gain: %.4f vs %.4f\n", q_ok, q_bad))
```

```text
INB at $50,000, adjusted for baseline utility:        -565 (SE 1,233)
INB at $50,000, also adjusted for 12-month utility:   -2,432 (SE 1,011)
implied QALY gain: 0.0387 vs 0.0154
```

The QALY gain falls from 0.039 to 0.015, and the INB at $50,000 from −$565 to −$2,432. The 12-month utility is measured after randomization and is partly caused by Renavex. Adjusting for it removes the part of the effect that runs through it. Only baseline covariates, measured before randomization, belong in the regression.

---

## 55.7 Mini-project: the regression results table (50 min)

```r
# Day 55.7 mini-project: the regression-based results table: unadjusted and adjusted INB at the reference
# points, the SUR increments with Fieller's interval, and the subgroups with interaction tests.
source("r/econ.R")
nb <- read.csv("docs/m5_nb_regression.csv"); s <- read.csv("docs/m5_sur.csv"); sg <- read.csv("docs/m5_nb_subgroups.csv")
d <- function(x) trimws(dollars(x))
fl <- fieller(s$d_cost, s$d_qaly, s$var_cost, s$var_qaly, s$cov)
row <- function(k) with(nb[nb$k == k, ], sprintf("| %s | %s (%s to %s), P %.2f | %s (%s to %s), P %.2f |", d(k),
  d(inb_unadjusted), d(inb_unadjusted - 1.96 * se_unadjusted), d(inb_unadjusted + 1.96 * se_unadjusted), p_unadjusted,
  d(inb_adjusted), d(inb_adjusted - 1.96 * se_adjusted), d(inb_adjusted + 1.96 * se_adjusted), p_adjusted))
md <- c("# Regression-based within-trial results, two years (course exercise)", "",
        "Incremental net benefit of Renavex vs placebo per patient (95% CI, probability INB > 0). Adjusted for age, eGFR and baseline utility; weighted for censoring; 20 imputations.", "",
        "| Willingness to pay | Unadjusted | Adjusted |", "|---|---|---|", sapply(c(20000, 50000, 100000), row), "",
        sprintf("Seemingly unrelated regression: extra cost %s, QALYs gained %.4f, ICER %s per QALY (Fieller 95%% interval %s to %s).",
                d(s$d_cost), s$d_qaly, d(s$d_cost / s$d_qaly), d(fl[["low"]]), d(fl[["high"]])), "",
        "| Subgroup | n | INB at $50,000 (95% CI) | Interaction p |", "|---|---|---|---|",
        sprintf("| %s %s | %d | %s (%s to %s) | %.2f |", sg$subgroup, sg$level, sg$n, d(sg$inb), d(sg$inb - 1.96 * sg$se), d(sg$inb + 1.96 * sg$se), sg$interaction_p), "",
        "Subgroups were pre-specified as in the Day 47 stratified analysis; neither interaction is significant, so the overall result applies to both groups.")
writeLines(md, "docs/m5_nb_regression.md")
cat(md, sep = "\n")
```

```markdown
# Regression-based within-trial results, two years (course exercise)

Incremental net benefit of Renavex vs placebo per patient (95% CI, probability INB > 0). Adjusted for age, eGFR and baseline utility; weighted for censoring; 20 imputations.

| Willingness to pay | Unadjusted | Adjusted |
|---|---|---|
| 20,000 | -1,544 (-3,691 to 603), P 0.08 | -1,728 (-3,754 to 299), P 0.05 |
| 50,000 | -146 (-2,989 to 2,696), P 0.46 | -565 (-2,982 to 1,851), P 0.32 |
| 100,000 | 2,184 (-2,166 to 6,533), P 0.84 | 1,372 (-1,948 to 4,691), P 0.79 |

Seemingly unrelated regression: extra cost 2,464, QALYs gained 0.0388, ICER 63,448 per QALY (Fieller 95% interval 21,816 to 167,708).

| Subgroup | n | INB at $50,000 (95% CI) | Interaction p |
|---|---|---|---|
| eGFR 40 or more | 1720 | -2,671 (-5,552 to 211) | 0.06 |
| eGFR below 40 | 1280 | 2,116 (-2,021 to 6,253) | 0.06 |
| age 65 or older | 1648 | -1,282 (-4,565 to 2,000) | 0.54 |
| age under 65 | 1352 | 278 (-3,356 to 3,912) | 0.54 |

Subgroups were pre-specified as in the Day 47 stratified analysis; neither interaction is significant, so the overall result applies to both groups.
```

---

## 55.8 Check it in Python (15 min)

The complete-case, unweighted version of the adjusted net-benefit regression, in numpy, against the line the R script printed for it.

```python
"""Day 55: the complete-case, unweighted net-benefit regression at $50,000 recomputed with numpy."""

import numpy as np
import pandas as pd

YEAR = 365.25
tr = pd.read_csv("data/renavex_trial.csv")
v = pd.read_csv("data/renavex_trial_visits.csv")
d0 = pd.to_datetime(tr.randomized)
t_death = (pd.to_datetime(tr.death_date) - d0).dt.days / YEAR
lv = np.array([0.0389, 0.0458, 0.0195, 0.0444, 0.0376]); l45 = np.array([0.0510, 0.0584, 0.1103, 0.1409, 0.1277])
q = v[["mo", "sc", "ua", "pd", "ad"]].to_numpy()
v["u"] = 1.1351 - q @ lv - (q >= 4) @ l45 + 0.0085 * np.maximum((q >= 4).sum(1) - 1, 0) ** 2
w = tr[["patient_id", "arm", "age", "egfr"]].copy()
for m in (0, 12, 24):
    s = v[v.visit_month == m].set_index("patient_id")
    w[f"seen{m}"] = w.patient_id.isin(s.index); w[f"u{m}"] = w.patient_id.map(s.u); w[f"c{m}"] = w.patient_id.map(s.cost_12m)
keep = w.seen24 & ~(t_death < 2)                     # seen at 24 months, alive: every year lived whole
w = w[keep]
qaly = (w.u0 + w.u12) / 2 + (w.u12 + w.u24) / 2
cost = w.c12 + w.c24
ok = (qaly + cost).notna()
X = np.column_stack([np.ones(ok.sum()), (w.arm[ok] == "renavex"), (w.age[ok] - 66) / 10, (w.egfr[ok] - 40) / 10, w.u0[ok]]).astype(float)
b = np.linalg.lstsq(X, (50000 * qaly - cost)[ok].to_numpy(), rcond=None)[0]
print(f"complete case, unweighted, k = $50,000: INB {b[1]:.2f} (n {ok.sum()})")
```

```text
complete case, unweighted, k = $50,000: INB -1996.91 (n 991)
```

### 55.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 55: net-benefit regression, SUR and subgroup interactions"
```

### Day 55 checklist

- [ ] I adjust trial-based QALYs for baseline utility, and only for baseline covariates
- [ ] I run net-benefit regression over a grid of k and read the INB, its CI and the acceptability
- [ ] I combine weighted, imputed regressions with Rubin's rules and robust variances
- [ ] I know when SUR equals OLS and use its covariance for Fieller's interval
- [ ] I test subgroups with interactions, pre-specified, and report the interaction p-value

## Bloc français (30 min)

**Thème : la régression du bénéfice net.**

> Pour chaque valeur de la volonté de payer, on régresse le bénéfice net de chaque patient sur le bras de traitement et les covariables mesurées au départ. Le coefficient du traitement est le bénéfice net incrémental ajusté. Les sous-groupes sont étudiés par une interaction, et c'est le test d'interaction qu'il faut rapporter.

| Français | English |
|---|---|
| la régression du bénéfice net | net-benefit regression |
| les régressions apparemment indépendantes (SUR) | seemingly unrelated regression |
| la covariable de départ | the baseline covariate |
| l'ajustement | the adjustment |
| le déséquilibre au départ | baseline imbalance |
| le terme d'interaction | the interaction term |
| le sous-groupe prédéfini | the pre-specified subgroup |
| les règles de Rubin | Rubin's rules |
| la variance robuste (sandwich) | the robust (sandwich) variance |
| la variable postérieure à la randomisation | a post-randomization variable |
| le seuil de signification | the significance level |
| l'absence de preuve | absence of evidence |

**Exercices**

1. Translate: "Only covariates measured before randomization belong in the regression."
2. Translate: « L'interaction entre le traitement et le DFGe inférieur à 40 a une valeur p de 0,06. »
3. In three French sentences, explain to a sponsor why their subgroup claim is not yet convincing.

<details><summary>Réponses</summary>

1. *Seules les covariables mesurées avant la randomisation ont leur place dans la régression.*
2. "The interaction between treatment and eGFR below 40 has a p-value of 0.06."
3. Example: *Le bénéfice net est positif chez les patients dont le DFGe est inférieur à 40 et négatif chez les autres. Toutefois, le test d'interaction n'est pas significatif au seuil de 5 %. Le sous-groupe était prédéfini et va dans le même sens que le modèle, mais il faudrait plus de données pour conclure.*

</details>

---

# DAY 56 — CEA with Real-World Evidence: Module 3's Cohort as Model Inputs

The lifetime model of Days 42–49 is built entirely from the trial: its patients, its event rates, its effect, its costs. The people Ontario and Quebec will actually treat are Corridor Health's. Module 3 analysed them: who they are, how often they reach kidney failure without Renavex, and what Renavex did for those who started it. Day 51 costed their care. Today you replace the trial's inputs with real-world ones, one at a time, and watch the ICER move. This is how real-world evidence enters an HTA economic model: through specific inputs, each with a source a reviewer can check.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 56.1 Which inputs RWE can supply |
| 0:25 – 1:00 | 56.2 The real-world population, as aggregates |
| 1:00 – 1:15 | Break |
| 1:15 – 1:50 | 56.3 Standardize the model to the real-world population |
| 1:50 – 2:25 | 56.4 Calibrate the baseline risk |
| 2:25 – 2:40 | Break |
| 2:40 – 3:10 | 56.5 The real-world effect and Ontario costs |
| 3:10 – 3:30 | 56.6 Truth check |
| 3:30 – 3:50 | 56.7 Counting the effect twice |
| 3:50 – 4:35 | 56.8 Mini-project: the RWE-informed table |
| 4:35 – 4:45 | 56.9 Check it in Python |
| 4:45 – 5:00 | 56.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 56.1 Which inputs RWE can supply (25 min)

A model has four kinds of input, and real-world data can inform each with different confidence:

| Input | From the trial | From real-world data | How credible is the RWE version? |
|---|---|---|---|
| Population (who is treated) | trial patients | the eligible population in the province | high: it is a description |
| Baseline risk (what happens without the drug) | placebo arm | untreated real-world patients | high, if the outcome is well recorded |
| Relative effect (what the drug changes) | randomized comparison | an emulated trial (Module 3) | lower: depends on no unmeasured confounding |
| Costs | trial cost records | administrative data and micro-costing (Day 51) | high for the payer's own costs |

The usual practice follows this table. Take the relative effect from the trial, and population, baseline risk and costs from real-world data. Real-world effects are used when no trial answers the question, and then as scenarios. CDA-AMC's guidance for reporting real-world evidence (Day 29) asks for the same transparency here as for any input: the source, the design and its limitations.

---

## 56.2 The real-world population, as aggregates (35 min)

The model needs the people's age and eGFR. Person-level data cannot leave the secure environment, so export a table of age × eGFR bands with counts and means, then rebuild a model population from it.

```python
"""Day 56: what the Module 3 real-world analysis contributes to the economic model, as aggregates only.

docs/m5_rwe_population.csv  the people eligible for the first emulated trial (January 2026: diabetes, CKD,
                            eGFR 20-60, no Renavex yet), counted by age and eGFR band, with mean age and eGFR
docs/m5_rwe_inputs.csv      the real-world 24-month kidney-failure risk without Renavex (Module 3's IPCW
                            'never' strategy) and the real-world effects (Module 3 capstone estimates)
"""

import duckdb
import pandas as pd

con = duckdb.connect()
pop = con.sql("""
  SELECT CASE WHEN age < 65 THEN 'under 65' WHEN age < 75 THEN '65-74' WHEN age < 85 THEN '75-84' ELSE '85+' END AS age_band,
         CASE WHEN egfr < 30 THEN '20-29' WHEN egfr < 45 THEN '30-44' ELSE '45-60' END AS egfr_band,
         count(*) AS people, round(avg(age), 1) AS age, round(avg(egfr), 1) AS egfr
  FROM 'm3/trials.parquet' WHERE trial = 0 GROUP BY ALL""").df()
pop["a"] = pop.age_band.map({"under 65": 0, "65-74": 1, "75-84": 2, "85+": 3})
pop = pop.sort_values(["a", "egfr_band"]).drop(columns="a")
assert (pop.people > 5).all()
pop.to_csv("docs/m5_rwe_population.csv", index=False)
print(pop.to_string(index=False))
tr = pd.read_csv("data/renavex_trial.csv")
print(f"\nreal-world population: {pop.people.sum():,} people, mean age {(pop.age * pop.people).sum() / pop.people.sum():.1f}, "
      f"mean eGFR {(pop.egfr * pop.people).sum() / pop.people.sum():.1f}")
print(f"trial population:      {len(tr):,} patients, mean age {tr.age.mean():.1f}, mean eGFR {tr.egfr.mean():.1f}")

st = pd.read_csv("capstone/m3_output/strategies.csv").set_index("months")
est = pd.read_csv("capstone/m3_output/estimates.csv")
kf = est[(est.outcome == "kidney failure") & est.method.str.startswith("overlap")].iloc[0]
dth = est[(est.outcome == "death") & (est.method == "AIPW")].iloc[0]
inputs = pd.DataFrame([
    ("kf_risk_24m_never", st.loc[24, "never_ipcw"], "", "", "Module 3: IPCW, strategy 'never Renavex'"),
    ("kf_ratio", kf.ratio, kf.ci_low, kf.ci_high, "Module 3 capstone: overlap weights, 24-month risk ratio"),
    ("death_ratio", dth.ratio, dth.ci_low, dth.ci_high, "Module 3 capstone: AIPW (ATT), 24-month risk ratio")],
    columns=["item", "value", "low", "high", "source"])
inputs.to_csv("docs/m5_rwe_inputs.csv", index=False)
print("\n" + inputs.to_string(index=False))
```

```text
age_band egfr_band  people  age  egfr
under 65     20-29     270 55.0  25.2
under 65     30-44     758 53.1  38.0
under 65     45-60    1234 53.7  52.3
   65-74     20-29     271 69.6  25.4
   65-74     30-44     687 69.7  38.1
   65-74     45-60    1096 69.7  52.4
   75-84     20-29     309 79.0  25.1
   75-84     30-44     771 79.2  38.3
   75-84     45-60    1156 79.2  52.3
     85+     20-29     166 89.9  25.1
     85+     30-44     520 90.5  38.3
     85+     45-60     854 90.2  52.4

real-world population: 8,092 people, mean age 71.7, mean eGFR 44.1
trial population:      3,000 patients, mean age 65.7, mean eGFR 42.5

             item  value    low   high                                                  source
kf_risk_24m_never 0.0324                              Module 3: IPCW, strategy 'never Renavex'
         kf_ratio 0.8030  0.511  1.003 Module 3 capstone: overlap weights, 24-month risk ratio
      death_ratio 0.9480  0.777  1.158      Module 3 capstone: AIPW (ATT), 24-month risk ratio
```

The real-world population is six years older than the trial's, with a wider eGFR range, and a quarter are under 65 or over 85. Module 3 also left the two numbers the model needs. One is the 24-month kidney-failure risk if nobody starts Renavex (3.24%, from Day 26's IPCW analysis). The other is the real-world effect (risk ratios 0.803 for KF and 0.948 for death, from the Module 3 capstone).

```r
# ---------------------------------------------------------------- CEA with real-world evidence (Day 56)
# A model population built from an aggregate table of age and eGFR bands (docs/m5_rwe_population.csv):
# one row per person, at the band's mean age and eGFR. Columns as trial_load() gives them.
rwe_population <- function(pop = read.csv("docs/m5_rwe_population.csv")) {
  d <- pop[rep(seq_len(nrow(pop)), pop$people), c("age", "egfr")]
  d$age10 <- (d$age - 66) / 10; d$egfr10 <- (d$egfr - 40) / 10; d$rx <- 0
  d
}

# Cumulative incidence of kidney failure by `t` years (death before KF competing), averaged over X.
kf_risk <- function(p, X, t = 2, kf_mult = 1, dt = 1 / 120) {
  g <- seq(0, t, by = dt)
  X <- as.matrix(X[p$covariates])
  Hk <- outer(p$kf_scale * kf_mult * exp(drop(X %*% p$kf_beta)), g^p$kf_shape)
  Hd <- outer(p$death_rate * exp(drop(X %*% p$death_beta)) / p$b, exp(p$b * g) - 1)
  s0 <- exp(-Hk - Hd)
  mean(rowSums((Hk[, -1, drop = FALSE] - Hk[, -length(g), drop = FALSE]) * (s0[, -1] + s0[, -length(g)]) / 2))
}
```

---

## 56.3 Standardize the model to the real-world population (35 min)

The model already averages over a population (Day 42's `everyone()`). Give it Corridor Health's people instead of the trial's, keeping everything else the trial's. This is step 1 of the stepped analysis below.

```r
# Renavex vs standard care for Day 56: both options' KF hazards times `kf_mult` (calibration). With `effect`
# (c(kf = , death = )), Renavex's effect comes from those ratios instead of the trial's coefficients, and
# `cost_renavex` is its extra cost per year alive.
rwe_options <- function(kf_mult = 1, effect = NULL, cost_renavex = 0) {
  o <- data.frame(option = c("standard care", "Renavex"), renavex = c(0, 1), kf_hr = kf_mult, death_hr = 1, annual_cost = 0)
  if (!is.null(effect)) {
    o$renavex[2] <- 0; o$kf_hr[2] <- kf_mult * effect[["kf"]]; o$death_hr[2] <- effect[["death"]]; o$annual_cost[2] <- cost_renavex
  }
  o
}
increment <- function(d, p, o, u, k) {
  r <- evaluate_options(d, p, o, u, k)
  c(d_qaly = r$qaly[2] - r$qaly[1], d_cost = r$cost[2] - r$cost[1], ly_kf_standard = r$ly_kf[1],
    icer = (r$cost[2] - r$cost[1]) / (r$qaly[2] - r$qaly[1]))
}
```

```r
# Day 56.3-56.6: Renavex vs standard care with real-world inputs, one change at a time (1.5%, lifetime, payer):
#   0 the Day 46 analysis: trial population, trial effects, trial costs
#   1 the population: the model standardized over Corridor Health's eligible population (docs/m5_rwe_population.csv)
#   2 the baseline risk: kidney-failure hazard calibrated to the real-world 24-month risk without Renavex
#   3 the effect: Module 3's real-world ratios (KF 0.803, death 0.948) instead of the trial's
#   4 the costs: Ontario's costs (Days 51-52): CKD year, complete dialysis year, Renavex as the plan pays it
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
pop <- rwe_population()
ri <- read.csv("docs/m5_rwe_inputs.csv"); ri <- setNames(ri$value, ri$item)
eff <- c(kf = ri[["kf_ratio"]], death = ri[["death_ratio"]])
risk0 <- kf_risk(p, pop, 2)
c_kf <- uniroot(function(m) kf_risk(p, pop, 2, kf_mult = m) - ri[["kf_risk_24m_never"]], c(0.05, 10), tol = 1e-8)$root
y <- complete_dialysis_year("ON"); dc <- read.csv("docs/m5_drug_costs.csv")
plan_renavex <- dc$plan[dc$province == "ON" & dc$option == "Renavex"]
k_on <- c(base = y[["ckd"]], renavex = plan_renavex + (k[["renavex"]] - 2400), dialysis = y[["increment"]])
steps <- list(
  "0 trial population, effect and costs" = increment(tr, p, rwe_options(), u, k),
  "1 + real-world population" = increment(pop, p, rwe_options(), u, k),
  "2 + real-world baseline KF risk" = increment(pop, p, rwe_options(c_kf), u, k),
  "3 + real-world effect" = increment(pop, p, rwe_options(c_kf, eff, k[["renavex"]]), u, k),
  "4 + Ontario costs" = increment(pop, p, rwe_options(c_kf, eff, k_on[["renavex"]]), u, k_on))
s <- data.frame(step = names(steps), do.call(rbind, steps), row.names = NULL)
write.csv(s, "docs/m5_rwe_steps.csv", row.names = FALSE)
write.csv(data.frame(item = c("kf_multiplier", names(k_on)), value = c(c_kf, k_on)), "docs/m5_rwe_model_inputs.csv", row.names = FALSE)
cat(sprintf("24-month KF risk without Renavex: trial model in the trial population %.2f%%, in the real-world population %.2f%%; real world %.2f%%\n",
            100 * kf_risk(p, transform(tr, rx = 0), 2), 100 * risk0, 100 * ri[["kf_risk_24m_never"]]))
cat(sprintf("calibrated KF hazard multiplier: %.3f\n", c_kf))
cat(sprintf("Ontario costs: base %s, Renavex %s (plan pays %s for the drug), dialysis %s\n\n", dollars(k_on[["base"]]),
            dollars(k_on[["renavex"]]), dollars(plan_renavex), dollars(k_on[["dialysis"]])))
cat(sprintf("%-40s%10s%10s%18s%10s\n", "Renavex vs standard care (1.5%)", "dQALY", "dCost", "LY after KF (std)", "ICER"))
for (i in seq_len(nrow(s))) cat(sprintf("%-40s%10.3f%10s%18.3f%10s\n", s$step[i], s$d_qaly[i], dollars(s$d_cost[i]),
                                        s$ly_kf_standard[i], dollars(s$icer[i])))
```

```text
24-month KF risk without Renavex: trial model in the trial population 9.49%, in the real-world population 8.94%; real world 3.24%
calibrated KF hazard multiplier: 0.350
Ontario costs: base 4,456, Renavex 2,099 (plan pays 2,503 for the drug), dialysis 60,159

Renavex vs standard care (1.5%)              dQALY     dCost LY after KF (std)      ICER
0 trial population, effect and costs         0.899     8,190             2.936     9,107
1 + real-world population                    0.776     8,183             2.285    10,545
2 + real-world baseline KF risk              0.684    15,341             1.025    22,420
3 + real-world effect                        0.323    14,004             1.025    43,418
4 + Ontario costs                            0.323    15,867             1.025    49,195
```

Read the table one step at a time.

- **Step 1, population:** an older population dies sooner, so it spends fewer years after kidney failure (2.29 vs 2.94 life-years on dialysis under standard care). It has fewer years in which to gain. The QALY gain falls from 0.90 to 0.78, and the ICER rises from $9,107 to $10,545.

---

## 56.4 Calibrate the baseline risk (35 min)

Even standardized to Corridor Health's people, the trial model predicts a 24-month kidney-failure risk of 8.9% without Renavex. Module 3 observed 3.2%. The trial enrolled people progressing faster than their age and eGFR alone predict, which is what kidney trials usually do: they recruit progressors to get enough events. Calibration multiplies the KF hazard (for every option) by the factor that makes the model match the real-world risk: 0.350.

- **Step 2, baseline risk:** with a third of the KF risk, there is a third as much dialysis for Renavex to avoid (1.03 instead of 2.29 years). The QALY gain falls to 0.68, the cost increment nearly doubles to $15,341 because fewer dialysis savings offset the drug, and the ICER doubles to $22,420.

Calibrating one 24-month risk and extrapolating it for life assumes the trial's hazard *shape* holds in the real world. That is a scenario to state, not a fact.

---

## 56.5 The real-world effect and Ontario costs (30 min)

- **Step 3, effect:** Module 3's ratios (KF 0.803, death 0.948) replace the trial's (KF hazard ratio 0.72, death 0.87). The QALY gain halves to 0.32, because both real-world benefits are smaller: 0.80 against 0.72 on kidney failure, and 0.95 against 0.87 on death. The ICER is $43,418.
- **Step 4, costs:** Ontario's costs replace the trial's: a CKD year at $4,456, a dialysis year at $60,159 extra (Day 51), and Renavex as the Ontario plan pays it. The ICER is $49,195, just below $50,000.

The trial says Renavex costs $9,107 per QALY. The same model with Ontario's population, risk, observed effect and costs says $49,195. Steps 1, 2 and 4 are uses of real-world data that reviewers generally accept. Step 3 replaces a randomized effect with an observational one, and the whole difference between $22,000 and $43,000 rests on it.

**Try it (15 min).** The real-world KF ratio's 95% interval is 0.511 to 1.003, and the death ratio's interval includes 1. What does the ICER do?

<details><summary>Solution</summary>

```r
# Day 56 Try it: the real-world KF ratio's 95% interval is 0.511 to 1.003, and the death ratio's includes 1.
# What does the ICER do at those values? (Step 4 inputs otherwise.)
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v)
pop <- rwe_population()
ri <- read.csv("docs/m5_rwe_inputs.csv"); rownames(ri) <- ri$item
mi <- read.csv("docs/m5_rwe_model_inputs.csv"); mi <- setNames(mi$value, mi$item)
k_on <- mi[c("base", "renavex", "dialysis")]
for (s in list(c(kf = ri["kf_ratio", "low"], death = ri["death_ratio", "value"]), c(kf = ri["kf_ratio", "value"], death = ri["death_ratio", "value"]),
               c(kf = ri["kf_ratio", "high"], death = ri["death_ratio", "value"]), c(kf = ri["kf_ratio", "value"], death = 1))) {
  r <- increment(pop, p, rwe_options(mi[["kf_multiplier"]], s, k_on[["renavex"]]), u, k_on)
  cat(sprintf("KF ratio %.3f, death ratio %.3f: dQALY %.3f, dCost %s, ICER %s\n", s[["kf"]], s[["death"]], r[["d_qaly"]],
              dollars(r[["d_cost"]]), if (r[["d_qaly"]] > 0) dollars(r[["icer"]]) else "Renavex dominated or no gain"))
}
```

```text
KF ratio 0.511, death ratio 0.948: dQALY 0.559, dCost -504, ICER -902
KF ratio 0.803, death ratio 0.948: dQALY 0.323, dCost 15,867, ICER 49,195
KF ratio 1.003, death ratio 0.948: dQALY 0.174, dCost 26,240, ICER 151,136
KF ratio 0.803, death ratio 1.000: dQALY 0.142, dCost 12,048, ICER 84,615
```

At the KF ratio's lower bound Renavex is dominant (cheaper and better). At its upper bound the ICER is $151,136. With no death benefit it is $84,615. The real-world effect is too uncertain to anchor a reimbursement decision. It belongs in a scenario, beside a base case built on the trial's effect, and it is an obvious candidate for the value-of-information analysis of Day 77.

</details>

> **Why it matters at work:** "Is the trial population our population?" is the first question an Ontario Health or INESSS analyst asks of a submission. Replacing the population, baseline risk and costs with provincial data, step by step, and keeping the randomized effect unless there is a reason not to, is the core of a provincial adaptation. RWE teams at ICES and in industry produce exactly the inputs this lesson used.
>
> **Where you'll meet this:** CDA-AMC's guidance for reporting real-world evidence; provincial adaptations of global models; reassessments after listing with real-world data

---

## 56.6 Truth check (20 min)

```r
# Day 56 truth check: (1) the trial model transported to the real-world population, with the generator's
# true trial parameters, utilities and costs; (2) step 3 with Module 3's true real-world effects (ATT:
# KF 0.77, death 0.90) instead of the estimated 0.803 and 0.948.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
pop <- rwe_population(); ti <- true_inputs(tr)
s <- read.csv("docs/m5_rwe_steps.csv"); mi <- read.csv("docs/m5_rwe_model_inputs.csv"); mi <- setNames(mi$value, mi$item)
t1 <- increment(pop, ti$p, rwe_options(), ti$u, ti$k)
t3 <- increment(pop, p, rwe_options(mi[["kf_multiplier"]], c(kf = 0.77, death = 0.90), k[["renavex"]]), u, k)
cat(sprintf("%-44s%10s%10s\n", "", "estimate", "truth"))
cat(sprintf("%-44s%10.3f%10.3f\n", "step 1, QALYs gained", s$d_qaly[2], t1[["d_qaly"]]))
cat(sprintf("%-44s%10s%10s\n", "step 1, ICER", dollars(s$icer[2]), dollars(t1[["icer"]])))
cat(sprintf("%-44s%10.3f%10.3f\n", "step 3, QALYs gained (true real-world effect)", s$d_qaly[4], t3[["d_qaly"]]))
cat(sprintf("%-44s%10s%10s\n", "step 3, ICER (true real-world effect)", dollars(s$icer[4]), dollars(t3[["icer"]])))
cat(sprintf("\ntrue 24-month KF risk without Renavex in the trial (placebo arm, all patients): %.2f%%\n",
            100 * mean(with(read.csv("data/truth/trial_event_times.csv"), !is.na(t_kidney_failure) & t_kidney_failure < 2)[tr$rx == 0])))
```

```text
                                              estimate     truth
step 1, QALYs gained                             0.776     0.799
step 1, ICER                                    10,545     9,534
step 3, QALYs gained (true real-world effect)     0.323     0.525
step 3, ICER (true real-world effect)           43,418    29,908

true 24-month KF risk without Renavex in the trial (placebo arm, all patients): 10.03%
```

Two checks:

1. **Transporting the trial model works.** With the generator's true trial parameters, the real-world population gains 0.80 QALYs at $9,534 per QALY. The estimated model gives 0.78 and $10,545.
2. **The real-world effect is the weak input.** With Module 3's *true* real-world effects (KF 0.77, death 0.90), step 3 gains 0.53 QALYs at $29,908. The estimated effects give 0.32 and $43,418. The estimated effects (0.803 and 0.948, against true values of 0.77 and 0.90) move the ICER from $29,908 to $43,418.

The truth also confirms the calibration's premise: 10.0% of the trial's placebo patients truly reached kidney failure within two years, three times the real-world 3.2%.

---

## 56.7 Counting the effect twice (20 min)

**Bug of the day.** The analyst sets the option's KF and death ratios to the real-world values but leaves the Renavex indicator on, so the trial's coefficients still apply.

```r
# Day 56.7 bug: the real-world ratios are applied on top of the trial's Renavex coefficients, so the
# treatment effect is counted twice (KF hazard x 0.72 from the trial, then x 0.80 again).
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
pop <- rwe_population()
ri <- read.csv("docs/m5_rwe_inputs.csv"); ri <- setNames(ri$value, ri$item)
mi <- read.csv("docs/m5_rwe_model_inputs.csv"); mi <- setNames(mi$value, mi$item)
eff <- c(kf = ri[["kf_ratio"]], death = ri[["death_ratio"]])
right <- increment(pop, p, rwe_options(mi[["kf_multiplier"]], eff, k[["renavex"]]), u, k)
o <- rwe_options(mi[["kf_multiplier"]], eff, 0); o$renavex[2] <- 1                # trial effect switched back on
wrong <- increment(pop, p, o, u, k)
cat(sprintf("real-world effect only:        dQALY %.3f, ICER %s\nreal-world effect on top of trial's: dQALY %.3f, ICER %s\n",
            right[["d_qaly"]], dollars(right[["icer"]]), wrong[["d_qaly"]], dollars(wrong[["icer"]])))
```

```text
real-world effect only:        dQALY 0.323, ICER 43,418
real-world effect on top of trial's: dQALY 0.994, ICER 9,530
```

The QALY gain triples and the ICER falls from $43,418 to $9,530. The effect is applied twice: 0.72 × 0.80 on kidney failure. Whenever an input is replaced, check that the old one is switched off. A stepped table like 56.3's, where each step changes one thing, makes this kind of error visible.

---

## 56.8 Mini-project: the RWE-informed table (45 min)

```r
# Day 56.8 mini-project: the RWE-informed analysis as a reviewer would want it: each input, where it comes
# from, and what it does to the result, one step at a time (docs/m5_rwe_cea.md).
source("r/econ.R")
s <- read.csv("docs/m5_rwe_steps.csv"); ri <- read.csv("docs/m5_rwe_inputs.csv")
d <- function(x) trimws(dollars(x))
src <- c("Renavex trial (Days 42-46)", "Corridor Health eligible population, January 2026 (8,092 people; Module 3)",
         "Module 3: 24-month KF risk under 'never Renavex' (IPCW), 3.24%",
         "Module 3 capstone: KF ratio 0.803 (0.511-1.003), death 0.948 (0.777-1.158)",
         "Days 51-52: Ontario administrative and micro-costing data, drug plan share")
md <- c("# Renavex vs standard care with real-world evidence (course exercise)", "",
        "Lifetime, 1.5% discounting, publicly funded payer. Each row adds one real-world input to the row above.", "",
        "| Step | Source of the new input | QALYs gained | Extra cost | ICER |", "|---|---|---|---|---|",
        sprintf("| %s | %s | %.3f | %s | %s |", sub("^[0-9] ", "", s$step), src, s$d_qaly, d(s$d_cost), d(s$icer)), "",
        "Limitations: the real-world ratios are 24-month risk ratios applied as constant hazard ratios for life; the trial model is extrapolated to ages outside the trial; only the KF hazard is calibrated (death is not); the real-world effect comes from one observational analysis whose interval includes no effect.")
writeLines(md, "docs/m5_rwe_cea.md")
cat(md, sep = "\n")
```

```markdown
# Renavex vs standard care with real-world evidence (course exercise)

Lifetime, 1.5% discounting, publicly funded payer. Each row adds one real-world input to the row above.

| Step | Source of the new input | QALYs gained | Extra cost | ICER |
|---|---|---|---|---|
| trial population, effect and costs | Renavex trial (Days 42-46) | 0.899 | 8,190 | 9,107 |
| + real-world population | Corridor Health eligible population, January 2026 (8,092 people; Module 3) | 0.776 | 8,183 | 10,545 |
| + real-world baseline KF risk | Module 3: 24-month KF risk under 'never Renavex' (IPCW), 3.24% | 0.684 | 15,341 | 22,420 |
| + real-world effect | Module 3 capstone: KF ratio 0.803 (0.511-1.003), death 0.948 (0.777-1.158) | 0.323 | 14,004 | 43,418 |
| + Ontario costs | Days 51-52: Ontario administrative and micro-costing data, drug plan share | 0.323 | 15,867 | 49,195 |

Limitations: the real-world ratios are 24-month risk ratios applied as constant hazard ratios for life; the trial model is extrapolated to ages outside the trial; only the KF hazard is calibrated (death is not); the real-world effect comes from one observational analysis whose interval includes no effect.
```

---

## 56.9 Check it in Python (10 min)

```python
"""Day 56: the calibrated 24-month kidney-failure risk recomputed in Python from the saved parameters."""

import numpy as np
import pandas as pd

p = pd.read_csv("docs/m5_lifetime_parameters.csv").set_index("parameter").value
pop = pd.read_csv("docs/m5_rwe_population.csv")
mult = pd.read_csv("docs/m5_rwe_model_inputs.csv").set_index("item").value["kf_multiplier"]
a, e = (pop.age - 66) / 10, (pop.egfr - 40) / 10
t = np.linspace(0, 2, 241)
risk = []
for ai, ei in zip(a, e):
    hk = mult * p.kf_scale * np.exp(p.kf_age10 * ai + p.kf_egfr10 * ei) * t ** p.kf_shape
    hd = p.death_rate * np.exp(p.death_age10 * ai + p.death_egfr10 * ei) / p.b * (np.exp(p.b * t) - 1)
    s = np.exp(-hk - hd)
    risk.append(np.sum(np.diff(hk) * (s[1:] + s[:-1]) / 2))
print(f"calibrated 24-month KF risk without Renavex: {np.average(risk, weights=pop.people):.4f} (target 0.0324)")
```

```text
calibrated 24-month KF risk without Renavex: 0.0324 (target 0.0324)
```

### 56.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 56: the lifetime model with real-world population, baseline risk, effect and Ontario costs"
```

### Day 56 checklist

- [ ] I can say which model inputs RWE supplies credibly (population, baseline risk, costs) and which it supplies weakly (relative effect)
- [ ] I export the real-world population as aggregates and rebuild a model population from them
- [ ] I calibrate the baseline hazard to a real-world risk and state the assumption it makes
- [ ] I replace inputs one at a time in a stepped table, switching the old input off
- [ ] I treat an observational effect as a scenario, with its interval, beside the trial's effect

## Bloc français (30 min)

**Thème : les données du monde réel dans le modèle.**

> Nous avons remplacé, une à une, les données de l'essai par des données du monde réel : la population admissible de Corridor Health, le risque de base d'insuffisance rénale, l'effet observé et les coûts ontariens. Le risque de base observé est trois fois plus faible que dans l'essai, qui recrutait des patients à progression rapide. Le ratio passe d'environ 9 100 $ à environ 49 200 $ par AVAQ gagnée.

| Français | English |
|---|---|
| les données du monde réel (DMR) | real-world data |
| les données probantes du monde réel | real-world evidence |
| la population admissible | the eligible population |
| le risque de base | the baseline risk |
| l'étalonnage (la calibration) | calibration |
| la transposabilité | transportability, generalizability |
| l'effet relatif | the relative effect |
| l'essai émulé | the emulated trial |
| le confondant non mesuré | the unmeasured confounder |
| l'analyse par étapes | the stepped analysis |
| le scénario | the scenario |
| l'adaptation provinciale | the provincial adaptation |

**Exercices**

1. Translate: "The trial recruited patients whose disease progressed faster than in the province."
2. Translate: « L'effet observé dans les données du monde réel est présenté comme un scénario. »
3. In three French sentences, explain to an INESSS reviewer which real-world inputs you used and why.

<details><summary>Réponses</summary>

1. *L'essai a recruté des patients dont la maladie progressait plus vite que dans la province.*
2. "The effect observed in real-world data is presented as a scenario."
3. Example: *Nous avons utilisé les données du monde réel pour la population admissible, le risque de base d'insuffisance rénale et les coûts, qui sont des descriptions fiables du système. L'effet relatif de l'essai reste notre analyse de référence, car il repose sur la randomisation. L'effet observé, plus faible et très incertain, est présenté comme un scénario.*

</details>
