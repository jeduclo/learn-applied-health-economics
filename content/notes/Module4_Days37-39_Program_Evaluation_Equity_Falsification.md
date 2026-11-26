**What you build in Days 37–39**

| Day | You build | You learn |
|---|---|---|
| 37 | `corridor/evaluation.py`: `results_chain()`, `extra_tests()`, `clinic_costs()` | Logic models, the Policy on Results (relevance, effectiveness, efficiency), performance indicators vs impact, cost per output |
| 38 | `concentration_index()`, `stratum_wide()` | Health inequality measures, distributional effects of a policy, equity weights, coding conventions for deprivation indices |
| 39 | `did_effect()`, `tost()` | Placebos in time and on outcomes, what a "passed" placebo does and does not show, equivalence tests, writing limitations by threat to validity |

**New data.** `python data/make_data.py` now also writes `kidney_clinic_costs.csv` (each clinic's yearly cost: $0.8 million to start, then about $6 per person with diabetes per year) and `provincial_diabetes_quarterly_by_income.csv` (Day 34's provincial counts split by neighbourhood income quintile and rurality; the strata add up exactly to the provincial file). Earlier files are byte-identical. The truth is in `truth/cgm_policy_truth_by_income.csv`.

# DAY 37 — Program Evaluation: Logic Models and the Policy on Results

So far, Module 4 has estimated effects. An **evaluation** asks a broader set of questions about a program: is it needed, did it achieve what it set out to achieve, at what cost, and what should happen next? In the Government of Canada, the Treasury Board's **Policy on Results** (2016) and its Directive on Results set the frame: evaluations consider relevance, effectiveness and efficiency, built on a logic model and a Performance Information Profile. Provincial ministries and health agencies use the same vocabulary. Today you evaluate the regional kidney care clinics of Day 33 from end to end, and find that a program can succeed at its outputs and still fail to move its outcomes.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 37.1 The logic model |
| 0:40 – 1:10 | 37.2 Relevance |
| 1:10 – 1:25 | Break |
| 1:25 – 2:00 | 37.3 Performance indicators |
| 2:00 – 2:45 | 37.4 Effectiveness along the results chain |
| 2:45 – 3:00 | Break |
| 3:00 – 3:30 | 37.5 Efficiency |
| 3:30 – 3:50 | 37.6 Truth check |
| 3:50 – 4:10 | 37.7 Monitoring is not impact |
| 4:10 – 4:50 | 37.8 Mini-project: the evaluation summary |
| 4:50 – 5:00 | 37.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 37.1 The logic model (40 min)

A **logic model** draws the program's theory of change: inputs pay for activities, activities produce outputs, and outputs are supposed to cause a chain of outcomes, from immediate (within the program's control) to ultimate (the reason the program exists). Every box needs an indicator and a data source; every arrow is a causal claim the evaluation can test.

```python
"""Day 37.1: the logic model of the regional kidney care clinic program, with an indicator for every box."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyBboxPatch  # noqa: E402

from corridor.db import ROOT  # noqa: E402

COLUMNS = [
    ("Inputs", "#8b8d98", ["Program funding\n($0.8M start-up +\n$6 per person/yr)", "Nephrologists, nurses,\neducators"]),
    ("Activities", "#4f9cf9", ["Register people\nwith diabetes", "Remind and order\nUACR + eGFR tests", "Advise primary\ncare on treatment"]),
    ("Outputs", "#22b8cf", ["UACR tests\nper 1,000 per month", "Primary care\nadvice letters"]),
    ("Immediate\noutcomes", "#3ecf8e", ["Albuminuria\ndetected earlier"]),
    ("Intermediate\noutcomes", "#f5a524", ["SGLT2 inhibitor and\nRenavex starts\nper 1,000"]),
    ("Ultimate\noutcome", "#e5484d", ["Fewer people reach\nkidney failure"]),
]
fig, ax = plt.subplots(figsize=(12, 4.6))
ax.set_xlim(0, len(COLUMNS))
ax.set_ylim(0, 4)
ax.axis("off")
for i, (title, colour, boxes) in enumerate(COLUMNS):
    ax.text(i + 0.5, 3.8, title, ha="center", va="center", fontsize=10, fontweight="bold", color=colour)
    ys = [1.9 + (len(boxes) - 1) / 2 * 1.05 - k * 1.05 for k in range(len(boxes))]
    for y, label in zip(ys, boxes):
        ax.add_patch(FancyBboxPatch((i + 0.08, y - 0.4), 0.84, 0.8, boxstyle="round,pad=0.02", fc=colour, alpha=0.18, ec=colour))
        ax.text(i + 0.5, y, label, ha="center", va="center", fontsize=8)
    if i < len(COLUMNS) - 1:
        ax.annotate("", xy=(i + 1.06, 1.9), xytext=(i + 0.94, 1.9), arrowprops=dict(arrowstyle="->", color="#555"))
ax.text(3.0, 0.05, "Measured monthly in the regional panel: UACR tests (output) and drug starts (intermediate). "
        "Kidney failure takes years and is not measurable within this evaluation.", ha="center", fontsize=8, style="italic")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day37_logic_model.png"), dpi=150)
print("wrote figures/day37_logic_model.png")
```

![Logic model of the kidney care clinics](figures/day37_logic_model.png)

The clinics' theory is simple: more UACR testing finds albuminuria earlier, and finding it leads primary care to start kidney-protective drugs (an SGLT2 inhibitor, and Renavex once listed), which delays kidney failure. The panel measures two links: testing (an output) and drug starts (an intermediate outcome). Kidney failure takes years and is out of reach of this evaluation; saying so is part of the design.

---

## 37.2 Relevance (30 min)

Relevance asks whether the program addresses a real, continuing need. Guidelines recommend a UACR test every year for every adult with diabetes, about 83 per 1,000 per month.

```python
"""Day 37.2: relevance - was there a need? UACR testing in 2022, before any clinic, against the guideline
of one test per person with diabetes per year (83 per 1,000 per month)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import GUIDELINE_UACR  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
y = p[p.month.dt.year == 2022].groupby("region").agg(uacr=("uacr_rate", "mean"), g=("g", "first"),
                                                     opened=("clinic_opened", "first"))
y["share_of_guideline"] = y.uacr / GUIDELINE_UACR
y = y.sort_values("uacr")
print(f"guideline: {GUIDELINE_UACR:.1f} UACR tests per 1,000 people with diabetes per month")
for r, row in y.iterrows():
    when = row.opened.strftime("%Y-%m") if row.opened == row.opened else "never"
    print(f"  {r:<8}{row.uacr:>6.1f}   {row.share_of_guideline:>5.0%} of guideline   clinic opened {when}")
print(f"\nall regions: {p[p.month.dt.year == 2022].uacr_rate.mean() / GUIDELINE_UACR:.0%} of the guideline in 2022")
```

```text
guideline: 83.3 UACR tests per 1,000 people with diabetes per month
  QC-03     25.8     31% of guideline   clinic opened 2026-01
  QC-OTH    26.5     32% of guideline   clinic opened never
  QC-16     26.8     32% of guideline   clinic opened 2025-04
  QC-06     27.6     33% of guideline   clinic opened 2024-07
  QC-07     28.6     34% of guideline   clinic opened never
  QC-13     32.9     39% of guideline   clinic opened never
  ON-NTH    33.9     41% of guideline   clinic opened never
  ON-EST    36.3     44% of guideline   clinic opened 2024-07
  ON-TOR    37.5     45% of guideline   clinic opened 2023-10
  ON-CEN    37.7     45% of guideline   clinic opened 2025-04
  ON-WST    38.3     46% of guideline   clinic opened 2026-10

all regions: 38% of the guideline in 2022
```

In 2022, every region tested at 31–46% of the guideline: the need was real everywhere. Note also *who* got clinics first: the Ontario regions with the highest testing (Toronto, East) opened early, while the Quebec regions with the lowest opened later or never. A program that reaches the least-needy first raises an equity question (Day 38) and an evaluation question: early cohorts may not represent the later ones.

---

## 37.3 Performance indicators (35 min)

Under the Policy on Results, each program has a **Performance Information Profile** (PIP): its indicators, baselines, targets and data sources, collected routinely.

```python
"""Day 37.3: a Performance Information Profile table - indicators, baselines, actuals and targets."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import GUIDELINE_UACR  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
clinic = p[p.g < 1e9]


def rate(d, y, year):
    s = d[d.month.dt.year == year]
    return s[y].mean()


rows = []
for name, kind, y, target, src in (
        ("UACR tests per 1,000 people with diabetes per month", "output", "uacr_rate", round(0.6 * GUIDELINE_UACR, 1),
         "laboratory claims"),
        ("SGLT2 inhibitor starts per 1,000 per month", "intermediate outcome", "sglt2_rate", None, "drug claims"),
        ("SGLT2 + Renavex starts per 1,000 per month", "intermediate outcome", "nephro_rate", None, "drug claims")):
    rows.append({"indicator": name, "logic model level": kind, "baseline 2022 (clinic regions)": round(rate(clinic, y, 2022), 2),
                 "2025": round(rate(clinic, y, 2025), 2), "2027": round(rate(clinic, y, 2027), 2),
                 "target 2027": target if target else "increase vs comparison regions", "data source": src})
rows.append({"indicator": "Kidney failure incidence", "logic model level": "ultimate outcome", "baseline 2022 (clinic regions)": None,
             "2025": None, "2027": None, "target 2027": "long term", "data source": "dialysis registry (not in this panel)"})
t = pd.DataFrame(rows)
t.to_csv(os.path.join(ROOT, "docs", "performance_information_profile.csv"), index=False)
print(t.to_string(index=False))
```

