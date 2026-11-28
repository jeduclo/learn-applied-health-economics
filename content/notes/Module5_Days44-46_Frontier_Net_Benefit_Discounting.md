# DAY 44 — Multiple Comparators and the Efficiency Frontier

Real decisions rarely have two options. A provincial plan deciding on Renavex can choose among several:

- standard care;
- an SGLT2 inhibitor (generic or brand);
- Renavex;
- Renavex added to an SGLT2 inhibitor.

With several options, comparing each with standard care is wrong. The right tool is the **efficiency frontier**: drop the options that are dominated, drop the options that a mix of others beats (extended dominance), and compute each remaining ICER against the next option on the frontier. Today the frontier gives an uncomfortable answer for the sponsor. Renavex alone is never the best use of money. Renavex on top of a generic SGLT2 inhibitor is.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 44.1 More than two options |
| 0:20 – 0:55 | 44.2 Five options |
| 0:55 – 1:35 | 44.3 The efficiency frontier |
| 1:35 – 1:50 | Break |
| 1:50 – 2:25 | 44.4 Extended dominance |
| 2:25 – 2:55 | 44.5 Truth check |
| 2:55 – 3:10 | Break |
| 3:10 – 3:35 | 44.6 Every option against standard care |
| 3:35 – 4:25 | 44.7 Mini-project: the sequential table |
| 4:25 – 4:45 | 44.8 Check it in Python |
| 4:45 – 5:00 | 44.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 44.1 More than two options (20 min)

The CDA-AMC guidelines ask for every relevant comparator: whatever patients in Canada would otherwise receive, which can include combinations and drugs used off-label. When there are several, the options are **mutually exclusive** for a given patient: each patient gets one strategy. The question is not "is each option worth it compared with doing nothing?" but "which one option is the best use of the money?" Three rules answer it:

1. **Dominance.** If an option costs more and gives no more health than another, drop it.
2. **Extended dominance.** If an option's ICER is higher than the ICER of the next, more effective option, drop it: a mix of its neighbours would give more health for the same money.
3. **Sequential ICERs.** Compare each remaining option with the next cheaper one on the frontier. The best option at threshold k is the most effective one whose sequential ICER is below k.

---

## 44.2 Five options (35 min)

The new input file holds course values for an SGLT2 inhibitor:

- hazard ratios of 0.85 for kidney failure and 0.92 for death, as a network meta-analysis would provide;
- an annual cost of $450 for a generic version and $1,100 for a brand version.

Renavex's own effect and cost come from its trial (Days 42–43). An option multiplies the hazards by its hazard ratios. For the combination this assumes the effects multiply, with no interaction, an assumption a real submission would have to defend. The model and everything else are Day 42's.

```r
# ---------------------------------------------------------------- several options (Days 44-46)
# Options = the trial's arms plus course inputs for other treatments (data/comparator_inputs.csv). An
# option multiplies the KF and death hazards by its hazard ratios (proportional hazards, effects combine by
# multiplication) and adds its annual cost for every year alive. Renavex's own effect and extra cost
# come from the trial (rx = 1 and the Day 43 regression).
read_options <- function(file = "data/comparator_inputs.csv") read.csv(file)

option_outcomes <- function(tr, p, options, u, k, horizon = HORIZON, rate = 0) {
  rows <- lapply(seq_len(nrow(options)), function(i) {
    o <- options[i, ]
    q <- p
    q$kf_scale <- p$kf_scale * o$kf_hr
    q$death_rate <- p$death_rate * o$death_hr
    s <- summarise_occupancy(occupancy(q, everyone(tr, q, o$renavex), horizon = horizon), rate)
    extra <- o$annual_cost + o$renavex * k[["renavex"]]
    data.frame(option = o$option, ly = s[["ly"]], ly_kf = s[["ly_kf"]],
               qaly = u[["no_kf"]] * s[["ly_no_kf"]] + u[["kf"]] * s[["ly_kf"]],
               cost = (k[["base"]] + extra) * s[["ly"]] + k[["dialysis"]] * s[["ly_kf"]])
  })
  do.call(rbind, rows)
}
```

```r
# Day 44.2: five options for adults with type 2 diabetes and CKD. Lifetime costs and QALYs (35 years,
# undiscounted as on Day 43; Day 46 discounts). Saved for the rest of Days 44-46.
options(width = 130)
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
options <- read_options()
cat("Inputs (data/comparator_inputs.csv; Renavex's effect and cost come from its trial):\n")
print(options, row.names = FALSE)
d <- option_outcomes(tr, fit_lifetime(tr), options, state_utilities(v), state_costs(v))
cat(sprintf("\n%-38s%8s%8s%10s%12s\n", "option", "LYs", "LYs KF", "QALYs", "cost"))
for (i in seq_len(nrow(d)))
  cat(sprintf("%-38s%8.2f%8.2f%10.3f%12s\n", d$option[i], d$ly[i], d$ly_kf[i], d$qaly[i], dollars(d$cost[i])))
write.csv(d, "docs/m5_options.csv", row.names = FALSE)
```

```text
Inputs (data/comparator_inputs.csv; Renavex's effect and cost come from its trial):
                              option renavex kf_hr death_hr annual_cost                         source
                       standard care       0  1.00     1.00           0                     comparator
           SGLT2 inhibitor (generic)       0  0.85     0.92         450                  course values
             SGLT2 inhibitor (brand)       0  0.85     0.92        1100                  course values
                             Renavex       1  1.00     1.00           0 effect and cost from the trial
 Renavex + SGLT2 inhibitor (generic)       1  0.85     0.92         450          trial + course values

option                                     LYs  LYs KF     QALYs        cost
standard care                            12.61    3.49     9.493     265,220
SGLT2 inhibitor (generic)                13.33    3.36    10.104     265,668
SGLT2 inhibitor (brand)                  13.33    3.36    10.104     274,333
Renavex                                  13.91    3.16    10.622     276,693
Renavex + SGLT2 inhibitor (generic)      14.65    3.01    11.254     277,987
```

The generic SGLT2 inhibitor adds 0.72 life-years at almost no net cost: its $450 a year is nearly paid back by dialysis avoided. The combination gains the most, 1.76 QALYs more than standard care.

---

## 44.3 The efficiency frontier (40 min)

```r
# The efficiency frontier. Sort by cost; drop options that cost more and give no more health than a
# cheaper one (dominated); then drop options whose ICER is higher than the next option's (extendedly
# dominated: a mix of the neighbours would give more health for the same cost). Sequential ICERs are
# computed against the previous option on the frontier.
frontier <- function(d) {
  d <- d[order(d$cost, -d$qaly), ]
  d$status <- "frontier"
  best <- -Inf
  for (i in seq_len(nrow(d))) {
    if (d$qaly[i] <= best) d$status[i] <- "dominated" else best <- d$qaly[i]
  }
  repeat {
    f <- which(d$status == "frontier")
    icers <- diff(d$cost[f]) / diff(d$qaly[f])
    bad <- which(diff(icers) < 0)                 # an ICER higher than the next one
    if (!length(bad)) break
    d$status[f[bad[1] + 1]] <- "extendedly dominated"
  }
  f <- which(d$status == "frontier")
  d$icer <- NA
  d$icer[f[-1]] <- diff(d$cost[f]) / diff(d$qaly[f])
  rownames(d) <- NULL
  d
}
```

```r
# Day 44.3: the efficiency frontier, step by step.
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
d <- read.csv("docs/m5_options.csv")
s <- d[order(d$cost), ]
cat("1. Sort by cost:\n")
for (i in seq_len(nrow(s))) cat(sprintf("   %-38s%12s%10.3f\n", s$option[i], dollars(s$cost[i]), s$qaly[i]))
f <- frontier(d)
cat("\n2. Dominated: costs more than a cheaper option and gives no more health\n")
for (o in f$option[f$status == "dominated"]) cat("   ", o, "\n")
cat("\n3. Extendedly dominated: its ICER is higher than the next option's\n")
for (o in f$option[f$status == "extendedly dominated"]) cat("   ", o, "\n")
cat("\n4. The frontier, with sequential ICERs (each vs the previous option on the frontier):\n")
cat(sprintf("   %-38s%12s%10s%14s  %s\n", "option", "cost", "QALYs", "ICER", "status"))
for (i in seq_len(nrow(f)))
  cat(sprintf("   %-38s%12s%10.3f%14s  %s\n", f$option[i], dollars(f$cost[i]), f$qaly[i],
              ifelse(is.na(f$icer[i]), "", dollars(f$icer[i])), f$status[i]))
base <- f[f$option == "standard care", ]
f$dq <- f$qaly - base$qaly
f$dc <- (f$cost - base$cost) / 1000
fr <- f[f$status == "frontier", ]
g <- ggplot(f, aes(dq, dc)) +
  geom_line(data = fr, colour = "#f5a524", linewidth = 1) +
  geom_point(aes(colour = status), size = 3) +
  geom_text(aes(label = option), hjust = -0.08, vjust = 1.4, size = 3.3) +
  scale_colour_manual(values = c("frontier" = "#f5a524", "dominated" = "#9aa6bf", "extendedly dominated" = "#e5484d")) +
  scale_x_continuous(limits = c(-0.05, 2.75)) +
  labs(x = "QALYs gained vs standard care (35 years, undiscounted)", y = "Extra cost vs standard care ($ thousands)",
       colour = NULL, title = "The efficiency frontier: five options for CKD in type 2 diabetes") +
  theme_minimal(base_size = 12) + theme(legend.position = "top")
ggsave("figures/day44_frontier.png", g, width = 9, height = 5.2, dpi = 110)
```

