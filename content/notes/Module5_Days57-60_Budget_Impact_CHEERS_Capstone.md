# DAY 57 — Budget Impact I: Principles, the Eligible Population and Uptake

A cost-effectiveness analysis asks whether Renavex is good value. A drug plan manager also asks whether the plan can afford it, this year and the next two. That is a budget impact analysis (BIA). Every province taking part in the pan-Canadian Pharmaceutical Alliance (pCPA) asks for one for its own plan. Today you build the BIA's two foundations from Corridor Health's data: how many people the plans would pay for, and how fast prescribers will take up the drug. You fit the uptake curve to the starts Ontario has already seen and check it against Quebec.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 57.1 What a budget impact analysis answers |
| 0:30 – 1:10 | 57.2 The eligible population |
| 1:10 – 1:25 | Break |
| 1:25 – 2:10 | 57.3 An uptake curve from observed starts |
| 2:10 – 2:40 | 57.4 Check it on Quebec, then project |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 57.5 Truth check |
| 3:20 – 3:40 | 57.6 The wrong denominator |
| 3:40 – 4:30 | 57.7 Mini-project: the population and uptake inputs |
| 4:30 – 4:45 | 57.8 Check it in Python |
| 4:45 – 5:00 | 57.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 57.1 What a budget impact analysis answers (30 min)

| | Cost-effectiveness analysis | Budget impact analysis |
|---|---|---|
| Question | is it worth what it costs? | can the budget absorb it? |
| Perspective | publicly funded health care payer | the budget holder: here, each public drug plan |
| Horizon | long enough for every difference (lifetime) | the budget cycle: a baseline year and usually three years |
| Population | a cohort of identical decisions | an open population, entering and leaving over time |
| Discounting | 1.5% (CDA-AMC) | none: the plan pays cash each year |
| Uncertainty | probabilistic | scenarios |
| Result | cost per QALY | dollars per year |

ISPOR's good practice report on BIA (Sullivan and colleagues, *Value in Health* 2014) says the design should reflect the features of the health system, access restrictions, the expected uptake of the new treatment and the use of current treatments. It prefers a simple cost calculator that budget holders can follow.

In Canada, the PMPRB's 2020 *Budget Impact Analysis Guidelines* set the conventions for submissions to public drug plans:

- **Perspective:** the drug plan. Other health care costs are generally left out of the base case. Offsets can be described, given as a complementary analysis, or shown as a scenario.
- **Horizon:** typically a one-year baseline and a three-year forecast, all in 12-month periods.
- **No adjustment over time:** results are neither discounted nor inflated.
- **Population:** follows the label, plan eligibility and any access restrictions, as an open population. A population-based model suits a novel drug; a claims-based model suits a mature market.
- **Uncertainty:** deterministic and scenario analyses are required; a probabilistic analysis is optional.
- **Costs:** the reimbursed price plus wholesaler and pharmacy markups and dispensing fees, according to each plan's rules.

CDA-AMC offers a BIA tool (an Excel template with a user guide) that sponsors may use, but are not required to.

---

## 57.2 The eligible population (40 min)

Renavex is a new class, so use a population-based model built bottom-up from Corridor Health's records. The course's listing criteria are diabetes with CKD, a latest eGFR of 20 to 60 in the past year, and membership of a public drug plan on the day. The sample is 1 in 40 people, so counts are multiplied by 40, and only aggregates leave the warehouse.

```python
"""Day 57: the eligible population for the budget impact analysis, and the uptake observed so far.

Eligible (course listing criteria): in Corridor Health's diabetes-and-CKD registry on 1 January 2026, an
eGFR test in the previous 365 days with the latest value 20-60, and covered by a public drug plan that day.
The sample is 1 in 40 of each province, so counts are scaled by 40. Only aggregates are written:
  docs/m5_bia_funnel.csv          the funnel, by province
  docs/m5_bia_population.csv      eligible people by province and public plan
  docs/m5_bia_uptake_observed.csv Renavex starts per month since listing, whole population, to October 2026
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.rwe import baseline  # noqa: E402

SCALE, DAY = 40, pd.Timestamp("2026-01-01")
b = baseline(warehouse())
plans = pd.concat([pd.read_csv("data/drug_plan_eligibility.csv"), pd.read_csv("data/drug_plan_eligibility_updates.csv")])
plans = plans[plans.plan_id.isin(["ODB-65", "ODB-65L", "ODB-SA", "OHIP+", "RAMQ-PUB", "RAMQ-SA"])]
plans = plans[(pd.to_datetime(plans.start_date) <= DAY) & (pd.to_datetime(plans.end_date).isna() | (pd.to_datetime(plans.end_date) >= DAY))]
b = b.merge(plans.drop_duplicates("person_id")[["person_id", "plan_id"]], on="person_id", how="left")
b["tested"] = b.egfr_date.notna() & (b.egfr_date >= DAY - pd.Timedelta(days=365))
b["in_range"] = b.tested & b.egfr.between(20, 60)
b["public"] = b.in_range & b.plan_id.notna()

funnel = b.groupby("province").agg(registry=("person_id", "size"), egfr_tested=("tested", "sum"),
                                   egfr_20_60=("in_range", "sum"), public_plan=("public", "sum")).reset_index()
for c in ("registry", "egfr_tested", "egfr_20_60", "public_plan"):
    funnel[c] = funnel[c] * SCALE
funnel.to_csv("docs/m5_bia_funnel.csv", index=False)
print("Funnel (whole population = sample x 40):")
print(funnel.to_string(index=False))

b["plan"] = b.plan_id.replace({"OHIP+": "ODB-SA"})         # a handful of OHIP+ members: counted with ODB-SA ($0 vs $2 co-payment)
pop = b[b.public].groupby(["province", "plan"]).size().rename("sample").reset_index().rename(columns={"plan": "plan_id"})
print(pop.to_string(index=False))
assert (pop["sample"] > 5).all()
pop["people"] = pop["sample"] * SCALE
pop = pop.drop(columns="sample")
pop.to_csv("docs/m5_bia_population.csv", index=False)
print("\nEligible people on a public plan, 1 January 2026:")
print(pop.to_string(index=False))

u = pd.read_csv("data/drug_utilization_monthly.csv", parse_dates=["month"])
u = u.groupby(["province", "month"])[["people_with_diabetes", "renavex_starts"]].sum().reset_index()
listing = {"ON": pd.Timestamp("2025-10-01"), "QC": pd.Timestamp("2026-02-01")}
u["month_since_listing"] = [(m.year - listing[p].year) * 12 + m.month - listing[p].month + 1 for p, m in zip(u.province, u.month)]
u = u[(u.month_since_listing >= 1) & (u.month <= "2026-10-01")]
u.to_csv("docs/m5_bia_uptake_observed.csv", index=False)
print(f"\nobserved months: ON {int((u.province == 'ON').sum())}, QC {int((u.province == 'QC').sum())}; "
      f"diabetes population growth over 12 months (ON): "
      f"{u[u.province == 'ON'].people_with_diabetes.iloc[12] / u[u.province == 'ON'].people_with_diabetes.iloc[0] - 1:.4f}")
```

```text
Funnel (whole population = sample x 40):
province  registry  egfr_tested  egfr_20_60  public_plan
      ON    244880       244880      219640       167440
      QC    147320       147320      131840       106800
province  plan_id  sample
      ON   ODB-65    3347
      ON  ODB-65L     690
      ON   ODB-SA     149
      QC RAMQ-PUB    2464
      QC  RAMQ-SA     206

Eligible people on a public plan, 1 January 2026:
province  plan_id  people
      ON   ODB-65  133880
      ON  ODB-65L   27600
      ON   ODB-SA    5960
      QC RAMQ-PUB   98560
      QC  RAMQ-SA    8240

observed months: ON 13, QC 9; diabetes population growth over 12 months (ON): 0.0304
```

```r
# Day 57.2: the eligible population, from the funnel to the people each public drug plan would pay for,
# and how it grows over the three forecast years.
source("r/econ.R")
f <- read.csv("docs/m5_bia_funnel.csv"); pop <- read.csv("docs/m5_bia_population.csv")
cat("Funnel, 1 January 2026 (whole population):\n")
cat(sprintf("%-4s%14s%14s%14s%14s\n", "", "CKD registry", "eGFR tested", "eGFR 20-60", "public plan"))
for (i in seq_len(nrow(f))) cat(sprintf("%-4s%14s%14s%14s%14s\n", f$province[i], dollars(f$registry[i]), dollars(f$egfr_tested[i]),
                                        dollars(f$egfr_20_60[i]), dollars(f$public_plan[i])))
cat("\nPublic plan members among the eligible:\n")
for (i in seq_len(nrow(pop))) cat(sprintf("  %-3s %-9s %9s (%.0f%%)\n", pop$province[i], pop$plan_id[i], dollars(pop$people[i]),
                                          100 * pop$people[i] / sum(pop$people[pop$province == pop$province[i]])))
cat("\nEligible public-plan population (3.04% a year growth, the diabetes population's):\n")
for (pv in c("ON", "QC")) {
  e0 <- eligible_at_listing(pv)
  cat(sprintf("  %s: at listing %s; start of year 2 %s; start of year 3 %s\n", pv, dollars(e0), dollars(e0 * 1.0304), dollars(e0 * 1.0304^2)))
}
```

```text
Funnel, 1 January 2026 (whole population):
      CKD registry   eGFR tested    eGFR 20-60   public plan
ON         244,880       244,880       219,640       167,440
QC         147,320       147,320       131,840       106,800

Public plan members among the eligible:
  ON  ODB-65      133,880 (80%)
  ON  ODB-65L      27,600 (16%)
  ON  ODB-SA        5,960 (4%)
  QC  RAMQ-PUB     98,560 (92%)
  QC  RAMQ-SA       8,240 (8%)

Eligible public-plan population (3.04% a year growth, the diabetes population's):
  ON: at listing 166,191; start of year 2 171,243; start of year 3 176,449
  QC: at listing 107,067; start of year 2 110,322; start of year 3 113,675
```

Three filters cut the CKD registry by 28 to 32% in each province:

- **The eGFR range removes 10%.** (Every registry member had a test in the past year, by construction.)
- **Public plan membership removes a quarter in Ontario and a fifth in Quebec.** In Ontario these are mostly people under 65 with private insurance. In Quebec they are people whose employers offer a group plan, which Quebec law requires them to join.

The plan mix matters for cost. Ontario's eligible population is 80% ODB seniors with the standard co-payment and 20% on low-income or social-assistance plans with smaller co-payments. Quebec's is 92% RAMQ public plan and 8% last-resort assistance.

---

## 57.3 An uptake curve from observed starts (45 min)

Ontario listed Renavex in October 2025, so 13 months of starts have been observed. A simple adoption model fits them. Each month, a share of the eligible people not yet on Renavex start. That share rises from zero towards a ceiling *a* as prescribers adopt the drug, with a time constant τ. A share of patients on treatment stop each month.

$$\text{starts}_m = a\left(1 - e^{-m/\tau}\right)\left(E_m - T_{m-1}\right), \qquad T_m = T_{m-1} + \text{starts}_m - 0.012\,T_{m-1}$$

Here E is the eligible population, growing 3.04% a year, as the diabetes population did, and T is the number on Renavex. Patient-months count half a month for anyone who starts or stops that month.

```r
# ---------------------------------------------------------------- budget impact (Days 57-58)
# Monthly uptake in an open, growing eligible population. Each month a share of the untreated eligible
# start, h_m = a (1 - exp(-m / tau)) (prescribers take months to adopt a new drug), and a share `stop` of
# those treated stop. Patient-months on treatment count half a month for anyone who starts or stops that
# month. Returns one row per month since listing.
uptake_months <- function(e0, a, tau, growth = 0.0304, stop = 0.012, months = 36) {
  out <- data.frame(month = seq_len(months), eligible = NA, starts = NA, stops = NA, treated = NA, patient_months = NA)
  treated <- 0
  for (m in seq_len(months)) {
    e <- e0 * (1 + growth)^((m - 1) / 12)
    starts <- a * (1 - exp(-m / tau)) * (e - treated)
    stops <- stop * treated
    end <- treated + starts - stops
    out[m, -1] <- c(e, starts, stops, end, (treated + end) / 2)
    treated <- end
  }
  out$year <- (out$month - 1) %/% 12 + 1
  out
}

# Fit a and tau to observed monthly starts (least squares), given the eligible pool at listing.
fit_uptake <- function(starts, e0, growth = 0.0304, stop = 0.012) {
  sse <- function(par) sum((uptake_months(e0, exp(par[1]), exp(par[2]), growth, stop, length(starts))$starts - starts)^2)
  f <- optim(c(log(0.005), log(3)), sse, method = "Nelder-Mead", control = list(reltol = 1e-12, maxit = 5000))
  c(a = exp(f$par[[1]]), tau = exp(f$par[[2]]))
}
```

Starts in the observed data are counted over all payers, so the model is fitted against the all-payer eligible pool. The fitted rates are then applied to each plan's members.

---

## 57.4 Check it on Quebec, then project (30 min)

```r
# Day 57.3-57.4: an uptake curve fitted to Ontario's first 13 months of Renavex starts, checked against
# Quebec's first 9 months, then projected for three years in each province's public-plan population.
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
obs <- read.csv("docs/m5_bia_uptake_observed.csv"); f <- read.csv("docs/m5_bia_funnel.csv")
pool <- function(pv) f$egfr_20_60[f$province == pv] / 1.0304^(c(ON = 3, QC = -1)[[pv]] / 12)      # all payers, at listing
on <- obs[obs$province == "ON", ]; qc <- obs[obs$province == "QC", ]
par <- fit_uptake(on$renavex_starts, pool("ON"))
cat(sprintf("fitted on Ontario: a = %.5f per month (%.2f%% of untreated eligible start each month at full adoption), tau = %.2f months\n",
            par[["a"]], 100 * par[["a"]], par[["tau"]]))
fon <- uptake_months(pool("ON"), par[["a"]], par[["tau"]], months = nrow(on))
fqc <- uptake_months(pool("QC"), par[["a"]], par[["tau"]], months = nrow(qc))
cat(sprintf("\n%5s%12s%12s%12s%12s\n", "month", "ON obs", "ON fit", "QC obs", "QC pred"))
for (m in seq_len(nrow(on))) cat(sprintf("%5d%12s%12s%12s%12s\n", m, dollars(on$renavex_starts[m]), dollars(fon$starts[m]),
                                         if (m <= nrow(qc)) dollars(qc$renavex_starts[m]) else "", if (m <= nrow(qc)) dollars(fqc$starts[m]) else ""))
cat(sprintf("\nQuebec, first %d months: observed %s starts, predicted from Ontario %s (%+.0f%%)\n", nrow(qc), dollars(sum(qc$renavex_starts)),
            dollars(sum(fqc$starts)), 100 * (sum(fqc$starts) / sum(qc$renavex_starts) - 1)))
write.csv(data.frame(a = par[["a"]], tau = par[["tau"]], stop = 0.012, growth = 0.0304), "docs/m5_bia_uptake_params.csv", row.names = FALSE)
proj <- do.call(rbind, lapply(c("ON", "QC"), function(pv) data.frame(province = pv, uptake_months(eligible_at_listing(pv), par[["a"]], par[["tau"]]))))
write.csv(proj, "docs/m5_bia_uptake.csv", row.names = FALSE)
cat("\nPublic-plan projection:\n")
for (pv in c("ON", "QC")) for (y in 1:3) {
  s <- proj[proj$province == pv & proj$year == y, ]
  cat(sprintf("  %s year %d: starts %s, on Renavex at year end %s (%.1f%% of eligible), patient-years %s\n", pv, y, dollars(sum(s$starts)),
              dollars(tail(s$treated, 1)), 100 * tail(s$treated, 1) / tail(s$eligible, 1), dollars(sum(s$patient_months) / 12)))
}
pl <- rbind(data.frame(province = "ON", month = on$month_since_listing, starts = on$renavex_starts, kind = "observed"),
            data.frame(province = "QC", month = qc$month_since_listing, starts = qc$renavex_starts, kind = "observed"),
            data.frame(province = "ON", month = 1:36, starts = uptake_months(pool("ON"), par[["a"]], par[["tau"]])$starts, kind = "model (fitted on ON)"),
            data.frame(province = "QC", month = 1:36, starts = uptake_months(pool("QC"), par[["a"]], par[["tau"]])$starts, kind = "model (fitted on ON)"))
g <- ggplot(pl, aes(month, starts, colour = kind)) + geom_line(data = pl[pl$kind != "observed", ], linewidth = 0.9) +
  geom_point(data = pl[pl$kind == "observed", ], size = 2) + facet_wrap(~province) +
  scale_colour_manual(values = c("model (fitted on ON)" = "#f5a524", observed = "#4f9cf9")) +
  labs(x = "months since listing", y = "Renavex starts per month (all payers)", colour = NULL,
       title = "Uptake fitted on Ontario, checked on Quebec") + theme_minimal(base_size = 12) + theme(legend.position = "bottom")
ggsave("figures/day57_uptake.png", g, width = 9, height = 4.5, dpi = 110)
```

