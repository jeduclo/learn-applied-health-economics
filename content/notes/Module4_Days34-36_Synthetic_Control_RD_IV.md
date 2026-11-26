**What you build in Days 34–36**

| Day | You build | You learn |
|---|---|---|
| 34 | `corridor/quasi.py`: `synth_weights()`, `synth()`, `placebo_in_space()` | Synthetic control: donor weights, pre-period fit, placebo inference, donor pool choices |
| 35 | `rd_local_linear()` | Sharp and fuzzy regression discontinuity, bandwidths, validity checks, placebo cutoffs |
| 36 | `tsls()`, `prescriber_preference()`, `landmark_frame()` | Instrumental variables, compliers and LATE, weak instruments, the exclusion restriction, physician preference instruments |

**New data.** `python data/make_data.py` now also writes two course scenarios (both invented, like everything in Corridor Health):

| File | What |
|---|---|
| `provincial_diabetes_quarterly.csv` | 10 provinces × 48 quarters (2016–2027): adults with diabetes and emergency department visits for glycemic emergencies (hypo- and hyperglycemia). Ontario starts covering continuous glucose monitors (CGM) for adults with type 2 diabetes on insulin in 2024 Q1; Saskatchewan does the same in 2025 Q3 |
| `young_adults_t1d_2024.csv` | 336,000 person-months in 2024 for 28,000 young adults (21–29) with type 1 diabetes in Ontario and Quebec: age, public drug coverage, insulin fills, ED visits for diabetic ketoacidosis (DKA). Like OHIP+, Ontario's public plan covers people **under 25 without a private plan**; Quebec's public plan covers anyone without a private plan at any age |

Earlier files are byte-identical. Hidden truths are in `truth/cgm_policy_truth.csv` and `truth/young_adults_truth.csv`. **New R packages:** `Synth`, `ivreg`, `AER`, `estimatr`. `rdrobust` (the standard RD package) is on CRAN; the R check here does RD by hand with `fixest` so that every step is visible.

# DAY 34 — Synthetic Control

When one province adopts a policy and the others don't, which province is Ontario's comparison? None of them on its own. A **synthetic control** builds one: a weighted average of other provinces whose history matches Ontario's before the policy. After the policy, the gap between Ontario and its synthetic twin is the estimated effect. Today you build a synthetic Ontario to evaluate CGM coverage, test the result with placebos, and learn the method's two classic mistakes.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 34.1 Ten provinces |
| 0:30 – 1:20 | 34.2 Building a synthetic Ontario |
| 1:20 – 1:35 | Break |
| 1:35 – 2:05 | 34.3 Reading the gap |
| 2:05 – 2:50 | 34.4 Placebo inference |
| 2:50 – 3:05 | Break |
| 3:05 – 3:35 | 34.5 Truth check |
| 3:35 – 3:55 | 34.6 Fitting on everything |
| 3:55 – 4:50 | 34.7 Mini-project: the evaluation summary |
| 4:50 – 5:00 | 34.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 34.1 Ten provinces (30 min)

```python
def load_provinces():
    """Quarterly ED visits for glycemic emergencies per 1,000 adults with diabetes, wide: quarters x provinces."""
    import duckdb
    d = duckdb.sql(f"SELECT * FROM read_csv('{DATA}/provincial_diabetes_quarterly.csv')").df()
    d["rate"] = 1000 * d.glycemic_ed_visits / d.adults_with_diabetes
    w = d.pivot(index="quarter", columns="province", values="rate")
    return w.sort_index()
```

```python
"""Day 34.1: ED visits for glycemic emergencies per 1,000 adults with diabetes, ten provinces, 2016-2027."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.quasi import load_provinces  # noqa: E402

w = load_provinces()
print(f"{w.shape[1]} provinces x {w.shape[0]} quarters ({w.index[0]} to {w.index[-1]})")
print(w.loc[["2016Q1", "2019Q4", "2020Q3", "2023Q4", "2027Q4"]].round(2).to_string())
fig, ax = plt.subplots(figsize=(8.5, 4))
x = range(len(w))
for c in w.columns:
    ax.plot(x, w[c], color="#4f9cf9" if c == "ON" else "#8b8d98", lw=2 if c == "ON" else 0.8, alpha=1 if c == "ON" else 0.6)
    ax.annotate(c, (len(w) - 1, w[c].iloc[-1]), fontsize=7, xytext=(3, 0), textcoords="offset points")
ax.axvline(list(w.index).index("2024Q1") - 0.5, color="black", lw=0.8, ls="--")
ax.set_xticks(range(0, len(w), 8))
ax.set_xticklabels(w.index[::8])
ax.set_ylabel("glycemic ED visits per 1,000 per quarter")
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day34_provinces.png"), dpi=150)
print("wrote figures/day34_provinces.png")
```

```text
10 provinces x 48 quarters (2016Q1 to 2027Q4)
province    AB    BC    MB    NB    NL    NS    ON    PE    QC    SK
quarter                                                             
2016Q1    3.84  5.30  6.19  5.36  4.45  6.49  5.52  4.33  4.21  5.09
2019Q4    3.47  5.04  5.42  4.16  4.65  5.47  5.00  4.73  3.25  4.20
2020Q3    2.19  3.77  3.69  3.52  3.08  4.22  3.67  2.47  2.03  3.22
2023Q4    3.21  4.17  4.91  4.41  4.25  5.31  4.51  3.73  3.17  3.99
2027Q4    3.15  3.71  4.04  4.59  3.43  4.77  3.48  3.20  3.16  3.11
wrote figures/day34_provinces.png
```

![Glycemic ED visits, ten provinces](figures/day34_provinces.png)

All provinces share a slow decline as care improves, a five-year cycle, seasonality, and a deep dip in 2020 when people stayed away from emergency departments. Their levels differ: Nova Scotia and Manitoba are high, Alberta and Quebec low. Ontario is in the middle, so a mix of provinces can match it. That is the condition synthetic control needs: the treated unit must be inside the range of the donors, not at the edge.

---

## 34.2 Building a synthetic Ontario (50 min)

Choose non-negative weights that sum to 1, so that the weighted average of donor provinces tracks Ontario as closely as possible over 2016–2023. The constraints keep the synthetic control an interpolation of real provinces, never an extrapolation (Abadie, Diamond and Hainmueller, 2010).

```python
def synth_weights(y1_pre, y0_pre):
    """Donor weights w >= 0, sum(w) = 1, minimizing the pre-period squared gap between the treated series
    and the weighted donors (outcomes as predictors)."""
    from scipy.optimize import minimize
    k = y0_pre.shape[1]
    obj = lambda w: np.sum((y1_pre - y0_pre @ w) ** 2)  # noqa: E731
    r = minimize(obj, np.full(k, 1 / k), method="SLSQP", bounds=[(0, 1)] * k,
                 constraints=[{"type": "eq", "fun": lambda w: w.sum() - 1}], options={"ftol": 1e-12, "maxiter": 500})
    return r.x


def synth(wide, treated, start, donors=None):
    """Fit a synthetic control for `treated` using quarters before `start` (a label such as '2024Q1').
    Returns a dict: weights (Series), synthetic (Series), gap (Series), pre/post RMSPE."""
    donors = [c for c in wide.columns if c != treated] if donors is None else donors
    pre = wide.index < start
    w = synth_weights(wide.loc[pre, treated].to_numpy(), wide.loc[pre, donors].to_numpy())
    syn = pd.Series(wide[donors].to_numpy() @ w, index=wide.index)
    gap = wide[treated] - syn
    rmspe = lambda g: float(np.sqrt(np.mean(g ** 2)))  # noqa: E731
    return {"weights": pd.Series(w, index=donors), "synthetic": syn, "gap": gap,
            "pre_rmspe": rmspe(gap[pre]), "post_rmspe": rmspe(gap[~pre])}
```

```python
"""Day 34.2-34.3: a synthetic Ontario from the other provinces, fitted on 2016-2023, compared after 2024 Q1.
Saskatchewan covered CGMs itself from 2025 Q3, so it is not a valid donor."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.quasi import load_provinces, synth  # noqa: E402

w = load_provinces()
donors = [c for c in w.columns if c not in ("ON", "SK")]
r = synth(w, "ON", "2024Q1", donors)
print("donor weights:")
print("  " + "   ".join(f"{k} {v:.3f}" for k, v in r["weights"].sort_values(ascending=False).items() if v > 0.001))
print(f"pre-period fit: RMSPE {r['pre_rmspe']:.3f} visits per 1,000 (Ontario's pre-period mean {w.ON[w.index < '2024Q1'].mean():.2f})")
post = r["gap"][w.index >= "2024Q1"]
syn_post = r["synthetic"][w.index >= "2024Q1"]
print(f"\nOntario minus synthetic Ontario, 2024 Q1-2027 Q4: mean {post.mean():+.3f} ({100 * post.mean() / syn_post.mean():+.1f}%)")
for y in ("2024", "2025", "2026", "2027"):
    g = r["gap"][r["gap"].index.str.startswith(y)]
    print(f"  {y}: {g.mean():+.3f}")
fig, ax = plt.subplots(figsize=(8.5, 3.8))
x = range(len(w))
ax.plot(x, w.ON, color="#4f9cf9", lw=1.8, label="Ontario")
ax.plot(x, r["synthetic"], color="#22b8cf", lw=1.4, ls="--", label="synthetic Ontario")
ax.axvline(list(w.index).index("2024Q1") - 0.5, color="black", lw=0.8)
ax.set_xticks(range(0, len(w), 8))
ax.set_xticklabels(w.index[::8])
ax.set_ylabel("glycemic ED visits per 1,000")
ax.legend(frameon=False, fontsize=8)
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day34_synthetic.png"), dpi=150)
print("wrote figures/day34_synthetic.png")
```

```text
donor weights:
  BC 0.582   NS 0.210   QC 0.107   MB 0.094   PE 0.007
pre-period fit: RMSPE 0.112 visits per 1,000 (Ontario's pre-period mean 4.74)

Ontario minus synthetic Ontario, 2024 Q1-2027 Q4: mean -0.407 (-9.9%)
  2024: -0.261
  2025: -0.476
  2026: -0.450
  2027: -0.441
wrote figures/day34_synthetic.png
```

Synthetic Ontario is 58% British Columbia, 21% Nova Scotia, 11% Quebec, 9% Manitoba and a trace of PEI. Saskatchewan is excluded from the donor pool because it adopted the same policy in 2025 Q3: a donor must stay untreated for the whole post-period, the same rule as Day 32's control province. The pre-period fit is close (RMSPE 0.11 visits per 1,000, against a level of 4.7).