```text
                                          indicator    logic model level  baseline 2022 (clinic regions)  2025  2027                    target 2027                           data source
UACR tests per 1,000 people with diabetes per month               output                           32.85 40.58 48.50                           50.0                     laboratory claims
         SGLT2 inhibitor starts per 1,000 per month intermediate outcome                            4.51  5.80  5.83 increase vs comparison regions                           drug claims
         SGLT2 + Renavex starts per 1,000 per month intermediate outcome                            4.51  5.89  7.30 increase vs comparison regions                           drug claims
                           Kidney failure incidence     ultimate outcome                             NaN   NaN   NaN                      long term dialysis registry (not in this panel)
```

In clinic regions, UACR testing rose from 32.9 to 48.5 per 1,000 per month, close to the 2027 target of 50. SGLT2 and Renavex starts rose from 4.5 to 7.3. Both look like success. But indicators describe what happened in the regions, not what the program caused: Renavex was listed during this period, and SGLT2 use was rising everywhere. Performance measurement tracks; evaluation attributes.

---

## 37.4 Effectiveness along the results chain (45 min)

Estimate the clinics' effect on each indicator with Day 33's imputation estimator, comparing clinic regions with untreated region-months:

```python
def results_chain(p, outcomes=("uacr_rate", "sglt2_rate", "nephro_rate")):
    """The clinic effect on each indicator along the logic model, by the imputation estimator (Day 33).
    Returns a DataFrame: outcome, ATT, treated cells, baseline mean in treated cells before opening."""
    from corridor.policy import imputation_att
    rows = []
    for y in outcomes:
        att, cells = imputation_att(p, y)
        pre = p[(p.clinic == 0) & np.isfinite(p.g)][y].mean()
        rows.append({"outcome": y, "att": att, "cells": len(cells), "pre_mean_clinic_regions": pre})
    return pd.DataFrame(rows)
```

```python
"""Day 37.4: effectiveness along the results chain - did each link of the logic model move?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import results_chain  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
r = results_chain(p)
r["relative"] = r.att / r.pre_mean_clinic_regions
labels = {"uacr_rate": "UACR tests (output)", "sglt2_rate": "SGLT2 starts (intermediate)",
          "nephro_rate": "SGLT2 + Renavex starts (intermediate)"}
print(f"{'indicator':<38}{'effect per 1,000/month':>24}{'relative to pre-clinic level':>30}")
for _, row in r.iterrows():
    print(f"{labels[row.outcome]:<38}{row.att:>+24.2f}{row.relative:>+30.0%}")
print(f"\n(imputation estimator, {int(r.cells.iloc[0])} clinic region-months; the clinics' first months to Dec 2027)")
```

```text
indicator                               effect per 1,000/month  relative to pre-clinic level
UACR tests (output)                                     +10.67                          +32%
SGLT2 starts (intermediate)                              +0.15                           +3%
SGLT2 + Renavex starts (intermediate)                    +0.15                           +3%

(imputation estimator, 240 clinic region-months; the clinics' first months to Dec 2027)
```

Testing rose by 10.7 per 1,000 per month, 32% above the clinic regions' pre-opening level. The next link barely moved: SGLT2 starts +0.15 (+3%), SGLT2 + Renavex +0.15. The R check with the `did` package puts a confidence interval on it:

```r
# Day 37: the clinics' effect on UACR testing and on SGLT2 starts with the did package (with CIs).
suppressPackageStartupMessages({ library(did) })
p <- read.csv("data/drug_utilization_monthly.csv")
r <- read.csv("data/kidney_clinic_rollout.csv")
p <- merge(p, r, by = "region")
p$t <- (as.integer(substr(p$month, 1, 4)) - 2021) * 12 + as.integer(substr(p$month, 6, 7))
p$g <- ifelse(is.na(p$clinic_opened) | p$clinic_opened == "", 0,
              (as.integer(substr(p$clinic_opened, 1, 4)) - 2021) * 12 + as.integer(substr(p$clinic_opened, 6, 7)))
p$id <- as.integer(factor(p$region))
p$uacr <- 1000 * p$uacr_tests / p$people_with_diabetes
p$sglt2 <- 1000 * p$sglt2_starts / p$people_with_diabetes
set.seed(2026)
for (y in c("uacr", "sglt2")) {
  a <- suppressWarnings(att_gt(yname = y, tname = "t", idname = "id", gname = "g", data = p,
                               control_group = "notyettreated", bstrap = TRUE, cband = FALSE))
  s <- aggte(a, type = "simple")
  cat(sprintf("%-6s ATT %+.2f (95%% CI %+.2f to %+.2f)\n", y, s$overall.att, s$overall.att - 1.96 * s$overall.se,
              s$overall.att + 1.96 * s$overall.se))
}
```

```text
uacr   ATT +12.14 (95% CI +9.51 to +14.78)
sglt2  ATT +0.23 (95% CI -0.38 to +0.85)
```

The SGLT2 interval (−0.38 to +0.85) includes zero and rules out large effects. The logic model's second arrow is broken: abnormal results are not turning into prescriptions.

**Try it (15 min).** Perhaps prescribing follows testing with a delay. Estimate the effects by year since opening.

<details><summary>Solution</summary>

```python
"""Day 37 try it: maybe prescribing follows testing with a delay. SGLT2 effect by years since opening."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.policy import imputation_att, load_panel  # noqa: E402

p = load_panel()
for y in ("uacr_rate", "sglt2_rate"):
    _, cells = imputation_att(p, y)
    by = cells.groupby(cells.e // 12).effect.agg(["mean", "size"])
    print(f"{y}: " + "   ".join(f"year {int(k) + 1}: {v['mean']:+.2f} ({int(v['size'])} cells)" for k, v in by.iterrows()))
```

```text
uacr_rate: year 1: +4.98 (84 cells)   year 2: +11.47 (75 cells)   year 3: +15.33 (54 cells)   year 4: +16.76 (24 cells)   year 5: +17.27 (3 cells)
sglt2_rate: year 1: +0.14 (84 cells)   year 2: +0.10 (75 cells)   year 3: +0.06 (54 cells)   year 4: +0.46 (24 cells)   year 5: +0.66 (3 cells)
```

Testing builds year after year (+5 in year 1, +17 by year 4). SGLT2 starts stay near zero in years 1–3. Years 4 and 5 rest on 24 and 3 region-months from one or two regions, too few to read anything into. No delayed effect is visible where the data can show one.

</details>

---

## 37.5 Efficiency (30 min)

Efficiency relates results to resources: here, program cost per additional UACR test. The additional tests come from the imputation estimates, cell by cell.

```python
def extra_tests(p):
    """Additional UACR tests attributable to the clinics, per region and year: imputed effect x people / 1,000."""
    from corridor.policy import imputation_att
    _, cells = imputation_att(p, "uacr_rate")
    cells = cells.assign(year=cells.month.dt.year, extra=cells.effect * cells.people_with_diabetes / 1000)
    return cells.groupby(["region", "year"], as_index=False).extra.sum()
```

```python
"""Day 37.5: efficiency - program cost per additional UACR test."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import clinic_costs, extra_tests  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
c = clinic_costs()
x = extra_tests(p)
m = c.merge(x, on=["region", "year"], how="left").fillna({"extra": 0})
by = m.groupby("region").agg(cost=("program_cost_cad", "sum"), extra=("extra", "sum"), months=("months_open", "sum"))
by["cost_per_extra_test"] = by.cost / by.extra
print(by.assign(cost=by.cost.map("${:,.0f}".format), extra=by.extra.round(0).astype(int),
                cost_per_extra_test=by.cost_per_extra_test.map("${:,.0f}".format)).to_string())
print(f"\nall clinics, opening to Dec 2027: ${m.program_cost_cad.sum():,.0f} for {m.extra.sum():,.0f} additional tests = "
      f"${m.program_cost_cad.sum() / m.extra.sum():,.0f} per additional test")
```

```text
              cost   extra  months cost_per_extra_test
region                                                
ON-CEN  $4,447,639   69308      33                 $64
ON-EST  $5,044,095  102653      42                 $49
ON-TOR  $4,941,365  120911      51                 $41
ON-WST  $1,876,767    7000      15                $268
QC-03   $1,326,353    6340      24                $209
QC-06   $3,193,881   60345      42                 $53
QC-16   $2,219,157   23943      33                 $93

all clinics, opening to Dec 2027: $23,049,257 for 390,499 additional tests = $59 per additional test
```

Across all clinics, $23 million bought about 390,000 additional tests: $59 per test. Mature clinics cost $41–64 per test; the newest (Ontario West, Capitale-Nationale) cost over $200, because start-up costs come before the effect builds. Efficiency must be judged over the program's life, not its first year. A UACR test itself costs a few dollars, so $59 per *additional* test is only good value if testing leads somewhere, which brings back 37.4's finding.

