**What you build in Days 24–26**

| Day | You build | You learn |
|---|---|---|
| 24 | `corridor/ps.py` (propensity scores, balance, weights, matching) | Propensity score models, overlap, balance diagnostics, matching, IPW, the ATE / ATT / ATO estimands, effective sample size |
| 25 | `corridor/dr.py` (AIPW and TMLE by hand) | Doubly robust estimation, influence-function standard errors clustered by person, TMLE's targeting step, what double robustness does and does not protect against |
| 26 | `corridor/msm.py` (censoring weights, stabilized treatment weights, a marginal structural model) | Treatment–confounder feedback, inverse probability of censoring weights, per-protocol effects of sustained strategies, MSMs, the parametric g-formula |

Days 24 and 25 reuse the twelve monthly sequential trials from Day 22 (`m3/trials.parquet`). Day 26 goes back to the person-months from Day 23, because "always" and "never" are strategies over 36 months, not decisions on one day.

# DAY 24 — Propensity Scores: Matching, Weighting and Balance

On Day 22 you adjusted with an outcome model. Today you adjust with a model for the **treatment**: the probability that a person-trial starts Renavex given its covariates, the propensity score. Two people with the same score are comparable on everything in the model, so you can match on it or weight by it. You will see that matching and three kinds of weights answer three different questions, that balance matters more than the c-statistic, and that putting the strongest predictor of treatment in the model can make the answer worse.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 24.1 The propensity score model and overlap |
| 0:40 – 1:15 | 24.2 Balance, not the c-statistic |
| 1:15 – 1:30 | Break |
| 1:30 – 2:05 | 24.3 Matching |
| 2:05 – 2:50 | 24.4 Weighting: three estimands |
| 2:50 – 3:05 | Break |
| 3:05 – 3:30 | 24.5 Truth check |
| 3:30 – 3:50 | 24.6 The best predictor of treatment |
| 3:50 – 4:50 | 24.7 Mini-project: Table 1 for the protocol |
| 4:50 – 5:00 | 24.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 24.1 The propensity score model and overlap (40 min)

The propensity score is e(x) = P(start = 1 | x). Rosenbaum and Rubin showed that if x is enough to remove confounding, so is e(x): one number replaces ten covariates. The model is an ordinary logistic regression. eGFR enters as a natural spline because the doctor's response to a falling eGFR is not linear, and the trial month enters as a factor because Quebec only listed Renavex in February 2026.

```python
PS_COVARIATES = ["egfr", "albuminuria", "sglt2", "age", "male", "qc", "nephrology_care", "heart_failure", "copd",
                 "prior_stays", "trial"]
PS_FORMULA = ("start ~ cr(egfr, df=4) + albuminuria + sglt2 + age10 + male + qc + nephrology_care + heart_failure"
              " + copd + prior_stays + C(trial)")


def fit_ps(t, formula=PS_FORMULA):
    """Logistic propensity score model; returns (model, scores)."""
    m = smf.logit(formula, t).fit(disp=0, method="newton", maxiter=50)
    return m, np.asarray(m.predict(t))
```

```python
"""Day 24.1-24.2: the propensity score - who starts Renavex in a trial month - and its overlap."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.ps import c_statistic, fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
m, e = fit_ps(t)
print(f"{len(t):,} person-trials, {int(t.start.sum()):,} starts; c-statistic {c_statistic(t.start, e):.3f}")
print("odds ratios (eGFR enters as a spline, shown by its effect on the score below):")
print(np.exp(m.params.filter(regex="^(albuminuria|sglt2|age10|male|qc|nephrology_care|heart_failure|copd|prior_stays)$")).round(2).to_string())
for a, label in ((1, "starters"), (0, "non-starters")):
    q = np.quantile(e[t.start == a], [0.01, 0.25, 0.5, 0.75, 0.99])
    print(f"{label:<13} propensity score percentiles 1/25/50/75/99: " + " ".join(f"{x:.4f}" for x in q))
print(f"share of non-starters with a score below the lowest 1% of starters: {np.mean(e[t.start == 0] < np.quantile(e[t.start == 1], 0.01)):.1%}")
for egfr in (25, 35, 45, 55):
    d = t.assign(egfr=egfr, albuminuria=1, nephrology_care=1)
    print(f"eGFR {egfr}, albuminuria, nephrologist: mean score {np.asarray(m.predict(d)).mean():.4f}")

fig, ax = plt.subplots(figsize=(6.4, 3.4))
bins = np.logspace(np.log10(e.min()), np.log10(e.max()), 50)
ax.hist(e[t.start == 0], bins=bins, color="#9aa6bf", alpha=0.8, density=True, label="did not start")
ax.hist(e[t.start == 1], bins=bins, color="#3ecf8e", alpha=0.7, density=True, label="started")
ax.set(xscale="log", xlabel="propensity score (log scale)", ylabel="density", title="Overlap of propensity scores")
ax.legend()
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day24_ps_overlap.png"), dpi=130)
```

```text
88,890 person-trials, 1,041 starts; c-statistic 0.772
odds ratios (eGFR enters as a spline, shown by its effect on the score below):
albuminuria        1.78
sglt2              1.37
age10              0.79
male               1.03
qc                 0.92
nephrology_care    1.72
heart_failure      0.99
copd               1.09
prior_stays        0.99
starters      propensity score percentiles 1/25/50/75/99: 0.0021 0.0105 0.0219 0.0410 0.1080
non-starters  propensity score percentiles 1/25/50/75/99: 0.0012 0.0034 0.0061 0.0136 0.0698
share of non-starters with a score below the lowest 1% of starters: 7.5%
eGFR 25, albuminuria, nephrologist: mean score 0.0598
eGFR 35, albuminuria, nephrologist: mean score 0.0348
eGFR 45, albuminuria, nephrologist: mean score 0.0157
eGFR 55, albuminuria, nephrologist: mean score 0.0090
```

![Propensity scores of starters and non-starters](figures/day24_ps_overlap.png)

Starting Renavex in any one month is rare (1,041 starts in 88,890 person-trials), so every score is small: the median starter has 2.2%, the median non-starter 0.6%. The distributions **overlap**: there are non-starters at every score where there are starters. The reverse is not true. 7.5% of non-starters have a score below almost every starter's: people with good kidney function and no albuminuria, whom nobody would start on Renavex. They matter for one estimand (everyone eligible, 24.4) and not for the others.

The c-statistic of 0.77 says the model discriminates fairly well. That is not its job. Its job is balance.

---

## 24.2 Balance, not the c-statistic (35 min)

A propensity score is good if, after matching or weighting, starters and non-starters look alike. The standard measure is the **standardized mean difference** (SMD): the difference in means divided by the pooled standard deviation, so that eGFR in mL/min and a 0/1 flag sit on one scale. |SMD| below 0.1 is the usual target.

```python
def smd(x, treat, w=None):
    """Standardized mean difference: (weighted) mean difference / pooled SD of the UNWEIGHTED groups."""
    x, treat = np.asarray(x, float), np.asarray(treat)
    w = np.ones(len(x)) if w is None else np.asarray(w, float)
    m1 = np.average(x[treat == 1], weights=w[treat == 1])
    m0 = np.average(x[treat == 0], weights=w[treat == 0])
    sd = np.sqrt((x[treat == 1].var() + x[treat == 0].var()) / 2)
    return float((m1 - m0) / sd) if sd > 0 else 0.0


def balance_table(t, weights=None, covariates=PS_COVARIATES):
    """SMD of each covariate, unweighted and under each named weight vector."""
    weights = weights or {}
    out = pd.DataFrame({"unadjusted": [smd(t[c], t.start) for c in covariates]}, index=covariates)
    for name, w in weights.items():
        out[name] = [smd(t[c], t.start, w) for c in covariates]
    return out
```

```python
"""Day 24.3: covariate balance before and after weighting - standardized mean differences and a love plot."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.ps import balance_table, fit_ps, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
w = {k: weights(e, t.start, k) for k in ("ate", "att", "overlap")}
b = balance_table(t, w)
print("standardized mean differences (starters minus non-starters); |SMD| < 0.1 is the usual target")
print((b.round(3) + 0.0).to_string())          # + 0.0 turns -0.0 into 0.0
print(f"\nlargest |SMD|: unadjusted {b.unadjusted.abs().max():.3f}, ATE {b.ate.abs().max():.3f}, "
      f"ATT {b.att.abs().max():.3f}, overlap {b.overlap.abs().max():.3f}")
fig, ax = plt.subplots(figsize=(6, 3.8))
y = range(len(b))
for col, mk, colour in (("unadjusted", "o", "#e5484d"), ("ate", "s", "#f5a524"), ("att", "^", "#4f9cf9"),
                        ("overlap", "D", "#3ecf8e")):
    ax.scatter(b[col].abs(), y, marker=mk, color=colour, label=col, zorder=3)
ax.axvline(0.1, color="#888", ls="--", lw=1)
ax.set(yticks=list(y), yticklabels=b.index, xlabel="|standardized mean difference|", title="Balance (love plot)")
ax.legend(fontsize=8, loc="lower right")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day24_love_plot.png"), dpi=130)
```

```text
standardized mean differences (starters minus non-starters); |SMD| < 0.1 is the usual target
                 unadjusted    ate    att  overlap
egfr                 -0.888 -0.013  0.001      0.0
albuminuria           0.382  0.001 -0.001      0.0
sglt2                 0.082  0.045  0.000      0.0
age                  -0.280 -0.001  0.001      0.0
male                  0.030 -0.048  0.000      0.0
qc                   -0.034 -0.050  0.000      0.0
nephrology_care       0.605  0.012 -0.001      0.0
heart_failure        -0.035 -0.020  0.001      0.0
copd                 -0.013 -0.031  0.000      0.0
prior_stays           0.113  0.042 -0.002      0.0
trial                 0.104  0.053 -0.002      0.0

largest |SMD|: unadjusted 0.888, ATE 0.053, ATT 0.002, overlap 0.000
```

![Love plot: SMDs before and after weighting](figures/day24_love_plot.png)

Unadjusted, starters' eGFR is 0.89 standard deviations lower and they are much more often under a nephrologist (SMD 0.61). All three weightings bring every covariate under 0.1. Overlap weights balance the means **exactly**: with a logistic propensity score, overlap weights reproduce the score equations, so every covariate in the model has an SMD of zero. That is a property of the method, not a sign the job is done: balance on measured covariates says nothing about frailty.

> **Why it matters at work:** reviewers of observational evidence (CDA-AMC, NICE, journal referees) look for the balance table first. A table of SMDs before and after adjustment is in nearly every RWE report; a c-statistic alone is not accepted as evidence of adjustment.
>
> **Where you'll meet this:** RWE reports for reimbursement reassessments; "Table 1" of observational studies; `cobalt` love plots in R

---

## 24.3 Matching (35 min)

Matching pairs each starter with the non-starter whose score is closest, within the same trial month, and only if the difference is under a **caliper** (here 0.2 standard deviations of the logit of the score). Without replacement, each non-starter is used at most once.

```python
def match(t, logit_ps, caliper_sd=0.2, seed=2026):
    """1:1 nearest-neighbour matching on the logit of the propensity score, within the same trial, without
    replacement, caliper 0.2 SD of the logit (Austin). Returns (treated index, control index) arrays."""
    rng = np.random.default_rng(seed)
    lp = pd.Series(np.asarray(logit_ps), index=t.index)
    caliper = caliper_sd * lp.std()
    pairs_t, pairs_c = [], []
    for _, g in t.groupby("trial"):
        treated = g.index[g.start == 1].to_numpy()
        controls = g.index[g.start == 0].to_numpy()
        c_lp = lp[controls].to_numpy()
        order = np.argsort(c_lp)
        c_sorted, c_ids = c_lp[order], controls[order]
        used = np.zeros(len(c_ids), bool)
        for i in rng.permutation(treated):          # random order: no starter gets first pick by design
            pos = np.searchsorted(c_sorted, lp[i])
            best, best_d = None, caliper
            for j in range(max(0, pos - 50), min(len(c_ids), pos + 50)):
                d = abs(c_sorted[j] - lp[i])
                if not used[j] and d <= best_d:
                    best, best_d = j, d
            if best is not None:
                used[best] = True
                pairs_t.append(i)
                pairs_c.append(c_ids[best])
    return np.array(pairs_t), np.array(pairs_c)
```