---

## 34.3 Reading the gap (30 min)

![Ontario and synthetic Ontario](figures/day34_synthetic.png)

After 2024 Q1, Ontario falls below its synthetic twin: −0.26 visits per 1,000 per quarter in 2024, about −0.45 in 2025–2027, a 10% reduction over the four years. The effect builds over the first year as people get CGMs and learn to use them, then holds.

Two things make this credible: the close pre-period fit over 32 quarters, including the 2020 shock (the synthetic Ontario dips as Ontario did), and the fact that the gap opens at the policy date and not before.

---

## 34.4 Placebo inference (45 min)

With one treated unit, there is no sampling distribution to lean on. The standard alternative is **placebos in space**: pretend each donor was treated in 2024 Q1, build its synthetic control from the remaining donors, and see how unusual Ontario's gap is. The statistic is the ratio of post-period to pre-period RMSPE, which rewards large gaps after the policy and penalizes poor fits before it.

```python
"""Day 34.4: inference by placebos - every donor gets its own synthetic control; is Ontario's gap unusual?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.quasi import load_provinces, placebo_in_space, synth  # noqa: E402

w = load_provinces()
donors = [c for c in w.columns if c not in ("ON", "SK")]
ratio, p = placebo_in_space(w, "ON", "2024Q1", donors)
print("post/pre RMSPE ratio (how much worse the fit gets after 2024 Q1):")
print("  " + "   ".join(f"{k} {v:.2f}" for k, v in ratio.items()))
print(f"Ontario ranks {list(ratio.index).index('ON') + 1} of {len(ratio)}: permutation p-value {p:.3f} (the smallest possible is {1 / len(ratio):.3f})")
fig, ax = plt.subplots(figsize=(8.5, 3.8))
x = range(len(w))
for u in ratio.index:
    g = synth(w, u, "2024Q1", [d for d in donors if d != u])["gap"]
    ax.plot(x, g, color="#4f9cf9" if u == "ON" else "#8b8d98", lw=2 if u == "ON" else 0.7, alpha=1 if u == "ON" else 0.6)
ax.axhline(0, color="black", lw=0.6)
ax.axvline(list(w.index).index("2024Q1") - 0.5, color="black", lw=0.8, ls="--")
ax.set_xticks(range(0, len(w), 8))
ax.set_xticklabels(w.index[::8])
ax.set_ylabel("actual - synthetic")
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day34_placebos.png"), dpi=150)
print("wrote figures/day34_placebos.png")
```

```text
post/pre RMSPE ratio (how much worse the fit gets after 2024 Q1):
  ON 3.79   BC 1.79   NB 1.58   NL 1.50   NS 1.42   MB 1.26   QC 1.12   PE 0.96   AB 0.26
Ontario ranks 1 of 9: permutation p-value 0.111 (the smallest possible is 0.111)
wrote figures/day34_placebos.png
```

![Placebo gaps](figures/day34_placebos.png)

Ontario's ratio (3.8) is the largest of 9, so the permutation p-value is 1/9 = 0.11: the smallest value nine units can produce. With few comparison units, synthetic control cannot reach p < 0.05 at all. Report the rank and the figure, not just the p-value: Ontario's gap is clearly larger than every placebo's.

> **Why it matters at work:** provincial policies are the classic synthetic control setting: one province changes coverage, pricing or a program, and the others form the donor pool. CIHI's provincial data and NPDUIS make the panels available, and CDA-AMC and provincial ministries increasingly see synthetic control analyses in evaluations.
>
> **Where you'll meet this:** evaluations of provincial drug coverage changes, tobacco and alcohol policies, pharmacare pilots; the `Synth`, `tidysynth` and `augsynth` R packages

**Check it in R** with `Synth` (pre-period outcomes as predictors, as in Python):

```r
# Day 34: the synthetic Ontario with the Synth package (outcomes in every pre-period quarter as predictors).
suppressPackageStartupMessages({ library(Synth) })
d <- read.csv("data/provincial_diabetes_quarterly.csv")
d$rate <- 1000 * d$glycemic_ed_visits / d$adults_with_diabetes
d <- subset(d, province != "SK")
d$id <- as.integer(factor(d$province))
d$time <- (as.integer(substr(d$quarter, 1, 4)) - 2016) * 4 + as.integer(substr(d$quarter, 6, 6))
on <- unique(d$id[d$province == "ON"])
pre <- 1:32
dp <- dataprep(foo = d, dependent = "rate", unit.variable = "id", time.variable = "time", unit.names.variable = "province",
               treatment.identifier = on, controls.identifier = setdiff(unique(d$id), on),
               time.predictors.prior = pre, time.optimize.ssr = pre, time.plot = 1:48,
               special.predictors = lapply(pre, function(t) list("rate", t, "mean")))
s <- invisible(capture.output(fit <- synth(dp, method = "BFGS")))
w <- round(fit$solution.w[, 1], 3)
# label each weight by matching its donor column to the province with the same series
names(w) <- sapply(seq_len(ncol(dp$Y0plot)), function(j)
  unique(d$province[d$time == 1 & abs(d$rate - dp$Y0plot[1, j]) < 1e-9]))
print(w[w > 0.001])
gap <- dp$Y1plot - dp$Y0plot %*% fit$solution.w
cat(sprintf("effect 2024-27: %+.3f per 1,000 per quarter\n", mean(gap[33:48])))
```

```text
   BC    MB    NS    PE    QC 
0.582 0.094 0.210 0.007 0.107 
effect 2024-27: -0.407 per 1,000 per quarter
```

Same weights, same effect. One practical warning: `Synth`'s weight vector does not reliably carry donor names in its row names, so the check labels each weight by matching its donor series.

---

## 34.5 Truth check (30 min)

```python
"""Day 34 truth check: the synthetic control's gap against the generator's effect of CGM coverage."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.quasi import load_provinces, synth  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

w = load_provinces()
r = synth(w, "ON", "2024Q1", [c for c in w.columns if c not in ("ON", "SK")])
t = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/cgm_policy_truth.csv') WHERE province = 'ON'").df().set_index("quarter")
true = t.rate_per_1000 - t.rate_no_cgm_policy
print(f"{'period':<10}{'synthetic control':>19}{'truth':>8}")
for lab, sel in (("2024", "2024"), ("2025", "2025"), ("2026", "2026"), ("2027", "2027"), ("2024-27", "20")):
    m = (w.index >= "2024Q1") & w.index.str.startswith(sel)
    print(f"{lab:<10}{r['gap'][m].mean():>+19.3f}{true[m].mean():>+8.3f}")
pre = w.index < "2024Q1"
print(f"\npre-period: synthetic Ontario vs Ontario's true no-policy rate, RMSE "
      f"{((r['synthetic'][pre] - t.rate_no_cgm_policy[pre]) ** 2).mean() ** 0.5:.3f}")
```

```text
period      synthetic control   truth
2024                   -0.261  -0.280
2025                   -0.476  -0.440
2026                   -0.450  -0.467
2027                   -0.441  -0.465
2024-27                -0.407  -0.413

pre-period: synthetic Ontario vs Ontario's true no-policy rate, RMSE 0.101
```

The synthetic control recovers the effect year by year (−0.41 against a true −0.41 over 2024–2027). In the generator, Ontario's rates are a mix of British Columbia, Saskatchewan and Nova Scotia. With Saskatchewan excluded, the method rebuilt Ontario from other provinces whose histories carry the same pattern. That is the point: the weights need not be the "true" mix, only a mix that reproduces Ontario's untreated path.

**Try it (15 min).** How much does the result depend on which provinces are in the pool? Leave out each weighted donor in turn, then add Saskatchewan back.

<details><summary>Solution</summary>

```python
"""Day 34 try it: how sensitive is the result to the donor pool? Leave out one donor at a time, and add Saskatchewan."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.quasi import load_provinces, synth  # noqa: E402

w = load_provinces()
donors = [c for c in w.columns if c not in ("ON", "SK")]
base = synth(w, "ON", "2024Q1", donors)
post = w.index >= "2024Q1"
print(f"{'donor pool':<26}{'pre RMSPE':>10}{'effect 2024-27':>16}{'effect 2026-27':>16}")
show = lambda lab, r: print(f"{lab:<26}{r['pre_rmspe']:>10.3f}{r['gap'][post].mean():>+16.3f}"  # noqa: E731
                            f"{r['gap'][w.index >= '2026Q1'].mean():>+16.3f}")
show("all valid donors", base)
for d in base["weights"][base["weights"] > 0.01].index:
    show(f"without {d}", synth(w, "ON", "2024Q1", [x for x in donors if x != d]))
show("with SK (treated 2025 Q3)", synth(w, "ON", "2024Q1", donors + ["SK"]))
```

```text
donor pool                 pre RMSPE  effect 2024-27  effect 2026-27
all valid donors               0.112          -0.407          -0.445
without BC                     0.162          -0.567          -0.724
without MB                     0.115          -0.431          -0.475
without NS                     0.134          -0.348          -0.367
without QC                     0.116          -0.435          -0.475
with SK (treated 2025 Q3)      0.112          -0.407          -0.445
```

Dropping British Columbia, the largest donor, worsens the pre-period fit (0.16) and inflates the effect (−0.57). Every other omission keeps the effect between −0.35 and −0.44. Adding Saskatchewan changes nothing here, because it receives no weight; with a different history it could pull the post-period estimate towards zero. A leave-one-out table belongs in every synthetic control report.

</details>

---

## 34.6 Fitting on everything (20 min)

**Bug of the day.** "Why throw away 2024–2027? Fit the weights on all quarters."

```python
"""Day 34 bug of the day: fit the donor weights on all quarters, 'to use all the information'."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.quasi import load_provinces, synth_weights  # noqa: E402

w = load_provinces()
donors = [c for c in w.columns if c not in ("ON", "SK")]
post = w.index >= "2024Q1"
for label, rows in (("fitted on 2016-2023 only", ~post), ("fitted on 2016-2027 (all quarters)", np.ones(len(w), bool))):
    wt = synth_weights(w.ON[rows].to_numpy(), w.loc[rows, donors].to_numpy())
    gap = w.ON[post] - w.loc[post, donors].to_numpy() @ wt
    print(f"{label:<36} effect 2024-27: {gap.mean():+.3f}   weights: " +
          ", ".join(f"{d} {v:.2f}" for d, v in zip(donors, wt) if v > 0.01))
```

