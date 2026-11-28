# Module 5 — Economic Evaluation

Modules 3 and 4 asked whether Renavex works and what policies did. Module 5 asks the question that every payer, HTA agency and pricing negotiator must answer: **is it worth what it costs?** Canada's public drug plans fund a new drug only after CDA-AMC (or INESSS in Quebec) has reviewed its clinical and economic evidence and the pan-Canadian Pharmaceutical Alliance (pCPA) has negotiated its price. The economic evidence is an economic evaluation: costs and health outcomes of the new drug compared with what patients would get otherwise, summarized as an incremental cost-effectiveness ratio (ICER). The module is doubled (20 days) because this is the core skill that HEOR, market-access and agency postings test.

- **Part A (Days 41–50)** covers the concepts and the Canadian reference case: opportunity cost, outcomes, ICERs, multiple comparators, net benefit, thresholds, discounting, the CDA-AMC guidelines and INESSS.
- **Part B (Days 51–60)** covers costing, trial-based evaluation and budget impact.

**R-first from now on.** Modules 5–8 use R, as most HEOR teams and agencies do. Day scripts are `.R` files, run from the repo root (`Rscript day41/programs.R`), and share one library, `r/econ.R`. Python still checks the arithmetic: each day ends with a `python_check.py` that recomputes the key numbers with independent code in `corridor/econ.py`. Days 41–43 write everything by hand in base R, survival, flexsurv and ggplot2, with nothing new to install. The CRAN packages that do the same work (BCEA, dampack, heemod) come later, once you know what they compute.

**New data.** `python data/make_data.py` now also writes three small input files (course values, invented). Earlier files come out byte-identical.

| File | What |
|---|---|
| `program_menu.csv` | 24 programs a regional health authority could fund, each with an annual cost and the QALYs it gains per year; `funded` marks today's programs |
| `reference_life_table.csv` | a standard life table for years of life lost (life expectancy 88.1 at birth), shaped like the GBD/WHO reference table |
| `disability_weights.csv` | disability weights for CKD stage 3–4 and dialysis, for DALYs |

**What you build in Days 41–43**

| Day | You build | You learn |
|---|---|---|
| 41 | `bookshelf()`, `increments()`, `icer()`, `nmb()` | Opportunity cost and the threshold as a property of the budget; the five kinds of economic evaluation (CMA, CEA, CUA, CBA, CCA) |
| 42 | `fit_lifetime()`, `occupancy()`, `lifetime_outcomes()` | Life-years, QALYs and DALYs; extrapolating a 2-year trial to a lifetime; standardizing over patients instead of modelling the average patient |
| 43 | `state_costs()`, `add_costs()`, `quadrant()`, `adopt()` | Costs by health state; increments and the ICER; the cost-effectiveness plane; why ICERs cannot be averaged or read without their signs |

# DAY 41 — Why Economic Evaluation: Types and Opportunity Cost

A provincial budget is already spent. Every dollar pays for nurses, drugs, scans and programs that produce health. Paying for something new therefore means something else is not paid for, and the health that something else would have produced is the **opportunity cost**. Economic evaluation exists to compare the health a new technology gains with the health it displaces. Today you see the idea in a region's program budget, find the threshold a new program must beat, and then meet the five kinds of economic evaluation by applying all five to the Renavex trial. The CCA, CMA, CEA, CUA and CBA all come from the same data and say different things.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 41.1 The question every payer asks |
| 0:20 – 0:50 | 41.2 A region's budget |
| 0:50 – 1:20 | 41.3 The bookshelf |
| 1:20 – 1:35 | Break |
| 1:35 – 2:25 | 41.4 Five kinds of economic evaluation |
| 2:25 – 2:55 | 41.5 Truth check |
| 2:55 – 3:10 | Break |
| 3:10 – 3:35 | 41.6 The average is not the threshold |
| 3:35 – 4:25 | 41.7 Mini-project: what would Renavex displace? |
| 4:25 – 4:45 | 41.8 Check it in Python |
| 4:45 – 5:00 | 41.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 41.1 The question every payer asks (20 min)

Renavex's manufacturer wants Ontario and Quebec to list it. The trial (Days 14–18) showed fewer kidney failures and a small quality-of-life gain, and the drug costs $2,400 a year at the course price. Is it worth it?

"Worth it" means **compared with the best other use of the money**. Health budgets are fixed in the short run, so a provincial plan that pays for Renavex pays less for something else. NACI's 2024 interpretation guide for health economics puts it this way: opportunity cost is the benefit lost when a new intervention displaces an existing one. Economic evaluation is the comparison of two things:

- the health a new technology gains, at its incremental cost;
- the health that the same money produces where it is now.

Three ideas run through the whole module:

1. **Incremental.** What matters is the *difference* in costs and outcomes between the options, not the total of either.
2. **Comparator.** The comparison is with what patients would otherwise get (here placebo, meaning standard care without Renavex), not with doing nothing at all.
3. **Common currency.** Comparing a kidney drug with a falls-prevention program needs one measure of health. That measure is the quality-adjusted life-year (QALY, Day 42).

---

## 41.2 A region's budget (30 min)

The course region funds 19 of the 24 programs on its menu. Their annual costs and the QALYs they gain each year are invented but in realistic ranges.

```r
# Day 41.1: a region's budget. Every dollar is already spent on something, so a new program is paid for
options(width = 120)
# by giving something up.
menu <- read.csv("data/program_menu.csv")
menu$cost_per_qaly <- menu$annual_cost_cad / menu$qalys_per_year
budget <- sum(menu$annual_cost_cad[menu$funded == 1])
cat(sprintf("Programs on the menu: %d; funded today: %d\n", nrow(menu), sum(menu$funded)))
cat(sprintf("Budget (what today's programs cost): $%.2f M a year\n", budget / 1e6))
cat(sprintf("Health it buys: %.0f QALYs a year, an average of $%s per QALY\n\n",
            sum(menu$qalys_per_year[menu$funded == 1]),
            format(round(budget / sum(menu$qalys_per_year[menu$funded == 1])), big.mark = ",")))
show <- menu[order(menu$cost_per_qaly), c("program", "annual_cost_cad", "qalys_per_year", "cost_per_qaly", "funded")]
show$annual_cost_cad <- sprintf("%.2f", show$annual_cost_cad / 1e6)
show$cost_per_qaly <- format(round(show$cost_per_qaly), big.mark = ",")
names(show)[2] <- "cost_$M"
print(show, row.names = FALSE)
```

```text
Programs on the menu: 24; funded today: 19
Budget (what today's programs cost): $34.88 M a year
Health it buys: 1796 QALYs a year, an average of $19,421 per QALY

                                    program cost_$M qalys_per_year cost_per_qaly funded
               Hepatitis C outreach testing    2.75          638.8         4,305      1
        Remote monitoring for heart failure    1.29          266.8         4,835      1
              Smoking cessation counselling    0.98          157.8         6,210      1
 Colorectal cancer screening (FIT) catch-up    1.31           83.1        15,764      1
          School-based mental health nurses    0.82           45.9        17,865      1
               Early psychosis intervention    1.93           61.7        31,280      1
    Prenatal outreach in remote communities    4.94          156.2        31,626      1
                   Second MRI evening shift    0.47           14.8        31,757      1
               Stroke unit weekend staffing    0.85           26.6        31,955      1
           Rapid-access hip and knee clinic    1.34           39.6        33,838      1
                       Diabetes foot clinic    2.12           62.5        33,920      1
                   Robotic surgery platform    0.53           14.4        36,806      1
         Hospital-at-home for heart failure    1.82           42.2        43,128      1
            Hypertension pharmacist program    1.90           37.7        50,398      1
           Opioid agonist therapy expansion    3.87           69.6        55,603      1
                   Pulmonary rehabilitation    1.61           26.8        60,075      0
            Falls prevention for adults 75+    2.33           37.9        61,478      0
                Lung cancer screening pilot    0.81           11.6        69,828      1
            Community paramedicine for COPD    1.53           16.1        95,031      0
       Home care nursing after hip fracture    3.49           35.8        97,486      1
                    Palliative care at home    2.25           19.3       116,580      1
                  Geriatric emergency nurse    1.41           11.6       121,552      1
          Youth eating disorder day program    2.02           15.9       127,044      0
                     Cardiac rehabilitation    1.53           11.1       137,838      0
```

The region spends $34.88 M a year and buys 1,796 QALYs, an average of $19,421 per QALY. The spread is enormous. Hepatitis C outreach testing buys a QALY for $4,305, and the geriatric emergency nurse buys one for $121,552. History, advocacy and politics decided what is funded today, not cost per QALY: two programs at about $60,000 per QALY are unfunded while three above $97,000 are funded.

---

## 41.3 The bookshelf (30 min)

Sort the programs by cost per QALY and stack them along the budget: each book is as wide as its cost and as tall as its cost per QALY. Funding from the left until the money runs out buys the most health the budget can buy.

```r
bookshelf <- function(menu, budget) {
  m <- menu[order(menu$annual_cost_cad / menu$qalys_per_year), ]
  m$cost_per_qaly <- m$annual_cost_cad / m$qalys_per_year
  m$cum_cost <- cumsum(m$annual_cost_cad)
  m$share <- pmin(1, pmax(0, (budget - (m$cum_cost - m$annual_cost_cad)) / m$annual_cost_cad))
  m
}
```

```r
# Day 41.2: the bookshelf. With a fixed budget, the most health comes from funding programs in order of
# cost per QALY until the money runs out. The last program funded sets the threshold: the health a
# dollar buys at the margin, which is what a new program must beat.
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
menu <- read.csv("data/program_menu.csv")
budget <- sum(menu$annual_cost_cad[menu$funded == 1])
shelf <- bookshelf(menu, budget)
now <- sum(menu$qalys_per_year[menu$funded == 1])
best <- sum(shelf$qalys_per_year * shelf$share)
cat(sprintf("Same budget ($%.2f M): today %.0f QALYs a year; in cost-per-QALY order %.0f (+%.0f, +%.0f%%)\n",
            budget / 1e6, now, best, best - now, 100 * (best / now - 1)))
marginal <- shelf[shelf$share > 0 & shelf$share < 1, ]
cat(sprintf("Marginal program: %s, $%s per QALY (%.0f%% of it fits)\n", marginal$program,
            format(round(marginal$cost_per_qaly), big.mark = ","), 100 * marginal$share))
worst <- menu[menu$funded == 1, ]
worst <- worst[which.max(worst$annual_cost_cad / worst$qalys_per_year), ]
cat(sprintf("Least cost-effective program funded today: %s, $%s per QALY\n", worst$program,
            format(round(worst$annual_cost_cad / worst$qalys_per_year), big.mark = ",")))
cat("\nChanges a reallocation would make:\n")
for (i in seq_len(nrow(shelf))) {
  s <- shelf[i, ]
  if ((s$share > 0) != (s$funded == 1) || (s$share > 0 & s$share < 1))
    cat(sprintf("  %-44s $%7s/QALY  funded today: %-3s  in order: %3.0f%%\n", s$program,
                format(round(s$cost_per_qaly), big.mark = ","), ifelse(s$funded == 1, "yes", "no"), 100 * s$share))
}
# the bookshelf figure: width = cost, height = cost per QALY
shelf$x1 <- shelf$cum_cost / 1e6
shelf$x0 <- shelf$x1 - shelf$annual_cost_cad / 1e6
shelf$status <- ifelse(shelf$funded == 1, "funded today", "not funded")
p <- ggplot(shelf) +
  geom_rect(aes(xmin = x0, xmax = x1, ymin = 0, ymax = cost_per_qaly / 1000, fill = status), colour = "white") +
  geom_vline(xintercept = budget / 1e6, linetype = "dashed") +
  annotate("text", x = budget / 1e6, y = max(shelf$cost_per_qaly) / 1000 * 0.95, label = " budget", hjust = 0) +
  scale_fill_manual(values = c("funded today" = "#4f9cf9", "not funded" = "#9aa6bf")) +
  labs(x = "Cumulative annual cost ($ millions), programs in order of cost per QALY",
       y = "Cost per QALY ($ thousands)", fill = NULL,
       title = "The bookshelf: what the region's budget buys") +
  theme_minimal(base_size = 12) + theme(legend.position = "top")
ggsave("figures/day41_bookshelf.png", p, width = 9, height = 5, dpi = 110)
```