```text
1. Sort by cost:
   standard care                              265,220     9.493
   SGLT2 inhibitor (generic)                  265,668    10.104
   SGLT2 inhibitor (brand)                    274,333    10.104
   Renavex                                    276,693    10.622
   Renavex + SGLT2 inhibitor (generic)        277,987    11.254

2. Dominated: costs more than a cheaper option and gives no more health
    SGLT2 inhibitor (brand) 

3. Extendedly dominated: its ICER is higher than the next option's
    Renavex 

4. The frontier, with sequential ICERs (each vs the previous option on the frontier):
   option                                        cost     QALYs          ICER  status
   standard care                              265,220     9.493                frontier
   SGLT2 inhibitor (generic)                  265,668    10.104           733  frontier
   SGLT2 inhibitor (brand)                    274,333    10.104                dominated
   Renavex                                    276,693    10.622                extendedly dominated
   Renavex + SGLT2 inhibitor (generic)        277,987    11.254        10,713  frontier
```

![The efficiency frontier: dominated options lie above and left of the line](figures/day44_frontier.png)

Read the figure as a map of value for money.

- **The frontier** joins the options that give the most health for each level of spending: standard care, then the generic SGLT2 inhibitor, then the combination.
- **The brand SGLT2 inhibitor** gives exactly the generic's health for $8,665 more per patient. It is dominated.
- **Renavex alone** sits above the frontier line: some point on the line gives more health for its cost.

The sequential ICERs are $733 per QALY for the generic SGLT2 inhibitor over standard care, then $10,713 for adding Renavex.

---

## 44.4 Extended dominance (35 min)

Renavex alone costs more than the generic SGLT2 inhibitor and gains more. Why drop it?

```r
# Day 44.4: why Renavex alone is "extendedly dominated". Treat a share s of patients with the combination
# and the rest with the generic SGLT2 inhibitor: at the same cost as Renavex alone, the mix gains more.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
a <- d[d$option == "SGLT2 inhibitor (generic)", ]
b <- d[d$option == "Renavex + SGLT2 inhibitor (generic)", ]
r <- d[d$option == "Renavex", ]
s <- (r$cost - a$cost) / (b$cost - a$cost)
mix_q <- a$qaly + s * (b$qaly - a$qaly)
cat(sprintf("Renavex alone:              cost %s, QALYs %.3f\n", dollars(r$cost), r$qaly))
cat(sprintf("Mix (%.0f%% combination, %.0f%% generic SGLT2): cost %s, QALYs %.3f\n", 100 * s, 100 * (1 - s),
            dollars(a$cost + s * (b$cost - a$cost)), mix_q))
cat(sprintf("\nSame money, %.3f more QALYs per patient: Renavex alone is never the best use of the budget.\n", mix_q - r$qaly))
cat(sprintf("ICERs: generic SGLT2 -> Renavex %s; Renavex -> combination %s. The second is lower than the first.\n",
            dollars(icer(r$cost - a$cost, r$qaly - a$qaly)), dollars(icer(b$cost - r$cost, b$qaly - r$qaly))))
```

```text
Renavex alone:              cost 276,693, QALYs 10.622
Mix (89% combination, 11% generic SGLT2): cost 276,693, QALYs 11.134

Same money, 0.512 more QALYs per patient: Renavex alone is never the best use of the budget.
ICERs: generic SGLT2 -> Renavex 21,322; Renavex -> combination 2,045. The second is lower than the first.
```

Suppose 89% of patients got the combination and 11% the generic SGLT2 inhibitor. That mix costs exactly what Renavex alone costs and gains 0.51 more QALYs per patient. Whatever the threshold, Renavex alone is never the best choice. The signature is in the ICERs:

- moving from the generic SGLT2 inhibitor to Renavex alone costs $21,322 per QALY;
- moving on from Renavex alone to the combination costs only $2,045 per QALY.

ICERs along a frontier must rise. When they fall, the option in the middle is extendedly dominated.

The mix is a thought experiment, not a policy: the payer will not randomize patients. The conclusion stands anyway. Renavex alone is the wrong option for patients who can take an SGLT2 inhibitor. In a real review this would push the recommendation toward "reimburse as add-on to an SGLT2 inhibitor", or toward a lower price.

> **Why it matters at work:** sequential analysis is required in the CDA-AMC reference case whenever there are more than two comparators, and reviewers routinely find sponsor submissions that compared the new drug only with the cheapest option. Recognizing extended dominance, and explaining it in one sentence to a committee, is a core skill of the job.
>
> **Where you'll meet this:** CDA-AMC Reimbursement Review reports ("sequential analysis" tables); INESSS economic evaluations; consulting models with several dosing strategies; screening strategies (Day 63), where many options are compared at once

---

## 44.5 Truth check (30 min)

The generator's true trial hazards are known, so the same five options can be run through the true model. The SGLT2 inputs are course values in both versions, so the check tests the parts that come from the trial.

```r
# The generator's true trial hazards (data/make_data.py: KF_LAMBDA, KF_SHAPE, KF_BETA, DEATH_A, DEATH_B,
# DEATH_BETA, DEATH_AFTER_KF), in this file's parameterization (age per 10 years, eGFR per 10 points).
# For truth checks only.
true_parameters <- function() {
  list(covariates = c("rx", "age10", "egfr10"), b = 0.085, kf_shape = 1.25, kf_scale = 0.045,
       kf_beta = c(rx = -0.36, age10 = -0.10, egfr10 = -0.45), death_rate = 0.022,
       death_beta = c(rx = -0.12, age10 = 0.75, egfr10 = -0.10), hr_after_kf = 3.5)
}
```

```r
# Day 44 truth check: the same five options with the generator's true trial hazards (expected values over
# the trial's 3,000 patients) and complete-data utilities and costs. The SGLT2 inputs are course values
# in both: the check tests the trial-based parts.
source("r/econ.R")
tr <- trial_load()
ti <- true_inputs(tr)
f <- frontier(option_outcomes(tr, ti$p, read_options(), ti$u, ti$k))
m <- frontier(read.csv("docs/m5_options.csv"))
cat(sprintf("%-38s%10s%10s%22s%12s%12s\n", "", "QALYs", "", "status", "ICER", ""))
cat(sprintf("%-38s%10s%10s%22s%12s%12s\n", "option", "model", "truth", "(truth)", "model", "truth"))
for (o in f$option) {
  a <- m[m$option == o, ]; b <- f[f$option == o, ]
  cat(sprintf("%-38s%10.3f%10.3f%22s%12s%12s\n", o, a$qaly, b$qaly, b$status,
              ifelse(is.na(a$icer), "", dollars(a$icer)), ifelse(is.na(b$icer), "", dollars(b$icer))))
}
```

```text
                                           QALYs                          status        ICER            
option                                     model     truth               (truth)       model       truth
standard care                              9.493     8.641              frontier                        
SGLT2 inhibitor (generic)                 10.104     9.259              frontier         733       7,296
Renavex                                   10.622     9.805  extendedly dominated                        
SGLT2 inhibitor (brand)                   10.104     9.259             dominated                        
Renavex + SGLT2 inhibitor (generic)       11.254    10.460              frontier      10,713       9,178
```

The truth has the same frontier, with Renavex alone extendedly dominated and the brand SGLT2 inhibitor dominated, and a similar ICER for adding Renavex ($9,178 against $10,713). The generic SGLT2 inhibitor's ICER is $7,296 in the truth against $733 in the model. The model's dialysis savings almost exactly offset the drug's cost, so a small error in either moves the ICER a lot. Such ratios are fragile when the incremental cost is near zero, which is another reason Day 45 prefers net benefit.

---

## 44.6 Every option against standard care (25 min)

**Bug of the day.** A draft submission compares every option with standard care and reports "the most cost-effective option" as the one with the lowest ICER.

```r
# Day 44 bug: compare every option with standard care and pick the lowest ICER.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
base <- d[d$option == "standard care", ]
o <- d[d$option != "standard care", ]
o$icer_vs_standard <- (o$cost - base$cost) / (o$qaly - base$qaly)
cat(sprintf("%-38s%18s\n", "option", "ICER vs standard"))
for (i in seq_len(nrow(o))) cat(sprintf("%-38s%18s\n", o$option[i], dollars(o$icer_vs_standard[i])))
pick <- o$option[which.min(o$icer_vs_standard)]
cat(sprintf("\nLowest ICER vs standard care: %s\n", pick))
cat(sprintf("Best option at $50,000 per QALY (highest net benefit): %s\n", best_option(d, 50000)))
nhb <- function(opt) with(d[d$option == opt, ], qaly - cost / 50000)
cat(sprintf("Health lost per patient by the bug: %.3f QALYs (net health benefit at $50,000)\n",
            nhb(best_option(d, 50000)) - nhb(pick)))
cat("\nEvery option 'passes' against standard care. The question is what each extra dollar buys compared\n")
cat("with the next best option: sequential ICERs along the frontier.\n")
```

```text
option                                  ICER vs standard
SGLT2 inhibitor (generic)                            733
SGLT2 inhibitor (brand)                           14,896
Renavex                                           10,163
Renavex + SGLT2 inhibitor (generic)                7,247

Lowest ICER vs standard care: SGLT2 inhibitor (generic)
Best option at $50,000 per QALY (highest net benefit): Renavex + SGLT2 inhibitor (generic)
Health lost per patient by the bug: 0.904 QALYs (net health benefit at $50,000)

Every option 'passes' against standard care. The question is what each extra dollar buys compared
with the next best option: sequential ICERs along the frontier.
```

The lowest ICER against standard care belongs to the generic SGLT2 inhibitor ($733). But at $50,000 per QALY the combination is far better: choosing the "most cost-effective" option loses 0.90 QALYs per patient in net health terms. The lowest ICER tells you which option is cheapest per QALY, not which option a payer should choose. Some options buy much more health at a still-acceptable price. Every option on the list "passes" against standard care. Only the sequential comparison tells you what each extra dollar buys.

---

## 44.7 Mini-project: the sequential table (50 min)

Write the sequential analysis table in the layout CDA-AMC uses and save it for the Module 5 capstone.