```text
fitted on Ontario: a = 0.00563 per month (0.56% of untreated eligible start each month at full adoption), tau = 4.40 months

month      ON obs      ON fit      QC obs     QC pred
    1         268         250         170         151
    2         481         449         312         272
    3         627         608         386         368
    4         647         734         484         445
    5         870         834         473         506
    6         952         913         477         553
    7         939         975         529         591
    8       1,047       1,024         603         621
    9       1,072       1,062         653         644
   10       1,074       1,092                        
   11         989       1,115                        
   12       1,166       1,133                        
   13       1,227       1,147                        

Quebec, first 9 months: observed 4,087 starts, predicted from Ontario 4,152 (+2%)

Public-plan projection:
  ON year 1: starts 7,767, on Renavex at year end 7,366 (4.3% of eligible), patient-years 3,093
  ON year 2: starts 10,719, on Renavex at year end 16,415 (9.3% of eligible), patient-years 11,976
  ON year 3: starts 10,706, on Renavex at year end 24,227 (13.4% of eligible), patient-years 20,426
  QC year 1: starts 5,004, on Renavex at year end 4,745 (4.3% of eligible), patient-years 1,992
  QC year 2: starts 6,906, on Renavex at year end 10,575 (9.3% of eligible), patient-years 7,716
  QC year 3: starts 6,897, on Renavex at year end 15,608 (13.4% of eligible), patient-years 13,159
```

![Monthly Renavex starts, observed and modelled, Ontario and Quebec](figures/day57_uptake.png)

The fit is close: at full adoption, 0.56% of untreated eligible people start each month, and adoption takes about 4.4 months to build. Applied to Quebec's eligible pool from its February 2026 listing, the Ontario curve predicts Quebec's first nine months within 2% (4,152 against 4,087 starts). That is an out-of-sample check, and the reason to trust the curve in both provinces.

By the end of year 3, 13.4% of eligible plan members are on Renavex in each province. In Ontario that means 3,093 patient-years in year 1, 11,976 in year 2 and 20,426 in year 3. Most of year 1 is the ramp-up of adoption.

**Try it (15 min).** Templates ask for one market share per year. Express the model's uptake that way, and compare it with a "10%, 20%, 30%" assumption.

<details><summary>Solution</summary>

```r
# Day 57 Try it: the CDA-AMC and PMPRB templates ask for a market share per year. Turn the monthly model
# into yearly shares, and compare with a "10%, 20%, 30%" assumption of the kind sponsors often enter.
source("r/econ.R")
u <- read.csv("docs/m5_bia_uptake.csv"); u <- u[u$province == "ON", ]
for (y in 1:3) {
  s <- u[u$year == y, ]
  cat(sprintf("year %d: average share on Renavex %.1f%% (patient-years / eligible person-years); share at year end %.1f%%\n", y,
              100 * sum(s$patient_months) / sum(s$eligible), 100 * tail(s$treated, 1) / tail(s$eligible, 1)))
}
flat <- c(0.10, 0.20, 0.30)
cat(sprintf("\n10/20/30%% of eligible as patient-years: %s, %s, %s (model: %s, %s, %s)\n",
            dollars(flat[1] * mean(u$eligible[u$year == 1])), dollars(flat[2] * mean(u$eligible[u$year == 2])), dollars(flat[3] * mean(u$eligible[u$year == 3])),
            dollars(sum(u$patient_months[u$year == 1]) / 12), dollars(sum(u$patient_months[u$year == 2]) / 12), dollars(sum(u$patient_months[u$year == 3]) / 12)))
```

```text
year 1: average share on Renavex 1.8% (patient-years / eligible person-years); share at year end 4.3%
year 2: average share on Renavex 6.9% (patient-years / eligible person-years); share at year end 9.3%
year 3: average share on Renavex 11.4% (patient-years / eligible person-years); share at year end 13.4%

10/20/30% of eligible as patient-years: 16,849, 34,723, 53,668 (model: 3,093, 11,976, 20,426)
```

A flat 10/20/30% would overstate year 1 five-fold, because it ignores adoption time and mid-year starts. Templates often take a year-end share. The budget pays for the average share during the year, which is lower.

</details>

---

## 57.5 Truth check (25 min)

The listing criterion uses the latest lab value. Lab values are noisy and can be up to a year old. Compare with the generator's true eGFR on 1 January 2026.

```python
"""Day 57 truth check: does 'latest eGFR 20-60' find the people whose true eGFR is 20-60 on 1 January 2026?
Lab values are noisy and can be up to a year old; the truth is the generator's eGFR on that day."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.rwe import baseline  # noqa: E402

b = baseline(warehouse()).merge(pd.read_csv("data/truth/rwe_truth.csv")[["person_id", "egfr0"]], on="person_id")
lab = b.egfr.between(20, 60) & (b.egfr_date >= pd.Timestamp("2025-01-01"))
true = b.egfr0.between(20, 60)
for pv in ("ON", "QC"):
    s = b.province == pv
    print(f"{pv}: eligible by labs {40 * (lab & s).sum():>8,}  truly eligible {40 * (true & s).sum():>8,}  "
          f"sensitivity {(lab & true & s).sum() / (true & s).sum():.3f}  PPV {(lab & true & s).sum() / (lab & s).sum():.3f}")
print(f"labs below 20 but truly 20-60: {40 * (b.egfr.lt(20) & true).sum():,}; labs above 60 but truly 20-60: {40 * (b.egfr.gt(60) & true).sum():,}")
```

```text
ON: eligible by labs  219,640  truly eligible  231,560  sensitivity 0.930  PPV 0.980
QC: eligible by labs  131,840  truly eligible  139,440  sensitivity 0.926  PPV 0.979
labs below 20 but truly 20-60: 5,240; labs above 60 but truly 20-60: 21,400
```

The lab-based count misses about 7% of the truly eligible, most of whom had a last lab above 60 that has since fallen. It includes few who are not truly eligible (PPV 0.98). The eligible population, and so the budget impact, is about 5% too low. Day 58 tests that as a scenario.

---

## 57.6 The wrong denominator (20 min)

**Bug of the day.** The analyst applies the uptake rate to everyone with diabetes in Ontario.

```r
# Day 57.6 bug: the uptake rate is applied to everyone with diabetes in Ontario instead of the eligible
# public-plan population (diabetes with CKD, eGFR 20-60, public plan).
source("r/econ.R")
par <- read.csv("docs/m5_bia_uptake_params.csv"); obs <- read.csv("docs/m5_bia_uptake_observed.csv")
dm <- obs$people_with_diabetes[obs$province == "ON"][1]
right <- uptake_months(eligible_at_listing("ON"), par$a, par$tau)
wrong <- uptake_months(dm, par$a, par$tau)
for (y in 1:3) cat(sprintf("year %d patient-years: eligible public-plan population %s; everyone with diabetes %s (x%.1f)\n", y,
                           dollars(sum(right$patient_months[right$year == y]) / 12), dollars(sum(wrong$patient_months[wrong$year == y]) / 12),
                           sum(wrong$patient_months[wrong$year == y]) / sum(right$patient_months[right$year == y])))
```

```text
year 1 patient-years: eligible public-plan population 3,093; everyone with diabetes 14,053 (x4.5)
year 2 patient-years: eligible public-plan population 11,976; everyone with diabetes 54,421 (x4.5)
year 3 patient-years: eligible public-plan population 20,426; everyone with diabetes 92,815 (x4.5)
```

The forecast is 4.5 times too large. The fitted rate describes starts among the *eligible*. Every rate in a BIA must be applied to the same population it was estimated in, and to people the plan actually pays for.

---

## 57.7 Mini-project: the population and uptake inputs (50 min)

```r
# Day 57.7 mini-project: the population and uptake inputs of the budget impact analysis, with sources.
source("r/econ.R")
f <- read.csv("docs/m5_bia_funnel.csv"); u <- read.csv("docs/m5_bia_uptake.csv"); par <- read.csv("docs/m5_bia_uptake_params.csv")
d <- function(x) trimws(dollars(x))
yr <- function(pv, y, f) { s <- u[u$province == pv & u$year == y, ]; f(s) }
md <- c("# Budget impact analysis: population and uptake inputs (course exercise)", "",
        "Drug plan perspective; Ontario Drug Benefit (listing October 2025) and RAMQ public plan (listing February 2026); three 12-month years from listing. Course data: invented.", "",
        "| Input | Ontario | Quebec | Source |", "|---|---|---|---|",
        sprintf("| Diabetes and CKD registry, 1 Jan 2026 | %s | %s | Corridor Health registry (sample x 40) |", d(f$registry[1]), d(f$registry[2])),
        sprintf("| Latest eGFR 20-60 (listing criterion) | %s | %s | lab results, previous 365 days |", d(f$egfr_20_60[1]), d(f$egfr_20_60[2])),
        sprintf("| On a public drug plan (eligible) | %s | %s | drug plan eligibility files |", d(f$public_plan[1]), d(f$public_plan[2])),
        sprintf("| Eligible at listing | %s | %s | 3.04%% annual growth (diabetes population) |", d(eligible_at_listing("ON")), d(eligible_at_listing("QC"))),
        sprintf("| Uptake: monthly start rate at full adoption | %.2f%% | %.2f%% | fitted to Ontario's first 13 months; Quebec's first 9 within 2%% |", 100 * par$a, 100 * par$a),
        sprintf("| Uptake: adoption time constant | %.1f months | %.1f months | same fit |", par$tau, par$tau),
        "| Stopping | 1.2% a month | 1.2% a month | course value (Module 3 dispensing episodes) |",
        sprintf("| Patient-years on Renavex, years 1 / 2 / 3 | %s / %s / %s | %s / %s / %s | model |",
                d(yr("ON", 1, function(s) sum(s$patient_months) / 12)), d(yr("ON", 2, function(s) sum(s$patient_months) / 12)), d(yr("ON", 3, function(s) sum(s$patient_months) / 12)),
                d(yr("QC", 1, function(s) sum(s$patient_months) / 12)), d(yr("QC", 2, function(s) sum(s$patient_months) / 12)), d(yr("QC", 3, function(s) sum(s$patient_months) / 12))),
        sprintf("| Share of eligible on Renavex at end of year 3 | %.1f%% | %.1f%% | model |",
                yr("ON", 3, function(s) 100 * tail(s$treated, 1) / tail(s$eligible, 1)), yr("QC", 3, function(s) 100 * tail(s$treated, 1) / tail(s$eligible, 1))))
writeLines(md, "docs/m5_bia_inputs.md")
cat(md, sep = "\n")
```

```markdown
# Budget impact analysis: population and uptake inputs (course exercise)

Drug plan perspective; Ontario Drug Benefit (listing October 2025) and RAMQ public plan (listing February 2026); three 12-month years from listing. Course data: invented.

| Input | Ontario | Quebec | Source |
|---|---|---|---|
| Diabetes and CKD registry, 1 Jan 2026 | 244,880 | 147,320 | Corridor Health registry (sample x 40) |
| Latest eGFR 20-60 (listing criterion) | 219,640 | 131,840 | lab results, previous 365 days |
| On a public drug plan (eligible) | 167,440 | 106,800 | drug plan eligibility files |
| Eligible at listing | 166,191 | 107,067 | 3.04% annual growth (diabetes population) |
| Uptake: monthly start rate at full adoption | 0.56% | 0.56% | fitted to Ontario's first 13 months; Quebec's first 9 within 2% |
| Uptake: adoption time constant | 4.4 months | 4.4 months | same fit |
| Stopping | 1.2% a month | 1.2% a month | course value (Module 3 dispensing episodes) |
| Patient-years on Renavex, years 1 / 2 / 3 | 3,093 / 11,976 / 20,426 | 1,992 / 7,716 / 13,159 | model |
| Share of eligible on Renavex at end of year 3 | 13.4% | 13.4% | model |
```

> **Why it matters at work:** the population and uptake are where most BIAs are challenged. Drug plan analysts in Ontario's Ministry of Health and at RAMQ, pCPA negotiators and market-access teams at manufacturers argue about them line by line. An uptake curve fitted to real starts and checked out of sample is far harder to dismiss than a market share typed into a template.
>
> **Where you'll meet this:** the PMPRB 2020 BIA guidelines; CDA-AMC's BIA tool; pCPA negotiations; provincial drug plan forecasting

---

## 57.8 Check it in Python (15 min)

```python
"""Day 57: the three-year uptake projection recomputed in pandas from the fitted parameters."""

import numpy as np
import pandas as pd

par = pd.read_csv("docs/m5_bia_uptake_params.csv").iloc[0]
pop = pd.read_csv("docs/m5_bia_population.csv")
for pv, before in (("ON", 3), ("QC", -1)):
    e0 = pop[pop.province == pv].people.sum() / (1 + par.growth) ** (before / 12)
    treated, pm = 0.0, np.zeros(36)
    for m in range(1, 37):
        e = e0 * (1 + par.growth) ** ((m - 1) / 12)
        end = treated + par.a * (1 - np.exp(-m / par.tau)) * (e - treated) - par.stop * treated
        pm[m - 1] = (treated + end) / 2
        treated = end
    print(f"{pv}: patient-years {pm[:12].sum() / 12:,.0f} / {pm[12:24].sum() / 12:,.0f} / {pm[24:].sum() / 12:,.0f}")
```

```text
ON: patient-years 3,093 / 11,976 / 20,426
QC: patient-years 1,992 / 7,716 / 13,159
```

### 57.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 57: eligible population and an uptake curve for the budget impact analysis"
```

### Day 57 checklist

- [ ] I can say how a BIA differs from a CEA: perspective, horizon, open population, no discounting, scenarios
- [ ] I build the eligible population bottom-up from the listing criteria and plan membership, as aggregates
- [ ] I fit an adoption curve to observed starts and check it out of sample before projecting
- [ ] I count patient-months, not year-end counts, and apply each rate to the population it was estimated in
- [ ] I check how far the case definition misses the true eligible population

## Bloc français (30 min)

**Thème : l'analyse d'impact budgétaire.**

> L'analyse d'impact budgétaire estime ce qu'il en coûtera au régime public d'assurance médicaments d'inscrire Renavex à la liste, au cours des trois premières années. La population admissible est ouverte : des personnes y entrent et en sortent chaque mois. Le taux d'adoption a été ajusté aux premiers mois observés en Ontario, puis vérifié au Québec.

| Français | English |
|---|---|
| l'analyse d'impact budgétaire (AIB) | budget impact analysis |
| le régime public d'assurance médicaments | the public drug plan |
| l'inscription à la liste | listing |
| la population admissible | the eligible population |
| la population ouverte | the open population |
| la part de marché | market share |
| le taux d'adoption | the uptake rate |
| l'abandon du traitement | discontinuation |
| l'année-personne de traitement | the patient-year on treatment |
| l'horizon de trois ans | the three-year horizon |
| le dénominateur | the denominator |
| la validation hors échantillon | out-of-sample validation |

**Exercices**

1. Translate: "The uptake curve fitted to Ontario predicted Quebec's first nine months within 2%."
2. Translate: « Le taux d'adoption doit être appliqué à la population admissible, et non à toutes les personnes diabétiques. »
3. In three French sentences, describe the eligible population for a RAMQ analyst.

<details><summary>Réponses</summary>

1. *La courbe d'adoption ajustée aux données ontariennes a prédit les neuf premiers mois au Québec à 2 % près.*
2. "The uptake rate must be applied to the eligible population, not to everyone with diabetes."
3. Example: *La population admissible comprend les personnes diabétiques atteintes d'insuffisance rénale chronique dont le dernier DFGe se situe entre 20 et 60. Au Québec, environ 107 000 d'entre elles sont couvertes par le régime public. Elle croît d'environ 3 % par année.*

</details>

---

# DAY 58 — Budget Impact II: Costs, Scenarios and the Excel Build

Day 57 gave the patient-years. Today you put a price on them as each drug plan pays it, run the scenarios a plan will ask for, and build the same model in Excel with live formulas. Drug plans and consultancies exchange BIAs as Excel workbooks. You then prove the workbook and the R code give the same answer to the cent.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 58.1 What the plan pays |
| 0:20 – 1:00 | 58.2 The base case |
| 1:00 – 1:15 | Break |
| 1:15 – 2:00 | 58.3 Scenarios |
| 2:00 – 2:45 | 58.4 The Excel build |
| 2:45 – 3:00 | Break |
| 3:00 – 3:20 | 58.5 Starters are not full years |
| 3:20 – 3:40 | 58.6 Truth check |
| 3:40 – 4:30 | 58.7 Mini-project: the budget impact report |
| 4:30 – 4:45 | 58.8 Check it in Python: recalculate the workbook |
| 4:45 – 5:00 | 58.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 58.1 What the plan pays (20 min)

From the plan's side, the cost of a patient-year on Renavex is the pharmacy total, less what members pay. The pharmacy total is the ingredient cost, the wholesaler markup and four dispensing fees (Days 7 and 52). Members' co-payments depend on their plan (Day 1), so the plan's average cost is weighted by its membership mix.

```r
# The drug plan's cost of one patient-year on Renavex, averaged over the public plans' members:
# pharmacy total (ingredient + markup + 4 fees) minus what each plan's members pay.
plan_cost_year <- function(province, pop = read.csv("docs/m5_bia_population.csv"), ingredient = 2400, fills = 4) {
  p <- pop[pop$province == province, ]
  total <- drug_year(ingredient, province, fills)
  share <- sapply(p$plan_id, function(id) patient_share(rep(total / fills, 1), id, fills))
  c(pharmacy = total, plan = sum(p$people * (total - share)) / sum(p$people), patient = sum(p$people * share) / sum(p$people))
}