```text
Same budget ($34.88 M): today 1796 QALYs a year; in cost-per-QALY order 1827 (+31, +2%)
Marginal program: Home care nursing after hip fracture, $97,486 per QALY (48% of it fits)
Least cost-effective program funded today: Geriatric emergency nurse, $121,552 per QALY

Changes a reallocation would make:
  Pulmonary rehabilitation                     $ 60,075/QALY  funded today: no   in order: 100%
  Falls prevention for adults 75+              $ 61,478/QALY  funded today: no   in order: 100%
  Community paramedicine for COPD              $ 95,031/QALY  funded today: no   in order: 100%
  Home care nursing after hip fracture         $ 97,486/QALY  funded today: yes  in order:  48%
  Palliative care at home                      $116,580/QALY  funded today: yes  in order:   0%
  Geriatric emergency nurse                    $121,552/QALY  funded today: yes  in order:   0%
```

![The bookshelf: programs in order of cost per QALY, with the budget line](figures/day41_bookshelf.png)

Reordering the same budget buys 31 more QALYs a year (2%). The more important number is the **marginal program**: home care nursing after hip fracture, at $97,486 per QALY, is the last book that fits. Any new program must buy health more cheaply than the marginal program, or funding it (and dropping the margin) loses health. That is what a **cost-effectiveness threshold** means. It reflects the health that is given up, so it depends on the budget and on what is already funded. It does not depend on the new drug.

**Try it (10 min).** The region must cut its program budget by 10%. Before you run it, predict whether the threshold goes up or down.

<details><summary>Solution</summary>

```r
# Day 41 exercise: the region must cut 10% of its program budget. What does the threshold become?
source("r/econ.R")
menu <- read.csv("data/program_menu.csv")
budget <- sum(menu$annual_cost_cad[menu$funded == 1])
for (b in c(1, 0.9, 1.1) * budget) {
  shelf <- bookshelf(menu, b)
  m <- shelf[shelf$share > 0, ]
  m <- m[nrow(m), ]
  cat(sprintf("budget $%5.2f M: %4.0f QALYs a year; marginal program %-38s $%s per QALY\n", b / 1e6,
              sum(shelf$qalys_per_year * shelf$share), m$program, format(round(m$cost_per_qaly), big.mark = ",")))
}
```

```text
budget $34.88 M: 1827 QALYs a year; marginal program Home care nursing after hip fracture   $97,486 per QALY
budget $31.39 M: 1790 QALYs a year; marginal program Lung cancer screening pilot            $69,828 per QALY
budget $38.37 M: 1860 QALYs a year; marginal program Palliative care at home                $116,580 per QALY
```

A smaller budget stops further left on the shelf, so the threshold falls (to $69,828 per QALY), and a new drug must be *more* cost-effective to be worth funding. A bigger budget raises it. This is why estimates of the threshold differ between health systems and over time.

</details>

> **Why it matters at work:** every CDA-AMC and INESSS economic review, and every pCPA negotiation, rests on this logic: a price is acceptable if the health it buys is worth more than the health the money would buy elsewhere. When a manager asks "why can't we just fund it?", the answer is the bookshelf.
>
> **Where you'll meet this:** CDA-AMC reimbursement reviews (the "price reduction needed" tables); INESSS *avis*; provincial program budgeting and marginal analysis (PBMA) exercises; NACI's health economics guidance

---

## 41.4 Five kinds of economic evaluation (50 min)

The kinds of economic evaluation differ in how they measure outcomes. Here are all five applied to the Renavex trial over its first two years. The data are the patients whose 24-month visit took place with both questionnaires and both cost records (complete cases, as on Day 18). Part B of this module does it properly.

```r
# ---------------------------------------------------------------- increments, ICER, CE plane
increments <- function(cost, effect, arm, new = "renavex", old = "placebo") {
  c(d_cost = mean(cost[arm == new]) - mean(cost[arm == old]),
    d_effect = mean(effect[arm == new]) - mean(effect[arm == old]))
}

icer <- function(d_cost, d_effect) d_cost / d_effect

quadrant <- function(d_cost, d_effect) {
  ifelse(d_effect >= 0 & d_cost <= 0, "SE: dominant (more health, less cost)",
  ifelse(d_effect <= 0 & d_cost >= 0, "NW: dominated (less health, more cost)",
  ifelse(d_effect > 0, "NE: more health, more cost (trade-off)", "SW: less health, less cost (trade-off)")))
}
```

```r
# Day 41.3: one trial, five kinds of economic evaluation. Within-trial (two years), complete cases:
# patients whose 24-month visit took place with both questionnaires and both cost records.
source("r/econ.R")
tr <- trial_load()
w <- within_trial(trial_visits(tr))
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
risk2 <- function(time, event, arm) {        # Kaplan-Meier risk by 2 years
  sapply(c("placebo", "renavex"), function(a) {
    f <- survfit(Surv(time[arm == a], event[arm == a]) ~ 1)
    1 - summary(f, times = 2)$surv
  })
}
kf2 <- risk2(tr$t_kf, tr$kf, tr$arm)
death2 <- risk2(tr$t_end, tr$died, tr$arm)
m <- sapply(c("placebo", "renavex"), function(a) c(n = sum(cc$arm == a), cost = mean(cc$cost[cc$arm == a]),
                                                     qaly = mean(cc$qaly[cc$arm == a])))
cat(sprintf("Complete cases: %d patients (placebo %d, Renavex %d)\n\n", nrow(cc), m["n", 1], m["n", 2]))
cat("1. Cost-consequence analysis (CCA): list everything, add up nothing\n")
cat(sprintf("   %-34s%12s%12s\n", "", "placebo", "Renavex"))
cat(sprintf("   %-34s%11.1f%%%11.1f%%\n", "kidney failure by 2 years (KM)", 100 * kf2[1], 100 * kf2[2]))
cat(sprintf("   %-34s%11.1f%%%11.1f%%\n", "death by 2 years (KM)", 100 * death2[1], 100 * death2[2]))
cat(sprintf("   %-34s%12.3f%12.3f\n", "QALYs over 2 years", m["qaly", 1], m["qaly", 2]))
cat(sprintf("   %-34s%12s%12s\n", "health care cost over 2 years", format(round(m["cost", 1]), big.mark = ","),
            format(round(m["cost", 2]), big.mark = ",")))
d <- increments(cc$cost, cc$qaly, cc$arm)
d_kf <- kf2[1] - kf2[2]
cat("\n2. Cost-minimization analysis (CMA): assumes outcomes are equal, compares costs only\n")
cat(sprintf("   placebo costs $%s less per patient -> 'choose placebo'. Wrong here: the outcomes differ.\n",
            format(round(d["d_cost"]), big.mark = ",")))
cat("\n3. Cost-effectiveness analysis (CEA): one natural unit\n")
cat(sprintf("   kidney failures avoided per 100 patients: %.2f;  cost per kidney failure avoided: $%s\n",
            100 * d_kf, format(round(d["d_cost"] / d_kf), big.mark = ",")))
cat("\n4. Cost-utility analysis (CUA): QALYs, so programs in any disease can be compared\n")
cat(sprintf("   incremental cost $%s, incremental QALYs %.4f -> $%s per QALY gained\n",
            format(round(d["d_cost"]), big.mark = ","), d["d_effect"],
            format(round(icer(d["d_cost"], d["d_effect"])), big.mark = ",")))
cat("\n5. Cost-benefit analysis (CBA): health valued in dollars, net benefit = value - cost\n")
for (v in c(50000, 100000))
  cat(sprintf("   at $%s per QALY: value $%s - cost $%s = net benefit $%s\n", format(v, big.mark = ",", scientific = FALSE),
              format(round(v * d["d_effect"]), big.mark = ","), format(round(d["d_cost"]), big.mark = ","),
              format(round(nmb(d["d_cost"], d["d_effect"], v)), big.mark = ",")))
```

```text
Complete cases: 991 patients (placebo 446, Renavex 545)

1. Cost-consequence analysis (CCA): list everything, add up nothing
                                          placebo     Renavex
   kidney failure by 2 years (KM)            9.6%        6.8%
   death by 2 years (KM)                     6.3%        5.2%
   QALYs over 2 years                       1.668       1.706
   health care cost over 2 years            9,740      12,663

2. Cost-minimization analysis (CMA): assumes outcomes are equal, compares costs only
   placebo costs $2,923 less per patient -> 'choose placebo'. Wrong here: the outcomes differ.

3. Cost-effectiveness analysis (CEA): one natural unit
   kidney failures avoided per 100 patients: 2.73;  cost per kidney failure avoided: $106,932

4. Cost-utility analysis (CUA): QALYs, so programs in any disease can be compared
   incremental cost $2,923, incremental QALYs 0.0386 -> $75,802 per QALY gained

5. Cost-benefit analysis (CBA): health valued in dollars, net benefit = value - cost
   at $50,000 per QALY: value $1,928 - cost $2,923 = net benefit $-995
   at $100,000 per QALY: value $3,856 - cost $2,923 = net benefit $933
```

| Kind | Outcome measure | Answers | Use when |
|---|---|---|---|
| **Cost-consequence (CCA)** | everything, listed side by side | "What happens?" | Many outcomes matter and decision-makers want to weigh them (often a first step, or a companion table) |
| **Cost-minimization (CMA)** | none (outcomes assumed equal) | "Which is cheaper?" | Outcomes really are equivalent: generics, biosimilars, a new formulation. CDA-AMC reviews many drugs this way |
| **Cost-effectiveness (CEA)** | one natural unit (kidney failure avoided, case detected) | "Cost per unit of this outcome?" | One outcome captures the benefit, and the comparison stays within one disease |
| **Cost-utility (CUA)** | QALYs | "Cost per QALY gained?" | Comparing across diseases and programs. **The CDA-AMC reference case** |
| **Cost-benefit (CBA)** | money (willingness to pay) | "Net benefit in dollars?" | Comparing health with non-health spending; transport, environment and public health |

Read the five results together.

- **CMA is wrong here.** Renavex is not "the same outcome for more money": it prevents kidney failure. Using CMA when outcomes differ is a common reviewer objection.
- **CEA** gives $106,932 per kidney failure avoided. That number is hard to judge: is avoiding a kidney failure worth $107,000? It also cannot be compared with the falls-prevention program, whose outcome is falls.
- **CUA** gives $75,802 per QALY gained, a number that *can* be compared with the bookshelf.
- **CBA** values each QALY in dollars. At $50,000 per QALY the net benefit is −$995 per patient; at $100,000 it is +$933. A true CBA would get those dollar values from willingness-to-pay studies. Valuing QALYs at a threshold turns a CUA into **net monetary benefit** (Day 45).

Two years is far too short to judge a drug that delays kidney failure: most of the benefit comes later. Days 42–43 extend the horizon to a lifetime.

---

## 41.5 Truth check (30 min)

```r
# Day 41 truth check: the same within-trial cost-utility analysis with the generator's complete data
# (no missing questionnaires or costs) for the same patients.
source("r/econ.R")
tr <- trial_load()
w <- within_trial(trial_visits(tr))
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
full <- within_trial(trial_visits(tr, file = "data/truth/trial_visits_complete.csv"))
full <- full[full$patient_id %in% w$patient_id, ]
est <- increments(cc$cost, cc$qaly, cc$arm)
tru <- increments(full$cost, full$qaly, full$arm)
cat(sprintf("%-22s%14s%14s%16s\n", "", "complete case", "truth", "truth: n"))
cat(sprintf("%-22s%14s%14s%16d\n", "incremental cost", format(round(est[1]), big.mark = ","),
            format(round(tru[1]), big.mark = ","), nrow(full)))
cat(sprintf("%-22s%14.4f%14.4f\n", "incremental QALYs", est[2], tru[2]))
cat(sprintf("%-22s%14s%14s\n", "$ per QALY gained", format(round(icer(est[1], est[2])), big.mark = ","),
            format(round(icer(tru[1], tru[2])), big.mark = ",")))
cat("\nComplete cases drop sicker patients (Day 18), so the QALY gain is too small and the ratio too high.\n")
```

```text
                       complete case         truth        truth: n
incremental cost               2,923         2,573            1735
incremental QALYs             0.0386        0.0451
$ per QALY gained             75,802        57,014

Complete cases drop sicker patients (Day 18), so the QALY gain is too small and the ratio too high.
```