```r
# Day 44 mini-project: the sequential analysis table as CDA-AMC reports present it.
source("r/econ.R")
f <- frontier(read.csv("docs/m5_options.csv"))
out <- data.frame(option = f$option, total_cost = round(f$cost), total_qalys = round(f$qaly, 3),
                  sequential_icer = ifelse(f$status == "frontier", ifelse(is.na(f$icer), "reference", dollars(f$icer)),
                                           ifelse(f$status == "dominated", "dominated", "extendedly dominated")))
ref <- f$option[f$status == "frontier"]
cat("Table. Sequential cost-utility analysis, lifetime, undiscounted (course scenario)\n\n")
cat(sprintf("%-38s%12s%10s%26s\n", "Option", "Cost ($)", "QALYs", "Sequential ICER ($/QALY)"))
for (i in seq_len(nrow(out)))
  cat(sprintf("%-38s%12s%10.3f%26s\n", out$option[i], dollars(out$total_cost[i]), out$total_qalys[i], out$sequential_icer[i]))
cat("\nDominated and extendedly dominated options are listed but excluded from the sequential ICERs.\n")
cat(sprintf("Options on the frontier: %s\n", paste(ref, collapse = " -> ")))
write.csv(out, "docs/m5_frontier.csv", row.names = FALSE)
```

```text
Table. Sequential cost-utility analysis, lifetime, undiscounted (course scenario)

Option                                    Cost ($)     QALYs  Sequential ICER ($/QALY)
standard care                              265,220     9.493                 reference
SGLT2 inhibitor (generic)                  265,668    10.104                       733
SGLT2 inhibitor (brand)                    274,333    10.104                 dominated
Renavex                                    276,693    10.622      extendedly dominated
Renavex + SGLT2 inhibitor (generic)        277,987    11.254                    10,713

Dominated and extendedly dominated options are listed but excluded from the sequential ICERs.
Options on the frontier: standard care -> SGLT2 inhibitor (generic) -> Renavex + SGLT2 inhibitor (generic)
```

**Try it (15 min).** Some patients cannot take an SGLT2 inhibitor (intolerance, or an eGFR too low to start one). Which options remain, and what is Renavex's ICER for them?

<details><summary>Solution</summary>

```r
# Day 44 exercise: patients who cannot take an SGLT2 inhibitor (intolerance, or eGFR too low to start one).
# Only standard care and Renavex are feasible options.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
f <- frontier(d[d$option %in% c("standard care", "Renavex"), ])
print(f[, c("option", "cost", "qaly", "status", "icer")], row.names = FALSE)
```

```text
        option     cost      qaly   status     icer
 standard care 265219.5  9.492634 frontier       NA
       Renavex 276693.3 10.621563 frontier 10163.45
```

With only standard care and Renavex available, Renavex is on the frontier at $10,163 per QALY, the Day 43 result. The frontier depends on which options are feasible for the population. That is why HTA recommendations often name subgroups ("for patients who cannot take an SGLT2 inhibitor"). The same drug can be extendedly dominated in one population and cost-effective in another.

</details>

---

## 44.8 Check it in Python (20 min)

```python
def frontier(d):
    """Efficiency frontier, as r/econ.R: sort by cost, drop dominated options, then drop options whose ICER
    is higher than the next option's (extendedly dominated). Adds `status` and sequential `icer`."""
    d = d.sort_values(["cost", "qaly"], ascending=[True, False]).reset_index(drop=True)
    d["status"] = "frontier"
    best = -np.inf
    for i in range(len(d)):
        if d.qaly[i] <= best:
            d.loc[i, "status"] = "dominated"
        else:
            best = d.qaly[i]
    while True:
        f = d.index[d.status == "frontier"]
        icers = np.diff(d.cost[f]) / np.diff(d.qaly[f])
        bad = np.where(np.diff(icers) < 0)[0]
        if not len(bad):
            break
        d.loc[f[bad[0] + 1], "status"] = "extendedly dominated"
    f = d.index[d.status == "frontier"]
    d["icer"] = np.nan
    d.loc[f[1:], "icer"] = np.diff(d.cost[f]) / np.diff(d.qaly[f])
    return d
```

```python
"""Day 44: the efficiency frontier in Python, from the options R saved (docs/m5_options.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.econ import frontier  # noqa: E402

f = frontier(pd.read_csv("docs/m5_options.csv"))
for _, r in f.iterrows():
    icer = "" if pd.isna(r.icer) else f"{r.icer:,.0f}"
    print(f"{r.option:<38}{r.cost:>12,.0f}{r.qaly:>9.3f}  {r.status:<22}{icer:>10}")
```

```text
standard care                              265,220    9.493  frontier                        
SGLT2 inhibitor (generic)                  265,668   10.104  frontier                     733
SGLT2 inhibitor (brand)                    274,333   10.104  dominated                       
Renavex                                    276,693   10.622  extendedly dominated            
Renavex + SGLT2 inhibitor (generic)        277,987   11.254  frontier                  10,713
```

### 44.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 44: five options, dominance, extended dominance and the efficiency frontier"
```

### Day 44 checklist

- [ ] I list every relevant comparator, including combinations, and treat them as mutually exclusive
- [ ] I remove dominated options, then extendedly dominated ones, in that order
- [ ] I compute sequential ICERs along the frontier, never all against standard care
- [ ] I can show extended dominance with a mix of the neighbouring options
- [ ] I state which options are feasible for which population

## Bloc français (30 min)

**Thème : la frontière d'efficience.**

> Lorsqu'il y a plusieurs options, on les classe selon leur coût. Une option dominée coûte plus cher et procure moins de bénéfices qu'une autre : on l'élimine. Une option qui fait l'objet d'une dominance élargie est moins efficiente qu'une combinaison des options voisines. On calcule ensuite les ratios différentiels de façon séquentielle, chaque option étant comparée à la précédente sur la frontière. Ici, Renavex seul n'est jamais le meilleur choix ; Renavex ajouté à un inhibiteur du SGLT2 générique l'est.

| Français | English |
|---|---|
| la frontière d'efficience | the efficiency frontier |
| l'option dominée | the dominated option |
| la dominance élargie | extended dominance |
| l'analyse séquentielle | sequential analysis |
| les options mutuellement exclusives | mutually exclusive options |
| le comparateur pertinent | the relevant comparator |
| le traitement d'association | combination therapy |
| le médicament générique | the generic drug |
| le médicament de marque | the brand-name drug |
| les soins usuels | standard care |
| l'inhibiteur du SGLT2 | the SGLT2 inhibitor |
| en ajout à | as an add-on to |

**Exercices**

1. Translate: "Renavex alone is extendedly dominated by a mix of the generic SGLT2 inhibitor and the combination."
2. Translate: « Le médicament de marque est dominé par le générique. »
3. In two French sentences, explain to a committee member why comparing every option with standard care is misleading.

<details><summary>Réponses</summary>

1. *Renavex seul fait l'objet d'une dominance élargie par une combinaison de l'inhibiteur du SGLT2 générique et du traitement d'association.*
2. "The brand-name drug is dominated by the generic."
3. Example: *Toutes les options semblent acceptables lorsqu'on les compare aux soins usuels. Ce qui compte, c'est ce que chaque dollar supplémentaire procure par rapport à la meilleure option suivante.*

</details>

# DAY 45 — Net Benefit and Willingness-to-Pay in Canada

The ICER is a ratio, and Days 43–44 showed how ratios mislead: negative values with two meanings, explosions when the denominator is near zero, and bookkeeping along a frontier. **Net benefit** removes the ratio. Value the health at k dollars per QALY and subtract the cost (net monetary benefit, NMB), or convert the cost into the QALYs it would have bought elsewhere and subtract (net health benefit, NHB). The best option is the one with the highest net benefit. That brings up the question this lesson answers for Canada: what is k? Canada has no official threshold, but the national HTA agency refers to one.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 45.1 Net monetary and net health benefit |
| 0:40 – 1:20 | 45.2 Net benefit across thresholds |
| 1:20 – 1:35 | Break |
| 1:35 – 2:15 | 45.3 Thresholds in Canada |
| 2:15 – 2:45 | 45.4 The price that meets a threshold |
| 2:45 – 3:00 | Break |
| 3:00 – 3:30 | 45.5 Net benefit and uncertainty |
| 3:30 – 3:50 | 45.6 Truth check |
| 3:50 – 4:10 | 45.7 Fund everything that passes |
| 4:10 – 4:40 | 45.8 Mini-project: health for a region |
| 4:40 – 4:50 | 45.9 Check it in Python |
| 4:50 – 5:00 | 45.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 45.1 Net monetary and net health benefit (40 min)

For an option with total cost C and total QALYs E, at threshold k:

$$\text{NMB} = k \cdot E - C \qquad\qquad \text{NHB} = E - \frac{C}{k}$$

NHB is NMB divided by k, so the two always choose the same option. NMB speaks to finance (dollars). NHB speaks to clinicians and the opportunity-cost argument of Day 41: it is the health gained minus the health the money would have bought elsewhere.

For two options, "incremental NMB > 0" is the same as "ICER < k" in the NE quadrant. Unlike the ICER, it is also right in every other quadrant without special cases.

```r
# Day 45.1: net monetary benefit (NMB = k x QALYs - cost) and net health benefit (NHB = QALYs - cost / k).
# With several options, choose the one with the highest net benefit: no ratios, no frontier bookkeeping.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
k <- 50000
d$nmb <- k * d$qaly - d$cost
d$nhb <- d$qaly - d$cost / k
base <- d[d$option == "standard care", ]
cat(sprintf("At k = $%s per QALY (lifetime, undiscounted)\n\n", dollars(k)))
cat(sprintf("%-38s%12s%12s%14s%12s\n", "option", "NMB ($)", "NHB (QALYs)", "inc. NMB", "inc. NHB"))
for (i in seq_len(nrow(d)))
  cat(sprintf("%-38s%12s%12.3f%14s%12.3f\n", d$option[i], dollars(d$nmb[i]), d$nhb[i],
              dollars(d$nmb[i] - base$nmb), d$nhb[i] - base$nhb))