> **Why it matters at work:** federal evaluators (Health Canada, PHAC, CIHR), provincial ministries and Ontario Health produce evaluations in exactly this format, and consulting firms bid on them. An evaluation that combines a logic model with a credible impact design (Days 31–36) and an honest cost analysis is rarer than it should be.
>
> **Where you'll meet this:** departmental evaluation reports on canada.ca; Ontario Health program evaluations; the Canadian Evaluation Society's credentialed evaluator competencies

---

## 37.6 Truth check (20 min)

```python
"""Day 37 truth check: the clinic effects along the results chain against the generator."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import results_chain  # noqa: E402
from corridor.policy import load_panel, truth_panel  # noqa: E402

p = load_panel()
r = results_chain(p).set_index("outcome")
tr = truth_panel().merge(p[["region", "month", "t", "g"]], on=["region", "month"])
tr = tr[tr.t >= tr.g]
print(f"UACR tests: estimate {r.att['uacr_rate']:+.2f}, truth {(tr.uacr_rate - tr.uacr_rate_no_clinic).mean():+.2f}")
print(f"SGLT2 starts: estimate {r.att['sglt2_rate']:+.3f}, truth 0 (the generator's clinics change testing only)")
print(f"SGLT2 + Renavex starts: estimate {r.att['nephro_rate']:+.3f}, truth 0")
```

```text
UACR tests: estimate +10.67, truth +10.58
SGLT2 starts: estimate +0.148, truth 0 (the generator's clinics change testing only)
SGLT2 + Renavex starts: estimate +0.149, truth 0
```

The generator's clinics change testing only. The evaluation found exactly that: 10.7 against a true 10.6 for testing, and no detectable effect on prescribing, where the truth is zero.

---

## 37.7 Monitoring is not impact (20 min)

**Bug of the day.** A clinic manager's report: "SGLT2 starts rose 6% in the year after our clinics opened; in Montréal, 23%."

```python
"""Day 37 bug of the day: 'SGLT2 starts rose after the clinics opened' - performance data read as impact."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.policy import load_panel  # noqa: E402

p = load_panel()
rows = []
for region, d in p[np.isfinite(p.g)].groupby("region"):
    g = d.g.iloc[0]
    before = d[(d.t >= g - 12) & (d.t < g)].sglt2_rate.mean()
    after = d[(d.t >= g) & (d.t < g + 12)].sglt2_rate.mean()
    never = p[~np.isfinite(p.g)]
    nb = never[(never.t >= g - 12) & (never.t < g)].sglt2_rate.mean()
    na = never[(never.t >= g) & (never.t < g + 12)].sglt2_rate.mean()
    rows.append((region, after / before - 1, na / nb - 1))
print(f"{'clinic region':<14}{'SGLT2 starts, year after vs year before':>40}{'regions without a clinic, same years':>40}")
for r, a, b in rows:
    print(f"{r:<14}{a:>+40.1%}{b:>+40.1%}")
print(f"\naverage: clinic regions {np.mean([a for _, a, _ in rows]):+.1%}, comparison regions {np.mean([b for _, _, b in rows]):+.1%}")
```

```text
clinic region  SGLT2 starts, year after vs year before    regions without a clinic, same years
ON-CEN                                           +3.4%                                  +11.6%
ON-EST                                           +8.2%                                   +6.1%
ON-TOR                                           +8.3%                                   +6.4%
ON-WST                                           -3.0%                                   -3.7%
QC-03                                            +0.9%                                   +0.2%
QC-06                                           +22.7%                                   +6.1%
QC-16                                            +1.2%                                  +11.6%

average: clinic regions +6.0%, comparison regions +5.5%
```

In the same years, regions without a clinic rose by 5.5%. The +23% in Montréal (QC-06) is real, but so is the variation across regions without a clinic. Performance indicators, read before and after, credit a program with everything that changed while it ran. The fix is a comparison (Days 31–36), or at least an honest statement that the indicator is not an impact.

---

## 37.8 Mini-project: the evaluation summary (40 min)

Write the summary a deputy minister reads, in Policy on Results terms, to `docs/clinic_evaluation_summary.md`:

```python
"""Day 37 mini-project: the evaluation summary in Policy on Results terms - relevance, effectiveness,
efficiency - written to docs/clinic_evaluation_summary.md from the analyses."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import GUIDELINE_UACR, clinic_costs, extra_tests, results_chain  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
base = p[p.month.dt.year == 2022].uacr_rate.mean()
r = results_chain(p).set_index("outcome")
c = clinic_costs().merge(extra_tests(p), on=["region", "year"], how="left").fillna({"extra": 0})
cost, extra = c.program_cost_cad.sum(), c.extra.sum()
text = f"""# Evaluation of the regional kidney care clinics, 2023-2027 (summary)

**Relevance.** In 2022, adults with diabetes received {base:.1f} UACR tests per 1,000 per month, {base / GUIDELINE_UACR:.0%} of the
guideline level of one test per person per year. The need the program addresses was real in every region.

**Effectiveness.** The clinics increased UACR testing by {r.att['uacr_rate']:.1f} tests per 1,000 per month
({r.att['uacr_rate'] / r.pre_mean_clinic_regions['uacr_rate']:.0%} above the clinic regions' pre-opening level), and the effect
grew over the first two years. There is no evidence that the next link in the logic model moved: SGLT2 inhibitor
starts changed by {r.att['sglt2_rate']:+.2f} per 1,000 per month ({r.att['sglt2_rate'] / r.pre_mean_clinic_regions['sglt2_rate']:+.0%}),
SGLT2 + Renavex starts by {r.att['nephro_rate']:+.2f}. More testing has not yet translated into more treatment.

**Efficiency.** The clinics cost ${cost / 1e6:.1f} million to December 2027 and produced about {extra:,.0f} additional tests:
${cost / extra:,.0f} per additional test.

**Recommendation.** Keep the testing function, and add a mechanism that turns abnormal results into treatment
(results sent to the prescriber with a treatment prompt). Re-evaluate prescribing in two years; kidney failure cannot
be assessed before 2030.
"""
open(os.path.join(ROOT, "docs", "clinic_evaluation_summary.md"), "w", encoding="utf-8").write(text)
print(text)
```

```text
# Evaluation of the regional kidney care clinics, 2023-2027 (summary)

**Relevance.** In 2022, adults with diabetes received 32.0 UACR tests per 1,000 per month, 38% of the
guideline level of one test per person per year. The need the program addresses was real in every region.

**Effectiveness.** The clinics increased UACR testing by 10.7 tests per 1,000 per month
(32% above the clinic regions' pre-opening level), and the effect
grew over the first two years. There is no evidence that the next link in the logic model moved: SGLT2 inhibitor
starts changed by +0.15 per 1,000 per month (+3%),
SGLT2 + Renavex starts by +0.15. More testing has not yet translated into more treatment.

**Efficiency.** The clinics cost $23.0 million to December 2027 and produced about 390,499 additional tests:
$59 per additional test.

**Recommendation.** Keep the testing function, and add a mechanism that turns abnormal results into treatment
(results sent to the prescriber with a treatment prompt). Re-evaluate prescribing in two years; kidney failure cannot
be assessed before 2030.
```

Notice the recommendation. The evaluation does not say "the program failed"; it says which link of the logic model failed and proposes a fix to test. That is what makes an evaluation useful to the people who run the program.