```python
"""Day 24.4: 1:1 nearest-neighbour matching on the propensity score, within each trial month."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.ps import balance_table, fit_ps, match  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
ti, ci = match(t, np.log(e / (1 - e)))
print(f"matched {len(ti):,} of {int(t.start.sum()):,} starters to {len(ci):,} different non-starters (caliper 0.2 SD of logit)")
m = t.loc[np.concatenate([ti, ci])]
print("\nbalance in the matched sample (SMD):")
print((balance_table(m).round(3) + 0.0).T.to_string())
r1, r0 = t.loc[ti].kf24.mean(), t.loc[ci].kf24.mean()
print(f"\n24-month risk of kidney failure: matched starters {r1:.4f}, matched non-starters {r0:.4f}, ratio {r1 / r0:.2f}")
print(f"kidney failures behind those risks: {int(t.loc[ti].kf24.sum())} and {int(t.loc[ci].kf24.sum())}")
```

```text
matched 1,040 of 1,041 starters to 1,040 different non-starters (caliper 0.2 SD of logit)

balance in the matched sample (SMD):
             egfr  albuminuria  sglt2    age   male     qc  nephrology_care  heart_failure   copd  prior_stays  trial
unadjusted -0.029       -0.026 -0.008  0.006  0.025 -0.037           -0.037         -0.028  0.015       -0.017    0.0

24-month risk of kidney failure: matched starters 0.0404, matched non-starters 0.0471, ratio 0.86
kidney failures behind those risks: 42 and 49
```

All but one starter found a partner, and the matched sample is balanced (every |SMD| under 0.04). The estimate, 0.86, compares the starters with people like them who did not start: it estimates the **ATT**, the effect in those treated. It rests on 42 and 49 kidney failures.

Matching discards 86,800 non-starters. That is its strength (the comparison is transparent: you can print the pairs) and its cost (the information in the discarded people is lost). It has a second cost: the bootstrap does not work for nearest-neighbour matching without replacement (Abadie and Imbens showed its variance estimate is not valid), so this course does not bootstrap matched estimates. Use a robust variance from the matched pairs, or weight instead.

**Try it (15 min).** Rerun the matching with calipers of 0.01, 0.05, 0.2, 1 and 10 standard deviations. How many starters are matched, and what happens to balance and the estimate?

<details><summary>Solution</summary>

```python
"""Day 24 try it: how does the caliper change who is matched, the balance and the estimate?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.ps import fit_ps, match, smd  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
lp = np.log(e / (1 - e))
print(f"{'caliper (SD of logit)':>22}{'matched':>9}{'SMD eGFR':>10}{'SMD nephrology':>16}{'ratio':>7}")
for cal in (0.01, 0.05, 0.2, 1.0, 10.0):
    ti, ci = match(t, lp, caliper_sd=cal)
    m = t.loc[np.concatenate([ti, ci])]
    print(f"{cal:>22}{len(ti):>9,}{smd(m.egfr, m.start):>10.3f}{smd(m.nephrology_care, m.start):>16.3f}"
          f"{t.loc[ti].kf24.mean() / t.loc[ci].kf24.mean():>7.2f}")
```

```text
 caliper (SD of logit)  matched  SMD eGFR  SMD nephrology  ratio
                  0.01    1,028    -0.030          -0.038   0.88
                  0.05    1,038    -0.029          -0.038   0.86
                   0.2    1,040    -0.029          -0.037   0.86
                   1.0    1,041    -0.029          -0.037   0.86
                  10.0    1,041    -0.029          -0.037   0.86
```

Almost nothing changes. With 84 non-starters for every starter, every starter has a close neighbour, so the caliper rarely binds. The caliper matters when controls are scarce: then a tight caliper drops starters, and the estimate stops being about all starters. Report how many were dropped and how they differ from the matched starters.

</details>

---

## 24.4 Weighting: three estimands (45 min)

Instead of discarding people, weight them. Each set of weights creates a pseudo-population in which treatment is unrelated to the covariates, and each answers a different question:

| Weights | Starter | Non-starter | Estimand: the effect in ... |
|---|---|---|---|
| ATE (stabilized) | P(start) / e | P(no start) / (1 − e) | everyone eligible |
| ATT | 1 | e / (1 − e) | the people who started |
| Overlap (ATO) | 1 − e | e | the people for whom the decision could have gone either way |

```python
def weights(e, treat, kind):
    """ATE: 1/e and 1/(1-e), stabilized by the marginal share; ATT: 1 and e/(1-e); overlap: 1-e and e."""
    e, a = np.asarray(e), np.asarray(treat)
    if kind == "ate":
        p = a.mean()
        return np.where(a == 1, p / e, (1 - p) / (1 - e))
    if kind == "att":
        return np.where(a == 1, 1.0, e / (1 - e))
    if kind == "overlap":
        return np.where(a == 1, 1 - e, e)
    raise ValueError(kind)


def weighted_risks(y, treat, w):
    y, a, w = np.asarray(y, float), np.asarray(treat), np.asarray(w, float)
    r1 = np.average(y[a == 1], weights=w[a == 1])
    r0 = np.average(y[a == 0], weights=w[a == 0])
    return float(r1), float(r0)


def ess(w):
    """Kish effective sample size: how many unweighted people the weights are worth."""
    w = np.asarray(w, float)
    return float(w.sum() ** 2 / (w ** 2).sum())
```

```python
"""Day 24.5: inverse probability weighting - three estimands, effective sample sizes and bootstrap CIs."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.ps import ess, fit_ps, weighted_risks, weights  # noqa: E402
from corridor.tte import cluster_bootstrap, load  # noqa: E402

KINDS = {"ate": "everyone eligible (ATE)", "att": "the starters (ATT)", "overlap": "the overlap population (ATO)"}


def estimates(d):
    _, e = fit_ps(d)
    out = {}
    for k in KINDS:
        r1, r0 = weighted_risks(d.kf24, d.start, weights(e, d.start, k))
        out[f"{k}_r1"], out[f"{k}_r0"] = r1, r0
    return out


t = load()
_, e = fit_ps(t)
point = estimates(t)
boot = cluster_bootstrap(t, estimates, reps=100)
rows = []
for k, label in KINDS.items():
    w = weights(e, t.start, k)
    rr = boot[f"{k}_r1"] / boot[f"{k}_r0"]
    rows.append({"weights for": label, "risk if start": round(point[f"{k}_r1"], 4), "risk if not": round(point[f"{k}_r0"], 4),
                 "ratio": round(point[f"{k}_r1"] / point[f"{k}_r0"], 2),
                 "95% CI": f"{np.quantile(rr, 0.025):.2f}-{np.quantile(rr, 0.975):.2f}",
                 "ESS starters": round(ess(w[t.start == 1])), "ESS others": round(ess(w[t.start == 0])),
                 "largest weight": round(w.max(), 1)})
print(pd.DataFrame(rows).to_string(index=False))
print("\n(95% CIs from 100 bootstraps of people, refitting the propensity score each time)")
```

```text
                 weights for  risk if start  risk if not  ratio    95% CI  ESS starters  ESS others  largest weight
     everyone eligible (ATE)         0.0113       0.0173   0.65 0.40-0.88           439       87830             8.5
          the starters (ATT)         0.0403       0.0498   0.81 0.52-1.01          1041       33651             1.0
the overlap population (ATO)         0.0392       0.0488   0.80 0.51-1.00          1040       35344             1.0

(95% CIs from 100 bootstraps of people, refitting the propensity score each time)
```

The three answers differ because the questions differ. The ATE weights up the few starters who look like the typical non-starter (high eGFR, low score) to stand in for all 88,000 non-starters: the largest stabilized weight is 8.5, and the 1,041 starters count as an **effective sample size** of 439, which is why the ATE's interval is the widest. The ATT and overlap weights barely touch the starters and agree (0.81, 0.80). The confidence intervals come from 100 bootstraps of **people** that refit the propensity score each time, because the score is estimated too.

Which estimand does a payer want? Usually the ATT or the ATO. The policy question is "for the patients doctors actually prescribe it to, does it work?", not "what if every CKD patient, including those with an eGFR of 58, got it?". Write the estimand down before you choose the weights.

**Check it in R** with `WeightIt`, `cobalt` and `MatchIt`. R's `ns()` places spline knots differently from `cr()`, so the estimates agree to two decimals:

```r
# Day 24: the same propensity score analyses with WeightIt, cobalt and MatchIt.
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(WeightIt); library(cobalt); library(MatchIt)
  library(splines) })
con <- dbConnect(duckdb(shared_home = FALSE))
t <- dbGetQuery(con, "SELECT * FROM read_parquet('m3/trials.parquet')")
dbDisconnect(con, shutdown = TRUE)
t$age10 <- (t$age - 70) / 10
f <- start ~ ns(egfr, df = 4) + albuminuria + sglt2 + age10 + male + qc + nephrology_care + heart_failure + copd +
  prior_stays + factor(trial)
for (est in c("ATE", "ATT", "ATO")) {
  w <- weightit(f, data = t, method = "glm", estimand = est)
  r1 <- weighted.mean(t$kf24[t$start == 1], w$weights[t$start == 1])
  r0 <- weighted.mean(t$kf24[t$start == 0], w$weights[t$start == 0])
  cat(sprintf("%s: %.4f vs %.4f, ratio %.2f\n", est, r1, r0, r1 / r0))
}
w <- weightit(f, data = t, method = "glm", estimand = "ATO")
b <- bal.tab(w, un = TRUE, binary = "std", s.d.denom = "pooled")
print(round(b$Balance[c("albuminuria", "nephrology_care", "age10"), c("Diff.Un", "Diff.Adj")], 3))
m <- matchit(f, data = t, method = "nearest", distance = "glm", link = "linear.logit", caliper = 0.2, exact = ~trial)
md <- match.data(m)
cat(sprintf("MatchIt: %d starters matched; risk ratio %.2f\n", sum(md$start), mean(md$kf24[md$start == 1]) / mean(md$kf24[md$start == 0])))
```

```text
ATE: 0.0113 vs 0.0173, ratio 0.65
ATT: 0.0403 vs 0.0499, ratio 0.81
ATO: 0.0392 vs 0.0489, ratio 0.80
                Diff.Un Diff.Adj
albuminuria       0.382        0
nephrology_care   0.605        0
age10            -0.280        0
MatchIt: 1040 starters matched; risk ratio 0.86
```

---

## 24.5 Truth check (25 min)

Each estimand has its own truth. The generator ran every eligible person-trial both ways, so the true ATE averages the paired outcomes over everyone, the ATT over the starters, and the ATO weights each person-trial by e(1 − e).

```python
"""Day 24.6 (truth check): matching and weighting against the generator's counterfactual risks.

Each estimand has its own truth: the average of the generator's paired outcomes (start / no start) over
everyone (ATE), over the starters (ATT), or weighted by e(1 - e), the overlap weights' target (ATO).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402

from corridor.ps import fit_ps, match, weighted_risks, weights  # noqa: E402
from corridor.tte import load  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

t = load()
_, e = fit_ps(t)
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
d = t.assign(trial=t.trial.astype(int), e=e).merge(tr, on=["person_id", "trial"])
h = {"ATE": np.ones(len(d)), "ATT": d.start.to_numpy(), "ATO": (d.e * (1 - d.e)).to_numpy()}
ti, ci = match(t, np.log(e / (1 - e)))
est = {"ATE": weighted_risks(t.kf24, t.start, weights(e, t.start, "ate")),
       "ATT": weighted_risks(t.kf24, t.start, weights(e, t.start, "att")),
       "ATO": weighted_risks(t.kf24, t.start, weights(e, t.start, "overlap"))}
print(f"{'estimand':<10}{'method':<22}{'estimate':>9}{'truth':>8}")
for k in ("ATE", "ATT", "ATO"):
    true = np.average(d.kf24_start, weights=h[k]) / np.average(d.kf24_no_start, weights=h[k])
    r1, r0 = est[k]
    print(f"{k:<10}{'weighting':<22}{r1 / r0:>9.2f}{true:>8.2f}")
    if k == "ATT":
        print(f"{k:<10}{'1:1 matching':<22}{t.loc[ti].kf24.mean() / t.loc[ci].kf24.mean():>9.2f}{true:>8.2f}")
```