cat(sprintf("\nHighest net benefit: %s\n", best_option(d, k)))
cat("Same answer as the frontier (Day 44): the frontier option whose sequential ICER is the highest below k.\n")
cat(sprintf("\nNHB reads as health: the combination is worth %.3f QALYs per patient more than standard care,\n",
            d$nhb[d$option == best_option(d, k)] - base$nhb))
cat(sprintf("after subtracting the QALYs its extra cost would have bought elsewhere at $%s per QALY.\n", dollars(k)))
```

```text
At k = $50,000 per QALY (lifetime, undiscounted)

option                                     NMB ($) NHB (QALYs)      inc. NMB    inc. NHB
standard care                              209,412       4.188             0       0.000
SGLT2 inhibitor (generic)                  239,555       4.791        30,143       0.603
SGLT2 inhibitor (brand)                    230,890       4.618        21,478       0.430
Renavex                                    254,385       5.088        44,973       0.899
Renavex + SGLT2 inhibitor (generic)        284,734       5.695        75,321       1.506

Highest net benefit: Renavex + SGLT2 inhibitor (generic)
Same answer as the frontier (Day 44): the frontier option whose sequential ICER is the highest below k.

NHB reads as health: the combination is worth 1.506 QALYs per patient more than standard care,
after subtracting the QALYs its extra cost would have bought elsewhere at $50,000 per QALY.
```

At $50,000 per QALY the combination has the highest net benefit: 1.51 QALYs per patient more than standard care after paying for itself. This is the same answer as Day 44's frontier, with one line of code (`best_option()`) instead of the dominance bookkeeping.

---

## 45.2 Net benefit across thresholds (40 min)

```r
# Day 45.2: net benefit across thresholds. The best option changes where two lines cross, and the
# crossing points are the sequential ICERs.
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
d <- read.csv("docs/m5_options.csv")
base <- d[d$option == "standard care", ]
grid <- seq(0, 60000, by = 250)
curves <- do.call(rbind, lapply(seq_len(nrow(d)), function(i)
  data.frame(option = d$option[i], k = grid, inc_nmb = grid * (d$qaly[i] - base$qaly) - (d$cost[i] - base$cost))))
best <- sapply(grid, function(k) best_option(d, k))
switches <- grid[which(best[-1] != best[-length(best)]) + 1]
cat("Best option as k rises:\n")
runs <- rle(best)
ends <- cumsum(runs$lengths)
starts <- c(1, head(ends, -1) + 1)
for (j in seq_along(runs$values))
  cat(sprintf("  $%7s to $%7s per QALY: %s\n", dollars(grid[starts[j]]), dollars(grid[ends[j]]), runs$values[j]))
f <- frontier(d)
cat(sprintf("\nSequential ICERs on the frontier: %s\n", paste(trimws(dollars(na.omit(f$icer))), collapse = ", ")))
g <- ggplot(curves, aes(k / 1000, inc_nmb / 1000, colour = option)) + geom_line(linewidth = 0.9) +
  geom_vline(xintercept = na.omit(f$icer) / 1000, linetype = "dotted") + coord_cartesian(xlim = c(0, 30), ylim = c(-15, 40)) +
  labs(x = "Threshold k ($ thousands per QALY)", y = "Net monetary benefit vs standard care ($ thousands)",
       colour = NULL, title = "Net benefit by threshold: the top line is the best option") +
  theme_minimal(base_size = 12) + theme(legend.position = "bottom") + guides(colour = guide_legend(ncol = 2))
ggsave("figures/day45_net_benefit.png", g, width = 9, height = 5.5, dpi = 110)
```

```text
Best option as k rises:
  $      0 to $    500 per QALY: standard care
  $    750 to $ 10,500 per QALY: SGLT2 inhibitor (generic)
  $ 10,750 to $ 60,000 per QALY: Renavex + SGLT2 inhibitor (generic)

Sequential ICERs on the frontier: 733, 10,713
```

![Incremental net monetary benefit of each option across thresholds, with the sequential ICERs marked](figures/day45_net_benefit.png)

Each option's incremental NMB is a straight line in k. Its slope is the QALY gain and its intercept is minus the cost. The best option at any k is the top line, and the top line changes exactly at the sequential ICERs ($733 and $10,713, the dotted lines). The plot shows extended dominance too: Renavex alone (red) is never the top line. The frontier, the sequential ICERs and "maximize net benefit" are three views of one calculation.

---

## 45.3 Thresholds in Canada (40 min)

**What k does Canada use?** There is no legislated or official threshold. Since late 2020, CADTH (now CDA-AMC) reimbursement reviews have referred to **$50,000 per QALY**, for oncology and non-oncology drugs alike. When a drug's revised ICER is above it, CDA-AMC states the price reduction needed to reach it. A review of CDA-AMC recommendations issued from 2020 to 2024 found a median required reduction of 74.5% where one was set, and the pCPA then negotiates the actual price confidentially. Other facts matter beside the threshold:

- **Committees weigh more than the ICER:** clinical need, uncertainty, rarity, equity and budget impact.
- **INESSS assesses each drug on criteria set in its law:** therapeutic value, whether the price is fair, the relation between cost and effectiveness, and the consequences of listing for population health and the rest of the health system. It does not publish a single threshold (Day 49).
- **Thresholds are claims about opportunity cost (Day 41).** Empirical estimates of what a health system actually gives up at the margin exist for several countries and remain an active research area.

```r
# Day 45.3: which option is best at the thresholds a Canadian analyst meets: CDA-AMC's $50,000 per QALY,
# a stricter and a looser value, and the course region's own numbers from Day 41.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
ks <- c("Day 41 region: average cost per QALY" = 19421, "CDA-AMC reference value" = 50000,
        "Day 41 region: marginal program" = 97486, "a looser value" = 150000, "a strict value" = 5000)
ks <- sort(ks)
cat(sprintf("%-42s%10s   %s\n", "threshold", "k", "best option"))
for (n in names(ks)) cat(sprintf("%-42s%10s   %s\n", n, dollars(ks[[n]]), best_option(d, ks[[n]])))
cat("\nHere the choice is the same from about $11,000 per QALY up: the decision is robust to the threshold.\n")
```

```text
threshold                                          k   best option
a strict value                                 5,000   SGLT2 inhibitor (generic)
Day 41 region: average cost per QALY          19,421   Renavex + SGLT2 inhibitor (generic)
CDA-AMC reference value                       50,000   Renavex + SGLT2 inhibitor (generic)
Day 41 region: marginal program               97,486   Renavex + SGLT2 inhibitor (generic)
a looser value                               150,000   Renavex + SGLT2 inhibitor (generic)

Here the choice is the same from about $11,000 per QALY up: the decision is robust to the threshold.
```

The decision is the same from about $11,000 per QALY upward, so here the exact value of k hardly matters. A decision that flips between plausible thresholds deserves a sentence in any report.

> **Why it matters at work:** "What is the threshold in Canada?" is a standard interview question. The precise answer: there is no official threshold, CDA-AMC reports refer to $50,000 per QALY and state the price reduction needed to reach it, and the price is then negotiated by the pCPA. Analysts in market access spend much of their time on the second half of that sentence.
>
> **Where you'll meet this:** CDA-AMC reimbursement recommendations ("price reduction" conditions); pCPA negotiation briefs; manufacturers' pricing strategy; INESSS *avis*; interviews for HEOR and market-access roles

---

## 45.4 The price that meets a threshold (30 min)

**Try it (30 min).** Suppose Renavex's sponsor asks $9,000 a year (a course scenario). What is the highest annual price at which the combination stays the best option at $50,000 per QALY, and what reduction would that need? Remember that the comparison is with the next option on the frontier.

<details><summary>Solution</summary>

```r
# Day 45 exercise: the highest annual Renavex price at which the combination stays the best option, and the
# price reduction a sponsor asking $9,000 a year (a course scenario) would need.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
a <- d[d$option == "SGLT2 inhibitor (generic)", ]
b <- d[d$option == "Renavex + SGLT2 inhibitor (generic)", ]
# every extra dollar of annual price adds one dollar per year alive on the combination
for (k in c(50000, 100000)) {
  price <- 2400 + (k * (b$qaly - a$qaly) - (b$cost - a$cost)) / b$ly
  cat(sprintf("k = $%s: combination best up to $%s a year; a $9,000 list price needs a %.0f%% reduction\n",
              dollars(k), dollars(price), 100 * max(0, 1 - price / 9000)))
}
cat("\nThe comparison is with the next best option on the frontier (the generic SGLT2 inhibitor), not with\n")
cat("standard care: against standard care the price could be higher, and the payer would lose health.\n")
```

```text
k = $50,000: combination best up to $5,484 a year; a $9,000 list price needs a 39% reduction
k = $100,000: combination best up to $9,408 a year; a $9,000 list price needs a 0% reduction

The comparison is with the next best option on the frontier (the generic SGLT2 inhibitor), not with
standard care: against standard care the price could be higher, and the payer would lose health.
```

Each extra dollar of annual price costs one dollar per year alive on the drug (14.65 years for the combination). The highest price that keeps the combination's net benefit above the generic SGLT2 inhibitor's is $5,484 a year at $50,000 per QALY: a 39% reduction from $9,000. At $100,000 per QALY, $9,000 would already be acceptable. Computing the price against standard care instead would allow a higher price and lose health, the same mistake as Day 44's bug.

</details>

---

## 45.5 Net benefit and uncertainty (30 min)

Back to the within-trial bootstrap of Day 43. The ICER's percentile interval mixes positive and negative ratios. Net benefit has no such problem:

```r
# Day 45.5: net benefit behaves where the ICER does not. Within-trial bootstrap (Day 43), Renavex vs placebo.
source("r/econ.R")
tr <- trial_load()
w <- within_trial(trial_visits(tr))
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
set.seed(2026)
boot <- as.data.frame(t(replicate(1000, {
  i <- unlist(lapply(split(seq_len(nrow(cc)), cc$arm), function(ix) sample(ix, replace = TRUE)))
  increments(cc$cost[i], cc$qaly[i], cc$arm[i])
})))
est <- increments(cc$cost, cc$qaly, cc$arm)
r <- icer(boot$d_cost, boot$d_effect)
cat(sprintf("ICER %s; bootstrap 2.5th-97.5th percentiles %s to %s (12 negative ICERs sorted in among them)\n",
            dollars(icer(est[1], est[2])), dollars(quantile(r, 0.025)), dollars(quantile(r, 0.975))))