### 37.9 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 37: program evaluation of the kidney care clinics"
```

### Day 37 checklist

- [ ] I can draw a logic model with an indicator and data source for every box
- [ ] I assess relevance, effectiveness and efficiency, the Policy on Results issues
- [ ] I distinguish performance indicators (what happened) from impact (what the program caused)
- [ ] I test each link of the results chain, not just the first
- [ ] I report cost per result over the program's life and recommend what to change

## Bloc français (30 min)

**Thème : l'évaluation de programme.**

> L'évaluation des cliniques régionales de soins rénaux examine la pertinence, l'efficacité et l'efficience du programme. Le modèle logique relie les activités aux extrants, puis aux résultats immédiats, intermédiaires et ultimes. Les cliniques ont augmenté le dépistage de l'albuminurie de 32 %, mais les prescriptions de médicaments protecteurs n'ont pas changé. Le maillon entre le dépistage et le traitement doit être renforcé.

| Français | English |
|---|---|
| l'évaluation de programme | program evaluation |
| le modèle logique | the logic model |
| les intrants | inputs |
| les extrants | outputs |
| les résultats immédiats / intermédiaires / ultimes | immediate / intermediate / ultimate outcomes |
| la pertinence | relevance |
| l'efficacité | effectiveness |
| l'efficience | efficiency |
| le profil de l'information sur le rendement | the Performance Information Profile |
| l'indicateur de rendement | the performance indicator |
| la Politique sur les résultats | the Policy on Results |
| la recommandation | the recommendation |

**Exercices**

1. Translate: "Testing increased, but prescribing did not."
2. Translate: « Un indicateur de rendement décrit ce qui s'est passé ; une évaluation d'impact explique ce que le programme a causé. »
3. In three French sentences, summarize the efficiency finding for a deputy minister.

<details><summary>Réponses</summary>

1. *Le dépistage a augmenté, mais pas les prescriptions.*
2. "A performance indicator describes what happened; an impact evaluation explains what the program caused."
3. Example: *Les cliniques ont coûté 23 millions de dollars jusqu'en décembre 2027. Elles ont produit environ 390 000 tests supplémentaires, soit 59 $ par test. Ce coût n'est justifié que si les résultats anormaux mènent à un traitement.*

</details>

---

# DAY 38 — Equity and Distributional Effects

An average effect hides who benefited. Canadian HTA and policy bodies increasingly ask the distributional question: did the policy reduce or widen health inequalities between income groups, between rural and urban areas? Today you measure the income gradient in glycemic emergencies, summarize it with a concentration index, estimate Ontario's CGM policy effect separately for each income quintile and for rural and urban areas, and ask whether the policy narrowed the gap.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 38.1 The gradient |
| 0:35 – 1:15 | 38.2 The concentration index |
| 1:15 – 1:30 | Break |
| 1:30 – 2:20 | 38.3 Effects by income and rurality |
| 2:20 – 2:50 | 38.4 Did inequality narrow? |
| 2:50 – 3:05 | Break |
| 3:05 – 3:30 | 38.5 Truth check |
| 3:30 – 3:50 | 38.6 Quintiles upside down |
| 3:50 – 4:50 | 38.7 Mini-project: who benefited |
| 4:50 – 5:00 | 38.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 38.1 The gradient (35 min)

```python
"""Day 38.1: who has glycemic emergencies? Ontario, 2016-2023, by income quintile and rurality."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import load_by_income  # noqa: E402

d = load_by_income()
on = d[(d.province == "ON") & (d.quarter < "2024")]
g = on.groupby(["income_quintile", "rural"])[["glycemic_ed_visits", "adults_with_diabetes"]].sum()
rate = (1000 * g.glycemic_ed_visits / g.adults_with_diabetes).unstack()
rate.columns = ["urban", "rural"]
share = on[on.quarter == "2023Q4"].groupby("income_quintile").adults_with_diabetes.sum()
rate["share of adults with diabetes"] = (share / share.sum()).map("{:.0%}".format)
print("ED visits for glycemic emergencies per 1,000 adults with diabetes per quarter, Ontario 2016-2023:")
print(rate.round(2).to_string())
print(f"\nlowest vs highest income quintile (urban): {rate.urban[1] / rate.urban[5]:.2f} times; "
      f"rural vs urban (quintile 3): {rate.rural[3] / rate.urban[3]:.2f} times")
fig, ax = plt.subplots(figsize=(6, 3.6))
for col, c in (("urban", "#4f9cf9"), ("rural", "#f5a524")):
    ax.plot(rate.index, rate[col], "o-", color=c, label=col)
ax.set_xticks(range(1, 6))
ax.set_xticklabels(["Q1\n(lowest)", "Q2", "Q3", "Q4", "Q5\n(highest)"])
ax.set_ylabel("visits per 1,000 per quarter")
ax.set_xlabel("neighbourhood income quintile")
ax.legend(frameon=False)
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day38_gradient.png"), dpi=150)
print("wrote figures/day38_gradient.png")
```

```text
ED visits for glycemic emergencies per 1,000 adults with diabetes per quarter, Ontario 2016-2023:
                 urban  rural share of adults with diabetes
income_quintile                                            
1                 6.10   7.71                           26%
2                 5.07   6.15                           22%
3                 4.18   5.24                           20%
4                 3.55   4.34                           17%
5                 2.92   3.73                           15%

lowest vs highest income quintile (urban): 2.09 times; rural vs urban (quintile 3): 1.25 times
wrote figures/day38_gradient.png
```

![Glycemic emergencies by income quintile and rurality](figures/day38_gradient.png)

Adults with diabetes in the lowest-income neighbourhoods have about twice the rate of glycemic emergencies of those in the highest (6.1 vs 2.9 per 1,000 per quarter), and rural adults a quarter more than urban ones at every income level. Diabetes itself is also more common at lower income: the lowest quintile holds 26% of adults with diabetes, the highest 15%. Income here is **neighbourhood** income (area-based, as in most Canadian administrative data, from postal codes), which is a proxy for individual income.

---

## 38.2 The concentration index (40 min)

The **concentration index** summarizes a gradient in one number. Rank people by income, then measure how far the cumulative share of the outcome departs from the cumulative share of the population. It runs from −1 (everything concentrated among the poorest) to +1 (among the richest); 0 means equality.

```python
def concentration_index(rate, pop, rank_low_to_high=None):
    """Concentration index for grouped data (groups ordered from lowest to highest income):
    C = 2 cov(y, r) / mean(y), with r the fractional rank of each group's midpoint, weighted by population.
    Negative = the outcome is concentrated among lower-income people."""
    y, w = np.asarray(rate, float), np.asarray(pop, float)
    w = w / w.sum()
    r = np.cumsum(w) - w / 2
    mu = np.sum(w * y)
    return float(2 * np.sum(w * (y - mu) * (r - np.sum(w * r))) / mu)
```

```python
"""Day 38.2: the concentration index - one number for how unequally an outcome falls across income."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import concentration_index, load_by_income  # noqa: E402

d = load_by_income()
pre = d[d.quarter < "2024"]
print(f"{'province':<10}{'concentration index (2016-2023)':>33}{'Q1/Q5 rate ratio':>18}")
for prov, s in pre.groupby("province"):
    g = s.groupby("income_quintile")[["glycemic_ed_visits", "adults_with_diabetes"]].sum()
    r = 1000 * g.glycemic_ed_visits / g.adults_with_diabetes
    print(f"{prov:<10}{concentration_index(r, g.adults_with_diabetes):>33.3f}{r[1] / r[5]:>18.2f}")
```

```text
province    concentration index (2016-2023)  Q1/Q5 rate ratio
AB                                   -0.132              1.99
BC                                   -0.137              2.05
MB                                   -0.137              2.14
NB                                   -0.143              2.14
NL                                   -0.135              2.06
NS                                   -0.142              2.08
ON                                   -0.139              2.09
PE                                   -0.146              1.90
QC                                   -0.137              2.04
SK                                   -0.140              2.15
```

Every province has a similar pro-poor concentration of glycemic emergencies (−0.13 to −0.15), with the lowest quintile having about twice the highest quintile's rate. The concentration index uses all five groups and their sizes; the Q1/Q5 ratio uses only the extremes. Report both: the ratio is easier to explain, and the index is harder to game.

**Check it in R** with the "convenient regression" (the slope of a transformed outcome on the fractional rank):

```r
# Day 38: the concentration index in R by the "convenient regression" (Kakwani, Wagstaff and van Doorslaer):
# regress 2 * var(r) * y / mean(y) on the fractional rank r; the slope is the concentration index.
d <- read.csv("data/provincial_diabetes_quarterly_by_income.csv")
s <- subset(d, province == "ON" & quarter < "2024")
g <- aggregate(cbind(glycemic_ed_visits, adults_with_diabetes) ~ income_quintile, data = s, FUN = sum)
g$y <- 1000 * g$glycemic_ed_visits / g$adults_with_diabetes
w <- g$adults_with_diabetes / sum(g$adults_with_diabetes)
r <- cumsum(w) - w / 2
mu <- sum(w * g$y)
vr <- sum(w * (r - sum(w * r))^2)
m <- lm(I(2 * vr * y / mu) ~ r, weights = w, data = g)
cat(sprintf("Ontario 2016-2023: concentration index %.3f\n", coef(m)["r"]))
```

```text
Ontario 2016-2023: concentration index -0.139
```

---

## 38.3 Effects by income and rurality (50 min)

Run Day 34's synthetic control separately for each stratum: Ontario's lowest-income quintile against a weighted combination of the lowest-income quintiles of the other provinces, and so on.

```python
"""Day 38.3: the CGM policy's effect in each income quintile and in rural and urban Ontario - a synthetic
control per stratum, with the same stratum in the other provinces as donors."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import load_by_income, stratum_people, stratum_wide  # noqa: E402
from corridor.quasi import synth  # noqa: E402

d = load_by_income()
rows = []
for label, by in [(f"income Q{q}", {"income_quintile": q}) for q in range(1, 6)] + [("urban", {"rural": 0}), ("rural", {"rural": 1})]:
    w = stratum_wide(d, by)
    r = synth(w, "ON", "2024Q1", [c for c in w.columns if c not in ("ON", "SK")])
    post = w.index >= "2024Q1"
    n = stratum_people(d, by)
    rows.append({"stratum": label, "pre_rmspe": round(r["pre_rmspe"], 3), "synthetic_rate": round(r["synthetic"][post].mean(), 3),
                 "effect_per_1000": round(r["gap"][post].mean(), 3),
                 "relative": round(r["gap"][post].mean() / r["synthetic"][post].mean(), 3),
                 "visits_avoided": round(float(-(r["gap"][post] * n[post] / 1000).sum()))})
t = pd.DataFrame(rows)
t.to_csv(os.path.join(ROOT, "docs", "cgm_distributional.csv"), index=False)
print(t.to_string(index=False))
q = t[t.stratum.str.startswith("income")]
print(f"\nshare of visits avoided in the two lowest income quintiles: {q.visits_avoided[:2].sum() / q.visits_avoided.sum():.0%} "
      f"(they hold 48% of adults with diabetes)")
```

```text
  stratum  pre_rmspe  synthetic_rate  effect_per_1000  relative  visits_avoided
income Q1      0.159           5.456           -0.764    -0.140            4447
income Q2      0.170           4.524           -0.529    -0.117            2605
income Q3      0.221           3.823           -0.386    -0.101            1730
income Q4      0.223           3.121           -0.019    -0.006              72
income Q5      0.179           2.557            0.060     0.024            -203
    urban      0.139           3.964           -0.411    -0.104            7909
    rural      0.260           5.050           -0.403    -0.080            1265

share of visits avoided in the two lowest income quintiles: 82% (they hold 48% of adults with diabetes)
```

The lowest-income quintile gained most: −0.76 visits per 1,000 per quarter (14%), against near zero in the two highest quintiles. Two mechanisms are at work. Lower-income adults had more emergencies to prevent, and higher-income adults were more likely to have private coverage that already paid for CGMs, so the public program changed little for them. **82% of the emergency visits avoided** were in the two lowest quintiles, which hold 48% of adults with diabetes. Rural and urban adults gained similar absolute amounts (−0.40 and −0.41), so the relative gain was smaller for rural adults (8% vs 10%). The rural synthetic control also fits less well (pre-period RMSPE 0.26).

**Try it (15 min).** Some HTA bodies and governments apply **equity weights**: a health gain counts more for a disadvantaged group. Recompute the visits avoided with moderate and strong weights for lower-income quintiles.

<details><summary>Solution</summary>

```python
"""Day 38 try it: equity-weighted visits avoided - what if avoiding a visit counts more for lower-income adults?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402