```text
estimand  method                 estimate   truth
ATE       weighting                  0.65    0.73
ATT       weighting                  0.81    0.77
ATT       1:1 matching               0.86    0.77
ATO       weighting                  0.80    0.73
```

All three weighted estimates land within about 0.1 of their own truth, and every bootstrap interval covers it. They are not exact, for two reasons you can name. Frailty is unmeasured: frail people are started less often and have worse outcomes, and no propensity score can balance what it does not contain. And the ATE leans on a few heavily weighted starters, so its estimate moves a lot from sample to sample. Matching (0.86) is the furthest off: it is the noisiest of the four, with 91 events in total.

Comparing an estimate with the wrong truth is a common error: the ATE estimate (0.65) is "too strong" next to the ATT truth (0.77), and fine next to its own (0.73).

---

## 24.6 The best predictor of treatment (20 min)

**Bug of the day.** "The propensity score should predict treatment as well as possible, so add everything that predicts it." The strongest predictor of starting Renavex is the **usual prescriber**: some doctors start almost everyone eligible, some almost no one. Add it:

```python
"""Day 24 bug of the day: 'the propensity score should predict treatment as well as possible'."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import warnings  # noqa: E402

import duckdb  # noqa: E402

from corridor.ps import PS_FORMULA, c_statistic, ess, fit_ps, weighted_risks, weights  # noqa: E402
from corridor.rwe import D  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load().merge(duckdb.sql(f"SELECT person_id, usual_prescriber FROM read_csv('{D}/rwe_persons.csv')").df(), on="person_id")
for label, f in (("confounders only", PS_FORMULA),
                 ("+ usual prescriber (275)", PS_FORMULA + " + C(usual_prescriber)")):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        _, e = fit_ps(t, f)
    w = weights(e, t.start, "overlap")
    r1, r0 = weighted_risks(t.kf24, t.start, w)
    wa = weights(e, t.start, "ate")
    print(f"{label:<26} c-statistic {c_statistic(t.start, e):.3f}   overlap-weighted ratio {r1 / r0:.2f}   "
          f"ATE weights: ESS of starters {ess(wa[t.start == 1]):.0f}, largest {wa.max():.1f}")
print("truth (ATO, from day24/truth_check.py): 0.73")
```

```text
confounders only           c-statistic 0.772   overlap-weighted ratio 0.80   ATE weights: ESS of starters 439, largest 8.5
+ usual prescriber (275)   c-statistic 0.846   overlap-weighted ratio 0.91   ATE weights: ESS of starters 207, largest 25.8
truth (ATO, from day24/truth_check.py): 0.73
```

The c-statistic rises from 0.77 to 0.85, and the estimate gets **worse** (0.91 against a truth of 0.73). The prescriber affects who starts but has no effect of its own on kidney failure: it is an *instrument*. Adjusting for an instrument removes the "good" variation in treatment (the part due to the doctor's habits, unrelated to the patient's prognosis) and leaves the "bad" variation (the part due to things the doctor saw and the data did not, such as frailty). Any remaining confounding is amplified, and the weights become more extreme: the ESS of starters falls from 439 to 207.

The rule: **put confounders and predictors of the outcome in the propensity score, not predictors of treatment alone.** The DAG decides (21.4), not the c-statistic. Day 36 (Module 4) uses the prescriber the right way, as an instrument.

---

## 24.7 Mini-project: Table 1 for the protocol (60 min)

Build the protocol's Table 1: characteristics of starters and non-starters, before and after overlap weighting, with SMDs. Write it to `docs/table1_overlap_weighted.csv`.

```python
"""Day 24 mini-project: Table 1 for the protocol - starters vs non-starters, before and after overlap weighting."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.ps import fit_ps, smd, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
w = weights(e, t.start, "overlap")
LABELS = {"egfr": "eGFR, mean", "albuminuria": "Albuminuria (UACR >= 30), %", "sglt2": "SGLT2 inhibitor, %",
          "age": "Age, mean", "male": "Male, %", "qc": "Quebec, %", "nephrology_care": "Nephrology care, %",
          "heart_failure": "Heart failure, %", "copd": "COPD, %", "prior_stays": "Hospital stays in prior year, mean"}
rows = []
for c, label in LABELS.items():
    pct = "%" in label
    f = (lambda x: f"{100 * x:.1f}") if pct else (lambda x: f"{x:.1f}")
    s, n = t.start == 1, t.start == 0
    rows.append({"characteristic": label, "starters": f(t[c][s].mean()), "non-starters": f(t[c][n].mean()),
                 "SMD": round(smd(t[c], t.start), 3),
                 "starters (weighted)": f(np.average(t[c][s], weights=w[s])),
                 "non-starters (weighted)": f(np.average(t[c][n], weights=w[n])),
                 "SMD (weighted)": round(smd(t[c], t.start, w), 3) + 0.0})
tab = pd.DataFrame(rows)
head = pd.DataFrame([{"characteristic": "Person-trials", "starters": f"{int(t.start.sum()):,}",
                      "non-starters": f"{int((t.start == 0).sum()):,}", "SMD": "",
                      "starters (weighted)": f"{w[t.start == 1].sum():,.0f}", "non-starters (weighted)": f"{w[t.start == 0].sum():,.0f}",
                      "SMD (weighted)": ""}])
tab = pd.concat([head, tab], ignore_index=True)
tab.to_csv(os.path.join(ROOT, "docs", "table1_overlap_weighted.csv"), index=False)
print(tab.to_string(index=False))
```

```text
                    characteristic starters non-starters    SMD starters (weighted) non-starters (weighted) SMD (weighted)
                     Person-trials    1,041       87,849                      1,011                   1,011               
                        eGFR, mean     35.4         44.5 -0.888                35.6                    35.6            0.0
       Albuminuria (UACR >= 30), %     39.3         22.0  0.382                38.8                    38.8            0.0
                SGLT2 inhibitor, %     38.8         34.9  0.082                38.7                    38.7            0.0
                         Age, mean     68.0         72.2  -0.28                68.1                    68.1            0.0
                           Male, %     52.8         51.4   0.03                52.8                    52.8            0.0
                         Quebec, %     39.3         41.0 -0.034                39.3                    39.3            0.0
                Nephrology care, %     60.3         31.5  0.605                59.7                    59.7            0.0
                  Heart failure, %      8.1          9.0 -0.035                 8.1                     8.1            0.0
                           COPD, %      4.0          4.3 -0.013                 4.0                     4.0            0.0
Hospital stays in prior year, mean      0.3          0.3  0.113                 0.3                     0.3            0.0
```

The weighted columns describe the overlap population: people around eGFR 36, 39% with albuminuria and 60% under a nephrologist. This is the population the estimate of 24.4 applies to, so the table belongs next to it. Under the table, write two sentences: who this population is, and why it was chosen over everyone eligible.

### 24.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 24: propensity scores, balance, matching and three weighting estimands"
```

### Day 24 checklist

- [ ] I fit a propensity score and look at overlap before estimating anything
- [ ] I judge the score by balance (SMDs), not by its c-statistic
- [ ] I can say which estimand matching, ATE, ATT and overlap weights target, and compare each with its own truth
- [ ] I report effective sample sizes and the largest weights
- [ ] I keep instruments out of the propensity score

## Bloc français (30 min)

**Thème : le score de propension.**

> Le score de propension est la probabilité de commencer le traitement selon les caractéristiques du patient. Deux patients ayant le même score sont comparables sur toutes les variables du modèle. Après l'appariement ou la pondération, on vérifie l'équilibre des covariables à l'aide des différences moyennes standardisées. Un score qui prédit très bien le traitement n'est pas forcément un bon score.

| Français | English |
|---|---|
| le score de propension | the propensity score |
| l'appariement | matching |
| le plus proche voisin | the nearest neighbour |
| la pondération par l'inverse de la probabilité | inverse probability weighting |
| l'équilibre des covariables | covariate balance |
| la différence moyenne standardisée | the standardized mean difference |
| le chevauchement | overlap |
| la taille d'échantillon effective | the effective sample size |
| l'effet moyen chez les traités | the average treatment effect in the treated |
| la population cible | the target population |
| la variable instrumentale | the instrumental variable |
| le seuil (caliper) | the caliper |

**Exercices**

1. Translate: "After weighting, every standardized mean difference is below 0.1."
2. Translate: « L'appariement compare les patients traités à des patients semblables qui n'ont pas été traités. »
3. In three French sentences, explain why the usual prescriber should not go in the propensity score.

<details><summary>Réponses</summary>

1. *Après la pondération, toutes les différences moyennes standardisées sont inférieures à 0,1.*
2. "Matching compares treated patients with similar patients who were not treated."
3. Example: *Le prescripteur habituel influence le début du traitement, mais pas directement le risque d'insuffisance rénale. C'est une variable instrumentale. L'ajouter au score augmente le biais dû aux facteurs de confusion non mesurés, comme la fragilité.*

</details>

---

# DAY 25 — Doubly Robust Estimation: AIPW and TMLE

You now have two ways to adjust: model the outcome (the g-formula, Day 22) or model the treatment (the propensity score, Day 24). Each is right only if its model is right. Doubly robust estimators combine the two so that the estimate is consistent if **either** model is right. Today you write the two standard ones by hand, AIPW and TMLE, with standard errors from the influence function, prove double robustness in a simulation, and see what it does not protect against.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 25.1 Two models, one estimate |
| 0:30 – 1:20 | 25.2 AIPW by hand |
| 1:20 – 1:35 | Break |
| 1:35 – 2:10 | 25.3 TMLE: the targeting step |
| 2:10 – 2:55 | 25.4 Double robustness, demonstrated |
| 2:55 – 3:10 | Break |
| 3:10 – 3:45 | 25.5 Truth check and effect modification |
| 3:45 – 4:05 | 25.6 A copied line |
| 4:05 – 4:50 | 25.7 Mini-project: every estimate on one page |
| 4:50 – 5:00 | 25.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 25.1 Two models, one estimate (30 min)

Write q1(x) and q0(x) for the outcome model's predicted risks with and without starting, and e(x) for the propensity score. The **augmented IPW** (AIPW) estimate of the risk if everyone started is

  mean of  q1(x) + A (Y − q1(x)) / e(x)

The first term is the g-formula. The second is an IPW-weighted average of the outcome model's errors among starters. If the outcome model is right, its errors average to zero and the correction does nothing. If the propensity score is right, the correction removes exactly the outcome model's bias. Either way the estimate is right. That is **double robustness**.

The same expression has a second benefit. Each row's term, minus the mean, is that row's **influence function** value: how much the estimate moves when the row is added. Its variance gives the standard error without a bootstrap. Because people appear in up to 12 trials, sum each person's values first, then compute the variance across people.

---

## 25.2 AIPW by hand (50 min)

```python
OUTCOME_FORMULA = ("kf24 ~ start + cr(egfr, df=4) + albuminuria + sglt2 + age10 + male + qc + nephrology_care"
                   " + heart_failure + copd + prior_stays + C(trial)")


def outcome_model(t, formula=OUTCOME_FORMULA):
    """Logistic outcome model; returns everyone's predicted risk if they start (q1) and if they do not (q0)."""
    m = smf.logit(formula, t).fit(disp=0, method="newton", maxiter=50)
    return np.asarray(m.predict(t.assign(start=1))), np.asarray(m.predict(t.assign(start=0)))