for (k in c(50000, 100000)) {
  nb <- nmb(boot$d_cost, boot$d_effect, k)
  cat(sprintf("k = $%7s: incremental NMB %6s (95%% %6s to %6s); P(NMB > 0) = %.3f\n", dollars(k),
              dollars(nmb(est[1], est[2], k)), dollars(quantile(nb, 0.025)), dollars(quantile(nb, 0.975)), mean(nb > 0)))
}
cat("\nNMB is linear in the increments: its bootstrap distribution is close to normal, its interval is\n")
cat("always defined, and P(NMB > 0) is one point of the acceptability curve (Day 54).\n")
```

```text
ICER 75,802; bootstrap 2.5th-97.5th percentiles 10,436 to 386,058 (12 negative ICERs sorted in among them)
k = $ 50,000: incremental NMB   -995 (95% -3,977 to  1,983); P(NMB > 0) = 0.251
k = $100,000: incremental NMB    933 (95% -3,310 to  5,114); P(NMB > 0) = 0.675

NMB is linear in the increments: its bootstrap distribution is close to normal, its interval is
always defined, and P(NMB > 0) is one point of the acceptability curve (Day 54).
```

Over two years, Renavex's incremental NMB at $50,000 per QALY is −$995, with a 95% interval from −$3,977 to $1,983, and a 25% probability of being positive. Those statements are clear and well defined. Net-benefit regression (Day 55) builds on exactly this property: NMB per patient can be the outcome of an ordinary regression.

---

## 45.6 Truth check (20 min)

```r
# Day 45 truth check: the best option and the combination's net benefit over the generic SGLT2 inhibitor,
# model vs truth (true hazards, complete-data utilities and costs).
source("r/econ.R")
tr <- trial_load()
ti <- true_inputs(tr)
dt <- option_outcomes(tr, ti$p, read_options(), ti$u, ti$k)
d <- read.csv("docs/m5_options.csv")
inc <- function(x, k) {
  a <- x[x$option == "SGLT2 inhibitor (generic)", ]; b <- x[x$option == "Renavex + SGLT2 inhibitor (generic)", ]
  nmb(b$cost - a$cost, b$qaly - a$qaly, k)
}
cat(sprintf("%-10s%40s%40s%14s%14s\n", "k", "best option: model", "truth", "inc NMB model", "truth"))
for (k in c(5000, 20000, 50000, 100000))
  cat(sprintf("%-10s%40s%40s%14s%14s\n", dollars(k), best_option(d, k), best_option(dt, k), dollars(inc(d, k)), dollars(inc(dt, k))))
```

```text
k                               best option: model                                   truth inc NMB model         truth
5,000                    SGLT2 inhibitor (generic)                           standard care        -6,570        -5,021
20,000         Renavex + SGLT2 inhibitor (generic)     Renavex + SGLT2 inhibitor (generic)        10,680        13,006
50,000         Renavex + SGLT2 inhibitor (generic)     Renavex + SGLT2 inhibitor (generic)        45,178        49,060
100,000        Renavex + SGLT2 inhibitor (generic)     Renavex + SGLT2 inhibitor (generic)       102,676       109,150
```

From $20,000 per QALY upward the true model makes the same choice, and the combination's net benefit over the generic SGLT2 inhibitor is within 8% of the truth at $50,000 and $100,000 per QALY. At $5,000 the choices differ: the model picks the generic SGLT2 inhibitor, the truth picks standard care. That is Day 44's fragile $733 ICER again. A decision that hinges on a ratio of two near-zero numbers is not robust, whatever its point estimate says.

---

## 45.7 Fund everything that passes (20 min)

**Bug of the day.** A formulary committee memo reads: "All four options have a positive net benefit against standard care at $50,000 per QALY, so we recommend listing all of them."

```r
# Day 45 bug: "every option has a positive net benefit against standard care, so recommend them all".
# The options are mutually exclusive for a patient: the payer chooses one.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
k <- 50000
base <- d[d$option == "standard care", ]
d$inc_nmb <- nmb(d$cost - base$cost, d$qaly - base$qaly, k)
cat(sprintf("%-38s%16s\n", "option", "NMB vs standard"))
for (i in which(d$option != "standard care")) cat(sprintf("%-38s%16s\n", d$option[i], dollars(d$inc_nmb[i])))
cat(sprintf("\nAll four are 'cost-effective' against standard care at $%s per QALY. A formulary that lists\n", dollars(k)))
cat("all of them leaves prescribers to choose, and the brand SGLT2 inhibitor or Renavex alone would lose\n")
cat(sprintf("%s and %s per patient against the best option (the combination).\n",
            dollars(max(d$inc_nmb) - d$inc_nmb[d$option == "SGLT2 inhibitor (brand)"]),
            dollars(max(d$inc_nmb) - d$inc_nmb[d$option == "Renavex"])))
```

```text
option                                 NMB vs standard
SGLT2 inhibitor (generic)                       30,143
SGLT2 inhibitor (brand)                         21,478
Renavex                                         44,973
Renavex + SGLT2 inhibitor (generic)             75,321

All four are 'cost-effective' against standard care at $50,000 per QALY. A formulary that lists
all of them leaves prescribers to choose, and the brand SGLT2 inhibitor or Renavex alone would lose
53,844 and 30,349 per patient against the best option (the combination).
```

The options are alternatives for the same patients. Listing all four leaves prescribers to choose. Every patient who gets the brand SGLT2 inhibitor instead of the combination loses $53,844 of net benefit (about 1.1 QALYs at $50,000). The rule for mutually exclusive options is to pick the maximum, not everything above zero. "Above zero" is the rule for *independent* programs competing for a budget: Day 41's bookshelf.

---

## 45.8 Mini-project: health for a region (30 min)

Put Day 41 and Day 45 together. For the course region's 2,000 eligible patients, compute the net health benefit of each option at CDA-AMC's $50,000 and at the region's own marginal cost per QALY ($97,486, Day 41).

```r
# Day 45 mini-project: population net health benefit of the best option for the course region's 2,000
# eligible patients, at the CDA-AMC reference value and at the region's own marginal cost per QALY.
source("r/econ.R")
d <- read.csv("docs/m5_options.csv")
n <- 2000
base <- d[d$option == "standard care", ]
cat(sprintf("%-38s%18s%18s\n", "option (vs standard care)", "NHB at $50,000", "NHB at $97,486"))
for (i in which(d$option != "standard care")) {
  nhb <- function(k) n * ((d$qaly[i] - base$qaly) - (d$cost[i] - base$cost) / k)
  cat(sprintf("%-38s%14.0f QALYs%12.0f QALYs\n", d$option[i], nhb(50000), nhb(97486)))
}
cat("\nPer cohort of 2,000 patients over their lifetimes (undiscounted). The higher the threshold, the less\n")
cat("health the extra spending is assumed to displace, so every option looks better; the ranking is the same.\n")
```

```text
option (vs standard care)                 NHB at $50,000    NHB at $97,486
SGLT2 inhibitor (generic)                       1206 QALYs        1214 QALYs
SGLT2 inhibitor (brand)                          859 QALYs        1037 QALYs
Renavex                                         1799 QALYs        2022 QALYs
Renavex + SGLT2 inhibitor (generic)             3013 QALYs        3262 QALYs