t = pd.read_csv(os.path.join(ROOT, "docs", "cgm_distributional.csv"))
q = t[t.stratum.str.startswith("income")].reset_index(drop=True)
for name, w in (("none (all 1)", [1, 1, 1, 1, 1]), ("moderate (1.4 ... 0.6)", [1.4, 1.2, 1.0, 0.8, 0.6]),
                ("strong (2.0 ... 0.4)", [2.0, 1.5, 1.0, 0.7, 0.4])):
    print(f"equity weights {name:<24}: weighted visits avoided {sum(a * b for a, b in zip(q.visits_avoided, w)):>8,.0f}")
```

```text
equity weights none (all 1)            : weighted visits avoided    8,651
equity weights moderate (1.4 ... 0.6)  : weighted visits avoided   11,018
equity weights strong (2.0 ... 0.4)    : weighted visits avoided   14,501
```

Because the gains fall mostly on lower-income adults, equity weights raise the policy's value: from 8,651 to 11,018 (moderate) or 14,501 (strong) weighted visits avoided. Distributional cost-effectiveness analysis (Day 89) formalizes this. Its key idea is already here: the same total effect is worth more when it reduces inequality.

</details>

---

## 38.4 Did inequality narrow? (30 min)

Compare the concentration index of what happened in 2026–2027 with the counterfactual one, built from each quintile's synthetic control:

```python
"""Day 38.4: did the policy narrow the income gradient? Concentration index in 2024-2027, actual vs the
synthetic counterfactual (each quintile's synthetic control)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import concentration_index, load_by_income, stratum_people, stratum_wide  # noqa: E402
from corridor.quasi import synth  # noqa: E402

d = load_by_income()
actual, counterfactual, pop = [], [], []
for q in range(1, 6):
    w = stratum_wide(d, {"income_quintile": q})
    r = synth(w, "ON", "2024Q1", [c for c in w.columns if c not in ("ON", "SK")])
    post = w.index >= "2026Q1"                                         # once the effect has built up
    actual.append(w.ON[post].mean())
    counterfactual.append(r["synthetic"][post].mean())
    pop.append(stratum_people(d, {"income_quintile": q})[post].mean())
ci_a, ci_c = concentration_index(actual, pop), concentration_index(counterfactual, pop)
print(f"Ontario 2026-2027, concentration index of glycemic ED visits: actual {ci_a:.3f}, without the policy {ci_c:.3f}")
print(f"Q1/Q5 rate ratio: actual {actual[0] / actual[4]:.2f}, without the policy {counterfactual[0] / counterfactual[4]:.2f}")
```

```text
Ontario 2026-2027, concentration index of glycemic ED visits: actual -0.107, without the policy -0.141
Q1/Q5 rate ratio: actual 1.78, without the policy 2.12
```

Without the policy, the concentration index would have stayed at −0.141; with it, −0.107. The Q1/Q5 ratio falls from 2.12 to 1.78. The policy reduced income-related inequality in glycemic emergencies by about a quarter. This is the sentence an equity analysis exists to produce: not "the policy works", but "the policy works and narrows the gap".

> **Why it matters at work:** CDA-AMC's guidelines discuss equity considerations, and INESSS weighs social and ethical aspects in its overall value assessment. The federal Gender-based Analysis Plus (GBA Plus) asks departments to analyse how initiatives affect diverse groups of people. Analysts who can estimate effects by income and rurality, and say whether a gap narrowed, answer these requirements with evidence instead of narrative.
>
> **Where you'll meet this:** GBA Plus sections of federal evaluations; CIHI's health inequalities reporting; distributional cost-effectiveness analysis (Day 89)

---

## 38.5 Truth check (25 min)

```python
"""Day 38 truth check: stratum effects and the change in inequality against the generator."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import concentration_index, load_by_income, truth_by_income  # noqa: E402

d = load_by_income()
t = truth_by_income().merge(d, on=["province", "quarter", "income_quintile", "rural"])
on = t[(t.province == "ON") & (t.quarter >= "2024")]
est = pd.read_csv(os.path.join(ROOT, "docs", "cgm_distributional.csv")).set_index("stratum")


def truth(s):
    return ((s.rate_per_1000 - s.rate_no_cgm_policy) * s.adults_with_diabetes).sum() / s.adults_with_diabetes.sum()


print(f"{'stratum':<12}{'synthetic control':>18}{'truth':>8}")
for q in range(1, 6):
    print(f"{'income Q' + str(q):<12}{est.effect_per_1000['income Q' + str(q)]:>+18.3f}{truth(on[on.income_quintile == q]):>+8.3f}")
for r, lab in ((0, "urban"), (1, "rural")):
    print(f"{lab:<12}{est.effect_per_1000[lab]:>+18.3f}{truth(on[on.rural == r]):>+8.3f}")
late = on[on.quarter >= "2026"]
g = late.groupby("income_quintile").apply(lambda s: pd.Series({
    "a": (s.rate_per_1000 * s.adults_with_diabetes).sum() / s.adults_with_diabetes.sum(),
    "c": (s.rate_no_cgm_policy * s.adults_with_diabetes).sum() / s.adults_with_diabetes.sum(),
    "n": s.adults_with_diabetes.sum()}), include_groups=False)
print(f"\ntrue concentration index 2026-2027 (expected rates): with the policy {concentration_index(g.a, g.n):.3f}, "
      f"without {concentration_index(g.c, g.n):.3f}")
```

```text
stratum      synthetic control   truth
income Q1               -0.764  -0.755
income Q2               -0.529  -0.507
income Q3               -0.386  -0.325
income Q4               -0.019  -0.166
income Q5               +0.060  -0.080
urban                   -0.411  -0.428
rural                   -0.403  -0.321

true concentration index 2026-2027 (expected rates): with the policy -0.111, without -0.137
```

The stratum effects track the truth closely in the three lowest quintiles and for urban adults. For the two highest quintiles the true effects are small (−0.17 and −0.08) and the estimates are noise around them. The true concentration index moves from −0.137 to −0.111, and the estimated change (−0.141 to −0.107) is close. Rural adults' effect is overestimated (−0.40 vs −0.32), as the poorer pre-period fit warned.

---

## 38.6 Quintiles upside down (20 min)

**Bug of the day.** An analyst merges Quebec results computed with the INSPQ material deprivation index into a table of Statistics Canada income quintiles:

```python
"""Day 38 bug of the day: merging a table that numbers quintiles the other way round.

Statistics Canada income quintiles run from 1 = lowest income; Quebec's material deprivation index (INSPQ)
runs from 1 = least deprived. Merge one into the other without recoding and the gradient flips."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import concentration_index, load_by_income  # noqa: E402

d = load_by_income()
s = d[(d.province == "QC") & (d.quarter < "2024")]
g = s.groupby("income_quintile")[["glycemic_ed_visits", "adults_with_diabetes"]].sum()
r = 1000 * g.glycemic_ed_visits / g.adults_with_diabetes
print(f"Quebec, quintile 1 = lowest income:   concentration index {concentration_index(r, g.adults_with_diabetes):+.3f}")
print(f"the same rates, read as 1 = least deprived: {concentration_index(r[::-1].to_numpy(), g.adults_with_diabetes[::-1].to_numpy()):+.3f}")
```

```text
Quebec, quintile 1 = lowest income:   concentration index -0.137
the same rates, read as 1 = least deprived: +0.137
```

Statistics Canada's income quintiles run from 1 = lowest income; Quebec's deprivation index (and Ontario's Marginalization Index) run from 1 = least deprived. Read without recoding, a pro-poor concentration (−0.137) becomes pro-rich (+0.137), and the conclusion reverses. Every equity table should state, in its header, which end of the scale is disadvantaged.

---

## 38.7 Mini-project: who benefited (60 min)

```python
"""Day 38 mini-project: the distributional figure - effect per 1,000 and visits avoided, by income quintile."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402