def cluster_se(phi, groups=None):
    """SE of a mean from its influence function values; groups=None treats every row as independent."""
    phi = np.asarray(phi, float)
    if groups is not None:
        phi = pd.Series(phi).groupby(np.asarray(groups)).sum().to_numpy()
    return float(np.sqrt((phi ** 2).sum()) / len(np.asarray(groups) if groups is not None else phi))


def aipw(y, a, e, q1, q0, groups=None, estimand="ate"):
    """Augmented IPW risks under start / no start, risk ratio with a 95% CI (delta method on the log scale)."""
    y, a, e, q1, q0 = (np.asarray(v, float) for v in (y, a, e, q1, q0))
    if estimand == "ate":
        p1 = q1 + a * (y - q1) / e
        p0 = q0 + (1 - a) * (y - q0) / (1 - e)
        r1, r0 = p1.mean(), p0.mean()
        phi1, phi0 = p1 - r1, p0 - r0
    else:                                                        # att: the starters' risks
        pa = a.mean()
        r1 = y[a == 1].mean()
        p0 = a * q0 + (1 - a) * e / (1 - e) * (y - q0)
        r0 = p0.sum() / a.sum()
        phi1, phi0 = a * (y - r1) / pa, (p0 - a * r0) / pa
    se = cluster_se(phi1 / r1 - phi0 / r0, groups)
    rr = r1 / r0
    return {"r1": r1, "r0": r0, "rr": rr, "lo": rr * np.exp(-1.96 * se), "hi": rr * np.exp(1.96 * se), "se_log": se}
```

The risk ratio's confidence interval uses the delta method on the log scale: the influence function of log(r1/r0) is φ1/r1 − φ0/r0. For the ATT, the starters' own risk is simply observed, and only the no-start risk is modelled and corrected, with the odds e/(1 − e) as weights.

```python
"""Day 25.2-25.3: AIPW and TMLE by hand, next to the two single-model estimators they combine."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.dr import aipw, outcome_model, tmle  # noqa: E402
from corridor.ps import fit_ps, weighted_risks, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
print(f"outcome model: mean predicted risk if everyone started {q1.mean():.4f}, if nobody did {q0.mean():.4f}")
print(f"propensity scores of starters: {e[t.start == 1].min():.4f} to {e[t.start == 1].max():.3f}\n")
r1, r0 = weighted_risks(t.kf24, t.start, weights(e, t.start, "ate"))
rows = [("outcome model only (g-formula)", q1.mean(), q0.mean(), None),
        ("propensity score only (IPW)", r1, r0, None)]
for label, f in (("AIPW", aipw), ("TMLE", tmle)):
    r = f(t.kf24, t.start, e, q1, q0, t.person_id)
    rows.append((label, r["r1"], r["r0"], f"{r['lo']:.2f}-{r['hi']:.2f}"))
print(f"{'ATE estimator':<32}{'risk if start':>14}{'if not':>9}{'ratio':>7}   95% CI")
for label, a, b, ci in rows:
    print(f"{label:<32}{a:>14.4f}{b:>9.4f}{a / b:>7.2f}   {ci or ''}")
r = tmle(t.kf24, t.start, e, q1, q0, t.person_id)
print(f"\nTMLE fluctuation: epsilon (start) {r['eps1']:.4f}, epsilon (no start) {r['eps0']:.4f}")
```

```text
outcome model: mean predicted risk if everyone started 0.0139, if nobody did 0.0173
propensity scores of starters: 0.0014 to 0.206

ATE estimator                    risk if start   if not  ratio   95% CI
outcome model only (g-formula)          0.0139   0.0173   0.80   
propensity score only (IPW)             0.0113   0.0173   0.65   
AIPW                                    0.0108   0.0173   0.62   0.44-0.89
TMLE                                    0.0108   0.0173   0.62   0.44-0.88

TMLE fluctuation: epsilon (start) -0.0058, epsilon (no start) 0.0004
```

The outcome model alone says 0.80, the propensity score alone 0.65, AIPW 0.62. When the two single-model estimates disagree this much, at least one model is wrong for this estimand, and the doubly robust estimate follows whichever correction is larger. Here, it follows the weights. Remember that starters' scores go down to 0.0014: a starter with that score stands in for about 700 people. The ATE is the estimand with the least support in the data, and its interval (0.44 to 0.89) says so.

---

## 25.3 TMLE: the targeting step (35 min)

**Targeted maximum likelihood estimation** (TMLE) reaches the same place by another road. Instead of adding a correction to the estimate, it corrects the outcome model itself: one extra logistic regression of Y on the "clever covariates" A/e and (1 − A)/(1 − e), with the original predictions as an offset. The fitted coefficients (ε) nudge q1 and q0 just enough that the correction term averages to zero, and then the plug-in average of the updated predictions is the estimate.

```python
def tmle(y, a, e, q1, q0, groups=None):
    """Targeted maximum likelihood (ATE): one logistic fluctuation of the outcome model along the 'clever
    covariates' a/e and (1-a)/(1-e), then plug in. Returns the same fields as aipw plus the two epsilons."""
    y, a, e, q1, q0 = (np.asarray(v, float) for v in (y, a, e, q1, q0))
    qa = np.where(a == 1, q1, q0)
    x = np.column_stack([a / e, (1 - a) / (1 - e)])
    eps = sm.GLM(y, x, family=sm.families.Binomial(), offset=logit(qa)).fit().params
    q1s, q0s = expit(logit(q1) + eps[0] / e), expit(logit(q0) + eps[1] / (1 - e))
    out = aipw(y, a, e, q1s, q0s, groups)                     # the correction terms now average to zero ...
    out.update(r1=q1s.mean(), r0=q0s.mean(), eps1=eps[0], eps0=eps[1])   # ... so plug-in = AIPW on q*
    return out
```

The output of 25.2 already shows TMLE: 0.62 (0.44 to 0.88), with tiny fluctuations (ε of −0.006 and 0.0004), because the outcome model was nearly unbiased on average. TMLE and AIPW have the same large-sample properties. TMLE's advantage shows when weights are extreme: its estimate is a mean of predicted probabilities, so it can never fall outside 0 to 1, while AIPW's corrections can push a risk below zero. Both are commonly paired with machine-learning outcome and treatment models ("super learner"); the logic is the same as here, with cross-fitting to stop the models overfitting the rows they correct.

---

## 25.4 Double robustness, demonstrated (45 min)

Part A simulates a world where every model can be exactly right: z affects both treatment and outcome through z², and the "wrong" models use z instead. Part B runs the same grid on the sequential trials, with "wrong" meaning eGFR is left out.

```python
"""Day 25.4: double robustness - right or wrong propensity score x right or wrong outcome model.

Part A is a simulation where every model can be exactly right, so the truth is known and nothing is
unmeasured. Part B repeats the grid on the sequential trials (ATT), with 'wrong' meaning eGFR left out.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402
from scipy.special import expit  # noqa: E402

from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import PS_FORMULA, fit_ps, weighted_risks, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

# Part A: z enters both treatment and outcome through z squared; the 'wrong' models use z only.
rng = np.random.default_rng(25)
n = 200_000
z = rng.normal(size=n)
a = rng.binomial(1, expit(-1.5 + 0.5 * z + 0.8 * z ** 2))
p1, p0 = expit(-2.5 + 0.9 * z ** 2 - 0.5), expit(-2.5 + 0.9 * z ** 2)
y = rng.binomial(1, np.where(a == 1, p1, p0))
s = pd.DataFrame({"y": y, "a": a, "z": z})
truth = p1.mean() / p0.mean()
PS = {"right": "a ~ z + I(z**2)", "wrong": "a ~ z"}
OM = {"right": "y ~ a + I(z**2)", "wrong": "y ~ a + z"}
print(f"Part A - simulation, n = {n:,}: true risk ratio (everyone) {truth:.3f}")
print(f"{'propensity score':<18}{'outcome model':<15}{'IPW':>7}{'g-formula':>11}{'AIPW':>7}")
for ps in PS:
    e = np.asarray(smf.logit(PS[ps], s).fit(disp=0).predict(s))
    for om in OM:
        m = smf.logit(OM[om], s).fit(disp=0)
        q1, q0 = np.asarray(m.predict(s.assign(a=1))), np.asarray(m.predict(s.assign(a=0)))
        r1, r0 = weighted_risks(s.y, s.a, weights(e, s.a, "ate"))
        print(f"{ps:<18}{om:<15}{r1 / r0:>7.3f}{q1.mean() / q0.mean():>11.3f}{aipw(s.y, s.a, e, q1, q0)['rr']:>7.3f}")

# Part B: the corridor's sequential trials, ATT (truth 0.77 from day24/truth_check.py).
t = load()
NO_EGFR = {"ps": PS_FORMULA.replace("cr(egfr, df=4) + ", ""), "om": OUTCOME_FORMULA.replace("cr(egfr, df=4) + ", "")}
print("\nPart B - sequential trials, effect in starters (ATT); 'wrong' = eGFR left out; truth 0.77")
print(f"{'propensity score':<18}{'outcome model':<15}{'IPW':>7}{'g-formula':>11}{'AIPW':>7}")
st = t.start == 1
for ps, pf in (("right", PS_FORMULA), ("wrong", NO_EGFR["ps"])):
    _, e = fit_ps(t, pf)
    for om, of in (("right", OUTCOME_FORMULA), ("wrong", NO_EGFR["om"])):
        q1, q0 = outcome_model(t, of)
        r1, r0 = weighted_risks(t.kf24, t.start, weights(e, t.start, "att"))
        r = aipw(t.kf24, t.start, e, q1, q0, estimand="att")
        print(f"{ps:<18}{om:<15}{r1 / r0:>7.2f}{q1[st].mean() / q0[st].mean():>11.2f}{r['rr']:>7.2f}")
```

```text
Part A - simulation, n = 200,000: true risk ratio (everyone) 0.740
propensity score  outcome model      IPW  g-formula   AIPW
right             right            0.741      0.748  0.747
right             wrong            0.741      1.826  0.741
wrong             right            1.969      0.748  0.748
wrong             wrong            1.969      1.826  1.944

Part B - sequential trials, effect in starters (ATT); 'wrong' = eGFR left out; truth 0.77
propensity score  outcome model      IPW  g-formula   AIPW
right             right             0.81       0.81   0.80
right             wrong             0.81       1.54   0.81
wrong             right             1.53       0.81   0.81
wrong             wrong             1.53       1.54   1.52
```

Read the rows of Part A. When the propensity score is right, IPW and AIPW are right (0.741 against 0.740) whatever the outcome model. When the outcome model is right, the g-formula and AIPW are right whatever the propensity score. AIPW fails only in the last row, when both are wrong. In Part B, leaving eGFR out of one model barely moves AIPW (0.80 or 0.81). Leaving it out of both gives 1.52, close to the crude comparison.

Two chances to be right is not a guarantee. Double robustness protects against **misspecified models of measured covariates**. It does nothing for an unmeasured confounder (frailty is in neither model), nothing for poor overlap, and nothing for a wrong estimand.

> **Why it matters at work:** doubly robust estimators are increasingly expected in RWE submissions, and TMLE with super learner is common in pharmacoepidemiology. Knowing that "doubly robust" does not mean "unconfounded" saves you from overclaiming in front of a reviewer who knows it too.
>
> **Where you'll meet this:** the `AIPW`, `tmle` and `tmle3` R packages; `DoubleML` and `econml` in Python; FDA- and EMA-funded RWE demonstration projects

---

## 25.5 Truth check and effect modification (35 min)

```python
"""Day 25 truth check: AIPW and TMLE against the generator's counterfactual risks - and whether the CIs cover them."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402

from corridor.dr import aipw, outcome_model, tmle  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
d = t.assign(trial=t.trial.astype(int)).merge(tr, on=["person_id", "trial"])
truth = {"ATE": d.kf24_start.mean() / d.kf24_no_start.mean(),
         "ATT": d.kf24_start[d.start == 1].mean() / d.kf24_no_start[d.start == 1].mean()}