Per cohort of 2,000 patients over their lifetimes (undiscounted). The higher the threshold, the less
health the extra spending is assumed to displace, so every option looks better; the ranking is the same.
```

The combination is worth about 3,000 QALYs over the cohort's lifetime at either threshold, after accounting for the health the extra spending displaces. A higher k assumes the displaced spending was less productive, so every option gains. The ranking does not change.

---

## 45.9 Check it in Python (10 min)

```python
"""Day 45: best option across thresholds and the switch points, in Python (docs/m5_options.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

d = pd.read_csv("docs/m5_options.csv")
grid = np.arange(0, 60001, 250)
best = [d.option[np.argmax(k * d.qaly - d.cost)] for k in grid]
for i in range(1, len(grid)):
    if best[i] != best[i - 1]:
        print(f"switch at ${grid[i]:,} per QALY: {best[i - 1]} -> {best[i]}")
k = 50000
nmb = k * d.qaly - d.cost
print(f"best at $50,000: {d.option[np.argmax(nmb)]}")
for o, v in zip(d.option, nmb):
    print(f"  NMB {o:<38}{v:>10,.0f}")
```

```text
switch at $750 per QALY: standard care -> SGLT2 inhibitor (generic)
switch at $10,750 per QALY: SGLT2 inhibitor (generic) -> Renavex + SGLT2 inhibitor (generic)
best at $50,000: Renavex + SGLT2 inhibitor (generic)
  NMB standard care                            209,412
  NMB SGLT2 inhibitor (generic)                239,555
  NMB SGLT2 inhibitor (brand)                  230,890
  NMB Renavex                                  254,385
  NMB Renavex + SGLT2 inhibitor (generic)      284,734
```

The switch points from a grid of thresholds in Python ($750 and $10,750, on a $250 grid) bracket R's sequential ICERs ($733 and $10,713).

### 45.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 45: net monetary and net health benefit, thresholds in Canada"
```

### Day 45 checklist

- [ ] I compute NMB and NHB and choose the option with the highest net benefit
- [ ] I can read a net-benefit plot and find the sequential ICERs where the lines cross
- [ ] I can state Canada's position on thresholds precisely: no official value, $50,000 per QALY in CDA-AMC reports, price set by pCPA negotiation
- [ ] I compute the price that meets a threshold against the next option on the frontier
- [ ] I pick the maximum for mutually exclusive options and the bookshelf for independent programs

## Bloc français (30 min)

**Thème : le bénéfice net et le seuil.**

> Le bénéfice monétaire net est la valeur des AVAQ gagnées, au seuil choisi, moins le coût. Le bénéfice net en santé exprime la même idée en AVAQ. Au Canada, il n'existe pas de seuil officiel. Les rapports de l'Agence des médicaments du Canada font toutefois référence à 50 000 $ par AVAQ et précisent la réduction de prix nécessaire pour l'atteindre. Le prix final est négocié par l'Alliance pharmaceutique pancanadienne (APP).

| Français | English |
|---|---|
| le bénéfice monétaire net | net monetary benefit |
| le bénéfice net en santé | net health benefit |
| la disposition à payer | willingness to pay |
| le seuil de rentabilité (seuil coût-efficacité) | the cost-effectiveness threshold |
| la réduction de prix | the price reduction |
| le prix inscrit | the list price |
| la négociation de prix | price negotiation |
| l'Alliance pharmaceutique pancanadienne (APP) | the pan-Canadian Pharmaceutical Alliance (pCPA) |
| la justesse du prix | the fairness of the price (an INESSS criterion) |
| la valeur thérapeutique | therapeutic value |
| la courbe d'acceptabilité | the acceptability curve |
| mutuellement exclusif | mutually exclusive |

**Exercices**

1. Translate: "At $50,000 per QALY, the combination has the highest net benefit."
2. Translate: « Il n'existe pas de seuil officiel au Canada. »
3. In three French sentences, answer the interview question "What threshold does Canada use?"

<details><summary>Réponses</summary>

1. *À 50 000 $ par AVAQ, le traitement d'association présente le bénéfice net le plus élevé.*
2. "There is no official threshold in Canada."
3. Example: *Le Canada n'a pas de seuil officiel. Depuis 2020, les rapports de l'Agence des médicaments du Canada font référence à 50 000 $ par AVAQ et indiquent la réduction de prix nécessaire pour l'atteindre. Le prix est ensuite négocié par l'APP, et l'INESSS applique ses propres critères au Québec.*

</details>

# DAY 46 — Discounting and the Time Horizon

A dollar spent today and a dollar spent in 20 years are not worth the same to a payer, and most people prefer health sooner rather than later. Economic evaluations therefore **discount**. A cost or QALY t years from now is weighted by (1 + r)^−t. The CDA-AMC reference case uses r = 1.5% a year for both costs and outcomes, with 0% and 3% as scenarios. Today you discount the Renavex model, find that discounting *lowers* its ICER (the opposite of the usual intuition for preventive drugs), map the ICER across rates and horizons, and meet the half-cycle problem that Markov models must correct.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 46.1 Why discount |
| 0:30 – 1:10 | 46.2 Which way does discounting move the ICER? |
| 1:10 – 1:25 | Break |
| 1:25 – 2:05 | 46.3 Rates and horizons |
| 2:05 – 2:40 | 46.4 Half-cycle preview |
| 2:40 – 2:55 | Break |
| 2:55 – 3:25 | 46.5 Truth check |
| 3:25 – 3:45 | 46.6 Months as years |
| 3:45 – 4:35 | 46.7 Mini-project: the reference case |
| 4:35 – 4:50 | 46.8 Check it in Python |
| 4:50 – 5:00 | 46.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 46.1 Why discount (30 min)

There are two reasons:

- **Time preference.** Society prefers benefits sooner and costs later.
- **Opportunity cost of capital.** Money not spent today could be invested or used elsewhere.

The rate is a policy choice. CADTH's 3rd edition (2006) used 5%. The 4th edition (2017), after a commissioned review of the evidence on the appropriate rate, lowered it to 1.5% for both costs and outcomes and asks for 0% and 3% as scenarios. With continuous time (the monthly grid of Day 42), discounted life-years are the area under the survival curve times the discount factor:

$$\text{LY}_r = \int_0^{T} S(t)\,(1+r)^{-t}\,dt$$

QALYs and costs follow because they are built from time in each state.

```r
# Life-years in each state over the horizon; with rate > 0, discounted continuously at (1 + rate)^-t (Day 46).
summarise_occupancy <- function(o, rate = 0) {
  d <- (1 + rate)^(-o$t)
  c(ly_no_kf = area(o$t, o$p0 * d), ly_kf = area(o$t, o$p1 * d), ly = area(o$t, (o$p0 + o$p1) * d))
}
```

```r
# Day 46.1: discounting. A cost or QALY t years from now counts (1 + r)^-t as much as one today. The
# CDA-AMC reference case uses r = 1.5% a year for both costs and outcomes (0% and 3% as scenarios).
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
cat(sprintf("%-8s%10s%10s%10s%10s\n", "rate", "year 1", "year 10", "year 20", "year 35"))
for (r in c(0, 0.015, 0.03, 0.05))
  cat(sprintf("%-8s%10.3f%10.3f%10.3f%10.3f\n", sprintf("%.1f%%", 100 * r), (1 + r)^-1, (1 + r)^-10, (1 + r)^-20, (1 + r)^-35))
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
cat("\nRenavex vs standard care, lifetime (35 years)\n")
cat(sprintf("%-14s%12s%12s%10s%10s%12s\n", "", "cost", "", "QALYs", "", "ICER"))
for (r in c(0, 0.015)) {
  res <- add_costs(lifetime_outcomes(tr, p, u, rate = r), k)
  d <- res[2, ] - res[1, ]
  cat(sprintf("%-14s%12s%12s%10.3f%10.3f%12s\n", sprintf("rate %.1f%%", 100 * r), dollars(res[1, "cost"]),
              dollars(res[2, "cost"]), res[1, "qaly"], res[2, "qaly"], dollars(icer(d[["cost"]], d[["qaly"]]))))
}
t <- seq(0, 35, by = 0.25)
df <- do.call(rbind, lapply(c(0, 0.015, 0.03, 0.05), function(r) data.frame(t = t, f = (1 + r)^-t, rate = sprintf("%.1f%%", 100 * r))))
g <- ggplot(df, aes(t, f, colour = rate)) + geom_line(linewidth = 1) +
  labs(x = "Years from now", y = "Weight of a dollar or QALY", colour = "Discount rate",
       title = "Discount factors: what a future year counts for today") +
  theme_minimal(base_size = 12)
ggsave("figures/day46_discount_factors.png", g, width = 8, height = 4.5, dpi = 110)
```

```text
rate        year 1   year 10   year 20   year 35
0.0%         1.000     1.000     1.000     1.000
1.5%         0.985     0.862     0.742     0.594
3.0%         0.971     0.744     0.554     0.355
5.0%         0.952     0.614     0.377     0.181

Renavex vs standard care, lifetime (35 years)
                      cost                 QALYs                  ICER
rate 0.0%          265,220     276,693     9.493    10.622      10,163
rate 1.5%          224,824     233,014     8.406     9.305       9,107
```

![Discount factors at 0%, 1.5%, 3% and 5% a year](figures/day46_discount_factors.png)

At 1.5% a year, a QALY 35 years from now counts 0.59 of a QALY today; at 5%, only 0.18. The Renavex ICER moves from $10,163 undiscounted to **$9,107** at 1.5%.

---

## 46.2 Which way does discounting move the ICER? (40 min)

The usual rule of thumb: a preventive drug pays now and benefits later, so discounting raises its ICER. Here it lowers it. Break the increments into parts and see how much of each survives discounting.

```r
# Day 46.2: which way does discounting move the ICER? Break the increments into their parts and see how
# much each part shrinks. Parts that come later shrink more.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
parts <- function(r) {
  res <- lifetime_outcomes(tr, p, u, rate = r)
  d <- res[2, ] - res[1, ]
  c(drug = k[["renavex"]] * res[2, "ly"], base = k[["base"]] * d[["ly"]], dialysis = k[["dialysis"]] * d[["ly_kf"]],
    q_before = u[["no_kf"]] * d[["ly_no_kf"]], q_after = u[["kf"]] * d[["ly_kf"]])
}
a <- parts(0); b <- parts(0.015)
lab <- c(drug = "Renavex's extra cost, every year on the drug", base = "base care in the extra years alive",
         dialysis = "dialysis avoided", q_before = "QALYs: more years before KF", q_after = "QALYs: fewer years after KF")
cat(sprintf("%-46s%12s%12s%10s\n", "part of the increment", "0%", "1.5%", "kept"))
for (n in names(a)) {
  f <- if (startsWith(n, "q_")) function(x) sprintf("%.3f", x) else dollars
  cat(sprintf("%-46s%12s%12s%9.0f%%\n", lab[[n]], f(a[[n]]), f(b[[n]]), 100 * b[[n]] / a[[n]]))
}
dc <- c(sum(a[1:3]), sum(b[1:3])); dq <- c(sum(a[4:5]), sum(b[4:5]))
cat(sprintf("%-46s%12s%12s%9.0f%%\n", "incremental cost", dollars(dc[1]), dollars(dc[2]), 100 * dc[2] / dc[1]))
cat(sprintf("%-46s%12.3f%12.3f%9.0f%%\n", "incremental QALYs", dq[1], dq[2], 100 * dq[2] / dq[1]))
cat(sprintf("%-46s%12s%12s\n", "ICER", dollars(dc[1] / dq[1]), dollars(dc[2] / dq[2])))
cat("\nThe drug and care in the extra years of life are paid late (years patients would not otherwise have\n")
cat("lived), so they shrink most; dialysis is avoided earlier, so its savings shrink least. The net cost,\n")
cat("a small difference of large numbers, falls by more than the QALYs do, and the ICER falls.\n")
```

```text
part of the increment                                   0%        1.5%      kept
Renavex's extra cost, every year on the drug        27,775      24,254       87%
base care in the extra years alive                   4,579       3,602       79%
dialysis avoided                                   -20,880     -19,666       94%
QALYs: more years before KF                          1.325       1.084       82%
QALYs: fewer years after KF                         -0.196      -0.185       94%
incremental cost                                    11,474       8,190       71%
incremental QALYs                                    1.129       0.899       80%
ICER                                                10,163       9,107

The drug and care in the extra years of life are paid late (years patients would not otherwise have
lived), so they shrink most; dialysis is avoided earlier, so its savings shrink least. The net cost,
a small difference of large numbers, falls by more than the QALYs do, and the ICER falls.
```

The parts shrink by different amounts because they happen at different times:

- **The costs of extra life come last.** The drug and ordinary care in the extra years alive (87% and 79% kept) are paid in years these patients would not otherwise have lived, so they come late and shrink most.
- **Dialysis avoided comes sooner.** Kidney failure is delayed within the first 10–15 years, so these savings shrink least (94% kept).
- **The QALY gain comes in between** (80% kept).

The incremental cost is a small difference between large opposing numbers, so it shrinks by 29% while the QALY gain shrinks by 20%, and the ICER falls.

The lesson is not that discounting lowers ICERs. It is that **the direction depends on when each part happens**, and the rule of thumb is not a substitute for running the numbers.

---

## 46.3 Rates and horizons (40 min)

```r
# Day 46.3: the ICER (Renavex vs standard care) by discount rate and time horizon.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
rates <- c(0, 0.015, 0.03, 0.05)
cat(sprintf("%-12s%s\n", "horizon", paste(sprintf("%12s", sprintf("%.1f%%", 100 * rates)), collapse = "")))
for (h in c(5, 10, 20, 35)) {
  row <- sapply(rates, function(r) {
    res <- add_costs(lifetime_outcomes(tr, p, u, horizon = h, rate = r), k)
    d <- res[2, ] - res[1, ]
    icer(d[["cost"]], d[["qaly"]])
  })
  cat(sprintf("%-12s%s\n", paste(h, "years"), paste(sprintf("%12s", dollars(row)), collapse = "")))
}
cat("\n5% was the CADTH reference rate before the 2017 (4th) edition lowered it to 1.5%.\n")
```

```text
horizon             0.0%        1.5%        3.0%        5.0%
5 years           25,400      26,848      28,315      30,299
10 years          -4,529      -3,679      -2,777      -1,492
20 years           4,071       3,809       3,636       3,558
35 years          10,163       9,107       8,195       7,231

5% was the CADTH reference rate before the 2017 (4th) edition lowered it to 1.5%.
```

The rows tell a story about time:

- **5 years:** about $25,000–$30,000 per QALY. The drug has been paid for, but few kidney failures have been avoided yet.
- **10 years:** negative ICERs, and the SE quadrant, because Renavex *saves* money. Dialysis avoided now exceeds the drug's cost. (A negative ICER that means dominant: Day 43's warning in action.)
- **20 and 35 years:** positive again, because patients who live longer keep paying for the drug and for care, and some reach dialysis later anyway.

The ICER is not monotonic in the horizon. Only a horizon long enough to capture every difference, here a lifetime, answers the question. The CDA-AMC reference case asks for exactly this whenever a treatment affects mortality.

> **Why it matters at work:** reviewers routinely re-run sponsors' models with the reference-case discount rate and a longer horizon, and sometimes the conclusion flips. A short horizon that happens to land on a favourable year (like 10 years here) is a classic way to make a drug look dominant. Reporting the ICER across horizons and rates is how you show the result is not cherry-picked.
>
> **Where you'll meet this:** CDA-AMC reviewers' reanalyses ("CDA-AMC adopted a lifetime horizon"); the 0% and 3% scenarios in every Canadian submission; NICE's 3.5% vs 1.5% debates for long-term treatments; vaccine and gene-therapy evaluations, where discounting dominates the result

---

## 46.4 Half-cycle preview (35 min)

Most decision models run in cycles: yearly or monthly steps of a Markov model (Days 64–66). They know who is alive at the start and end of each cycle, not when within the cycle people die.

```r
# Day 46.4: half-cycle preview. A model with yearly cycles knows who is alive at the start and end of
# each year, not in between. Counting each year by its start overstates life-years; by its end,
# understates them; the average of the two (half-cycle correction) is close to the continuous answer.
source("r/econ.R")
tr <- trial_load()
p <- fit_lifetime(tr)
o <- occupancy(p, everyone(tr, p, 0))
alive <- o$p0 + o$p1
yearly <- alive[o$t %in% 0:35]                 # alive at t = 0, 1, ..., 35
start <- sum(head(yearly, -1)); end <- sum(tail(yearly, -1))
cat(sprintf("Standard care, life-years over 35 years:\n"))
cat(sprintf("  continuous (monthly grid, Day 42)        %.3f\n", area(o$t, alive)))
cat(sprintf("  yearly cycles, counted at the start      %.3f  (%+.3f)\n", start, start - area(o$t, alive)))
cat(sprintf("  yearly cycles, counted at the end        %.3f  (%+.3f)\n", end, end - area(o$t, alive)))
cat(sprintf("  half-cycle correction (average)          %.3f  (%+.3f)\n", (start + end) / 2, (start + end) / 2 - area(o$t, alive)))
cat("\nThe start-of-cycle error is about half a year per person: everyone counts as alive for the whole\n")
cat("year they die in. Day 65 builds the Markov model and its corrections properly.\n")
```

```text
Standard care, life-years over 35 years:
  continuous (monthly grid, Day 42)        12.614
  yearly cycles, counted at the start      13.112  (+0.498)
  yearly cycles, counted at the end        12.120  (-0.494)
  half-cycle correction (average)          12.616  (+0.002)

The start-of-cycle error is about half a year per person: everyone counts as alive for the whole
year they die in. Day 65 builds the Markov model and its corrections properly.
```

- **Counting each year by who was alive at its start** gives everyone who dies a full year they did not live: +0.50 life-years per person.
- **Counting at the end** gives the opposite error.
- **Averaging the two** (the half-cycle correction, equivalent to the trapezoid rule) is within 0.002 of the continuous answer.

Half a life-year is often more than the incremental QALYs of a whole drug, which is why reviewers check for this correction first. Day 65 covers the life-table method and Simpson's rule.

---

## 46.5 Truth check (30 min)

```r
# Day 46 truth check: the reference case (1.5%) frontier, model vs truth.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
ti <- true_inputs(tr)
m <- frontier(option_outcomes(tr, fit_lifetime(tr), read_options(), state_utilities(v), state_costs(v), rate = 0.015))
t <- frontier(option_outcomes(tr, ti$p, read_options(), ti$u, ti$k, rate = 0.015))
cat(sprintf("%-38s%10s%10s%22s%22s%10s%10s\n", "option", "QALYs", "truth", "status", "truth", "ICER", "truth"))
for (o in m$option) {
  a <- m[m$option == o, ]; b <- t[t$option == o, ]
  cat(sprintf("%-38s%10.3f%10.3f%22s%22s%10s%10s\n", o, a$qaly, b$qaly, a$status, b$status,
              ifelse(is.na(a$icer), "", dollars(a$icer)), ifelse(is.na(b$icer), "", dollars(b$icer))))
}
```

```text
option                                     QALYs     truth                status                 truth      ICER     truth
SGLT2 inhibitor (generic)                  8.895     8.207              frontier              frontier               4,599
standard care                              8.406     7.708             dominated              frontier                    
SGLT2 inhibitor (brand)                    8.895     8.207             dominated             dominated                    
Renavex                                    9.305     8.644  extendedly dominated  extendedly dominated                    
Renavex + SGLT2 inhibitor (generic)        9.802     9.162              frontier              frontier     9,940     7,781
```

In the reference case the model and the truth agree on the important part: the combination is on the frontier, Renavex alone is extendedly dominated, and the brand SGLT2 inhibitor is dominated. The ICER for adding Renavex is $9,940 against a true $7,781. They disagree at the bottom of the frontier. Discounted, the model's generic SGLT2 inhibitor *saves* money, which makes standard care dominated. In the truth it costs $4,599 per QALY. That is the fragile near-zero incremental cost of Days 44–45 once more. It changes nothing for the Renavex decision, and it would matter for an SGLT2 decision.

---

## 46.6 Months as years (20 min)

**Bug of the day.** The model runs on a monthly grid, and someone writes the discount factor with the month number: `1.015^-month`.

```r
# Day 46 bug: the model runs on a monthly grid, and the discount factor uses the month number as if it
# were years: (1 + 0.015)^-month.
source("r/econ.R")
tr <- trial_load()
p <- fit_lifetime(tr)
o <- occupancy(p, everyone(tr, p, 0))
alive <- o$p0 + o$p1
right <- area(o$t, alive * 1.015^-o$t)
wrong <- area(o$t, alive * 1.015^-(o$t * 12))
cat(sprintf("Discounted life-years, standard care: right %.2f, bug %.2f (%.0f%% too low)\n", right, wrong, 100 * (1 - wrong / right)))
cat(sprintf("A year 35 from now: right weight %.3f, bug weight %.6f\n", 1.015^-35, 1.015^-(35 * 12)))
cat("\nThe bug discounts at about 20% a year. Both costs and QALYs shrink, but not in proportion, so the ICER\n")
cat("moves too. Unit test it: with constant survival of 1, discounted life-years over 10 years must equal\n")
cat("(1 - 1.015^-10) / log(1.015) = 9.29.\n")
```

```text
Discounted life-years, standard care: right 11.13, bug 4.38 (61% too low)
A year 35 from now: right weight 0.594, bug weight 0.001924

The bug discounts at about 20% a year. Both costs and QALYs shrink, but not in proportion, so the ICER
moves too. Unit test it: with constant survival of 1, discounted life-years over 10 years must equal
(1 - 1.015^-10) / log(1.015) = 9.29.
```

The bug discounts at about 20% a year and removes 61% of standard care's life-years. It runs without error and every number looks plausible on its own, which is why it needs a unit test with a known answer. `tests/test_days_41_43.py` and `r/tests/test_econ.R` now check that constant survival over 10 years at 1.5% gives (1 − 1.015^−10) / ln(1.015) = 9.29 discounted years.

---

## 46.7 Mini-project: the reference case (50 min)

Produce the reference-case results (1.5% a year, lifetime horizon) for all five options, and a scenario table with the rates and horizons a reviewer would ask for. Save both for the capstone.

```r
# Day 46 mini-project: the reference-case results (1.5%, 35 years) and the scenario table.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
run <- function(rate = 0.015, horizon = HORIZON) frontier(option_outcomes(tr, p, read_options(), u, k, horizon = horizon, rate = rate))
ref <- run()
cat("Reference case: lifetime (35 years), costs and QALYs discounted at 1.5% a year (course scenario)\n\n")
cat(sprintf("%-38s%12s%10s%10s%26s\n", "Option", "Cost ($)", "QALYs", "LYs", "Sequential ICER ($/QALY)"))
for (i in seq_len(nrow(ref)))
  cat(sprintf("%-38s%12s%10.3f%10.3f%26s\n", ref$option[i], dollars(ref$cost[i]), ref$qaly[i], ref$ly[i],
              ifelse(ref$status[i] != "frontier", ref$status[i], ifelse(is.na(ref$icer[i]), "reference", dollars(ref$icer[i])))))
write.csv(transform(ref, cost = round(cost, 2), qaly = round(qaly, 4), ly = round(ly, 4), ly_kf = round(ly_kf, 4),
                    icer = round(icer)), "docs/m5_reference_case.csv", row.names = FALSE)
scen <- list("reference case (1.5%, 35 years)" = run(), "no discounting" = run(0), "3% discounting" = run(0.03),
             "20-year horizon" = run(horizon = 20), "10-year horizon" = run(horizon = 10))
cat(sprintf("\n%-34s%-40s%14s%14s\n", "Scenario", "best at $50,000 per QALY", "its ICER", "frontier"))
rows <- lapply(names(scen), function(n) {
  f <- scen[[n]]
  b <- best_option(f, 50000)
  ic <- f$icer[f$option == b]
  cat(sprintf("%-34s%-40s%14s%14d\n", n, b, ifelse(is.na(ic), "reference", dollars(ic)), sum(f$status == "frontier")))
  data.frame(scenario = n, best_at_50k = b, icer = round(ic))
})
write.csv(do.call(rbind, rows), "docs/m5_scenarios.csv", row.names = FALSE)
cat("\nSaved docs/m5_reference_case.csv and docs/m5_scenarios.csv\n")
```

```text
Reference case: lifetime (35 years), costs and QALYs discounted at 1.5% a year (course scenario)

Option                                    Cost ($)     QALYs       LYs  Sequential ICER ($/QALY)
SGLT2 inhibitor (generic)                  224,038     8.895    11.694                 reference
standard care                              224,824     8.406    11.127                 dominated
SGLT2 inhibitor (brand)                    231,640     8.895    11.694                 dominated
Renavex                                    233,014     9.305    12.149      extendedly dominated
Renavex + SGLT2 inhibitor (generic)        233,058     9.802    12.723                     9,940

Scenario                          best at $50,000 per QALY                      its ICER      frontier
reference case (1.5%, 35 years)   Renavex + SGLT2 inhibitor (generic)              9,940             2
no discounting                    Renavex + SGLT2 inhibitor (generic)             10,713             3
3% discounting                    Renavex + SGLT2 inhibitor (generic)              9,326             2
20-year horizon                   Renavex + SGLT2 inhibitor (generic)              4,967             2
10-year horizon                   Renavex + SGLT2 inhibitor (generic)              1,685             2

Saved docs/m5_reference_case.csv and docs/m5_scenarios.csv
```

In the reference case the frontier is short: the generic SGLT2 inhibitor (cheaper than standard care, and better) and the combination, at $9,940 per QALY. Every scenario keeps the combination as the best option at $50,000 per QALY. The decision is robust to discounting and horizon, even though the ICER ranges from $1,685 to $10,713.

**Try it (15 min).** Some guidelines have discounted health at a lower rate than costs. Compute the ICER with costs and QALYs discounted at different rates.

<details><summary>Solution</summary>

```r
# Day 46 exercise: discount costs and QALYs at different rates and see what happens to the ICER of
# Renavex vs standard care.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr)
u <- state_utilities(v)
k <- state_costs(v)
for (rc in c(0.015, 0.03)) for (rq in c(0, 0.015, 0.03)) {
  rcost <- add_costs(lifetime_outcomes(tr, p, u, rate = rc), k)
  rq_res <- lifetime_outcomes(tr, p, u, rate = rq)
  cat(sprintf("costs at %.1f%%, QALYs at %.1f%%: ICER %s\n", 100 * rc, 100 * rq,
              dollars(icer(rcost[2, "cost"] - rcost[1, "cost"], rq_res[2, "qaly"] - rq_res[1, "qaly"]))))
}
```

```text
costs at 1.5%, QALYs at 0.0%: ICER 7,254
costs at 1.5%, QALYs at 1.5%: ICER 9,107
costs at 1.5%, QALYs at 3.0%: ICER 11,261
costs at 3.0%, QALYs at 0.0%: ICER 5,279
costs at 3.0%, QALYs at 1.5%: ICER 6,628
costs at 3.0%, QALYs at 3.0%: ICER 8,195
```

A lower rate for QALYs than for costs favours treatments whose benefits come late. Discounting QALYs at 0% with costs at 1.5% lowers the ICER to $7,254. Differential discounting has a known problem: if health is worth more next year than today, delaying a program can always look better. CDA-AMC uses the same rate for both.

</details>

---

## 46.8 Check it in Python (15 min)

```python
"""Day 46: discounted life-years in Python from the R model's parameters (docs/m5_lifetime_parameters.csv),
and the closed-form check for discounting."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.econ import discounted_area, occupancy  # noqa: E402