t = pd.read_csv(os.path.join(ROOT, "docs", "cgm_distributional.csv"))
q = t[t.stratum.str.startswith("income")]
fig, (a1, a2) = plt.subplots(1, 2, figsize=(9, 3.4))
labels = ["Q1\n(lowest)", "Q2", "Q3", "Q4", "Q5\n(highest)"]
a1.bar(labels, -q.effect_per_1000, color="#3ecf8e")
a1.set_ylabel("visits avoided per 1,000 per quarter")
a2.bar(labels, q.visits_avoided, color="#22b8cf")
a2.set_ylabel("visits avoided, 2024-2027")
for ax in (a1, a2):
    ax.spines[["top", "right"]].set_visible(False)
fig.suptitle("Ontario CGM coverage: who benefited (synthetic control by income quintile)", fontsize=10)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day38_distributional.png"), dpi=150)
print("wrote figures/day38_distributional.png")
print(f"Q1 + Q2: {q.visits_avoided.iloc[:2].sum():,.0f} of {q.visits_avoided.sum():,.0f} visits avoided")
```

```text
wrote figures/day38_distributional.png
Q1 + Q2: 7,052 of 8,651 visits avoided
```

![Visits avoided by income quintile](figures/day38_distributional.png)

Write the distributional paragraph for the Day 40 brief: the gradient before the policy, who gained, and the change in the concentration index, with the caveat that income is measured at the neighbourhood level.

### 38.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 38: equity - concentration index and distributional effects of CGM coverage"
```

### Day 38 checklist

- [ ] I describe outcomes by income quintile and rurality before estimating anything
- [ ] I compute and interpret a concentration index and a Q1/Q5 ratio
- [ ] I estimate policy effects by stratum and report absolute and relative effects
- [ ] I state whether a policy narrowed or widened an inequality, with the counterfactual
- [ ] I check which end of every deprivation scale is disadvantaged

## Bloc français (30 min)

**Thème : l'équité en santé.**

> Les adultes diabétiques des quartiers les plus défavorisés ont deux fois plus d'urgences glycémiques que ceux des quartiers les plus aisés. La couverture des glucomètres en continu a surtout profité au premier quintile de revenu. L'indice de concentration est passé de −0,14 à −0,11 : la politique a réduit les inégalités d'environ un quart. Le revenu est mesuré à l'échelle du quartier.

| Français | English |
|---|---|
| l'équité en santé | health equity |
| les inégalités sociales de santé | social inequalities in health |
| le quintile de revenu | the income quintile |
| l'indice de défavorisation | the deprivation index |
| le milieu rural | rural areas |
| l'indice de concentration | the concentration index |
| le gradient social | the social gradient |
| l'effet distributionnel | the distributional effect |
| la pondération d'équité | equity weighting |
| l'analyse comparative entre les sexes plus (ACS Plus) | Gender-based Analysis Plus (GBA Plus) |
| défavorisé / favorisé | disadvantaged / advantaged |
| réduire l'écart | to narrow the gap |

**Exercices**

1. Translate: "82% of the visits avoided were in the two lowest income quintiles."
2. Translate: « Dans l'indice de l'INSPQ, le quintile 5 est le plus défavorisé. »
3. In three French sentences, explain why an equal relative effect can still widen an absolute gap.

<details><summary>Réponses</summary>

1. *82 % des visites évitées l'ont été dans les deux quintiles de revenu les plus bas.*
2. "In the INSPQ index, quintile 5 is the most deprived."
3. Example: *Si le risque baisse de 10 % dans tous les groupes, la baisse absolue est plus grande là où le risque est élevé. Mais si l'effet relatif est plus fort chez les mieux nantis, l'écart peut s'élargir. Il faut donc présenter les effets absolus et relatifs par groupe.*

</details>

---

# DAY 39 — Placebos, Falsification and Limitations

Every design in Module 4 rests on an untestable assumption: parallel trends, no coincident shocks, no other change at age 25, a good synthetic match. Untestable does not mean unexaminable. **Falsification tests** look for effects where there should be none: at a date before the policy, in an outcome the policy cannot affect, at a cutoff where nothing happens. Today you run them for every Module 4 analysis, learn why a "passed" placebo can still hide the bias you fear, and write the limitations section that turns these results into an honest argument.

| Time | Block |
|---|---|
| 0:00 – 0:45 | 39.1 Placebos in time |
| 0:45 – 1:20 | 39.2 Placebo outcomes |
| 1:20 – 1:35 | Break |
| 1:35 – 2:15 | 39.3 One table of checks |
| 2:15 – 2:45 | 39.4 Truth check: did the checks warn us? |
| 2:45 – 3:00 | Break |
| 3:00 – 3:20 | 39.5 Absence of evidence |
| 3:20 – 3:50 | 39.6 Equivalence tests |
| 3:50 – 4:50 | 39.7 Mini-project: the limitations section |
| 4:50 – 5:00 | 39.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 39.1 Placebos in time (45 min)

Pretend each policy started earlier, using only data from before the real start, and estimate its "effect". A credible design finds nothing.

```python
"""Day 39.1: placebos in time - pretend each policy started earlier and look for an 'effect' where none can be."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import did_effect  # noqa: E402
from corridor.policy import its, its_average_effect, load_panel, province_series  # noqa: E402
from corridor.quasi import load_provinces, synth  # noqa: E402

w = load_provinces()
pre = w[w.index < "2024Q1"]
donors = [c for c in w.columns if c not in ("ON", "SK")]
print("synthetic control, CGM (real start 2024 Q1), pre-policy data only:")
for fake in ("2021Q1", "2022Q1"):
    r = synth(pre, "ON", fake, donors)
    print(f"  fake start {fake}: gap {r['gap'][pre.index >= fake].mean():+.3f} (real effect -0.41)")
p = load_panel()
s = province_series(p, "ON")
print("ITS, Ontario SGLT2 starts (real listing October 2025), data before the listing:")
for fake, lab in ((33, "October 2023"), (45, "October 2024")):
    fit, d = its(s[s.t < 57].reset_index(drop=True), "sglt2_rate", fake)
    est, lo, hi = its_average_effect(fit, d, 12)
    print(f"  fake listing {lab}: first-year effect {est:+.2f} ({lo:+.2f} to {hi:+.2f}) (real estimate -0.82)")
print("DiD, Ontario vs Quebec, data before the listing:")
for fake, lab in ((33, "October 2023"), (45, "October 2024")):
    est, lo, hi = did_effect(p[p.t < 57], "sglt2_rate", "ON", fake, 56)
    print(f"  fake listing {lab}: {est:+.3f} ({lo:+.3f} to {hi:+.3f}) (real estimate -0.79)")
```

```text
synthetic control, CGM (real start 2024 Q1), pre-policy data only:
  fake start 2021Q1: gap +0.082 (real effect -0.41)
  fake start 2022Q1: gap +0.013 (real effect -0.41)
ITS, Ontario SGLT2 starts (real listing October 2025), data before the listing:
  fake listing October 2023: first-year effect -0.04 (-0.39 to +0.31) (real estimate -0.82)
  fake listing October 2024: first-year effect -0.31 (-0.64 to +0.02) (real estimate -0.82)
DiD, Ontario vs Quebec, data before the listing:
  fake listing October 2023: -0.252 (-0.518 to +0.014) (real estimate -0.79)
  fake listing October 2024: -0.309 (-0.708 to +0.089) (real estimate -0.79)
```

- **Synthetic control.** The synthetic Ontario finds nothing before 2024 (+0.08 and +0.01).
- **ITS and DiD.** Both find "effects" in October 2024, a year before the listing: −0.31 each, about 38–39% of their main estimates.

These are warnings. For the DiD, the provinces were converging (Day 32). For the ITS, Ontario's trend was not as straight as the model assumed.

---

## 39.2 Placebo outcomes (35 min)

A placebo outcome is one the policy cannot plausibly affect. A formulary listing cannot change who gets a UACR test.

```python
"""Day 39.2: placebo outcomes - outcomes the policy cannot plausibly affect."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import did_effect, results_chain  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
est, lo, hi = did_effect(p, "uacr_rate", "ON", 57, 60)
print(f"Renavex listing -> UACR testing (ON vs QC, Oct 2025-Jan 2026): {est:+.2f} ({lo:+.2f} to {hi:+.2f}) tests per 1,000 "
      "- a listing cannot change who gets tested")
print("   (but clinics opened in some regions in these months: the comparison mixes in another policy)")
q = p.assign(uacr_rate=p.uacr_rate)
q = q[(q.g > 61) | ~q.g.lt(1e9)]                             # regions with no clinic before February 2026
est, lo, hi = did_effect(q, "uacr_rate", "ON", 57, 60)
print(f"   ... restricted to regions without an open clinic: {est:+.2f} ({lo:+.2f} to {hi:+.2f})")
r = results_chain(p).set_index("outcome")
print(f"clinics -> SGLT2 starts: {r.att['sglt2_rate']:+.2f} per 1,000 (R did: +0.23, 95% CI -0.38 to +0.85) - "
      "here the 'placebo' is a real question: the logic model says it should move")
```