res = {("ATE", "AIPW"): aipw(t.kf24, t.start, e, q1, q0, t.person_id),
       ("ATE", "TMLE"): tmle(t.kf24, t.start, e, q1, q0, t.person_id),
       ("ATT", "AIPW"): aipw(t.kf24, t.start, e, q1, q0, t.person_id, "att")}
print(f"{'estimand':<10}{'method':<8}{'estimate':>9}{'95% CI':>13}{'truth':>8}  covers?")
for (k, m), r in res.items():
    cov = "yes" if r["lo"] <= truth[k] <= r["hi"] else "NO"
    print(f"{k:<10}{m:<8}{r['rr']:>9.2f}{r['lo']:>7.2f}-{r['hi']:<5.2f}{truth[k]:>8.2f}  {cov}")
print(f"\nwidth of the CI on the log scale: ATE {2 * 1.96 * res[('ATE', 'AIPW')]['se_log']:.2f}, "
      f"ATT {2 * 1.96 * res[('ATT', 'AIPW')]['se_log']:.2f}")
```

```text
estimand  method   estimate       95% CI   truth  covers?
ATE       AIPW         0.62   0.44-0.89     0.73  yes
ATE       TMLE         0.62   0.44-0.88     0.73  yes
ATT       AIPW         0.80   0.60-1.06     0.77  yes

width of the CI on the log scale: ATE 0.70, ATT 0.57
```

Every interval covers its own truth. The ATT estimate (0.80 against 0.77) is the more precise of the two, and the ATE's interval is about 25% wider on the log scale, for the reasons of 25.2.

**Try it (20 min).** The outcome model has one coefficient for `start`, so it assumes Renavex lowers the odds of kidney failure by the same factor in everyone. Let the effect vary with eGFR, albuminuria and nephrology care. What happens to the g-formula and AIPW estimates of the ATE and the ATT?

<details><summary>Solution</summary>

```python
"""Day 25 try it: let the outcome model's start effect vary with eGFR, albuminuria and nephrology care."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
s = t.start == 1
INTERACT = OUTCOME_FORMULA.replace("start +", "start * (egfr10 + albuminuria + nephrology_care) +")
print(f"{'outcome model':<26}{'g-formula ATE':>14}{'AIPW ATE':>10}{'g-formula ATT':>15}{'AIPW ATT':>10}")
for label, f in (("one start coefficient", OUTCOME_FORMULA), ("start x 3 modifiers", INTERACT)):
    q1, q0 = outcome_model(t, f)
    print(f"{label:<26}{q1.mean() / q0.mean():>14.2f}{aipw(t.kf24, t.start, e, q1, q0)['rr']:>10.2f}"
          f"{q1[s].mean() / q0[s].mean():>15.2f}{aipw(t.kf24, t.start, e, q1, q0, estimand='att')['rr']:>10.2f}")
print("truths: ATE 0.73, ATT 0.77")
```

```text
outcome model              g-formula ATE  AIPW ATE  g-formula ATT  AIPW ATT
one start coefficient               0.80      0.62           0.81      0.80
start x 3 modifiers                 0.71      0.63           0.81      0.80
truths: ATE 0.73, ATT 0.77
```

The g-formula ATE moves from 0.80 to 0.71, close to the truth (0.73): with interactions, the model no longer forces the starters' effect onto the low-risk non-starters. AIPW barely moves (0.62 to 0.63), because its correction was already doing that work, and the ATT does not move, because starters need no extrapolation. A g-formula estimate that shifts when you add interactions is a sign that the estimand needs extrapolation.

</details>

---

## 25.6 A copied line (20 min)

**Bug of the day.** The AIPW code was written line by line: first the start term, then the no-start term, copied from the line above and edited. One edit was missed:

```python
"""Day 25 bug of the day: the no-start term copied from the start term, so it divides by e instead of 1 - e.

Part 2 checks a second suspect - an SE that ignores people appearing in up to 12 trials.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.dr import aipw, outcome_model  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
y, a = t.kf24.to_numpy(), t.start.to_numpy()
p1 = q1 + a * (y - q1) / e
bad0 = q0 + (1 - a) * (y - q0) / e                        # copied from the line above
good0 = q0 + (1 - a) * (y - q0) / (1 - e)
print(f"no-start risk, buggy: {bad0.mean():.4f}   fixed: {good0.mean():.4f}")
print(f"ratio, buggy: {p1.mean() / bad0.mean():.2f}   fixed: {p1.mean() / good0.mean():.2f}")
print(f"largest single contribution to the no-start mean, buggy: {np.abs(bad0).max():.1f}   fixed: {np.abs(good0).max():.2f}")
print("\nPart 2 - does clustering by person change the CI here?")
print(f"{t.person_id.nunique():,} people in {len(t):,} person-trials")
for label, g in (("rows treated as independent", None), ("summed within person first", t.person_id)):
    r = aipw(t.kf24, t.start, e, q1, q0, g, "att")
    print(f"  {label:<30} ATT {r['rr']:.2f}  95% CI {r['lo']:.2f}-{r['hi']:.2f}  SE(log) {r['se_log']:.4f}")
```

```text
no-start risk, buggy: 0.0933   fixed: 0.0173
ratio, buggy: 0.12   fixed: 0.62
largest single contribution to the no-start mean, buggy: 999.1   fixed: 1.12

Part 2 - does clustering by person change the CI here?
8,660 people in 88,890 person-trials
  rows treated as independent    ATT 0.80  95% CI 0.59-1.07  SE(log) 0.1502
  summed within person first     ATT 0.80  95% CI 0.60-1.06  SE(log) 0.1466
```

Dividing by e instead of 1 − e gives non-starters weights of up to 1,000 instead of about 1, and the no-start risk is 9.3% instead of 1.7%. The result (risk ratio 0.12) is implausible, but the code ran and nothing else warned. Two habits catch this: write the two terms as one function called with a and 1 − a, and **test the estimator on a simulation with a known answer** (`tests/test_days_24_26.py` does).

Part 2 checks a second suspect. Here, clustering by person barely changes the interval (0.59 to 1.07 against 0.60 to 1.06): few people contribute a kidney failure to several trials. Check, do not assume, and report the clustered version.

---

## 25.7 Mini-project: every estimate on one page (45 min)

The payer's question has now been answered ten ways. Put them on one page, each with its estimand and its truth, in `docs/m3_estimates.csv`:

```python
"""Day 25 mini-project: every Module 3 estimate of 'start Renavex vs not' on one page, with its estimand and truth."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.dr import aipw, outcome_model, tmle  # noqa: E402
from corridor.ps import fit_ps, match, weighted_risks, weights  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
s = t.start == 1
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
d = t.assign(trial=t.trial.astype(int), e=e).merge(tr, on=["person_id", "trial"])
truth = {"ATE": d.kf24_start.mean() / d.kf24_no_start.mean(),
         "ATT": d.kf24_start[d.start == 1].mean() / d.kf24_no_start[d.start == 1].mean(),
         "ATO": np.average(d.kf24_start, weights=d.e * (1 - d.e)) / np.average(d.kf24_no_start, weights=d.e * (1 - d.e)),
         "none": np.nan}
ti, ci = match(t, np.log(e / (1 - e)))


def ipw(kind):
    r1, r0 = weighted_risks(t.kf24, t.start, weights(e, t.start, kind))
    return r1 / r0


rows = [("Day 22", "crude (starters vs non-starters)", "none", t.kf24[s].mean() / t.kf24[~s].mean()),
        ("Day 22", "g-formula (outcome model)", "ATE", q1.mean() / q0.mean()),
        ("Day 22", "g-formula (outcome model)", "ATT", q1[s].mean() / q0[s].mean()),
        ("Day 24", "IPW, stabilized", "ATE", ipw("ate")),
        ("Day 24", "IPW (ATT weights)", "ATT", ipw("att")),
        ("Day 24", "1:1 matching, caliper 0.2", "ATT", t.loc[ti].kf24.mean() / t.loc[ci].kf24.mean()),
        ("Day 24", "overlap weights", "ATO", ipw("overlap")),
        ("Day 25", "AIPW", "ATE", aipw(t.kf24, t.start, e, q1, q0)["rr"]),
        ("Day 25", "AIPW", "ATT", aipw(t.kf24, t.start, e, q1, q0, estimand="att")["rr"]),
        ("Day 25", "TMLE", "ATE", tmle(t.kf24, t.start, e, q1, q0)["rr"])]
tab = pd.DataFrame(rows, columns=["day", "method", "estimand", "risk ratio"])
tab["truth"] = tab.estimand.map(truth)
tab[["risk ratio", "truth"]] = tab[["risk ratio", "truth"]].round(2)
tab.to_csv(os.path.join(ROOT, "docs", "m3_estimates.csv"), index=False)
print(tab.to_string(index=False))
```

```text
   day                           method estimand  risk ratio  truth
Day 22 crude (starters vs non-starters)     none        2.38    NaN
Day 22        g-formula (outcome model)      ATE        0.80   0.73
Day 22        g-formula (outcome model)      ATT        0.81   0.77
Day 24                  IPW, stabilized      ATE        0.65   0.73
Day 24                IPW (ATT weights)      ATT        0.81   0.77
Day 24        1:1 matching, caliper 0.2      ATT        0.86   0.77
Day 24                  overlap weights      ATO        0.80   0.73
Day 25                             AIPW      ATE        0.62   0.73
Day 25                             AIPW      ATT        0.80   0.77
Day 25                             TMLE      ATE        0.62   0.73
```

Read the table by column, not by row. Estimates of the same estimand agree with one another (ATT: 0.81, 0.81, 0.86, 0.80) and sit near their truth (0.77). The differences between rows are mostly differences between estimands, and between how much each leans on extrapolation. The crude 2.38 is the only number on the wrong side of 1. Write one paragraph for the payer: the estimand you recommend, its estimate with a confidence interval, and the one sentence they need about unmeasured frailty (Day 28 puts a number on it).

**Check it in R** by hand with two `glm()` fits:

```r
# Day 25: AIPW by hand in R with two glm() fits, CI from the influence function clustered by person.
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(splines) })
con <- dbConnect(duckdb(shared_home = FALSE))
t <- dbGetQuery(con, "SELECT * FROM read_parquet('m3/trials.parquet')")
dbDisconnect(con, shutdown = TRUE)
t$age10 <- (t$age - 70) / 10
x <- "ns(egfr, df = 4) + albuminuria + sglt2 + age10 + male + qc + nephrology_care + heart_failure + copd + prior_stays + factor(trial)"
e <- fitted(glm(as.formula(paste("start ~", x)), binomial, data = t))
om <- glm(as.formula(paste("kf24 ~ start +", x)), binomial, data = t)
q1 <- predict(om, transform(t, start = 1), type = "response")
q0 <- predict(om, transform(t, start = 0), type = "response")
a <- t$start; y <- t$kf24
p1 <- q1 + a * (y - q1) / e; p0 <- q0 + (1 - a) * (y - q0) / (1 - e)
r1 <- mean(p1); r0 <- mean(p0)
phi <- rowsum((p1 - r1) / r1 - (p0 - r0) / r0, t$person_id)
se <- sqrt(sum(phi^2)) / nrow(t)
cat(sprintf("AIPW ATE: %.4f vs %.4f, ratio %.2f (95%% CI %.2f-%.2f)\n", r1, r0, r1 / r0,
            r1 / r0 * exp(-1.96 * se), r1 / r0 * exp(1.96 * se)))
r0t <- sum(a * q0 + (1 - a) * e / (1 - e) * (y - q0)) / sum(a)
cat(sprintf("AIPW ATT: %.4f vs %.4f, ratio %.2f\n", mean(y[a == 1]), r0t, mean(y[a == 1]) / r0t))
```

```text
AIPW ATE: 0.0108 vs 0.0173, ratio 0.62 (95% CI 0.44-0.88)
AIPW ATT: 0.0403 vs 0.0506, ratio 0.80
```

### 25.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 25: AIPW and TMLE by hand, double robustness"
```

### Day 25 checklist

- [ ] I can write the AIPW estimator and say what each of its two terms does
- [ ] I compute standard errors from the influence function, summed within person
- [ ] I can describe TMLE's targeting step and when it beats AIPW
- [ ] I know double robustness protects against model misspecification, not unmeasured confounding or poor overlap
- [ ] I test every new estimator on a simulation with a known answer

## Bloc français (30 min)

**Thème : les estimateurs doublement robustes.**

> Un estimateur doublement robuste combine un modèle du résultat et un modèle du traitement. Il reste convergent si l'un des deux modèles est correctement spécifié. Il ne corrige pas pour autant les facteurs de confusion non mesurés. L'erreur type se calcule à partir de la fonction d'influence, en regroupant les observations par personne.

| Français | English |
|---|---|
| doublement robuste | doubly robust |
| le modèle du résultat | the outcome model |
| le modèle du traitement | the treatment model |
| correctement spécifié | correctly specified |
| mal spécifié | misspecified |
| la fonction d'influence | the influence function |
| l'erreur type | the standard error |
| convergent | consistent |
| l'estimation par maximum de vraisemblance ciblée | targeted maximum likelihood estimation |
| la covariable « astucieuse » | the clever covariate |
| la modification de l'effet | effect modification |
| l'extrapolation | extrapolation |

**Exercices**

1. Translate: "If either model is right, the estimate is consistent."
2. Translate: « Le terme de correction est une moyenne pondérée des erreurs du modèle du résultat. »
3. In three French sentences, explain what double robustness does not protect against.

<details><summary>Réponses</summary>

1. *Si l'un ou l'autre des modèles est correct, l'estimation est convergente.*
2. "The correction term is a weighted average of the outcome model's errors."
3. Example: *La double robustesse ne protège pas contre les facteurs de confusion non mesurés, comme la fragilité. Elle ne règle pas non plus un manque de chevauchement entre les groupes. Enfin, elle ne choisit pas l'estimande à notre place.*

</details>

---

# DAY 26 — Sustained Strategies: Censoring Weights and Marginal Structural Models

Days 22 to 25 compared starting Renavex in a given month with not starting, and then let routine care take over: an intention-to-treat question. The payer's model needs something else: the risk if patients **stay** on Renavex for three years, and the risk if they **never** take it. Following a strategy over time brings a new problem. eGFR drives the decision to start, and Renavex slows the fall in eGFR: eGFR is a confounder *and* on the causal path. Ordinary adjustment cannot handle that. Today you learn the three g-methods that can: inverse probability weighting of censoring, marginal structural models, and the g-formula.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 26.1 Treatment–confounder feedback |
| 0:40 – 1:25 | 26.2 'Never': censor and re-weight |
| 1:25 – 1:40 | Break |
| 1:40 – 2:00 | 26.3 Censoring without weights |
| 2:00 – 2:55 | 26.4 A marginal structural model for 'always' vs 'never' |
| 2:55 – 3:10 | Break |
| 3:10 – 3:35 | 26.5 The g-formula, the third g-method |
| 3:35 – 4:05 | 26.6 Truth check and weight truncation |
| 4:05 – 4:50 | 26.7 Mini-project: risk curves for the HTA model |
| 4:50 – 5:00 | 26.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 26.1 Treatment–confounder feedback (40 min)

Take two months. A0 is Renavex in month 0. L1 is "eGFR fell below 30 by month 1": A0 makes it less likely, and it makes A1 (Renavex in month 1) more likely. Y is eGFR lost by month 2. An unmeasured kidney "fragility" U raises both L1 and Y.

- Leave L1 out of a regression, and A1's effect is confounded by L1.
- Put L1 in, and you block the part of A0's effect that goes through L1, and you condition on a collider (L1 is caused by both A0 and U), which opens a path from A0 to Y through U.

No regression model gets "always" vs "never" right. The g-methods do:

```python
"""Day 26.1 and 26.5: treatment-confounder feedback in two months, and three ways to handle it.