# Eligible public-plan population at the listing month, from the 1 January 2026 count.
eligible_at_listing <- function(province, pop = read.csv("docs/m5_bia_population.csv"), growth = 0.0304) {
  months_before_jan <- c(ON = 3, QC = -1)[[province]]                   # listing Oct 2025 (ON), Feb 2026 (QC)
  sum(pop$people[pop$province == province]) / (1 + growth)^(months_before_jan / 12)
}
```

Renavex is added to current care, so in the base case it displaces no other drug. Its budget impact is simply its own cost to the plan. Quebec's guidance asks for total, gross and net impacts. Here gross and net are equal until displacement is added (58.3).

---

## 58.2 The base case (40 min)

```r
# Budget impact by year (drug plan perspective, undiscounted, not inflated): patient-years on Renavex x the
# plan's cost per patient-year, less any spending it displaces, plus (scenario only) health care offsets.
bia_years <- function(province, par = read.csv("docs/m5_bia_uptake_params.csv"), e0 = eligible_at_listing(province),
                      plan_cost = plan_cost_year(province)[["plan"]], displaced = 0, offset = 0, a_mult = 1) {
  u <- uptake_months(e0, par$a * a_mult, par$tau, par$growth, par$stop)
  py <- tapply(u$patient_months, u$year, sum) / 12
  data.frame(province = province, year = 1:3, eligible = tapply(u$eligible, u$year, mean), patient_years = as.numeric(py),
             cost_per_patient_year = plan_cost, budget_impact = as.numeric(py) * (plan_cost - displaced + offset))
}
```

```r
# Day 58.2: the base-case budget impact for each public drug plan: three 12-month years from listing,
# drug plan perspective (Renavex as the plan pays it: pharmacy total less members' co-payments), no
# discounting, no inflation, Renavex added to current care (nothing displaced), no health care offsets.
source("r/econ.R")
res <- do.call(rbind, lapply(c("ON", "QC"), bia_years))
write.csv(res, "docs/m5_bia_results.csv", row.names = FALSE)
for (pv in c("ON", "QC")) {
  pc <- plan_cost_year(pv)
  cat(sprintf("%s: pharmacy total %s a year, members pay %s on average, plan pays %s\n", pv, dollars(pc[["pharmacy"]]),
              dollars(pc[["patient"]]), dollars(pc[["plan"]])))
}
cat(sprintf("\n%-4s%6s%14s%16s%18s\n", "", "year", "eligible", "patient-years", "budget impact"))
for (i in seq_len(nrow(res))) cat(sprintf("%-4s%6d%14s%16s%18s\n", res$province[i], res$year[i], dollars(res$eligible[i]),
                                          dollars(res$patient_years[i]), dollars(res$budget_impact[i])))
for (pv in c("ON", "QC")) cat(sprintf("%s three-year total: %s\n", pv, dollars(sum(res$budget_impact[res$province == pv]))))
cat(sprintf("both plans, three years: %s\n", dollars(sum(res$budget_impact))))
```

```text
ON: pharmacy total 2,627 a year, members pay 101 on average, plan pays 2,526
QC: pharmacy total 2,593 a year, members pay 355 on average, plan pays 2,238

      year      eligible   patient-years     budget impact
ON       1       168,494           3,093         7,812,682
ON       2       173,616          11,976        30,254,984
ON       3       178,894          20,426        51,599,702
QC       1       108,551           1,992         4,458,403
QC       2       111,851           7,716        17,265,377
QC       3       115,251          13,159        29,446,002
ON three-year total: 89,667,368
QC three-year total: 51,169,782
both plans, three years: 140,837,150
```

Listing Renavex costs the Ontario Drug Benefit $7.8 million in year 1, $30.3 million in year 2 and $51.6 million in year 3: $89.7 million over three years. The RAMQ public plan pays $51.2 million. Quebec's plan pays less per patient-year ($2,238 against $2,526) because its members pay more themselves: up to $96.25 a month in coinsurance.

---

## 58.3 Scenarios (45 min)

The PMPRB guidelines require deterministic scenarios. The health care offsets come from the Day 56 model: the real-world population, the calibrated baseline risk and the trial effect, run for three undiscounted years with each province's costs.

```r
# Day 58.3: scenario analyses (PMPRB 2020: deterministic scenarios required, probabilistic analysis optional),
# three-year totals per plan. The health care offsets come from the Day 56 model (real-world population,
# calibrated baseline risk, trial effect) run for three undiscounted years with each province's costs.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
pop <- rwe_population(); mi <- read.csv("docs/m5_rwe_model_inputs.csv"); mi <- setNames(mi$value, mi$item)
dc <- read.csv("docs/m5_drug_costs.csv")
offset <- sapply(c("ON", "QC"), function(pv) {
  y <- complete_dialysis_year(pv)
  kk <- c(base = y[["ckd"]], renavex = k[["renavex"]] - 2400, dialysis = y[["increment"]])     # care changes only, no drug
  r <- evaluate_options(pop, p, rwe_options(mi[["kf_multiplier"]]), u, kk, horizon = 3, rate = 0)
  (r$cost[2] - r$cost[1]) / r$ly[2]                                                            # per year on Renavex
})
cat(sprintf("health care cost change per patient-year on Renavex, first three years: ON %s, QC %s\n\n", dollars(offset[["ON"]]), dollars(offset[["QC"]])))
par <- read.csv("docs/m5_bia_uptake_params.csv")
sglt2 <- function(pv) dc$plan[dc$province == pv & dc$option == "SGLT2 inhibitor (generic)"]
sc <- list(
  "base case" = function(pv) bia_years(pv),
  "uptake 25% faster" = function(pv) bia_years(pv, a_mult = 1.25),
  "uptake 25% slower" = function(pv) bia_years(pv, a_mult = 0.75),
  "adoption twice as slow (tau x 2)" = function(pv) bia_years(pv, par = transform(par, tau = tau * 2)),
  "stopping 2.4% a month" = function(pv) bia_years(pv, par = transform(par, stop = 0.024)),
  "eligible +5% (labs miss true eGFR 20-60)" = function(pv) bia_years(pv, e0 = 1.05 * eligible_at_listing(pv)),
  "price 30% lower (negotiated)" = function(pv) bia_years(pv, plan_cost = plan_cost_year(pv, ingredient = 0.7 * 2400)[["plan"]]),
  "10% would otherwise start a generic SGLT2" = function(pv) bia_years(pv, displaced = 0.10 * sglt2(pv)),
  "health care offsets (health system view)" = function(pv) bia_years(pv, offset = offset[[pv]]))
tab <- do.call(rbind, lapply(names(sc), function(n) {
  r <- lapply(c("ON", "QC"), sc[[n]])
  data.frame(scenario = n, ON = sum(r[[1]]$budget_impact), QC = sum(r[[2]]$budget_impact))
}))
tab$ON_change <- tab$ON / tab$ON[1] - 1; tab$QC_change <- tab$QC / tab$QC[1] - 1
write.csv(tab, "docs/m5_bia_scenarios.csv", row.names = FALSE)
cat(sprintf("%-44s%16s%9s%16s%9s\n", "three-year budget impact", "Ontario", "", "Quebec", ""))
for (i in seq_len(nrow(tab))) cat(sprintf("%-44s%16s%8.0f%%%16s%8.0f%%\n", tab$scenario[i], dollars(tab$ON[i]), 100 * tab$ON_change[i],
                                          dollars(tab$QC[i]), 100 * tab$QC_change[i]))
```

```text
health care cost change per patient-year on Renavex, first three years: ON -693, QC -677

three-year budget impact                             Ontario                   Quebec         
base case                                         89,667,368       0%      51,169,782       0%
uptake 25% faster                                110,645,314      23%      63,141,104      23%
uptake 25% slower                                 68,131,175     -24%      38,879,889     -24%
adoption twice as slow (tau x 2)                  73,267,953     -18%      41,811,255     -18%
stopping 2.4% a month                             80,206,042     -11%      45,770,561     -11%
eligible +5% (labs miss true eGFR 20-60)          94,150,736       5%      53,728,271       5%
price 30% lower (negotiated)                      62,066,685     -31%      33,635,297     -34%
10% would otherwise start a generic SGLT2         88,258,654      -2%      50,509,467      -1%
health care offsets (health system view)          65,082,523     -27%      35,677,476     -30%
```

Three lessons:

- **Uptake dominates.** Plus or minus 25% on the start rate moves the total by almost as much. How fast prescribers adopt the drug is the input to defend best.
- **Price is the plan's lever.** A 30% lower price cuts Quebec's impact by 34%, more than 30%, because Quebec members' co-payments are capped. Once a member reaches the monthly maximum, every dollar of price reduction is the plan's.
- **Offsets are small and slow.** Renavex lowers other health care costs by about $690 per patient-year in the first three years. That is a quarter of its price, and it does not show up in the drug plan's budget. The dialysis it delays falls mostly after year 3.

---

## 58.4 The Excel build (45 min)

The workbook has an Inputs sheet (blue cells, each a named range), one sheet of 36 monthly rows per plan, and a Results sheet. Every number except the inputs is a formula. A drug plan analyst can change the price or the uptake and see every cell update.

```r
    sh <- paste0("Uptake_", pv)
    openxlsx::addWorksheet(wb, sh)
    openxlsx::writeData(wb, sh, data.frame(month = character(), year = character(), eligible = character(), starts = character(),
                                           stops = character(), on_renavex_end = character(), patient_months = character()), headerStyle = hdr)
    r <- 2:37
    openxlsx::writeData(wb, sh, 1:36, startCol = 1, startRow = 2)
    openxlsx::writeFormula(wb, sh, sprintf("INT((A%d-1)/12)+1", r), startCol = 2, startRow = 2)
    openxlsx::writeFormula(wb, sh, sprintf("e0_%s*(1+growth)^((A%d-1)/12)", pv, r), startCol = 3, startRow = 2)
    prev <- c("0", sprintf("F%d", r[-36]))
    openxlsx::writeFormula(wb, sh, sprintf("a*(1-EXP(-A%d/tau))*(C%d-%s)", r, r, prev), startCol = 4, startRow = 2)
    openxlsx::writeFormula(wb, sh, sprintf("stop*%s", prev), startCol = 5, startRow = 2)
    openxlsx::writeFormula(wb, sh, sprintf("%s+D%d-E%d", prev, r, r), startCol = 6, startRow = 2)
    openxlsx::writeFormula(wb, sh, sprintf("(%s+F%d)/2", prev, r), startCol = 7, startRow = 2)
    openxlsx::addStyle(wb, sh, num, rows = r, cols = 3:7, gridExpand = TRUE)
    openxlsx::setColWidths(wb, sh, 1:7, c(8, 6, 12, 10, 10, 16, 16))
    openxlsx::freezePane(wb, sh, firstRow = TRUE)
  }
```

```r
# Day 58.4: the same budget impact model as an Excel workbook, with live formulas, the way consultancies and
# drug plans exchange BIAs (docs/m5_bia_workbook.xlsx). Its numbers are checked in python_check.py.
source("r/econ.R")
f <- bia_workbook("docs/m5_bia_workbook.xlsx")
wb <- openxlsx::loadWorkbook(f)
cat("sheets:", paste(names(wb), collapse = ", "), "\n")
cat("named inputs:", paste(openxlsx::getNamedRegions(wb), collapse = ", "), "\n")
cat("Uptake_ON columns:", paste(openxlsx::read.xlsx(f, sheet = "Uptake_ON", colNames = FALSE, rows = 1)[1, ], collapse = " | "), "\n")
cat("Uptake_ON, month 2, starts: =a*(1-EXP(-A3/tau))*(C3-F2)\n")
```

```text
sheets: Read me, Inputs, Uptake_ON, Uptake_QC, Results 
named inputs: a, tau, stop, growth, e0_ON, e0_QC, cost_ON, cost_QC 
Uptake_ON columns: month | year | eligible | starts | stops | on_renavex_end | patient_months 
Uptake_ON, month 2, starts: =a*(1-EXP(-A3/tau))*(C3-F2)
```

`openxlsx` writes formulas without computing them, and Excel calculates them when the file opens. To check the workbook without Excel, LibreOffice recalculates it in 58.8.

**Try it (15 min).** Suppose the Ontario plan can absorb $60 million over three years (a made-up envelope). What price fits?

<details><summary>Solution</summary>

```r
# Day 58 Try it: suppose the Ontario plan can absorb $60 million over three years for Renavex (a made-up
# envelope). What ingredient price per year would fit, and what is that as a price reduction from $2,400?
source("r/econ.R")
total <- function(price) sum(bia_years("ON", plan_cost = plan_cost_year("ON", ingredient = price)[["plan"]])$budget_impact)
p <- uniroot(function(x) total(x) - 60e6, c(100, 2400))$root
cat(sprintf("three-year budget impact at $2,400: %s\nprice that fits $60 million: %s a year (a %.0f%% reduction)\n",
            dollars(total(2400)), dollars(p), 100 * (1 - p / 2400)))
```

```text
three-year budget impact at $2,400: 89,667,368
price that fits $60 million: 1,626 a year (a 32% reduction)
```

A 32% price reduction fits the envelope. This is the arithmetic behind a pCPA negotiation, which can also use caps, rebates or a price-volume agreement instead of a list-price cut. Note that this is an *affordability* price. The cost-effectiveness price (Days 45 and 60) answers a different question.

</details>

---

## 58.5 Starters are not full years (20 min)

**Bug of the day.** Each year's cost is the number on Renavex at year end times a full year's cost.

```r
# Day 58.5 bug: each year's cost is the number on Renavex at the END of the year times a full year's cost,
# as if everyone who started during the year had been on Renavex since January.
source("r/econ.R")
par <- read.csv("docs/m5_bia_uptake_params.csv")
u <- uptake_months(eligible_at_listing("ON"), par$a, par$tau)
cost <- plan_cost_year("ON")[["plan"]]
right <- tapply(u$patient_months, u$year, sum) / 12 * cost
wrong <- tapply(u$treated, u$year, function(x) tail(x, 1)) * cost
for (y in 1:3) cat(sprintf("year %d: from patient-months %s; year-end count x full year %s (%+.0f%%)\n", y, dollars(right[[y]]), dollars(wrong[[y]]),
                           100 * (wrong[[y]] / right[[y]] - 1)))
cat(sprintf("three years: %s vs %s\n", dollars(sum(right)), dollars(sum(wrong))))
```

```text
year 1: from patient-months 7,812,682; year-end count x full year 18,607,996 (+138%)
year 2: from patient-months 30,254,984; year-end count x full year 41,467,566 (+37%)
year 3: from patient-months 51,599,702; year-end count x full year 61,202,117 (+19%)
three years: 89,667,368 vs 121,277,679
```

Year 1 is overstated by 138%, and three years by 35%. Someone who starts in November costs the plan two months, not twelve. Monthly bookkeeping, or at least a half-year convention for starters, is the fix.

---

## 58.6 Truth check (20 min)

Day 57 found that the lab-based count misses about 7% of the truly eligible. With the true count:

```r
# Day 58 truth check: the budget impact with the truly eligible population (true eGFR 20-60 on 1 January
# 2026, Day 57's truth check) instead of the lab-based count, holding everything else fixed.
source("r/econ.R")
tr <- read.csv("data/truth/rwe_truth.csv")
pers <- read.csv("data/persons.csv")[, c("person_id", "province")]
el <- rbind(read.csv("data/drug_plan_eligibility.csv"), read.csv("data/drug_plan_eligibility_updates.csv"))
el <- el[el$plan_id %in% c("ODB-65", "ODB-65L", "ODB-SA", "OHIP+", "RAMQ-PUB", "RAMQ-SA") & as.Date(el$start_date) <= as.Date("2026-01-01") &
         (is.na(el$end_date) | el$end_date == "" | as.Date(el$end_date) >= as.Date("2026-01-01")), ]
t <- merge(tr[tr$egfr0 >= 20 & tr$egfr0 <= 60, ], pers, by = "person_id")
t <- t[t$person_id %in% el$person_id, ]
pop <- read.csv("docs/m5_bia_population.csv"); res <- read.csv("docs/m5_bia_results.csv")
cat(sprintf("%-4s%16s%16s%18s%18s\n", "", "eligible (labs)", "eligible (true)", "3-yr BI (labs)", "3-yr BI (true)"))
for (pv in c("ON", "QC")) {
  true_n <- 40 * sum(t$province == pv)
  e0 <- true_n / (1 + 0.0304)^(c(ON = 3, QC = -1)[[pv]] / 12)
  cat(sprintf("%-4s%16s%16s%18s%18s\n", pv, dollars(sum(pop$people[pop$province == pv])), dollars(true_n),
              dollars(sum(res$budget_impact[res$province == pv])), dollars(sum(bia_years(pv, e0 = e0)$budget_impact))))
}
```

```text
     eligible (labs) eligible (true)    3-yr BI (labs)    3-yr BI (true)
ON           167,440         176,600        89,667,368        94,572,726
QC           106,800         112,240        51,169,782        53,776,183
```

The budget impact rises 5% in each province, the same as the "eligible +5%" scenario. The case definition is one of the uncertainties a BIA should show.

---

## 58.7 Mini-project: the budget impact report (50 min)

```r
# Day 58.7 mini-project: the budget impact results as a drug plan reads them: each year, each plan, the
# base case and the scenarios (docs/m5_bia_report.md).
source("r/econ.R")
r <- read.csv("docs/m5_bia_results.csv"); s <- read.csv("docs/m5_bia_scenarios.csv")
d <- function(x) trimws(dollars(x)); m <- function(x) sprintf("$%.1f M", x / 1e6)
md <- c("# Budget impact of listing Renavex: Ontario Drug Benefit and RAMQ public plan (course exercise)", "",
        "Drug plan perspective; Renavex added to current care; plan cost = pharmacy total (ingredient, markup, four dispensing fees) less members' co-payments; not discounted or inflated. Course data: invented.", "",
        "| Plan | Year | Eligible (mean) | Patient-years on Renavex | Plan cost per patient-year | Budget impact |", "|---|---|---|---|---|---|",
        sprintf("| %s | %d | %s | %s | %s | %s |", r$province, r$year, d(r$eligible), d(r$patient_years), d(r$cost_per_patient_year), m(r$budget_impact)),
        sprintf("| **Ontario, 3 years** | | | | | **%s** |", m(sum(r$budget_impact[r$province == "ON"]))),
        sprintf("| **Quebec, 3 years** | | | | | **%s** |", m(sum(r$budget_impact[r$province == "QC"]))), "",
        "| Scenario (3-year total) | Ontario | Change | Quebec | Change |", "|---|---|---|---|---|",
        sprintf("| %s | %s | %+.0f%% | %s | %+.0f%% |", s$scenario, m(s$ON), 100 * s$ON_change, m(s$QC), 100 * s$QC_change), "",
        "Uptake is the largest uncertainty; a negotiated price is the largest lever. Health care offsets (fewer dialysis years, other care) are a health system view, not a drug plan saving, and are small in three years.")