```text
Renavex listing -> UACR testing (ON vs QC, Oct 2025-Jan 2026): +2.76 (-4.14 to +9.67) tests per 1,000 - a listing cannot change who gets tested
   (but clinics opened in some regions in these months: the comparison mixes in another policy)
   ... restricted to regions without an open clinic: -0.32 (-1.59 to +0.94)
clinics -> SGLT2 starts: +0.15 per 1,000 (R did: +0.23, 95% CI -0.38 to +0.85) - here the 'placebo' is a real question: the logic model says it should move
```

The listing's "effect" on UACR testing (+2.8, CI −4.1 to +9.7) looks like nothing, but the comparison is contaminated: clinics were opening in some regions during these months. Restricted to regions without an open clinic, the placebo is −0.3 (CI −1.6 to +0.9). A placebo outcome tests the design only when nothing else moves that outcome; choosing one requires the same care as choosing a control group.

The clinics' effect on SGLT2 starts looks like a placebo result (near zero) but is not one: the logic model says it *should* move. Do not call a disappointing result a "falsification test".

---

## 39.3 One table of checks (40 min)

Collect the main check for every design in one table, `docs/falsification_checks.csv`, with each placebo expressed as a share of its main estimate:

```python
"""Day 39.3: every check in Module 4, in one table (docs/falsification_checks.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import did_effect  # noqa: E402
from corridor.policy import aggregate, callaway_santanna, its, its_average_effect, load_panel, province_series  # noqa: E402
from corridor.quasi import load_provinces, load_young_adults, rd_local_linear, synth  # noqa: E402

p = load_panel()
rows = []
fit, d = its(province_series(p, "ON")[lambda s: s.t < 57].reset_index(drop=True), "sglt2_rate", 45)
e, lo, hi = its_average_effect(fit, d, 12)
rows.append(("ITS (Day 31)", "placebo listing Oct 2024", e, lo, hi, -0.82))
e, lo, hi = did_effect(p[p.t < 57], "sglt2_rate", "ON", 45, 56)
rows.append(("DiD (Day 32)", "placebo listing Oct 2024", e, lo, hi, -0.79))
dyn = aggregate(callaway_santanna(p, "uacr_rate"), "dynamic")
rows.append(("staggered (Day 33)", "mean pre-period ATT, e = -24..-2", dyn.loc[-24:-2].mean(), np.nan, np.nan, 12.15))
w = load_provinces()
r = synth(w[w.index < "2024Q1"], "ON", "2022Q1", [c for c in w.columns if c not in ("ON", "SK")])
rows.append(("synthetic control (Day 34)", "placebo start 2022 Q1", r["gap"][w.index[w.index < "2024Q1"] >= "2022Q1"].mean(),
             np.nan, np.nan, -0.41))
y = load_young_adults().query("province == 'ON' and age < 25").assign(x=lambda s: s.age - 24)
y = y.assign(above=(y.x >= 0).astype(int))
k = rd_local_linear(y, "insulin_fill", 1.0)
rows.append(("RD (Day 35)", "placebo cutoff at 24", k["estimate"], k["estimate"] - 1.96 * k["se"], k["estimate"] + 1.96 * k["se"], -0.128))
t = pd.DataFrame(rows, columns=["design", "check", "placebo_estimate", "ci_low", "ci_high", "main_estimate"])
t["placebo_as_share_of_main"] = (t.placebo_estimate / t.main_estimate).round(2)
t = t.round(3)
t.to_csv(os.path.join(ROOT, "docs", "falsification_checks.csv"), index=False)
print(t.to_string(index=False))
```

```text
                    design                            check  placebo_estimate  ci_low  ci_high  main_estimate  placebo_as_share_of_main
              ITS (Day 31)         placebo listing Oct 2024            -0.308  -0.639    0.023         -0.820                      0.38
              DiD (Day 32)         placebo listing Oct 2024            -0.309  -0.708    0.089         -0.790                      0.39
        staggered (Day 33) mean pre-period ATT, e = -24..-2            -0.015     NaN      NaN         12.150                     -0.00
synthetic control (Day 34)            placebo start 2022 Q1             0.013     NaN      NaN         -0.410                     -0.03
               RD (Day 35)             placebo cutoff at 24             0.012  -0.001    0.025         -0.128                     -0.09
```

Read the last column. The synthetic control, the RD and the staggered design pass with placebos under 10% of their main effects. The ITS and the DiD have placebos about 38–39% of their main effects: something besides the policy moves those comparisons.

**Check it in R** (the DiD placebo with `fixest`):

```r
# Day 39: the placebo DiD (fake Ontario listing in October 2024) in R with fixest.
suppressPackageStartupMessages({ library(fixest) })
p <- read.csv("data/drug_utilization_monthly.csv")
p$t <- (as.integer(substr(p$month, 1, 4)) - 2021) * 12 + as.integer(substr(p$month, 6, 7)) - 1
p$rate <- 1000 * p$sglt2_starts / p$people_with_diabetes
w <- subset(p, t < 57)
w$D <- as.integer(w$province == "ON" & w$t >= 45)
m <- feols(rate ~ D | region + t, data = w, weights = ~people_with_diabetes, cluster = ~region)
print(round(coeftable(m), 3))
print(round(confint(m), 3))
```

```text
  Estimate Std. Error t value Pr(>|t|)
D   -0.309      0.202  -1.535    0.156
attr(,"vcov_type")
[1] "Clustered (region)"
   2.5 % 97.5 %
D -0.758   0.14
```

---

## 39.4 Truth check: did the checks warn us? (30 min)

```python
"""Day 39 truth check: which designs were biased, and did their falsification checks say so?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402

f = pd.read_csv(os.path.join(ROOT, "docs", "falsification_checks.csv")).set_index("design")
truth = {"ITS (Day 31)": -0.66, "DiD (Day 32)": -0.37, "staggered (Day 33)": 10.58, "synthetic control (Day 34)": -0.41,
         "RD (Day 35)": 0.22 * -0.548}            # reduced-form truth = true effect 0.22 x the first stage -0.548
print(f"{'design':<28}{'main':>8}{'truth':>8}{'bias':>8}{'placebo / main':>16}")
for d, tv in truth.items():
    m = f.main_estimate[d]
    print(f"{d:<28}{m:>+8.2f}{tv:>+8.2f}{m - tv:>+8.2f}{f.placebo_as_share_of_main[d]:>16.2f}")
print("\n(truths from Days 31-35; the RD truth is the true effect 0.22 times the first stage, -0.548)")
```

```text
design                          main   truth    bias  placebo / main
ITS (Day 31)                   -0.82   -0.66   -0.16            0.38
DiD (Day 32)                   -0.79   -0.37   -0.42            0.39
staggered (Day 33)            +12.15  +10.58   +1.57           -0.00
synthetic control (Day 34)     -0.41   -0.41   +0.00           -0.03
RD (Day 35)                    -0.13   -0.12   -0.01           -0.09

(truths from Days 31-35; the RD truth is the true effect 0.22 times the first stage, -0.548)
```