A0 = Renavex in month 0; L1 = eGFR fell below 30 by month 1 (A0 makes that less likely, and it makes
A1 more likely); A1 = Renavex in month 1; Y = eGFR lost by month 2. U (unmeasured kidney 'fragility')
raises both L1 and Y. Target: mean Y under 'always' (A0 = A1 = 1) minus under 'never'.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402
from scipy.special import expit  # noqa: E402

rng = np.random.default_rng(26)
n = 400_000


def world(a0=None, a1=None):
    u = rng.normal(size=n)
    A0 = rng.binomial(1, 0.3, n) if a0 is None else np.full(n, a0)
    L1 = rng.binomial(1, expit(-1 + 1.2 * u - 0.8 * A0))
    A1 = rng.binomial(1, expit(-1.5 + 2.0 * L1 + 1.5 * A0)) if a1 is None else np.full(n, a1)
    Y = 3 + 2.0 * u + 1.5 * L1 - 1.0 * A0 - 1.0 * A1 + rng.normal(size=n)
    return pd.DataFrame({"A0": A0, "L1": L1, "A1": A1, "Y": Y})


truth = world(1, 1).Y.mean() - world(0, 0).Y.mean()
d = world()
print(f"true effect, always vs never: {truth:.2f} (A0's own -1.0, A1's -1.0, and A0's benefit through L1)\n")
# 1. ordinary regression, with and without the time-varying confounder
for label, f in (("regression on A0 + A1", "Y ~ A0 + A1"), ("regression on A0 + A1 + L1", "Y ~ A0 + A1 + L1")):
    b = smf.ols(f, d).fit().params
    print(f"{label:<34}{b.A0 + b.A1:>7.2f}")
# 2. IPW for the MSM  E[Y(a0, a1)] = b0 + b1 a0 + b2 a1
p0 = smf.logit("A0 ~ 1", d).fit(disp=0).predict(d)
p1 = smf.logit("A1 ~ L1 * A0", d).fit(disp=0).predict(d)
w = 1 / np.where(d.A0 == 1, p0, 1 - p0) / np.where(d.A1 == 1, p1, 1 - p1)
b = smf.wls("Y ~ A0 + A1", d, weights=w).fit().params
print(f"{'IPW marginal structural model':<34}{b.A0 + b.A1:>7.2f}")
# 3. parametric g-formula: model L1 given A0, Y given everything, then simulate the strategies
lm = smf.logit("L1 ~ A0", d).fit(disp=0)
ym = smf.ols("Y ~ A0 + L1 + A1", d).fit()


def g(a):
    pl = lm.predict(pd.DataFrame({"A0": [a]}))[0]                 # P(L1 = 1) if A0 = a
    y = lambda l1: ym.predict(pd.DataFrame({"A0": [a], "L1": [l1], "A1": [a]}))[0]  # noqa: E731
    return pl * y(1) + (1 - pl) * y(0)