```text
fitted on 2016-2023 only             effect 2024-27: -0.407   weights: BC 0.58, MB 0.09, NS 0.21, QC 0.11
fitted on 2016-2027 (all quarters)   effect 2024-27: -0.227   weights: BC 0.66, MB 0.24, QC 0.09
```

Fitting on the post-period asks the weights to make the gap small after the policy too, and they oblige: the estimated effect shrinks by 45%, to −0.23. The weights must be chosen using only data the policy could not have affected. The same rule applies to predictors: no covariate measured after the policy.

---

## 34.7 Mini-project: the evaluation summary (55 min)

Turn the gap into numbers a ministry reads: effect per year, and ED visits avoided (gap × Ontario's adults with diabetes), saved to `docs/cgm_synthetic_control.csv`.

```python
"""Day 34 mini-project: the numbers for the evaluation summary - effect per year, visits avoided, placebo p."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import DATA, ROOT  # noqa: E402
from corridor.quasi import load_provinces, placebo_in_space, synth  # noqa: E402

w = load_provinces()
donors = [c for c in w.columns if c not in ("ON", "SK")]
r = synth(w, "ON", "2024Q1", donors)
_, p = placebo_in_space(w, "ON", "2024Q1", donors)
n = duckdb.sql(f"SELECT quarter, adults_with_diabetes FROM read_csv('{DATA}/provincial_diabetes_quarterly.csv') "
               "WHERE province = 'ON'").df().set_index("quarter").adults_with_diabetes
rows = []
for y in ("2024", "2025", "2026", "2027"):
    m = w.index.str.startswith(y)
    gap = r["gap"][m]
    rows.append({"year": y, "rate_ontario": round(w.ON[m].mean(), 3), "rate_synthetic": round(r["synthetic"][m].mean(), 3),
                 "difference_per_1000_per_quarter": round(gap.mean(), 3),
                 "visits_avoided": round(float(-(gap * n[m] / 1000).sum()))})
t = pd.DataFrame(rows)
t.to_csv(os.path.join(ROOT, "docs", "cgm_synthetic_control.csv"), index=False)
print(t.to_string(index=False))
print(f"\ntotal visits avoided 2024-2027: about {t.visits_avoided.sum():,.0f}; placebo p-value {p:.2f} "
      f"({len(donors) + 1} units)")
```

```text
year  rate_ontario  rate_synthetic  difference_per_1000_per_quarter  visits_avoided
2024         4.061           4.322                           -0.261            1459
2025         3.804           4.280                           -0.476            2666
2026         3.536           3.986                           -0.450            2519
2027         3.425           3.865                           -0.441            2468

total visits avoided 2024-2027: about 9,112; placebo p-value 0.11 (9 units)
```

About 9,100 ED visits for glycemic emergencies avoided in four years. Multiplied by a cost per visit (Module 5), that becomes the offset in a CGM budget impact analysis. Write the summary with the placebo rank and the leave-one-out range, not the p-value alone.

### 34.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 34: synthetic control for Ontario's CGM coverage"
```

### Day 34 checklist

- [ ] I build a synthetic control with non-negative weights summing to 1, fitted on pre-policy data only
- [ ] I check the pre-period fit before reading the post-period gap
- [ ] I exclude donors exposed to the same or a similar policy
- [ ] I use placebos in space and report the rank, knowing the smallest p-value possible
- [ ] I report leave-one-out donor sensitivity

## Bloc français (30 min)

**Thème : la méthode du contrôle synthétique.**

> Quand une seule province adopte une politique, on construit un Ontario synthétique à partir des autres provinces. Les poids sont choisis pour reproduire l'évolution de l'Ontario avant la politique. Après 2024, l'écart entre l'Ontario et son jumeau synthétique mesure l'effet de la couverture des glucomètres en continu. Les tests placebo indiquent si cet écart est inhabituel.

| Français | English |
|---|---|
| le contrôle synthétique | the synthetic control |
| le bassin de donneurs | the donor pool |
| la pondération | the weighting |
| l'ajustement avant l'intervention | the pre-intervention fit |
| l'écart | the gap |
| le test placebo dans l'espace | the in-space placebo test |
| le rang | the rank |
| le glucomètre en continu | the continuous glucose monitor |
| l'urgence glycémique | the glycemic emergency |
| les visites à l'urgence évitées | emergency visits avoided |
| la robustesse | robustness |
| l'interpolation | interpolation |

**Exercices**

1. Translate: "Saskatchewan cannot be a donor because it adopted the same policy."
2. Translate: « Les poids ne doivent utiliser que les données antérieures à la politique. »
3. In three French sentences, explain why the placebo p-value cannot fall below 0.11 here.

<details><summary>Réponses</summary>

1. *La Saskatchewan ne peut pas être une donneuse, car elle a adopté la même politique.*
2. "The weights must use only data from before the policy."
3. Example: *Il y a neuf unités : l'Ontario et huit provinces donneuses. La valeur p est le rang de l'Ontario divisé par neuf. Même au premier rang, elle ne peut pas être inférieure à 1/9, soit 0,11.*

</details>

---

# DAY 35 — Regression Discontinuity: Age-Based Drug Coverage

Ontario's public plan covers prescription drugs for people under 25 who have no private plan, and stops on their 25th birthday. Nothing else about a person changes between 24 years and 364 days and 25 years: same diabetes, same doctor, same income. So the difference in outcomes just either side of 25 measures the effect of losing coverage. That is a **regression discontinuity** (RD), one of the most credible observational designs. Today you estimate it for young adults with type 1 diabetes, for whom insulin is not optional.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 35.1 The 25th birthday |
| 0:30 – 1:20 | 35.2 Local linear regression at the cutoff |
| 1:20 – 1:35 | Break |
| 1:35 – 2:05 | 35.3 Fuzzy RD: who loses coverage |
| 2:05 – 2:40 | 35.4 Bandwidths |
| 2:40 – 2:55 | Break |
| 2:55 – 3:35 | 35.5 Validity checks |
| 3:35 – 4:00 | 35.6 Truth check |
| 4:00 – 4:20 | 35.7 The jump is not the effect |
| 4:20 – 4:50 | 35.8 Mini-project: the RD figure |
| 4:50 – 5:00 | 35.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 35.1 The 25th birthday (30 min)

```python
"""Day 35.1: OHIP+ covers people under 25 without a private plan. What happens at the 25th birthday?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.quasi import load_young_adults  # noqa: E402

d = load_young_adults()
print(f"{d.person_id.nunique():,} young adults with type 1 diabetes ({(d.province == 'ON').mean():.0%} of rows in Ontario), "
      f"{len(d):,} person-months in 2024, ages {d.age.min():.1f}-{d.age.max():.1f}")
on = d[d.province == "ON"]
b = on.assign(bin=np.floor(on.x * 4) / 4).groupby("bin")[["public_coverage", "insulin_fill", "dka_ed_visit"]].mean()
print("\nOntario, by quarter-year of age relative to 25:")
print(b.loc[-1.5:1.25].round(3).to_string())
fig, axes = plt.subplots(1, 2, figsize=(10, 3.6))
for ax, (col, lab) in zip(axes, (("public_coverage", "public drug coverage"), ("insulin_fill", "filled insulin that month"))):
    for prov, c in (("ON", "#4f9cf9"), ("QC", "#e93d82")):
        s = d[d.province == prov]
        g = s.assign(bin=np.floor(s.x * 4) / 4 + 0.125).groupby("bin")[col].mean()
        ax.plot(g.index, g.values, "o", ms=3.5, color=c, label="Ontario" if prov == "ON" else "Quebec")
    ax.axvline(0, color="black", lw=0.8, ls="--")
    ax.set_xlabel("age - 25 (years)")
    ax.set_title(lab, fontsize=10)
    ax.spines[["top", "right"]].set_visible(False)
axes[0].legend(frameon=False, fontsize=8)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day35_cutoff.png"), dpi=150)
print("wrote figures/day35_cutoff.png")
```

```text
28,000 young adults with type 1 diabetes (71% of rows in Ontario), 336,000 person-months in 2024, ages 21.0-29.9

Ontario, by quarter-year of age relative to 25:
       public_coverage  insulin_fill  dka_ed_visit
bin                                               
-1.50            0.678         0.828         0.005
-1.25            0.664         0.819         0.007
-1.00            0.649         0.829         0.006
-0.75            0.634         0.826         0.006
-0.50            0.617         0.820         0.007
-0.25            0.612         0.823         0.007
 0.00            0.051         0.692         0.008
 0.25            0.052         0.697         0.008
 0.50            0.057         0.697         0.010
 0.75            0.054         0.682         0.009
 1.00            0.050         0.695         0.009
 1.25            0.048         0.693         0.011
wrote figures/day35_cutoff.png
```

![Coverage and insulin fills by age](figures/day35_cutoff.png)

In Ontario, public coverage falls from about 61% to 5% at 25: people without a private plan lose OHIP+, and only a few stay covered through the income-based Trillium program. The monthly probability of filling insulin drops from about 82% to 69% at the same age. Quebec has no age rule: neither series moves.

---

## 35.2 Local linear regression at the cutoff (50 min)

The RD estimate is the difference between two regression lines evaluated at 25, one fitted on each side. Fit only near the cutoff, within a **bandwidth** h, and weight observations by how close they are (a triangular kernel). People appear in up to 12 months, so standard errors are clustered by person.

```python
def load_young_adults():
    import duckdb
    d = duckdb.sql(f"SELECT * FROM read_csv('{DATA}/young_adults_t1d_2024.csv')").df()
    d["x"] = d.age - 25                                           # running variable, centred at the cutoff
    d["above"] = (d.x >= 0).astype(int)
    return d


def rd_local_linear(d, y, h, cutoff_var="x", treat=None, cluster="person_id"):
    """Local linear RD with a triangular kernel and bandwidth h (years). Sharp: the jump in y at the cutoff.
    Fuzzy (treat given): the jump in y divided by the jump in treat, estimated by weighted 2SLS.
    SEs clustered by person. Returns dict(estimate, se, n, first_stage, first_stage_se)."""
    import statsmodels.api as sm
    s = d[d[cutoff_var].abs() < h].copy()
    w = 1 - s[cutoff_var].abs() / h
    x, a = s[cutoff_var].to_numpy(), s.above.to_numpy()
    X = np.column_stack([np.ones(len(s)), a, x, a * x])
    groups = pd.factorize(s[cluster])[0]
    fit = lambda yy, XX: sm.WLS(yy, XX, weights=w).fit(cov_type="cluster", cov_kwds={"groups": groups})  # noqa: E731
    rf = fit(s[y].to_numpy(float), X)
    if treat is None:
        return {"estimate": float(rf.params[1]), "se": float(rf.bse[1]), "n": len(s)}
    fs = fit(s[treat].to_numpy(float), X)
    # 2SLS: instrument 'above' for treat, with the same controls (x, above*x) on both sides
    from statsmodels.sandbox.regression.gmm import IV2SLS
    Z = X
    Xiv = np.column_stack([np.ones(len(s)), s[treat].to_numpy(float), x, a * x])
    sw = np.sqrt(w.to_numpy())
    iv = IV2SLS(s[y].to_numpy(float) * sw, Xiv * sw[:, None], Z * sw[:, None]).fit()
    resid = (s[y].to_numpy(float) - Xiv @ iv.params) * sw
    # cluster-robust sandwich for 2SLS
    Xh = (Z * sw[:, None]) @ np.linalg.lstsq(Z * sw[:, None], Xiv * sw[:, None], rcond=None)[0]
    bread = np.linalg.inv(Xh.T @ Xh)
    sg = pd.DataFrame(Xh * resid[:, None]).groupby(groups).sum().to_numpy()   # per-person score sums
    meat = sg.T @ sg
    G = len(sg)
    v = bread @ meat @ bread * G / (G - 1)
    return {"estimate": float(iv.params[1]), "se": float(np.sqrt(v[1, 1])), "n": len(s),
            "first_stage": float(fs.params[1]), "first_stage_se": float(fs.bse[1]),
            "reduced_form": float(rf.params[1]), "reduced_form_se": float(rf.bse[1])}
```

```python
"""Day 35.2-35.3: local linear regression at the cutoff - first stage, reduced form, and the fuzzy RD estimate."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.quasi import load_young_adults, rd_local_linear  # noqa: E402

d = load_young_adults()
on = d[d.province == "ON"]
r = rd_local_linear(on, "insulin_fill", h=2.0, treat="public_coverage")
print(f"bandwidth 2 years, triangular kernel, {r['n']:,} person-months, SEs clustered by person")
print(f"  first stage  (jump in public coverage at 25):  {r['first_stage']:+.3f} (SE {r['first_stage_se']:.3f})")
print(f"  reduced form (jump in monthly insulin fills): {r['reduced_form']:+.3f} (SE {r['reduced_form_se']:.3f})")
print(f"  fuzzy RD = reduced form / first stage:          {r['estimate']:+.3f} (SE {r['se']:.3f})")
print(f"    95% CI {r['estimate'] - 1.96 * r['se']:+.3f} to {r['estimate'] + 1.96 * r['se']:+.3f}: "
      "the effect of public coverage on filling insulin, for people who lose it at 25")
k = rd_local_linear(on, "dka_ed_visit", h=2.0, treat="public_coverage")
print(f"\nDKA emergency visits per month: fuzzy RD {k['estimate']:+.4f} (95% CI {k['estimate'] - 1.96 * k['se']:+.4f} "
      f"to {k['estimate'] + 1.96 * k['se']:+.4f})")
```

```text
bandwidth 2 years, triangular kernel, 119,856 person-months, SEs clustered by person
  first stage  (jump in public coverage at 25):  -0.548 (SE 0.011)
  reduced form (jump in monthly insulin fills): -0.128 (SE 0.006)
  fuzzy RD = reduced form / first stage:          +0.234 (SE 0.011)
    95% CI +0.213 to +0.255: the effect of public coverage on filling insulin, for people who lose it at 25

DKA emergency visits per month: fuzzy RD -0.0017 (95% CI -0.0056 to +0.0023)
```

---

## 35.3 Fuzzy RD: who loses coverage (30 min)

Not everyone is treated by the cutoff: people with a private plan keep their coverage, and Trillium covers a few. Turning 25 changes the *probability* of public coverage by −0.55. The RD is **fuzzy**:

- the **first stage** is the jump in coverage: −0.55;
- the **reduced form** is the jump in insulin fills: −0.13;
- their ratio, +0.23, is the effect of public coverage on filling insulin each month, for the people who lose coverage at 25 (the compliers).

Fuzzy RD is IV with the cutoff as the instrument (Day 36), estimated locally.

Losing drug coverage lowers the monthly probability of filling insulin by 23 percentage points, about 29% of the usual 82%. For DKA emergency visits, the estimate (−0.0017 per month, 95% CI −0.0056 to +0.0023) is too imprecise to conclude anything: DKA visits are rare, and a year of data around one birthday is not enough.

---

## 35.4 Bandwidths (35 min)

```python
"""Day 35.4: the bandwidth trade-off - narrower is less biased, wider is more precise. Report a range."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.quasi import load_young_adults, rd_local_linear  # noqa: E402

on = load_young_adults().query("province == 'ON'")
print(f"{'bandwidth (years)':>18}{'person-months':>15}{'fuzzy RD':>10}{'SE':>8}   first stage")
for h in (0.5, 1.0, 1.5, 2.0, 3.0, 4.0):
    r = rd_local_linear(on, "insulin_fill", h=h, treat="public_coverage")
    print(f"{h:>18}{r['n']:>15,}{r['estimate']:>+10.3f}{r['se']:>8.3f}   {r['first_stage']:+.3f}")
```

```text
 bandwidth (years)  person-months  fuzzy RD      SE   first stage
               0.5         30,173    +0.251   0.019   -0.555
               1.0         60,059    +0.228   0.014   -0.554
               1.5         89,809    +0.231   0.012   -0.551
               2.0        119,856    +0.234   0.011   -0.548
               3.0        179,969    +0.234   0.010   -0.547
               4.0        226,071    +0.238   0.009   -0.549
```

Narrow bandwidths use only people very close to 25 (less bias if the relationship with age curves); wide ones use more data (smaller standard errors). Here the estimate is stable between 0.23 and 0.25 across bandwidths from 6 months to 4 years. Report a table like this, with a pre-specified main bandwidth. `rdrobust` (R, Stata, Python) chooses an MSE-optimal bandwidth and gives bias-corrected robust confidence intervals (Calonico, Cattaneo and Titiunik). It is the standard for published RD work.

**Check it in R** (by hand, with `fixest` for the weighted 2SLS):

```r
# Day 35: the fuzzy RD by hand in R - weighted local linear first stage and reduced form, and 2SLS with fixest.
suppressPackageStartupMessages({ library(fixest) })
d <- read.csv("data/young_adults_t1d_2024.csv")
on <- subset(d, province == "ON")
on$x <- on$age - 25
on$above <- as.integer(on$x >= 0)
h <- 2
s <- subset(on, abs(x) < h)
s$w <- 1 - abs(s$x) / h
fs <- feols(public_coverage ~ above + x + above:x, data = s, weights = ~w, cluster = ~person_id)
rf <- feols(insulin_fill ~ above + x + above:x, data = s, weights = ~w, cluster = ~person_id)
iv <- feols(insulin_fill ~ x + above:x | public_coverage ~ above, data = s, weights = ~w, cluster = ~person_id)
cat(sprintf("first stage %+.3f, reduced form %+.3f, fuzzy RD %+.3f (SE %.3f)\n", coef(fs)["above"], coef(rf)["above"],
            coef(iv)["fit_public_coverage"], se(iv)["fit_public_coverage"]))
```

```text
first stage -0.548, reduced form -0.128, fuzzy RD +0.234 (SE 0.011)
```

---

## 35.5 Validity checks (40 min)

An RD rests on one assumption: nothing other than coverage changes discontinuously at 25. Four checks:

```python
"""Day 35.5: validity checks - no bunching at the cutoff, covariates smooth, placebo cutoffs, and Quebec."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.quasi import load_young_adults, rd_local_linear  # noqa: E402

d = load_young_adults()
on = d[d.province == "ON"]
first = on[on.month == on.month.min()]
near = first[first.x.abs() < 0.5]
print(f"density: people within 6 months below 25: {(near.x < 0).sum():,}, above: {(near.x >= 0).sum():,} "
      f"(age cannot be manipulated; the counts should be equal)")
print("\nplacebo cutoffs (Ontario, reduced form on insulin fills, bandwidth 1 year, data on one side of 25 only):")
for c in (23.0, 24.0, 26.0, 27.0):
    side = on[(on.age < 25) if c < 25 else (on.age >= 25)].assign(x=lambda s: s.age - c)
    side = side.assign(above=(side.x >= 0).astype(int))
    r = rd_local_linear(side, "insulin_fill", h=1.0)
    print(f"  age {c:.0f}: {r['estimate']:+.3f} (SE {r['se']:.3f})")
qc = d[d.province == "QC"]
for y in ("public_coverage", "insulin_fill"):
    r = rd_local_linear(qc, y, h=2.0)
    print(f"Quebec (no age rule), jump in {y} at 25: {r['estimate']:+.3f} (SE {r['se']:.3f})")
```

```text
density: people within 6 months below 25: 1,290, above: 1,310 (age cannot be manipulated; the counts should be equal)

placebo cutoffs (Ontario, reduced form on insulin fills, bandwidth 1 year, data on one side of 25 only):
  age 23: +0.007 (SE 0.007)
  age 24: +0.012 (SE 0.007)
  age 26: +0.010 (SE 0.008)
  age 27: -0.011 (SE 0.008)
Quebec (no age rule), jump in public_coverage at 25: -0.012 (SE 0.016)
Quebec (no age rule), jump in insulin_fill at 25: +0.000 (SE 0.008)
```

1. **Density.** As many people are just above 25 as just below. Age cannot be manipulated; an income threshold could be.
2. **Placebo cutoffs.** At ages 23, 24, 26 and 27 there are no jumps of any size (all within about 2 SE of zero, and a tenth of the real jump).
3. **A population without the rule.** Quebec shows no jump in coverage or in fills at 25.
4. **Covariates.** Pre-determined characteristics should not jump either. Sex, region and diabetes duration would be checked here if the file had them; in real data, always check them.

> **Why it matters at work:** age cutoffs are everywhere in Canadian drug policy: OHIP+ at 25, the Ontario Drug Benefit at 65, provincial programs for children and seniors. RD studies of these cutoffs inform debates about national pharmacare, and payers ask exactly this question: what happens to adherence when coverage ends?
>
> **Where you'll meet this:** studies of medication use at age 65 and at 25; eligibility thresholds based on income or a clinical score (an eGFR or HbA1c cutoff in a reimbursement criterion is a potential RD)

---

## 35.6 Truth check (25 min)

```python
"""Day 35 truth check: the generator's effect of coverage on insulin fills and DKA for people who lose it at 25."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.quasi import load_young_adults, rd_local_linear  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

d = load_young_adults()
on = d[d.province == "ON"]
t = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/young_adults_truth.csv')").df()
t["month"] = t.month.astype(str).str[:10]
x = on.assign(month=on.month.astype(str).str[:10]).merge(t, on=["person_id", "month"])
c = x[(x.private_plan == 0) & (x.x.abs() < 0.5)]               # people without a private plan, near 25
print(f"{'outcome':<14}{'fuzzy RD (95% CI)':>28}{'truth':>9}")
for y, a, b in (("insulin_fill", "p_fill_insured", "p_fill_uninsured"), ("dka_ed_visit", "p_dka_insured", "p_dka_uninsured")):
    r = rd_local_linear(on, y, h=2.0, treat="public_coverage")
    print(f"{y:<14}{r['estimate']:>+10.4f} ({r['estimate'] - 1.96 * r['se']:+.4f} to {r['estimate'] + 1.96 * r['se']:+.4f})"
          f"{(c[a] - c[b]).mean():>+9.4f}")
print("(truth: insured minus uninsured, for people without a private plan within 6 months of 25 -"
      " most of them lose coverage at 25)")
```

```text
outcome                  fuzzy RD (95% CI)    truth
insulin_fill     +0.2341 (+0.2130 to +0.2552)  +0.2200
dka_ed_visit     -0.0017 (-0.0056 to +0.0023)  -0.0050
(truth: insured minus uninsured, for people without a private plan within 6 months of 25 - most of them lose coverage at 25)
```

The generator lowers the monthly probability of filling insulin by exactly 0.22 when a person is uninsured. The fuzzy RD estimates 0.234 (95% CI 0.213 to 0.255) and covers it. For DKA visits, the true effect (−0.005 per month) is inside the wide interval: a correct design can still be underpowered.

**Try it (15 min).** Older RD studies fitted a high-order polynomial to all the data. Compare global polynomials of degree 1 to 6 with the local linear estimate.

<details><summary>Solution</summary>

```python
"""Day 35 try it: a global quartic polynomial on all ages vs local linear - and why the RD literature prefers the latter."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.quasi import load_young_adults, rd_local_linear  # noqa: E402

on = load_young_adults().query("province == 'ON'")
for deg in (1, 2, 4, 6):
    poly = " + ".join(f"I(x**{k}) + I(above * x**{k})" for k in range(1, deg + 1))
    rf = smf.ols(f"insulin_fill ~ above + {poly}", on).fit(cov_type="cluster", cov_kwds={"groups": on.person_id.factorize()[0]})
    fs = smf.ols(f"public_coverage ~ above + {poly}", on).fit()
    print(f"global polynomial, degree {deg}: reduced form {rf.params.above:+.3f} (SE {rf.bse.above:.3f}), "
          f"fuzzy {rf.params.above / fs.params.above:+.3f}")
r = rd_local_linear(on, "insulin_fill", h=2.0, treat="public_coverage")
print(f"local linear, bandwidth 2:      reduced form {r['reduced_form']:+.3f} (SE {r['reduced_form_se']:.3f}), fuzzy {r['estimate']:+.3f}")
```

```text
global polynomial, degree 1: reduced form -0.133 (SE 0.004), fuzzy +0.241
global polynomial, degree 2: reduced form -0.129 (SE 0.006), fuzzy +0.239
global polynomial, degree 4: reduced form -0.127 (SE 0.009), fuzzy +0.231
global polynomial, degree 6: reduced form -0.126 (SE 0.012), fuzzy +0.224
local linear, bandwidth 2:      reduced form -0.128 (SE 0.006), fuzzy +0.234
```

Here they all agree (0.22–0.24), because the true relationship with age is linear on both sides. Higher degrees only widen the standard error. With curved relationships, global high-order polynomials can produce large spurious jumps and give heavy weight to observations far from the cutoff. Gelman and Imbens (2019) recommend local linear or quadratic fits instead.

</details>

---

## 35.7 The jump is not the effect (20 min)

**Bug of the day.** The first draft of a brief reported the jump in fills at 25 as "the effect of losing coverage":

```python
"""Day 35 bug of the day: reporting the jump in outcomes as 'the effect of coverage'."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.quasi import load_young_adults, rd_local_linear  # noqa: E402

on = load_young_adults().query("province == 'ON'")
sharp = rd_local_linear(on, "insulin_fill", h=2.0)
fuzzy = rd_local_linear(on, "insulin_fill", h=2.0, treat="public_coverage")
print(f"jump in monthly insulin fills at 25 (reported as the effect of coverage): {sharp['estimate']:+.3f}")
print(f"jump in coverage at 25: {fuzzy['first_stage']:+.3f} - only {-fuzzy['first_stage']:.0%} of people lose coverage")
print(f"effect of coverage for those who lose it: {sharp['estimate']:+.3f} / {fuzzy['first_stage']:+.3f} = {fuzzy['estimate']:+.3f}")
```

```text
jump in monthly insulin fills at 25 (reported as the effect of coverage): -0.128
jump in coverage at 25: -0.548 - only 55% of people lose coverage
effect of coverage for those who lose it: -0.128 / -0.548 = +0.234
```

The −0.13 is the effect of *turning 25*, averaged over everyone, including the 45% whose coverage does not change. The effect of *losing coverage* is 1.8 times larger (−0.23). Both are useful numbers: the first for "what happens to the cohort at 25", the second for "what does coverage do for someone who loses it". Mislabelling one as the other understates the effect of coverage by 45%.

---

## 35.8 Mini-project: the RD figure (30 min)

The standard RD figure shows binned means with the local fits on each side, for the first stage and for the outcome:

```python
"""Day 35 mini-project: the RD figure for the brief - binned means with local linear fits on each side."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.quasi import load_young_adults, rd_local_linear  # noqa: E402

on = load_young_adults().query("province == 'ON'")
h = 2.0
s = on[on.x.abs() < h]
fig, axes = plt.subplots(1, 2, figsize=(10, 3.6))
for ax, (y, lab) in zip(axes, (("public_coverage", "public drug coverage"), ("insulin_fill", "filled insulin that month"))):
    b = s.assign(bin=np.floor(s.x * 12) / 12 + 1 / 24).groupby("bin")[y].mean()
    ax.plot(b.index, b.values, "o", ms=3, color="#8b8d98")
    for side in (s.x < 0, s.x >= 0):
        xs = s.x[side]
        w = 1 - xs.abs() / h
        coef = np.polyfit(xs, s[y][side], 1, w=np.sqrt(w))
        grid = np.linspace(xs.min(), xs.max(), 20)
        ax.plot(grid, np.polyval(coef, grid), color="#22b8cf", lw=2)
    ax.axvline(0, color="black", lw=0.8, ls="--")
    ax.set_title(lab, fontsize=10)
    ax.set_xlabel("age - 25 (years)")
    ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day35_rd.png"), dpi=150)
r = rd_local_linear(on, "insulin_fill", h=h, treat="public_coverage")
n_lose = (on[(on.month == on.month.max()) & (on.x.between(0, 1))].public_coverage == 0).sum()
print(f"wrote figures/day35_rd.png; losing coverage lowers the monthly chance of filling insulin by {r['estimate']:.2f} "
      f"(about {100 * r['estimate'] / 0.82:.0f}% of the usual 82%)")
```

```text
wrote figures/day35_rd.png; losing coverage lowers the monthly chance of filling insulin by 0.23 (about 29% of the usual 82%)
```

![RD at age 25: coverage and insulin fills](figures/day35_rd.png)

Caption it for a pharmacare brief: "When young adults with type 1 diabetes lose public drug coverage at 25, their monthly chance of filling insulin falls by about 23 percentage points."

### 35.9 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 35: fuzzy regression discontinuity at OHIP+ age 25"
```

### Day 35 checklist

- [ ] I estimate RD with local linear regression, a triangular kernel and person-clustered SEs
- [ ] I separate the first stage, the reduced form and the fuzzy (IV) estimate, and label each correctly
- [ ] I report results across bandwidths, with a pre-specified main bandwidth
- [ ] I check density, placebo cutoffs, an unaffected population and covariates
- [ ] I prefer local fits to global high-order polynomials

## Bloc français (30 min)

**Thème : la régression par discontinuité.**

> En Ontario, l'assurance-médicaments publique couvre les jeunes de moins de 25 ans sans régime privé. Au 25e anniversaire, la couverture publique chute de 61 % à 5 %. La probabilité mensuelle de renouveler l'insuline diminue de 13 points chez l'ensemble des jeunes, et de 23 points chez ceux qui perdent leur couverture. Rien d'autre ne change brusquement à 25 ans.

| Français | English |
|---|---|
| la régression par discontinuité | regression discontinuity |
| le seuil | the cutoff |
| la variable de classement | the running variable |
| la largeur de bande | the bandwidth |
| la régression linéaire locale | local linear regression |
| la discontinuité floue / nette | fuzzy / sharp discontinuity |
| la première étape | the first stage |
| la forme réduite | the reduced form |
| le seuil placebo | the placebo cutoff |
| l'observance du traitement | treatment adherence |
| l'acidocétose diabétique | diabetic ketoacidosis |
| le régime privé d'assurance | the private insurance plan |

**Exercices**

1. Translate: "Turning 25 lowers public coverage by 55 percentage points."
2. Translate: « La hausse de l'acidocétose n'est pas statistiquement significative : l'étude manque de puissance. »
3. In three French sentences, explain why the jump at 25 is smaller than the effect of losing coverage.

<details><summary>Réponses</summary>

1. *Le 25e anniversaire réduit la couverture publique de 55 points de pourcentage.*
2. "The increase in ketoacidosis is not statistically significant: the study lacks power."
3. Example: *Près de la moitié des jeunes ont un régime privé et ne perdent rien à 25 ans. Le saut observé est donc une moyenne qui inclut des personnes non touchées. Il faut le diviser par la baisse de la couverture pour obtenir l'effet chez ceux qui la perdent.*

</details>

---

# DAY 36 — Instrumental Variables

Module 3 adjusted for every confounder it could measure and worried about the ones it could not. Instrumental variables (IV) promise something better: a source of variation in treatment that is unrelated to the patient's prognosis. That variation answers the question even when confounders are unmeasured. The classic instrument in pharmacoepidemiology is **physician prescribing preference**: some doctors start almost everyone eligible, others almost no one, and which doctor you have is close to random. Today you learn IV where the answer is known, then try it on Renavex and find out why it is harder than it looks.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 36.1 IV where the answer is known |
| 0:40 – 1:10 | 36.2 Weak instruments |
| 1:10 – 1:25 | Break |
| 1:25 – 2:05 | 36.3 Prescriber preference in the sequential trials |
| 2:05 – 2:35 | 36.4 A person-level design |
| 2:35 – 2:50 | Break |
| 2:50 – 3:20 | 36.5 The exclusion restriction |
| 3:20 – 3:50 | 36.6 Truth check |
| 3:50 – 4:10 | 36.7 Leaving yourself in |
| 4:10 – 4:50 | 36.8 Mini-project: the IV appendix |
| 4:50 – 5:00 | 36.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 36.1 IV where the answer is known (40 min)

An instrument Z must satisfy three conditions:

- **relevance:** Z changes treatment D;
- **independence:** Z is as good as random with respect to the outcome's other causes;
- **exclusion:** Z affects the outcome Y only through D.

The IV estimate is then the ratio of two intention-to-treat effects of Z: on the outcome (the reduced form) and on treatment (the first stage). With heterogeneous effects and a binary instrument, that ratio estimates the **local average treatment effect** (LATE): the effect among **compliers**, people whose treatment depends on the instrument. This assumes monotonicity: no one is treated *because* their doctor is low-preference.

```python
def tsls(d, y, endog, instruments, exog, cluster):
    """Two-stage least squares with an intercept and exogenous covariates (a formula right-hand side), SEs
    clustered by `cluster`. Returns dict(estimate, se, first_stage F (clustered Wald), n)."""
    import statsmodels.formula.api as smf
    from formulaic import model_matrix
    W = model_matrix(f"1 + {exog}", d).to_numpy() if exog else np.ones((len(d), 1))
    Z = np.column_stack([d[i].to_numpy(float) for i in instruments])
    X = np.column_stack([d[endog].to_numpy(float), W])
    ZZ = np.column_stack([Z, W])
    Xh = ZZ @ np.linalg.lstsq(ZZ, X, rcond=None)[0]
    b = np.linalg.lstsq(Xh, d[y].to_numpy(float), rcond=None)[0]
    u = d[y].to_numpy(float) - X @ b
    groups = pd.factorize(d[cluster])[0]
    sg = pd.DataFrame(Xh * u[:, None]).groupby(groups).sum().to_numpy()
    bread = np.linalg.pinv(Xh.T @ Xh)
    G, n, k = len(sg), len(d), X.shape[1]
    v = bread @ (sg.T @ sg) @ bread * G / (G - 1) * (n - 1) / (n - k)
    fs = smf.ols(f"{endog} ~ {' + '.join(instruments)}" + (f" + {exog}" if exog else ""), d).fit(
        cov_type="cluster", cov_kwds={"groups": groups})
    F = float(fs.wald_test(" = 0, ".join(instruments) + " = 0", scalar=True).statistic) / len(instruments)
    return {"estimate": float(b[0]), "se": float(np.sqrt(v[0, 0])), "first_stage_F": F, "n": n,
            "first_stage": {i: float(fs.params[i]) for i in instruments}}
```

```python
"""Day 36.1: instrumental variables where the answer is known - an unmeasured confounder, an instrument,
heterogeneous effects, and who the IV estimate is about (the compliers)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.quasi import tsls  # noqa: E402

rng = np.random.default_rng(36)
n = 200_000
u = rng.normal(size=n)                                     # unmeasured severity: raises treatment and outcome
z = rng.binomial(1, 0.5, n)                                # high-preference prescriber
v = rng.normal(size=n)
d0 = (-1.2 + 0.0 + 0.8 * u + v > 0).astype(int)           # treated if the prescriber were low-preference
d1 = (-1.2 + 1.0 + 0.8 * u + v > 0).astype(int)           # ... if high-preference
d = np.where(z == 1, d1, d0)
tau = -2.0 - 1.5 * u                                       # sicker patients benefit more
y = 10 + 3.0 * u + tau * d + rng.normal(size=n)
s = pd.DataFrame({"y": y, "d": d, "z": z, "g": np.arange(n)})
complier = (d1 == 1) & (d0 == 0)
print(f"shares: always-takers {np.mean(d0 == 1):.2f}, compliers {complier.mean():.2f}, never-takers {np.mean(d1 == 0):.2f}")
print(f"true average effect (everyone) {tau.mean():+.2f}; treated {tau[d == 1].mean():+.2f}; compliers {tau[complier].mean():+.2f}")
print(f"naive difference in means:  {y[d == 1].mean() - y[d == 0].mean():+.2f}")
print(f"OLS (cannot adjust for u):  {smf.ols('y ~ d', s).fit().params.d:+.2f}")
wald = (y[z == 1].mean() - y[z == 0].mean()) / (d[z == 1].mean() - d[z == 0].mean())
print(f"Wald estimator = reduced form / first stage = {y[z == 1].mean() - y[z == 0].mean():+.3f} / "
      f"{d[z == 1].mean() - d[z == 0].mean():.3f} = {wald:+.2f}")
r = tsls(s, "y", "d", ["z"], "", "g")
print(f"2SLS: {r['estimate']:+.2f} (SE {r['se']:.3f}), first-stage F {r['first_stage_F']:,.0f}")
```

```text
shares: always-takers 0.17, compliers 0.26, never-takers 0.56
true average effect (everyone) -2.00; treated -2.99; compliers -2.48
naive difference in means:  -0.14
OLS (cannot adjust for u):  -0.14
Wald estimator = reduced form / first stage = -0.639 / 0.264 = -2.43
2SLS: -2.43 (SE 0.047), first-stage F 17,762
```

Sicker patients are both treated more and do worse, so OLS finds almost no effect (−0.14) when the true average is −2.0. IV recovers −2.43, which is not the average effect for everyone (−2.0) or for the treated (−2.99), but the compliers' effect (−2.48). The IV answer is about a specific, usually unobservable, group. Always say which one.

---

## 36.2 Weak instruments (30 min)

```python
"""Day 36.2: weak instruments - as the first stage weakens, 2SLS drifts towards OLS and its intervals lie."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

rng = np.random.default_rng(362)
n, reps, true = 2_000, 500, -2.0
print(f"{'first-stage strength':>21}{'median F':>10}{'median 2SLS':>13}{'middle 90% of 2SLS':>21}{'OLS':>7}{'CI covers':>11}")
for pi in (0.02, 0.05, 0.1, 0.2, 0.5):
    est, F, cover, ols = [], [], 0, []
    for _ in range(reps):
        u, z = rng.normal(size=n), rng.normal(size=n)
        d = pi * z + u + rng.normal(size=n)
        y = true * d + 2 * u + rng.normal(size=n)
        zc, dc, yc = z - z.mean(), d - d.mean(), y - y.mean()
        b = (zc @ yc) / (zc @ dc)
        fs = (zc @ dc) / (zc @ zc)
        rf = dc - fs * zc
        F.append(fs ** 2 / (rf @ rf / (n - 2) / (zc @ zc)))
        e = yc - b * dc
        se = np.sqrt((e @ e / (n - 2)) * (zc @ zc) / (zc @ dc) ** 2)
        cover += abs(b - true) < 1.96 * se
        est.append(b)
        ols.append((dc @ yc) / (dc @ dc))
    lo, hi = np.quantile(est, [0.05, 0.95])
    print(f"{pi:>21}{np.median(F):>10.1f}{np.median(est):>+13.2f}{f'{lo:+.1f} to {hi:+.1f}':>21}{np.median(ols):>+7.2f}{cover / reps:>11.0%}")
print(f"(truth {true}; n = {n:,}, {reps} simulations each)")
```

```text
 first-stage strength  median F  median 2SLS   middle 90% of 2SLS    OLS  CI covers
                 0.02       0.7        -1.32         -8.6 to +5.1  -1.00        96%
                 0.05       2.4        -1.94         -6.2 to -0.4  -1.00        95%
                  0.1      10.1        -1.98         -3.3 to -1.3  -1.00        94%
                  0.2      40.2        -2.01         -2.5 to -1.6  -1.02        96%
                  0.5     246.9        -2.01         -2.2 to -1.9  -1.11        97%
(truth -2.0; n = 2,000, 500 simulations each)
```

As the first stage weakens, 2SLS drifts towards the OLS estimate (−1.32 at F ≈ 1) and its spread explodes: 90% of estimates fall between −8.6 and +5.1. With F above about 10, the median is right and the spread is moderate. Stock and Yogo's "F > 10" is the old rule of thumb. Recent work (Lee, McCrary, Moreira and Porter, 2022) shows that standard t-tests need F above about 104 for a true 5% test, so report weak-instrument-robust intervals (Anderson–Rubin) when F is modest.

---

## 36.3 Prescriber preference in the sequential trials (40 min)

Each person in the RWE extract has a usual prescriber (275 in all). The prescriber's preference is the share of their *other* eligible person-trials that started Renavex: a leave-one-out rate, so a person's own decision is not part of their instrument.

```python
def prescriber_preference(t):
    """Add each person-trial's usual prescriber and the prescriber's preference: the share of the prescriber's
    OTHER eligible person-trials that started Renavex (leave-one-out), and an above-median indicator."""
    import duckdb
    from corridor.rwe import D
    p = duckdb.sql(f"SELECT person_id, usual_prescriber FROM read_csv('{D}/rwe_persons.csv')").df()
    t = t.merge(p, on="person_id")
    g = t.groupby("usual_prescriber").start.agg(["sum", "count"])
    t = t.join(g, on="usual_prescriber")
    t["pref"] = (t["sum"] - t.start) / (t["count"] - 1)
    t["pref_high"] = (t.pref > t.pref.median()).astype(int)
    return t.drop(columns=["sum", "count"])
```

```python
"""Day 36.3: the usual prescriber's preference as an instrument for starting Renavex, in the sequential trials."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.quasi import prescriber_preference, tsls  # noqa: E402
from corridor.tte import COVARIATES, load  # noqa: E402

t = prescriber_preference(load())
X = COVARIATES + " + C(trial)"
print(f"{t.usual_prescriber.nunique()} prescribers; leave-one-out preference: median {t.pref.median():.4f}, "
      f"10th-90th percentile {t.pref.quantile(0.1):.4f}-{t.pref.quantile(0.9):.4f} starts per person-trial")
q = pd.qcut(t.pref, 5, labels=False)
print("\nby fifth of prescriber preference: starts, and the measured confounders (they should not differ):")
print(t.groupby(q)[["start", "egfr", "albuminuria", "nephrology_care", "age", "qc"]].mean().round(3).to_string())
r = tsls(t, "kf24", "start", ["pref"], X, "usual_prescriber")
ols = smf.ols(f"kf24 ~ start + {X}", t).fit(cov_type="cluster", cov_kwds={"groups": t.usual_prescriber.factorize()[0]})
print(f"\nfirst stage F (clustered by prescriber): {r['first_stage_F']:.0f}")
print(f"24-month kidney failure, effect of starting (percentage points):")
print(f"  OLS with covariates   {100 * ols.params.start:+.2f} (95% CI {100 * ols.conf_int().loc['start', 0]:+.2f} to {100 * ols.conf_int().loc['start', 1]:+.2f})")
print(f"  2SLS                  {100 * r['estimate']:+.2f} (95% CI {100 * (r['estimate'] - 1.96 * r['se']):+.2f} to "
      f"{100 * (r['estimate'] + 1.96 * r['se']):+.2f})")
```

```text
275 prescribers; leave-one-out preference: median 0.0095, 10th-90th percentile 0.0011-0.0239 starts per person-trial

by fifth of prescriber preference: starts, and the measured confounders (they should not differ):
      start    egfr  albuminuria  nephrology_care     age     qc
pref                                                            
0     0.005  44.198        0.229            0.328  72.390  0.552
1     0.006  44.163        0.231            0.329  71.888  0.430
2     0.011  44.799        0.211            0.316  72.010  0.331
3     0.014  44.251        0.211            0.328  72.242  0.330
4     0.022  44.701        0.227            0.289  71.997  0.403

first stage F (clustered by prescriber): 309
24-month kidney failure, effect of starting (percentage points):
  OLS with covariates   -0.23 (95% CI -1.40 to +0.94)
  2SLS                  -17.82 (95% CI -44.46 to +8.82)
```

The instrument is strong (F = 309) and looks independent: across fifths of preference, starts rise fourfold while eGFR, albuminuria and age barely move (province does: Quebec prescribers started later). But the 2SLS estimate is useless: −18 percentage points, with a confidence interval from −44 to +9. A strong F does not mean a precise answer. Starting in any given month is rare (about 1%), preference moves it by about 2 percentage points between low and high prescribers, and dividing a small outcome difference by a small treatment difference amplifies the noise.

---

## 36.4 A person-level design (30 min)

Make the treatment more common: a person-level landmark design (like Day 21's) on 1 July 2026. Treatment is starting Renavex in January–June 2026 (8%); the outcome is kidney failure from July 2026 to December 2028; the instrument is the prescriber's leave-one-out share of early starters. Build the file first:

```python
"""Day 36 setup: the person-level landmark file for the IV analysis (m3/landmark_iv.parquet, git-ignored)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.exposure import M3  # noqa: E402
from corridor.quasi import landmark_frame  # noqa: E402

b = landmark_frame(warehouse())
path = os.path.join(M3, "landmark_iv.parquet").replace("\\", "/")
con = duckdb.connect()
con.register("b", b)
con.execute(f"COPY b TO '{path}' (FORMAT parquet)")
print(f"{len(b):,} people at 1 July 2026; {int(b.early.sum())} started Renavex in January-June 2026; "
      f"{int(b.kf.sum())} kidney failures by December 2028 (m3/landmark_iv.parquet)")
```

```text
8,736 people at 1 July 2026; 681 started Renavex in January-June 2026; 332 kidney failures by December 2028 (m3/landmark_iv.parquet)
```

```python
"""Day 36.4: a person-level design - early start (first half of 2026) instrumented by prescriber preference."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.exposure import M3  # noqa: E402
from corridor.quasi import IV_COVARIATES, tsls  # noqa: E402

b = duckdb.sql(f"SELECT * FROM read_parquet('{M3}/landmark_iv.parquet')").df()
print(f"{len(b):,} people; preference: median {b.pref.median():.3f}, 10th-90th percentile "
      f"{b.pref.quantile(0.1):.3f}-{b.pref.quantile(0.9):.3f} early starters per patient")
for y, lab in (("kf", "kidney failure, Jul 2026-Dec 2028"), ("died", "death, Jul 2026-Dec 2028")):
    r = tsls(b, y, "early", ["pref"], IV_COVARIATES, "usual_prescriber")
    o = smf.ols(f"{y} ~ early + {IV_COVARIATES}", b).fit(cov_type="cluster", cov_kwds={"groups": b.usual_prescriber.factorize()[0]})
    print(f"\n{lab} (percentage points): first-stage F {r['first_stage_F']:.0f}")
    print(f"  OLS  {100 * o.params.early:+.1f} (95% CI {100 * o.conf_int().loc['early', 0]:+.1f} to {100 * o.conf_int().loc['early', 1]:+.1f})")
    print(f"  2SLS {100 * r['estimate']:+.1f} (95% CI {100 * (r['estimate'] - 1.96 * r['se']):+.1f} to "
          f"{100 * (r['estimate'] + 1.96 * r['se']):+.1f})")
```

```text
8,736 people; preference: median 0.062, 10th-90th percentile 0.000-0.170 early starters per patient

kidney failure, Jul 2026-Dec 2028 (percentage points): first-stage F 111
  OLS  +0.1 (95% CI -2.0 to +2.2)
  2SLS -11.4 (95% CI -19.6 to -3.3)

death, Jul 2026-Dec 2028 (percentage points): first-stage F 111
  OLS  +0.3 (95% CI -2.1 to +2.8)
  2SLS -9.2 (95% CI -25.1 to +6.6)
```

Now the estimate is precise enough to exclude zero: −11.4 percentage points (95% CI −19.6 to −3.3), against an OLS estimate of +0.1. Is Renavex preventing one kidney failure for every nine early starters?

**Check it in R:**

```r
# Day 36: the landmark IV in R with ivreg, SEs clustered by prescriber (sandwich::vcovCL).
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(ivreg); library(sandwich); library(lmtest) })
con <- dbConnect(duckdb(shared_home = FALSE))
b <- dbGetQuery(con, "SELECT * FROM read_parquet('m3/landmark_iv.parquet')")
dbDisconnect(con, shutdown = TRUE)
x <- "egfr10 + albuminuria + sglt2_2025 + age10 + male + qc + nephrology_care + heart_failure + copd + prior_stays"
m <- ivreg(as.formula(paste("kf ~ early +", x, "|", x, "+ pref")), data = b)
ct <- coeftest(m, vcov = vcovCL(m, cluster = ~usual_prescriber))
cat(sprintf("2SLS kidney failure: %+.1f points (SE %.1f)\n", 100 * ct["early", 1], 100 * ct["early", 2]))
print(round(summary(m, diagnostics = TRUE)$diagnostics[1:2, c("statistic", "p-value")], 4))   # not clustered
```

```text
2SLS kidney failure: -11.4 points (SE 4.2)
                 statistic p-value
Weak instruments  184.9567  0.0000
Wu-Hausman          4.8526  0.0276
```

---

## 36.5 The exclusion restriction (30 min)

The exclusion restriction says the prescriber affects kidney failure *only* through early Renavex. Test its consequences:

```python
"""Day 36.5: does the instrument affect the outcome only through early Renavex? Check its other paths."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.exposure import M3  # noqa: E402
from corridor.quasi import IV_COVARIATES  # noqa: E402

b = duckdb.sql(f"SELECT * FROM read_parquet('{M3}/landmark_iv.parquet')").df()
g = {"groups": b.usual_prescriber.factorize()[0]}
print("effect of a 10-point higher prescriber preference (percentage points), adjusted for covariates:")
for y, lab, d in (("early", "early Renavex start (the first stage)", b),
                  ("later_start", "Renavex start after July 2026, among non-early", b[b.early == 0]),
                  ("sglt2_after", "new SGLT2 inhibitor after July 2026", b)):
    gg = {"groups": d.usual_prescriber.factorize()[0]}
    m = smf.ols(f"{y} ~ pref + {IV_COVARIATES}", d).fit(cov_type="cluster", cov_kwds=gg)
    lo, hi = m.conf_int().loc["pref"]
    print(f"  {lab:<50}{10 * m.params.pref:+.1f} ({10 * lo:+.1f} to {10 * hi:+.1f})")
```

```text
effect of a 10-point higher prescriber preference (percentage points), adjusted for covariates:
  early Renavex start (the first stage)             +5.4 (+4.4 to +6.4)
  Renavex start after July 2026, among non-early    +17.3 (+14.8 to +19.9)
  new SGLT2 inhibitor after July 2026               +3.2 (+2.3 to +4.1)
```

A 10-point higher preference raises early starts by 5 points, as intended. But among people who did not start early, it raises Renavex starts after July 2026 by **17 points**, and it raises new SGLT2 inhibitor starts by 3 points. A high-preference prescriber does not just start Renavex early; they start it later too, and they prescribe the other kidney-protective drug more. All of that lowers kidney failure, and the IV estimate attributes all of it to the early starts. The exclusion restriction fails.

This is the general weakness of preference instruments: a doctor's preference is a practice style, not a single decision. Distance to a specialist, another common instrument, fails in a similar way: people who live far from a nephrologist also differ in everything else about their access to care.

> **Why it matters at work:** physician preference instruments are common in pharmacoepidemiology submissions, and reviewers now ask the questions of 36.5: does the instrument affect other treatments, later treatment, or the patients each doctor sees? An IV estimate that is much larger than every other estimate is a signal to check, not a discovery.
>
> **Where you'll meet this:** Brookhart and Schneeweiss's preference-based IV studies; IV analyses in CDA-AMC and FDA RWE submissions; Mendelian randomization (genes as instruments), which faces the same exclusion question

---

## 36.6 Truth check (30 min)

```python
"""Day 36 truth check: what the generator says about the effects these IV analyses tried to estimate."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.exposure import M3  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
d = t.assign(trial=t.trial.astype(int)).merge(tr, on=["person_id", "trial"])
ite = 100 * (d.kf24_start - d.kf24_no_start)
print(f"sequential trials, 24-month kidney failure: true effect of starting {ite.mean():+.2f} points (everyone), "
      f"{ite[d.start == 1].mean():+.2f} (starters)")
b = duckdb.sql(f"SELECT * FROM read_parquet('{M3}/landmark_iv.parquet')").df()
s = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_strategies.csv')").df()
s = s[s.person_id.isin(b.person_id)].assign(kf=lambda x: x.kf_month.notna() & (x.kf_month < 36))
r = s.pivot(index="person_id", columns="strategy", values="kf")
eff = 100 * (r.renavex_itt.astype(int) - r.never.astype(int))
low = b.set_index("person_id").egfr.reindex(r.index) < 30
print(f"landmark population, 36-month kidney failure, start Renavex at month 0 (then usual care) vs never: "
      f"{eff.mean():+.2f} points; eGFR < 30: {eff[low].mean():+.2f}")
z, dd = b.pref_high, b.early
fs = dd[z == 1].mean() - dd[z == 0].mean()
cm = lambda col: ((b[col] * dd)[z == 1].mean() - (b[col] * dd)[z == 0].mean()) / fs  # noqa: E731
print(f"\nwho are the compliers (binary instrument)? mean eGFR {cm('egfr'):.1f}, share with eGFR < 30 "
      f"{((b.egfr < 30).astype(int) * dd)[z == 1].mean() / fs - ((b.egfr < 30).astype(int) * dd)[z == 0].mean() / fs:.0%}; "
      f"all early starters: eGFR {b.egfr[dd == 1].mean():.1f}, {(b.egfr[dd == 1] < 30).mean():.0%} below 30")
e = eff.reindex(b.person_id).to_numpy()
ce = ((e * dd)[z == 1].mean() - (e * dd)[z == 0].mean()) / fs
print(f"true effect averaged over the compliers (the same complier-mean formula applied to each person's true effect): "
      f"{ce:+.1f} points")
print("(individual compliers are unknown, so this is the closest truth to the binary-instrument IV estimand)")
```

```text
sequential trials, 24-month kidney failure: true effect of starting -0.47 points (everyone), -1.16 (starters)
landmark population, 36-month kidney failure, start Renavex at month 0 (then usual care) vs never: -1.75 points; eGFR < 30: -9.56

who are the compliers (binary instrument)? mean eGFR 32.4, share with eGFR < 30 47%; all early starters: eGFR 31.3, 53% below 30
true effect averaged over the compliers (the same complier-mean formula applied to each person's true effect): -4.5 points
(individual compliers are unknown, so this is the closest truth to the binary-instrument IV estimand)
```

For the sequential trials, the true effect is about −0.5 points for everyone and −1.2 for starters. The IV interval (−44 to +9) covers both and is useless.

For the landmark design, nobody knows who the compliers are. Their *average* characteristics can still be computed, and so can their average true effect (the same complier-mean formula, applied to each person's true effect). The compliers are sick: mean eGFR 32, 47% below 30. Their true effect is about −4.5 points. The continuous-instrument IV (−11.4) is more than twice that, and its interval only just reaches it. The binary instrument's −20 misses it entirely (see the exercise). The gap is the exclusion violation of 36.5: later Renavex and SGLT2 starts riding on the instrument.

Day 25's AIPW, with all its assumptions about measured confounding, came within 0.03 of its truth (risk ratio 0.80 vs 0.77). Here IV, which assumes away unmeasured confounding, is further off. That is not an argument against IV. It is a reminder that every design trades one untestable assumption for another, and the trade must be argued, not assumed.

---

## 36.7 Leaving yourself in (20 min)

**Bug of the day.** The preference computed from all the prescriber's patients, including the patient being analysed:

```python
"""Day 36 bug of the day: the prescriber's preference computed from all their patients, including this one."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.exposure import M3  # noqa: E402
from corridor.quasi import IV_COVARIATES, tsls  # noqa: E402

b = duckdb.sql(f"SELECT * FROM read_parquet('{M3}/landmark_iv.parquet')").df()
for z, lab in (("pref", "leave-one-out"), ("pref_with_self", "including the patient")):
    r = tsls(b, "kf", "early", [z], IV_COVARIATES, "usual_prescriber")
    print(f"{lab:<24} first-stage F {r['first_stage_F']:>6.0f}   2SLS {100 * r['estimate']:+.1f} points (SE {100 * r['se']:.1f})")
print(f"prescribers' median panel: {b.groupby('usual_prescriber').size().median():.0f} patients")
```

```text
leave-one-out            first-stage F    111   2SLS -11.4 points (SE 4.2)
including the patient    first-stage F   5110   2SLS -6.5 points (SE 2.3)
prescribers' median panel: 33 patients
```

With a median panel of 33 patients, each patient's own start is about 3% of their prescriber's rate. That mechanical correlation inflates the first stage from F = 111 to 5,110 and pulls the estimate towards OLS (−6.5). A spectacular F is a warning sign, not a reassurance. Leave-one-out (or a split-sample) preference is the standard fix.

**Try it (15 min).** Use a binary instrument, above vs below median preference, and compute the Wald estimator by hand.

<details><summary>Solution</summary>

```python
"""Day 36 try it: a binary instrument (above-median preference) and the Wald estimator by hand."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.exposure import M3  # noqa: E402
from corridor.quasi import IV_COVARIATES, tsls  # noqa: E402

b = duckdb.sql(f"SELECT * FROM read_parquet('{M3}/landmark_iv.parquet')").df()
g = b.groupby("pref_high")[["early", "kf"]].mean()
rf, fs = g.kf[1] - g.kf[0], g.early[1] - g.early[0]
print(g.round(4).rename(index={0: "below median", 1: "above median"}).to_string())
print(f"\nWald: {100 * rf:+.2f} points / {100 * fs:.2f} points = {100 * rf / fs:+.1f} points per early start")
r = tsls(b, "kf", "early", ["pref_high"], IV_COVARIATES, "usual_prescriber")
print(f"2SLS with covariates: {100 * r['estimate']:+.1f} (SE {100 * r['se']:.1f}), first-stage F {r['first_stage_F']:.0f}")
```

```text
               early      kf
pref_high                   
below median  0.0538  0.0439
above median  0.1027  0.0320

Wald: -1.18 points / 4.89 points = -24.2 points per early start
2SLS with covariates: -20.3 (SE 8.0), first-stage F 25
```

Patients of high-preference prescribers start early twice as often (10.3% vs 5.4%) and have fewer kidney failures (3.2% vs 4.4%). The Wald ratio, −1.18 / 4.89, is −24 points per early start; with covariates, −20 (F = 25). The binary instrument throws away information and sharpens the exclusion problem: the "high" prescribers differ in more than early starts.

</details>

---

## 36.8 Mini-project: the IV appendix (40 min)

Summarize the IV analyses for an appendix to the Module 3 RWE report in `docs/iv_summary.csv`:

```python
"""Day 36 mini-project: an IV appendix table for the RWE report (docs/iv_summary.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.exposure import M3  # noqa: E402
from corridor.quasi import IV_COVARIATES, prescriber_preference, tsls  # noqa: E402
from corridor.tte import COVARIATES, load  # noqa: E402

t = prescriber_preference(load())
b = duckdb.sql(f"SELECT * FROM read_parquet('{M3}/landmark_iv.parquet')").df()
rows = []
for design, d, y, x, z in (("sequential trials, start this month", t, "kf24", "start", "pref"),
                           ("landmark, start Jan-Jun 2026", b, "kf", "early", "pref"),
                           ("landmark, binary instrument", b, "kf", "early", "pref_high")):
    r = tsls(d, y, x, [z], (COVARIATES + " + C(trial)") if d is t else IV_COVARIATES, "usual_prescriber")
    rows.append({"design": design, "instrument": z, "first_stage_F": round(r["first_stage_F"]),
                 "effect_pts": round(100 * r["estimate"], 1), "ci_low": round(100 * (r["estimate"] - 1.96 * r["se"]), 1),
                 "ci_high": round(100 * (r["estimate"] + 1.96 * r["se"]), 1)})
s = pd.DataFrame(rows)
s.to_csv(os.path.join(ROOT, "docs", "iv_summary.csv"), index=False)
print(s.to_string(index=False))
```

```text
                             design instrument  first_stage_F  effect_pts  ci_low  ci_high
sequential trials, start this month       pref            309       -17.8   -44.5      8.8
       landmark, start Jan-Jun 2026       pref            111       -11.4   -19.6     -3.3
        landmark, binary instrument  pref_high             25       -20.3   -35.9     -4.7
```

Write the paragraph that goes with it: the instrument is strong and balanced on measured covariates, but it also predicts later Renavex and SGLT2 use, so the exclusion restriction is implausible. The IV estimates are reported as a sensitivity analysis and do not replace the primary analysis.

### 36.9 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 36: instrumental variables with prescriber preference"
```

### Day 36 checklist

- [ ] I can state the three IV conditions and the monotonicity assumption, and say who the compliers are
- [ ] I check first-stage strength and know that a strong F does not guarantee precision
- [ ] I compute preference instruments leave-one-out
- [ ] I test the exclusion restriction's consequences: later treatment, co-treatments
- [ ] I compare IV with the other designs and argue which assumptions are most credible

## Bloc français (30 min)

**Thème : les variables instrumentales.**

> La préférence du prescripteur sert souvent de variable instrumentale. Elle modifie la probabilité de commencer le Renavex et semble indépendante de l'état des patients. Mais un médecin qui prescrit tôt le Renavex le prescrit aussi plus tard, et il prescrit davantage d'inhibiteurs du SGLT2. La restriction d'exclusion n'est donc pas respectée, et l'estimation est exagérée.

| Français | English |
|---|---|
| la variable instrumentale | the instrumental variable |
| la préférence du prescripteur | prescriber preference |
| la pertinence | relevance |
| l'indépendance | independence |
| la restriction d'exclusion | the exclusion restriction |
| la monotonicité | monotonicity |
| les observants (compliers) | the compliers |
| l'effet local moyen du traitement | the local average treatment effect |
| l'instrument faible | the weak instrument |
| les doubles moindres carrés | two-stage least squares |
| la première étape | the first stage |
| l'estimateur de Wald | the Wald estimator |

**Exercices**

1. Translate: "A strong first stage does not guarantee a precise estimate."
2. Translate: « L'estimation par variables instrumentales concerne seulement les patients dont le traitement dépend du prescripteur. »
3. In three French sentences, explain why the prescriber's preference violates the exclusion restriction here.

<details><summary>Réponses</summary>

1. *Une première étape solide ne garantit pas une estimation précise.*
2. "The instrumental variable estimate concerns only the patients whose treatment depends on the prescriber."
3. Example: *Le prescripteur influence aussi les débuts tardifs du Renavex et les débuts d'inhibiteurs du SGLT2. Ces traitements réduisent l'insuffisance rénale. L'instrument agit donc sur le résultat par d'autres voies que le traitement étudié.*

</details>