With every questionnaire and cost record (the generator's complete data, same patients), the within-trial ICER is $57,014 per QALY, not $75,802. As on Day 18, the patients with missing questionnaires are the sicker ones. Dropping them shrinks the QALY gain (0.0386 against 0.0451) and pushes the ratio up by a third. A ratio of two small numbers amplifies small errors in either of them.

---

## 41.6 The average is not the threshold (25 min)

**Bug of the day.** A draft memo reads: "Our programs cost $19,421 per QALY on average, so Renavex, at $75,802, is poor value."

```r
# Day 41 bug: "our programs cost $19,421 per QALY on average, so anything above that is poor value".
# The average is pulled down by a few very efficient programs nobody would cut. What a new program
# displaces is at the margin.
source("r/econ.R")
menu <- read.csv("data/program_menu.csv")
funded <- menu[menu$funded == 1, ]
average <- function(m) sum(m$annual_cost_cad) / sum(m$qalys_per_year)
cpq <- funded$annual_cost_cad / funded$qalys_per_year
cat(sprintf("Average cost per QALY of funded programs:          $%s\n", format(round(average(funded)), big.mark = ",")))
cat(sprintf("  ... without the hepatitis C outreach program:    $%s\n",
            format(round(average(funded[funded$program != "Hepatitis C outreach testing", ])), big.mark = ",")))
cat(sprintf("Least cost-effective funded program (cut first):   $%s\n", format(round(max(cpq)), big.mark = ",")))
cat(sprintf("Marginal program in cost-per-QALY order:           $%s\n",
            format(round(with(bookshelf(menu, sum(funded$annual_cost_cad)), cost_per_qaly[share > 0 & share < 1])), big.mark = ",")))
cat("\nOne very efficient program moves the average by thousands of dollars and the margin not at all.\n")
tr <- trial_load()
w <- within_trial(trial_visits(tr))
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
d <- increments(cc$cost, cc$qaly, cc$arm)
cat(sprintf("Renavex at $%s per QALY fails", format(round(icer(d[1], d[2])), big.mark = ",")))
cat(" the average but passes either margin: if the money comes from the\n")
cat("least cost-effective programs, listing it adds health (Day 41 mini-project). The average is the right\n")
cat("number only if every program is cut by the same share.\n")
```

```text
Average cost per QALY of funded programs:          $19,421
  ... without the hepatitis C outreach program:    $27,765
Least cost-effective funded program (cut first):   $121,552
Marginal program in cost-per-QALY order:           $97,486

One very efficient program moves the average by thousands of dollars and the margin not at all.
Renavex at $75,802 per QALY fails the average but passes either margin: if the money comes from the
least cost-effective programs, listing it adds health (Day 41 mini-project). The average is the right
number only if every program is cut by the same share.
```

The average describes the whole shelf. The decision is about the margin. A few very efficient programs (hepatitis C outreach alone) pull the average down by thousands of dollars, but nobody would cut them to pay for Renavex. The relevant comparison is with what *would* be cut. If the region cuts its least cost-effective programs, the health given up costs about $97,000–$122,000 per QALY, and Renavex beats it. The average is the right comparison only when every program is cut by the same share, and the mini-project shows that case too.

---

## 41.7 Mini-project: what would Renavex displace? (50 min)

Suppose the region has 2,000 patients eligible for Renavex (a course value) and must find the money within its program budget. Use the within-trial results per year. Then compute the net health effect of listing, under three ways of finding the money.

```r
# Day 41 mini-project: if the region pays for Renavex, what is given up? Net health effect of listing,
# under three ways of finding the money. Renavex inputs: the within-trial complete-case results per year
# (2-year increments / 2), for an eligible population of 2,000 patients (course value).
source("r/econ.R")
tr <- trial_load()
w <- within_trial(trial_visits(tr))
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
d <- increments(cc$cost, cc$qaly, cc$arm) / 2
n_eligible <- 2000
cost_new <- n_eligible * d[["d_cost"]]
gain_new <- n_eligible * d[["d_effect"]]
cat(sprintf("Renavex for %s patients: $%.2f M a year, %.1f QALYs gained a year ($%s per QALY)\n\n",
            format(n_eligible, big.mark = ","), cost_new / 1e6, gain_new,
            format(round(cost_new / gain_new), big.mark = ",")))
menu <- read.csv("data/program_menu.csv")
menu$cpq <- menu$annual_cost_cad / menu$qalys_per_year
funded <- menu[menu$funded == 1, ]
cut_in_order <- function(m) {                     # health lost when cutting programs in this order
  share <- pmin(1, pmax(0, (cost_new - (cumsum(m$annual_cost_cad) - m$annual_cost_cad)) / m$annual_cost_cad))
  c(lost = sum(m$qalys_per_year * share), first = m$program[1])
}
scen <- list(
  "cut the least cost-effective programs first" = cut_in_order(funded[order(-funded$cpq), ]),
  "cut every program by the same share" = c(lost = cost_new / sum(funded$annual_cost_cad) * sum(funded$qalys_per_year), first = "all"),
  "cut the most cost-effective programs first" = cut_in_order(funded[order(funded$cpq), ]))
cat(sprintf("%-46s%14s%14s%16s\n", "How the money is found", "QALYs lost", "net QALYs", "$/QALY lost"))
for (s in names(scen)) {
  lost <- as.numeric(scen[[s]]["lost"])
  cat(sprintf("%-46s%14.1f%+14.1f%16s\n", s, lost, gain_new - lost, format(round(cost_new / lost), big.mark = ",")))
}
cat("\nListing improves health only if Renavex buys QALYs more cheaply than what it displaces: the")
cat("\nthreshold is a property of the health system's budget, not of the drug.\n")
```

```text
Renavex for 2,000 patients: $2.92 M a year, 38.6 QALYs gained a year ($75,802 per QALY)

How the money is found                            QALYs lost     net QALYs     $/QALY lost
cut the least cost-effective programs first             24.6         +14.0         118,927
cut every program by the same share                    150.5        -111.9          19,421
cut the most cost-effective programs first             674.5        -636.0           4,333

Listing improves health only if Renavex buys QALYs more cheaply than what it displaces: the
threshold is a property of the health system's budget, not of the drug.
```

The same drug, at the same price, has three different health effects:

- **Least cost-effective programs cut first:** +14 QALYs a year.
- **Every program cut by the same share:** −112 QALYs.
- **Most cost-effective programs cut first:** −636 QALYs.

Two lessons follow:

- **Cost-effectiveness is relative to displacement.** A threshold is a claim about what gets cut, and it is only as good as that claim. Empirical estimates of health opportunity costs try to measure what extra spending actually buys in a health system.
- **Real health systems do not cut rationally.** Health economists argue for explicit disinvestment and program budgeting for this reason. Day 45 returns to how Canadian committees use thresholds.

---

## 41.8 Check it in Python (20 min)

```python
"""Day 41: check the R results in Python - the bookshelf and the within-trial complete-case increments."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.econ import bookshelf, icer, increments  # noqa: E402
from corridor.eq5d import utility  # noqa: E402

menu = pd.read_csv("data/program_menu.csv")
budget = menu.annual_cost_cad[menu.funded == 1].sum()
shelf = bookshelf(menu, budget)
print(f"budget ${budget / 1e6:.2f} M: today {menu.qalys_per_year[menu.funded == 1].sum():.0f} QALYs, "
      f"in cost-per-QALY order {(shelf.qalys_per_year * shelf.share).sum():.0f}")
v = pd.read_csv("data/renavex_trial_visits.csv").merge(pd.read_csv("data/renavex_trial.csv")[["patient_id", "arm"]])
v["utility"] = utility(v)
w = v.pivot_table(index=["patient_id", "arm"], columns="visit_month", values=["utility", "cost_12m"], dropna=False)
w = w[w.index.get_level_values(0).isin(v.patient_id[v.visit_month == 24])]
qaly = (w[("utility", 0)] + w[("utility", 12)]) / 2 + (w[("utility", 12)] + w[("utility", 24)]) / 2
cost = w[("cost_12m", 12)] + w[("cost_12m", 24)]
ok = qaly.notna() & cost.notna()
arm = w.index.get_level_values(1)[ok]
dc, de = increments(cost[ok], qaly[ok], arm)
print(f"complete cases {ok.sum()}: incremental cost {dc:,.0f}, QALYs {de:.4f}, ${icer(dc, de):,.0f} per QALY")
```

```text
budget $34.88 M: today 1796 QALYs, in cost-per-QALY order 1827
complete cases 991: incremental cost 2,923, QALYs 0.0386, $75,802 per QALY
```

The bookshelf and the complete-case increments match R exactly. `corridor/econ.py` mirrors `r/econ.R`, so each day's key numbers come out of two independent implementations.

### 41.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 41: opportunity cost, the bookshelf and five kinds of economic evaluation"
```

### Day 41 checklist

- [ ] I can explain opportunity cost with a fixed budget and what a new program displaces
- [ ] I find the threshold at the margin of the bookshelf, not from the average
- [ ] I can name the five kinds of economic evaluation, their outcome measures, and when each is appropriate
- [ ] I compute increments (new minus comparator) for costs and outcomes, and the ratio from them
- [ ] I reject cost-minimization when the outcomes differ

## Bloc français (30 min)

**Thème : le coût d'opportunité.**

> Le budget de la santé est déjà dépensé. Financer un nouveau médicament, c'est renoncer à autre chose : les bénéfices de santé perdus constituent le coût d'opportunité. Une évaluation économique compare les coûts et les effets d'une intervention à ceux de l'option de référence. L'analyse coût-utilité exprime les effets en années de vie ajustées par la qualité (AVAQ), ce qui permet de comparer des programmes très différents.

| Français | English |
|---|---|
| le coût d'opportunité | opportunity cost |
| l'évaluation économique | economic evaluation |
| l'analyse de minimisation des coûts | cost-minimization analysis |
| l'analyse coût-efficacité | cost-effectiveness analysis |
| l'analyse coût-utilité | cost-utility analysis |
| l'analyse coût-bénéfice (avantages-coûts) | cost-benefit analysis |
| l'analyse coût-conséquence | cost-consequence analysis |
| le comparateur | the comparator |
| le coût différentiel | the incremental cost |
| le seuil | the threshold |
| le désinvestissement | disinvestment |
| le budget fixe | the fixed budget |

**Exercices**

1. Translate: "The threshold depends on what the new drug displaces."
2. Translate: « L'analyse de minimisation des coûts suppose que les effets sont équivalents. »
3. In three French sentences, explain why Renavex's within-trial ICER cannot be compared with the region's average cost per QALY.

<details><summary>Réponses</summary>

1. *Le seuil dépend de ce que le nouveau médicament déplace.*
2. "Cost-minimization analysis assumes that the effects are equivalent."
3. Example: *La moyenne régionale de 19 421 $ par AVAQ inclut des programmes très efficients que personne ne couperait. Le financement de Renavex remplacerait plutôt les programmes à la marge, qui coûtent environ 100 000 $ par AVAQ. C'est donc à la marge qu'il faut comparer.*

</details>

# DAY 42 — Outcomes: QALYs, DALYs and Life-Years

An economic evaluation needs one number for health. You will build three: **life-years** (how long), **QALYs** (how long, weighted by quality), and **DALYs** (how much healthy life is lost, measured against an ideal). The Renavex trial followed patients for about two years, but the drug's benefit, fewer and later kidney failures, plays out over decades. Today you extrapolate three hazards from the trial to a 35-year horizon and turn time in each health state into QALYs and DALYs. You also check everything against the generator's lifetime truth. The most important modelling lesson of the day is to run the model for every patient and average, not for "the average patient".

| Time | Block |
|---|---|
| 0:00 – 0:30 | 42.1 Three ways to count health |
| 0:30 – 1:20 | 42.2 Life-years: from the trial to a lifetime |
| 1:20 – 1:35 | Break |
| 1:35 – 2:15 | 42.3 QALYs |
| 2:15 – 2:50 | 42.4 DALYs |
| 2:50 – 3:05 | Break |
| 3:05 – 3:35 | 42.5 Truth check |
| 3:35 – 3:55 | 42.6 The average patient |
| 3:55 – 4:35 | 42.7 Mini-project: the outcomes table |
| 4:35 – 4:50 | 42.8 Check it in Python |
| 4:50 – 5:00 | 42.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 42.1 Three ways to count health (30 min)

| Measure | Counts | Weight for a year | Used by |
|---|---|---|---|
| **Life-year (LY)** | years alive | 1 for every year alive | survival studies; a secondary outcome in every CUA |
| **QALY** | years alive × quality | utility: 1 = full health, 0 = dead, below 0 = worse than dead (from a value set such as the Canadian EQ-5D-5L, Day 17) | CDA-AMC, INESSS, NICE and most HTA agencies |
| **DALY** | years of *healthy* life lost = YLL + YLD | YLL: deaths × reference life expectancy at that age. YLD: years lived × disability weight (0 = full health, 1 = equivalent to death) | Global Burden of Disease, WHO, priority-setting in low- and middle-income countries |

A QALY is health **gained** (more is better). A DALY is health **lost** (less is better), so an intervention *averts* DALYs. The weights come from different places:

- **Utilities** come from the general public's preferences between health states and length of life (time trade-off, Day 17).
- **Disability weights** come from the GBD's surveys comparing health states.

Since GBD 2010, DALYs use neither age weighting nor discounting. The two measures are related but not interchangeable, and 42.4 shows how far apart they can be.

---

## 42.2 Life-years: from the trial to a lifetime (50 min)

The trial observed a restricted mean survival difference of 6.8 days over 3 years. Renavex's benefit, delaying kidney failure, needs a longer view. Days 14–15 showed the parts:

- an **illness–death structure** with three hazards: kidney failure (KF), death before KF, and death after KF;
- a Weibull for KF;
- a Gompertz for death, with its shape anchored to how fast mortality rises with age in the population (b = 0.0942, Day 14).

Today the pieces come together in `fit_lifetime()` and `occupancy()`.

```r
# ---------------------------------------------------------------- lifetime outcomes (Day 42)
# Three hazards fitted to the trial, with covariates:
#   KF:                 Weibull (proportional hazards) ~ renavex + age + eGFR
#   death before KF:    Gompertz with its shape fixed at B_EXTERNAL (anchored, Day 14) ~ renavex + age + eGFR
#   death after KF:     the death-before-KF hazard times a hazard ratio (Cox model with KF as time-varying)
fit_lifetime <- function(tr, covariates = c("rx", "age10", "egfr10"), b = B_EXTERNAL) {
  rhs <- if (length(covariates)) paste(covariates, collapse = " + ") else "1"
  kf <- flexsurvreg(as.formula(paste("Surv(t_kf, kf) ~", rhs)), data = tr, dist = "weibullPH")
  death <- flexsurvreg(as.formula(paste("Surv(t_kf, died_before_kf) ~", rhs)), data = tr, dist = "gompertz",
                       inits = c(b, 0.02, rep(0, length(covariates))), fixedpars = 1)
  before <- data.frame(start = 0, stop = tr$t_kf, death = tr$died_before_kf, after_kf = 0, tr[covariates])
  after <- data.frame(start = tr$t_kf, stop = tr$t_end, death = tr$died, after_kf = 1, tr[covariates])
  cp <- rbind(before, after[tr$kf & tr$t_end > tr$t_kf, ])
  cox <- coxph(as.formula(paste("Surv(start, stop, death) ~ after_kf", if (length(covariates)) "+", rhs_cox(covariates))), data = cp)
  list(covariates = covariates, b = b,
       kf_shape = kf$res["shape", "est"], kf_scale = kf$res["scale", "est"],
       kf_beta = kf$res[covariates, "est"], death_rate = death$res["rate", "est"],
       death_beta = death$res[covariates, "est"], hr_after_kf = unname(exp(coef(cox)["after_kf"])))
}
rhs_cox <- function(covariates) if (length(covariates)) paste(covariates, collapse = " + ") else ""

# Probability of being alive without KF (p0) and alive after KF (p1) on a monthly grid, for each row of X
# (columns = the model's covariates), averaged over rows. A KF in month j arrives at t[j+1]; after it the
# death hazard is hr * the Gompertz hazard, so p1(t_i) = exp(-hr H(t_i)) * sum_j mass_j exp(hr H(t_j)).
# With `ages` and a reference `life_table`, also the expected years of life lost (attribute "yll"):
# each person's deaths in each month times the reference life expectancy at their age at death.
occupancy <- function(p, X, horizon = HORIZON, dt = 1 / 12, ages = NULL, life_table = NULL) {
  t <- seq(0, horizon, by = dt)
  n <- length(t)
  X <- as.matrix(X)
  lk <- if (length(p$covariates)) drop(X %*% p$kf_beta) else rep(0, nrow(X))
  ld <- if (length(p$covariates)) drop(X %*% p$death_beta) else rep(0, nrow(X))
  P0 <- P1 <- numeric(n)
  yll <- 0
  mid <- head(t, -1) + dt / 2
  for (i in seq_len(nrow(X))) {
    Hk <- p$kf_scale * exp(lk[i]) * t^p$kf_shape
    Hd <- p$death_rate * exp(ld[i]) / p$b * (exp(p$b * t) - 1)
    s0 <- exp(-Hk - Hd)
    mass <- c(0, diff(Hk) * s0[-n])                 # KF in (t[j-1], t[j]], counted at t[j]
    s1 <- exp(-p$hr_after_kf * Hd) * cumsum(mass * exp(p$hr_after_kf * Hd))
    P0 <- P0 + s0
    P1 <- P1 + s1
    if (!is.null(ages)) {
      deaths <- -diff(s0 + s1)
      e <- approx(life_table$age, life_table$life_expectancy, xout = pmin(ages[i] + mid, 110), rule = 2)$y
      yll <- yll + sum(deaths * e)
    }
  }
  o <- data.frame(t = t, p0 = P0 / nrow(X), p1 = P1 / nrow(X))
  if (!is.null(ages)) attr(o, "yll") <- yll / nrow(X)
  o
}
```

`occupancy()` gives, for every month, the probability of being alive without KF (p0) and alive after KF (p1). Life-years are the area under these curves:

$$\text{LY} = \int_0^{35} \big(p_0(t) + p_1(t)\big)\,dt$$

The trick in the inner loop: the probability of being alive after KF at month i adds up every KF that happened in an earlier month j, each surviving from its own month with the post-KF death hazard. That hazard is a constant multiple (hr) of the Gompertz hazard, whose cumulative hazard is H, so

$$p_1(t_i) = e^{-hr\,H(t_i)} \sum_{j \le i} m_j\, e^{hr\,H(t_j)}$$

where m_j is the probability of KF in month j. That is a cumulative sum instead of a double loop.

```r
# Day 42.1: life-years. The trial saw 2-3 years; a lifetime horizon needs the hazards extrapolated.
# Three hazards (KF; death before KF; death after KF), first by arm only, then with age and eGFR,
# averaged over every patient in the trial (standardization).
source("r/econ.R")
tr <- trial_load()
cat(sprintf("Trial: %d patients, %d KF, %d deaths, median follow-up %.2f years\n\n",
            nrow(tr), sum(tr$kf), sum(tr$died), median(tr$t_end)))
km <- survfit(Surv(t_end, died) ~ arm, data = tr)
rm3 <- summary(km, rmean = 3)$table[, "rmean"]
cat(sprintf("Observed: restricted mean survival to 3 years: placebo %.3f, Renavex %.3f (difference %.1f days)\n\n",
            rm3[1], rm3[2], 365.25 * (rm3[2] - rm3[1])))
show <- function(label, res) {
  cat(sprintf("%s\n%-10s%12s%12s%10s\n", label, "", "before KF", "after KF", "total"))
  for (a in rownames(res)) cat(sprintf("%-10s%12.2f%12.2f%10.2f\n", a, res[a, "ly_no_kf"], res[a, "ly_kf"], res[a, "ly"]))
  cat(sprintf("%-10s%+12.2f%+12.2f%+10.2f\n\n", "gain", res[2, 1] - res[1, 1], res[2, 2] - res[1, 2], res[2, 3] - res[1, 3]))
}
by_arm <- lapply(c(placebo = 0, renavex = 1), function(rx) fit_lifetime(tr[tr$rx == rx, ], covariates = character(0)))
res_arm <- do.call(rbind, lapply(by_arm, function(p) summarise_occupancy(occupancy(p, matrix(0, 1, 0)))))
rownames(res_arm) <- c("placebo", "renavex")
show("Model A: each arm on its own, no covariates (life-years over 35 years)", res_arm)
p <- fit_lifetime(tr)
res <- lifetime_outcomes(tr, p, c(no_kf = 0, kf = 0))
show("Model B: both arms, adjusted for age and eGFR, averaged over all 3,000 patients", res)
cat(sprintf("Model B: Renavex KF HR %.3f, death-before-KF HR %.3f; Weibull shape %.3f; death after KF x %.2f\n",
            exp(p$kf_beta[["rx"]]), exp(p$death_beta[["rx"]]), p$kf_shape, p$hr_after_kf))
cat(sprintf("Per 10 years of age: KF HR %.2f, death HR %.2f. Per 10 eGFR points: KF HR %.2f, death HR %.2f\n",
            exp(p$kf_beta[["age10"]]), exp(p$death_beta[["age10"]]), exp(p$kf_beta[["egfr10"]]), exp(p$death_beta[["egfr10"]])))
save_parameters(p, "docs/m5_lifetime_parameters.csv")
```

```text
Trial: 3000 patients, 268 KF, 192 deaths, median follow-up 2.12 years

Observed: restricted mean survival to 3 years: placebo 2.858, Renavex 2.876 (difference 6.8 days)

Model A: each arm on its own, no covariates (life-years over 35 years)
             before KF    after KF     total
placebo           8.49        2.51     11.00
renavex           9.28        2.14     11.41
gain             +0.79       -0.37     +0.42

Model B: both arms, adjusted for age and eGFR, averaged over all 3,000 patients
             before KF    after KF     total
placebo           9.12        3.49     12.61
renavex          10.75        3.16     13.91
gain             +1.63       -0.33     +1.30

Model B: Renavex KF HR 0.724, death-before-KF HR 0.869; Weibull shape 1.134; death after KF x 2.85
Per 10 years of age: KF HR 1.05, death HR 2.23. Per 10 eGFR points: KF HR 0.70, death HR 0.81
```

Model A and Model B fit the same trial data and give very different lifetimes.

- **Model A** fits each arm on its own with no covariates. It gives 11.0 and 11.4 life-years, a gain of 0.42.
- **Model B** adjusts for age and eGFR, fits both arms together, then predicts for all 3,000 patients under each treatment and averages (**standardization**, as with the g-formula on Day 22). It gives 12.6 and 13.9, a gain of 1.30.

Why? The trial population is heterogeneous: death rates more than double with every 10 years of age (HR 2.23). A model with no covariates fits one average hazard to a mix of young and old patients. Over 2 years that is fine. Over 35 years it is badly wrong, because the young patients' long survival is what dominates the tail. 42.5 shows which model is right.

---

## 42.3 QALYs (40 min)

```r
# Day 42.2: QALYs = time x quality. Within the trial: the area under each patient's utility profile.
# Over a lifetime: time in each state (42.1) x the state's utility (Day 17).
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
w <- within_trial(v)
cc <- w[!is.na(w$qaly), ]
cat("Within the trial (2 years, patients with all three questionnaires):\n")
for (a in c("placebo", "renavex"))
  cat(sprintf("  %-8s n %4d  QALYs %.3f\n", a, sum(cc$arm == a), mean(cc$qaly[cc$arm == a])))
cat(sprintf("  gain %.4f QALYs (= %.1f quality-adjusted days)\n\n", diff(tapply(cc$qaly, cc$arm, mean)),
            365.25 * diff(tapply(cc$qaly, cc$arm, mean))))
u <- state_utilities(v)
cat(sprintf("State utilities (all visits): before KF %.3f (%d visits), after KF %.3f (%d visits)\n\n",
            u[["no_kf"]], sum(!is.na(v$utility) & !v$kf_now), u[["kf"]], sum(!is.na(v$utility) & v$kf_now)))
p <- fit_lifetime(tr)
res <- lifetime_outcomes(tr, p, u)
cat(sprintf("Lifetime (35 years, undiscounted)\n%-10s%10s%10s%10s\n", "", "LYs", "QALYs", "QALY/LY"))
for (a in rownames(res)) cat(sprintf("%-10s%10.2f%10.2f%10.3f\n", a, res[a, "ly"], res[a, "qaly"], res[a, "qaly"] / res[a, "ly"]))
d <- res[2, ] - res[1, ]
cat(sprintf("%-10s%+10.2f%+10.2f\n\n", "gain", d[["ly"]], d[["qaly"]]))
cat("Where the QALY gain comes from:\n")
cat(sprintf("  more years before KF:   %+.2f LY x %.3f = %+.3f QALYs\n", d[["ly_no_kf"]], u[["no_kf"]], d[["ly_no_kf"]] * u[["no_kf"]]))
cat(sprintf("  fewer years after KF:   %+.2f LY x %.3f = %+.3f QALYs\n", d[["ly_kf"]], u[["kf"]], d[["ly_kf"]] * u[["kf"]]))
```

```text
Within the trial (2 years, patients with all three questionnaires):
  placebo  n  525  QALYs 1.658
  renavex  n  632  QALYs 1.693
  gain 0.0352 QALYs (= 12.9 quality-adjusted days)

State utilities (all visits): before KF 0.813 (6535 visits), after KF 0.594 (145 visits)

Lifetime (35 years, undiscounted)
                 LYs     QALYs   QALY/LY
placebo        12.61      9.49     0.753
renavex        13.91     10.62     0.763
gain           +1.30     +1.13

Where the QALY gain comes from:
  more years before KF:   +1.63 LY x 0.813 = +1.325 QALYs
  fewer years after KF:   -0.33 LY x 0.594 = -0.196 QALYs
```

**Within the trial**, each patient's QALYs are the area under their utility profile (the trapezoid rule between visits, Day 18). The gain is 0.035 QALYs, about 13 quality-adjusted days over 2 years.

**Over a lifetime**, QALYs are time in each state multiplied by that state's utility:

$$\text{QALY} = u_{\text{no KF}} \cdot \text{LY}_{\text{no KF}} + u_{\text{KF}} \cdot \text{LY}_{\text{KF}}$$

The gain is 1.13 QALYs per patient, 32 times the within-trial gain. The decomposition shows where it comes from. Renavex adds 1.63 years before KF (+1.33 QALYs) and removes 0.33 years after KF (−0.20 QALYs, because those years would have been lived, at a utility of 0.594).

Assuming each state has one utility, whatever the treatment, is the standard state-transition assumption. The treatment works through the states. It is defensible here: the within-trial utility difference between arms is small apart from KF. It is an assumption to state in any report and to test in a scenario analysis.

---

## 42.4 DALYs (35 min)

```r
# Day 42.3: DALYs = years of life lost (YLL) + years lived with disability (YLD). DALYs measure health
# lost against an ideal (the reference life table); QALYs measure health lived. Course values for the
# life table and disability weights (data/reference_life_table.csv, data/disability_weights.csv).
source("r/econ.R")
tr <- trial_load()
lt <- read.csv("data/reference_life_table.csv")
dw <- read.csv("data/disability_weights.csv")
wt <- setNames(dw$disability_weight, dw$state)
cat(sprintf("Reference life expectancy: at birth %.1f, at 66 %.1f, at 80 %.1f years\n",
            lt$life_expectancy[1], lt$life_expectancy[lt$age == 66], lt$life_expectancy[lt$age == 80]))
cat(sprintf("Disability weights: CKD stage 3-4 %.3f, kidney failure on dialysis %.3f\n\n", wt[1], wt[2]))
v <- trial_visits(tr)
u <- state_utilities(v)
p <- fit_lifetime(tr)
res <- lifetime_outcomes(tr, p, u, life_table = lt)
yld <- res[, "ly_no_kf"] * wt[[1]] + res[, "ly_kf"] * wt[[2]]
daly <- res[, "yll"] + yld
cat(sprintf("%-10s%8s%8s%8s%10s%10s\n", "", "YLL", "YLD", "DALYs", "LYs", "QALYs"))
for (a in rownames(res)) cat(sprintf("%-10s%8.2f%8.2f%8.2f%10.2f%10.2f\n", a, res[a, "yll"], yld[a], daly[a], res[a, "ly"], res[a, "qaly"]))
cat(sprintf("%-10s%8.2f%8.2f%8.2f%10.2f%10.2f\n", "change", res[2, "yll"] - res[1, "yll"], yld[2] - yld[1],
            daly[2] - daly[1], res[2, "ly"] - res[1, "ly"], res[2, "qaly"] - res[1, "qaly"]))
cat(sprintf("\nDALYs averted per patient %.2f vs QALYs gained %.2f\n", daly[1] - daly[2], res[2, "qaly"] - res[1, "qaly"]))
e80 <- lt$life_expectancy[lt$age == 80]; e81 <- lt$life_expectancy[lt$age == 81]
cat(sprintf("YLL counts each death against the reference life expectancy at that age: a death delayed from\n"))
cat(sprintf("80 to 81 averts only %.2f years of YLL (%.2f - %.2f), and YLD counts the extra year as partly disabled.\n",
            e80 - e81, e80, e81))
```

```text
Reference life expectancy: at birth 88.1, at 66 24.8, at 80 14.0 years
Disability weights: CKD stage 3-4 0.104, kidney failure on dialysis 0.571

               YLL     YLD   DALYs       LYs     QALYs
placebo      15.64    2.94   18.58     12.61      9.49
renavex      14.73    2.92   17.65     13.91     10.62
change       -0.91   -0.02   -0.93      1.30      1.13

DALYs averted per patient 0.93 vs QALYs gained 1.13
YLL counts each death against the reference life expectancy at that age: a death delayed from
80 to 81 averts only 0.66 years of YLL (14.02 - 13.36), and YLD counts the extra year as partly disabled.
```

Renavex averts 0.93 DALYs per patient while gaining 1.13 QALYs. The two measures disagree for three reasons.

- **YLL is measured against a reference, not against the counterfactual.** Delaying a death from 80 to 81 gains a whole life-year, but it averts only 0.66 years of YLL, because the reference life expectancy at 81 is only 0.66 years shorter than at 80.
- **Disability weights are not 1 − utility.** Before KF, the disability weight is 0.104 while 1 − utility is 0.187. After KF, the disability weight is 0.571 while 1 − utility is 0.406. The DALY scale treats CKD as milder and dialysis as worse than the QALY scale does: the two come from different questions put to different people.
- **More years lived means more YLD.** Renavex adds years with CKD, each carrying a disability weight, so YLD barely falls despite fewer years on dialysis.

The CDA-AMC reference case uses QALYs. You will meet DALYs in global health work, in burden-of-disease reports (Day 20's kind of question) and in WHO-CHOICE.

> **Why it matters at work:** the QALY is the unit of every Canadian HTA submission, and reviewers check where it comes from: which value set, which instrument, how utilities by state were estimated, and whether treatment works only through states. DALYs appear in global health roles, burden-of-disease work and some public health economics. Knowing that the two do not convert one-to-one prevents a common error in literature reviews.
>
> **Where you'll meet this:** CDA-AMC economic reviews (QALYs and life-years both reported); CIHI and PHAC burden-of-disease reports; GBD results; WHO-CHOICE; NICE's QALY-based appraisals

---

## 42.5 Truth check (30 min)

The generator knows when each of the 3,000 trial patients would have had KF and died, with no censoring and no data cut. Those times give the true life-years each arm lives over 35 years. The complete visit data give the true state utilities.

```r
# Day 42 truth check: the generator's event times for the same 3,000 patients, with no censoring, give
# the life-years each arm really lives over 35 years. The state utilities from the complete visits
# (true KF status, no missing questionnaires) give a benchmark for QALYs.
source("r/econ.R")
tr <- trial_load()
truth <- read.csv("data/truth/trial_event_times.csv")
tt <- truth[match(tr$patient_id, truth$patient_id), ]
k <- ifelse(is.na(tt$t_kidney_failure), Inf, tt$t_kidney_failure)
pre <- pmin(k, tt$t_death, HORIZON)
post <- pmax(0, pmin(tt$t_death, HORIZON) - pmin(k, HORIZON))
vt <- trial_visits(tr, file = "data/truth/trial_visits_complete.csv", t_kf = tt$t_kidney_failure, t_death = tt$t_death)
ut <- state_utilities(vt)
u <- state_utilities(trial_visits(tr))
p <- fit_lifetime(tr)
est <- lifetime_outcomes(tr, p, u)
true_ly <- rbind(tapply(pre, tr$arm, mean), tapply(post, tr$arm, mean))
true_q <- ut[["no_kf"]] * true_ly[1, ] + ut[["kf"]] * true_ly[2, ]
cat(sprintf("State utilities: estimated %.3f / %.3f, complete data %.3f / %.3f (before / after KF)\n\n",
            u[1], u[2], ut[1], ut[2]))
cat(sprintf("%-22s%10s%10s%10s%10s%10s\n", "", "placebo", "", "Renavex", "", "gain"))
cat(sprintf("%-22s%10s%10s%10s%10s%10s%10s\n", "", "model", "truth", "model", "truth", "model", "truth"))
row <- function(label, m, t) cat(sprintf("%-22s%10.2f%10.2f%10.2f%10.2f%+10.2f%+10.2f\n", label, m[1], t[1], m[2], t[2],
                                         m[2] - m[1], t[2] - t[1]))
row("LYs before KF", est[, "ly_no_kf"], true_ly[1, ])
row("LYs after KF", est[, "ly_kf"], true_ly[2, ])
row("LYs", est[, "ly"], colSums(true_ly))
row("QALYs", est[, "qaly"], true_q)
```

```text
State utilities: estimated 0.813 / 0.594, complete data 0.795 / 0.516 (before / after KF)

                         placebo             Renavex                gain
                           model     truth     model     truth     model     truth
LYs before KF               9.12      8.43     10.75     10.01     +1.63     +1.58
LYs after KF                3.49      3.76      3.16      3.37     -0.33     -0.38
LYs                        12.61     12.19     13.91     13.38     +1.30     +1.19
QALYs                       9.49      8.64     10.62      9.70     +1.13     +1.06
```

Model B's gain is close: 1.30 life-years against 1.19, and 1.13 QALYs against 1.06. Model A's gain (0.42) was a third of the truth. The remaining errors come from three sources:

- **Time before KF.** Both arms are too long by about 0.7 years: extrapolating 2 years of data to 35 is uncertain, and Day 14 warned that the anchored Gompertz is only as good as its anchor.
- **Time after KF.** It is slightly too short.
- **The KF utility.** The complete data give 0.516, not 0.594. The patients who skipped questionnaires after KF were the sickest (Day 18).

The QALY *gain* is more accurate than either arm's level, because shared errors cancel in the difference. That is common, and it is why HTA reviewers focus on the increments.

---

## 42.6 The average patient (20 min)

**Bug of the day.** To save time, an analyst runs the model once, for a patient with the trial's mean age and mean eGFR.

```r
# Day 42 bug: run the model once for "the average patient" (mean age, mean eGFR) instead of for every
# patient and then averaging. Survival is not linear in age, so the average patient's life expectancy
# is not the average life expectancy.
source("r/econ.R")
tr <- trial_load()
p <- fit_lifetime(tr)
for (rx in 0:1) {
  avg <- summarise_occupancy(occupancy(p, data.frame(rx = rx, age10 = mean(tr$age10), egfr10 = mean(tr$egfr10))))
  all <- summarise_occupancy(occupancy(p, everyone(tr, p, rx)))
  cat(sprintf("%-8s average patient: %5.2f LYs (%.2f after KF)   average of patients: %5.2f LYs (%.2f after KF)\n",
              c("placebo", "renavex")[rx + 1], avg[["ly"]], avg[["ly_kf"]], all[["ly"]], all[["ly_kf"]]))
}
cat("\nHazards rise exponentially with age, so a 56-year-old gains more years than a 76-year-old loses\n")
cat("relative to the 66-year-old 'average patient': the average patient lives shorter than the average\n")
cat("of the patients, and the error is not the same in both arms.\n")
```

```text
placebo  average patient: 12.22 LYs (3.15 after KF)   average of patients: 12.61 LYs (3.49 after KF)
renavex  average patient: 13.58 LYs (2.86 after KF)   average of patients: 13.91 LYs (3.16 after KF)

Hazards rise exponentially with age, so a 56-year-old gains more years than a 76-year-old loses
relative to the 66-year-old 'average patient': the average patient lives shorter than the average
of the patients, and the error is not the same in both arms.
```

The "average patient" lives 12.22 years on placebo, but the average of the patients' lives is 12.61. With a Gompertz hazard, a patient 10 years younger than average gains much more life than a patient 10 years older loses. Life expectancy is a convex function of age, so averaging the inputs first gives the wrong answer (Jensen's inequality). The error is not the same in each arm, so it also biases the increment (1.36 against 1.30 life-years). Cohort models that use mean characteristics have this problem. Day 74's microsimulation and today's standardization avoid it.

---

## 42.7 Mini-project: the outcomes table (40 min)

Build the table Day 43 and the Module 5 capstone will use: life-years by state, QALYs and DALYs, per arm, plus a figure that shows where the life-years come from.

```r
# Day 42 mini-project: one outcomes table per arm (LYs, QALYs, DALYs) and the state-occupancy figure,
# saved for Day 43 and the Module 5 capstone.
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
tr <- trial_load()
u <- state_utilities(trial_visits(tr))
lt <- read.csv("data/reference_life_table.csv")
dw <- read.csv("data/disability_weights.csv")
p <- fit_lifetime(tr)
res <- lifetime_outcomes(tr, p, u, life_table = lt)
yld <- res[, "ly_no_kf"] * dw$disability_weight[1] + res[, "ly_kf"] * dw$disability_weight[2]
tab <- data.frame(arm = rownames(res), ly_no_kf = res[, "ly_no_kf"], ly_kf = res[, "ly_kf"], ly = res[, "ly"],
                  qaly = res[, "qaly"], yll = res[, "yll"], yld = yld, daly = res[, "yll"] + yld)
tab[, -1] <- round(tab[, -1], 6)
write.csv(tab, "docs/m5_outcomes.csv", row.names = FALSE)
print(cbind(tab[1], round(tab[-1], 2)), row.names = FALSE)
curves <- do.call(rbind, lapply(c(placebo = 0, renavex = 1), function(rx) {
  o <- occupancy(p, everyone(tr, p, rx))
  arm <- c("Placebo", "Renavex")[rx + 1]
  rbind(data.frame(arm = arm, t = o$t, state = "alive, no kidney failure", p = o$p0),
        data.frame(arm = arm, t = o$t, state = "alive after kidney failure", p = o$p1),
        data.frame(arm = arm, t = o$t, state = "dead", p = 1 - o$p0 - o$p1))
}))
curves$state <- factor(curves$state, levels = c("dead", "alive after kidney failure", "alive, no kidney failure"))
g <- ggplot(curves, aes(t, p, fill = state)) + geom_area() + facet_wrap(~arm) +
  scale_fill_manual(values = c("dead" = "#d9dde6", "alive after kidney failure" = "#f5a524",
                               "alive, no kidney failure" = "#4f9cf9")) +
  labs(x = "Years after randomization", y = "Share of patients", fill = NULL,
       title = "Where the patients are: life-years are the area under each band") +
  theme_minimal(base_size = 12) + theme(legend.position = "top")
ggsave("figures/day42_state_occupancy.png", g, width = 9, height = 4.5, dpi = 110)
cat("\nSaved docs/m5_outcomes.csv and figures/day42_state_occupancy.png\n")
```

```text
     arm ly_no_kf ly_kf    ly  qaly   yll  yld  daly
 placebo     9.12  3.49 12.61  9.49 15.64 2.94 18.58
 renavex    10.75  3.16 13.91 10.62 14.73 2.92 17.65

Saved docs/m5_outcomes.csv and figures/day42_state_occupancy.png
```

![State occupancy over 35 years: alive without kidney failure, alive after it, dead](figures/day42_state_occupancy.png)

The life-years are the coloured areas. Renavex widens the blue band (more years without KF) and narrows the orange one (fewer years on dialysis).

**Try it (15 min).** How much of the QALY gain would a 2-, 5-, 10- or 20-year horizon capture?

<details><summary>Solution</summary>

```r
# Day 42 exercise: how the gain depends on the time horizon.
source("r/econ.R")
tr <- trial_load()
u <- state_utilities(trial_visits(tr))
p <- fit_lifetime(tr)
cat(sprintf("%-10s%12s%14s\n", "horizon", "LYs gained", "QALYs gained"))
for (h in c(2, 5, 10, 20, 35)) {
  r <- lifetime_outcomes(tr, p, u, horizon = h)
  cat(sprintf("%-10s%12.3f%14.3f\n", paste(h, "years"), r[2, "ly"] - r[1, "ly"], r[2, "qaly"] - r[1, "qaly"]))
}
```

```text
horizon     LYs gained  QALYs gained
2 years          0.008         0.012
5 years          0.061         0.076
10 years         0.273         0.288
20 years         0.886         0.807
35 years         1.299         1.129
```

A 10-year horizon captures only a quarter of the 35-year QALY gain (0.29 of 1.13), and a 2-year horizon about 1%. When a treatment changes mortality or delays a costly state, the CDA-AMC reference case asks for a horizon long enough to capture all relevant differences, usually a lifetime. Short horizons understate benefits that come late.

</details>

---

## 42.8 Check it in Python (15 min)

The R model saved its parameters to `docs/m5_lifetime_parameters.csv`. Python recomputes the occupancy and the years of life lost from them with vectorized NumPy code:

```python
"""Day 42: recompute the lifetime life-years and years of life lost in Python from the parameters the R
model saved (docs/m5_lifetime_parameters.csv). Same arithmetic, independent code."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.econ import area, occupancy  # noqa: E402

v = pd.read_csv("docs/m5_lifetime_parameters.csv").set_index("parameter").value
cov = ["rx", "age10", "egfr10"]
p = {"kf_shape": v.kf_shape, "kf_scale": v.kf_scale, "kf_beta": [v[f"kf_{c}"] for c in cov],
     "death_rate": v.death_rate, "death_beta": [v[f"death_{c}"] for c in cov], "hr_after_kf": v.hr_after_kf, "b": v.b}
tr = pd.read_csv("data/renavex_trial.csv")
lt = pd.read_csv("data/reference_life_table.csv")
print(f"{'arm':<10}{'LYs no KF':>10}{'LYs KF':>8}{'LYs':>8}{'YLL':>8}")
for rx, arm in enumerate(("placebo", "renavex")):
    X = np.column_stack([np.full(len(tr), rx), (tr.age - 66) / 10, (tr.egfr - 40) / 10])
    t, p0, p1, yll = occupancy(p, X, ages=tr.age.to_numpy(), life_table=lt)
    print(f"{arm:<10}{area(t, p0):>10.2f}{area(t, p1):>8.2f}{area(t, p0 + p1):>8.2f}{yll:>8.2f}")
```

```text
arm        LYs no KF  LYs KF     LYs     YLL
placebo         9.12    3.49   12.61   15.64
renavex        10.75    3.16   13.91   14.73
```

### 42.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 42: life-years, QALYs and DALYs over a lifetime"
```

### Day 42 checklist

- [ ] I can define life-years, QALYs and DALYs and say what each weight measures
- [ ] I compute life-years as the area under state-occupancy curves
- [ ] I extrapolate with covariates and average over patients, never model the average patient
- [ ] I decompose a QALY gain into time gained and time lost in each state
- [ ] I know DALYs averted and QALYs gained differ, and why

## Bloc français (30 min)

**Thème : mesurer la santé.**

> L'année de vie ajustée par la qualité (AVAQ) combine la durée de vie et la qualité de vie : une année en parfaite santé vaut 1, le décès vaut 0. Les années de vie corrigées de l'incapacité (AVCI) mesurent au contraire la santé perdue : années de vie perdues à cause d'un décès prématuré, plus années vécues avec une incapacité. Pour un médicament qui retarde l'insuffisance rénale, l'essai de deux ans ne suffit pas : il faut extrapoler sur toute la vie.

| Français | English |
|---|---|
| l'année de vie | the life-year |
| l'année de vie ajustée par la qualité (AVAQ) | the quality-adjusted life-year (QALY) |
| les années de vie corrigées de l'incapacité (AVCI) | disability-adjusted life-years (DALYs) |
| l'utilité (la valeur d'utilité) | the utility (value) |
| le coefficient d'incapacité | the disability weight |
| les années de vie perdues | years of life lost |
| l'horizon temporel | the time horizon |
| l'extrapolation | extrapolation |
| l'état de santé | the health state |
| l'insuffisance rénale terminale | kidney failure (end-stage kidney disease) |
| la dialyse | dialysis |
| l'espérance de vie | life expectancy |

**Exercices**

1. Translate: "Renavex gains 1.13 QALYs per patient over 35 years."
2. Translate: « Le patient moyen ne représente pas la moyenne des patients. »
3. Explain in two French sentences why a 10-year horizon understates the benefit of Renavex.

<details><summary>Réponses</summary>

1. *Renavex procure un gain de 1,13 AVAQ par patient sur 35 ans.*
2. "The average patient does not represent the average of the patients."
3. Example: *La plupart des insuffisances rénales évitées surviennent après dix ans. Un horizon de dix ans n'en capte qu'une petite partie, alors qu'un horizon à vie capte tout le bénéfice.*

</details>

# DAY 43 — ICERs and the Cost-Effectiveness Plane

Day 42 gave lifetime QALYs. Today adds lifetime costs and puts the two together:

- the incremental cost-effectiveness ratio, **ICER = Δcost / ΔQALYs**, the headline number of every HTA report;
- the **cost-effectiveness plane**, where each comparison is a point and its quadrant matters as much as its slope.

You will cost each health state from the trial's cost records, compute the lifetime and within-trial ICERs, and see why they differ by a factor of seven. You will also learn why ICERs must never be averaged or read without their signs.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 43.1 What a year in each state costs |
| 0:40 – 1:20 | 43.2 Increments and the ICER |
| 1:20 – 1:35 | Break |
| 1:35 – 2:15 | 43.3 The cost-effectiveness plane |
| 2:15 – 2:45 | 43.4 Truth check |
| 2:45 – 3:00 | Break |
| 3:00 – 3:25 | 43.5 Negative ICERs and averaged ratios |
| 3:25 – 3:50 | 43.6 Price and the ICER |
| 3:50 – 4:35 | 43.7 Mini-project: the results table |
| 4:35 – 4:50 | 43.8 Check it in Python |
| 4:50 – 5:00 | 43.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 43.1 What a year in each state costs (40 min)

Each 12-month cost record covers a year in which a patient spent some fraction of the time on dialysis. A regression separates the parts:

  cost_12m = base + renavex × (on Renavex) + dialysis × (years on dialysis in those 12 months)

```r
# ---------------------------------------------------------------- costs (Day 43)
# Annual cost by state from the trial's 12-month cost records: cost_12m = base + renavex x on drug +
# dialysis x (years on dialysis in those 12 months). Complete cost records only.
state_costs <- function(v) {
  f <- lm(cost_12m ~ rx + dialysis_years, data = v[v$visit_month > 0 & !is.na(v$cost_12m), ])
  c(base = coef(f)[["(Intercept)"]], renavex = coef(f)[["rx"]], dialysis = coef(f)[["dialysis_years"]], n = nobs(f))
}

# Lifetime costs per arm from life-years: base cost every year alive, Renavex's extra cost every year alive
# on the drug (patients stay on it, as in the trial), dialysis cost every year after KF.
add_costs <- function(res, costs) {
  rx <- c(0, 1)
  cbind(res, cost = costs[["base"]] * res[, "ly"] + costs[["renavex"]] * res[, "ly"] * rx + costs[["dialysis"]] * res[, "ly_kf"])
}
```

```r
# Day 43.1: what a year in each state costs. One regression on the trial's 12-month cost records.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
k <- state_costs(v)
cat(sprintf("Cost records used: %d of %d follow-up visits (%d missing)\n\n", k[["n"]], sum(v$visit_month > 0),
            sum(v$visit_month > 0 & is.na(v$cost_12m))))
cat(sprintf("Annual cost alive without KF (placebo):    $%s\n", dollars(k[["base"]])))
cat(sprintf("Extra per year on Renavex:                 $%s  (drug $2,400 at the course price, less care avoided)\n", dollars(k[["renavex"]])))
cat(sprintf("Extra per year on dialysis:                $%s\n", dollars(k[["dialysis"]])))
write.csv(data.frame(item = c("base", "renavex", "dialysis"), annual_cost = round(k[1:3], 2)),
          "docs/m5_state_costs.csv", row.names = FALSE)
```

```text
Cost records used: 4139 of 4555 follow-up visits (416 missing)

Annual cost alive without KF (placebo):    $3,525
Extra per year on Renavex:                 $1,996  (drug $2,400 at the course price, less care avoided)
Extra per year on dialysis:                $63,207
```

- **A year without KF** costs $3,525.
- **Renavex adds $1,996 a year.** The drug costs $2,400 at the course price, and patients on it use slightly less other care.
- **A year on dialysis adds $63,207.** That dwarfs everything else and is why delaying kidney failure can pay for much of a drug's cost.

Costing is Days 51–52. This is the "bottom-up from trial records" version. A real submission would also use provincial unit costs (Ontario case costing, the RAMQ fee schedule, CIHI's cost per weighted case from Day 7).

---

## 43.2 Increments and the ICER (40 min)

```r
# Day 43.2: increments and the ICER, within the trial and over a lifetime (undiscounted until Day 46).
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
w <- within_trial(v)
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
d2 <- increments(cc$cost, cc$qaly, cc$arm)
res <- add_costs(lifetime_outcomes(tr, fit_lifetime(tr), state_utilities(v)), state_costs(v))
d <- res[2, ] - res[1, ]
cat("Lifetime (35 years, undiscounted)\n")
cat(sprintf("%-10s%12s%10s%10s\n", "", "cost", "QALYs", "LYs"))
for (a in rownames(res)) cat(sprintf("%-10s%12s%10.3f%10.2f\n", a, dollars(res[a, "cost"]), res[a, "qaly"], res[a, "ly"]))
cat(sprintf("%-10s%12s%10.3f%10.2f\n\n", "increment", dollars(d[["cost"]]), d[["qaly"]], d[["ly"]]))
cat(sprintf("ICER = %s / %.3f = $%s per QALY gained  ($%s per life-year gained)\n", dollars(d[["cost"]]), d[["qaly"]],
            dollars(icer(d[["cost"]], d[["qaly"]])), dollars(icer(d[["cost"]], d[["ly"]]))))
cat(sprintf("Quadrant: %s\n\n", quadrant(d[["cost"]], d[["qaly"]])))
cat("Where the incremental cost comes from:\n")
k <- state_costs(v)
cat(sprintf("  Renavex's extra cost, %.2f years on the drug:     %12s\n", res[2, "ly"], dollars(k[["renavex"]] * res[2, "ly"])))
cat(sprintf("  base care in the %.2f extra years alive:          %12s\n", d[["ly"]], dollars(k[["base"]] * d[["ly"]])))
cat(sprintf("  dialysis avoided (%.2f fewer years on dialysis):   %12s\n", -d[["ly_kf"]], dollars(k[["dialysis"]] * d[["ly_kf"]])))
cat(sprintf("\nWithin the trial (2 years, complete cases): %s / %.4f = $%s per QALY gained\n", dollars(d2[1]), d2[2],
            dollars(icer(d2[1], d2[2]))))
```

```text
Lifetime (35 years, undiscounted)
                  cost     QALYs       LYs
placebo        265,220     9.493     12.61
renavex        276,693    10.622     13.91
increment       11,474     1.129      1.30

ICER = 11,474 / 1.129 = $10,163 per QALY gained  ($8,834 per life-year gained)
Quadrant: NE: more health, more cost (trade-off)

Where the incremental cost comes from:
  Renavex's extra cost, 13.91 years on the drug:           27,775
  base care in the 1.30 extra years alive:                 4,579
  dialysis avoided (0.33 fewer years on dialysis):        -20,880

Within the trial (2 years, complete cases): 2,923 / 0.0386 = $75,802 per QALY gained
```

Over a lifetime, Renavex costs $11,474 more per patient and gains 1.129 QALYs: **$10,163 per QALY gained** (undiscounted). The cost increment is the sum of three parts:

- the drug and its care: +$27,775 over 13.9 years;
- ordinary care in the extra years of life: +$4,579;
- dialysis avoided: −$20,880.

Reports usually show this kind of breakdown, because it shows which inputs drive the result.

Within the trial the ICER is $75,802, more than seven times higher. Over 2 years the patient pays for the drug but has barely begun to avoid dialysis. The time horizon is a choice that can change a decision, which is why the CDA-AMC guidelines fix it in the reference case (Day 47).

Two cautions before anyone quotes $10,163:

- **Undiscounted.** The CDA-AMC reference case discounts costs and QALYs at 1.5% a year (Day 46). Discounting shrinks both increments, by different amounts; Day 46 shows which way it moves this ICER.
- **One point.** It hides uncertainty (43.3, Days 72–73).

> **Why it matters at work:** the ICER is the number in the headline of every CDA-AMC and INESSS economic review, and in every pCPA negotiation brief. Analysts are expected to explain it in pieces: incremental costs by category, incremental QALYs by state, and the drivers. "The ICER is $X" is never enough without the increments behind it.
>
> **Where you'll meet this:** CDA-AMC Reimbursement Review reports (sponsor's vs CDA-AMC's base case); INESSS *avis* (ratio coût-utilité différentiel); manufacturers' submission dossiers; consulting market-access models

---

## 43.3 The cost-effectiveness plane (40 min)

Plot incremental QALYs on the x-axis and incremental cost on the y-axis. A comparison is a point. The ICER is the slope of the line from the origin to that point, and a threshold is a line through the origin with slope k.

| Quadrant | Δ QALYs | Δ cost | Meaning | Decision |
|---|---|---|---|---|
| **NE** | + | + | more health, more cost | adopt if ICER < k |
| **SE** | + | − | more health, less cost: **dominant** | adopt |
| **NW** | − | + | less health, more cost: **dominated** | reject |
| **SW** | − | − | less health, less cost | adopt if ICER > k (the savings buy more health elsewhere) |

The bootstrap resamples patients within each arm 1,000 times. The cloud of increments shows how uncertain the point is. Days 53–54 do this properly with missing data.

```r
# Day 43.3: the cost-effectiveness plane. One point is the estimate; 1,000 bootstrap resamples of the
# within-trial patients show its uncertainty (Day 54 does this properly).
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
tr <- trial_load()
v <- trial_visits(tr)
w <- within_trial(v)
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
set.seed(2026)
boot <- t(replicate(1000, {
  i <- unlist(lapply(split(seq_len(nrow(cc)), cc$arm), function(ix) sample(ix, replace = TRUE)))   # resample within arm
  increments(cc$cost[i], cc$qaly[i], cc$arm[i])
}))
boot <- as.data.frame(boot)
q <- table(factor(substr(quadrant(boot$d_cost, boot$d_effect), 1, 2), levels = c("NE", "SE", "SW", "NW")))
cat("Within-trial bootstrap: share of resamples in each quadrant\n")
print(round(prop.table(q), 3))
cat(sprintf("Share with net monetary benefit > 0 at $50,000 per QALY: %.3f;  at $100,000: %.3f\n",
            mean(nmb(boot$d_cost, boot$d_effect, 5e4) > 0), mean(nmb(boot$d_cost, boot$d_effect, 1e5) > 0)))
est <- increments(cc$cost, cc$qaly, cc$arm)
g <- ggplot(boot, aes(d_effect, d_cost)) +
  geom_hline(yintercept = 0, colour = "grey50") + geom_vline(xintercept = 0, colour = "grey50") +
  geom_point(alpha = 0.25, size = 1, colour = "#4f9cf9") +
  geom_abline(slope = 50000, intercept = 0, linetype = "dashed") +
  annotate("point", x = est[2], y = est[1], size = 3, colour = "#e5484d") +
  annotate("text", x = 0.095, y = 50000 * 0.095, label = "$50,000 per QALY", hjust = 1, vjust = -0.5, size = 3.5) +
  annotate("text", x = c(0.1, 0.1, -0.015, -0.03), y = c(7000, -1850, -1850, 7000), size = 3.5, hjust = c(1, 1, 0.5, 0),
           label = c("NE: more health, more cost", "SE: dominant", "SW", "NW: dominated")) +
  coord_cartesian(xlim = c(-0.03, 0.1), ylim = c(-2000, 7500)) +
  labs(x = "Incremental QALYs (Renavex - placebo, 2 years)", y = "Incremental cost ($)",
       title = "The cost-effectiveness plane: within-trial estimate (red) and 1,000 bootstrap resamples") +
  theme_minimal(base_size = 12)
ggsave("figures/day43_ce_plane.png", g, width = 8.5, height = 5.5, dpi = 110)
```

```text
Within-trial bootstrap: share of resamples in each quadrant

   NE    SE    SW    NW 
0.988 0.007 0.000 0.005 
Share with net monetary benefit > 0 at $50,000 per QALY: 0.251;  at $100,000: 0.675
```

![Within-trial cost-effectiveness plane with bootstrap resamples and a $50,000 per QALY line](figures/day43_ce_plane.png)

Almost the whole cloud (98.8%) sits in the NE quadrant. Renavex almost certainly costs more and gains more over two years. Whether it is cost-effective depends on k. A quarter of the cloud lies below the $50,000 line and two-thirds below $100,000. Those shares are the first two points of a **cost-effectiveness acceptability curve** (Day 54).

---

## 43.4 Truth check (30 min)

```r
# Day 43 truth check: the lifetime ICER the generator implies for these 3,000 patients - true event
# times, complete-data state utilities and complete-data state costs (true dialysis time, no missing).
source("r/econ.R")
tr <- trial_load()
truth <- read.csv("data/truth/trial_event_times.csv")
tt <- truth[match(tr$patient_id, truth$patient_id), ]
k <- ifelse(is.na(tt$t_kidney_failure), Inf, tt$t_kidney_failure)
pre <- pmin(k, tt$t_death, HORIZON)
post <- pmax(0, pmin(tt$t_death, HORIZON) - pmin(k, HORIZON))
vt <- trial_visits(tr, file = "data/truth/trial_visits_complete.csv", t_kf = tt$t_kidney_failure, t_death = tt$t_death)
ut <- state_utilities(vt)
kt <- state_costs(vt)
true_res <- cbind(ly_no_kf = tapply(pre, tr$arm, mean), ly_kf = tapply(post, tr$arm, mean))
true_res <- cbind(true_res, ly = true_res[, 1] + true_res[, 2], qaly = ut[["no_kf"]] * true_res[, 1] + ut[["kf"]] * true_res[, 2])
true_res <- add_costs(true_res, kt)
v <- trial_visits(tr)
est <- add_costs(lifetime_outcomes(tr, fit_lifetime(tr), state_utilities(v)), state_costs(v))
k_est <- state_costs(v)
cat(sprintf("State costs ($/year):  base %s vs %s;  Renavex extra %s vs %s;  dialysis %s vs %s (estimate vs truth)\n\n",
            dollars(k_est[1]), dollars(kt[1]), dollars(k_est[2]), dollars(kt[2]), dollars(k_est[3]), dollars(kt[3])))
de <- est[2, ] - est[1, ]
dt <- true_res[2, ] - true_res[1, ]
cat(sprintf("%-22s%14s%14s\n", "lifetime, 35 years", "model", "truth"))
cat(sprintf("%-22s%14s%14s\n", "incremental cost", dollars(de[["cost"]]), dollars(dt[["cost"]])))
cat(sprintf("%-22s%14.3f%14.3f\n", "incremental QALYs", de[["qaly"]], dt[["qaly"]]))
cat(sprintf("%-22s%14s%14s\n", "ICER ($/QALY)", dollars(icer(de[["cost"]], de[["qaly"]])), dollars(icer(dt[["cost"]], dt[["qaly"]]))))
```

```text
State costs ($/year):  base 3,525 vs 3,581;  Renavex extra 1,996 vs 2,089;  dialysis 63,207 vs 63,304 (estimate vs truth)

lifetime, 35 years             model         truth
incremental cost              11,474         7,922
incremental QALYs              1.129         1.056
ICER ($/QALY)                 10,163         7,505
```

The state costs are close to the truth (within $100 a year). The true lifetime ICER is $7,505 per QALY against the model's $10,163. Most of the gap is in costs: the model's extra 0.5 life-years on Renavex (Day 42.5) mean extra years of drug cost. Both answers lie deep in the NE quadrant, far below any threshold Canadian committees discuss, so the decision would be the same. The error still matters for a price negotiation (43.6).

---

## 43.5 Negative ICERs and averaged ratios (25 min)

**Bug of the day.** A summary script reports the mean of the bootstrap ICERs and counts "ICER < $50,000" as cost-effective.

```r
quadrant <- function(d_cost, d_effect) {
  ifelse(d_effect >= 0 & d_cost <= 0, "SE: dominant (more health, less cost)",
  ifelse(d_effect <= 0 & d_cost >= 0, "NW: dominated (less health, more cost)",
  ifelse(d_effect > 0, "NE: more health, more cost (trade-off)", "SW: less health, less cost (trade-off)")))
}

# The decision with an ICER depends on the quadrant: in the NE, adopt if ICER < k; in the SW, adopt if
# ICER > k (the savings buy more health elsewhere than is lost here).
adopt <- function(d_cost, d_effect, k) d_effect * k - d_cost > 0
```

```r
# Day 43 bug: treating ICERs like ordinary numbers - averaging them, and reading "ICER below the
# threshold" as "cost-effective". A negative ICER can mean dominant (SE) or dominated (NW).
source("r/econ.R")
tr <- trial_load()
w <- within_trial(trial_visits(tr))
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
set.seed(2026)
boot <- as.data.frame(t(replicate(1000, {
  i <- unlist(lapply(split(seq_len(nrow(cc)), cc$arm), function(ix) sample(ix, replace = TRUE)))
  increments(cc$cost[i], cc$qaly[i], cc$arm[i])
})))
r <- icer(boot$d_cost, boot$d_effect)
cat(sprintf("Mean of the 1,000 bootstrap ICERs:  $%s   (range %s to %s)\n", dollars(mean(r)), dollars(min(r)), dollars(max(r))))
cat(sprintf("ICER of the mean increments:        $%s\n\n", dollars(icer(mean(boot$d_cost), mean(boot$d_effect)))))
neg <- boot[r < 0, ]
cat(sprintf("Resamples with a negative ICER: %d\n", nrow(neg)))
print(table(substr(quadrant(neg$d_cost, neg$d_effect), 1, 2)))
naive <- r < 50000
right <- adopt(boot$d_cost, boot$d_effect, 50000)
cat(sprintf("\n'ICER < $50,000' says cost-effective in %.1f%% of resamples; net benefit > 0 in %.1f%%.\n",
            100 * mean(naive), 100 * mean(right)))
cat(sprintf("The difference: %d resamples where Renavex costs more AND gives less health (NW), counted as good value.\n",
            sum(naive & !right)))
cat("\nA ratio throws away the signs of its parts. Report the increments, name the quadrant, and decide with\n")
cat("net benefit (Day 45); summarise uncertainty with the plane and the acceptability curve (Day 54).\n")
```

```text
Mean of the 1,000 bootstrap ICERs:  $87,241   (range -11,110,998 to 2,464,570)
ICER of the mean increments:        $75,215

Resamples with a negative ICER: 12

NW SE 
 5  7 

'ICER < $50,000' says cost-effective in 25.6% of resamples; net benefit > 0 in 25.1%.
The difference: 5 resamples where Renavex costs more AND gives less health (NW), counted as good value.

A ratio throws away the signs of its parts. Report the increments, name the quadrant, and decide with
net benefit (Day 45); summarise uncertainty with the plane and the acceptability curve (Day 54).
```

Two errors:

1. **Averaging ratios.** When ΔQALYs is close to zero, the ICER explodes (from −11 million to +2.5 million here), so the mean of ICERs is meaningless. The ICER of a set of draws is the ratio of the mean increments.
2. **Ignoring the sign.** A negative ICER can be dominant (SE: more health, less cost) or dominated (NW: less health, more cost). "ICER < $50,000" calls both cost-effective. Here it counts 5 dominated resamples as good value. With a cheaper or less effective drug, the error can decide the answer.

The fix is to report both increments and the quadrant, and to decide with **net monetary benefit** (NMB = k × ΔQALY − Δcost > 0, Day 45). NMB has no denominator, so it never explodes and keeps its sign. The `adopt()` function uses it.

---

## 43.6 Price and the ICER (25 min)

**Try it (25 min).** The manufacturer's price is not fixed: pCPA negotiates it. Compute the lifetime ICER at annual prices from $600 to $7,200, and the price at which the ICER reaches $50,000 and $100,000 per QALY.

<details><summary>Solution</summary>

```r
# Day 43 exercise: the ICER at different Renavex prices, and the price at which it reaches a threshold.
# The course price is $2,400 a year; a price change moves the cost of every year on the drug.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
res <- lifetime_outcomes(tr, fit_lifetime(tr), state_utilities(v))
k <- state_costs(v)
d_q <- res[2, "qaly"] - res[1, "qaly"]
cat(sprintf("%-14s%14s%16s\n", "annual price", "ICER ($/QALY)", "quadrant"))
for (price in c(600, 1200, 2400, 4800, 7200)) {
  kp <- k
  kp[["renavex"]] <- k[["renavex"]] - 2400 + price
  r <- add_costs(res, kp)
  d_c <- r[2, "cost"] - r[1, "cost"]
  cat(sprintf("%-14s%14s%16s\n", paste0("$", dollars(price)), dollars(icer(d_c, d_q)), substr(quadrant(d_c, d_q), 1, 2)))
}
base <- add_costs(res, k)
d_c <- base[2, "cost"] - base[1, "cost"]
for (thr in c(50000, 100000))
  cat(sprintf("Price at which the ICER reaches $%s per QALY: $%s a year\n", dollars(thr),
              dollars(2400 + (thr * d_q - d_c) / res[2, "ly"])))
```

```text
annual price   ICER ($/QALY)        quadrant
$600                 -12,019              SE
$1,200                -4,625              SE
$2,400                10,163              NE
$4,800                39,740              NE
$7,200                69,317              NE
Price at which the ICER reaches $50,000 per QALY: $5,633 a year
Price at which the ICER reaches $100,000 per QALY: $9,690 a year
```

Every extra dollar of annual price adds about $13.91 to the incremental cost (one dollar for each year on the drug). The ICER therefore rises linearly with price. At $1,200 a year or less, Renavex is **dominant**: the dialysis savings exceed the drug's cost. Its ICER is negative, and it is the best possible result, not a meaningless one. The **threshold price** is the price at which the ICER equals k: $5,633 a year at $50,000 per QALY. CDA-AMC reports the same idea as "the price reduction needed". Day 71 computes it formally, with uncertainty.

</details>

---

## 43.7 Mini-project: the results table (45 min)

Write the base-case results table in the layout HTA reports use, for the within-trial and lifetime analyses. Save it as `docs/m5_base_case.csv` for the capstone.

```r
# Day 43 mini-project: the base-case results table, the way an HTA report presents it.
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
w <- within_trial(v)
cc <- w[!is.na(w$qaly) & !is.na(w$cost), ]
life <- add_costs(lifetime_outcomes(tr, fit_lifetime(tr), state_utilities(v)), state_costs(v))
rows <- rbind(
  data.frame(analysis = "within trial (2 years, complete cases)", arm = c("placebo", "renavex"),
             cost = tapply(cc$cost, cc$arm, mean), qaly = tapply(cc$qaly, cc$arm, mean)),
  data.frame(analysis = "lifetime (35 years, undiscounted)", arm = c("placebo", "renavex"),
             cost = life[, "cost"], qaly = life[, "qaly"]))
out <- do.call(rbind, lapply(split(rows, rows$analysis), function(r) {
  dc <- diff(r$cost); dq <- diff(r$qaly)
  data.frame(analysis = r$analysis[1], cost_placebo = round(r$cost[1]), cost_renavex = round(r$cost[2]),
             qaly_placebo = round(r$qaly[1], 4), qaly_renavex = round(r$qaly[2], 4), d_cost = round(dc),
             d_qaly = round(dq, 4), icer = round(icer(dc, dq)), nmb_50k = round(nmb(dc, dq, 5e4)),
             quadrant = substr(quadrant(dc, dq), 1, 2))
}))
out <- out[order(-grepl("within", out$analysis)), ]
write.csv(out, "docs/m5_base_case.csv", row.names = FALSE)
cat("Table. Base-case results, Renavex vs placebo (course scenario, invented data)\n\n")
cat(sprintf("%-40s%10s%10s%10s%10s%12s%12s\n", "", "cost", "QALYs", "inc. cost", "inc. QALY", "ICER", "NMB $50k"))
for (i in seq_len(nrow(out))) {
  o <- out[i, ]
  cat(sprintf("%-40s\n%-40s%10s%10.3f\n%-40s%10s%10.3f%10s%10.3f%12s%12s\n", o$analysis, "  placebo", dollars(o$cost_placebo),
              o$qaly_placebo, "  Renavex", dollars(o$cost_renavex), o$qaly_renavex, dollars(o$d_cost), o$d_qaly,
              dollars(o$icer), dollars(o$nmb_50k)))
}
cat("\nICER = incremental cost per QALY gained; NMB = net monetary benefit at $50,000 per QALY.\n")
cat("Saved docs/m5_base_case.csv\n")
```

```text
Table. Base-case results, Renavex vs placebo (course scenario, invented data)

                                              cost     QALYs inc. cost inc. QALY        ICER    NMB $50k
within trial (2 years, complete cases)  
  placebo                                    9,740     1.668
  Renavex                                   12,663     1.706     2,923     0.039      75,802        -995
lifetime (35 years, undiscounted)       
  placebo                                  265,220     9.493
  Renavex                                  276,693    10.622    11,474     1.129      10,163      44,973

ICER = incremental cost per QALY gained; NMB = net monetary benefit at $50,000 per QALY.
Saved docs/m5_base_case.csv
```

A results table reports:

- costs and QALYs for each option, then the increments;
- the ICER, and the quadrant whenever the ICER is negative;
- net monetary benefit at a stated threshold.

Days 47–48 add the CDA-AMC reference-case requirements (discounting, a probabilistic base case, sequential ICERs when there are more than two options) and the reporting checklist.

---

## 43.8 Check it in Python (15 min)

```python
"""Day 43: recompute the lifetime ICER and the threshold price in Python from the saved outcomes
(docs/m5_outcomes.csv, Day 42) and state costs (docs/m5_state_costs.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.econ import icer, lifetime, nmb, quadrant  # noqa: E402

o = pd.read_csv("docs/m5_outcomes.csv").set_index("arm")
k = pd.read_csv("docs/m5_state_costs.csv").set_index("item").annual_cost
# costs from life-years in each state (QALYs already include the utilities)
cost = {arm: k["base"] * o.ly[arm] + k["renavex"] * o.ly[arm] * (arm == "renavex") + k["dialysis"] * o.ly_kf[arm]
        for arm in o.index}
dc, dq = cost["renavex"] - cost["placebo"], o.qaly["renavex"] - o.qaly["placebo"]
print(f"lifetime costs: placebo {cost['placebo']:,.0f}, Renavex {cost['renavex']:,.0f}")
print(f"increments: cost {dc:,.0f}, QALYs {dq:.3f}; ICER ${icer(dc, dq):,.0f} per QALY; quadrant {quadrant(dc, dq)}; "
      f"NMB at $50,000 {nmb(dc, dq, 50_000):,.0f}")
print(f"price at $50,000 per QALY: ${2400 + (50_000 * dq - dc) / o.ly['renavex']:,.0f} a year")
```

```text
lifetime costs: placebo 265,220, Renavex 276,693
increments: cost 11,474, QALYs 1.129; ICER $10,163 per QALY; quadrant NE; NMB at $50,000 44,973
price at $50,000 per QALY: $5,633 a year
```

### 43.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 43: state costs, ICERs and the cost-effectiveness plane"
```

### Day 43 checklist

- [ ] I estimate the annual cost of each health state and explain each component
- [ ] I compute increments, then the ICER, and break the incremental cost into its drivers
- [ ] I name the quadrant of every comparison and never read a negative ICER without it
- [ ] I never average ICERs; I decide with net benefit
- [ ] I can compute the price at which a drug reaches a given threshold

## Bloc français (30 min)

**Thème : le ratio coût-efficacité différentiel.**

> Sur toute la vie, Renavex coûte 11 474 $ de plus par patient et procure 1,13 AVAQ de plus. Le ratio coût-utilité différentiel (RCUD) est donc d'environ 10 000 $ par AVAQ gagnée, avant actualisation. Sur deux ans seulement, le ratio dépasse 75 000 $, car les économies liées à la dialyse évitée surviennent plus tard. Un ratio négatif peut signifier que le médicament est dominant ou qu'il est dominé : il faut toujours préciser le quadrant.

| Français | English |
|---|---|
| le ratio coût-efficacité différentiel (RCED) | the incremental cost-effectiveness ratio (ICER) |
| le ratio coût-utilité différentiel (RCUD) | the incremental cost-utility ratio (cost per QALY) |
| le plan coût-efficacité | the cost-effectiveness plane |
| dominant / dominé | dominant / dominated |
| le bénéfice monétaire net | net monetary benefit |
| l'actualisation | discounting |
| le scénario de référence | the base case |
| l'analyse de référence | the reference case |
| le prix seuil | the threshold price |
| la réduction de prix | the price reduction |
| les coûts évités | costs avoided |
| le rééchantillonnage (bootstrap) | bootstrap resampling |

**Exercices**

1. Translate: "Renavex is dominant at an annual price of $1,200."
2. Translate: « Un ratio négatif ne veut rien dire sans le quadrant. »
3. In three French sentences, explain to a pCPA negotiator why the within-trial ICER is much higher than the lifetime ICER.

<details><summary>Réponses</summary>

1. *Renavex est dominant à un prix annuel de 1 200 $.*
2. "A negative ratio means nothing without the quadrant."
3. Example: *Sur deux ans, le patient paie le médicament, mais les insuffisances rénales évitées sont encore rares. Sur toute la vie, chaque année de dialyse évitée économise plus de 60 000 $. Le ratio à vie est donc beaucoup plus bas.*

</details>