writeLines(md, "docs/m5_bia_report.md")
cat(md, sep = "\n")
```

```markdown
# Budget impact of listing Renavex: Ontario Drug Benefit and RAMQ public plan (course exercise)

Drug plan perspective; Renavex added to current care; plan cost = pharmacy total (ingredient, markup, four dispensing fees) less members' co-payments; not discounted or inflated. Course data: invented.

| Plan | Year | Eligible (mean) | Patient-years on Renavex | Plan cost per patient-year | Budget impact |
|---|---|---|---|---|---|
| ON | 1 | 168,494 | 3,093 | 2,526 | $7.8 M |
| ON | 2 | 173,616 | 11,976 | 2,526 | $30.3 M |
| ON | 3 | 178,894 | 20,426 | 2,526 | $51.6 M |
| QC | 1 | 108,551 | 1,992 | 2,238 | $4.5 M |
| QC | 2 | 111,851 | 7,716 | 2,238 | $17.3 M |
| QC | 3 | 115,251 | 13,159 | 2,238 | $29.4 M |
| **Ontario, 3 years** | | | | | **$89.7 M** |
| **Quebec, 3 years** | | | | | **$51.2 M** |

| Scenario (3-year total) | Ontario | Change | Quebec | Change |
|---|---|---|---|---|
| base case | $89.7 M | +0% | $51.2 M | +0% |
| uptake 25% faster | $110.6 M | +23% | $63.1 M | +23% |
| uptake 25% slower | $68.1 M | -24% | $38.9 M | -24% |
| adoption twice as slow (tau x 2) | $73.3 M | -18% | $41.8 M | -18% |
| stopping 2.4% a month | $80.2 M | -11% | $45.8 M | -11% |
| eligible +5% (labs miss true eGFR 20-60) | $94.2 M | +5% | $53.7 M | +5% |
| price 30% lower (negotiated) | $62.1 M | -31% | $33.6 M | -34% |
| 10% would otherwise start a generic SGLT2 | $88.3 M | -2% | $50.5 M | -1% |
| health care offsets (health system view) | $65.1 M | -27% | $35.7 M | -30% |

Uptake is the largest uncertainty; a negotiated price is the largest lever. Health care offsets (fewer dialysis years, other care) are a health system view, not a drug plan saving, and are small in three years.
```

> **Why it matters at work:** consultancies deliver BIAs as Excel models with a short report, and drug plan analysts at the Ontario Ministry of Health, RAMQ and the pCPA rebuild them to test the sponsor's inputs. Being able to build a clean, formula-driven workbook, and to prove it matches your code, is a skill that job postings in market access name explicitly.
>
> **Where you'll meet this:** sponsors' BIA submissions to CDA-AMC and the pCPA; provincial drug plan forecasts; consulting deliverables

---

## 58.8 Check it in Python: recalculate the workbook (15 min)

```python
"""Day 58: recalculate the Excel workbook with LibreOffice and compare its results with R's, to the cent."""

import os
import shutil
import subprocess
import tempfile

import openpyxl
import pandas as pd

tmp = tempfile.mkdtemp()
src = os.path.join(tmp, "in.xlsx")
shutil.copy("docs/m5_bia_workbook.xlsx", src)
out = os.path.join(tmp, "out")
subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", out, src],
               check=True, capture_output=True, timeout=180)
ws = openpyxl.load_workbook(os.path.join(out, "in.xlsx"), data_only=True)["Results"]
xl = pd.DataFrame([[c.value for c in row] for row in ws.iter_rows(min_row=2, max_row=7, max_col=5)],
                  columns=["province", "year", "patient_years", "cost", "budget_impact"])
r = pd.read_csv("docs/m5_bia_results.csv")
diff = (xl.budget_impact.astype(float) - r.budget_impact).abs().max()
print(xl.assign(budget_impact=xl.budget_impact.astype(float).round(2)).to_string(index=False))
print(f"largest difference from R: ${diff:.6f}; total {float(ws['E8'].value):,.2f} vs R {r.budget_impact.sum():,.2f}")
shutil.rmtree(tmp)
```

```text
province  year  patient_years       cost  budget_impact
      ON     1    3092.639617 2526.21807     7812682.08
      ON     2   11976.394515 2526.21807    30254984.23
      ON     3   20425.672032 2526.21807    51599701.77
      QC     1    1992.400471 2237.70412     4458402.74
      QC     2    7715.665911 2237.70412    17265377.40
      QC     3   13159.023879 2237.70412    29446001.95
largest difference from R: $0.000000; total 140,837,150.18 vs R 140,837,150.18
```

LibreOffice opens the workbook, computes every formula, and saves the values. The six results match R's to the cent. A workbook built from code and checked against it cannot drift from the analysis it reports.

### 58.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 58: budget impact by plan and year, scenarios and the Excel workbook"
```

### Day 58 checklist

- [ ] I cost a patient-year as the plan pays it: pharmacy total less members' co-payments, by plan mix
- [ ] I report the budget impact by 12-month year and plan, not discounted or inflated
- [ ] I run the scenarios a plan asks for: uptake, price, displacement, population, offsets
- [ ] I build the model in Excel with named inputs and live formulas, and check it against my code
- [ ] I cost starters for the months they are treated, not a full year

## Bloc français (30 min)

**Thème : les résultats de l'analyse d'impact budgétaire.**

> L'inscription de Renavex coûterait au régime public d'assurance médicaments du Québec environ 51 millions de dollars sur trois ans. Les coûts ne sont ni actualisés ni ajustés pour l'inflation. Le taux d'adoption est la principale source d'incertitude, et le prix négocié est le principal levier.