t = np.linspace(0, 10, 1201)
print(f"constant survival, 10 years at 1.5%: {discounted_area(t, np.ones_like(t), 0.015):.4f} "
      f"(closed form {(1 - 1.015 ** -10) / np.log(1.015):.4f})")
v = pd.read_csv("docs/m5_lifetime_parameters.csv").set_index("parameter").value
cov = ["rx", "age10", "egfr10"]
p = {"kf_shape": v.kf_shape, "kf_scale": v.kf_scale, "kf_beta": [v[f"kf_{c}"] for c in cov],
     "death_rate": v.death_rate, "death_beta": [v[f"death_{c}"] for c in cov], "hr_after_kf": v.hr_after_kf, "b": v.b}
tr = pd.read_csv("data/renavex_trial.csv")
for rx, arm in enumerate(("standard care", "Renavex")):
    X = np.column_stack([np.full(len(tr), rx), (tr.age - 66) / 10, (tr.egfr - 40) / 10])
    t, p0, p1, _ = occupancy(p, X)
    print(f"{arm:<14} life-years: undiscounted {discounted_area(t, p0 + p1, 0):.3f}, "
          f"at 1.5% {discounted_area(t, p0 + p1, 0.015):.3f}")
```

```text
constant survival, 10 years at 1.5%: 9.2912 (closed form 9.2912)
standard care  life-years: undiscounted 12.614, at 1.5% 11.127
Renavex        life-years: undiscounted 13.912, at 1.5% 12.149
```

The closed form matches to four decimals, and the discounted life-years match R's (11.127 for standard care in 46.7's table, 12.149 for Renavex).

### 46.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 46: discounting, time horizons and the half-cycle preview"
```