print(f"{'parametric g-formula':<34}{g(1) - g(0):>7.2f}")
```

```text
true effect, always vs never: -2.17 (A0's own -1.0, A1's -1.0, and A0's benefit through L1)

regression on A0 + A1               -1.21
regression on A0 + A1 + L1          -1.76
IPW marginal structural model       -2.16
parametric g-formula                -2.17
```

Both regressions are wrong, in different directions from the truth (−2.17). Inverse probability weighting models the treatment decisions, A0 and then A1 given L1, and re-weights so that treatment no longer depends on L1. It never conditions on L1 in the outcome model, so it neither blocks the effect nor opens the collider. The g-formula (26.5) models L1 instead and simulates it. Both recover the truth.

The same structure is in the Corridor data: eGFR falls, doctors start Renavex, Renavex slows the fall. Day 23's time-varying Cox model, adjusted for the latest eGFR, gave a hazard ratio of 0.80. That is a conditional, "direct" effect, not the effect of a strategy.

---

## 26.2 'Never': censor and re-weight (45 min)

Start with the simplest strategy: never take Renavex. The generator's version of "never" also holds the SGLT2 inhibitor at its 2025 status, so following "never" means starting neither drug. A strategy must say what happens to co-treatments, or the truth and the estimate answer different questions.

People follow "never" until they start one of the two drugs. At that month, **censor** them: their later follow-up no longer tells us about "never". The people who remain are those who did not start, and they are not a random subset. Give each remaining person-month a weight of 1 / P(still following "never" up to now | history): the **inverse probability of censoring weight** (IPCW). People who look like those who started (low eGFR, albuminuria) count for more, standing in for those censored.

Build the person-months first: people not on Renavex in 2025, with SGLT2 status, the previous month's treatment, and years on Renavex so far (`m3/msm_months.parquet`, person-level, never leaves the secure environment):

```python
def prepare(con):
    """Person-months of non-prevalent users with current SGLT2 status, lagged treatment and filled eGFR."""
    import duckdb
    base = baseline(con)
    pm = duckdb.sql(f"SELECT * FROM read_parquet('{PERSON_MONTHS}')").df()
    b = base[base.renavex_2025 == 0][["person_id", "new_sglt2_date"]]
    pm = pm.merge(b, on="person_id")
    pm["month12"] = pm.month / 12
    pm["egfr_now10"] = pm.egfr_now10.fillna(pm.egfr10)
    pm["on_sglt2"] = ((pm.sglt2_2025 == 1) | (pm.new_sglt2_date < pm.m_start)).astype(int)
    g = pm.groupby("person_id")
    pm["prev_on"] = g.on_renavex.shift(1).fillna(0)
    pm["prev_sglt2"] = g.on_sglt2.shift(1).fillna(pm.sglt2_2025)
    pm["cum_on"] = pm.groupby("person_id").prev_on.cumsum() / 12                # years on Renavex before this month
    dev = ((pm.started == 1) | (pm.on_sglt2 != pm.sglt2_2025)).astype(int)    # left 'never' this month
    pm["deviates"] = dev
    pm["dev_before"] = dev.groupby(pm.person_id).cumsum() - dev                   # deviations in earlier months
    return pm.sort_values(["person_id", "month"]).reset_index(drop=True)
```

```text
297,617 person-months for 9,018 people (m3/msm_months.parquet)
on Renavex 18.4% of months; on an SGLT2 inhibitor 38.3%; 411 kidney failures, 1085 deaths
```

The risk is a cumulative incidence with death as a competing event: in each month, the weighted hazards of kidney failure and of death, then the probability of reaching the month free of both times the hazard of kidney failure.

```python
def cumulative_incidence(d, w=None, curve=False):
    """Kidney failure risk by month 36 from (weighted) monthly hazards, with death as a competing event
    (curve=True: the whole curve, by month)."""
    w = np.ones(len(d)) if w is None else np.asarray(w)
    g = pd.DataFrame({"month": d.month, "w": w, "kf": w * d.kf, "death": w * d.death * (1 - d.kf)})
    g = g.groupby("month").sum()
    h_kf, h_d = g.kf / g.w, g.death / g.w
    surv = (1 - h_kf - h_d).cumprod().shift(1, fill_value=1.0)
    cif = (surv * h_kf).cumsum()
    return cif if curve else float(cif.iloc[-1])


def ipcw_never(pm, time_varying=True):
    """Censor each person when they leave 'never'; weight the rest by 1 / P(still adherent | history)."""
    risk = pm[pm.dev_before == 0].copy()                        # rows at risk of deviating (incl. the month they do)
    x = ADJUST + (" + cr(egfr_now10, df=4)" if time_varying else "")
    m = smf.logit(f"deviates ~ {x} + {MONTH}", risk).fit(disp=0, method="newton", maxiter=50)
    risk["p_stay"] = 1 - np.asarray(m.predict(risk))
    adh = risk[risk.deviates == 0].copy()
    adh["w"] = 1 / adh.groupby("person_id").p_stay.cumprod()
    return adh, m
```

```python
"""Day 26.2: the 'never' strategy by cloning-free censoring - censor people when they deviate, then
re-weight the people who stay by 1 / P(still following 'never' | their history)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.msm import cumulative_incidence, ipcw_never, prepare  # noqa: E402

pm = prepare(warehouse())
risk = pm[pm.dev_before == 0]
print(f"{pm.person_id.nunique():,} people not on Renavex in 2025; {int(risk.deviates.sum()):,} leave 'never' "
      f"(start Renavex or a new SGLT2 inhibitor) within 36 months")
for label, tv in (("baseline covariates only", False), ("+ latest eGFR each month", True)):
    adh, m = ipcw_never(pm, tv)
    w = adh.w
    print(f"\ncensoring model with {label}:")
    print(f"  weights: mean {w.mean():.2f}, 99th percentile {w.quantile(0.99):.1f}, largest {w.max():.0f}")
    print(f"  36-month kidney failure risk under 'never': {cumulative_incidence(adh, w):.4f}")
```

```text
9,018 people not on Renavex in 2025; 3,588 leave 'never' (start Renavex or a new SGLT2 inhibitor) within 36 months

censoring model with baseline covariates only:
  weights: mean 1.30, 99th percentile 3.7, largest 278
  36-month kidney failure risk under 'never': 0.0553

censoring model with + latest eGFR each month:
  weights: mean 1.30, 99th percentile 3.8, largest 90
  36-month kidney failure risk under 'never': 0.0562
```

3,588 of 9,018 people leave "never" within three years. With the censoring model updated monthly with the latest eGFR, the 36-month risk under "never" is 5.6%. The censoring model with baseline covariates only gives a similar answer (5.5%) with weights up to 278, against 90: over three years, baseline eGFR already predicts most of who starts. The latest eGFR matters more when kidney function changes faster than here, or when follow-up is longer.

---

## 26.3 Censoring without weights (20 min)

**Bug of the day.** A "per-protocol" analysis that censors people when they deviate and stops there:

```python
"""Day 26 bug of the day: 'per-protocol' = drop people's follow-up when they start treatment, and stop there."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.msm import cumulative_incidence, ipcw_never, prepare  # noqa: E402

pm = prepare(warehouse())
adh, _ = ipcw_never(pm)
first = pm[pm.dev_before == 0]
who = first.groupby("person_id").agg(left=("deviates", "max"), egfr10=("egfr10", "first"))
print("people who leave 'never' vs those who stay: mean baseline eGFR "
      f"{45 - 10 * who.egfr10[who.left == 1].mean():.1f} vs {45 - 10 * who.egfr10[who.left == 0].mean():.1f}")
print(f"risk under 'never', censored, unweighted : {cumulative_incidence(adh):.4f}")
print(f"risk under 'never', censored, IPCW       : {cumulative_incidence(adh, adh.w):.4f}")
print(f"risk in routine care, nobody censored   : {cumulative_incidence(pm):.4f}")
```

```text
people who leave 'never' vs those who stay: mean baseline eGFR 37.8 vs 47.7
risk under 'never', censored, unweighted : 0.0279
risk under 'never', censored, IPCW       : 0.0562
risk in routine care, nobody censored   : 0.0456
```

People who leave "never" start with eGFR 38; those who stay, 48. Censoring them without weights leaves the healthiest people in the "never" arm, and the risk under "never" comes out at 2.8%, half the weighted 5.6%, and lower even than the 4.6% of routine care, in which 40% of people started one of the two drugs. Censoring that depends on prognosis is **informative**. Censoring is only half of a per-protocol analysis; the weights are the other half.

> **Why it matters at work:** per-protocol and "on-treatment" analyses are routinely requested by HTA reviewers, and the unweighted version is the most common way they are done wrong. If a submission reports a per-protocol effect, the first question is how deviations were handled.
>
> **Where you'll meet this:** per-protocol analyses of pragmatic trials; switching adjustment in oncology HTA (IPCW is one of the methods NICE's Decision Support Unit describes for treatment switching); dialysis and transplant registries

---

## 26.4 A marginal structural model for 'always' vs 'never' (55 min)

"Always Renavex" is harder to emulate by censoring, because hardly anyone starts in month 0 and stays on for three years. A **marginal structural model** (MSM) borrows strength across patterns of use instead. It models the hazard of kidney failure as a function of treatment history, fitted on all person-months, re-weighted so that treatment no longer depends on eGFR.

The **stabilized weights** are, month by month, the probability of the treatment the person actually received given baseline covariates (numerator) over the same probability given baseline covariates *and* the latest eGFR (denominator), multiplied over the months so far. Three models give these probabilities: starting Renavex, staying on it, and starting an SGLT2 inhibitor.

```python
def treatment_weights(pm):
    """Stabilized weights for current Renavex (start and stay-on models) and current SGLT2 (start model):
    numerators use baseline covariates and month, denominators add the latest eGFR. Months with
    deterministic treatment (already on an SGLT2 inhibitor, which nobody stops) contribute 1."""
    d = pm.copy()
    sw = np.ones(len(d))
    models = (("on_renavex", "prev_on == 0"), ("on_renavex", "prev_on == 1"), ("on_sglt2", "prev_sglt2 == 0"))
    for exposure, rows in models:                   # start Renavex, stay on Renavex, start an SGLT2 inhibitor
        sub = d.query(rows)
        x = ADJUST.replace(" + sglt2_2025", "") if exposure == "on_sglt2" else ADJUST   # constant in these rows
        for extra, sign in (("", 1), (" + cr(egfr_now10, df=4)", -1)):
            m = smf.logit(f"{exposure} ~ {x}{extra} + {MONTH}", sub).fit(disp=0, method="newton", maxiter=50)
            p = np.asarray(m.predict(sub))
            lik = np.where(sub[exposure] == 1, p, 1 - p)
            r = pd.Series(1.0, index=d.index)
            r[sub.index] = lik
            sw = sw * r.to_numpy() ** sign
    d["sw"] = pd.Series(sw).groupby(d.person_id.to_numpy()).cumprod().to_numpy()
    return d
```

Then weighted pooled logistic models for kidney failure and death, and a prediction for everyone under "always" and "never":

```python
def msm_risks(d, weight="sw", extra="", dose=True):
    """Weighted pooled logistic models for kidney failure and death given treatment (current Renavex, and
    with dose=True also years on Renavex so far), month and baseline covariates; then everyone's risk with
    Renavex always on vs never (SGLT2 held at its 2025 status), averaged.
    Returns {"always": risk by month 36, "never": ..., "curves": DataFrame by month, "kf_model": fit}."""
    w = np.ones(len(d)) if weight is None else d[weight].to_numpy()
    f = f"~ on_renavex{' + cum_on' if dose else ''} + on_sglt2 + {ADJUST}{extra} + {MONTH}"
    fits = {y: sm.GLM.from_formula(f"{y} {f}", d, family=sm.families.Binomial(), freq_weights=w).fit()
            for y in ("kf", "death")}
    people = d[d.month == 0].copy()
    curves = {}
    for name, on in (("always", 1), ("never", 0)):
        surv, risk, curve = np.ones(len(people)), np.zeros(len(people)), []
        for month in range(36):
            g = people.assign(on_renavex=on, cum_on=on * month / 12, on_sglt2=people.sglt2_2025, month12=month / 12)
            hk, hd = np.asarray(fits["kf"].predict(g)), np.asarray(fits["death"].predict(g))
            risk += surv * hk
            surv *= 1 - hk - hd * (1 - hk)
            curve.append(risk.mean())
        curves[name] = curve
    c = pd.DataFrame(curves).rename_axis("month")
    return {"always": float(c.always.iloc[-1]), "never": float(c.never.iloc[-1]), "curves": c, "kf_model": fits["kf"]}
```

```python
"""Day 26.3-26.4: a marginal structural model for 'always Renavex' vs 'never', fitted with stabilized IPTW."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.msm import msm_risks, prepare, treatment_weights  # noqa: E402

d = treatment_weights(prepare(warehouse()))
print(f"stabilized weights: mean {d.sw.mean():.3f}, 1st-99th percentile {d.sw.quantile(0.01):.2f}-{d.sw.quantile(0.99):.2f}, "
      f"largest {d.sw.max():.1f}")
print(f"\n{'model for the monthly hazard':<52}{'always':>8}{'never':>8}{'ratio':>7}")
rows = (("current Renavex, unweighted", None, "", False),
        ("current Renavex, + latest eGFR (conditional)", None, " + egfr_now10", False),
        ("current Renavex, weighted (MSM)", "sw", "", False),
        ("current + years on Renavex, unweighted", None, "", True),
        ("current + years on Renavex, weighted (MSM)", "sw", "", True))
for label, w, extra, dose in rows:
    r = msm_risks(d, w, extra, dose)
    print(f"{label:<52}{r['always']:>8.4f}{r['never']:>8.4f}{r['always'] / r['never']:>7.2f}")
```

```text
stabilized weights: mean 1.001, 1st-99th percentile 0.60-1.53, largest 5.9

model for the monthly hazard                          always   never  ratio
current Renavex, unweighted                           0.0409  0.0479   0.85
current Renavex, + latest eGFR (conditional)          0.0326  0.0392   0.83
current Renavex, weighted (MSM)                       0.0387  0.0513   0.76
current + years on Renavex, unweighted                0.0351  0.0500   0.70
current + years on Renavex, weighted (MSM)            0.0318  0.0543   0.59
```

Stabilized weights are well behaved (mean 1.00, largest 5.9). Read the five rows in pairs.

- **Weighting matters.** With current Renavex only, weighting moves the ratio from 0.85 to 0.76. Adjusting for the latest eGFR instead, the conventional approach, gives 0.83: it blocks the benefit that comes through slower eGFR decline.
- **The MSM must describe how the drug works.** Renavex lowers the hazard while taken *and* slows the decline in eGFR, so its benefit grows with time on it. A model with only "on Renavex this month" cannot express that. With years on Renavex added, the weighted MSM gives 3.2% vs 5.4%, a ratio of 0.59.

An MSM is only as good as its dose–response assumption. Before fitting it, ask how the treatment could act: immediately, cumulatively, with a lag, or with a lasting effect after stopping.

**Check it in R** (weights from `glm()`, then a weighted pooled logistic model; `ns()` and `cr()` splines differ slightly, so R gives 0.58):

```r
# Day 26: the stabilized-weight MSM by hand in R - glm() for the weights and for the weighted pooled logistic.
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(splines) })
con <- dbConnect(duckdb(shared_home = FALSE))
pm <- dbGetQuery(con, "SELECT * FROM read_parquet('m3/msm_months.parquet') ORDER BY person_id, month")
dbDisconnect(con, shutdown = TRUE)
# prev_on, prev_sglt2 and cum_on are rebuilt here as a check on the Python lags
lag1 <- function(x, fill) { y <- ave(x, pm$person_id, FUN = function(v) c(NA, head(v, -1))); ifelse(is.na(y), fill, y) }
pm$prev_on <- lag1(pm$on_renavex, 0); pm$prev_sglt2 <- lag1(pm$on_sglt2, pm$sglt2_2025)
pm$cum_on <- ave(pm$prev_on, pm$person_id, FUN = cumsum) / 12
adj <- "egfr10 + albuminuria + sglt2_2025 + age10 + male + qc + nephrology_care + heart_failure + copd + prior_stays"
mon <- "month12 + I(month12^2)"
lik <- rep(1, nrow(pm))
for (m in list(c("on_renavex", "prev_on == 0"), c("on_renavex", "prev_on == 1"), c("on_sglt2", "prev_sglt2 == 0"))) {
  rows <- with(pm, eval(parse(text = m[2])))
  x <- if (m[1] == "on_sglt2") sub(" \\+ sglt2_2025", "", adj) else adj
  num <- fitted(glm(as.formula(paste(m[1], "~", x, "+", mon)), binomial, data = pm[rows, ]))
  den <- fitted(glm(as.formula(paste(m[1], "~", x, "+ ns(egfr_now10, df = 4) +", mon)), binomial, data = pm[rows, ]))
  a <- pm[[m[1]]][rows]
  lik[rows] <- lik[rows] * ifelse(a == 1, num / den, (1 - num) / (1 - den))
}
pm$sw <- ave(lik, pm$person_id, FUN = cumprod)
cat(sprintf("stabilized weights: mean %.3f, largest %.1f\n", mean(pm$sw), max(pm$sw)))
f <- paste("~ on_renavex + cum_on + on_sglt2 +", adj, "+", mon)
fk <- suppressWarnings(glm(as.formula(paste("kf", f)), binomial, data = pm, weights = sw))
fd <- suppressWarnings(glm(as.formula(paste("death", f)), binomial, data = pm, weights = sw))
p0 <- pm[pm$month == 0, ]
risk <- sapply(c(always = 1, never = 0), function(on) {
  s <- rep(1, nrow(p0)); r <- rep(0, nrow(p0))
  for (mo in 0:35) {
    g <- transform(p0, on_renavex = on, cum_on = on * mo / 12, on_sglt2 = sglt2_2025, month12 = mo / 12)
    hk <- predict(fk, g, type = "response"); hd <- predict(fd, g, type = "response")
    r <- r + s * hk; s <- s * (1 - hk - hd * (1 - hk))
  }
  mean(r)
})
cat(sprintf("MSM: always %.4f, never %.4f, ratio %.2f\n", risk["always"], risk["never"], risk["always"] / risk["never"]))
```

```text
stabilized weights: mean 1.001, largest 5.9
MSM: always 0.0316, never 0.0543, ratio 0.58
```

---

## 26.5 The g-formula, the third g-method (25 min)

IPW models the treatment decisions. The **parametric g-formula** models everything else instead: eGFR next month given history and treatment, kidney failure and death given history and treatment. It then simulates each person's 36 months under "always" and "never", drawing each month's eGFR from its model and setting treatment by the strategy. In 26.1 it is two lines: P(L1 | A0) and E[Y | A0, L1, A1], combined by hand, and it recovered the truth exactly as IPW did.

| | IPW / MSM | Parametric g-formula |
|---|---|---|
| Models | treatment (and censoring) | time-varying confounders and outcome |
| Fails when | treatment models are wrong, or weights are extreme (poor positivity) | any confounder or outcome model is wrong (errors compound over months) |
| Handles complex strategies ("start when eGFR < 30") | with cloning and censoring | naturally: simulate the rule |
| Precision | lower | higher |

For the corridor, a g-formula would need a model of eGFR's monthly change, irregular lab timing included: a week's work, and many assumptions. That is why the MSM is the usual choice for a static strategy, and the g-formula for dynamic ones. When both are feasible, run both: agreement is reassuring because their assumptions are different. R's `gfoRmula` package implements it.

---

## 26.6 Truth check and weight truncation (30 min)

The generator ran every person's 36 months under each static strategy with the same random numbers. Average them over the same 9,018 people:

```python
"""Day 26 truth check: 36-month kidney failure risks under 'never' and 'always Renavex' vs the generator."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.msm import cumulative_incidence, ipcw_never, msm_risks, prepare, treatment_weights, truth  # noqa: E402

pm = prepare(warehouse())
tr = truth(pm)
adh, _ = ipcw_never(pm)
d = treatment_weights(pm)
cur, dose = msm_risks(d, dose=False), msm_risks(d)
print(f"{'method':<40}{'never':>8}{'always':>8}{'ratio':>7}")
print(f"{'censor at deviation, unweighted':<40}{cumulative_incidence(adh):>8.4f}")
print(f"{'IPCW (latest eGFR)':<40}{cumulative_incidence(adh, adh.w):>8.4f}")
print(f"{'MSM, current Renavex':<40}{cur['never']:>8.4f}{cur['always']:>8.4f}{cur['always'] / cur['never']:>7.2f}")
print(f"{'MSM, current + years on Renavex':<40}{dose['never']:>8.4f}{dose['always']:>8.4f}{dose['always'] / dose['never']:>7.2f}")
print(f"{'truth (generator, same people)':<40}{tr['never']:>8.4f}{tr['renavex']:>8.4f}{tr['renavex'] / tr['never']:>7.2f}")
print("\nfor comparison - Day 23 time-varying Cox, adjusted for latest eGFR: HR 0.80; generator's direct effect on the hazard: 0.75")
```

```text
method                                     never  always  ratio
censor at deviation, unweighted           0.0279
IPCW (latest eGFR)                        0.0562
MSM, current Renavex                      0.0513  0.0387   0.76
MSM, current + years on Renavex           0.0543  0.0318   0.59
truth (generator, same people)            0.0570  0.0334   0.59

for comparison - Day 23 time-varying Cox, adjusted for latest eGFR: HR 0.80; generator's direct effect on the hazard: 0.75
```

The IPCW risk under "never" (5.6%) and the dose-aware MSM (5.4% vs 3.2%, ratio 0.59) match the truth (5.7% vs 3.3%, 0.59). The 0.59 is the number an economic model needs: the effect of three years on the drug, including its effect through slower decline. Day 23's 0.80 and the generator's direct effect of 0.75 are smaller effects of a different kind.

**Try it (15 min).** Truncate the stabilized weights at the 0.1st/99.9th, 1st/99th and 5th/95th percentiles. How much do the risks move?

<details><summary>Solution</summary>

```python
"""Day 26 try it: truncate the stabilized weights - how much do the MSM's risks move?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.msm import msm_risks, prepare, treatment_weights  # noqa: E402

d = treatment_weights(prepare(warehouse()))
print(f"{'truncation':<22}{'largest weight':>15}{'always':>8}{'never':>8}{'ratio':>7}")
for label, q in (("none", None), ("0.1st-99.9th pct", 0.001), ("1st-99th pct", 0.01), ("5th-95th pct", 0.05)):
    d["swt"] = d.sw if q is None else d.sw.clip(d.sw.quantile(q), d.sw.quantile(1 - q))
    r = msm_risks(d, "swt")
    print(f"{label:<22}{d.swt.max():>15.2f}{r['always']:>8.4f}{r['never']:>8.4f}{r['always'] / r['never']:>7.2f}")
print("(truth: 0.0334 vs 0.0570, ratio 0.59)")
```

```text
truncation             largest weight  always   never  ratio
none                             5.87  0.0318  0.0543   0.59
0.1st-99.9th pct                 2.10  0.0320  0.0541   0.59
1st-99th pct                     1.53  0.0322  0.0536   0.60
5th-95th pct                     1.20  0.0330  0.0527   0.63
(truth: 0.0334 vs 0.0570, ratio 0.59)
```

Mild truncation changes nothing, and 5%/95% starts to pull the ratio towards the null (0.63): truncation trades bias for variance, and heavy truncation brings back some of the confounding the weights removed. With weights this well behaved, report the untruncated estimate and the 1%/99% one as a sensitivity analysis.

</details>

---

## 26.7 Mini-project: risk curves for the HTA model (45 min)

Plot the 36-month cumulative incidence under each strategy, with the unweighted per-protocol curve for contrast and the truth at 36 months, and save it to `figures/day26_strategy_curves.png`:

```python
"""Day 26 mini-project: the figure for the HTA submission - kidney failure risk over 36 months under
'never' (IPCW) and under 'always' vs 'never' (MSM), with the generator's truth at 36 months."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT, warehouse  # noqa: E402
from corridor.msm import cumulative_incidence, ipcw_never, msm_risks, prepare, treatment_weights, truth  # noqa: E402

pm = prepare(warehouse())
tr = truth(pm)
adh, _ = ipcw_never(pm)
ipcw = cumulative_incidence(adh, adh.w, curve=True)
naive = cumulative_incidence(adh, curve=True)
msm = msm_risks(treatment_weights(pm))["curves"]
fig, ax = plt.subplots(figsize=(7.5, 4.6))
ax.plot(msm.index + 1, 100 * msm.never, color="#e5484d", lw=2.2, label="never Renavex (MSM)")
ax.plot(msm.index + 1, 100 * msm.always, color="#3ecf8e", lw=2.2, label="always Renavex (MSM)")
ax.plot(ipcw.index + 1, 100 * ipcw, color="#e5484d", lw=1.4, ls="--", label="never Renavex (IPCW)")
ax.plot(naive.index + 1, 100 * naive, color="#8b8d98", lw=1.2, ls=":", label="never, censored without weights")
ax.scatter([36, 36], [100 * tr["never"], 100 * tr["renavex"]], color="black", zorder=5, s=28, label="truth at 36 months")
ax.set_xlabel("months from 1 January 2026")
ax.set_ylabel("kidney failure, cumulative %")
ax.set_xlim(0, 37)
ax.spines[["top", "right"]].set_visible(False)
ax.legend(frameon=False, fontsize=9, loc="upper left")
fig.tight_layout()
out = os.path.join(ROOT, "figures", "day26_strategy_curves.png")
fig.savefig(out, dpi=150)
print(f"wrote figures/day26_strategy_curves.png")
for m in (12, 24, 36):
    print(f"month {m}: never (MSM) {msm.never.iloc[m - 1]:.4f}, always (MSM) {msm.always.iloc[m - 1]:.4f}, never (IPCW) {ipcw.iloc[m - 1]:.4f}")
```

```text
wrote figures/day26_strategy_curves.png
month 12: never (MSM) 0.0157, always (MSM) 0.0126, never (IPCW) 0.0146
month 24: never (MSM) 0.0322, always (MSM) 0.0221, never (IPCW) 0.0324
month 36: never (MSM) 0.0543, always (MSM) 0.0318, never (IPCW) 0.0562
```

![Kidney failure risk under 'always' and 'never'](figures/day26_strategy_curves.png)

The curves separate slowly at first and then faster, the cumulative effect of 26.4. This is the shape Module 5's Markov model needs: transition probabilities to kidney failure that depend on time on treatment, not one hazard ratio. Write two sentences under the figure for a modeller: what each curve assumes, and why the unweighted per-protocol curve must not be used.

### 26.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 26: IPCW, stabilized weights and a marginal structural model"
```

### Day 26 checklist

- [ ] I can recognize treatment–confounder feedback and say why regression fails with it
- [ ] I define strategies completely, co-treatments included
- [ ] I never censor at deviation without censoring weights
- [ ] I fit an MSM with stabilized weights and a dose–response that matches how the drug works
- [ ] I can compare IPW and the parametric g-formula and say when I would use each

## Bloc français (30 min)

**Thème : les stratégies de traitement soutenues.**

> Pour estimer le risque si les patients prennent toujours le Renavex, on suit une stratégie dans le temps. Le DFGe influence la décision de traitement, et le traitement ralentit la baisse du DFGe : c'est une rétroaction. Une régression ordinaire ne peut pas tenir compte de cette rétroaction. Les modèles structurels marginaux, pondérés par l'inverse de la probabilité de traitement, le peuvent.

| Français | English |
|---|---|
| la stratégie soutenue | the sustained strategy |
| la rétroaction traitement-confusion | treatment–confounder feedback |
| le facteur de confusion variant dans le temps | the time-varying confounder |
| la censure informative | informative censoring |
| la pondération par l'inverse de la probabilité de censure | inverse probability of censoring weighting |
| le poids stabilisé | the stabilized weight |
| le modèle structurel marginal | the marginal structural model |
| la troncature des poids | weight truncation |
| l'incidence cumulée | the cumulative incidence |
| le risque concurrent | the competing risk |
| la durée d'exposition | the duration of exposure |
| la formule g paramétrique | the parametric g-formula |

**Exercices**

1. Translate: "Censoring people when they start treatment, without weights, leaves the healthiest people in the 'never' arm."
2. Translate: « Le modèle doit décrire comment le médicament agit, y compris sa durée d'utilisation. »
3. In three French sentences, explain why adjusting for the latest eGFR underestimates the effect of always taking Renavex.

<details><summary>Réponses</summary>

1. *Censurer les patients lorsqu'ils commencent le traitement, sans pondération, ne laisse que les patients les plus en santé dans le groupe « jamais ».*
2. "The model must describe how the drug works, including how long it is used."
3. Example: *Le Renavex ralentit la baisse du DFGe, et une partie de son bénéfice passe par ce ralentissement. Ajuster pour le DFGe le plus récent bloque cette partie de l'effet. On obtient un effet direct, plus faible que l'effet de la stratégie.*

</details>