| Français | English |
|---|---|
| l'impact budgétaire net | the net budget impact |
| le coût du médicament | the drug cost |
| la marge du grossiste | the wholesaler's markup |
| les honoraires du pharmacien | the pharmacist's dispensing fee |
| la contribution de la personne assurée | the member's co-payment |
| le scénario de référence | the base case |
| l'analyse de scénarios | scenario analysis |
| le déplacement (d'un autre traitement) | displacement |
| les économies compensatoires | cost offsets |
| le classeur Excel | the Excel workbook |
| la cellule d'entrée | the input cell |
| l'entente d'inscription | the listing agreement |

**Exercices**

1. Translate: "A 30% lower price reduces Quebec's budget impact by 34%, because members' contributions are capped."
2. Translate: « Les économies compensatoires ne figurent pas dans le budget du régime d'assurance médicaments. »
3. In three French sentences, present the Ontario results to a ministry manager.

<details><summary>Réponses</summary>

1. *Un prix inférieur de 30 % réduit l'impact budgétaire au Québec de 34 %, parce que la contribution des personnes assurées est plafonnée.*
2. "Cost offsets do not appear in the drug plan's budget."
3. Example: *L'inscription de Renavex coûterait au Programme de médicaments de l'Ontario environ 7,8 millions de dollars la première année, 30,3 millions la deuxième et 51,6 millions la troisième. Ces montants augmentent avec l'adoption du médicament par les prescripteurs. Une baisse de prix de 32 % ramènerait le total sur trois ans à 60 millions.*

</details>

---

# DAY 59 — CHEERS 2022 and Critical Appraisal of Economic Evaluations

Reviewers at CDA-AMC and INESSS, journal referees and consultants spend much of their time reading other people's economic evaluations. Two questions structure that reading. Is the evaluation *reported* completely enough to judge? And is it *right*? CHEERS 2022 (Husereau and colleagues, 2022) answers the first: 28 items an economic evaluation report should contain. The second needs the methods of this whole module. Today you appraise an invented sponsor summary of Renavex both ways, and check your appraisal against an answer key.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 59.1 Reporting and appraisal |
| 0:25 – 1:00 | 59.2 The CHEERS 2022 checklist |
| 1:00 – 1:15 | Break |
| 1:15 – 1:45 | 59.3 A keyword screen |
| 1:45 – 2:30 | 59.4 Read it: item by item, then critically |
| 2:30 – 2:45 | Break |
| 2:45 – 3:10 | 59.5 Truth check |
| 3:10 – 3:30 | 59.6 Mentioned is not reported |
| 3:30 – 4:30 | 59.7 Mini-project: the appraisal note |
| 4:30 – 4:45 | 59.8 Check it in Python |
| 4:45 – 5:00 | 59.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 59.1 Reporting and appraisal (25 min)

- **A reporting checklist** (CHEERS) asks whether a reader can find each piece of information. Is the perspective stated? Is the discount rate given, with a reason?
- **An appraisal checklist** asks whether each choice was right for the decision. Is the perspective the reference case's? Is the horizon long enough? Is the comparator current care?

The classic appraisal tools are Drummond's checklist for economic evaluations and Philips's checklist for decision models. For a Canadian submission, the CDA-AMC reference case (Days 47–48) is the standard. A perfectly reported evaluation can still be wrong, and a well-designed one can be so badly reported that nobody can tell.

The CHEERS 2022 statement replaced the 2013 version. It applies to any form of health economic evaluation, including cost analyses. The 2013 checklist had 24 items; the 2022 one has 28. New items cover health economic analysis plans, model availability, distributional effects and engagement with patients and others affected by the study.

---

## 59.2 The CHEERS 2022 checklist (35 min)

The course's version holds each item's topic name and a one-line paraphrase of what it asks. Read the statement itself for the official wording and the Explanation and Elaboration report for examples.

```r
# CHEERS 2022 (Husereau et al., 2022): the 28 reporting items, a keyword screen and assessment helpers.
# Topic names follow the statement; the one-line "asks" are the course's paraphrases, not the official text.

cheers_items <- function() {
  d <- data.frame(item = 1:28, section = c("Title", "Abstract", "Introduction", rep("Methods", 18), rep("Results", 4), "Discussion",
                                          "Other relevant information", "Other relevant information"),
    topic = c("Title", "Abstract", "Background and objectives", "Health economic analysis plan", "Study population", "Setting and location",
              "Comparators", "Perspective", "Time horizon", "Discount rate", "Selection of outcomes", "Measurement of outcomes",
              "Valuation of outcomes", "Measurement and valuation of resources and costs", "Currency, price date, and conversion",
              "Rationale and description of model", "Analytics and assumptions", "Characterising heterogeneity",
              "Characterising distributional effects", "Characterising uncertainty",
              "Approach to engagement with patients and others affected by the study", "Study parameters", "Summary of main results",
              "Effect of uncertainty", "Effect of engagement with patients and others affected by the study",
              "Study findings, limitations, generalisability, and current knowledge", "Source of funding", "Conflicts of interest"),
    asks = c("say it is an economic evaluation and name what is compared", "a structured summary: context, methods, results, alternative analyses",
             "context, question and why it matters to a decision", "whether an analysis plan existed and where to find it",
             "who the population is (age, clinical and social characteristics)", "the context that could change the findings",
             "what is compared and why those", "whose costs count and why", "how long and why that is long enough",
             "the rate(s) and why", "which outcomes measure benefit and harm", "how those outcomes were measured",
             "whose preferences and which method valued them", "how resources were counted and costs valued",
             "dates of quantities and prices, currency, conversions", "the model, why it was used, and whether others can get it",
             "how data were analysed or transformed, extrapolated, and the model validated", "how results vary by subgroup",
             "who gains and who pays, or equity adjustments", "how each source of uncertainty was characterised",
             "how patients, public or stakeholders shaped the design", "every input with ranges, distributions and sources",
             "mean costs and outcomes by option and the summary measure", "how uncertainty, discount rate and horizon change the findings",
             "what that engagement changed", "findings, limitations, equity or ethics not captured, and implications",
             "who paid and what role they had", "the authors' conflicts of interest"),
    pattern = c("^#.*(cost.?(effectiveness|utility)|economic evaluation)", "^#+ *[0-9. ]*(summary|abstract)", "^#+ *[0-9. ]*(background|introduction)",
                "analysis plan", "population", "setting|province|ontario|quebec", "comparator", "perspective", "horizon", "discount",
                "qaly|life.?year", "eq-5d|hui|sf-6d", "value set|tariff|preference weight", "unit cost|costs",
                "canadian dollars|\\bcad\\b|20[0-9]{2} dollars|price (year|date)", "model", "extrapolat|validat", "subgroup|heterogene",
                "distribution(al)? effect|equity|income quintile", "sensitivity analys|probabilistic|uncertainty", "engag|patient partner",
                "^#+ *[0-9. ]*(inputs|parameters)|parameter", "^#+ *[0-9. ]*(results|summary of main results)", "most sensitive|acceptability|scenario", "engag",
                "limitation", "fund", "conflict|competing interest"))
  d
}
```

```r
# Day 59.2: the CHEERS 2022 checklist, 28 items in seven sections (docs/m5_cheers_items.csv).
source("r/cheers.R")
it <- cheers_items()
write.csv(it[, c("item", "section", "topic", "asks")], "docs/m5_cheers_items.csv", row.names = FALSE)
for (s in unique(it$section)) {
  cat(sprintf("\n%s\n", s))
  for (i in which(it$section == s)) cat(sprintf("  %2d %-58s %s\n", it$item[i], substr(it$topic[i], 1, 58), it$asks[i]))
}
cat(sprintf("\n%d items; items new since CHEERS 2013 include 4 (analysis plan), 19 (distributional effects), 21 and 25 (engagement)\n", nrow(it)))
```

```text

Title
   1 Title                                                      say it is an economic evaluation and name what is compared

Abstract
   2 Abstract                                                   a structured summary: context, methods, results, alternative analyses

Introduction
   3 Background and objectives                                  context, question and why it matters to a decision

Methods
   4 Health economic analysis plan                              whether an analysis plan existed and where to find it
   5 Study population                                           who the population is (age, clinical and social characteristics)
   6 Setting and location                                       the context that could change the findings
   7 Comparators                                                what is compared and why those
   8 Perspective                                                whose costs count and why
   9 Time horizon                                               how long and why that is long enough
  10 Discount rate                                              the rate(s) and why
  11 Selection of outcomes                                      which outcomes measure benefit and harm
  12 Measurement of outcomes                                    how those outcomes were measured
  13 Valuation of outcomes                                      whose preferences and which method valued them
  14 Measurement and valuation of resources and costs           how resources were counted and costs valued
  15 Currency, price date, and conversion                       dates of quantities and prices, currency, conversions
  16 Rationale and description of model                         the model, why it was used, and whether others can get it
  17 Analytics and assumptions                                  how data were analysed or transformed, extrapolated, and the model validated
  18 Characterising heterogeneity                               how results vary by subgroup
  19 Characterising distributional effects                      who gains and who pays, or equity adjustments
  20 Characterising uncertainty                                 how each source of uncertainty was characterised
  21 Approach to engagement with patients and others affected b how patients, public or stakeholders shaped the design

Results
  22 Study parameters                                           every input with ranges, distributions and sources
  23 Summary of main results                                    mean costs and outcomes by option and the summary measure
  24 Effect of uncertainty                                      how uncertainty, discount rate and horizon change the findings
  25 Effect of engagement with patients and others affected by  what that engagement changed

Discussion
  26 Study findings, limitations, generalisability, and current findings, limitations, equity or ethics not captured, and implications

Other relevant information
  27 Source of funding                                          who paid and what role they had
  28 Conflicts of interest                                      the authors' conflicts of interest

28 items; items new since CHEERS 2013 include 4 (analysis plan), 19 (distributional effects), 21 and 25 (engagement)
```

Two items are often misread:

- **Item 4** asks only *whether* a health economic analysis plan existed. "No plan was written" is a complete report of item 4.
- **Items 21 and 25** (engagement) are likewise reported by saying that no engagement took place.

CHEERS asks for transparency, not for every method to be used.

---

## 59.3 A keyword screen (30 min)

The sponsor's summary (data/sponsor_cea_summary.md, invented) is one page. A keyword screen finds where each topic is mentioned, so a reviewer knows where to read.

```r
# Keyword screen: for each item, the first line of `text` that matches its pattern (case-insensitive), or NA.
# A hit means only that the topic is mentioned; whether it is adequately reported needs a reader.
cheers_screen <- function(text) {
  it <- cheers_items()
  it$first_match <- sapply(it$pattern, function(p) {
    hit <- grep(p, text, ignore.case = TRUE, perl = TRUE)
    if (length(hit)) substr(trimws(text[hit[1]]), 1, 70) else NA_character_
  })
  it$mentioned <- !is.na(it$first_match)
  it
}
```

```r
# Day 59.3: a keyword screen of the sponsor's summary (data/sponsor_cea_summary.md): which CHEERS topics
# does it mention at all? A first pass that tells a reviewer where to read, not a verdict.
source("r/cheers.R")
txt <- readLines("data/sponsor_cea_summary.md")
s <- cheers_screen(txt)
for (i in seq_len(nrow(s))) cat(sprintf("%2d %-44s %s\n", s$item[i], substr(s$topic[i], 1, 44), ifelse(s$mentioned[i], paste0("found: ", s$first_match[i]), "-- not found")))
cat(sprintf("\nmentioned: %d of 28\n", sum(s$mentioned)))
```

```text
 1 Title                                        -- not found
 2 Abstract                                     found: ## Summary
 3 Background and objectives                    found: ## Background
 4 Health economic analysis plan                -- not found
 5 Study population                             found: **Population.** Adults in the Renavex trial: mean age 66, mean eGFR 42
 6 Setting and location                         found: **Setting.** Canada.
 7 Comparators                                  found: **Comparator.** Placebo added to standard care, as in the trial.
 8 Perspective                                  found: **Perspective.** Societal.
 9 Time horizon                                 found: **Time horizon.** Ten years: the trial's follow-up of up to three year
10 Discount rate                                found: **Discounting.** Costs and outcomes are discounted at 1.5% a year.
11 Selection of outcomes                        found: Over 10 years, Renavex added to standard care gains 0.31 QALYs at an e
12 Measurement of outcomes                      found: life was measured with the EQ-5D-5L at baseline, 12 and 24 months in t
13 Valuation of outcomes                        -- not found
14 Measurement and valuation of resources and c found: **Discounting.** Costs and outcomes are discounted at 1.5% a year.
15 Currency, price date, and conversion         -- not found
16 Rationale and description of model           found: **Model.** A Markov model with three health states (chronic kidney dis
17 Analytics and assumptions                    -- not found
18 Characterising heterogeneity                 -- not found
19 Characterising distributional effects        -- not found
20 Characterising uncertainty                   found: **Uncertainty.** One-way sensitivity analyses varied each input by plu
21 Approach to engagement with patients and oth -- not found
22 Study parameters                             found: ## Inputs
23 Summary of main results                      found: ## Results
24 Effect of uncertainty                        found: The result was most sensitive to the cost of dialysis and the hazard r
25 Effect of engagement with patients and other -- not found
26 Study findings, limitations, generalisabilit -- not found
27 Source of funding                            found: *This analysis was funded by the manufacturer of Renavex.*
28 Conflicts of interest                        -- not found

mentioned: 17 of 28
```

The screen is useful for one thing: it lists the topics that are absent. The 11 items not found are worth a question to the sponsor. The 17 found are only *mentioned*.

---

## 59.4 Read it: item by item, then critically (45 min)

The course's assessment of each item is in `day59/assessment_sponsor.csv`, with a note explaining each judgement. Then comes the appraisal: whether what is reported is right.

```r
# Day 59.4: the course's item-by-item assessment (day59/assessment_sponsor.csv), then the critical
# appraisal: what is reported is not the same as what is right.
source("r/cheers.R")
a <- merge(cheers_items()[, c("item", "topic")], read.csv("day59/assessment_sponsor.csv"), by = "item")
print(table(factor(a$status, c("reported", "partial", "not reported"))))
cat("\nNot reported:\n"); for (i in which(a$status == "not reported")) cat(sprintf("  %2d %s\n", a$item[i], a$topic[i]))
txt <- readLines("data/sponsor_cea_summary.md")
num <- function(p) as.numeric(gsub("[$,]", "", regmatches(txt, regexpr(p, txt))[1]))
cat("\nAppraisal of what is reported, against the course's evidence:\n")
cat(sprintf("  ICER check: %s / %.2f = %s per QALY (reported %s)\n", "$3,420", 0.31, format(round(3420 / 0.31), big.mark = ","), "$11,032"))
y <- read.csv("docs/m5_unit_costs.csv")
cat(sprintf("  dialysis: sponsor $95,000 a year; Day 51-52 complete year %s (ON), %s (QC): overstates the savings Renavex earns\n",
            format(round(y$on[y$item == "complete dialysis year"]), big.mark = ","), format(round(y$qc[y$item == "complete dialysis year"]), big.mark = ",")))
cat("  comparator: placebo only; CDA-AMC's reference case compares with current care (Day 44: SGLT2 inhibitors are on the frontier)\n")
cat("  horizon: 10 years for a lifelong disease; reference case is a lifetime horizon (Day 47)\n")
cat("  perspective: 'societal' but only health care costs listed; the payer perspective is the reference case\n")
cat("  uncertainty: one-way +/-20% only; the reference case is probabilistic (Day 48)\n")
```

```text

    reported      partial not reported 
           7           11           10 

Not reported:
   1 Title
   4 Health economic analysis plan
  13 Valuation of outcomes
  15 Currency, price date, and conversion
  17 Analytics and assumptions
  18 Characterising heterogeneity
  19 Characterising distributional effects
  21 Approach to engagement with patients and others affected by the study
  25 Effect of engagement with patients and others affected by the study
  28 Conflicts of interest

Appraisal of what is reported, against the course's evidence:
  ICER check: $3,420 / 0.31 = 11,032 per QALY (reported $11,032)
  dialysis: sponsor $95,000 a year; Day 51-52 complete year 64,615 (ON), 61,294 (QC): overstates the savings Renavex earns
  comparator: placebo only; CDA-AMC's reference case compares with current care (Day 44: SGLT2 inhibitors are on the frontier)
  horizon: 10 years for a lifelong disease; reference case is a lifetime horizon (Day 47)
  perspective: 'societal' but only health care costs listed; the payer perspective is the reference case
  uncertainty: one-way +/-20% only; the reference case is probabilistic (Day 48)
```

The summary reports 7 items fully, 11 partly and 10 not at all. The appraisal finds problems that no reporting checklist would flag:

- **Comparator:** placebo only, when SGLT2 inhibitors are current care and sit on the efficiency frontier (Day 44).
- **Horizon:** ten years for a lifelong disease.
- **Dialysis cost:** $95,000 a year against the course's complete costing of about $64,600 (Day 51). That inflates the savings from every dialysis year Renavex delays.
- **Perspective:** labelled "societal" while counting only health care costs.
- **Uncertainty:** one-way analyses only.

Each of these is about choices, not about reporting.

**Try it (15 min).** Screen our own within-trial write-ups from Days 53 to 55 against CHEERS. What would the capstone report need to add?

<details><summary>Solution</summary>

```r
# Day 59 Try it: screen our own within-trial write-ups (Days 53-55) against CHEERS. What is missing before
# they could be the capstone report?
source("r/cheers.R")
txt <- unlist(lapply(c("docs/m5_within_trial.md", "docs/m5_within_trial_uncertainty.md", "docs/m5_nb_regression.md"), readLines))
s <- cheers_screen(txt)
cat(sprintf("mentioned: %d of 28\nnot found:\n", sum(s$mentioned)))
for (i in which(!s$mentioned)) cat(sprintf("  %2d %s\n", s$item[i], s$topic[i]))
```

```text
mentioned: 7 of 28
not found:
   2 Abstract
   3 Background and objectives
   4 Health economic analysis plan
   5 Study population
   6 Setting and location
   7 Comparators
   8 Perspective
   9 Time horizon
  12 Measurement of outcomes
  13 Valuation of outcomes
  15 Currency, price date, and conversion
  17 Analytics and assumptions
  19 Characterising distributional effects
  21 Approach to engagement with patients and others affected by the study
  22 Study parameters
  23 Summary of main results
  24 Effect of uncertainty
  25 Effect of engagement with patients and others affected by the study
  26 Study findings, limitations, generalisability, and current knowledge
  27 Source of funding
  28 Conflicts of interest
```

Only 7 of 28 topics appear. The Day 53–55 tables were results tables, not reports. The capstone (Day 60) is written to the CHEERS structure so that all 28 items have a home, including the "nothing to report" items: analysis plan, distributional effects and engagement.

</details>

---

## 59.5 Truth check (25 min)

The generator wrote an answer key with the summary (data/truth/sponsor_cea_key.csv).

```r
# Day 59 truth check: the course's assessment and the keyword screen against the generator's answer key
# (data/truth/sponsor_cea_key.csv).
source("r/cheers.R")
key <- read.csv("data/truth/sponsor_cea_key.csv"); a <- read.csv("day59/assessment_sponsor.csv")
s <- cheers_screen(readLines("data/sponsor_cea_summary.md"))
g <- agreement(a$status, key$status)
cat(sprintf("course assessment vs key: %d of 28 agree, kappa %.2f\n", round(28 * g[["agree"]]), g[["kappa"]]))
for (i in which(a$status != key$status)) cat(sprintf("  item %d: course '%s', key '%s' (%s)\n", i, a$status[i], key$status[i], key$note[i]))
scr <- ifelse(s$mentioned, "reported", "not reported")
g2 <- agreement(scr, key$status)
cat(sprintf("keyword screen vs key: %d of 28 agree, kappa %.2f\n", round(28 * g2[["agree"]]), g2[["kappa"]]))
cat(sprintf("keyword screen sees 'not reported' items as present: %d of %d\n", sum(s$mentioned & key$status == "not reported"), sum(key$status == "not reported")))
```

```text
course assessment vs key: 27 of 28 agree, kappa 0.95
  item 2: course 'partial', key 'reported' (structured summary of context, methods and results)
keyword screen vs key: 18 of 28 agree, kappa 0.48
keyword screen sees 'not reported' items as present: 0 of 10
```

The course's assessment agrees with the key on 27 of 28 items (kappa 0.95). The one disagreement is item 2: the course marked the summary "partial" because it omits the perspective and the uncertainty analysis, while the key accepts it. Reasonable reviewers disagree at the margins, which is why appraisals are often checked by a second reviewer. The keyword screen agrees on only 18 items (kappa 0.48). It never mistakes an absent item for a present one here, but it cannot tell partial from complete.

---

## 59.6 Mentioned is not reported (20 min)

**Bug of the day.** The keyword screen's hits are reported as "CHEERS items reported".

```r
# Day 59.6 bug: the keyword screen's hits are reported as "CHEERS items reported", so the sponsor's summary
# looks nearly complete.
source("r/cheers.R")
s <- cheers_screen(readLines("data/sponsor_cea_summary.md"))
a <- read.csv("day59/assessment_sponsor.csv")
cat(sprintf("keyword screen: %d of 28 'reported'\nread by a reviewer: %d reported, %d partial, %d not reported\n", sum(s$mentioned),
            sum(a$status == "reported"), sum(a$status == "partial"), sum(a$status == "not reported")))
fp <- s$item[s$mentioned & a$status[match(s$item, a$item)] == "partial"]
cat(sprintf("mentioned but only partly reported: %d items (%s)\n", length(fp), paste(fp, collapse = ", ")))
```

```text
keyword screen: 17 of 28 'reported'
read by a reviewer: 7 reported, 11 partial, 10 not reported
mentioned but only partly reported: 10 items (2, 6, 7, 8, 10, 14, 16, 20, 22, 24)
```

The summary would "report 17 of 28 items". In fact 10 of those 17 are only partly reported: a discount rate with no reason, a comparator with no justification, parameters with no ranges. Automated screens, including AI tools, are good at finding where something is said. They are not good at judging whether enough was said. Use them to direct reading, never to score.

---

## 59.7 Mini-project: the appraisal note (60 min)

Write the note a CDA-AMC or INESSS reviewer would send. It should contain the CHEERS table, the critical issues with the likely direction of each on the ICER, and the questions for the sponsor.

```r
# Day 59.7 mini-project: the appraisal note a CDA-AMC or INESSS reviewer would write about the sponsor's
# summary: the CHEERS table, the critical issues with the direction each pushes the ICER, and questions.
source("r/cheers.R")
a <- merge(cheers_items()[, c("item", "section", "topic")], read.csv("day59/assessment_sponsor.csv"), by = "item")
md <- c("# Appraisal of the sponsor's Renavex cost-utility summary (course exercise)", "",
        sprintf("CHEERS 2022: %d items reported, %d partly, %d not reported.", sum(a$status == "reported"), sum(a$status == "partial"), sum(a$status == "not reported")), "",
        "| # | Item | Status | Note |", "|---|---|---|---|",
        sprintf("| %d | %s | %s | %s |", a$item, a$topic, a$status, a$note), "",
        "## Critical issues", "",
        "| Issue | Sponsor | Reference case / evidence | Likely effect on the ICER |", "|---|---|---|---|",
        "| Comparator | placebo + standard care | current care includes SGLT2 inhibitors (Day 44) | understated: the relevant comparison is against a cheaper effective option |",
        "| Time horizon | 10 years | lifetime (CDA-AMC reference case) | uncertain direction: longer horizon adds drug years and dialysis savings |",
        "| Dialysis cost | $95,000 a year | about $64,600 (ON) and $61,300 (QC) complete year (Days 51-52) | understated: savings from avoided dialysis are inflated |",
        "| Perspective | 'societal', health care costs only | publicly funded health care payer | mislabelled; payer results needed |",
        "| Uncertainty | one-way +/-20% | probabilistic, CEAC, scenarios (Day 48) | unknown probability of cost-effectiveness |", "",
        "## Questions for the sponsor", "",
        "1. Provide the analysis against current care, including SGLT2 inhibitors, in the CDA-AMC reference case (payer perspective, lifetime, probabilistic).",
        "2. Give the source, year and currency of every unit cost; justify the dialysis cost.",
        "3. Name the EQ-5D-5L value set and describe extrapolation beyond the trial.",
        "4. State whether an analysis plan existed, and the funder's role, conflicts of interest and any patient engagement.")
writeLines(md, "docs/m5_sponsor_appraisal.md")
cat(md, sep = "\n")
```

```markdown
# Appraisal of the sponsor's Renavex cost-utility summary (course exercise)

CHEERS 2022: 7 items reported, 11 partly, 10 not reported.

| # | Item | Status | Note |
|---|---|---|---|
| 1 | Title | not reported | title "Renavex: value for Canadian patients" does not say it is an economic evaluation or name the comparator |
| 2 | Abstract | partial | summary gives results but not the perspective or the analyses of uncertainty |
| 3 | Background and objectives | reported | context and the payer's question |
| 4 | Health economic analysis plan | not reported | no mention of an analysis plan |
| 5 | Study population | reported | trial population described |
| 6 | Setting and location | partial | "Canada" only |
| 7 | Comparators | partial | placebo only; no reason for leaving out SGLT2 inhibitors |
| 8 | Perspective | partial | societal stated without reason; costs listed are health care only |
| 9 | Time horizon | reported | ten years with a reason (but see appraisal: too short) |
| 10 | Discount rate | partial | 1.5% without a reason |
| 11 | Selection of outcomes | reported | QALYs |
| 12 | Measurement of outcomes | reported | EQ-5D-5L at three visits |
| 13 | Valuation of outcomes | not reported | no value set named |
| 14 | Measurement and valuation of resources and costs | partial | items named; no unit costs or sources |
| 15 | Currency, price date, and conversion | not reported | no currency year |
| 16 | Rationale and description of model | partial | states and cycle length; no rationale or availability |
| 17 | Analytics and assumptions | not reported | no extrapolation or validation methods |
| 18 | Characterising heterogeneity | not reported | no subgroups |
| 19 | Characterising distributional effects | not reported | nothing on distribution |
| 20 | Characterising uncertainty | partial | one-way only |
| 21 | Approach to engagement with patients and others affected by the study | not reported | nothing |
| 22 | Study parameters | partial | values without ranges or sources |
| 23 | Summary of main results | reported | costs and QALYs by arm and the ICER |
| 24 | Effect of uncertainty | partial | one-way described in words only |
| 25 | Effect of engagement with patients and others affected by the study | not reported | nothing |
| 26 | Study findings, limitations, generalisability, and current knowledge | partial | no limitations |
| 27 | Source of funding | reported | manufacturer funded |
| 28 | Conflicts of interest | not reported | no statement |

## Critical issues

| Issue | Sponsor | Reference case / evidence | Likely effect on the ICER |
|---|---|---|---|
| Comparator | placebo + standard care | current care includes SGLT2 inhibitors (Day 44) | understated: the relevant comparison is against a cheaper effective option |
| Time horizon | 10 years | lifetime (CDA-AMC reference case) | uncertain direction: longer horizon adds drug years and dialysis savings |
| Dialysis cost | $95,000 a year | about $64,600 (ON) and $61,300 (QC) complete year (Days 51-52) | understated: savings from avoided dialysis are inflated |
| Perspective | 'societal', health care costs only | publicly funded health care payer | mislabelled; payer results needed |
| Uncertainty | one-way +/-20% | probabilistic, CEAC, scenarios (Day 48) | unknown probability of cost-effectiveness |

## Questions for the sponsor

1. Provide the analysis against current care, including SGLT2 inhibitors, in the CDA-AMC reference case (payer perspective, lifetime, probabilistic).
2. Give the source, year and currency of every unit cost; justify the dialysis cost.
3. Name the EQ-5D-5L value set and describe extrapolation beyond the trial.
4. State whether an analysis plan existed, and the funder's role, conflicts of interest and any patient engagement.
```

> **Why it matters at work:** critical appraisal is the core task of a pharmacoeconomist at CDA-AMC or INESSS and a common test in interviews at HEOR consultancies: "here is a submission, what would you ask?". The questions at the end of the note are the deliverable. Each names a missing analysis and the reference-case standard it should meet.
>
> **Where you'll meet this:** CDA-AMC reimbursement review reports (the "economic review" sections); INESSS avis; journal peer review; the CHEERS 2022 statement and its Explanation and Elaboration report

---

## 59.8 Check it in Python (15 min)

```python
"""Day 59: agreement and Cohen's kappa between the course's assessment and the answer key, in pandas."""

import pandas as pd

a = pd.read_csv("day59/assessment_sponsor.csv").status
k = pd.read_csv("data/truth/sponsor_cea_key.csv").status
t = pd.crosstab(a, k).reindex(index=["reported", "partial", "not reported"], columns=["reported", "partial", "not reported"], fill_value=0)
po = (a == k).mean()
pe = (t.sum(1) * t.sum(0)).sum() / len(a) ** 2
print(t.to_string())
print(f"agreement {po:.3f}, kappa {(po - pe) / (1 - pe):.3f}")
```

```text
status        reported  partial  not reported
status                                       
reported             7        0             0
partial              1       10             0
not reported         0        0            10
agreement 0.964, kappa 0.946
```

### 59.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 59: CHEERS 2022 checklist, keyword screen and appraisal of the sponsor's summary"
```

### Day 59 checklist

- [ ] I can tell a reporting checklist (CHEERS 2022) from an appraisal (reference case, Drummond, Philips)
- [ ] I know the 28 CHEERS 2022 items and that "none" is a complete report for items 4, 21 and 25
- [ ] I use a keyword screen to find absent topics, never to score reporting
- [ ] I appraise each reported choice against the reference case and state the direction of its likely bias
- [ ] I turn an appraisal into specific questions for the sponsor

## Bloc français (30 min)

**Thème : l'évaluation critique d'une analyse économique.**

> Le résumé du fabricant déclare un ratio de 11 032 $ par AVAQ gagnée. Toutefois, le comparateur est un placebo, l'horizon temporel est de dix ans seulement et le coût de la dialyse paraît surestimé. Plusieurs éléments de la liste CHEERS 2022 ne sont pas rapportés, dont l'année de référence des coûts et les conflits d'intérêts.

| Français | English |
|---|---|
| l'évaluation critique | critical appraisal |
| la liste de vérification CHEERS | the CHEERS checklist |
| l'élément (de la liste) | the item |
| rapporté, partiellement rapporté, non rapporté | reported, partly reported, not reported |
| le plan d'analyse économique | the health economic analysis plan |
| la mobilisation des patients | patient engagement |
| les effets distributifs | distributional effects |
| le conflit d'intérêts | the conflict of interest |
| la source de financement | the source of funding |
| le biais | bias |
| la question au fabricant | the question to the manufacturer |
| l'examen par un second évaluateur | second-reviewer check |

**Exercices**

1. Translate: "Saying that no analysis plan was written is a complete report of item 4."
2. Translate: « Le coût annuel de la dialyse utilisé par le fabricant surestime les économies attribuées à Renavex. »
3. Write two questions to the manufacturer in French.

<details><summary>Réponses</summary>

1. *Indiquer qu'aucun plan d'analyse n'a été rédigé suffit pour rapporter l'élément 4.*
2. "The annual cost of dialysis used by the manufacturer overstates the savings attributed to Renavex."
3. Example: *Veuillez fournir une analyse qui compare Renavex aux soins courants, y compris les inhibiteurs du SGLT2, selon le cas de référence de l'Agence des médicaments du Canada. Veuillez préciser la source, l'année et la devise de chaque coût unitaire, et justifier le coût annuel de la dialyse.*

</details>

---

# DAY 60 — Capstone: Within-Trial Cost-Utility Analysis and Three-Year Budget Impact

Module 5's capstone puts Days 51 to 59 together into one report: the within-trial cost-utility analysis of Renavex (Days 53–55) and the budget impact for both public drug plans (Days 57–58). It is written to the CHEERS 2022 structure (Day 59), with a workbook a drug plan can open, release checks, a truth check and SAS cost tables. This is the course's second writing sample: an economic evaluation report of the kind consultancies and agencies produce.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 60.1 The assignment |
| 0:20 – 1:00 | 60.2 One function, every output |
| 1:00 – 1:15 | Break |
| 1:15 – 2:15 | 60.3 Read the report |
| 2:15 – 2:35 | 60.4 Release checks |
| 2:35 – 2:50 | Break |
| 2:50 – 3:15 | 60.5 Truth check |
| 3:15 – 3:35 | 60.6 A discounted budget |
| 3:35 – 4:05 | 60.7 SAS cost tables |
| 4:05 – 4:20 | 60.8 Check it in Python |
| 4:20 – 4:50 | 60.9 Module 5 in review |
| 4:50 – 5:00 | 60.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 60.1 The assignment (20 min)

> Write the economic evaluation report for Renavex that the Ontario and Quebec drug plans would read next to the lifetime model. It should give the within-trial cost-utility result with its uncertainty, adjusted and by subgroup, and the three-year budget impact for each plan with scenarios. Report to CHEERS 2022 and give the plans a workbook they can change. Every number must come from code, and every claim must be checkable.

The capstone reuses Day 54's 400 bootstrap replicates (five minutes to rebuild) and recomputes everything else in about 15 seconds.

---

## 60.2 One function, every output (40 min)

```r
# Module 5 capstone (Day 60): a within-trial cost-utility analysis of Renavex and a three-year budget impact
# analysis for the Ontario Drug Benefit and the RAMQ public plan, written up to CHEERS 2022.
# build_m5() writes capstone/m5_output/. Course exercise: every number is from invented data.
source("r/econ.R")
source("r/cheers.R")

M5 <- list(out_dir = "capstone/m5_output", template = "capstone/m5_template.md", cheers = "capstone/m5_cheers.csv",
           bootstrap = "docs/m5_bootstrap.csv", scenarios = "docs/m5_bia_scenarios.csv", subgroups = "docs/m5_nb_subgroups.csv",
           m = 20, seed = 2026, rate_check = 0.015, bia_rate = 0)

money <- function(x) paste0(ifelse(x < 0, "-$", "$"), trimws(dollars(abs(x))))
mill <- function(x) sprintf("$%.1f million", x / 1e6)
md_table <- function(d) c(paste0("| ", paste(names(d), collapse = " | "), " |"), paste0("|", paste(rep("---", ncol(d)), collapse = "|"), "|"),
                          apply(d, 1, function(x) paste0("| ", paste(x, collapse = " | "), " |")))
fill <- function(template, values) {
  for (n in names(values)) template <- gsub(paste0("{", n, "}"), values[[n]], template, fixed = TRUE)
  template
}

within_trial_estimates <- function(cfg) {
  tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
  imps <- impute_items(w, m = cfg$m, seed = cfg$seed)
  est <- rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x), x$arm, ipcw(x))))
  disc <- rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x, rate = cfg$rate_check), x$arm, ipcw(x))))
  nb <- function(k, rhs) nb_regression(imps, k, rhs = rhs)
  adj <- "rx + age10 + egfr10 + u0"
  icer_adj <- uniroot(function(k) nb(k, adj)[["estimate"]], c(10000, 300000))$root
  o <- patient_outcomes(w)
  list(tr = tr, w = w, est = est, disc = disc, nb50 = nb(50000, adj), nb100 = nb(100000, adj), icer_adj = icer_adj,
       n_imputed = sum(w$complete & is.na(o$qaly + o$cost)))
}