The two designs with large placebos (ITS and DiD) were the two biased ones: their estimates were 0.16 and 0.42 too large. The synthetic control and the RD passed their checks and were right. The staggered design (Callaway–Sant'Anna) passed its pre-trend check but was 1.6 too large. Its error came from noise in a single base month (Day 33), something pre-trends cannot detect; the imputation estimator was right.

The lesson cuts both ways. Falsification checks catch real problems (the DiD's converging trends). They cannot catch everything: post-period shocks (Day 31) and estimator noise leave no trace in the pre-period. A passed check reduces, but never removes, the need to argue the assumptions.

---

## 39.5 Absence of evidence (20 min)

**Bug of the day.** "The placebo DiD was not statistically significant (p = 0.16), so parallel trends holds."

```python
"""Day 39 bug of the day: 'the placebo test was not significant, so there is no bias'."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.evaluation import did_effect  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
e, lo, hi = did_effect(p[p.t < 57], "sglt2_rate", "ON", 45, 56)
print(f"placebo DiD (fake listing October 2024): {e:+.3f}, 95% CI {lo:+.3f} to {hi:+.3f}")
print(f"  p > 0.05, 'passed'. But the interval includes biases as large as {abs(lo):.2f} - "
      f"{abs(lo) / 0.79:.0%} of the main estimate (-0.79).")
print("  the true bias of the main DiD estimate was -0.42 (Day 32): inside this 'passed' interval.")
```

```text
placebo DiD (fake listing October 2024): -0.309, 95% CI -0.708 to +0.089
  p > 0.05, 'passed'. But the interval includes biases as large as 0.71 - 90% of the main estimate (-0.79).
  the true bias of the main DiD estimate was -0.42 (Day 32): inside this 'passed' interval.
```

The placebo's interval includes biases as large as 0.71, 90% of the main estimate, and the true bias (−0.42) sits inside it. A placebo test with low power "passes" whether or not the design is biased. The question is not "is the placebo significant?" but "is the placebo small enough, compared with the effect, to matter?".

---

## 39.6 Equivalence tests (30 min)

An **equivalence test** (two one-sided tests, TOST) turns the question around. It asks whether the placebo effect is *shown to be* smaller than a margin you decide in advance. If the 90% confidence interval lies entirely inside ± margin, equivalence is shown.

```python
def tost(estimate, lo90, hi90, margin):
    """Two one-sided tests: equivalence to zero within +/- margin is shown when the 90% CI lies inside it."""
    return bool(-margin < lo90 and hi90 < margin)
```

**Try it (20 min).** Test the two DiD placebos for equivalence at margins of 0.2, 0.4 and 0.8 starts per 1,000.

<details><summary>Solution</summary>

```python
"""Day 39 try it: equivalence tests (TOST) - show that a placebo effect is smaller than a margin you care about."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from scipy import stats  # noqa: E402

from corridor.evaluation import did_effect, tost  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
for fake, lab in ((33, "October 2023"), (45, "October 2024")):
    e, lo95, hi95 = did_effect(p[p.t < 57], "sglt2_rate", "ON", fake, 56)
    se = (hi95 - lo95) / (2 * 1.96)
    lo90, hi90 = e - stats.norm.ppf(0.95) * se, e + stats.norm.ppf(0.95) * se
    for margin in (0.2, 0.4, 0.8):
        print(f"placebo {lab}: 90% CI {lo90:+.2f} to {hi90:+.2f}; equivalent to zero within +/-{margin}: "
              f"{'yes' if tost(e, lo90, hi90, margin) else 'no'}")
```

```text
placebo October 2023: 90% CI -0.48 to -0.03; equivalent to zero within +/-0.2: no
placebo October 2023: 90% CI -0.48 to -0.03; equivalent to zero within +/-0.4: no
placebo October 2023: 90% CI -0.48 to -0.03; equivalent to zero within +/-0.8: yes
placebo October 2024: 90% CI -0.64 to +0.03; equivalent to zero within +/-0.2: no
placebo October 2024: 90% CI -0.64 to +0.03; equivalent to zero within +/-0.4: no
placebo October 2024: 90% CI -0.64 to +0.03; equivalent to zero within +/-0.8: yes
```

Neither placebo is shown to be smaller than 0.2 or 0.4; both are shown to be smaller than 0.8, which is about the size of the main estimate. So these checks rule out a bias as large as the whole effect, and nothing smaller. Choose the margin from what would change a decision, before you see the result. That turns a placebo into evidence.

</details>

> **Why it matters at work:** reviewers of policy evaluations and RWE submissions now expect falsification tests, and increasingly expect them to be interpreted with intervals and margins, not p-values. A table of checks with "placebo as a share of the main effect" is one of the most persuasive things a methods appendix can contain.
>
> **Where you'll meet this:** robustness and placebo appendices of policy evaluations; equivalence and non-inferiority logic in trials (Module 7); pre-registered analysis plans

---

## 39.7 Mini-project: the limitations section (60 min)

Write the Module 4 limitations section, `docs/m4_limitations.md`, organized by threat to validity (Shadish, Cook and Campbell's framework), with the evidence for each:

```python
"""Day 39 mini-project: the limitations section of the Module 4 policy brief (docs/m4_limitations.md),
organized by threats to validity, with the evidence for each."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402

f = pd.read_csv(os.path.join(ROOT, "docs", "falsification_checks.csv")).set_index("design")
rows = [
    ("History (another event at the same time)", "ITS of the listing (Day 31)",
     "No placebo can test the post-period; a coincident drop would be attributed to the listing",
     f"Placebo listing Oct 2024: {f.placebo_estimate['ITS (Day 31)']:+.2f} (pre-period only)"),
    ("Non-parallel trends", "DiD Ontario vs Quebec (Day 32)", "The provinces were converging before the listing",
     f"Placebo listing Oct 2024: {f.placebo_estimate['DiD (Day 32)']:+.2f} ({f.placebo_as_share_of_main['DiD (Day 32)']:.0%} of the main estimate)"),
    ("Heterogeneous timing effects", "Clinic rollout (Day 33)", "TWFE biased; Callaway-Sant'Anna and imputation used",
     f"Pre-period ATTs average {f.placebo_estimate['staggered (Day 33)']:+.2f}"),
    ("Donor pool / interpolation", "Synthetic control (Day 34)", "9 units: smallest possible p = 0.11; SK excluded",
     f"Placebo start 2022 Q1: {f.placebo_estimate['synthetic control (Day 34)']:+.3f}"),
    ("Discontinuities at 25 other than coverage", "RD (Day 35)", "Covariates not available to test",
     f"Placebo cutoff at 24: {f.placebo_estimate['RD (Day 35)']:+.3f}"),
    ("External validity", "All", "Invented population and policies; results transfer only through mechanisms", "-"),
]
lines = ["# Limitations and threats to validity (Module 4)", "",
         "| Threat | Analysis | Why it matters | Evidence |", "|---|---|---|---|"]
lines += [f"| {a} | {b} | {c} | {d} |" for a, b, c, d in rows]
lines += ["", "A placebo that is not statistically significant does not prove the absence of bias: each check is reported",
          "with its estimate and interval, and compared with the size of the main estimate."]
open(os.path.join(ROOT, "docs", "m4_limitations.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
print("\n".join(lines))
```

```text
# Limitations and threats to validity (Module 4)

| Threat | Analysis | Why it matters | Evidence |
|---|---|---|---|
| History (another event at the same time) | ITS of the listing (Day 31) | No placebo can test the post-period; a coincident drop would be attributed to the listing | Placebo listing Oct 2024: -0.31 (pre-period only) |
| Non-parallel trends | DiD Ontario vs Quebec (Day 32) | The provinces were converging before the listing | Placebo listing Oct 2024: -0.31 (39% of the main estimate) |
| Heterogeneous timing effects | Clinic rollout (Day 33) | TWFE biased; Callaway-Sant'Anna and imputation used | Pre-period ATTs average -0.01 |
| Donor pool / interpolation | Synthetic control (Day 34) | 9 units: smallest possible p = 0.11; SK excluded | Placebo start 2022 Q1: +0.013 |
| Discontinuities at 25 other than coverage | RD (Day 35) | Covariates not available to test | Placebo cutoff at 24: +0.012 |
| External validity | All | Invented population and policies; results transfer only through mechanisms | - |

A placebo that is not statistically significant does not prove the absence of bias: each check is reported
with its estimate and interval, and compared with the size of the main estimate.
```

A good limitations section is specific: it names the threat, the analysis it affects, the evidence for or against it, and the likely direction of any bias. "Results should be interpreted with caution" says none of that. Tomorrow's capstone brief uses this table.

### 39.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 39: placebos, falsification and limitations"
```

### Day 39 checklist

- [ ] I run placebos in time, on outcomes and at fake cutoffs for every design
- [ ] I express each placebo as a share of the main effect, with its interval
- [ ] I never read a non-significant placebo as proof of no bias
- [ ] I use equivalence tests with margins chosen before seeing the results
- [ ] I write limitations by threat to validity, with evidence and the direction of bias

## Bloc français (30 min)

**Thème : les tests de falsification et les limites.**

> Un test placebo cherche un effet là où il ne devrait pas y en avoir : avant la politique, sur un résultat que la politique ne peut pas modifier, ou à un faux seuil. Pour la méthode des doubles différences, l'effet placebo représente 39 % de l'effet principal : les tendances n'étaient pas parallèles. Un test placebo non significatif ne prouve pas l'absence de biais. La section des limites doit nommer chaque menace et présenter les données qui s'y rapportent.

| Français | English |
|---|---|
| le test de falsification | the falsification test |
| le test placebo | the placebo test |
| le résultat placebo | the placebo outcome |
| la date fictive | the fake date |
| la menace à la validité interne | the threat to internal validity |
| la validité externe | external validity |
| le test d'équivalence | the equivalence test |
| la marge d'équivalence | the equivalence margin |
| la puissance statistique | statistical power |
| l'absence de preuve | absence of evidence |
| le sens du biais | the direction of bias |
| la section des limites | the limitations section |

**Exercices**

1. Translate: "A placebo that is not significant does not prove that there is no bias."
2. Translate: « Choisissez la marge d'équivalence avant de voir les résultats. »
3. In three French sentences, write the limitation for the Ontario-Quebec DiD.

<details><summary>Réponses</summary>

1. *Un placebo non significatif ne prouve pas l'absence de biais.*
2. "Choose the equivalence margin before seeing the results."
3. Example: *L'écart entre l'Ontario et le Québec se réduisait avant l'inscription du Renavex. Un test placebo à une date fictive donne un effet égal à 39 % de l'effet principal. L'estimation principale est donc probablement exagérée, et nous présentons aussi une version ajustée pour la tendance.*

</details>
