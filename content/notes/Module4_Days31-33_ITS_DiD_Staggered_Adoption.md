# Module 4 — Health Policy Evaluation and Quasi-Experiments

Module 3 asked whether a drug works for the patients who take it. Module 4 asks what a **policy** did: a formulary listing, a new clinic program, an eligibility rule. Nobody can randomize a province, so policy evaluation relies on designs that compare places and times: interrupted time series, difference-in-differences, staggered adoption, synthetic control, regression discontinuity and instrumental variables. These are the methods of provincial ministries, CIHI, the federal evaluation function (Treasury Board's Policy on Results) and health services researchers. As always, the generator knows what each policy really did.

**The policy panel.** `python data/make_data.py` now also writes:

| File | What |
|---|---|
| `drug_utilization_monthly.csv` | 11 regions × 84 months (January 2021 to December 2027): people with diabetes, new SGLT2 inhibitor users, new Renavex users, and UACR (urine albumin) tests, in the style of NPDUIS and CIHI aggregate tables |
| `kidney_clinic_rollout.csv` | the month each region opened a regional kidney care clinic (7 regions, 2023–2026; 4 never did) |
| `truth/policy_truth.csv` | hidden: each region-month's expected rates under what happened and under "no listing" and "no clinic" |

These aggregate tables cover each region's whole population, so their counts are about 40 times the person-level files' sample. Earlier files come out byte-identical. **New R packages:** `did`, `sandwich` and `lmtest` (in `r/packages.R`).

**What you build in Days 31–33**

| Day | You build | You learn |
|---|---|---|
| 31 | `corridor/policy.py`: the panel, `its()` | Segmented regression, seasonality, autocorrelation (Newey–West vs GLS AR(1)), the projected counterfactual, history threats |
| 32 | `did_2x2()`, `wild_cluster_bootstrap()` | Difference-in-differences by hand and as two-way fixed effects, parallel trends, event studies, placebo tests, inference with few clusters, contaminated controls |
| 33 | `callaway_santanna()`, `aggregate()`, `imputation_att()`, `twfe_weights()` | Why two-way fixed effects fails with staggered adoption, clean comparisons (Callaway–Sant'Anna), the imputation estimator, event-study plots |

# DAY 31 — Interrupted Time Series

Ontario listed Renavex on 1 October 2025. Did the listing change how often doctors started an SGLT2 inhibitor, the other kidney-protective drug? With one province and monthly data, the classic design is an **interrupted time series** (ITS): fit the trend before the policy, project it forward as the counterfactual, and compare. Today you fit a segmented regression with seasonality, discover that its errors are autocorrelated and that the textbook fix (Newey–West) makes things worse with 84 points, switch to GLS with AR(1) errors, and learn ITS's main weakness: anything else that happened in October 2025 is attributed to the listing.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 31.1 The policy panel |
| 0:30 – 1:20 | 31.2 Segmented regression |
| 1:20 – 1:35 | Break |
| 1:35 – 2:15 | 31.3 Reading the effect |
| 2:15 – 2:55 | 31.4 Autocorrelation |
| 2:55 – 3:10 | Break |
| 3:10 – 3:40 | 31.5 Truth check: the history threat |
| 3:40 – 4:00 | 31.6 Before and after |
| 4:00 – 4:50 | 31.7 Mini-project: the ITS figure |
| 4:50 – 5:00 | 31.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 31.1 The policy panel (30 min)

```python
LISTING = {"ON": "2025-10-01", "QC": "2026-02-01"}          # first full month on the formulary


def load_panel():
    """Region-month panel, January 2021 to December 2027, with rates per 1,000 people with diabetes."""
    import duckdb
    p = duckdb.sql(f"SELECT * FROM read_csv('{DATA}/drug_utilization_monthly.csv')").df()
    c = duckdb.sql(f"SELECT * FROM read_csv('{DATA}/kidney_clinic_rollout.csv')").df()
    p = p.merge(c, on="region")
    p["month"] = pd.to_datetime(p.month)
    p["t"] = (p.month.dt.year - 2021) * 12 + p.month.dt.month - 1           # 0 = January 2021
    p["calendar_month"] = p.month.dt.month
    for y in ("sglt2", "renavex"):
        p[f"{y}_rate"] = 1000 * p[f"{y}_starts"] / p.people_with_diabetes
    p["uacr_rate"] = 1000 * p.uacr_tests / p.people_with_diabetes
    p["nephro_rate"] = p.sglt2_rate + p.renavex_rate
    p["listed"] = (p.month >= p.province.map(pd.to_datetime(pd.Series(LISTING)))).astype(int)
    opened = pd.to_datetime(p.clinic_opened)
    p["g"] = ((opened.dt.year - 2021) * 12 + opened.dt.month - 1).fillna(np.inf)   # first clinic month (inf = never)
    p["clinic"] = (p.t >= p.g).astype(int)
    return p.sort_values(["region", "t"]).reset_index(drop=True)
```

```python
"""Day 31.1: the data - monthly starts of SGLT2 inhibitors and Renavex per 1,000 people with diabetes, by province."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.policy import LISTING, load_panel, province_series  # noqa: E402

p = load_panel()
print(f"{p.region.nunique()} regions x {p.t.nunique()} months = {len(p)} rows, {p.month.min():%b %Y} to {p.month.max():%b %Y}")
print(p.groupby("province").people_with_diabetes.agg(["min", "max"]).applymap(lambda v: f"{v:,}") if hasattr(p, "applymap")
      else p.groupby("province").people_with_diabetes.agg(["min", "max"]))
fig, axes = plt.subplots(1, 2, figsize=(10, 3.6), sharey=True)
for ax, prov in zip(axes, ("ON", "QC")):
    s = province_series(p, prov)
    ax.plot(s.month, s.sglt2_rate, color="#a78bfa", lw=1.4, label="SGLT2 inhibitor starts")
    ax.plot(s.month, s.renavex_rate, color="#3ecf8e", lw=1.4, label="Renavex starts")
    ax.axvline(pd.Timestamp(LISTING[prov]), color="black", lw=0.8, ls="--")
    ax.set_title(f"{prov}: listed {pd.Timestamp(LISTING[prov]):%B %Y}", fontsize=10)
    ax.spines[["top", "right"]].set_visible(False)
    yr = s.groupby(s.month.dt.year).sglt2_rate.mean()
    print(f"{prov} SGLT2 starts per 1,000 per month, yearly means: " + ", ".join(f"{y} {v:.2f}" for y, v in yr.items()))
axes[0].set_ylabel("starts per 1,000 per month")
axes[0].legend(frameon=False, fontsize=8)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day31_series.png"), dpi=150)
print("wrote figures/day31_series.png")
```

```text
11 regions x 84 months = 924 rows, Jan 2021 to Dec 2027
            min     max
province               
ON        33417  240152
QC        20438  189414
ON SGLT2 starts per 1,000 per month, yearly means: 2021 3.98, 2022 4.62, 2023 5.02, 2024 5.44, 2025 5.72, 2026 5.45, 2027 5.66
QC SGLT2 starts per 1,000 per month, yearly means: 2021 3.35, 2022 3.88, 2023 4.44, 2024 4.92, 2025 5.52, 2026 5.20, 2027 5.48
wrote figures/day31_series.png
```

![SGLT2 and Renavex starts per 1,000 people with diabetes](figures/day31_series.png)

Four features of the series matter for the analysis:

- **Trend.** SGLT2 initiation grows every year as guidelines expand.
- **Seasonality.** There are dips in January, July–August and December, when fewer people see their doctor.
- **Level differences.** Quebec starts lower than Ontario.
- **Timing.** Renavex starts are zero before each province's listing and ramp up after it.

Ontario's 2026 mean SGLT2 rate (5.45) is below 2025's (5.72), the first drop in the series.

---

## 31.2 Segmented regression (50 min)

The segmented regression has four core terms:

  rate = b0 + b1 · t + b2 · post + b3 · months since listing + calendar-month effects

- **b1** is the pre-listing trend.
- **b2** is the immediate change in level.
- **b3** is the change in slope.

The counterfactual is the same model with b2 = b3 = 0: the pre-listing trend and seasonality, projected forward. The *effect* at any post-listing month is b2 + b3 × months since listing.

```python
def its(s, y, start, season=True, cov="ar1", lags=3):
    """Segmented regression: y = b0 + b1 t + b2 post + b3 (months since start) [+ calendar-month effects].
    cov: 'ols' (independent errors), 'nw' (Newey-West HAC SEs) or 'ar1' (GLS with AR(1) errors, the default).
    Returns (fit, design frame)."""
    import statsmodels.api as sm
    import statsmodels.formula.api as smf
    d = s.assign(post=(s.t >= start).astype(int), since=np.maximum(s.t - start + 1, 0) * (s.t >= start))
    f = f"{y} ~ t + post + since" + (" + C(calendar_month)" if season else "")
    if cov == "ar1":
        return sm.GLSAR.from_formula(f, d, rho=1).iterative_fit(maxiter=20), d
    m = smf.ols(f, d)
    return (m.fit() if cov == "ols" else m.fit(cov_type="HAC", cov_kwds={"maxlags": lags})), d


def its_average_effect(fit, d, months):
    """Average effect over the first `months` post-period months, with a 95% CI: (estimate, low, high)."""
    names = list(fit.model.exog_names)
    L = np.zeros(len(names))
    L[names.index("post")] = 1
    L[names.index("since")] = d[d.post == 1].since.iloc[:months].mean()
    r = fit.t_test(L).summary_frame().iloc[0]
    return float(r["coef"]), float(r["Conf. Int. Low"]), float(r["Conf. Int. Upp."])


def its_effects(fit, d):
    """Fitted minus counterfactual (post = since = 0) for each post-period month."""
    names = list(fit.model.exog_names)
    b = np.asarray(fit.params)
    eff = d.post * b[names.index("post")] + d.since * b[names.index("since")]
    return eff[d.post == 1]
```

```python
"""Day 31.2-31.3: segmented regression for Ontario - did the October 2025 listing change SGLT2 initiation?
Fitted by GLS with AR(1) errors (31.4 shows why)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.policy import its, its_average_effect, its_effects, load_panel, province_series  # noqa: E402

s = province_series(load_panel(), "ON")
fit, d = its(s, "sglt2_rate", start=57)                       # October 2025 = month 57
names = list(fit.model.exog_names)
for k in ("Intercept", "t", "post", "since"):
    i = names.index(k)
    print(f"{k:<10}{fit.params.iloc[i]:>9.4f}  SE {fit.bse.iloc[i]:.4f}")
print(f"AR(1) coefficient of the errors: {fit.model.rho[0]:.2f}")
post = d[d.post == 1]
print("\naverage effect over the first h months after listing (starts per 1,000 per month):")
for h in (6, 12, len(post)):
    est, lo, hi = its_average_effect(fit, d, h)
    base = (fit.fittedvalues - its_effects(fit, d).reindex(d.index, fill_value=0))[d.post == 1].iloc[:h].mean()
    print(f"  {h:>2} months: {est:+.2f} ({lo:+.2f} to {hi:+.2f}), {100 * est / base:+.0f}% of the projected {base:.2f}")
eff = its_effects(fit, d)
print(f"\nmonthly effects: month 1 {eff.iloc[0]:+.2f}, month 12 {eff.iloc[11]:+.2f}, month {len(eff)} {eff.iloc[-1]:+.2f}")
```

```text
Intercept    3.3657  SE 0.1131
t            0.0386  SE 0.0026
post        -0.6575  SE 0.1317
since       -0.0256  SE 0.0076
AR(1) coefficient of the errors: 0.44

average effect over the first h months after listing (starts per 1,000 per month):
   6 months: -0.75 (-0.99 to -0.51), -12% of the projected 6.15
  12 months: -0.82 (-1.06 to -0.59), -13% of the projected 6.26
  27 months: -1.02 (-1.26 to -0.77), -15% of the projected 6.56

monthly effects: month 1 -0.68, month 12 -0.97, month 27 -1.35
```

---

## 31.3 Reading the effect (40 min)

The pre-listing trend is +0.039 starts per 1,000 per month. At the listing, the level drops by 0.66 and the slope by 0.026 per month, so the gap to the counterfactual widens: −0.68 in month 1, −1.35 by month 27. Averaged over the first year, Ontario had 0.82 fewer SGLT2 starts per 1,000 per month (95% CI 0.59 to 1.06), 13% of the projected rate.

That pattern, a drop that deepens as Renavex uptake ramps up, fits **substitution**: some patients who would have started an SGLT2 inhibitor started Renavex instead. For a budget impact analysis (Module 5), substitution matters a great deal. If Renavex displaces SGLT2 prescriptions, its net cost to the drug plan is smaller than its gross cost.

Report the effect for a stated period ("over the first 12 months"), not "the coefficient on post". The level and slope terms are the machinery; the averaged gap is the answer.

---

## 31.4 Autocorrelation (40 min)

Monthly residuals are rarely independent: a month that runs high is followed by another that runs high. Ordinary least squares then underestimates standard errors.

```python
"""Day 31.4: autocorrelation - residuals one month apart are correlated, so ordinary SEs are too small."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.api as sm  # noqa: E402
from statsmodels.stats.diagnostic import acorr_ljungbox  # noqa: E402
from statsmodels.stats.stattools import durbin_watson  # noqa: E402

from corridor.policy import its, load_panel, province_series  # noqa: E402

s = province_series(load_panel(), "ON")
ols, d = its(s, "sglt2_rate", 57, cov="ols")
r = ols.resid
print(f"Durbin-Watson {durbin_watson(r):.2f} (2 = none); lag-1 autocorrelation {r.autocorr(1):.2f}; "
      f"Ljung-Box p (6 lags) {acorr_ljungbox(r, lags=[6]).lb_pvalue.iloc[0]:.3f}")
print(f"\n{'standard errors':<34}{'level change':>14}{'slope change':>14}")
print(f"{'ordinary least squares':<34}{ols.bse.post:>14.3f}{ols.bse.since:>14.3f}")
for lags in (3, 6, 12):
    nw, _ = its(s, "sglt2_rate", 57, cov="nw", lags=lags)
    print(f"{'Newey-West, ' + str(lags) + ' lags':<34}{nw.bse.post:>14.3f}{nw.bse.since:>14.3f}")
g = sm.GLSAR(ols.model.endog, ols.model.exog, rho=1).iterative_fit(maxiter=10)
names = ols.model.exog_names
print(f"{'GLS with AR(1) errors (rho ' + format(g.model.rho[0], '.2f') + ')':<34}{g.bse[names.index('post')]:>14.3f}"
      f"{g.bse[names.index('since')]:>14.3f}")
print(f"\nGLS estimates: level {g.params[names.index('post')]:+.3f}, slope {g.params[names.index('since')]:+.4f} "
      f"(OLS {ols.params.post:+.3f}, {ols.params.since:+.4f})")
```

```text
Durbin-Watson 1.14 (2 = none); lag-1 autocorrelation 0.43; Ljung-Box p (6 lags) 0.003

standard errors                     level change  slope change
ordinary least squares                     0.092         0.005
Newey-West, 3 lags                         0.064         0.004
Newey-West, 6 lags                         0.060         0.004
Newey-West, 12 lags                        0.054         0.004
GLS with AR(1) errors (rho 0.44)           0.132         0.008

GLS estimates: level -0.658, slope -0.0256 (OLS -0.732, -0.0226)
```

The Durbin–Watson statistic of 1.14 and a lag-1 autocorrelation of 0.43 confirm it. The usual fix, Newey–West standard errors, gives *smaller* standard errors than OLS here, and fewer lags would not help: Newey–West is a large-sample method, and with 84 monthly points it underestimates the variance. **GLS with AR(1) errors** (Prais–Winsten, or `GLSAR` in statsmodels) models the correlation directly: the standard error of the level change rises from 0.09 to 0.13, and the estimates move a little too. That is why `its()` uses GLS AR(1) by default.

> **Why it matters at work:** ITS is the workhorse of drug policy evaluation in Canada: formulary listings, delisting, generic pricing, opioid prescribing rules. Reviewers check three things first: enough pre-period points (at least 12, ideally 24 or more), seasonality, and autocorrelation. Getting the standard errors wrong is the most common way an ITS overstates its certainty.
>
> **Where you'll meet this:** CIHI and NPDUIS reports; Ontario Drug Policy Research Network studies; provincial evaluations of formulary changes; Cochrane EPOC's criteria for including ITS studies

**Check it in R:**

```r
# Day 31: the Ontario ITS in R - lm with Newey-West SEs (sandwich), and GLS with AR(1) errors (nlme).
suppressPackageStartupMessages({ library(sandwich); library(lmtest); library(nlme) })
p <- read.csv("data/drug_utilization_monthly.csv")
on <- aggregate(cbind(people_with_diabetes, sglt2_starts) ~ month, data = subset(p, province == "ON"), FUN = sum)
on <- on[order(on$month), ]
on$t <- seq_len(nrow(on)) - 1
on$rate <- 1000 * on$sglt2_starts / on$people_with_diabetes
on$post <- as.integer(on$t >= 57)
on$since <- pmax(on$t - 56, 0) * on$post
on$cal <- factor(as.integer(substr(on$month, 6, 7)))
m <- lm(rate ~ t + post + since + cal, data = on)
print(round(coeftest(m, vcov = NeweyWest(m, lag = 3, prewhite = FALSE, adjust = TRUE))[c("post", "since"), 1:2], 3))
g <- gls(rate ~ t + post + since + cal, data = on, correlation = corAR1(form = ~ t))
cat(sprintf("GLS AR(1): phi %.2f; level %+.3f (SE %.3f), slope %+.4f (SE %.4f)\n",
            coef(g$modelStruct$corStruct, unconstrained = FALSE), coef(g)["post"], sqrt(vcov(g)["post", "post"]),
            coef(g)["since"], sqrt(vcov(g)["since", "since"])))
```

```text
      Estimate Std. Error
post    -0.732      0.070
since   -0.023      0.005
GLS AR(1): phi 0.50; level -0.638 (SE 0.139), slope -0.0262 (SE 0.0081)
```

R's `NeweyWest()` with a small-sample adjustment gives slightly larger SEs (0.070) than Python's, and `nlme::gls` estimates the AR(1) parameter by maximum likelihood (0.50 vs 0.44). The conclusions are the same.

---

## 31.5 Truth check: the history threat (30 min)

```python
"""Day 31 truth check: the ITS effects against the generator, and what happened to Ontario's counterfactual."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.policy import its, its_average_effect, load_panel, province_series, truth_panel  # noqa: E402

p = load_panel()
tr = truth_panel().merge(p[["region", "month", "t", "people_with_diabetes", "province"]], on=["region", "month"])
o = tr[tr.province == "ON"]
w = o.people_with_diabetes
cf = (o.sglt2_rate_no_listing * w).groupby(o.t).sum() / w.groupby(o.t).sum()
true = ((o.sglt2_rate - o.sglt2_rate_no_listing) * w).groupby(o.t).sum() / w.groupby(o.t).sum()
fit, d = its(province_series(p, "ON"), "sglt2_rate", 57)
print(f"{'months after listing':<22}{'ITS (95% CI)':>22}{'truth':>8}")
for h in (6, 12, 27):
    est, lo, hi = its_average_effect(fit, d, h)
    print(f"{'first ' + str(h):<22}{est:>+8.2f} ({lo:+.2f} to {hi:+.2f}){true.loc[57:56 + h].mean():>+8.2f}")
pre = np.polyfit(np.arange(57), cf.loc[:56], 1)
gap = cf.loc[57:] - np.polyval(pre, np.arange(57, 84))
print(f"\nOntario's counterfactual (no listing) vs its own pre-2025 trend, after October 2025: "
      f"mean {gap.mean():+.2f}, first 12 months {gap.iloc[:12].mean():+.2f}")
```

```text
months after listing            ITS (95% CI)   truth
first 6                  -0.75 (-0.99 to -0.51)   -0.48
first 12                 -0.82 (-1.06 to -0.59)   -0.66
first 27                 -1.02 (-1.26 to -0.77)   -0.84

Ontario's counterfactual (no listing) vs its own pre-2025 trend, after October 2025: mean -0.21, first 12 months -0.23
```

The listing did lower SGLT2 initiation, by about 0.5 starts per 1,000 per month in the first 6 months, 0.66 in the first year, and 0.84 over 27 months. The ITS estimates are 0.16–0.27 too large. The 12- and 27-month intervals only just cover the truth, and the 6-month interval misses it.

The last line explains why. Without any listing, Ontario's SGLT2 rate would have run 0.21 below its pre-2025 trend after October 2025. The generator's random month-to-month shocks happened to push the series down just as the listing started. ITS has no way to tell the two apart: it attributes everything that departs from the projected trend to the policy. This is the **history** threat: something else happened at the same time. In real data, that something could be a supply shortage, a new guideline, a price change or a pandemic wave.

**Try it (15 min).** Run the same ITS for Quebec, listed in February 2026.

<details><summary>Solution</summary>

```python
"""Day 31 try it: the same ITS for Quebec, listed in February 2026 (month 61)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.policy import its, its_average_effect, load_panel, province_series, truth_panel  # noqa: E402

p = load_panel()
fit, d = its(province_series(p, "QC"), "sglt2_rate", 61)
post = d[d.post == 1]
tr = truth_panel().merge(p[["region", "month", "t", "people_with_diabetes", "province"]], on=["region", "month"])
o = tr[(tr.province == "QC") & (tr.t >= 61)]
w = o.people_with_diabetes
true = ((o.sglt2_rate - o.sglt2_rate_no_listing) * w).groupby(o.t).sum() / w.groupby(o.t).sum()
for h in (12, len(post)):
    est, lo, hi = its_average_effect(fit, d, h)
    print(f"first {h} months: {est:+.2f} ({lo:+.2f} to {hi:+.2f}); truth {true.iloc[:h].mean():+.2f}")
import numpy as np  # noqa: E402

cf = (o.sglt2_rate_no_listing * w).groupby(o.t).sum() / w.groupby(o.t).sum()
q = tr[tr.province == "QC"]
wq = q.people_with_diabetes
cfa = (q.sglt2_rate_no_listing * wq).groupby(q.t).sum() / wq.groupby(q.t).sum()
pre = np.polyfit(np.arange(61), cfa.loc[:60], 1)
print(f"Quebec's counterfactual vs its pre-listing trend after February 2026: {(cfa.loc[61:] - np.polyval(pre, np.arange(61, 84))).mean():+.2f}")
```

```text
first 12 months: -0.81 (-0.99 to -0.63); truth -0.63
first 23 months: -0.97 (-1.15 to -0.80); truth -0.79
Quebec's counterfactual vs its pre-listing trend after February 2026: -0.11
```

Quebec's ITS is also about 0.18 too large. Quebec's counterfactual ran 0.11 below its own trend after February 2026: a smaller shock, but the same kind. Two provinces, two single-series designs, two estimates that are too large. Tomorrow's design uses one province as the other's comparison, so that shocks common to both cancel. Whether that helps depends on whether the provinces move together.

</details>

---

## 31.6 Before and after (20 min)

**Bug of the day.** The quickest analysis is to compare the average before with the average after:

```python
"""Day 31 bug of the day: comparing the average before with the average after."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.policy import load_panel, province_series  # noqa: E402

s = province_series(load_panel(), "ON")
before, after = s[s.t < 57].sglt2_rate.mean(), s[s.t >= 57].sglt2_rate.mean()
print(f"mean SGLT2 starts per 1,000: before listing {before:.2f}, after {after:.2f}: change {after - before:+.2f} "
      f"({100 * (after / before - 1):+.0f}%)")
last = s[(s.t >= 45) & (s.t < 57)].sglt2_rate.mean()
first = s[(s.t >= 57) & (s.t < 69)].sglt2_rate.mean()
print(f"12 months before vs 12 months after: {last:.2f} vs {first:.2f}: change {first - last:+.2f}")
```

```text
mean SGLT2 starts per 1,000: before listing 4.93, after 5.54: change +0.61 (+12%)
12 months before vs 12 months after: 5.75 vs 5.37: change -0.38
```

Averaged over all months, SGLT2 starts went **up** 12% after the listing: the opposite sign of the truth. The comparison mixes the policy with five years of growth. The narrower 12-months-before vs 12-months-after comparison gets the sign right (−0.38) but still includes a year of trend and a different mix of months. A before-after comparison is only valid when nothing else changes over time, and health care data always have trend and seasonality.

---

## 31.7 Mini-project: the ITS figure (50 min)

Make the figure a policy brief needs: observed points, the fitted series, and the projected counterfactual with its 95% band.

```python
"""Day 31 mini-project: the ITS figure for a policy brief - observed, fitted, and the projected counterfactual."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.policy import its, load_panel, province_series  # noqa: E402

s = province_series(load_panel(), "ON")
fit, d = its(s, "sglt2_rate", 57)
names = list(fit.model.exog_names)
x0 = fit.model.exog.copy()
x0[:, names.index("post")] = 0
x0[:, names.index("since")] = 0
b, v = np.asarray(fit.params), np.asarray(fit.cov_params())
mean, se = x0 @ b, np.sqrt(np.einsum("ij,jk,ik->i", x0, v, x0))
cf = pd.DataFrame({"mean": mean, "mean_ci_lower": mean - 1.96 * se, "mean_ci_upper": mean + 1.96 * se}, index=d.index)
fig, ax = plt.subplots(figsize=(8, 3.8))
ax.plot(d.month, d.sglt2_rate, "o", ms=3, color="#8b8d98", label="observed")
ax.plot(d.month, np.asarray(fit.fittedvalues), color="#a78bfa", lw=1.6, label="fitted")
m = d.post == 1
ax.plot(d.month[m], cf["mean"][m], color="#e5484d", lw=1.4, ls="--", label="projected without the listing")
ax.fill_between(d.month[m], cf.mean_ci_lower[m], cf.mean_ci_upper[m], color="#e5484d", alpha=0.15)
ax.axvline(d.month.iloc[57], color="black", lw=0.8)
ax.set_ylabel("SGLT2 starts per 1,000 per month")
ax.spines[["top", "right"]].set_visible(False)
ax.legend(frameon=False, fontsize=8, loc="upper left")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day31_its.png"), dpi=150)
gap = (np.asarray(fit.fittedvalues) - cf["mean"].to_numpy())[m.to_numpy()]
print(f"wrote figures/day31_its.png; Ontario, Oct 2025-Dec 2027: about {-gap.mean():.2f} fewer SGLT2 starts per 1,000 "
      f"per month ({-100 * gap.mean() / cf['mean'][m].mean():.0f}% of the projection)")
```

```text
wrote figures/day31_its.png; Ontario, Oct 2025-Dec 2027: about 1.02 fewer SGLT2 starts per 1,000 per month (15% of the projection)
```

![Ontario SGLT2 starts with the projected counterfactual](figures/day31_its.png)

Write two sentences under it: the estimated effect over a stated period, and the main threat to validity. Here that threat is a coincident shock, which the truth check shows was real.

### 31.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 31: interrupted time series of the Ontario listing"
```

### Day 31 checklist

- [ ] I fit a segmented regression with trend, level change, slope change and seasonality
- [ ] I report the effect as the average gap to the counterfactual over a stated period
- [ ] I check autocorrelation and use GLS AR(1) rather than trusting Newey–West with short series
- [ ] I never compare averages before and after
- [ ] I name the history threat and look for events at the same time as the policy

## Bloc français (30 min)

**Thème : la série chronologique interrompue.**

> Pour évaluer l'inscription du Renavex sur la liste de l'Ontario, on ajuste la tendance des mois précédents et on la prolonge comme scénario contrefactuel. L'écart entre les données observées et ce scénario mesure l'effet de la politique. Les résidus mensuels sont autocorrélés : il faut en tenir compte, sinon les intervalles de confiance sont trop étroits. Tout événement survenu au même moment sera attribué à la politique.

| Français | English |
|---|---|
| la série chronologique interrompue | the interrupted time series |
| la régression segmentée | segmented regression |
| la tendance | the trend |
| le changement de niveau | the level change |
| le changement de pente | the slope change |
| la saisonnalité | seasonality |
| l'autocorrélation | autocorrelation |
| le scénario contrefactuel | the counterfactual scenario |
| l'inscription sur la liste | the formulary listing |
| la substitution | substitution |
| la menace à la validité | the threat to validity |
| un événement concomitant | a co-occurring event (history) |

**Exercices**

1. Translate: "Over the first year, Ontario had about 13% fewer SGLT2 starts than projected."
2. Translate: « Une comparaison avant-après confond la politique et la tendance. »
3. In three French sentences, explain why Newey–West standard errors are not enough here.

<details><summary>Réponses</summary>

1. *Au cours de la première année, l'Ontario a enregistré environ 13 % moins d'amorces d'inhibiteurs du SGLT2 que prévu.*
2. "A before-after comparison confounds the policy with the trend."
3. Example: *Les erreurs types de Newey-West sont conçues pour les grands échantillons. Avec 84 mois, elles sous-estiment la variance quand les résidus sont autocorrélés. Un modèle des moindres carrés généralisés avec erreurs AR(1) en tient compte directement.*

</details>

---

# DAY 32 — Difference-in-Differences Across Provinces

Ontario listed Renavex four months before Quebec. For those four months, Quebec is a natural comparison: same drugs, same guidelines, the same national shocks, no Renavex. **Difference-in-differences** (DiD) compares Ontario's change with Quebec's change, so anything that moved both provinces cancels. The price is an assumption: without the listing, the two provinces would have moved in parallel. Today you estimate DiD by hand and with two-way fixed effects, test the parallel-trends assumption with an event study and placebos, handle inference with only 11 regions, and see what happens when the "control" province gets treated too.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 32.1 The comparison province |
| 0:40 – 1:20 | 32.2 DiD by hand and by regression |
| 1:20 – 1:35 | Break |
| 1:35 – 2:20 | 32.3 Event study |
| 2:20 – 3:00 | 32.4 Eleven clusters |
| 3:00 – 3:15 | Break |
| 3:15 – 3:45 | 32.5 Truth check |
| 3:45 – 4:05 | 32.6 A control that gets treated |
| 4:05 – 4:50 | 32.7 Mini-project: the brief's numbers |
| 4:50 – 5:00 | 32.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 32.1 The comparison province (40 min)

```python
"""Day 32.1-32.2: Ontario vs Quebec before October 2025 - do SGLT2 starts move in parallel?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.policy import load_panel, province_series  # noqa: E402

p = load_panel()
on, qc = province_series(p, "ON"), province_series(p, "QC")
w = (on.t <= 60)
fig, ax = plt.subplots(figsize=(8, 3.6))
ax.plot(on.month[w], on.sglt2_rate[w], color="#4f9cf9", lw=1.5, label="Ontario")
ax.plot(qc.month[w], qc.sglt2_rate[w], color="#e93d82", lw=1.5, label="Quebec")
ax.plot(on.month[w], (on.sglt2_rate - qc.sglt2_rate)[w], color="#8b8d98", lw=1.2, ls=":", label="difference")
ax.axvline(on.month[57], color="black", lw=0.8, ls="--")
ax.set_ylabel("SGLT2 starts per 1,000 per month")
ax.spines[["top", "right"]].set_visible(False)
ax.legend(frameon=False, fontsize=8)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day32_parallel_trends.png"), dpi=150)
pre = p[p.t < 57].assign(on=lambda x: (x.province == "ON").astype(int))
m = smf.wls("sglt2_rate ~ on:t + C(region) + C(t)", pre, weights=pre.people_with_diabetes).fit(
    cov_type="cluster", cov_kwds={"groups": pre.region.factorize()[0]})
print(f"pre-period (Jan 2021-Sep 2025): Ontario minus Quebec trend {m.params['on:t']:+.4f} per month "
      f"(95% CI {m.conf_int().loc['on:t', 0]:+.4f} to {m.conf_int().loc['on:t', 1]:+.4f})")
gap = (on.sglt2_rate - qc.sglt2_rate)
print(f"Ontario - Quebec gap: 2021 {gap[on.t < 12].mean():.2f}, 2023 {gap[(on.t >= 24) & (on.t < 36)].mean():.2f}, "
      f"Jan-Sep 2025 {gap[(on.t >= 48) & (on.t < 57)].mean():.2f}, Oct 2025-Jan 2026 {gap[(on.t >= 57) & (on.t <= 60)].mean():.2f}")
print("wrote figures/day32_parallel_trends.png")
```

```text
pre-period (Jan 2021-Sep 2025): Ontario minus Quebec trend -0.0070 per month (95% CI -0.0155 to +0.0015)
Ontario - Quebec gap: 2021 0.63, 2023 0.58, Jan-Sep 2025 0.36, Oct 2025-Jan 2026 -0.22
wrote figures/day32_parallel_trends.png
```

![Ontario and Quebec SGLT2 starts before the listing](figures/day32_parallel_trends.png)

The two provinces move together month to month: the same seasonal dips, the same growth. But the gap between them **narrows**, from 0.63 starts per 1,000 in 2021 to 0.36 in 2025, a differential trend of −0.007 per month (95% CI −0.016 to +0.002). It is not statistically significant, but it is there, and over a few years it adds up. Then, after the listing, the gap turns negative (−0.22). How much of that last move is the listing, and how much is the narrowing continuing?

---

## 32.2 DiD by hand and by regression (40 min)

```python
def did_2x2(p, y, treated, control, pre, post):
    """(mean y in treated regions at post - at pre) - (the same in control regions); regions weighted equally."""
    m = p.pivot_table(index="t", columns="region", values=y)
    return float((m.loc[post, treated] - m.loc[pre, treated]).mean() - (m.loc[post, control] - m.loc[pre, control]).mean())
```

```python
"""Day 32.3: difference-in-differences - by hand (2x2 means) and as a two-way fixed effects regression."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.policy import load_panel, province_series  # noqa: E402

p = load_panel()
w = p[p.t <= 60].reset_index(drop=True)                       # until Quebec lists (February 2026)
w["D"] = ((w.province == "ON") & (w.t >= 57)).astype(int)
on, qc = province_series(p, "ON"), province_series(p, "QC")
a = lambda s, lo, hi: s.sglt2_rate[(s.t >= lo) & (s.t <= hi)].mean()  # noqa: E731
pre_on, post_on, pre_qc, post_qc = a(on, 45, 56), a(on, 57, 60), a(qc, 45, 56), a(qc, 57, 60)
print("2 x 2 (12 months before vs the 4 months after; SGLT2 starts per 1,000 per month):")
print(f"  Ontario  {pre_on:.2f} -> {post_on:.2f}   change {post_on - pre_on:+.2f}")
print(f"  Quebec   {pre_qc:.2f} -> {post_qc:.2f}   change {post_qc - pre_qc:+.2f}")
print(f"  difference-in-differences {post_on - pre_on - (post_qc - pre_qc):+.2f}")
m = smf.wls("sglt2_rate ~ D + C(region) + C(t)", w, weights=w.people_with_diabetes).fit(
    cov_type="cluster", cov_kwds={"groups": w.region.factorize()[0]})
lo, hi = m.conf_int().loc["D"]
print(f"\ntwo-way fixed effects (11 regions x 61 months, weighted by people with diabetes, SEs clustered by region):")
print(f"  {m.params.D:+.3f} (95% CI {lo:+.3f} to {hi:+.3f})")

w["on"] = (w.province == "ON").astype(int)
m2 = smf.wls("sglt2_rate ~ D + on:t + C(region) + C(t)", w, weights=w.people_with_diabetes).fit(
    cov_type="cluster", cov_kwds={"groups": w.region.factorize()[0]})
lo, hi = m2.conf_int().loc["D"]
print(f"  + an Ontario-specific linear trend: {m2.params.D:+.3f} (95% CI {lo:+.3f} to {hi:+.3f}); "
      f"trend {m2.params['on:t']:+.4f} per month")
```

```text
2 x 2 (12 months before vs the 4 months after; SGLT2 starts per 1,000 per month):
  Ontario  5.75 -> 5.28   change -0.47
  Quebec   5.42 -> 5.50   change +0.08
  difference-in-differences -0.55

two-way fixed effects (11 regions x 61 months, weighted by people with diabetes, SEs clustered by region):
  -0.792 (95% CI -1.116 to -0.468)
  + an Ontario-specific linear trend: -0.586 (95% CI -1.017 to -0.155); trend -0.0069 per month
```

In the 2 × 2, Ontario fell by 0.47 and Quebec rose by 0.08, so the difference-in-differences is −0.55. The regression version, with region and month fixed effects on all 61 months, gives −0.79. They differ because the regression compares the four post months with the *whole* pre-period (2021–2025), and over that span the narrowing gap accumulates. Adding an Ontario-specific linear trend absorbs the narrowing and gives −0.59 (95% CI −1.02 to −0.15).

Which is right? Each makes a different assumption about the counterfactual: parallel levels after removing fixed effects, or parallel *deviations from* province-specific trends. The event study shows which assumption fits the data.

---

## 32.3 Event study (45 min)

An **event study** replaces the single "post" indicator with one indicator per month relative to the listing, with the month before (September 2025) as the reference. The leads (months before) test parallel trends; the lags show how the effect unfolds.

```python
"""Day 32.4: an event study - Ontario minus Quebec, month by month, relative to September 2025."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
w = p[p.t <= 60].reset_index(drop=True)
rel = np.where(w.province == "ON", np.clip(w.t - 57, -13, 3), -1)  # bin 13+ months before; -1 is the reference
for k in range(-13, 4):
    if k != -1:
        w[f"e{k + 13}"] = (rel == k).astype(int)
terms = [f"e{k + 13}" for k in range(-13, 4) if k != -1]
m = smf.wls("sglt2_rate ~ " + " + ".join(terms) + " + C(region) + C(t)", w, weights=w.people_with_diabetes).fit(
    cov_type="cluster", cov_kwds={"groups": w.region.factorize()[0]})
ks = [k for k in range(-13, 4) if k != -1]
est = np.array([m.params[f"e{k + 13}"] for k in ks])
ci = np.array([m.conf_int().loc[f"e{k + 13}"].to_numpy() for k in ks])
print(f"{'month vs Sep 2025':>18}{'estimate':>10}   95% CI")
for k, e, c in zip(ks, est, ci):
    print(f"{('<= ' if k == -13 else '') + str(k):>18}{e:>+10.2f}   {c[0]:+.2f} to {c[1]:+.2f}")
lead = est[np.array(ks) < -1]
print(f"\nleads (months -13 to -2): mean {lead.mean():+.2f}, {int((lead > 0).sum())} of {len(lead)} positive; "
      f"lags (0 to 3): mean {est[np.array(ks) >= 0].mean():+.2f}")
fig, ax = plt.subplots(figsize=(7.5, 3.6))
ax.errorbar(ks, est, yerr=[est - ci[:, 0], ci[:, 1] - est], fmt="o", color="#22b8cf", ecolor="#8b8d98", ms=4)
ax.plot([-1], [0], "o", color="black", ms=4)
ax.axhline(0, color="black", lw=0.8)
ax.axvline(-0.5, color="#8b8d98", lw=0.8, ls="--")
ax.set_xlabel("months relative to the Ontario listing (October 2025 = 0; -13 = 13 or more before)")
ax.set_ylabel("Ontario - Quebec, starts per 1,000")
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day32_event_study.png"), dpi=150)
print("wrote figures/day32_event_study.png")
```

```text
 month vs Sep 2025  estimate   95% CI
            <= -13     +0.54   -0.27 to +1.36
               -12     +0.08   -0.90 to +1.06
               -11     +0.25   -0.91 to +1.40
               -10     +0.14   -0.87 to +1.14
                -9     +0.27   -0.69 to +1.24
                -8     +0.66   -0.21 to +1.52
                -7     -0.10   -1.01 to +0.82
                -6     +0.60   -0.24 to +1.45
                -5     +0.25   -0.39 to +0.88
                -4     +0.40   -0.14 to +0.94
                -3     +0.37   -0.62 to +1.37
                -2     -0.09   -0.72 to +0.53
                 0     -0.43   -1.36 to +0.51
                 1     -0.40   -1.51 to +0.71
                 2     -0.32   -1.17 to +0.53
                 3     -0.12   -1.31 to +1.07

leads (months -13 to -2): mean +0.28, 10 of 12 positive; lags (0 to 3): mean -0.32
wrote figures/day32_event_study.png
```

![Event study: Ontario minus Quebec relative to September 2025](figures/day32_event_study.png)

Ten of the twelve leads are positive (mean +0.28): in the year before listing, Ontario sat above where September 2025 put it. September was a low month for Ontario relative to Quebec, and the gap had been shrinking. The lags (mean −0.32) are relative to that low month, so they are smaller than the static DiD's −0.79. With one reference month, event studies are noisy, but they show what the single coefficient hides.

**Try it (15 min).** Run placebo DiDs on pre-listing data only, pretending Ontario listed in October 2023 or October 2024. A design with parallel trends should give placebo effects near zero.

<details><summary>Solution</summary>

```python
"""Day 32 try it: a placebo - pretend Ontario listed in October 2024 and use only data before the real listing."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.policy import load_panel  # noqa: E402

p = load_panel()
for fake in (33, 45):                                          # October 2023, October 2024
    d = p[p.t < 57].reset_index(drop=True).assign(D=lambda x: ((x.province == "ON") & (x.t >= fake)).astype(int))
    m = smf.wls("sglt2_rate ~ D + C(region) + C(t)", d, weights=d.people_with_diabetes).fit(
        cov_type="cluster", cov_kwds={"groups": d.region.factorize()[0]})
    lo, hi = m.conf_int().loc["D"]
    print(f"placebo listing {d.month[d.t == fake].iloc[0]:%B %Y}: {m.params.D:+.3f} (95% CI {lo:+.3f} to {hi:+.3f})")
```

```text
placebo listing October 2023: -0.252 (95% CI -0.518 to +0.014)
placebo listing October 2024: -0.309 (95% CI -0.708 to +0.089)
```

Both placebos are negative (−0.25 and −0.31), with intervals that only just include zero. Ontario's "effect" when nothing happened is the narrowing trend again. A placebo that is a third the size of your estimate is a warning; report it.

</details>

---

## 32.4 Eleven clusters (40 min)

Region-months are not independent: a region's shocks persist (Day 31's autocorrelation), so standard errors must be clustered by region. With 11 regions and 5 treated, even clustered standard errors are unreliable: the cluster-robust variance needs many clusters. The **wild cluster bootstrap** keeps each region's residuals together, flips their sign with random weights (Webb's six-point distribution, designed for few clusters), and imposes the null hypothesis when generating the bootstrap samples.

```python
def _wls_cr1(x, y, w, cl, k=1):
    """WLS coefficient k and its CR1 cluster-robust standard error."""
    sw = np.sqrt(w)
    xw, yw = x * sw[:, None], y * sw
    bread = np.linalg.pinv(xw.T @ xw)
    b = bread @ xw.T @ yw
    u = yw - xw @ b
    g = np.unique(cl)
    meat = sum(np.outer(s, s) for s in (xw[cl == c].T @ u[cl == c] for c in g))
    n, kx, G = len(y), np.linalg.matrix_rank(xw), len(g)
    v = bread @ meat @ bread * G / (G - 1) * (n - 1) / (n - kx)
    return b[k], float(np.sqrt(v[k, k]))


def wild_cluster_bootstrap(p, y, d, w, cluster, reps=999, seed=2026):
    """Wild cluster bootstrap-t (null imposed, Webb six-point weights) for the coefficient on d in a weighted
    two-way fixed effects regression. Returns (estimate, CR1 SE, CR1 p-value, bootstrap p-value)."""
    from scipy import stats
    rng = np.random.default_rng(seed)
    x, yv, wv = fe_design(p, d), p[y].to_numpy(float), np.asarray(w, float)
    cl = p[cluster].to_numpy()
    b, se = _wls_cr1(x, yv, wv, cl)
    xr = np.delete(x, 1, axis=1)                                  # the model with the effect set to 0
    sw = np.sqrt(wv)
    br = np.linalg.lstsq(xr * sw[:, None], yv * sw, rcond=None)[0]
    fit, res = xr @ br, yv - xr @ br
    groups = np.unique(cl)
    idx = np.searchsorted(groups, cl)
    webb = np.array([-np.sqrt(1.5), -1, -np.sqrt(0.5), np.sqrt(0.5), 1, np.sqrt(1.5)])
    tstar = []
    for _ in range(reps):
        v = rng.choice(webb, len(groups))[idx]
        bs, ss = _wls_cr1(x, fit + v * res, wv, cl)
        tstar.append(bs / ss)
    G = len(groups)
    return float(b), se, float(2 * stats.t.sf(abs(b / se), G - 1)), float(np.mean(np.abs(tstar) >= abs(b / se)))
```

```python
"""Day 32.5: inference with 11 clusters (5 treated) - classical, clustered, and the wild cluster bootstrap."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.policy import load_panel, wild_cluster_bootstrap  # noqa: E402

p = load_panel()
w = p[p.t <= 60].reset_index(drop=True)
w["D"] = ((w.province == "ON") & (w.t >= 57)).astype(int)
f = "sglt2_rate ~ D + C(region) + C(t)"
iid = smf.wls(f, w, weights=w.people_with_diabetes).fit()
print(f"estimate {iid.params.D:+.3f}")
print(f"  classical SE (every region-month independent): {iid.bse.D:.3f}, p = {iid.pvalues.D:.4f}")
b, se, p_cr1, p_wild = wild_cluster_bootstrap(w, "sglt2_rate", "D", w.people_with_diabetes, "region", reps=999)
print(f"  clustered by region (CR1, t with 10 df):       {se:.3f}, p = {p_cr1:.4f}")
print(f"  wild cluster bootstrap-t (Webb weights, 999):  p = {p_wild:.3f}")
```

```text
estimate -0.792
  classical SE (every region-month independent): 0.122, p = 0.0000
  clustered by region (CR1, t with 10 df):       0.165, p = 0.0007
  wild cluster bootstrap-t (Webb weights, 999):  p = 0.003
```

Ignoring clustering gives p < 0.0001; clustering, 0.0007; the wild bootstrap, 0.003. Here the conclusion survives, but with fewer treated clusters (one province vs one province, for example) the differences are often the difference between "significant" and not. Bertrand, Duflo and Mullainathan showed in 2004 that DiD studies ignoring serial correlation reject a true null far too often.

**Check it in R** (`fixest`, the standard tool for fixed effects):

```r
# Day 32: the DiD and event study in R with fixest (clustered by region).
suppressPackageStartupMessages({ library(fixest) })
p <- read.csv("data/drug_utilization_monthly.csv")
p$t <- (as.integer(substr(p$month, 1, 4)) - 2021) * 12 + as.integer(substr(p$month, 6, 7)) - 1
p$rate <- 1000 * p$sglt2_starts / p$people_with_diabetes
w <- subset(p, t <= 60)
w$D <- as.integer(w$province == "ON" & w$t >= 57)
m <- feols(rate ~ D | region + t, data = w, weights = ~people_with_diabetes, cluster = ~region)
print(round(coeftable(m), 4))
w$rel <- ifelse(w$province == "ON", pmax(w$t - 57, -13), -1000)
es <- feols(rate ~ i(rel, ref = c(-1, -1000)) | region + t, data = w, weights = ~people_with_diabetes, cluster = ~region)
ct <- coeftable(es)
print(round(ct[grepl("::(-6|-3|-2|0|1|2|3)$", rownames(ct)), 1:2], 3))
```

```text
  Estimate Std. Error t value Pr(>|t|)
D  -0.7921     0.1641 -4.8272    7e-04
attr(,"vcov_type")
[1] "Clustered (region)"
        Estimate Std. Error
rel::-6    0.602      0.427
rel::-3    0.373      0.502
rel::-2   -0.095      0.316
rel::0    -0.426      0.473
rel::1    -0.401      0.561
rel::2    -0.320      0.430
rel::3    -0.121      0.601
```

---

## 32.5 Truth check (30 min)

```python
"""Day 32 truth check: the DiD and the event study against the generator."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.policy import load_panel, truth_panel  # noqa: E402

p = load_panel()
tr = truth_panel().merge(p[["region", "month", "t", "people_with_diabetes", "province"]], on=["region", "month"])
o = tr[(tr.province == "ON") & (tr.t >= 57) & (tr.t <= 60)]
w = o.people_with_diabetes
print(f"true effect in Ontario, Oct 2025-Jan 2026: {((o.sglt2_rate - o.sglt2_rate_no_listing) * w).sum() / w.sum():+.3f}")
by = ((o.sglt2_rate - o.sglt2_rate_no_listing) * w).groupby(o.t).sum() / w.groupby(o.t).sum()
print("by month: " + ", ".join(f"{k - 57}: {v:+.2f}" for k, v in by.items()))
cf = {}
for prov in ("ON", "QC"):
    q = tr[tr.province == prov]
    wq = q.people_with_diabetes
    cf[prov] = (q.sglt2_rate_no_listing * wq).groupby(q.t).sum() / wq.groupby(q.t).sum()
gap = cf["ON"] - cf["QC"]
print(f"\nwithout any listing, Ontario - Quebec would have been: Oct 2024-Sep 2025 {gap.loc[45:56].mean():.2f}, "
      f"Oct 2025-Jan 2026 {gap.loc[57:60].mean():.2f}  (change {gap.loc[57:60].mean() - gap.loc[45:56].mean():+.2f})")
```

```text
true effect in Ontario, Oct 2025-Jan 2026: -0.373
by month: 0: -0.20, 1: -0.35, 2: -0.44, 3: -0.51

without any listing, Ontario - Quebec would have been: Oct 2024-Sep 2025 0.37, Oct 2025-Jan 2026 0.15  (change -0.21)
```

The true effect over the four months is −0.37, growing from −0.20 to −0.51 as Renavex uptake ramps up. The static DiD (−0.79) is twice too large. The truth check shows why: **without any listing, the Ontario–Quebec gap would have shrunk by 0.21** over the same months. Parallel trends fails, partly because of the gradual convergence the event study and placebos detected, and partly because of the Ontario-specific shock Day 31 found.

The trend-adjusted DiD (−0.59, CI −1.02 to −0.15) and the short-window 2 × 2 (−0.55) are closer, and the trend-adjusted interval covers the truth. The event study's lags (mean −0.32) are closest, but they rest on a single reference month. No version is free of assumptions. The honest report shows the event study, the placebos, and the estimate with and without the trend.

> **Why it matters at work:** "Ontario vs Quebec" (or province vs province) comparisons are everywhere in Canadian health policy research, because provinces make different decisions at different times. A reviewer's first question is always the parallel-trends plot. The second is how many clusters you have.
>
> **Where you'll meet this:** evaluations of provincial pharmacare changes (OHIP+, Quebec's drug insurance reforms); ICES and CIHI interprovincial comparisons; CDA-AMC's real-world evidence on listing decisions

---

## 32.6 A control that gets treated (20 min)

**Bug of the day.** "Use all the data": keep Quebec as the control through December 2027.

```python
"""Day 32 bug of the day: 'use all the data' - keep Quebec as the control after it lists Renavex too."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.policy import load_panel  # noqa: E402

p = load_panel()
for label, d in (("Jan 2021-Jan 2026 (Quebec untreated)", p[p.t <= 60]), ("Jan 2021-Dec 2027 (all data)", p)):
    d = d.reset_index(drop=True).assign(D=lambda x: ((x.province == "ON") & (x.t >= 57)).astype(int))
    m = smf.wls("sglt2_rate ~ D + C(region) + C(t)", d, weights=d.people_with_diabetes).fit(
        cov_type="cluster", cov_kwds={"groups": d.region.factorize()[0]})
    print(f"{label:<40}{m.params.D:+.3f}   post months for Ontario: {int(d.D.sum() / 5)}")
```

```text
Jan 2021-Jan 2026 (Quebec untreated)    -0.792   post months for Ontario: 4
Jan 2021-Dec 2027 (all data)            -0.415   post months for Ontario: 27
```

After February 2026, Quebec has Renavex too, and its SGLT2 initiation falls for the same reason Ontario's did. Using it as the control subtracts part of the effect from itself. The estimate shrinks to −0.42, while the truth for Ontario over those 27 months is −0.84 (Day 31's truth check). A control must be untreated for the whole comparison. When everyone is eventually treated at different times, the problem becomes staggered adoption: tomorrow.

---

## 32.7 Mini-project: the brief's numbers (45 min)

Put the designs side by side for a one-paragraph brief, `docs/did_listing.csv`:

```python
"""Day 32 mini-project: the numbers for a one-paragraph policy brief, in one table (docs/did_listing.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.policy import its, its_average_effect, load_panel, province_series, wild_cluster_bootstrap  # noqa: E402

p = load_panel()
w = p[p.t <= 60].reset_index(drop=True)
w["D"] = ((w.province == "ON") & (w.t >= 57)).astype(int)
m = smf.wls("sglt2_rate ~ D + C(region) + C(t)", w, weights=w.people_with_diabetes).fit(
    cov_type="cluster", cov_kwds={"groups": w.region.factorize()[0]})
_, _, _, p_wild = wild_cluster_bootstrap(w, "sglt2_rate", "D", w.people_with_diabetes, "region", reps=999)
w["on"] = (w.province == "ON").astype(int)
m2 = smf.wls("sglt2_rate ~ D + on:t + C(region) + C(t)", w, weights=w.people_with_diabetes).fit(
    cov_type="cluster", cov_kwds={"groups": w.region.factorize()[0]})
fit, d = its(province_series(p, "ON"), "sglt2_rate", 57)
its4 = its_average_effect(fit, d, 4)
base = province_series(p, "ON").sglt2_rate[(d.t >= 45) & (d.t <= 56)].mean()
rows = [{"design": "ITS, Ontario alone (GLS AR(1))", "months": "Oct 2025-Jan 2026", "effect": its4[0],
         "ci_low": its4[1], "ci_high": its4[2], "p": None},
        {"design": "DiD, Ontario vs Quebec (TWFE, clustered)", "months": "Oct 2025-Jan 2026", "effect": m.params.D,
         "ci_low": m.conf_int().loc["D", 0], "ci_high": m.conf_int().loc["D", 1], "p": p_wild},
        {"design": "DiD + Ontario-specific trend", "months": "Oct 2025-Jan 2026", "effect": m2.params.D,
         "ci_low": m2.conf_int().loc["D", 0], "ci_high": m2.conf_int().loc["D", 1], "p": m2.pvalues.D}]
t = pd.DataFrame(rows).round(3)
t["percent_of_baseline"] = (100 * t.effect / base).round(1)
t.to_csv(os.path.join(ROOT, "docs", "did_listing.csv"), index=False)
print(f"Ontario baseline (Oct 2024-Sep 2025): {base:.2f} SGLT2 starts per 1,000 per month")
print(t.to_string(index=False))
```

```text
Ontario baseline (Oct 2024-Sep 2025): 5.75 SGLT2 starts per 1,000 per month
                                  design            months  effect  ci_low  ci_high     p  percent_of_baseline
          ITS, Ontario alone (GLS AR(1)) Oct 2025-Jan 2026  -0.722  -0.968   -0.475   NaN                -12.6
DiD, Ontario vs Quebec (TWFE, clustered) Oct 2025-Jan 2026  -0.792  -1.116   -0.468 0.003                -13.8
            DiD + Ontario-specific trend Oct 2025-Jan 2026  -0.586  -1.017   -0.155 0.008                -10.2
```

Write the paragraph: in the four months after listing, Ontario's SGLT2 initiation fell by about 10–14% relative to Quebec. Then add the caveats: the provinces' trends were converging before the listing, so the larger estimates are likely too large; and four months is too short to see the full substitution.

### 32.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 32: difference-in-differences, Ontario vs Quebec"
```

### Day 32 checklist

- [ ] I can compute a 2 × 2 DiD by hand and as a two-way fixed effects regression
- [ ] I plot pre-trends, run an event study and placebo tests, and report them
- [ ] I cluster standard errors by the unit of policy and use the wild cluster bootstrap with few clusters
- [ ] I make sure the control group stays untreated for the whole comparison
- [ ] I present estimates under different trend assumptions when parallel trends is doubtful

## Bloc français (30 min)

**Thème : la méthode des doubles différences.**

> L'Ontario a inscrit le Renavex quatre mois avant le Québec. La méthode des doubles différences compare la variation observée en Ontario à celle du Québec pendant ces quatre mois. Elle suppose que, sans l'inscription, les deux provinces auraient évolué en parallèle. Une étude d'événements et des tests placebo permettent de vérifier cette hypothèse.

| Français | English |
|---|---|
| la méthode des doubles différences | difference-in-differences |
| le groupe témoin | the control group |
| l'hypothèse de tendances parallèles | the parallel trends assumption |
| l'étude d'événements | the event study |
| le test placebo | the placebo test |
| les effets fixes | fixed effects |
| la grappe | the cluster |
| l'erreur type robuste par grappe | the cluster-robust standard error |
| le bootstrap sauvage par grappe | the wild cluster bootstrap |
| le groupe témoin contaminé | the contaminated control group |
| la convergence | convergence |
| l'écart entre les provinces | the gap between provinces |

**Exercices**

1. Translate: "The gap between Ontario and Quebec was narrowing before the listing."
2. Translate: « Après février 2026, le Québec n'est plus un groupe témoin valide. »
3. In three French sentences, explain why 11 regions are not enough for ordinary clustered standard errors.

<details><summary>Réponses</summary>

1. *L'écart entre l'Ontario et le Québec se réduisait avant l'inscription.*
2. "After February 2026, Quebec is no longer a valid control group."
3. Example: *Les erreurs types robustes par grappe reposent sur un grand nombre de grappes. Avec 11 régions, dont 5 traitées, elles sont trop petites. Le bootstrap sauvage par grappe donne des valeurs p plus fiables.*

</details>

---

# DAY 33 — Staggered Adoption

Between 2023 and 2026, seven of the eleven regions opened a regional kidney care clinic that promotes guideline care, including testing urine albumin (UACR) in people with diabetes. Each region adopted at a different time, and four never did. The natural analysis, a two-way fixed effects regression with a "clinic open" indicator, is the one that econometrics spent 2018–2021 showing to be wrong when effects change over time. Today you see why, measure the bias, and use the two estimators that fixed it: Callaway–Sant'Anna's clean comparisons and the imputation estimator.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 33.1 The rollout |
| 0:30 – 1:15 | 33.2 Two-way fixed effects and its weights |
| 1:15 – 1:30 | Break |
| 1:30 – 2:20 | 33.3 Callaway–Sant'Anna |
| 2:20 – 2:55 | 33.4 The imputation estimator |
| 2:55 – 3:10 | Break |
| 3:10 – 3:40 | 33.5 Truth check |
| 3:40 – 4:00 | 33.6 Dropping the never-treated |
| 4:00 – 4:50 | 33.7 Mini-project: the event-study figure |
| 4:50 – 5:00 | 33.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 33.1 The rollout (30 min)

```python
"""Day 33.1: regional kidney care clinics opened at different times - UACR testing per 1,000 by cohort."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.policy import load_panel  # noqa: E402

p = load_panel()
r = p.groupby("region").agg(province=("province", "first"), opened=("clinic_opened", "first"), g=("g", "first"),
                            people=("people_with_diabetes", "last")).sort_values("g")
print(r.assign(opened=r.opened.dt.strftime("%Y-%m").fillna("never"), g=r.g.replace(np.inf, np.nan).astype("Int64"))
      .rename(columns={"g": "first clinic month (t)", "people": "people with diabetes, Dec 2027"}).to_string())
p["cohort"] = p.clinic_opened.dt.strftime("%Y-%m").fillna("never")
fig, ax = plt.subplots(figsize=(8.5, 4))
colors = ["#4f9cf9", "#a78bfa", "#3ecf8e", "#22b8cf", "#f5a524", "#8b8d98"]
for (c, d), col in zip(p.groupby("cohort"), colors):
    s = d.groupby("month").uacr_rate.mean()
    ax.plot(s.index, s.values, lw=1.3, color=col, label=c)
    if c != "never":
        ax.axvline(d.month[d.t == d.g].iloc[0], color=col, lw=0.8, ls="--")
ax.set_ylabel("UACR tests per 1,000 per month")
ax.legend(title="clinic opened", frameon=False, fontsize=8, ncols=3)
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day33_rollout.png"), dpi=150)
print("wrote figures/day33_rollout.png")
```

```text
       province   opened  first clinic month (t)  people with diabetes, Dec 2027
region                                                                          
ON-TOR       ON  2023-10                      33                          170612
ON-EST       ON  2024-07                      42                          210555
QC-06        QC  2024-07                      42                          118119
ON-CEN       ON  2025-04                      51                          240152
QC-16        QC  2025-04                      51                           88342
QC-03        QC  2026-01                      60                           43946
ON-WST       ON  2026-10                      69                          143398
ON-NTH       ON    never                    <NA>                           41112
QC-07        QC    never                    <NA>                           25999
QC-13        QC    never                    <NA>                           25144
QC-OTH       QC    never                    <NA>                          189414
wrote figures/day33_rollout.png
```

![UACR testing by clinic cohort](figures/day33_rollout.png)

Five **cohorts** (groups defined by their first clinic month) open between October 2023 and October 2026; four regions never open one. Testing rises in every region over time, and after each opening it climbs further, gradually: a clinic takes months to build its patient lists and change practice.

---

## 33.2 Two-way fixed effects and its weights (45 min)

```python
def twfe_weights(p, d="clinic"):
    """The weight each treated region-month gets in the two-way fixed effects estimate: the residual of the
    treatment indicator after removing region and month means, normalized over treated cells."""
    import statsmodels.formula.api as smf
    r = smf.ols(f"{d} ~ C(region) + C(t)", p).fit().resid
    w = r[p[d] == 1]
    return (w / w.sum()).reindex(p.index)
```

```python
"""Day 33.2: the two-way fixed effects estimate with staggered adoption, and the weights behind it."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.policy import load_panel, twfe_weights  # noqa: E402

p = load_panel()
m = smf.ols("uacr_rate ~ clinic + C(region) + C(t)", p).fit(cov_type="cluster", cov_kwds={"groups": p.region.factorize()[0]})
lo, hi = m.conf_int().loc["clinic"]
print(f"TWFE: clinics added {m.params.clinic:.2f} UACR tests per 1,000 per month (95% CI {lo:.2f} to {hi:.2f})")
w = twfe_weights(p)
t = p.assign(w=w, e=p.t - p.g)[p.clinic == 1]
print(f"\n{int(t.shape[0])} treated region-months; negative weights: {int((t.w < 0).sum())}")
share = t.groupby(pd.cut(t.e, [-1, 5, 11, 23, 35, 99], labels=["0-5", "6-11", "12-23", "24-35", "36+"]), observed=False).agg(
    cells=("w", "size"), weight=("w", "sum"))
share["weight per cell (x 1,000)"] = 1000 * share.weight / share.cells
print("weight by months since the clinic opened:")
print(share.round(3).to_string())
```

```text
TWFE: clinics added 8.31 UACR tests per 1,000 per month (95% CI 5.83 to 10.80)

240 treated region-months; negative weights: 0
weight by months since the clinic opened:
       cells  weight  weight per cell (x 1,000)
e                                              
0-5       42   0.281                      6.695
6-11      42   0.246                      5.848
12-23     75   0.315                      4.195
24-35     54   0.134                      2.473
36+       27   0.025                      0.925
```

The regression says clinics added 8.3 tests per 1,000 per month. But it is not an average of the clinic effects with sensible weights. A two-way fixed effects coefficient is a weighted average of all 2 × 2 comparisons in the data, and some of those comparisons use **already-treated** regions as controls. When effects grow with time since opening, an early clinic's growing effect is subtracted from a later clinic's estimate.

The weights show the result. Cells in a clinic's first six months get 6.7 thousandths each; cells three or more years after opening get 0.9. The cells where the effect is largest count least. In this panel no weight is negative, thanks to the four never-treated regions; 33.6 shows what happens without them.

---

## 33.3 Callaway–Sant'Anna (50 min)

Callaway and Sant'Anna (2021) avoid bad comparisons by construction. For each cohort g and month t, they compute a simple 2 × 2 DiD:

- the treated side is cohort g, from the month before it was treated (g − 1) to t;
- the control side is a group that is clean at both dates: never-treated regions, or (as an option) regions not yet treated.

That gives one ATT(g, t) per cohort and month. They are then averaged in the way the question needs: overall, by cohort, or by months since opening (an event study).

```python
def callaway_santanna(p, y, control="never"):
    """ATT(g, t) for every cohort g (first clinic month) and month t, by 2x2 comparisons with base period g - 1
    (t >= g) or t - 1 (t < g, the pre-trend checks). control: 'never' or 'notyet' (not treated by max(t, g - 1))."""
    cohorts = sorted(c for c in p.g.unique() if np.isfinite(c))
    regions = p.groupby("region").g.first()
    rows = []
    for g in cohorts:
        treated = list(regions[regions == g].index)
        for t in sorted(p.t.unique()):
            if t == g - 1 or t == 0:
                continue
            base = g - 1 if t >= g else t - 1
            if control == "never":
                ctrl = list(regions[~np.isfinite(regions)].index)
            else:
                ctrl = list(regions[(regions > max(t, base)) & (regions != g)].index)
            if not ctrl:
                continue
            rows.append({"g": int(g), "t": int(t), "e": int(t - g), "n_regions": len(treated),
                         "att": did_2x2(p, y, treated, ctrl, base, t)})
    return pd.DataFrame(rows)


def aggregate(att, how="simple"):
    """'simple': average of post-period ATT(g, t) weighted by cohort size; 'dynamic': by event time e;
    'group': by cohort."""
    post = att[att.e >= 0]
    if how == "simple":
        return float(np.average(post.att, weights=post.n_regions))
    key = "e" if how == "dynamic" else "g"
    d = att if how == "dynamic" else post
    return d.groupby(key).apply(lambda x: np.average(x.att, weights=x.n_regions), include_groups=False)
```

```python
"""Day 33.3: Callaway and Sant'Anna - clean 2x2 comparisons for every cohort and month, then averaged."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.policy import aggregate, callaway_santanna, load_panel  # noqa: E402

p = load_panel()
att = callaway_santanna(p, "uacr_rate", control="never")
print(f"{len(att)} ATT(g, t) estimates for {att.g.nunique()} cohorts; controls: the 4 never-treated regions")
print(f"\noverall ATT (post-period cells, weighted by cohort size): {aggregate(att):.2f}")
print("\nby cohort (first clinic month t):")
print(aggregate(att, "group").round(2).to_string())
dyn = aggregate(att, "dynamic")
print("\nby months since opening:")
print("  " + "   ".join(f"{e:+d}: {v:.2f}" for e, v in dyn.items() if e in (-24, -12, -6, -1, 0, 6, 12, 24, 36, 48)))
print(f"  mean of pre-period estimates (e = -24..-2): {dyn.loc[-24:-2].mean():+.2f}")
```

```text
410 ATT(g, t) estimates for 5 cohorts; controls: the 4 never-treated regions

overall ATT (post-period cells, weighted by cohort size): 12.15

by cohort (first clinic month t):
g
33    13.88
42    15.82
51     9.55
60     5.68
69     7.60

by months since opening:
  -24: 0.55   -12: -0.58   -6: 0.74   +0: 3.33   +6: 6.10   +12: 11.03   +24: 15.96   +36: 20.05   +48: 17.32
  mean of pre-period estimates (e = -24..-2): -0.02
```

The overall effect is 12.2, larger than TWFE's 8.3. The pre-period estimates average zero (−0.02): no sign that regions opened clinics because testing was already rising. The effect grows from 3.3 at opening to 11 after a year and about 16–20 after two to three years. Early cohorts gain more (13.9 and 15.8) than late ones, partly because they have been treated longer.

**Check it in R** with the `did` package. It refuses to use only 4 never-treated regions as controls, so the R check adds the not-yet-treated:

```r
# Day 33: Callaway and Sant'Anna with the did package. With only 4 never-treated regions, did refuses them as
# the only controls, so not-yet-treated regions are added (as in day33/exercise_not_yet_treated.py).
suppressPackageStartupMessages({ library(did) })
p <- read.csv("data/drug_utilization_monthly.csv")
r <- read.csv("data/kidney_clinic_rollout.csv")
p <- merge(p, r, by = "region")
p$t <- (as.integer(substr(p$month, 1, 4)) - 2021) * 12 + as.integer(substr(p$month, 6, 7))      # 1 = Jan 2021
p$g <- ifelse(is.na(p$clinic_opened) | p$clinic_opened == "", 0,
              (as.integer(substr(p$clinic_opened, 1, 4)) - 2021) * 12 + as.integer(substr(p$clinic_opened, 6, 7)))
p$id <- as.integer(factor(p$region))
p$rate <- 1000 * p$uacr_tests / p$people_with_diabetes
set.seed(2026)
a <- att_gt(yname = "rate", tname = "t", idname = "id", gname = "g", data = p, control_group = "notyettreated",
            base_period = "varying", bstrap = TRUE, cband = FALSE)
s <- aggte(a, type = "simple")
cat(sprintf("overall ATT %.2f (95%% CI %.2f to %.2f)\n", s$overall.att, s$overall.att - 1.96 * s$overall.se,
            s$overall.att + 1.96 * s$overall.se))
d <- aggte(a, type = "dynamic")
k <- d$egt %in% c(0, 6, 12, 24, 36)
print(round(data.frame(e = d$egt[k], att = d$att.egt[k], se = d$se.egt[k]), 2))
```

```text
overall ATT 12.14 (95% CI 9.51 to 14.78)
   e   att   se
1  0  3.27 0.93
2  6  6.45 0.87
3 12 10.43 1.26
4 24 15.99 1.80
5 36 20.05 0.62
```

**Try it (15 min).** Add not-yet-treated regions as controls in Python. Does it change the estimates?

<details><summary>Solution</summary>

```python
"""Day 33 try it: Callaway-Sant'Anna with not-yet-treated regions as controls as well."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.policy import aggregate, callaway_santanna, load_panel  # noqa: E402

p = load_panel()
for c in ("never", "notyet"):
    att = callaway_santanna(p, "uacr_rate", control=c)
    d = aggregate(att, "dynamic")
    print(f"{c:<8} overall {aggregate(att):.2f}   e=0 {d[0]:.2f}   e=12 {d[12]:.2f}   e=24 {d[24]:.2f}   "
          f"pre-period mean {d.loc[-24:-2].mean():+.2f}")
```

```text
never    overall 12.15   e=0 3.33   e=12 11.03   e=24 15.96   pre-period mean -0.02
notyet   overall 12.14   e=0 3.27   e=12 10.43   e=24 15.99   pre-period mean +0.01
```

Almost nothing changes (12.15 vs 12.14), and the R `did` package's not-yet-treated estimate is identical: 12.14 (95% CI 9.51 to 14.78). Not-yet-treated controls add data at the cost of assuming no anticipation (regions do not change before their clinic opens). The flat pre-period estimates support that assumption.

</details>

---

## 33.4 The imputation estimator (35 min)

Borusyak, Jaravel and Spiess (2024) start from the other end. Fit region and month effects on the **untreated** cells only, never-treated regions plus treated regions before they open, then predict each treated cell's outcome without the clinic and subtract. Every pre-period month helps estimate each region's level, not just the month before treatment, so the estimator is more precise when parallel trends holds.

```python
"""Day 33.4: the imputation estimator - learn region and month effects from untreated cells, predict the rest."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.policy import imputation_att, load_panel  # noqa: E402

p = load_panel()
att, cells = imputation_att(p, "uacr_rate")
print(f"overall ATT: {att:.2f} UACR tests per 1,000 per month ({len(cells)} treated region-months)")
dyn = cells.groupby("e").effect.mean()
print("by months since opening: " + "   ".join(f"{e:+.0f}: {dyn[e]:.2f}" for e in (0, 6, 12, 24, 36, 48)))
print("by cohort: " + "   ".join(f"t={g:.0f}: {v:.2f}" for g, v in cells.groupby("g").effect.mean().items()))
```

```text
overall ATT: 10.67 UACR tests per 1,000 per month (240 treated region-months)
by months since opening: +0: 1.54   +6: 4.72   +12: 8.82   +24: 14.53   +36: 17.97   +48: 17.98
by cohort: t=33: 14.61   t=42: 12.39   t=51: 8.75   t=60: 6.14   t=69: 3.30
```

The overall effect is 10.7, between TWFE and Callaway–Sant'Anna. The dynamic pattern is the same: about 1.5 at opening, about 9 after a year, about 18 after three years.

---

## 33.5 Truth check (30 min)

```python
"""Day 33 truth check: TWFE, Callaway-Sant'Anna and imputation against the generator's clinic effects."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.policy import aggregate, callaway_santanna, imputation_att, load_panel, truth_panel  # noqa: E402

p = load_panel()
tr = truth_panel().merge(p[["region", "month", "t", "g"]], on=["region", "month"])
tr = tr[tr.t >= tr.g].assign(e=lambda x: x.t - x.g, effect=lambda x: x.uacr_rate - x.uacr_rate_no_clinic)
twfe = smf.ols("uacr_rate ~ clinic + C(region) + C(t)", p).fit().params.clinic
cs = callaway_santanna(p, "uacr_rate")
imp, cells = imputation_att(p, "uacr_rate")
print(f"{'overall ATT':<34}{'estimate':>9}{'truth':>8}")
print(f"{'TWFE':<34}{twfe:>9.2f}{tr.effect.mean():>8.2f}")
print(f"{'Callaway-Sant Anna (never-treated)':<34}{aggregate(cs):>9.2f}{tr.effect.mean():>8.2f}")
print(f"{'imputation':<34}{imp:>9.2f}{tr[tr.t.isin(cells.t)].effect.mean():>8.2f}")
dyn, truth_e = aggregate(cs, "dynamic"), tr.groupby("e").effect.mean()
idyn = cells.groupby("e").effect.mean()
print(f"\n{'months since opening':<22}{'CS':>7}{'imputation':>12}{'truth':>8}")
for e in (0, 6, 12, 24, 36):
    print(f"{e:<22}{dyn[e]:>7.2f}{idyn[e]:>12.2f}{truth_e[e]:>8.2f}")
print("\ntrue effect by cohort: " + "   ".join(f"t={g:.0f}: {v:.2f}" for g, v in tr.groupby("g").effect.mean().items()))
```

```text
overall ATT                        estimate   truth
TWFE                                   8.31   10.58
Callaway-Sant Anna (never-treated)    12.15   10.58
imputation                            10.67   10.58

months since opening       CS  imputation   truth
0                        3.33        1.54    1.98
6                        6.10        4.72    4.90
12                      11.03        8.82    7.93
24                      15.96       14.53   15.21
36                      20.05       17.97   16.34

true effect by cohort: t=33: 14.68   t=42: 11.90   t=51: 9.05   t=60: 6.02   t=69: 3.21
```

The truth is 10.6. TWFE (8.3) underestimates it by 21%, for the reason 33.2 explained. Callaway–Sant'Anna (12.2) is unbiased by design, but it leans on one base month per cohort, and with single-region cohorts that month's noise carries into every estimate: it is 15% too high here, and its R interval (9.5 to 14.8) covers the truth. The imputation estimator (10.7) uses all the pre-period and lands almost exactly on it, and its event study tracks the truth month by month.

Early cohorts really did gain more (14.7 vs 3.2 for the last), because the generator gave early adopters larger effects and more time to grow. That is the heterogeneity that breaks TWFE.

> **Why it matters at work:** health programs almost always roll out in stages: by region, by hospital, by clinic. Program evaluations for ministries and Treasury Board-style reviews now expect modern staggered estimators; a single TWFE coefficient invites the question, "what about the Goodman-Bacon problem?"
>
> **Where you'll meet this:** evaluations of Ontario Health Teams, regional screening programs, team-based primary care rollouts; the `did`, `fixest` (`sunab`), `didimputation` and `did2s` packages in R

---

## 33.6 Dropping the never-treated (20 min)

**Bug of the day.** "The four regions without a clinic (North, Outaouais, Laval and the other Quebec regions) are different, so drop them and compare clinic regions with each other."

```python
"""Day 33 bug of the day: 'the four regions without a clinic are different - drop them'."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.policy import imputation_att, load_panel, twfe_weights  # noqa: E402

p = load_panel()
q = p[np.isfinite(p.g)].reset_index(drop=True)
for label, d in (("all 11 regions", p), ("7 clinic regions only", q)):
    b = smf.ols("uacr_rate ~ clinic + C(region) + C(t)", d).fit().params.clinic
    w = twfe_weights(d)
    neg = d.assign(w=w, e=d.t - d.g)[w < 0]
    extra = f"; they fall on cells {neg.e.min():.0f}-{neg.e.max():.0f} months after opening" if len(neg) else ""
    print(f"TWFE, {label:<22}{b:>6.2f}   negative weights: {len(neg)} (sum {neg.w.sum():+.2f}){extra}")
att, cells = imputation_att(q, "uacr_rate")
print(f"imputation, clinic regions only: {att:.2f} on {len(cells)} cells (months after the last opening cannot be imputed)")
```

```text
TWFE, all 11 regions          8.31   negative weights: 0 (sum +0.00)
TWFE, 7 clinic regions only   4.66   negative weights: 54 (sum -0.19); they fall on cells 27-50 months after opening
imputation, clinic regions only: 9.82 on 135 cells (months after the last opening cannot be imputed)
```

Without never-treated regions, the only controls are regions that open later, and after they open, already-treated ones. The TWFE estimate collapses to 4.7, less than half the truth, and 54 cells now get **negative** weights, all of them 27 to 50 months after opening, where the effect is largest. A large effect, multiplied by a negative weight, pulls the estimate down. The imputation estimator still works (9.8), but only on the 135 cells before the last region opens: after October 2026 there is no untreated region left to learn from. Never-treated units are valuable; drop them only for a real reason, and then use an estimator that knows what it is missing.

---

## 33.7 Mini-project: the event-study figure (50 min)

The program's evaluation report needs one figure: the effect by months since opening, from both estimators, with TWFE's single number for contrast. Save the series to `docs/clinic_effects.csv`.

```python
"""Day 33 mini-project: the event-study figure for the program evaluation report (docs/clinic_effects.csv)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.policy import aggregate, callaway_santanna, imputation_att, load_panel  # noqa: E402

p = load_panel()
cs = aggregate(callaway_santanna(p, "uacr_rate"), "dynamic").loc[-24:48]
_, cells = imputation_att(p, "uacr_rate")
imp = cells.groupby("e").effect.mean().loc[:48]
twfe = smf.ols("uacr_rate ~ clinic + C(region) + C(t)", p).fit().params.clinic
fig, ax = plt.subplots(figsize=(8, 3.8))
ax.plot(cs.index, cs.values, "o-", ms=2.5, lw=1, color="#22b8cf", label="Callaway-Sant'Anna")
ax.plot(imp.index, imp.values, "s-", ms=2.5, lw=1, color="#f5a524", label="imputation")
ax.axhline(twfe, color="#e5484d", lw=1, ls="--", label=f"TWFE (one number: {twfe:.1f})")
ax.axhline(0, color="black", lw=0.8)
ax.axvline(-0.5, color="#8b8d98", lw=0.8, ls=":")
ax.set_xlabel("months since the clinic opened")
ax.set_ylabel("extra UACR tests per 1,000 per month")
ax.spines[["top", "right"]].set_visible(False)
ax.legend(frameon=False, fontsize=8)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day33_dynamic.png"), dpi=150)
out = pd.DataFrame({"callaway_santanna": cs, "imputation": imp}).round(2)
out.index.name = "months_since_opening"
out.to_csv(os.path.join(ROOT, "docs", "clinic_effects.csv"))
print("wrote figures/day33_dynamic.png and docs/clinic_effects.csv")
print(f"year 1 average: CS {cs.loc[0:11].mean():.2f}, imputation {imp.loc[0:11].mean():.2f}; "
      f"year 2: CS {cs.loc[12:23].mean():.2f}, imputation {imp.loc[12:23].mean():.2f}")
```

```text
wrote figures/day33_dynamic.png and docs/clinic_effects.csv
year 1 average: CS 6.63, imputation 4.98; year 2: CS 12.95, imputation 11.58
```

![Clinic effects by months since opening](figures/day33_dynamic.png)

The flat pre-period is the evidence for the design; the climbing post-period is the program's story. Write the caption: "UACR testing rose by about 5–7 per 1,000 per month in a clinic's first year and 11–13 in its second." The TWFE line runs through the middle and describes no actual month.

### 33.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 33: staggered adoption - TWFE weights, Callaway-Sant'Anna, imputation"
```

### Day 33 checklist

- [ ] I recognize staggered adoption and know why TWFE fails when effects change over time
- [ ] I can compute TWFE's implicit weights and find negative ones
- [ ] I estimate ATT(g, t) with clean controls and aggregate it overall, by cohort and by event time
- [ ] I can use the imputation estimator and explain its trade-off with Callaway–Sant'Anna
- [ ] I keep never-treated units when I have them, and plot pre-period estimates

## Bloc français (30 min)

**Thème : l'adoption échelonnée.**

> Sept régions ont ouvert une clinique de soins rénaux à des moments différents, et quatre n'en ont jamais ouvert. Avec une adoption échelonnée, la régression à effets fixes bidirectionnels compare parfois des régions déjà traitées entre elles. Quand l'effet augmente avec le temps, l'estimation est biaisée vers le bas. Les estimateurs de Callaway et Sant'Anna et l'estimateur par imputation évitent ces mauvaises comparaisons.

| Français | English |
|---|---|
| l'adoption échelonnée | staggered adoption |
| la cohorte de traitement | the treatment cohort |
| jamais traité | never treated |
| pas encore traité | not yet treated |
| déjà traité | already treated |
| les effets fixes bidirectionnels | two-way fixed effects |
| la pondération négative | negative weighting |
| l'effet dynamique | the dynamic effect |
| l'estimateur par imputation | the imputation estimator |
| l'anticipation | anticipation |
| le dépistage de l'albuminurie | albuminuria screening |
| la mise en œuvre progressive | phased implementation |

**Exercices**

1. Translate: "The effect grows with time since the clinic opened."
2. Translate: « Sans les régions jamais traitées, l'estimation chute de moitié. »
3. In three French sentences, explain to a program manager why one regression coefficient is not enough.

<details><summary>Réponses</summary>

1. *L'effet augmente avec le temps écoulé depuis l'ouverture de la clinique.*
2. "Without the never-treated regions, the estimate falls by half."
3. Example: *L'effet de la clinique augmente pendant ses deux premières années. Un seul coefficient mélange des cliniques récentes et anciennes, avec des poids qui favorisent les plus récentes. Une figure de l'effet selon le temps depuis l'ouverture montre ce qui se passe vraiment.*

</details>