build_m5 <- function(cfg = M5) {
  dir.create(cfg$out_dir, showWarnings = FALSE, recursive = TRUE)
  wt <- within_trial_estimates(cfg); e <- wt$est; tr <- wt$tr; w <- wt$w
  boot <- read.csv(cfg$bootstrap)
  ci <- function(x, f) paste(f(quantile(x, 0.025)), "to", f(quantile(x, 0.975)))
  fl <- fieller(e[["d_cost"]], e[["d_qaly"]], var(boot$d_cost), var(boot$d_qaly), cov(boot$d_cost, boot$d_qaly))
  ks <- seq(0, 200000, by = 5000); ac <- ceac_increments(boot$d_qaly, boot$d_cost, ks)
  quad <- table(factor(substr(quadrant(boot$d_cost, boot$d_qaly), 1, 2), levels = c("NE", "NW", "SE", "SW"))) / nrow(boot)
  main <- data.frame(Measure = c("QALYs", "Costs"), Placebo = c(sprintf("%.3f", e[["qaly_placebo"]]), money(e[["cost_placebo"]])),
                     Renavex = c(sprintf("%.3f", e[["qaly_renavex"]]), money(e[["cost_renavex"]])),
                     Increment = c(sprintf("%.4f", e[["d_qaly"]]), money(e[["d_cost"]])),
                     `95% interval (bootstrap)` = c(ci(boot$d_qaly, function(x) sprintf("%.4f", x)), ci(boot$d_cost, money)), check.names = FALSE)
  write.csv(data.frame(measure = c("qaly", "cost"), placebo = e[c("qaly_placebo", "cost_placebo")], renavex = e[c("qaly_renavex", "cost_renavex")],
                       increment = e[c("d_qaly", "d_cost")], low = c(quantile(boot$d_qaly, 0.025), quantile(boot$d_cost, 0.025)),
                       high = c(quantile(boot$d_qaly, 0.975), quantile(boot$d_cost, 0.975))),
            file.path(cfg$out_dir, "within_trial.csv"), row.names = FALSE)
  write.csv(data.frame(k = ks, probability = ac), file.path(cfg$out_dir, "ceac.csv"), row.names = FALSE)
  sg <- read.csv(cfg$subgroups)
  sub_tab <- data.frame(Subgroup = paste(sg$subgroup, sg$level), Patients = sg$n, `INB at $50,000 (95% CI)` = sprintf("%s (%s to %s)",
                        money(sg$inb), money(sg$inb - 1.96 * sg$se), money(sg$inb + 1.96 * sg$se)),
                        `Interaction p` = sprintf("%.2f", sg$interaction_p), check.names = FALSE)
  # budget impact
  bia <- do.call(rbind, lapply(c("ON", "QC"), bia_years))
  bia$budget_impact <- bia$budget_impact / (1 + cfg$bia_rate)^(bia$year - 1)
  write.csv(bia, file.path(cfg$out_dir, "budget_impact.csv"), row.names = FALSE)
  bia_workbook(file.path(cfg$out_dir, "bia_workbook.xlsx"))
  sc <- read.csv(cfg$scenarios)
  bia_tab <- data.frame(Plan = c(rep("Ontario Drug Benefit", 3), rep("RAMQ public plan", 3)), Year = bia$year,
                        `Patient-years on Renavex` = trimws(dollars(bia$patient_years)), `Plan cost per patient-year` = money(bia$cost_per_patient_year),
                        `Budget impact` = mill(bia$budget_impact), check.names = FALSE)
  sc_tab <- data.frame(`Scenario (three-year total)` = sc$scenario, Ontario = mill(sc$ON), Quebec = mill(sc$QC),
                       Change = sprintf("%+.0f%% / %+.0f%%", 100 * sc$ON_change, 100 * sc$QC_change), check.names = FALSE)
  par <- read.csv("docs/m5_bia_uptake_params.csv")
  # figures
  suppressPackageStartupMessages(library(ggplot2))
  g1 <- ggplot(boot, aes(d_qaly, d_cost)) + geom_hline(yintercept = 0, colour = "grey60") + geom_vline(xintercept = 0, colour = "grey60") +
    geom_point(alpha = 0.35, size = 1.3, colour = "#f5a524") + geom_abline(slope = 50000, intercept = 0, linetype = "dashed") +
    annotate("point", x = e[["d_qaly"]], y = e[["d_cost"]], size = 3.5) +
    scale_y_continuous(labels = function(x) paste0("$", format(x, big.mark = ",", scientific = FALSE))) +
    labs(x = "QALYs gained over two years", y = "extra cost over two years", title = "Renavex vs placebo: bootstrap replicates (dashed: $50,000 per QALY)") +
    theme_minimal(base_size = 12)
  ggsave(file.path(cfg$out_dir, "ce_plane.png"), g1, width = 8, height = 5, dpi = 110)
  g2 <- ggplot(data.frame(k = ks, p = ac), aes(k, p)) + geom_line(linewidth = 1, colour = "#f5a524") + ylim(0, 1) +
    scale_x_continuous(labels = function(x) paste0("$", x / 1000, "k")) +
    labs(x = "willingness to pay per QALY", y = "probability cost-effective", title = "Acceptability curve, two years") + theme_minimal(base_size = 12)
  ggsave(file.path(cfg$out_dir, "ceac.png"), g2, width = 8, height = 4.5, dpi = 110)
  g3 <- ggplot(transform(bia, plan = ifelse(province == "ON", "Ontario Drug Benefit", "RAMQ public plan")), aes(factor(year), budget_impact / 1e6, fill = plan)) +
    geom_col(position = "dodge", width = 0.7) + scale_fill_manual(values = c("#4f9cf9", "#f5a524")) +
    labs(x = "year after listing", y = "budget impact ($ million)", fill = NULL, title = "Budget impact of listing Renavex") +
    theme_minimal(base_size = 12) + theme(legend.position = "bottom")
  ggsave(file.path(cfg$out_dir, "budget_impact.png"), g3, width = 8, height = 4.5, dpi = 110)
  # CHEERS checklist with report locations
  ck <- merge(cheers_items()[, c("item", "section", "topic")], read.csv(cfg$cheers), by = "item")
  write.csv(ck, file.path(cfg$out_dir, "cheers_checklist.csv"), row.names = FALSE)
  values <- list(
    n_patients = trimws(dollars(nrow(tr))), n_placebo = sum(tr$arm == "placebo"), n_renavex = sum(tr$arm == "renavex"),
    n_boot = nrow(boot), mean_age = sprintf("%.1f", mean(tr$age)), mean_egfr = sprintf("%.1f", mean(tr$egfr)), n_canada = sum(tr$region == "Canada"),
    n_complete = trimws(dollars(sum(w$complete))), n_censored = trimws(dollars(sum(!w$complete))), n_imputed = wt$n_imputed,
    d_qaly = sprintf("%.3f", e[["d_qaly"]]), d_qaly_ci = ci(boot$d_qaly, function(x) sprintf("%.3f", x)),
    d_cost = money(e[["d_cost"]]), d_cost_ci = ci(boot$d_cost, money), icer = money(e[["d_cost"]] / e[["d_qaly"]]),
    icer_disc = money(wt$disc[["d_cost"]] / wt$disc[["d_qaly"]]), icer_adj = money(wt$icer_adj),
    fieller = if (any(is.na(fl))) "unbounded" else paste(money(fl[["low"]]), "to", money(fl[["high"]])),
    p50 = sprintf("%.2f", ac[ks == 50000]), p100 = sprintf("%.2f", ac[ks == 100000]),
    inb50_adj = money(wt$nb50[["estimate"]]), inb100_adj = money(wt$nb100[["estimate"]]),
    inb50_adj_ci = paste(money(wt$nb50[["estimate"]] - 1.96 * wt$nb50[["se"]]), "to", money(wt$nb50[["estimate"]] + 1.96 * wt$nb50[["se"]])),
    quadrant_text = sprintf("Of %d bootstrap replicates, %.1f%% fall in the north-east quadrant (Renavex costs more and gains more), %.1f%% north-west and %.1f%% south-east.",
                            nrow(boot), 100 * quad[["NE"]], 100 * quad[["NW"]], 100 * quad[["SE"]]),
    main_table = paste(md_table(main), collapse = "\n"), subgroup_table = paste(md_table(sub_tab), collapse = "\n"),
    bia_table = paste(md_table(bia_tab), collapse = "\n"), scenario_table = paste(md_table(sc_tab), collapse = "\n"),
    bia_on = mill(sum(bia$budget_impact[bia$province == "ON"])), bia_qc = mill(sum(bia$budget_impact[bia$province == "QC"])),
    cost_on = money(bia$cost_per_patient_year[1]), cost_qc = money(bia$cost_per_patient_year[4]),
    elig_on = trimws(dollars(eligible_at_listing("ON"))), elig_qc = trimws(dollars(eligible_at_listing("QC"))),
    uptake_a = sprintf("%.4f", par$a), uptake_tau = sprintf("%.1f", par$tau))
  report <- fill(paste(readLines(cfg$template), collapse = "\n"), values)
  writeLines(report, file.path(cfg$out_dir, "report.md"))
  files <- sort(list.files(cfg$out_dir, full.names = TRUE)); files <- files[basename(files) != "MANIFEST.txt"]
  writeLines(sprintf("%s  %s", substr(unname(tools::md5sum(files)), 1, 16), basename(files)), file.path(cfg$out_dir, "MANIFEST.txt"))
  invisible(list(values = values, report = report, bia = bia, est = e, cheers = ck, within = wt))
}
```

```r
# Day 60: build the Module 5 capstone (capstone/m5_output/) and copy its figures to figures/day60_*.
source("r/capstone_m5.R")
t0 <- Sys.time()
out <- build_m5()
for (f in c("ce_plane", "ceac", "budget_impact")) file.copy(file.path(M5$out_dir, paste0(f, ".png")), paste0("figures/day60_", f, ".png"), overwrite = TRUE)
cat(sprintf("built in %.0f seconds\n\n", as.numeric(difftime(Sys.time(), t0, units = "secs"))))
cat(readLines(file.path(M5$out_dir, "MANIFEST.txt")), sep = "\n")
v <- out$values
cat(sprintf("\nwithin trial: dQALY %s (%s), dCost %s (%s), ICER %s, Fieller %s\n", v$d_qaly, v$d_qaly_ci, v$d_cost, v$d_cost_ci, v$icer, v$fieller))
cat(sprintf("P(cost-effective) %s at $50,000, %s at $100,000; adjusted INB at $50,000 %s (%s); adjusted ICER %s; discounted %s\n",
            v$p50, v$p100, v$inb50_adj, v$inb50_adj_ci, v$icer_adj, v$icer_disc))