### Day 46 checklist

- [ ] I discount costs and QALYs at 1.5% a year in the reference case, with 0% and 3% as scenarios
- [ ] I check which way discounting moves an ICER by breaking the increments into their parts
- [ ] I report results across time horizons and use a lifetime horizon when mortality differs
- [ ] I know why yearly cycles need a half-cycle correction
- [ ] I unit-test discounting against a closed-form answer

## Bloc français (30 min)

**Thème : l'actualisation.**

> Dans le scénario de référence de l'Agence des médicaments du Canada, les coûts et les effets sont actualisés au taux de 1,5 % par année ; des taux de 0 % et de 3 % sont explorés en analyse de sensibilité. Une AVAQ gagnée dans 35 ans ne vaut que 0,59 AVAQ aujourd'hui. Pour Renavex, l'actualisation diminue le ratio, car les coûts des années de vie gagnées surviennent tard. Sur un horizon de dix ans, Renavex permet même des économies, mais cet horizon est trop court pour répondre à la question.

| Français | English |
|---|---|
| l'actualisation | discounting |
| le taux d'actualisation | the discount rate |
| la valeur actualisée | the present value |
| la préférence temporelle | time preference |
| l'horizon temporel à vie | the lifetime horizon |
| l'analyse de sensibilité | sensitivity analysis |
| le scénario de référence | the reference case |
| le cycle annuel | the annual cycle |
| la correction de demi-cycle | the half-cycle correction |
| l'actualisation différentielle | differential discounting |
| les années de vie gagnées | life-years gained |
| à long terme | in the long term |

**Exercices**

1. Translate: "Costs and QALYs are discounted at 1.5% a year."
2. Translate: « Le ratio n'évolue pas de façon monotone avec l'horizon temporel. »
3. Explain in three French sentences why discounting lowers Renavex's ICER.

<details><summary>Réponses</summary>

1. *Les coûts et les AVAQ sont actualisés au taux de 1,5 % par année.*
2. "The ratio does not change monotonically with the time horizon."
3. Example: *Le coût du médicament et des soins pendant les années de vie gagnées survient tard, donc l'actualisation le réduit beaucoup. Les économies liées à la dialyse évitée surviennent plus tôt et sont moins réduites. Le coût différentiel diminue davantage que les AVAQ gagnées, et le ratio baisse.*

</details>