cat(sprintf("budget impact, three years: Ontario %s, Quebec %s\n", v$bia_on, v$bia_qc))
```

```text
built in 11 seconds

b92f506a5c22ef21  bia_workbook.xlsx
f82e65e66353dfcf  budget_impact.csv
53029fdf50895a1c  budget_impact.png
abc2919800d14970  ce_plane.png
ceae400c9d7362d6  ceac.csv
cf4e9a42d4f51fd5  ceac.png
31cd67ae74f18f5b  cheers_checklist.csv
fe95f26831466df0  report.md
6b5ad9a1ff130708  within_trial.csv

within trial: dQALY 0.047 (0.015 to 0.082), dCost $2,476 ($735 to $4,268), ICER $53,140, Fieller $11,232 to $256,594
P(cost-effective) 0.47 at $50,000, 0.85 at $100,000; adjusted INB at $50,000 -$565 (-$2,982 to $1,851); adjusted ICER $64,595; discounted $53,542
budget impact, three years: Ontario $89.7 million, Quebec $51.2 million
```

The prose is in `capstone/m5_template.md`, with a placeholder for every number. The CHEERS locations are in `capstone/m5_cheers.csv`. A change of data or method rebuilds the report with no hand edits.

---

## 60.3 Read the report (60 min)

```markdown
# Cost-utility and budget impact of Renavex added to standard care versus placebo for chronic kidney disease in type 2 diabetes: a within-trial economic evaluation and three-year budget impact for Ontario and Quebec

*Course exercise (Applied Health Economics, RWE & HTA, Module 5 capstone). Renavex, the trial, Corridor
Health and every number are invented; nothing here describes a real drug or a real decision.*

## Abstract

**Context.** Public drug plans in Ontario and Quebec are deciding how to fund Renavex, an invented add-on
drug for chronic kidney disease (CKD) in type 2 diabetes. **Methods.** A within-trial cost-utility analysis of
the Renavex trial (3,000 patients; two years; publicly funded health care payer; EQ-5D-5L with the
Canadian value set; costs in 2025 Canadian dollars; not discounted) handles censoring with inverse probability
of censoring weights and missing records with multiple imputation, and characterises uncertainty with a
400-replicate bootstrap and net-benefit regression. A three-year budget impact analysis for the Ontario
Drug Benefit and the RAMQ public plan uses Corridor Health's eligible population and an uptake curve fitted to
observed starts. **Results.** Over two years Renavex gains 0.047 QALYs (0.015 to 0.082) at an extra cost of
$2,476 ($735 to $4,268): $53,140 per QALY (Fieller interval $11,232 to $256,594). The probability that Renavex is
cost-effective is 0.47 at $50,000 per QALY and 0.85 at $100,000. Adjusted for baseline differences, the
incremental net benefit at $50,000 is -$565 (-$2,982 to $1,851). The three-year budget impact is
$89.7 million for Ontario and $51.2 million for Quebec. **Conclusions.** Within two years Renavex is close to the
$50,000 reference point and its value is uncertain; the lifetime model of the reference case, not this
within-trial analysis, should inform the price.

## 1. Background and objectives

About a third of people with diabetes in Corridor Health's population have CKD, and dialysis costs the
health system more than $60,000 a year per patient. Renavex, added to standard care, lowered the hazard of kidney
failure in its trial. The questions are (1) what Renavex costs per QALY gained within the trial, before any
extrapolation, and (2) what listing it would cost the two public drug plans in its first three years. The first
tests the lifetime model's early years; the second is what the plans must budget.

## 2. Methods

### 2.1 Health economic analysis plan

No health economic analysis plan was registered for this course exercise. The methods follow the plans written
for Days 53 to 58 of the course, and every deviation is listed in section 4.

### 2.2 Study population and setting

The Renavex trial randomized 3,000 adults with type 2 diabetes and CKD (mean age 65.7, mean eGFR
42.5; 555 in Canada) between March 2021 and August 2022, with follow-up to a data cut on
1 March 2024. The budget impact analysis concerns public drug plan members in Ontario (Ontario Drug Benefit) and
Quebec (RAMQ public plan) with diabetes, CKD and a latest eGFR of 20 to 60 on 1 January 2026, in a publicly
funded system where dialysis is paid from hospital renal program budgets.

### 2.3 Comparators

Renavex plus standard care versus placebo plus standard care, the trial's randomized comparison. Current care
also includes SGLT2 inhibitors; the comparison against them needs the lifetime model (Days 44 to 48) and is not
part of this within-trial analysis.

### 2.4 Perspective, time horizon and discounting

Publicly funded health care payer (the CDA-AMC reference-case perspective). Time horizon: the two years the
trial observed, chosen because it needs no extrapolation; it captures Renavex's cost but little of the dialysis
it delays. Costs and QALYs are not discounted; discounting the second year at 1.5% gives $53,542 per QALY.
The budget impact analysis takes the drug plans' perspective over three 12-month years from listing (Ontario
October 2025, Quebec February 2026), not discounted or inflated, as the PMPRB 2020 guidelines advise.

### 2.5 Outcomes: selection, measurement and valuation

QALYs measure benefit; harms enter through utilities and costs. Health-related quality of life was measured
with the EQ-5D-5L at randomization and at 12 and 24 months, and valued with the Canadian EQ-5D-5L value set
(Xie et al., 2016), which reflects the preferences of the Canadian general population. QALYs are the area under
each patient's utility line (trapezoid); in the year a patient died, the last utility is carried to the date of
death.

### 2.6 Resources and costs

The trial recorded each patient's health care costs for each 12-month period (Renavex at $2,400 a year,
dialysis, hospital stays and other care) at the annual visits. Costs are in 2025 Canadian dollars; no
conversion was needed. The trial has no cost record for the year in which a patient died; those costs are
missing from both arms. For the budget impact analysis, the drug plans pay the pharmacy total (ingredient cost,
wholesaler markup, four dispensing fees a year) less members' co-payments: $2,526 a patient-year in Ontario
and $2,238 in Quebec (provincial pricing rules, 2025).

### 2.7 Rationale and description of the analysis

The within-trial analysis uses no decision model. The budget impact model is a monthly cohort calculation:
each month a share of untreated eligible patients start Renavex, rising as prescribers adopt it
(a × (1 − e^(−month/τ)), a = 0.0056, τ = 4.4 months, fitted to Ontario's first 13 months of
starts and checked against Quebec's first 9, which it predicted within 2%), and 1.2% of those treated stop each
month; the eligible population grows 3.04% a year. The code (R) and the Excel workbook with live formulas
(bia_workbook.xlsx) are available with this report.

### 2.8 Analytics and assumptions

Of 3,000 patients, 1,894 had complete two-year follow-up (died within two years or were seen at
24 months); 1,106 were censored, almost all by the data cut, which depended on the date of randomization
and not on health. Complete follow-up was weighted by the inverse probability of remaining uncensored (Bang and
Tsiatis), estimated by arm with Kaplan–Meier. Questionnaires and cost records missing at visits that took place
(762 patients) were imputed 20 times by chained equations (predictive mean matching) using arm, age,
eGFR, kidney failure, dialysis time and the other utilities and costs, and results were combined over
imputations. Net-benefit regression adjusted for age, eGFR and baseline utility.

### 2.9 Characterising heterogeneity

Two subgroups were pre-specified, eGFR below 40 versus 40 or more and age under 65 versus 65 or more, and tested
by interaction with Renavex in the net-benefit regression at $50,000 per QALY.

### 2.10 Characterising distributional effects

Distributional effects were not analysed: the trial did not record income or other equity-relevant
characteristics. Module 4 showed large income gradients in diabetes complications in Corridor Health, so a
distributional analysis with registry data is a recommended next step.

### 2.11 Characterising uncertainty

Sampling uncertainty: 400 bootstrap replicates, resampling patients within arm and repeating the
imputation (5 imputations) and the censoring weights in each; percentile intervals; Fieller's interval for the
ICER; the cost-effectiveness plane and acceptability curve. Net-benefit regression gives model-based intervals.
Budget impact: deterministic scenarios (uptake, adoption speed, stopping, eligible population, price, displaced
SGLT2 inhibitors, health care offsets).

### 2.12 Approach to engagement with patients and others affected by the study

No patients, caregivers, clinicians or payers were engaged in the design of this course exercise.

## 3. Results

### 3.1 Study parameters

| Parameter | Value | Source |
|---|---|---|
| Patients (placebo / Renavex) | 1485 / 1515 | trial |
| Complete two-year follow-up / censored | 1,894 / 1,106 | trial |
| Patients with an imputed record | 762 | trial |
| Eligible public plan members at listing, Ontario / Quebec | 166,191 / 107,067 | Corridor Health registry, labs, plan files |
| Uptake: a (per month) / τ (months) / stopping | 0.0056 / 4.4 / 1.2% a month | fitted (Ontario), course value |
| Plan cost per patient-year, Ontario / Quebec | $2,526 / $2,238 | pharmacy pricing rules, plan co-payments |

### 3.2 Summary of main results

| Measure | Placebo | Renavex | Increment | 95% interval (bootstrap) |
|---|---|---|---|---|
| QALYs | 1.512 | 1.559 | 0.0466 | 0.0146 to 0.0815 |
| Costs | $11,675 | $14,151 | $2,476 | $735 to $4,268 |

Renavex gains 0.047 QALYs and costs $2,476 more per patient over two years: $53,140 per QALY. Adjusted for
baseline utility, age and eGFR (the Renavex arm started 0.010 higher on utility), the incremental net benefit
is -$565 at $50,000 per QALY and $1,372 at $100,000; the adjusted ICER is $64,595.

| Subgroup | Patients | INB at $50,000 (95% CI) | Interaction p |
|---|---|---|---|
| eGFR 40 or more | 1720 | -$2,671 (-$5,552 to $211) | 0.06 |
| eGFR below 40 | 1280 | $2,116 (-$2,021 to $6,253) | 0.06 |
| age 65 or older | 1648 | -$1,282 (-$4,565 to $2,000) | 0.54 |
| age under 65 | 1352 | $278 (-$3,356 to $3,912) | 0.54 |

### 3.3 Effect of uncertainty

Of 400 bootstrap replicates, 99.2% fall in the north-east quadrant (Renavex costs more and gains more), 0.5% north-west and 0.2% south-east. Fieller's 95% interval for the ICER is $11,232 to $256,594. The probability that Renavex is
cost-effective is 0.47 at $50,000 per QALY and 0.85 at $100,000 (figures ce_plane.png and ceac.png).
Discounting the second year at 1.5% gives $53,542. A two-year horizon is the main limitation of this
result: the lifetime model at 1.5% (Day 46) gave about $9,100 per QALY for Renavex against standard care.

### 3.4 Effect of engagement with patients and others affected by the study

None: no engagement took place (section 2.12).

### 3.5 Budget impact

| Plan | Year | Patient-years on Renavex | Plan cost per patient-year | Budget impact |
|---|---|---|---|---|
| Ontario Drug Benefit | 1 | 3,093 | $2,526 | $7.8 million |
| Ontario Drug Benefit | 2 | 11,976 | $2,526 | $30.3 million |
| Ontario Drug Benefit | 3 | 20,426 | $2,526 | $51.6 million |
| RAMQ public plan | 1 | 1,992 | $2,238 | $4.5 million |
| RAMQ public plan | 2 | 7,716 | $2,238 | $17.3 million |
| RAMQ public plan | 3 | 13,159 | $2,238 | $29.4 million |

| Scenario (three-year total) | Ontario | Quebec | Change |
|---|---|---|---|
| base case | $89.7 million | $51.2 million | +0% / +0% |
| uptake 25% faster | $110.6 million | $63.1 million | +23% / +23% |
| uptake 25% slower | $68.1 million | $38.9 million | -24% / -24% |
| adoption twice as slow (tau x 2) | $73.3 million | $41.8 million | -18% / -18% |
| stopping 2.4% a month | $80.2 million | $45.8 million | -11% / -11% |
| eligible +5% (labs miss true eGFR 20-60) | $94.2 million | $53.7 million | +5% / +5% |
| price 30% lower (negotiated) | $62.1 million | $33.6 million | -31% / -34% |
| 10% would otherwise start a generic SGLT2 | $88.3 million | $50.5 million | -2% / -1% |
| health care offsets (health system view) | $65.1 million | $35.7 million | -27% / -30% |

## 4. Discussion

**Findings.** Within the two years the trial observed, Renavex is close to the $50,000 per QALY reference point
and the decision is uncertain (0.47 probability of being cost-effective). Listing it would cost the Ontario
Drug Benefit $89.7 million and the RAMQ public plan $51.2 million over three years, rising each year as uptake grows.

**Limitations.** Two years capture the drug's cost but little of the dialysis it delays, so the within-trial
ICER overstates the lifetime ICER. Costs in the year of death were not recorded. The imputation assumes missing
records depend only on observed values; part of the missingness depends on health at the missed visit, which
no imputation recovers (Day 53). The comparison is with placebo, not with SGLT2 inhibitors. The budget impact
rests on 13 months of uptake in one province and leaves out health care offsets in the base case.

**Generalisability and equity.** The trial enrolled people progressing faster than Corridor Health's eligible
population (Day 56), so absolute benefits in practice will be smaller. Who gains, by income or rurality, is
unknown.

**Deviations from the course plan.** The bootstrap reuses the Day 54 replicates; none otherwise.

## 5. Source of funding

None: this is an unfunded course exercise.

## 6. Conflicts of interest

The author has no conflicts of interest to declare.

## Sources

Bang H, Tsiatis AA. Estimating medical costs with censored data. *Biometrika* 2000. ·
Brand J, van Buuren S, le Cessie S, van den Hout W. Combining multiple imputation and bootstrap in the analysis
of cost-effectiveness trial data. *Statistics in Medicine* 2019. · Hoch JS, Briggs AH, Willan AR. Something old,
something new, something borrowed, something blue. *Health Economics* 2002. · Husereau D, et al. CHEERS 2022.
*Value in Health* 2022. · Patented Medicine Prices Review Board. Budget Impact Analysis Guidelines, 2020. ·
Sullivan SD, et al. Budget impact analysis: principles of good practice. *Value in Health* 2014. · Xie F, et al.
A time trade-off-derived value set of the EQ-5D-5L for Canada. *Medical Care* 2016.
```

![Cost-effectiveness plane of the capstone](figures/day60_ce_plane.png)

![Budget impact by plan and year](figures/day60_budget_impact.png)

Read the report as a reviewer would.

- **Structure.** Every CHEERS item has a section, including the three where the honest answer is "none": the analysis plan, distributional effects and engagement.
- **The abstract** states the main result, its interval and the probability of cost-effectiveness, and says plainly that the lifetime model should inform the price.
- **The limitations** name the two-year horizon, the unrecorded costs in the year of death, the missing-not-at-random part of the questionnaires, the placebo comparator and an uptake curve built on 13 months.

**Try it (20 min).** What yearly price makes the two-year adjusted incremental net benefit zero at $50,000 per QALY, and what would the budget impact be at that price?

<details><summary>Solution</summary>

```r
# Day 60 Try it: what yearly price of Renavex makes the two-year adjusted incremental net benefit zero at
# $50,000 per QALY, and what would the three-year budget impact be at that price? Renavex patients are on
# the drug while alive in the trial, so a lower price lowers each Renavex patient's cost by the price change
# times their years alive within the two years.
source("r/capstone_m5.R")
tr <- trial_load(); v <- trial_visits(tr); w <- trial_wide(tr, v)
imps <- impute_items(w, m = 20)
alive <- ifelse(is.na(w$t_death), 2, pmin(w$t_death, 2))
inb <- function(price) nb_regression(lapply(imps, function(x) { x$c12 <- x$c12 - x$rx * (2400 - price); x$c24 <- x$c24 - x$rx * (2400 - price); x }),
                                     50000)[["estimate"]]
p <- uniroot(inb, c(1000, 2400))$root
cat(sprintf("adjusted INB at $50,000: %s at $2,400; zero at %s a year (%.0f%% less)\n", money(inb(2400)), money(p), 100 * (1 - p / 2400)))
for (pv in c("ON", "QC")) cat(sprintf("%s three-year budget impact at that price: %s (at $2,400: %s)\n", pv,
  mill(sum(bia_years(pv, plan_cost = plan_cost_year(pv, ingredient = p)[["plan"]])$budget_impact)), mill(sum(bia_years(pv)$budget_impact))))
```

```text
adjusted INB at $50,000: -$565 at $2,400; zero at $2,107 a year (12% less)
ON three-year budget impact at that price: $78.4 million (at $2,400: $89.7 million)
QC three-year budget impact at that price: $44.0 million (at $2,400: $51.2 million)
```

A 12% price reduction makes Renavex break even within two years at $50,000. At that price the three-year budget impact falls to $78.4 million in Ontario and $44.0 million in Quebec. This is a lower bound on the value-based price. The lifetime model, which counts the dialysis Renavex delays, supports a much higher price (Day 45).

</details>

---

## 60.4 Release checks (20 min)

```r
# Day 60: release checks for the Module 5 capstone.
source("r/capstone_m5.R")
out <- build_m5()
rep <- out$report; lines <- strsplit(rep, "\n")[[1]]; v <- out$values
checks <- list()
checks[["1. report filled; abstract numbers match the tables"]] <- !grepl("\\{[a-z_0-9]+\\}", rep) &&
  all(sapply(c(v$d_qaly, v$d_cost, v$icer, v$bia_on, v$bia_qc, v$p50), function(x) grepl(x, rep, fixed = TRUE)))
ck <- out$cheers
heads <- grep("^#", lines, value = TRUE)
found <- sapply(ck$location, function(l) {
  key <- sub(" .*", "", l)
  if (grepl("^[0-9]", key)) any(startsWith(sub("^#+ ", "", heads), paste0(key, " "))) else any(grepl(key, heads, fixed = TRUE)) || key == "Title"
})
checks[["2. CHEERS 2022: all 28 items have a location that exists in the report"]] <- nrow(ck) == 28 && all(found)
checks[["3. keyword screen finds all 28 CHEERS topics in the report"]] <- all(cheers_screen(lines)$mentioned)
files <- list.files(M5$out_dir, pattern = "csv$", full.names = TRUE)
checks[["4. outputs are aggregate (no patient identifiers)"]] <- !any(sapply(files, function(f) any(grepl("patient_id|person_id", readLines(f, n = 1)))))
b <- out$bia
checks[["5. budget impact = patient-years x plan cost, years add to the totals"]] <- all(abs(b$budget_impact - b$patient_years * b$cost_per_patient_year) < 1e-6) &&
  grepl(mill(sum(b$budget_impact[b$province == "ON"])), rep, fixed = TRUE)
tmp <- tempfile(); cfg <- M5; cfg$out_dir <- tmp
invisible(build_m5(cfg))
strip <- function(f) { m <- readLines(f); m[!grepl("xlsx$", m)] }            # the workbook carries a creation time
checks[["6. a rebuild in a new folder gives identical files (workbook: see python_check)"]] <-
  identical(strip(file.path(M5$out_dir, "MANIFEST.txt")), strip(file.path(tmp, "MANIFEST.txt")))
for (n in names(checks)) cat(sprintf("%-82s %s\n", n, ifelse(checks[[n]], "PASS", "FAIL")))
if (!all(unlist(checks))) quit(status = 1)
```

```text
1. report filled; abstract numbers match the tables                                PASS
2. CHEERS 2022: all 28 items have a location that exists in the report             PASS
3. keyword screen finds all 28 CHEERS topics in the report                         PASS
4. outputs are aggregate (no patient identifiers)                                  PASS
5. budget impact = patient-years x plan cost, years add to the totals              PASS
6. a rebuild in a new folder gives identical files (workbook: see python_check)    PASS
```

Check 6 excludes the workbook, because `openxlsx` stamps each file with its creation time. The workbook's numbers are checked in 60.8 instead.

---

## 60.5 Truth check (25 min)

```r
# Day 60 truth check: the capstone's two headline results against the generator's truth: the within-trial
# increments (complete data, all 3,000 patients) and the budget impact with the truly eligible population.
source("r/capstone_m5.R")
tr <- trial_load()
et <- read.csv("data/truth/trial_event_times.csv"); et <- et[match(tr$patient_id, et$patient_id), ]
tt <- tr; tt$died <- et$t_death < 2; tt$t_end <- ifelse(tt$died, et$t_death, 2.5)
tt$kf <- !is.na(et$t_kidney_failure) & et$t_kidney_failure < tt$t_end; tt$t_kf <- ifelse(tt$kf, et$t_kidney_failure, tt$t_end)
wf <- trial_wide(tt, trial_visits(tt, file = "data/truth/trial_visits_complete.csv"))
t <- arm_means(patient_outcomes(wf), wf$arm)
w <- read.csv(file.path(M5$out_dir, "within_trial.csv"))
cat(sprintf("%-14s%12s%26s%12s%9s\n", "", "estimate", "95% interval", "truth", "covered"))
for (i in 1:2) {
  tv <- c(t[["d_qaly"]], t[["d_cost"]])[i]
  cat(sprintf("%-14s%12.4f%13.4f to %10.4f%12.4f%9s\n", c("QALYs gained", "extra cost")[i], w$increment[i], w$low[i], w$high[i], tv, tv >= w$low[i] & tv <= w$high[i]))
}
cat(sprintf("ICER: estimate %s, truth %s\n", money(w$increment[2] / w$increment[1]), money(t[["d_cost"]] / t[["d_qaly"]])))
b <- read.csv(file.path(M5$out_dir, "budget_impact.csv"))
cat(sprintf("\nthree-year budget impact with the truly eligible population (Day 58): ON %s (estimate %s), QC %s (estimate %s)\n",
            mill(94572726), mill(sum(b$budget_impact[b$province == "ON"])), mill(53776183), mill(sum(b$budget_impact[b$province == "QC"]))))
```

```text
                  estimate              95% interval       truth  covered
QALYs gained        0.0466       0.0146 to     0.0815      0.0548     TRUE
extra cost       2476.2518     735.1811 to  4267.5162   2194.1373     TRUE
ICER: estimate $53,140, truth $40,031

three-year budget impact with the truly eligible population (Day 58): ON $94.6 million (estimate $89.7 million), QC $53.8 million (estimate $51.2 million)
```

Both intervals cover the complete-data truth. The truth's ICER is lower ($40,031 against $53,140), for the reasons Day 53 traced: chance among the censored patients, and the part of the missingness no imputation can recover. The truly eligible population would raise each budget impact by about 5%.

---

## 60.6 A discounted budget (20 min)

**Bug of the day.** The budget impact is discounted at 1.5% a year, as in the CEA.

```r
# Day 60 bug: the budget impact discounted at 1.5% a year, as if it were a cost-effectiveness analysis.
# A drug plan pays cash each year; the PMPRB 2020 guidelines say results should be neither discounted nor inflated.
source("r/capstone_m5.R")
ok <- do.call(rbind, lapply(c("ON", "QC"), bia_years))
bad <- transform(ok, budget_impact = budget_impact / 1.015^(year - 1))
for (pv in c("ON", "QC")) cat(sprintf("%s three-year budget impact: %s undiscounted, %s discounted (%s less)\n", pv,
                                      mill(sum(ok$budget_impact[ok$province == pv])), mill(sum(bad$budget_impact[bad$province == pv])),
                                      money(sum(ok$budget_impact[ok$province == pv]) - sum(bad$budget_impact[bad$province == pv]))))
```

```text
ON three-year budget impact: $89.7 million undiscounted, $87.7 million discounted ($1,960,963 less)
QC three-year budget impact: $51.2 million undiscounted, $50.1 million discounted ($1,119,048 less)
```

It understates the three-year cost by $2.0 million in Ontario and $1.1 million in Quebec. A drug plan pays in each year's dollars and budgets that way. The PMPRB guidelines say BIA results should be neither discounted nor inflated. Discounting belongs to the CEA's comparison of costs and outcomes over time, not to a cash budget.

---

## 60.7 SAS cost tables (30 min)

```python
"""Day 60: extracts for the SAS cost tables (git-ignored sas_extract/):
  m5_trial_costs.csv   one row per trial visit with a 12-month cost record: patient, arm, visit, cost (course trial data)
  m5_bia_monthly.csv   the budget impact model's monthly rows for both plans (aggregate)"""

import os

import pandas as pd

os.makedirs("sas_extract", exist_ok=True)
v = pd.read_csv("data/renavex_trial_visits.csv")
tr = pd.read_csv("data/renavex_trial.csv")[["patient_id", "arm"]]
c = v[v.visit_month > 0].merge(tr, on="patient_id")[["patient_id", "arm", "visit_month", "cost_12m"]]
c.to_csv("sas_extract/m5_trial_costs.csv", index=False)
u = pd.read_csv("docs/m5_bia_uptake.csv")
b = pd.read_csv("capstone/m5_output/budget_impact.csv")[["province", "cost_per_patient_year"]].drop_duplicates()
u = u.merge(b, on="province")
u.to_csv("sas_extract/m5_bia_monthly.csv", index=False)
print(f"sas_extract/m5_trial_costs.csv: {len(c):,} rows; sas_extract/m5_bia_monthly.csv: {len(u)} rows")
```

```sas
/* Day 60: the capstone's cost tables in SAS. Upload sas_extract/m5_trial_costs.csv and
   sas_extract/m5_bia_monthly.csv to your corridor folder.
   1. Observed 12-month costs by arm and visit (records present; the R analysis imputes and weights).
   2. Budget impact by plan and year: patient-months / 12 x plan cost per patient-year. */
%let path = /home/u00000000/corridor;

data work.costs;
  infile "&path/m5_trial_costs.csv" dsd firstobs=2 truncover;
  length patient_id $8 arm $8;
  input patient_id $ arm $ visit_month cost_12m;
run;

proc means data=work.costs n nmiss mean median std maxdec=0;
  class arm visit_month;
  var cost_12m;
  title "Renavex trial: recorded 12-month costs by arm and visit (records present)";
run;

data work.bia;
  infile "&path/m5_bia_monthly.csv" dsd firstobs=2 truncover;
  length province $2;
  input province $ month eligible starts stops treated patient_months year cost_per_patient_year;
run;

proc sql;
  title "Budget impact by plan and year (drug plan perspective, not discounted)";
  select province, year,
         sum(patient_months) / 12 as patient_years format=comma12.0,
         max(cost_per_patient_year) as plan_cost format=dollar10.0,
         sum(patient_months) / 12 * max(cost_per_patient_year) as budget_impact format=dollar16.0
  from work.bia
  group by province, year
  order by province, year;
  select province, sum(patient_months) / 12 * max(cost_per_patient_year) as three_year_total format=dollar16.0
  from work.bia
  group by province;
quit;
```

What SAS should print:

```python
"""Day 60: what m5_cost_tables.sas should print, computed in pandas from the same extracts."""

import pandas as pd

c = pd.read_csv("sas_extract/m5_trial_costs.csv")
print("--- PROC MEANS")
print(c.groupby(["arm", "visit_month"]).cost_12m.agg(n="count", nmiss=lambda s: s.isna().sum(), mean="mean", median="median", std="std").round(0).to_string())
b = pd.read_csv("sas_extract/m5_bia_monthly.csv")
t = b.groupby(["province", "year"]).agg(patient_years=("patient_months", lambda s: s.sum() / 12), plan_cost=("cost_per_patient_year", "max"))
t["budget_impact"] = t.patient_years * t.plan_cost
print("--- PROC SQL")
print(t.round(0).to_string())
print(t.groupby("province").budget_impact.sum().round(0).to_string())
```

```text
--- PROC MEANS
                        n  nmiss    mean  median      std
arm     visit_month                                      
placebo 12           1283    105  4880.0  1230.0  10260.0
        24            763     78  7540.0  1267.0  16149.0
renavex 12           1293    139  6237.0  3800.0   7867.0
        24            800     94  8228.0  3859.0  13368.0
--- PROC SQL
               patient_years  plan_cost  budget_impact
province year                                         
ON       1            3093.0     2526.0      7812682.0
         2           11976.0     2526.0     30254984.0
         3           20426.0     2526.0     51599702.0
QC       1            1992.0     2238.0      4458403.0
         2            7716.0     2238.0     17265377.0
         3           13159.0     2238.0     29446002.0
province
ON    89667368.0
QC    51169782.0
```

The recorded costs show why the within-trial analysis needs care. The Renavex arm's median 12-month cost is three times placebo's ($3,800 against $1,230), because everyone on Renavex pays for the drug. The placebo arm's standard deviation is larger, because of dialysis. And 7 to 11% of records are missing in each arm and visit. The budget impact table reproduces Day 58 to the dollar.

---

## 60.8 Check it in Python (15 min)

```python
"""Day 60: recalculate the capstone's Excel workbook with LibreOffice and check it against budget_impact.csv,
and check the report's headline numbers against the output tables."""

import os
import re
import shutil
import subprocess
import tempfile

import openpyxl
import pandas as pd

OUT = "capstone/m5_output"
tmp = tempfile.mkdtemp()
shutil.copy(os.path.join(OUT, "bia_workbook.xlsx"), os.path.join(tmp, "in.xlsx"))
subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", os.path.join(tmp, "out"),
                os.path.join(tmp, "in.xlsx")], check=True, capture_output=True, timeout=180)
ws = openpyxl.load_workbook(os.path.join(tmp, "out", "in.xlsx"), data_only=True)["Results"]
xl = [float(ws.cell(row=r, column=5).value) for r in range(2, 8)]
b = pd.read_csv(os.path.join(OUT, "budget_impact.csv"))
print(f"workbook vs R, largest difference: ${max(abs(x - y) for x, y in zip(xl, b.budget_impact)):.6f}")
shutil.rmtree(tmp)
w = pd.read_csv(os.path.join(OUT, "within_trial.csv")).set_index("measure")
rep = open(os.path.join(OUT, "report.md")).read()
icer = f"${w.increment['cost'] / w.increment['qaly']:,.0f}"
print(f"ICER {icer} in report: {icer in rep}; Ontario {b[b.province == 'ON'].budget_impact.sum() / 1e6:.1f} million in report: "
      f"{f'${b[b.province == chr(79) + chr(78)].budget_impact.sum() / 1e6:.1f} million' in rep}")
print(f"CHEERS locations: {len(pd.read_csv(os.path.join(OUT, 'cheers_checklist.csv')))} items; "
      f"headings in report: {len(re.findall(r'^#+ ', rep, flags=re.M))}")
```

```text
workbook vs R, largest difference: $0.000000
ICER $53,140 in report: True; Ontario 89.7 million in report: True
CHEERS locations: 28 items; headings in report: 26
```

---

## 60.9 Module 5 in review (30 min)

| Days | Question | Answer for Renavex |
|---|---|---|
| 41–46 | What is good value, and against what? | the combination with a generic SGLT2 inhibitor is on the frontier; Renavex alone is extendedly dominated |
| 47–49 | What does the reference case say, in Ontario and Quebec? | the combination: $9,940 per QALY (payer, 1.5%, lifetime); probability 0.91 at $50,000; Quebec SSSS $13,158 |
| 50 | Can you audit a published evaluation? | finerenone (SR0737): 5 reanalyses checked, implied drug spend consistent within 5% |
| 51–52 | What does a year of dialysis cost, and who pays? | $64,615 in Ontario (claims plus micro-costing); co-payments are transfers |
| 53–55 | What does the trial itself say? | $53,140 per QALY over two years; probability 0.47 at $50,000; eGFR below 40 does better |
| 56 | What changes with real-world inputs? | population and baseline risk move the ICER from $9,107 to $22,420; the observational effect and Ontario costs to $49,195 |
| 57–58 | Can the plans afford it? | $89.7 million (Ontario) and $51.2 million (Quebec) over three years; uptake is the main uncertainty |
| 59–60 | Is it reported well enough to judge? | the sponsor's summary: 7 of 28 items; the capstone: 28 of 28 |

Module 6 builds the decision models this module used as black boxes: decision trees, Markov models, partitioned survival, microsimulation and value of information.

### 60.10 Save your work

```text
Rscript day60/build_capstone.R
Rscript day60/release_checks.R
python day60/python_check.py
python -m pytest -q
git add .
git commit -m "Day 60: Module 5 capstone - within-trial CUA and three-year budget impact, CHEERS 2022"
```

### Day 60 checklist

- [ ] I write the report to CHEERS 2022, with all 28 items located, including the "none" items
- [ ] I fill every number in the report from code through a template, and a rebuild gives identical files
- [ ] I give the within-trial result with intervals, a CE plane, an acceptability curve, adjustment and subgroups
- [ ] I report the budget impact by plan and year, undiscounted, with scenarios and a workbook that matches my code
- [ ] I can say what the within-trial and budget results mean next to the lifetime reference case

## Bloc français (30 min)

**Thème : le résumé en français pour l'INESSS.**

> Sur deux ans, Renavex ajouté aux soins usuels procure un gain de 0,047 AVAQ, au coût supplémentaire de 2 476 $ par patient, soit un ratio de 53 140 $ par AVAQ gagnée. La probabilité que Renavex soit coût-efficace est de 0,47 à 50 000 $ par AVAQ. L'inscription coûterait au régime public d'assurance médicaments du Québec environ 51 millions de dollars sur trois ans. Le modèle sur la vie entière, et non cette analyse sur deux ans, devrait guider le prix.

| Français | English |
|---|---|
| le résumé | the summary |
| l'analyse coût-utilité fondée sur un essai | the within-trial cost-utility analysis |
| le ratio coût-utilité différentiel (RCUD) | the incremental cost-utility ratio |
| l'intervalle de confiance | the confidence interval |
| la probabilité d'être coût-efficace | the probability of being cost-effective |
| le bénéfice net incrémental ajusté | the adjusted incremental net benefit |
| le sous-groupe | the subgroup |
| l'impact budgétaire sur trois ans | the three-year budget impact |
| les limites de l'étude | the study's limitations |
| la généralisabilité | generalisability |
| le prix fondé sur la valeur | the value-based price |
| la liste de vérification remplie | the completed checklist |

**Exercices**

1. Translate the first sentence of the report's conclusion into French.
2. Translate: « Les coûts de l'année du décès n'ont pas été enregistrés dans l'essai. »
3. Write a four-sentence French summary of the Ontario results for a ministry briefing note.

<details><summary>Réponses</summary>

1. *Sur les deux années observées dans l'essai, Renavex se situe près de la valeur de référence de 50 000 $ par AVAQ, et la décision est incertaine.*
2. "Costs in the year of death were not recorded in the trial."
3. Example: *Sur deux ans, Renavex coûte 53 140 $ par AVAQ gagnée, avec une probabilité de 0,47 d'être coût-efficace à 50 000 $. Sur la vie entière, le modèle de référence donne environ 9 900 $ par AVAQ pour l'association avec un inhibiteur du SGLT2. L'inscription coûterait au Programme de médicaments de l'Ontario environ 89,7 millions de dollars sur trois ans. Le taux d'adoption est la principale incertitude, et une baisse de prix de 30 % réduirait ce montant d'environ 31 %.*

</details>
