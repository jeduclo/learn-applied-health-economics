**What you build in Days 27–29**

| Day | You build | You learn |
|---|---|---|
| 27 | `corridor/hte.py` (subgroup effects, interaction tests, shrinkage, cross-fitting, DR-learner) | Relative vs absolute heterogeneity, risk-based subgroups (PATH), double machine learning, causal forests (`grf`), presenting subgroups to an HTA committee |
| 28 | `corridor/bias.py` (negative control outcome, E-values, simple and probabilistic bias analysis) | Detecting residual confounding, how strong a confounder would need to be, correcting for a confounder measured in a validation substudy |
| 29 | `corridor/reporting.py` (CDA-AMC section checker, deviation log) | The CDA-AMC Guidance for Reporting Real-World Evidence, the HARPER protocol template, RECORD-PE, data fitness, design diagrams, pre-specification |

**New data (Day 28).** `python data/make_data.py` now also writes `rwe_frailty_substudy.csv`: a chart review that recorded the Clinical Frailty Scale for a random 1,000 people in the extract (`frail_cfs5` = CFS 5 or more), with the imperfect accuracy of a real chart review (sensitivity 0.85, specificity 0.95). Earlier files come out byte-identical. **New packages:** `scikit-learn` (Python, Day 27) and `grf` (R, Day 27).

# DAY 27 — Heterogeneity and Subgroups

Every HTA committee asks the same follow-up question: *does it work better in some patients than others?* Subgroups can find where a drug gives the most value. They can also find patterns that are only noise and present them as discoveries. Today you estimate subgroup effects on both scales, learn why the absolute scale is what payers need, test interactions, shrink noisy subgroups, estimate effects with machine learning (double machine learning and a causal forest), and catch the most common subgroup error: testing until something is significant.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 27.1 Two scales of heterogeneity |
| 0:30 – 1:10 | 27.2 Pre-specified subgroups and interaction tests |
| 1:10 – 1:25 | Break |
| 1:25 – 1:55 | 27.3 Risk-based subgroups |
| 1:55 – 2:40 | 27.4 Double machine learning |
| 2:40 – 2:55 | Break |
| 2:55 – 3:35 | 27.5 How the effect varies: DR-learner and causal forest |
| 3:35 – 4:00 | 27.6 Truth check |
| 4:00 – 4:20 | 27.7 Twenty-two subgroups |
| 4:20 – 4:50 | 27.8 Mini-project: the subgroup slide |
| 4:50 – 5:00 | 27.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 27.1 Two scales of heterogeneity (30 min)

An effect can vary on the **relative** scale (the risk ratio differs between groups) or on the **absolute** scale (the risk difference differs). They are not the same question. Suppose Renavex lowers everyone's risk of kidney failure by 25%. A patient with a 20% baseline risk gains 5 percentage points; a patient with 0.4% gains 0.1. The ratio is the same, the benefit is fifty times larger.

Payers and economic models need the absolute scale: QALYs and costs follow from events avoided, not from ratios. Biology often looks more constant on the relative scale. So expect **constant ratios and very different differences**, and report both. The number needed to treat (NNT = 1 / risk difference) makes the absolute scale concrete.

Everything today uses the Day 24–25 tools: the propensity score, the outcome model, and AIPW for the effect in starters, within each subgroup.

```python
FEATURES = ["egfr", "albuminuria", "sglt2", "age", "male", "qc", "nephrology_care", "heart_failure", "copd",
            "prior_stays", "trial"]
SUBGROUPS = {"eGFR < 30": "egfr < 30", "eGFR 30-44": "egfr >= 30 and egfr < 45", "eGFR >= 45": "egfr >= 45",
             "albuminuria": "albuminuria == 1", "no albuminuria": "albuminuria == 0",
             "Quebec": "qc == 1", "Ontario": "qc == 0", "age < 70": "age < 70", "age >= 70": "age >= 70"}


def subgroup_effects(t, e, q1, q0, subgroups=SUBGROUPS, estimand="att"):
    """AIPW within each subgroup (nuisance models fitted once, on everyone): risks, risk ratio with CI,
    risk difference, and the number of starters' events behind it."""
    rows = []
    for name, q in subgroups.items():
        g = t.eval(q).to_numpy()
        starters_events = int(t.kf24[g & (t.start == 1).to_numpy()].sum())
        with np.errstate(divide="ignore", invalid="ignore"):     # no events: the ratio is not estimable
            r = aipw(t.kf24[g], t.start[g], e[g], q1[g], q0[g], t.person_id[g], estimand)
        ok = starters_events > 0
        rows.append({"subgroup": name, "person_trials": int(g.sum()), "starts": int(t.start[g].sum()),
                     "events_in_starters": starters_events, "risk_start": r["r1"], "risk_no_start": r["r0"],
                     "rd": r["r1"] - r["r0"], "rr": r["rr"] if ok else np.nan, "lo": r["lo"] if ok else np.nan,
                     "hi": r["hi"] if ok else np.nan, "se_log": r["se_log"] if ok else np.nan})
    return pd.DataFrame(rows)
```

---

## 27.2 Pre-specified subgroups and interaction tests (40 min)

The protocol (Day 22) named four subgroup variables in advance: eGFR band, albuminuria, province and age. Here are the subgroup effects:

```python
"""Day 27.2: subgroup effects (AIPW, effect in starters) on both scales, with interaction tests."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.dr import outcome_model  # noqa: E402
from corridor.hte import interaction_p, subgroup_effects  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
s = subgroup_effects(t, e, q1, q0)
s.to_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "subgroups_att.csv"), index=False)
show = s.assign(risk_no_start=(100 * s.risk_no_start).round(2), rd=(100 * s.rd).round(2), rr=s.rr.round(2),
                ci=[f"{lo:.2f}-{hi:.2f}" if np.isfinite(lo) else "not estimable" for lo, hi in zip(s.lo, s.hi)])
print(show[["subgroup", "person_trials", "starts", "events_in_starters", "risk_no_start", "rd", "rr", "ci"]]
      .rename(columns={"risk_no_start": "risk if not (%)", "rd": "difference (% points)"}).to_string(index=False))
r = s.set_index("subgroup")
print("\ninteraction tests (do the risk ratios differ?):")
for a, b in (("eGFR < 30", "eGFR 30-44"), ("albuminuria", "no albuminuria"), ("Quebec", "Ontario"), ("age < 70", "age >= 70")):
    print(f"  {a} vs {b}: p = {interaction_p(r.loc[a], r.loc[b]):.2f}")
```

```text
      subgroup  person_trials  starts  events_in_starters  risk if not (%)  difference (% points)   rr            ci
     eGFR < 30          10017     379                  38            12.13                  -2.10 0.83     0.61-1.12
    eGFR 30-44          29972     435                   4             1.51                  -0.59 0.61     0.23-1.58
    eGFR >= 45          48901     227                   0             0.06                  -0.06  NaN not estimable
   albuminuria          19738     409                  25             6.06                   0.05 1.01     0.69-1.47
no albuminuria          69152     632                  17             4.41                  -1.72 0.61     0.38-0.97
        Quebec          36402     409                  17             4.12                   0.04 1.01     0.64-1.60
       Ontario          52488     632                  25             5.67                  -1.71 0.70     0.48-1.01
      age < 70          35198     532                  20             5.65                  -1.89 0.67     0.44-1.01
     age >= 70          53692     509                  22             4.44                  -0.12 0.97     0.66-1.44

interaction tests (do the risk ratios differ?):
  eGFR < 30 vs eGFR 30-44: p = 0.55
  albuminuria vs no albuminuria: p = 0.10
  Quebec vs Ontario: p = 0.22
  age < 70 vs age >= 70: p = 0.19
```

Read the event counts before the ratios. The 1,041 starters had only 42 kidney failures, 38 of them in people with eGFR below 30. In eGFR 45 or more there were none: the ratio is not estimable, and the absolute benefit is close to zero anyway (baseline risk 0.06%). On the absolute scale, nearly all the benefit is in eGFR below 30 (−2.1 points, NNT about 48).

The ratios look different: 1.01 with albuminuria, 0.61 without; 1.01 in Quebec, 0.70 in Ontario. None of the four **interaction tests** is significant (p from 0.10 to 0.55). An interaction test asks whether two subgroups differ. Comparing "significant in one, not in the other" is the classic error: the 0.61 in people without albuminuria has an interval excluding 1, the 1.01 does not, and the test of the difference gives p = 0.10.

```python
def interaction_p(a, b):
    """Two-sided p-value for 'the log risk ratio differs between subgroups a and b' (rows of subgroup_effects)."""
    z = (np.log(a["rr"]) - np.log(b["rr"])) / np.sqrt(a["se_log"] ** 2 + b["se_log"] ** 2)
    return float(2 * stats.norm.sf(abs(z)))
```

> **Why it matters at work:** CDA-AMC and INESSS often restrict a reimbursement recommendation to a subgroup (for example, by eGFR or albuminuria). The sponsor's subgroup slide is read closely. Credible subgroup claims are pre-specified, few, supported by an interaction test, and biologically plausible. That is the logic of the ICEMAN criteria.
>
> **Where you'll meet this:** CDA-AMC reimbursement conditions; the subgroup forest plot of every trial publication; cost-effectiveness by subgroup in Module 5

---

## 27.3 Risk-based subgroups (30 min)

The PATH statement (Predictive Approaches to Treatment effect Heterogeneity) recommends starting with **risk-based** subgroups: rank patients by their predicted risk without treatment, which combines all the prognostic variables into one score, then estimate the effect in each quarter. This uses one pre-specified variable instead of many, and it matches how absolute benefit behaves.

```python
"""Day 27.3: risk-based subgroups (the PATH statement's first step) - quarters of predicted risk without treatment."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.dr import outcome_model  # noqa: E402
from corridor.hte import subgroup_effects  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
st = t.start == 1
cuts = np.quantile(q0[st], [0.25, 0.5, 0.75])                    # quarters of the starters' baseline risk
t["risk_q"] = 1 + np.searchsorted(cuts, q0)
groups = {f"Q{k}": f"risk_q == {k}" for k in range(1, 5)}
s = subgroup_effects(t, e, q1, q0, groups)
s["baseline risk (%)"] = [100 * q0[(t.risk_q == k).to_numpy() & st.to_numpy()].mean() for k in range(1, 5)]
s["NNT"] = (-1 / s.rd).where(s.rd < 0).round(0)
print(f"cut points (predicted 24-month risk without Renavex, starters): {', '.join(f'{100 * c:.2f}%' for c in cuts)}")
print(pd.DataFrame({"quarter": s.subgroup, "starts": s.starts, "events": s.events_in_starters,
                    "baseline risk (%)": s["baseline risk (%)"].round(2), "difference (% points)": (100 * s.rd).round(2),
                    "risk ratio": s.rr.round(2), "NNT": s.NNT}).to_string(index=False))
```

```text
cut points (predicted 24-month risk without Renavex, starters): 0.41%, 2.05%, 6.98%
quarter  starts  events  baseline risk (%)  difference (% points)  risk ratio    NNT
     Q1     261       0               0.12                  -0.08         NaN 1265.0
     Q2     260       2               1.15                  -0.40        0.66  252.0
     Q3     260      10               3.94                   0.49        1.15    NaN
     Q4     260      30              14.82                  -4.12        0.74   24.0
```

Baseline risk ranges from 0.12% to 14.8% across the starters' quarters. The highest-risk quarter has 30 of the 42 events and a risk difference of −4.1 points (NNT 24). The lowest quarter would need about 1,300 people treated for two years to prevent one kidney failure. The ratios (0.66, 1.15, 0.74) jump around because quarters 2 and 3 have 2 and 10 events.

That table is the start of a cost-effectiveness argument: at the same price, Renavex is far better value in the top risk quarter.

**Try it (15 min).** Subgroup ratios bounce around because each rests on few events. Shrink them towards the overall effect with empirical Bayes: estimate the between-subgroup variance τ² and pull each subgroup towards the mean by an amount set by its own precision. Compare raw and shrunken ratios with the truth.

<details><summary>Solution</summary>

```python
def eb_shrink(log_rr, se):
    """Empirical Bayes: shrink subgroup log risk ratios towards their precision-weighted mean.
    tau^2 by the DerSimonian-Laird moment estimator. Returns (shrunken log RRs, tau^2)."""
    log_rr, se = np.asarray(log_rr, float), np.asarray(se, float)
    w = 1 / se ** 2
    mu = np.sum(w * log_rr) / w.sum()
    q = np.sum(w * (log_rr - mu) ** 2)
    tau2 = max(0.0, (q - (len(log_rr) - 1)) / (w.sum() - np.sum(w ** 2) / w.sum()))
    b = se ** 2 / (se ** 2 + tau2)                              # weight on the overall mean
    return b * mu + (1 - b) * log_rr, tau2
```

```python
"""Day 27 try it: shrink the subgroup risk ratios towards the overall effect (empirical Bayes)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402

from corridor.dr import outcome_model  # noqa: E402
from corridor.hte import SUBGROUPS, eb_shrink, subgroup_effects  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
s = subgroup_effects(t, e, q1, q0).dropna(subset=["rr"])         # as in 27.2; eGFR >= 45 has no events
shrunk, tau2 = eb_shrink(np.log(s.rr), s.se_log)
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
d = t.assign(trial=t.trial.astype(int)).merge(tr, on=["person_id", "trial"]).query("start == 1")
true = [d.query(SUBGROUPS[n]).kf24_start.mean() / d.query(SUBGROUPS[n]).kf24_no_start.mean() for n in s.subgroup]
print(f"between-subgroup variance of log ratios (tau^2): {tau2:.4f}")
print(f"{'subgroup':<16}{'raw':>7}{'shrunk':>8}{'truth':>7}")
for n, r, sh, tv in zip(s.subgroup, s.rr, np.exp(shrunk), true):
    print(f"{n:<16}{r:>7.2f}{sh:>8.2f}{tv:>7.2f}")
err = lambda v: np.sqrt(np.mean((np.log(v) - np.log(true)) ** 2))  # noqa: E731
print(f"\nroot mean squared error (log scale): raw {err(s.rr):.3f}, shrunk {err(np.exp(shrunk)):.3f}")
```

```text
between-subgroup variance of log ratios (tau^2): 0.0000
subgroup            raw  shrunk  truth
eGFR < 30          0.83    0.81   0.77
eGFR 30-44         0.61    0.81   0.80
albuminuria        1.01    0.81   0.75
no albuminuria     0.61    0.81   0.81
Quebec             1.01    0.81   0.74
Ontario            0.70    0.81   0.80
age < 70           0.67    0.81   0.80
age >= 70          0.97    0.81   0.75

root mean squared error (log scale): raw 0.241, shrunk 0.055
```

The estimated τ² is zero: the subgroups vary no more than chance alone would make them vary, so every subgroup shrinks all the way to the pooled 0.81. The truth agrees that the ratio barely varies (0.74 to 0.81), and the error falls from 0.24 to 0.06 on the log scale. When heterogeneity is real, τ² is larger and the shrinkage is partial. Shrinkage estimates are what Bayesian subgroup analyses report.

</details>

---

## 27.4 Double machine learning (45 min)

AIPW needs two nuisance models. On Day 25 they were logistic regressions that you specified. **Double machine learning** (DML) replaces them with flexible learners, here gradient boosting, and adds **cross-fitting**: split people into five folds, fit both models on four folds, predict on the fifth, and rotate. Every row's predictions come from models that never saw that person, which stops an overfitted model from fitting each row's own noise. AIPW's correction term then protects the estimate from the learners' bias.

```python
def crossfit(t, folds=5, seed=2026, features=FEATURES):
    """Cross-fitted propensity score and outcome predictions with gradient boosting, folds by person:
    every row's predictions come from models that never saw that person. Returns (e, q1, q0)."""
    from sklearn.ensemble import HistGradientBoostingClassifier
    rng = np.random.default_rng(seed)
    people = t.person_id.unique()
    fold_of = dict(zip(people, rng.integers(0, folds, len(people))))
    f = t.person_id.map(fold_of).to_numpy()
    x = t[features].to_numpy(float)
    xs = np.column_stack([x, t.start.to_numpy(float)])
    e, q1, q0 = np.zeros(len(t)), np.zeros(len(t)), np.zeros(len(t))
    for k in range(folds):
        tr, te = f != k, f == k
        kw = dict(max_iter=200, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=200, random_state=seed)
        ps = HistGradientBoostingClassifier(**kw).fit(x[tr], t.start.to_numpy()[tr])
        e[te] = ps.predict_proba(x[te])[:, 1]
        om = HistGradientBoostingClassifier(**kw).fit(xs[tr], t.kf24.to_numpy()[tr])
        q1[te] = om.predict_proba(np.column_stack([x[te], np.ones(te.sum())]))[:, 1]
        q0[te] = om.predict_proba(np.column_stack([x[te], np.zeros(te.sum())]))[:, 1]
    return np.clip(e, 0.001, 0.999), q1, q0
```

```python
"""Day 27.4: double machine learning - cross-fitted gradient boosting for both nuisance models, then AIPW."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.dr import aipw, outcome_model  # noqa: E402
from corridor.hte import crossfit  # noqa: E402
from corridor.ps import c_statistic, fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e_glm = fit_ps(t)
q1g, q0g = outcome_model(t)
e, q1, q0 = crossfit(t)
print(f"propensity score c-statistic: logistic {c_statistic(t.start, e_glm):.3f} (in-sample), boosting {c_statistic(t.start, e):.3f} (cross-fitted)")
print(f"\n{'nuisance models':<34}{'estimand':>9}{'ratio':>7}   95% CI      difference")
for label, args in (("logistic (Day 25)", (e_glm, q1g, q0g)), ("boosting, 5-fold cross-fitted", (e, q1, q0))):
    for est in ("ate", "att"):
        r = aipw(t.kf24, t.start, *args, t.person_id, est)
        print(f"{label:<34}{est.upper():>9}{r['rr']:>7.2f}   {r['lo']:.2f}-{r['hi']:.2f}   {100 * (r['r1'] - r['r0']):+.2f} pts")
```

```text
propensity score c-statistic: logistic 0.772 (in-sample), boosting 0.762 (cross-fitted)

nuisance models                    estimand  ratio   95% CI      difference
logistic (Day 25)                       ATE   0.62   0.44-0.89   -0.65 pts
logistic (Day 25)                       ATT   0.80   0.60-1.06   -1.03 pts
boosting, 5-fold cross-fitted           ATE   0.67   0.46-0.96   -0.58 pts
boosting, 5-fold cross-fitted           ATT   0.79   0.58-1.06   -1.10 pts
```

Boosting finds no structure the logistic model missed (c-statistics 0.76 vs 0.77), and the estimates agree: 0.79 vs 0.80 in starters, 0.67 vs 0.62 for everyone eligible. That agreement is the useful result. With ten covariates and good clinical knowledge of their form, a well-specified parametric model is hard to beat. DML earns its keep with hundreds of covariates (all drug classes, all diagnoses), where no one can write the model by hand. Folds are by **person**: with folds by row, a person's other person-trials would sit in the training data.

---

## 27.5 How the effect varies: DR-learner and causal forest (40 min)

Subgroups ask about one variable at a time. To describe how the effect varies with several at once, regress the AIPW **pseudo-outcome** on covariates. This is the DR-learner. Each row's pseudo-outcome is a noisy, unbiased estimate of its own risk difference. Their average is the AIPW ATE, and their regression on covariates is the **best linear projection** (BLP) of the effect.

```python
def dr_pseudo(y, a, e, q1, q0):
    """DR-learner pseudo-outcome: its average is the AIPW ATE risk difference, and its regression on
    covariates estimates how the risk difference varies with them."""
    y, a = np.asarray(y, float), np.asarray(a, float)
    return q1 - q0 + a * (y - q1) / e - (1 - a) * (y - q0) / (1 - e)


def blp(target, x, groups):
    """Best linear projection of a (pseudo-)outcome on covariates, SEs clustered by person."""
    import statsmodels.api as sm
    m = sm.OLS(np.asarray(target, float), sm.add_constant(x)).fit(cov_type="cluster",
                                                               cov_kwds={"groups": pd.factorize(groups)[0]})
    return m
```

```python
"""Day 27.5: how does the risk difference vary with covariates? DR-learner pseudo-outcomes and their best
linear projection (BLP), with person-clustered SEs."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.hte import blp, crossfit, dr_pseudo  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
e, q1, q0 = crossfit(t)
phi = dr_pseudo(t.kf24, t.start, e, q1, q0)
print(f"pseudo-outcome: mean {100 * phi.mean():+.2f} points (the ATE), SD {phi.std():.2f} - each one is very noisy")
x = t[["egfr10", "albuminuria", "age10", "qc"]]
m = blp(phi, x, t.person_id)
print("\nBLP of the risk difference (percentage points; egfr10 = per 10 mL/min LOWER eGFR):")
for k in m.params.index:
    lo, hi = m.conf_int().loc[k]
    print(f"  {k:<12}{100 * m.params[k]:>+7.2f}   ({100 * lo:+.2f} to {100 * hi:+.2f})")
print(f"\njoint test that nothing modifies the difference: p = {m.f_test(np.eye(5)[1:]).pvalue:.3f}")
```

```text
pseudo-outcome: mean -0.58 points (the ATE), SD 0.66 - each one is very noisy

BLP of the risk difference (percentage points; egfr10 = per 10 mL/min LOWER eGFR):
  const         -1.11   (-1.70 to -0.51)
  egfr10        -0.85   (-1.63 to -0.08)
  albuminuria   +1.15   (-0.10 to +2.41)
  age10         +0.12   (-0.16 to +0.40)
  qc            +0.73   (-0.15 to +1.62)

joint test that nothing modifies the difference: p = 0.028
```

Each 10 mL/min lower eGFR adds 0.85 points of benefit (95% CI 0.08 to 1.63), the one modifier the data support. The pseudo-outcome's SD (0.66, against a mean of −0.006) shows why per-person estimates are useless one at a time and only their averages can be interpreted.

A **causal forest** (`grf` in R) does the same job with trees: it splits people where the treatment effect, not the outcome, differs. It reports the effect in starters, a calibration test and a BLP:

```r
# Day 27: a causal forest (grf) on the sequential trials - clustered by person, effect in starters,
# calibration test and best linear projection.
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(grf) })
con <- dbConnect(duckdb(shared_home = FALSE))
t <- dbGetQuery(con, "SELECT * FROM read_parquet('m3/trials.parquet')")
dbDisconnect(con, shutdown = TRUE)
x <- as.matrix(t[, c("egfr", "albuminuria", "sglt2", "age", "male", "qc", "nephrology_care", "heart_failure",
                     "copd", "prior_stays", "trial")])
cf <- causal_forest(x, t$kf24, t$start, clusters = factor(t$person_id), num.trees = 1000, seed = 2026)
for (s in c("all", "treated")) {
  a <- average_treatment_effect(cf, target.sample = s)
  cat(sprintf("risk difference (%s): %+.2f points (%+.2f to %+.2f)\n", s, 100 * a[1], 100 * (a[1] - 1.96 * a[2]),
              100 * (a[1] + 1.96 * a[2])))
}
print(round(test_calibration(cf)[, c(1, 2, 4)], 3))
z <- data.frame(egfr10 = (45 - t$egfr) / 10, albuminuria = t$albuminuria, age10 = (t$age - 70) / 10, qc = t$qc)
b <- best_linear_projection(cf, z)
print(round(100 * b[, 1:2], 2))
```

```text
risk difference (all): -0.58 points (-0.96 to -0.20)
risk difference (treated): -0.94 points (-2.17 to +0.28)
                               Estimate Std. Error Pr(>t)
mean.forest.prediction            2.898      1.348  0.016
differential.forest.prediction   -0.345      0.595  0.719
            Estimate Std. Error
(Intercept)    -0.89       0.27
egfr10         -0.81       0.33
albuminuria     0.86       0.56
age10           0.06       0.13
qc              0.36       0.39
```

The forest's effect in starters (−0.94 points) and its BLP (−0.81 per 10 mL/min lower eGFR) agree with the DR-learner. The calibration test asks two questions. Does the mean forest prediction carry signal? Yes (p 0.016; a perfectly calibrated forest has a coefficient of 1, here 2.9 with a wide standard error). Do the forest's predicted differences between people line up with real differences? There is no evidence of that (coefficient −0.35, p 0.72). The forest cannot rank individuals reliably with 42 events. `grf` also prints a warning that propensity scores go down to 0.002, the overlap problem of Day 24 found on its own.

---

## 27.6 Truth check (25 min)

The generator multiplies the hazard of kidney failure by 0.75 in everyone on Renavex: **no heterogeneity on the relative scale**, and a lot on the absolute scale.

```python
"""Day 27 truth check: subgroup effects in starters, on both scales, and the true BLP of the risk difference."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.hte import SUBGROUPS, blp  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
d = t.assign(trial=t.trial.astype(int)).merge(tr, on=["person_id", "trial"])
est = pd.read_csv(os.path.join(ROOT, "docs", "subgroups_att.csv")).set_index("subgroup")
print(f"{'subgroup':<16}{'est. ratio':>11}{'true ratio':>11}{'est. diff':>11}{'true diff':>11}   (differences in % points)")
for name, q in SUBGROUPS.items():
    s = d.query(q)
    s = s[s.start == 1]
    t1, t0 = s.kf24_start.mean(), s.kf24_no_start.mean()
    true_rr = f"{t1 / t0:>11.2f}" if t0 > 0 else f"{'-':>11}"
    print(f"{name:<16}{est.rr[name]:>11.2f}{true_rr}{100 * est.rd[name]:>+11.2f}{100 * (t1 - t0):>+11.2f}")
for q in ("prior_stays > 0", "prior_stays == 0"):                    # the 'winner' of the bug of the day
    s = d.query(q)
    s = s[s.start == 1]
    print(f"{q:<16}{'':>11}{s.kf24_start.mean() / s.kf24_no_start.mean():>11.2f}{'':>11}"
          f"{100 * (s.kf24_start.mean() - s.kf24_no_start.mean()):>+11.2f}")
ite = d.kf24_start - d.kf24_no_start
m = blp(ite, d[["egfr10", "albuminuria", "age10", "qc"]], d.person_id)
print("\ntrue BLP of the risk difference (all eligible person-trials, % points):")
print("  " + "   ".join(f"{k} {100 * v:+.2f}" for k, v in m.params.items()))
```

```text
subgroup         est. ratio true ratio  est. diff  true diff   (differences in % points)
eGFR < 30              0.83       0.77      -2.10      -2.93
eGFR 30-44             0.61       0.80      -0.59      -0.23
eGFR >= 45              nan          -      -0.06      +0.00
albuminuria            1.01       0.75      +0.05      -1.97
no albuminuria         0.61       0.81      -1.72      -0.63
Quebec                 1.01       0.74      +0.04      -1.47
Ontario                0.70       0.80      -1.71      -0.96
age < 70               0.67       0.80      -1.89      -0.94
age >= 70              0.97       0.75      -0.12      -1.38
prior_stays > 0                   0.83                 -1.69
prior_stays == 0                  0.70                 -0.94

true BLP of the risk difference (all eligible person-trials, % points):
  const -0.35   egfr10 -0.76   albuminuria -0.28   age10 +0.01   qc -0.03
```

The true ratios sit between 0.74 and 0.81 in every subgroup. The estimated ratios ranged from 0.61 to 1.01, so all of the apparent heterogeneity on the ratio scale was noise. The absolute scale is where the truth varies: −2.9 points below eGFR 30, −0.2 at 30–44, 0 at 45 and above. The true BLP (−0.76 points per 10 mL/min) matches the DR-learner (−0.85) and the forest (−0.81). Albuminuria's estimated +1.15 points (less benefit) has the wrong sign; the truth is −0.28. That estimate rested on 25 events and its interval included zero.

---

## 27.7 Twenty-two subgroups (20 min)

**Bug of the day.** A committee member asks whether the drug works in patients with heart failure; then COPD; then men. An analyst tests every split in the data, including twelve meaningless ones (birth month, simulated), and reports the most significant:

```python
"""Day 27 bug of the day: test enough subgroups and one will 'show' that Renavex does not work in it."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.dr import outcome_model  # noqa: E402
from corridor.hte import interaction_p, subgroup_effects  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
rng = np.random.default_rng(27)
t["birth_month"] = t.person_id.map(dict(zip(t.person_id.unique(), rng.integers(1, 13, t.person_id.nunique()))))
splits = {"heart failure": "heart_failure == 1", "COPD": "copd == 1", "nephrology care": "nephrology_care == 1",
          "SGLT2 inhibitor": "sglt2 == 1", "male": "male == 1", "hospital stay last year": "prior_stays > 0",
          "trial month 0-5": "trial < 6", "Quebec": "qc == 1", "albuminuria": "albuminuria == 1", "age >= 70": "age >= 70"}
splits.update({f"born in month {m}": f"birth_month == {m}" for m in range(1, 13)})
rows = []
for name, q in splits.items():
    s = subgroup_effects(t, e, q1, q0, {"in": q, "out": f"not ({q})"}).set_index("subgroup")
    if s.events_in_starters.min() == 0:
        continue
    rows.append((name, s.rr["in"], s.rr["out"], interaction_p(s.loc["in"], s.loc["out"])))
rows.sort(key=lambda r: r[3])
print(f"{len(rows)} subgroup splits tested; the five 'most significant':")
for name, a, b, p in rows[:5]:
    print(f"  {name:<26} ratio {a:.2f} in vs {b:.2f} out   p = {p:.3f}")
k = sum(p < 0.05 for *_, p in rows)
print(f"\n{k} of {len(rows)} below 0.05; below 0.05/{len(rows)} (Bonferroni): {sum(p < 0.05 / len(rows) for *_, p in rows)}")
```

```text
22 subgroup splits tested; the five 'most significant':
  hospital stay last year    ratio 1.30 in vs 0.49 out   p = 0.001
  albuminuria                ratio 1.01 in vs 0.61 out   p = 0.096
  born in month 4            ratio 0.17 in vs 0.88 out   p = 0.103
  born in month 5            ratio 1.32 in vs 0.73 out   p = 0.109
  born in month 8            ratio 1.41 in vs 0.74 out   p = 0.117

1 of 22 below 0.05; below 0.05/22 (Bonferroni): 1
```

No birth month reaches p < 0.05 this time, but they produce ratios from 0.17 to 1.41 out of pure noise. One split does survive Bonferroni: a hospital stay in the previous year (1.30 vs 0.49, p = 0.001). The truth check (27.6) shows its true ratios are 0.83 vs 0.70. The direction is right, but the size is grossly exaggerated. That is the **winner's curse**: the most significant of many tests also overstates its effect, because it was selected for being extreme. Prior hospital stays mark frail people, the same people Day 28 finds under-represented among starters.

The rules: pre-specify a few subgroups with a reason, test interactions, correct for multiplicity, shrink, and report all subgroups tested, not only the interesting ones.

---

## 27.8 Mini-project: the subgroup slide (30 min)

Draw the subgroup slide for a committee: pre-specified subgroups and risk quarters, with starts and events on every row, ratios with confidence intervals on a log scale, and risk differences alongside.

```python
"""Day 27 mini-project: the subgroup slide for an HTA committee - a forest plot on both scales,
pre-specified subgroups and risk quarters, with event counts."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import matplotlib.ticker  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.dr import aipw, outcome_model  # noqa: E402
from corridor.hte import SUBGROUPS, subgroup_effects  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
_, e = fit_ps(t)
q1, q0 = outcome_model(t)
cuts = np.quantile(q0[t.start == 1], [0.25, 0.5, 0.75])
t["risk_q"] = 1 + np.searchsorted(cuts, q0)
groups = dict(SUBGROUPS)
groups.update({f"risk quarter {k}": f"risk_q == {k}" for k in range(1, 5)})
s = subgroup_effects(t, e, q1, q0, groups)
overall = aipw(t.kf24, t.start, e, q1, q0, t.person_id, "att")
s = pd.concat([pd.DataFrame([{"subgroup": "All starters", "starts": int(t.start.sum()),
                              "events_in_starters": int(t.kf24[t.start == 1].sum()), "rd": overall["r1"] - overall["r0"],
                              "rr": overall["rr"], "lo": overall["lo"], "hi": overall["hi"]}]), s], ignore_index=True)
y = np.arange(len(s))[::-1]
fig, (a1, a2) = plt.subplots(1, 2, figsize=(10, 6.2), sharey=True, gridspec_kw={"width_ratios": [1.3, 1]})
ok = s.rr.notna()
a1.errorbar(s.rr[ok], y[ok], xerr=[s.rr[ok] - s.lo[ok], s.hi[ok] - s.rr[ok]], fmt="s", color="#3ecf8e", ecolor="#8b8d98", ms=5)
a1.axvline(1, color="black", lw=0.8)
a1.axvline(overall["rr"], color="#3ecf8e", lw=0.8, ls="--")
a1.set_xscale("log")
a1.set_xticks([0.25, 0.5, 1, 2])
a1.set_xticklabels(["0.25", "0.5", "1", "2"])
a1.xaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())
a1.set_xlabel("risk ratio (95% CI), log scale")
a1.set_yticks(y)
a1.set_yticklabels([f"{n}  ({st} starts, {ev} events)" for n, st, ev in zip(s.subgroup, s.starts, s.events_in_starters)], fontsize=8.5)
a2.barh(y, 100 * s.rd, color=["#3ecf8e" if v < 0 else "#e5484d" for v in s.rd], height=0.6)
a2.axvline(0, color="black", lw=0.8)
a2.set_xlabel("risk difference, % points\n(negative = fewer kidney failures)")
for ax in (a1, a2):
    ax.spines[["top", "right"]].set_visible(False)
fig.suptitle("Starting Renavex vs not, 24-month kidney failure, effect in starters (AIPW)", fontsize=10)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day27_forest.png"), dpi=150)
print("wrote figures/day27_forest.png")
print(s[["subgroup", "starts", "events_in_starters"]].assign(rr=s.rr.round(2), rd=(100 * s.rd).round(2)).to_string(index=False))
```

```text
wrote figures/day27_forest.png
      subgroup  starts  events_in_starters   rr    rd
  All starters    1041                  42 0.80 -1.03
     eGFR < 30     379                  38 0.83 -2.10
    eGFR 30-44     435                   4 0.61 -0.59
    eGFR >= 45     227                   0  NaN -0.06
   albuminuria     409                  25 1.01  0.05
no albuminuria     632                  17 0.61 -1.72
        Quebec     409                  17 1.01  0.04
       Ontario     632                  25 0.70 -1.71
      age < 70     532                  20 0.67 -1.89
     age >= 70     509                  22 0.97 -0.12
risk quarter 1     261                   0  NaN -0.08
risk quarter 2     260                   2 0.66 -0.40
risk quarter 3     260                  10 1.15  0.49
risk quarter 4     260                  30 0.74 -4.12
```

![Subgroup forest plot](figures/day27_forest.png)

Under the figure, write three sentences for the committee: no evidence that the relative effect differs between subgroups; the absolute benefit is concentrated in eGFR below 30 and the top risk quarter; subgroups with fewer than about 10 events should not be interpreted.

### 27.9 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 27: subgroups, risk-based heterogeneity, DML and causal forests"
```

### Day 27 checklist

- [ ] I report subgroup effects on both the relative and the absolute scale, with event counts
- [ ] I test interactions instead of comparing p-values between subgroups
- [ ] I start with risk-based subgroups and pre-specify the rest
- [ ] I can cross-fit nuisance models by person and explain why
- [ ] I know the winner's curse and report every subgroup I tested

## Bloc français (30 min)

**Thème : l'hétérogénéité de l'effet.**

> L'effet relatif du Renavex est semblable dans tous les sous-groupes. L'effet absolu, lui, dépend du risque de base : il est beaucoup plus grand chez les patients dont le DFGe est inférieur à 30. Avant de conclure à une différence entre sous-groupes, on effectue un test d'interaction. On rapporte tous les sous-groupes étudiés, pas seulement ceux qui sont significatifs.

| Français | English |
|---|---|
| l'hétérogénéité de l'effet | treatment effect heterogeneity |
| le sous-groupe | the subgroup |
| le test d'interaction | the interaction test |
| l'échelle relative / absolue | the relative / absolute scale |
| la différence de risques | the risk difference |
| le nombre de sujets à traiter | the number needed to treat |
| le risque de base | the baseline risk |
| prédéfini | pre-specified |
| les comparaisons multiples | multiple comparisons |
| le rétrécissement (bayésien empirique) | (empirical Bayes) shrinkage |
| la validation croisée | cross-validation (cross-fitting) |
| la forêt causale | the causal forest |

**Exercices**

1. Translate: "The absolute benefit is concentrated in the highest-risk quarter."
2. Translate: « Un sous-groupe sans événement ne permet pas d'estimer un rapport de risques. »
3. In three French sentences, explain why comparing p-values between two subgroups is a mistake.

<details><summary>Réponses</summary>

1. *Le bénéfice absolu se concentre dans le quartile de risque le plus élevé.*
2. "A subgroup with no events does not allow a risk ratio to be estimated."
3. Example: *Un effet significatif dans un sous-groupe et non significatif dans l'autre ne prouve pas que les effets diffèrent. La différence peut venir seulement de la taille des sous-groupes. Il faut tester directement la différence entre les deux effets avec un test d'interaction.*

</details>

---

# DAY 28 — Negative Controls, E-values and Quantitative Bias Analysis

Every observational estimate ends with the same sentence: *residual confounding cannot be excluded.* Today you replace that sentence with numbers. A negative control outcome detects confounding the models missed. An E-value says how strong an unmeasured confounder would have to be to explain the result away. Quantitative bias analysis uses evidence about the confounder, here a chart-review substudy that measured frailty, to estimate what the result would be with it adjusted for.

| Time | Block |
|---|---|
| 0:00 – 0:45 | 28.1 A negative control outcome |
| 0:45 – 1:20 | 28.2 E-values |
| 1:20 – 1:35 | Break |
| 1:35 – 2:25 | 28.3 Quantitative bias analysis with a validation substudy |
| 2:25 – 3:00 | 28.4 Probabilistic bias analysis |
| 3:00 – 3:15 | Break |
| 3:15 – 3:45 | 28.5 Truth check |
| 3:45 – 4:05 | 28.6 E-values done wrong |
| 4:05 – 4:50 | 28.7 Mini-project: the sensitivity section |
| 4:50 – 5:00 | 28.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 28.1 A negative control outcome (45 min)

A **negative control outcome** is an outcome the treatment cannot affect but that shares the suspected confounders. Hospitalization for any cause is driven by frailty, and Renavex does not prevent it (apart from a sliver through prevented kidney failure). If starters and non-starters were truly comparable, the adjusted "effect" of Renavex on hospitalization would be 1.

```python
def add_hospitalization(t, con):
    """hosp24: any hospitalization in the 24 months after time zero (the negative control outcome)."""
    con.register("tt", t[["person_id", "trial", "t0"]])
    h = con.sql(f"""
        SELECT tt.person_id, tt.trial, count(ev.event_date) > 0 AS hosp24
        FROM tt LEFT JOIN read_csv('{D}/rwe_events.csv') ev
          ON ev.person_id = tt.person_id AND ev.event = 'hospitalization'
         AND ev.event_date >= tt.t0 AND ev.event_date < tt.t0 + INTERVAL 24 MONTH
        GROUP BY 1, 2""").df()
    out = t.merge(h, on=["person_id", "trial"], how="left")
    out["hosp24"] = out.hosp24.astype(int)
    return out
```

```python
"""Day 28.1: a negative control outcome. Renavex cannot prevent hospital stays for other causes; frailty
causes them. If the 'effect' on hospitalization is not 1, something unmeasured differs between groups."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.bias import add_hospitalization  # noqa: E402
from corridor.db import connect  # noqa: E402
from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = add_hospitalization(load(), connect())
_, e = fit_ps(t)
print(f"{'outcome within 24 months':<34}{'starters':>9}{'others':>8}{'AIPW ratio (ATT)':>18}   95% CI")
res = {}
for y, label in (("kf24", "kidney failure"), ("death24", "death"), ("hosp24", "hospitalization (negative control)")):
    q1, q0 = outcome_model(t, OUTCOME_FORMULA.replace("kf24", y))
    r = res[y] = aipw(t[y], t.start, e, q1, q0, t.person_id, "att")
    print(f"{label:<34}{t[y][t.start == 1].mean():>9.1%}{t[y][t.start == 0].mean():>8.1%}{r['rr']:>18.2f}   {r['lo']:.2f}-{r['hi']:.2f}")
cal = res["kf24"]["rr"] / res["hosp24"]["rr"]
print(f"\n'calibrated' kidney failure ratio (divide by the negative control's): {cal:.2f}")
```

```text
outcome within 24 months           starters  others  AIPW ratio (ATT)   95% CI
kidney failure                         4.0%    1.7%              0.80   0.60-1.06
death                                  7.5%    8.4%              0.95   0.78-1.16
hospitalization (negative control)    25.8%   27.0%              0.95   0.86-1.06

'calibrated' kidney failure ratio (divide by the negative control's): 0.84
```

The negative control gives 0.95 (0.86 to 1.06): starters were hospitalized 5% less than comparable non-starters, for reasons that are not Renavex. That fits the DAG (Day 21): doctors start Renavex less often in frail patients, and frailty is not in the data. The interval includes 1, so this is a signal, not proof, but it is a signal in the expected direction.

Dividing the kidney failure ratio by the negative control's ("calibration") gives 0.84. That correction assumes the unmeasured confounder affects kidney failure exactly as it affects hospitalization, which is rarely true. Use a negative control to **detect** bias and estimate its direction. Correct only with a model of the confounder (28.3).

---

## 28.2 E-values (35 min)

The **E-value** (VanderWeele and Ding) is the minimum strength of association, on the risk ratio scale, that an unmeasured confounder would need with both the treatment and the outcome to fully explain away an estimate. For a ratio RR > 1 it is RR + √(RR × (RR − 1)); invert protective ratios first. A second E-value for the confidence limit closest to 1 tells you what would move the interval to include 1.

```python
def e_value(rr, lo=None, hi=None):
    """VanderWeele & Ding's E-value for a risk ratio, and for the CI limit closest to 1 (1 if the CI
    includes 1). Protective ratios are inverted first."""
    def ev(r):
        r = 1 / r if r < 1 else r
        return r + np.sqrt(r * (r - 1))
    point = ev(rr)
    if lo is None:
        return point
    if lo <= 1 <= hi:
        return point, 1.0
    return point, ev(hi if rr < 1 else lo)
```

```python
"""Day 28.2: E-values - how strong would an unmeasured confounder have to be to explain the estimate away?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.bias import add_hospitalization, e_value  # noqa: E402
from corridor.db import connect  # noqa: E402
from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import fit_ps  # noqa: E402
from corridor.tte import load  # noqa: E402

t = add_hospitalization(load(), connect())
_, e = fit_ps(t)
print(f"{'estimate':<36}{'ratio':>7}   95% CI      E-value (point)  E-value (CI)")
for y, label in (("kf24", "kidney failure, starters (AIPW)"), ("death24", "death, starters (AIPW)")):
    q1, q0 = outcome_model(t, OUTCOME_FORMULA.replace("kf24", y))
    r = aipw(t[y], t.start, e, q1, q0, t.person_id, "att")
    ep, ec = e_value(r["rr"], r["lo"], r["hi"])
    print(f"{label:<36}{r['rr']:>7.2f}   {r['lo']:.2f}-{r['hi']:.2f}   {ep:>15.2f}{ec:>14.2f}")
r = (0.62, 0.44, 0.89)
print(f"{'kidney failure, everyone (AIPW ATE)':<36}{r[0]:>7.2f}   {r[1]:.2f}-{r[2]:.2f}   {e_value(*r)[0]:>15.2f}{e_value(*r)[1]:>14.2f}")
```

```text
estimate                              ratio   95% CI      E-value (point)  E-value (CI)
kidney failure, starters (AIPW)        0.80   0.60-1.06              1.82          1.00
death, starters (AIPW)                 0.95   0.78-1.16              1.29          1.00
kidney failure, everyone (AIPW ATE)    0.62   0.44-0.89              2.61          1.50
```

To explain away the kidney failure estimate in starters (0.80), a confounder would need risk ratios of 1.82 with both starting Renavex and kidney failure, beyond the measured covariates. Its interval already includes 1, so the CI's E-value is 1. The ATE (0.62) would need a confounder of 2.61; to bring its interval to 1, 1.50.

Is 1.82 large? Compare it with the measured confounders. A 10 mL/min lower eGFR has an odds ratio near 4.8 with kidney failure and near 1.9 with starting (Day 21), so an unmeasured factor of that size is not impossible. The E-value does not say whether such a confounder exists. It says how strong one would have to be, so that people who know the clinical area can judge.

---

## 28.3 Quantitative bias analysis with a validation substudy (50 min)

Frailty is not in the extract, but it was recorded for a random 1,000 people by chart review. That is enough to estimate the two quantities the bias depends on:

- **p1, p0:** the prevalence of frailty in starters and in (weighted) non-starters;
- **RR(U,Y):** the risk ratio between frailty and the outcome, adjusted for the measured confounders.

The **bias factor** for a binary confounder is (p1 (RR − 1) + 1) / (p0 (RR − 1) + 1). Divide the estimate by it to correct. The chart review is imperfect (sensitivity 0.85, specificity 0.95), so correct the prevalences for misclassification first: p = (p_observed + specificity − 1) / (sensitivity + specificity − 1).

```python
def bias_factor(rr_ud, p1, p0):
    """Bias in a risk ratio from a binary confounder U with prevalence p1 in the treated and p0 in the
    (weighted) untreated, and risk ratio rr_ud between U and the outcome."""
    return (p1 * (rr_ud - 1) + 1) / (p0 * (rr_ud - 1) + 1)


def misclassification_correct(p_obs, se, sp):
    """True prevalence from a prevalence measured with sensitivity se and specificity sp (clipped to [0, 1])."""
    return float(np.clip((p_obs + sp - 1) / (se + sp - 1), 0, 1))


ADJ = "egfr10 + albuminuria + age10 + male + qc + nephrology_care + heart_failure + copd + prior_stays"


def load_substudy(t):
    """Person-trials of the 1,000 people in the frailty chart-review substudy (frail_cfs5 = CFS >= 5)."""
    import duckdb
    s = duckdb.sql(f"SELECT * FROM read_csv('{D}/rwe_frailty_substudy.csv')").df()
    return t.reset_index().merge(s, on="person_id").set_index("index")


def substudy_parameters(sub, outcome, w):
    """Bias parameters from the substudy: frailty prevalence in starters and in weighted non-starters,
    and the frailty-outcome risk ratio in non-starters adjusted for the measured confounders (Poisson GLM)."""
    import statsmodels.api as sm
    import statsmodels.formula.api as smf
    w = np.asarray(w)
    s, n = (sub.start == 1).to_numpy(), (sub.start == 0).to_numpy()
    p1 = sub.frail_cfs5[s].mean()
    p0 = np.average(sub.frail_cfs5[n], weights=w[n])
    m = smf.glm(f"{outcome} ~ frail_cfs5 + {ADJ}", sub[n], family=sm.families.Poisson()).fit()
    return float(p1), float(p0), float(np.exp(m.params["frail_cfs5"]))
```

```python
"""Day 28.3: simple quantitative bias analysis for unmeasured frailty, with parameters from the
chart-review substudy (1,000 people; frailty recorded with sensitivity 0.85 and specificity 0.95)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.bias import (add_hospitalization, bias_factor, load_substudy, misclassification_correct,  # noqa: E402
                           substudy_parameters)
from corridor.db import connect  # noqa: E402
from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import fit_ps, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

t = add_hospitalization(load(), connect())
_, e = fit_ps(t)
w = weights(e, t.start, "att")
sub = load_substudy(t)
ws = w[sub.index.to_numpy()]
print(f"substudy: {sub.person_id.nunique()} people, {len(sub):,} person-trials, {int(sub.start.sum())} starts")
print(f"{'outcome':<16}{'p1':>6}{'p0':>6}{'p1*':>6}{'p0*':>6}{'RR(U,Y)':>9}{'bias':>7}{'observed':>10}{'corrected':>11}")
for y in ("hosp24", "kf24", "death24"):
    p1, p0, rr_ud = substudy_parameters(sub, y, ws)
    c1, c0 = misclassification_correct(p1, 0.85, 0.95), misclassification_correct(p0, 0.85, 0.95)
    b = bias_factor(rr_ud, c1, c0)
    q1, q0 = outcome_model(t, OUTCOME_FORMULA.replace("kf24", y))
    rr = aipw(t[y], t.start, e, q1, q0, t.person_id, "att")["rr"]
    print(f"{y:<16}{p1:>6.3f}{p0:>6.3f}{c1:>6.3f}{c0:>6.3f}{rr_ud:>9.2f}{b:>7.3f}{rr:>10.2f}{rr / b:>11.2f}")
print("p1, p0: recorded frailty in starters and in ATT-weighted non-starters; * = corrected for misclassification")
```

```text
substudy: 890 people, 9,247 person-trials, 103 starts
outcome             p1    p0   p1*   p0*  RR(U,Y)   bias  observed  corrected
hosp24           0.126 0.169 0.095 0.149     1.66  0.968      0.95       0.98
kf24             0.126 0.169 0.095 0.149     3.05  0.916      0.80       0.87
death24          0.126 0.169 0.095 0.149     1.23  0.988      0.95       0.96
p1, p0: recorded frailty in starters and in ATT-weighted non-starters; * = corrected for misclassification
```

Of the 1,000 substudy people, 890 were in at least one trial (103 starts). After correcting for misclassification, 9.5% of starters were frail against 14.9% of weighted non-starters. Frailty raises the risk of hospitalization by 66%, so the negative control's bias factor is 0.968, and the corrected negative control is 0.98, close to 1. **Frailty explains the negative control signal.** That is evidence the bias analysis is about the right confounder.

For kidney failure, the substudy estimates a frailty risk ratio of 3.05, and the correction moves the estimate from 0.80 to 0.87. Hold that thought: 3.05 is based on the 30 people in the substudy who had kidney failure.

---

## 28.4 Probabilistic bias analysis (35 min)

A single corrected number hides two kinds of uncertainty: the substudy's parameters are estimates, and so is the original ratio. **Probabilistic bias analysis** samples both: resample substudy people, recompute p1, p0 and RR(U,Y), correct for misclassification, draw the observed ratio from its sampling distribution, correct, and repeat 500 times.

```python
def probabilistic_qba(rr, se_log, sub, outcome, w, reps=2000, seed=2028, se=0.85, sp=0.95):
    """Probabilistic bias analysis: resample substudy people (parameter uncertainty), correct the
    prevalences for misclassification, divide a random draw of the observed ratio (sampling error)
    by the bias factor. Returns the corrected ratios."""
    rng = np.random.default_rng(seed)
    people = sub.person_id.unique()
    idx = {p: i for p, i in sub.groupby("person_id").indices.items()}
    out = []
    for _ in range(reps):
        rows = np.concatenate([idx[p] for p in rng.choice(people, len(people))])
        b = sub.iloc[rows]
        p1, p0, rr_ud = substudy_parameters(b, outcome, w[rows])
        p1, p0 = misclassification_correct(p1, se, sp), misclassification_correct(p0, se, sp)
        out.append(np.exp(np.log(rr) + rng.normal(0, se_log)) / bias_factor(rr_ud, p1, p0))
    return np.array(out)
```

```python
"""Day 28.4: probabilistic bias analysis - carry the substudy's uncertainty into the corrected estimate."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.bias import add_hospitalization, load_substudy, probabilistic_qba  # noqa: E402
from corridor.db import connect  # noqa: E402
from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import fit_ps, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

t = add_hospitalization(load(), connect())
_, e = fit_ps(t)
w = weights(e, t.start, "att")
sub = load_substudy(t)
print(f"{'outcome':<10}{'observed (95% CI)':>22}{'bias-corrected median (95% simulation interval)':>50}")
for y in ("hosp24", "kf24"):
    q1, q0 = outcome_model(t, OUTCOME_FORMULA.replace("kf24", y))
    r = aipw(t[y], t.start, e, q1, q0, t.person_id, "att")
    c = probabilistic_qba(r["rr"], r["se_log"], sub, y, w[sub.index.to_numpy()], reps=500)
    lo, med, hi = np.quantile(c, [0.025, 0.5, 0.975])
    print(f"{y:<10}{r['rr']:>9.2f} ({r['lo']:.2f}-{r['hi']:.2f}){med:>27.2f} ({lo:.2f}-{hi:.2f})")
```

```text
outcome        observed (95% CI)   bias-corrected median (95% simulation interval)
hosp24         0.95 (0.86-1.06)                       0.99 (0.88-1.10)
kf24           0.80 (0.60-1.06)                       0.89 (0.63-1.30)
```

The negative control centres on 0.99 (0.88 to 1.10), consistent with no effect once frailty is accounted for. Kidney failure's corrected interval is wide, 0.89 (0.63 to 1.30), wider than the uncorrected 0.60 to 1.06: the substudy knows little about frailty and kidney failure. Honest bias analysis often makes intervals wider. That is the point: they now include the uncertainty about the bias.

> **Why it matters at work:** "residual confounding cannot be ruled out" no longer satisfies reviewers. The CDA-AMC reporting guidance asks for the expected direction and size of each bias. Negative controls, E-values and QBA are how you give them. In a submission, a validation substudy is often the strongest answer you can give to an unmeasured confounder.
>
> **Where you'll meet this:** the sensitivity section of RWE studies; `EValue` and `episensr` in R; FDA and EMA RWE guidance on bias; Lash, Fox and Fink's *Applying Quantitative Bias Analysis to Epidemiologic Data*

---

## 28.5 Truth check (30 min)

The generator knows everyone's frailty. Add the true frailty to both models and compare:

```python
"""Day 28 truth check: what would adjusting for the TRUE frailty have done, and where is the truth?
Also: the substudy's frailty-outcome risk ratios next to the same ratios in all 9,805 people."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.api as sm  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.bias import ADJ, add_hospitalization  # noqa: E402
from corridor.db import connect  # noqa: E402
from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import PS_FORMULA, fit_ps  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402
from corridor.tte import load  # noqa: E402

t = add_hospitalization(load(), connect())
f = duckdb.sql(f"SELECT person_id, (frailty > 1.6)::INT AS frail FROM read_csv('{TRUTH}/rwe_truth.csv')").df()
t = t.merge(f, on="person_id")
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
d = t.assign(trial=t.trial.astype(int)).merge(tr, on=["person_id", "trial"]).query("start == 1")
print(f"{'outcome':<10}{'as analysed':>12}{'+ true frailty':>16}{'truth':>8}")
for y in ("kf24", "death24", "hosp24"):
    out = []
    for extra in ("", " + frail"):
        _, e = fit_ps(t, PS_FORMULA + extra)
        q1, q0 = outcome_model(t, OUTCOME_FORMULA.replace("kf24", y) + extra)
        out.append(aipw(t[y], t.start, e, q1, q0, None, "att")["rr"])
    true = f"{d[y + '_start'].mean() / d[y + '_no_start'].mean():>8.2f}" if y != "hosp24" else f"{'1 (~)':>8}"
    print(f"{y:<10}{out[0]:>12.2f}{out[1]:>16.2f}{true}")
print(f"\ntrue frailty: starters {t.frail[t.start == 1].mean():.3f}, non-starters {t.frail[t.start == 0].mean():.3f}")
n = t[t.start == 0]
print("frailty-outcome risk ratio in non-starters, all 9,805 people (true frailty), clustered 95% CI:")
for y in ("kf24", "death24", "hosp24"):
    m = smf.glm(f"{y} ~ frail + {ADJ}", n, family=sm.families.Poisson()).fit(
        cov_type="cluster", cov_kwds={"groups": pd.factorize(n.person_id)[0]})
    lo, hi = np.exp(m.conf_int().loc["frail"])
    print(f"  {y:<10}{np.exp(m.params['frail']):.2f} ({lo:.2f}-{hi:.2f})   people with the outcome: {n[n[y] == 1].person_id.nunique():,}")
```

```text
outcome    as analysed  + true frailty   truth
kf24              0.80            0.79    0.77
death24           0.95            0.96    0.90
hosp24            0.95            1.00   1 (~)

true frailty: starters 0.082, non-starters 0.147
frailty-outcome risk ratio in non-starters, all 9,805 people (true frailty), clustered 95% CI:
  kf24      0.99 (0.65-1.52)   people with the outcome: 258
  death24   1.22 (1.03-1.45)   people with the outcome: 1,003
  hosp24    1.80 (1.68-1.93)   people with the outcome: 2,981
```

Adjusting for true frailty moves the negative control exactly to 1.00, confirming the diagnosis of 28.1–28.4. It barely moves kidney failure (0.80 to 0.79), because in the whole extract frailty has **no** association with kidney failure (risk ratio 0.99). The substudy's 3.05 was a chance finding from 30 people, and the simple correction of 28.3 moved kidney failure the wrong way (0.80 to 0.87, truth 0.77). The probabilistic interval (0.63 to 1.30) was honest about how little the substudy knew.

Two lessons. A bias analysis is only as good as its parameters, so report their sources and uncertainty. And the remaining gap for death (0.95–0.96 against a true 0.90) is not frailty either: some other confounding remains. The lab eGFR is a noisy snapshot of true kidney function, so part of the confounding by kidney function is still there after adjustment.

---

## 28.6 E-values done wrong (20 min)

**Bug of the day.** The E-value formula, pasted from the paper, applied to the protective AIPW ATE:

```python
"""Day 28 bug of the day: two ways to get an E-value wrong for a protective effect."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.bias import e_value  # noqa: E402

rr, lo, hi = 0.62, 0.44, 0.89                                      # AIPW ATE, Day 25


def naive(r):
    return r + np.sqrt(r * (r - 1))                                # the formula, pasted from the paper


with np.errstate(invalid="ignore"):
    print(f"formula applied to 0.62 directly: {naive(rr)}")
print(f"... and to the CI limit far from 1 (0.44 -> 1/0.44): {naive(1 / lo):.2f}")
print(f"correct: point {e_value(rr, lo, hi)[0]:.2f}, CI {e_value(rr, lo, hi)[1]:.2f} (from the limit closest to 1, 0.89)")
```

```text
formula applied to 0.62 directly: nan
... and to the CI limit far from 1 (0.44 -> 1/0.44): 3.97
correct: point 2.61, CI 1.50 (from the limit closest to 1, 0.89)
```

Applied to 0.62 directly, the formula takes the square root of a negative number and returns `nan`, which a report template prints as an empty cell. The second error is subtler: computing the CI's E-value from the limit **far** from 1 (0.44) gives 3.97 and makes the result look 2.6 times more robust than it is (1.50). Protective ratios are inverted first, and the CI's E-value always uses the limit closest to 1. `tests/test_days_27_29.py` checks both.

**Try it (15 min).** Build a tipping-point table for the kidney failure estimate: for confounders with risk ratios 1.5 to 10 with the outcome and prevalences from 0% to 10% in starters (15% in non-starters), what would the corrected ratio be? Which combinations reach 1?

<details><summary>Solution</summary>

```python
"""Day 28 try it: a tipping-point table - which confounders would move the kidney failure estimate to 1?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.bias import bias_factor  # noqa: E402

rr = 0.80                                                          # AIPW, effect in starters
p0 = 0.15                                                          # prevalence in weighted non-starters
print(f"corrected ratio for observed {rr} (U less common in starters; p0 = {p0})")
print(f"{'RR(U,Y)':>9}" + "".join(f"{'p1 = ' + format(p1, '.2f'):>12}" for p1 in (0.10, 0.05, 0.0)))
for rr_ud in (1.5, 2, 3, 5, 10):
    print(f"{rr_ud:>9}" + "".join(f"{rr / bias_factor(rr_ud, p1, p0):>12.2f}" for p1 in (0.10, 0.05, 0.0)))
print("\nand if U were MORE common in starters (p1 = 0.30, p0 = 0.15):")
print("".join(f"  RR(U,Y) {r}: {rr / bias_factor(r, 0.30, 0.15):.2f}" for r in (1.5, 2, 3)))
```

```text
corrected ratio for observed 0.8 (U less common in starters; p0 = 0.15)
  RR(U,Y)   p1 = 0.10   p1 = 0.05   p1 = 0.00
      1.5        0.82        0.84        0.86
        2        0.84        0.88        0.92
        3        0.87        0.95        1.04
        5        0.91        1.07        1.28
       10        0.99        1.30        1.88

and if U were MORE common in starters (p1 = 0.30, p0 = 0.15):
  RR(U,Y) 1.5: 0.75  RR(U,Y) 2: 0.71  RR(U,Y) 3: 0.65
```

To reach 1, a confounder needs a risk ratio of about 3 with kidney failure *and* to be absent from starters while present in 15% of non-starters, or a risk ratio of 5 with a prevalence gap of 10 points. If the confounder were more common in starters, the true effect would be even stronger. A tipping-point table lets a clinical reviewer find the plausible region on their own.

</details>

---

## 28.7 Mini-project: the sensitivity section (45 min)

Write the sensitivity section of the RWE report to `docs/m3_sensitivity.md`: the main estimates, their E-values, the substudy's bias parameters, the corrected estimates, and a paragraph of interpretation.

```python
"""Day 28 mini-project: the sensitivity analysis section of the RWE report, as docs/m3_sensitivity.md."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.bias import (add_hospitalization, bias_factor, e_value, load_substudy,  # noqa: E402
                           misclassification_correct, substudy_parameters)
from corridor.db import ROOT, connect  # noqa: E402
from corridor.dr import OUTCOME_FORMULA, aipw, outcome_model  # noqa: E402
from corridor.ps import fit_ps, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

t = add_hospitalization(load(), connect())
_, e = fit_ps(t)
w = weights(e, t.start, "att")
sub = load_substudy(t)
res = {}
for y in ("kf24", "death24", "hosp24"):
    q1, q0 = outcome_model(t, OUTCOME_FORMULA.replace("kf24", y))
    r = aipw(t[y], t.start, e, q1, q0, t.person_id, "att")
    p1, p0, rr_ud = substudy_parameters(sub, y, w[sub.index.to_numpy()])
    b = bias_factor(rr_ud, misclassification_correct(p1, 0.85, 0.95), misclassification_correct(p0, 0.85, 0.95))
    res[y] = (r, e_value(r["rr"], r["lo"], r["hi"]), rr_ud, b)
lines = ["# Sensitivity to unmeasured confounding", "",
         "Effect of starting Renavex in the people who started it (AIPW), 24 months.", "",
         "| Outcome | Ratio (95% CI) | E-value (point / CI) | Frailty-outcome RR (substudy) | Frailty-corrected ratio |",
         "|---|---|---|---|---|"]
names = {"kf24": "Kidney failure", "death24": "Death", "hosp24": "Hospitalization (negative control)"}
for y, (r, (ep, ec), rr_ud, b) in res.items():
    lines.append(f"| {names[y]} | {r['rr']:.2f} ({r['lo']:.2f}-{r['hi']:.2f}) | {ep:.2f} / {ec:.2f} | {rr_ud:.2f} | {r['rr'] / b:.2f} |")
r = res["hosp24"][0]
lines += ["", f"The negative control outcome suggests residual confounding of modest size (ratio {r['rr']:.2f}, "
          f"95% CI {r['lo']:.2f}-{r['hi']:.2f}), consistent with starters being less frail. Correcting for frailty "
          "with parameters from the chart-review substudy moves the negative control towards 1. "
          f"An unmeasured confounder would need risk ratios of {res['kf24'][1][0]:.2f} with both starting Renavex "
          "and kidney failure to explain the point estimate away; the confidence interval already includes 1."]
open(os.path.join(ROOT, "docs", "m3_sensitivity.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
print("\n".join(lines))
```

```text
# Sensitivity to unmeasured confounding

Effect of starting Renavex in the people who started it (AIPW), 24 months.

| Outcome | Ratio (95% CI) | E-value (point / CI) | Frailty-outcome RR (substudy) | Frailty-corrected ratio |
|---|---|---|---|---|
| Kidney failure | 0.80 (0.60-1.06) | 1.82 / 1.00 | 3.05 | 0.87 |
| Death | 0.95 (0.78-1.16) | 1.29 / 1.00 | 1.23 | 0.96 |
| Hospitalization (negative control) | 0.95 (0.86-1.06) | 1.28 / 1.00 | 1.66 | 0.98 |

The negative control outcome suggests residual confounding of modest size (ratio 0.95, 95% CI 0.86-1.06), consistent with starters being less frail. Correcting for frailty with parameters from the chart-review substudy moves the negative control towards 1. An unmeasured confounder would need risk ratios of 1.82 with both starting Renavex and kidney failure to explain the point estimate away; the confidence interval already includes 1.
```

Add, by hand, one sentence the generated paragraph cannot know: the substudy's frailty–kidney failure estimate rests on 30 people, so the corrected kidney failure ratio is uncertain (probabilistic interval 0.63 to 1.30).

**Check it in R** (by hand; the `EValue` package on CRAN computes the same quantities):

```r
# Day 28: E-values and the bias factor by hand in R (the EValue package on CRAN does the same).
e_value <- function(rr) { rr <- ifelse(rr < 1, 1 / rr, rr); rr + sqrt(rr * (rr - 1)) }
bias_factor <- function(rr_ud, p1, p0) (p1 * (rr_ud - 1) + 1) / (p0 * (rr_ud - 1) + 1)
cat(sprintf("E-value, kidney failure ATT 0.80: %.2f; ATE 0.62: %.2f, its CI limit 0.89: %.2f\n",
            e_value(0.797), e_value(0.62), e_value(0.89)))
fix <- function(p, se = 0.85, sp = 0.95) (p + sp - 1) / (se + sp - 1)
cat(sprintf("hospitalization: bias factor %.3f, corrected ratio %.2f\n",
            bias_factor(1.66, fix(0.126), fix(0.169)), 0.953 / bias_factor(1.66, fix(0.126), fix(0.169))))
```

```text
E-value, kidney failure ATT 0.80: 1.82; ATE 0.62: 2.61, its CI limit 0.89: 1.50
hospitalization: bias factor 0.968, corrected ratio 0.98
```

### 28.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 28: negative controls, E-values and quantitative bias analysis"
```

### Day 28 checklist

- [ ] I choose a negative control outcome that shares the suspected confounders but cannot be affected by the treatment
- [ ] I use negative controls to detect bias, not to "calibrate" it away
- [ ] I compute E-values correctly for protective effects and for the CI limit closest to 1
- [ ] I correct for an unmeasured confounder with parameters from a validation substudy, including misclassification
- [ ] I report the uncertainty of the bias parameters with a probabilistic bias analysis

## Bloc français (30 min)

**Thème : l'analyse de sensibilité.**

> L'issue témoin négative, l'hospitalisation, ne peut pas être modifiée par le Renavex. Pourtant, son rapport de risques ajusté est de 0,95 : il reste un facteur de confusion non mesuré, probablement la fragilité. La valeur E indique la force minimale qu'un tel facteur devrait avoir pour expliquer entièrement le résultat. L'analyse de biais quantitative utilise une sous-étude de validation pour corriger l'estimation.

| Français | English |
|---|---|
| l'issue témoin négative | the negative control outcome |
| la confusion résiduelle | residual confounding |
| le facteur de confusion non mesuré | the unmeasured confounder |
| la valeur E | the E-value |
| l'analyse de biais quantitative | quantitative bias analysis |
| la sous-étude de validation | the validation substudy |
| la fragilité | frailty |
| l'erreur de classification | misclassification |
| la sensibilité / la spécificité | sensitivity / specificity |
| le facteur de biais | the bias factor |
| le point de bascule | the tipping point |
| l'analyse probabiliste | probabilistic analysis |

**Exercices**

1. Translate: "Frailty explains the signal from the negative control."
2. Translate: « Une analyse de biais n'est valable que si ses paramètres le sont. »
3. In three French sentences, explain what an E-value of 1.82 means for the kidney failure estimate.

<details><summary>Réponses</summary>

1. *La fragilité explique le signal de l'issue témoin négative.*
2. "A bias analysis is only as valid as its parameters."
3. Example: *Pour annuler l'effet estimé, un facteur de confusion non mesuré devrait multiplier par 1,82 le risque d'insuffisance rénale. Il devrait aussi être associé au début du Renavex avec la même force. Les cliniciens peuvent juger si un tel facteur est plausible.*

</details>

---

# DAY 29 — RWE Standards: Protocols, Reporting and Data Fitness

The best analysis is worth little if a reviewer cannot see what was done, why, and whether it was decided before the results were known. Canada has its own reporting standard for real-world evidence, written by CDA-AMC with Health Canada and INESSS. Today you map your Module 3 work onto it, write the protocol in the internationally harmonized HARPER structure, assess whether the data are fit for purpose, draw the design diagram reviewers expect, and see in numbers why pre-specification matters.

| Time | Block |
|---|---|
| 0:00 – 0:45 | 29.1 The standards: CDA-AMC, HARPER, RECORD-PE |
| 0:45 – 1:25 | 29.2 Is the data fit for purpose? |
| 1:25 – 1:40 | Break |
| 1:40 – 2:10 | 29.3 The design diagram |
| 2:10 – 2:50 | 29.4 Twenty-four defensible analyses |
| 2:50 – 3:05 | Break |
| 3:05 – 3:35 | 29.5 Truth check |
| 3:35 – 3:55 | 29.6 Checking a protocol against the guidance |
| 3:55 – 4:50 | 29.7 Mini-project: the Module 3 protocol |
| 4:50 – 5:00 | 29.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 29.1 The standards: CDA-AMC, HARPER, RECORD-PE (45 min)

Three documents cover most of what a Canadian RWE study will be judged against.

**CDA-AMC *Guidance for Reporting Real-World Evidence* (May 2023).** Written by CADTH (now CDA-AMC) with Health Canada and INESSS, for studies submitted to regulators and HTA bodies. It is organized in 12 reporting sections, with a recommendations checklist:

| # | Section |
|---|---|
| 1 | Research questions and study design |
| 2 | Setting and context |
| 3 | Data specifications: access, cleaning methods, linkage |
| 4 | Data sources, data dictionary and variables |
| 5 | Participants |
| 6 | Exposure definitions and comparators |
| 7 | Outcomes |
| 8 | Bias, confounding, and effect modifiers or subgroup effects |
| 9 | Statistical methods |
| 10 | Study findings |
| 11 | Interpretation and generalizability |
| 12 | Limitations |

Recommendations worth knowing by heart:

- **Data provenance.** Describe the data's origin, custodians and transformations, the database version, and data quality such as completeness.
- **Protocol.** Register an *a priori* protocol on a public platform; the guidance names the Real-World Evidence Registry, ClinicalTrials.gov and the EU PAS Register. Log every deviation with its date and reason.
- **Bias.** For each bias, state its expected direction and size, and say which biases could not be addressed.
- **Effect modification.** At a minimum, look at age, sex and race or ethnicity.
- **Time-related bias.** Consider target trial emulation to avoid immortal time and selection bias (Days 22–23).

**HARPER** (HARmonized Protocol Template to Enhance Reproducibility, a joint ISPE/ISPOR task force, 2022) is a protocol template for RWE studies of treatment effects, combining text, structured tables and a design diagram. It asks investigators to state the estimand, data provenance, design parameters and analysis choices precisely enough for someone else to reproduce the study.

**RECORD-PE** (BMJ 2018) extends the STROBE and RECORD reporting checklists to pharmacoepidemiology studies using routinely collected data: how drug exposure was defined from dispensings, new-user designs, how confounding by indication was handled.

The three overlap. Write the protocol in HARPER order, check it against the CDA-AMC sections, and report the finished study with RECORD-PE.

---

## 29.2 Is the data fit for purpose? (40 min)

A dataset is not good or bad; it is fit or unfit for a particular question. For this study, the key variables are the eGFR at time zero (eligibility and the strongest confounder), albuminuria, dispensings (exposure) and kidney failure (outcome). Measure their completeness and timeliness:

```python
"""Day 29.2: is the extract fit for purpose? Completeness and timeliness of the variables the study rests on."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT, connect  # noqa: E402
from corridor.rwe import D  # noqa: E402

con = connect()
q = lambda s: con.sql(s).fetchall()[0]  # noqa: E731
n = q(f"SELECT count(*) FROM read_csv('{D}/rwe_persons.csv')")[0]
rows = []
for k, month in ((0, "2026-01-01"), (6, "2026-07-01"), (11, "2026-12-01")):
    c = q(f"""
        SELECT avg((e.last IS NOT NULL AND e.last >= DATE '{month}' - INTERVAL 365 DAY)::INT),
               avg((u.last IS NOT NULL AND u.last >= DATE '{month}' - INTERVAL 365 DAY)::INT),
               median(date_diff('day', e.last, DATE '{month}'))
        FROM read_csv('{D}/rwe_persons.csv') p
        LEFT JOIN (SELECT person_id, max(lab_date) AS last FROM read_csv('{D}/rwe_labs.csv')
                   WHERE test = 'egfr' AND lab_date < DATE '{month}' GROUP BY 1) e USING (person_id)
        LEFT JOIN (SELECT person_id, max(lab_date) AS last FROM read_csv('{D}/rwe_labs.csv')
                   WHERE test = 'uacr' AND lab_date < DATE '{month}' GROUP BY 1) u USING (person_id)""")
    rows.append({"trial month": k, "eGFR in the last 365 days": f"{c[0]:.1%}", "UACR in the last 365 days": f"{c[1]:.1%}",
                 "median days since last eGFR": int(c[2])})
tab = pd.DataFrame(rows)
print(f"{n:,} people in the extract")
print(tab.to_string(index=False))
gap = q(f"""SELECT median(d), quantile_cont(d, 0.9) FROM (
        SELECT date_diff('day', lag(lab_date) OVER (PARTITION BY person_id ORDER BY lab_date), lab_date) AS d
        FROM read_csv('{D}/rwe_labs.csv') WHERE test = 'egfr') WHERE d IS NOT NULL""")
print(f"\ndays between eGFR tests: median {gap[0]:.0f}, 90th percentile {gap[1]:.0f}")
disp = con.sql(f"SELECT drug, count(*) AS n, min(dispense_date) AS first, max(dispense_date) AS last, "
               f"mode(days_supply) AS usual_supply FROM read_csv('{D}/rwe_dispensations.csv') GROUP BY 1 ORDER BY 1").df()
print(disp.to_string(index=False))
ev = con.sql(f"SELECT event, count(*) AS n, min(event_date) AS first, max(event_date) AS last "
             f"FROM read_csv('{D}/rwe_events.csv') GROUP BY 1 ORDER BY 1").df()
print(ev.to_string(index=False))
tab.to_csv(os.path.join(ROOT, "docs", "data_fitness.csv"), index=False)
```

```text
9,805 people in the extract
 trial month eGFR in the last 365 days UACR in the last 365 days  median days since last eGFR
           0                    100.0%                     79.8%                           84
           6                     99.9%                     81.4%                           84
          11                     98.8%                     66.3%                           87

days between eGFR tests: median 145, 90th percentile 271
   drug     n      first       last  usual_supply
renavex 27731 2026-01-01 2028-12-28            90
  sglt2  6667 2026-01-01 2028-12-28            90
          event    n      first       last
          death 1302 2026-01-01 2028-12-28
hospitalization 4570 2026-01-01 2028-12-28
 kidney_failure  438 2026-01-04 2028-12-24
```

eGFR is nearly complete at every trial start (99–100% within a year; median 84 days old), but tests are 145 days apart on average, so the "current" eGFR in a trial month can be months stale. UACR is the weak point: 66–81% of people have a result within a year. People with no UACR result were coded "no albuminuria", and an old result can be out of date: misclassification of a confounder, the kind of measurement error Day 28's truth check pointed to. Dispensings and events cover 2026–2028 with 90-day supplies. A fitness table like this belongs in section 3 of the CDA-AMC report, and its limitations in section 12.

**Check it in R:**

```r
# Day 29: the data-fitness numbers again in R (eGFR and UACR completeness at the first trial month).
suppressPackageStartupMessages({ library(DBI); library(duckdb) })
con <- dbConnect(duckdb(shared_home = FALSE))
labs <- dbGetQuery(con, "SELECT * FROM read_csv('data/rwe_labs.csv')")
people <- dbGetQuery(con, "SELECT person_id FROM read_csv('data/rwe_persons.csv')")
dbDisconnect(con, shutdown = TRUE)
t0 <- as.Date("2026-01-01")
recent <- function(test) {
  l <- labs[labs$test == test & labs$lab_date < t0 & labs$lab_date >= t0 - 365, ]
  mean(people$person_id %in% l$person_id)
}
cat(sprintf("eGFR in the last 365 days: %.1f%%; UACR: %.1f%%\n", 100 * recent("egfr"), 100 * recent("uacr")))
eg <- labs[labs$test == "egfr", ]
eg <- eg[order(eg$person_id, eg$lab_date), ]
gaps <- as.numeric(unlist(tapply(eg$lab_date, eg$person_id, function(d) diff(sort(d)))))
cat(sprintf("days between eGFR tests: median %.0f, 90th percentile %.0f\n", median(gaps), quantile(gaps, 0.9)))
```

```text
eGFR in the last 365 days: 100.0%; UACR: 79.8%
days between eGFR tests: median 145, 90th percentile 271
```

---

## 29.3 The design diagram (30 min)

HARPER and the CDA-AMC guidance both ask for a diagram that places every window relative to time zero: eligibility look-backs, covariate assessment, exposure, follow-up. Reviewers find immortal time and covariates measured after time zero in seconds on a diagram, and in hours in prose.

```python
"""Day 29.3: the study design diagram that HARPER and the CDA-AMC guidance ask for (one trial shown)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402

bars = [  # (label, start month, end month relative to time zero, colour)
    ("Eligibility: no Renavex ever before (2025 users excluded)", -84, 0, "#a78bfa"),
    ("Eligibility: eGFR 20-60, latest test in the last 12 months", -12, 0, "#a78bfa"),
    ("Covariates: diagnoses, drugs, hospital stays (warehouse 2019-2025)", -84, 0, "#22b8cf"),
    ("Covariates: latest eGFR and UACR, SGLT2 use", -12, 0, "#22b8cf"),
    ("Exposure: first Renavex dispensing in the trial month (vs none)", 0, 1, "#3ecf8e"),
    ("Follow-up: kidney failure, death, hospitalization", 0, 24, "#f5a524"),
]
fig, ax = plt.subplots(figsize=(9, 3.6))
for i, (label, a, b, c) in enumerate(bars[::-1]):
    ax.barh(i, b - a, left=a, color=c, height=0.55)
    ax.text(-86, i, label, ha="right", va="center", fontsize=8.5)
ax.axvline(0, color="black", lw=1.2)
ax.text(0, len(bars) - 0.35, "Day 0: first day of trial month k\n(k = 0..11, Jan-Dec 2026)", ha="center", fontsize=8)
ax.set_xlim(-86, 26)
ax.set_xticks([-84, -12, 0, 12, 24])
ax.set_xticklabels(["2019\n(history starts)", "-12", "0", "+12", "+24"])
ax.set_xlabel("months relative to time zero")
ax.set_yticks([])
ax.spines[["top", "right", "left"]].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day29_design_diagram.png"), dpi=150, bbox_inches="tight")
print("wrote figures/day29_design_diagram.png")
```

![Study design diagram](figures/day29_design_diagram.png)

Every bar ends at or before day 0 except exposure (the trial month) and follow-up. A covariate bar that crossed day 0 would be adjusting for something the treatment could affect.

---

## 29.4 Twenty-four defensible analyses (40 min)

**Bug of the day.** Every analysis involves choices that are each defensible: how recent the eGFR must be, how to model it, which provinces, which weights. Run all 24 combinations and report the one that looks best:

```python
"""Day 29 bug of the day: choosing the analysis after seeing the results. 24 defensible specifications,
then report the most favourable one."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import itertools  # noqa: E402

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.ps import PS_FORMULA, fit_ps, weighted_risks, weights  # noqa: E402
from corridor.tte import load  # noqa: E402

t = load()
choices = {"eGFR window": {"365 days": 365, "180 days": 180},
           "eGFR in the PS": {"spline": PS_FORMULA, "linear": PS_FORMULA.replace("cr(egfr, df=4)", "egfr")},
           "province": {"both": None, "Ontario": 0},
           "weights": {"ATE": "ate", "ATT": "att", "overlap": "overlap"}}
rows = []
for combo in itertools.product(*[list(v.items()) for v in choices.values()]):
    (wl, win), (pl, f), (prl, prov), (wtl, kind) = combo
    d = t[t.egfr_age_days <= win]
    if prov is not None:
        d = d[d.qc == prov]
    d = d.reset_index(drop=True)
    _, e = fit_ps(d, f.replace(" + qc", "") if prov is not None else f)
    r1, r0 = weighted_risks(d.kf24, d.start, weights(e, d.start, kind))
    rows.append({"eGFR window": wl, "eGFR in PS": pl, "province": prl, "weights": wtl, "starts": int(d.start.sum()),
                 "ratio": round(r1 / r0, 2)})
s = pd.DataFrame(rows).sort_values("ratio").reset_index(drop=True)
s.to_csv(os.path.join(ROOT, "docs", "specification_curve.csv"), index=False)
print(f"{len(s)} specifications: ratios from {s.ratio.min():.2f} to {s.ratio.max():.2f}, median {s.ratio.median():.2f}")
print("\nthe three most favourable:")
print(s.head(3).to_string(index=False))
pre = s.query("`eGFR window` == '365 days' and `eGFR in PS` == 'spline' and province == 'both' and weights == 'overlap'")
print(f"\nthe pre-specified analysis (365 days, spline, both provinces, overlap): {pre.ratio.iloc[0]:.2f} "
      f"(rank {pre.index[0] + 1} of {len(s)})")
```

```text
24 specifications: ratios from 0.62 to 0.81, median 0.73

the three most favourable:
eGFR window eGFR in PS province weights  starts  ratio
   365 days     spline  Ontario     ATE     632   0.62
   365 days     linear  Ontario     ATE     632   0.62
   365 days     linear     both     ATE    1041   0.65

the pre-specified analysis (365 days, spline, both provinces, overlap): 0.80 (rank 21 of 24)
```

The same data give ratios from 0.62 to 0.81. An analyst who explored and then wrote "Renavex reduced kidney failure by 38% (Ontario, ATE weights)" would not have made any single error. The error is in the selection. The pre-specified analysis (overlap weights, both provinces) ranks 21st of 24, the least impressive. That is why the guidance asks for a registered protocol and a deviation log, and why changes made **after seeing results** must be flagged.

> **Why it matters at work:** reviewers increasingly ask whether an RWE study was registered, and a sponsor study without a protocol is weighted down. Analysts on the receiving side (CDA-AMC, INESSS, ICES) check the submission against its registered protocol. A specification curve like this one is also a strong sensitivity analysis: it shows the whole range, not one chosen point.
>
> **Where you'll meet this:** the Real-World Evidence Registry and EU PAS Register; "multiverse" or specification-curve analyses; CDA-AMC reviewer comments on submitted RWE

---

## 29.5 Truth check (30 min)

Each of the 24 specifications targets its own population and estimand, so each has its own truth:

```python
"""Day 29 truth check: each of the 24 specifications against the truth for ITS population and estimand.
How far is the 'best-looking' result from the truth, compared with the pre-specified one?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.ps import PS_FORMULA, fit_ps  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402
from corridor.tte import load  # noqa: E402

s = pd.read_csv(os.path.join(ROOT, "docs", "specification_curve.csv"))
t = load()
tr = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
truths = []
for _, r in s.iterrows():
    d = t[t.egfr_age_days <= (365 if r["eGFR window"] == "365 days" else 180)]
    if r.province == "Ontario":
        d = d[d.qc == 0]
    d = d.reset_index(drop=True)
    f = PS_FORMULA if r["eGFR in PS"] == "spline" else PS_FORMULA.replace("cr(egfr, df=4)", "egfr")
    _, e = fit_ps(d, f.replace(" + qc", "") if r.province == "Ontario" else f)
    m = d.assign(trial=d.trial.astype(int), e=e).merge(tr, on=["person_id", "trial"])
    h = {"ATE": np.ones(len(m)), "ATT": m.start.to_numpy(), "overlap": (m.e * (1 - m.e)).to_numpy()}[r.weights]
    truths.append(np.average(m.kf24_start, weights=h) / np.average(m.kf24_no_start, weights=h))
s["truth"] = np.round(truths, 2)
s["error"] = (s.ratio - s.truth).round(2)
print(s.head(3).to_string(index=False))
print("...")
pre = s[(s["eGFR window"] == "365 days") & (s["eGFR in PS"] == "spline") & (s.province == "both") & (s.weights == "overlap")]
print(pre.to_string(index=False, header=False))
print(f"\nmean absolute error over all 24: {s.error.abs().mean():.2f}; most favourable: {abs(s.error.iloc[0]):.2f}; "
      f"pre-specified: {abs(pre.error.iloc[0]):.2f}")
```

```text
eGFR window eGFR in PS province weights  starts  ratio  truth  error
   365 days     spline  Ontario     ATE     632   0.62   0.75  -0.13
   365 days     linear  Ontario     ATE     632   0.62   0.75  -0.13
   365 days     linear     both     ATE    1041   0.65   0.73  -0.08
...
365 days spline both overlap 1041 0.8 0.73 0.07

mean absolute error over all 24: 0.06; most favourable: 0.13; pre-specified: 0.07
```

The most favourable result (0.62) is the furthest from its truth (0.75, an error of 0.13). The pre-specified result is off by 0.07, and the average error across all 24 is 0.06. Choosing the best-looking result selects for estimates whose random error happened to point the "good" way. It is the winner's curse of Day 27 again, now applied to analysis choices.

---

## 29.6 Checking a protocol against the guidance (20 min)

A simple checker looks for each CDA-AMC section, plus five items both HARPER and the guidance ask for, in the headings and text of a Markdown protocol:

```python
CDA_SECTIONS = {
    "Research questions and study design": ["research question", "study design", "target trial"],
    "Setting and context": ["setting", "context"],
    "Data specifications: access, cleaning, linkage": ["data access", "linkage", "cleaning"],
    "Data sources, data dictionary, variables": ["data source", "data dictionary"],
    "Participants": ["participants", "eligibility"],
    "Exposure definitions and comparators": ["exposure", "comparator"],
    "Outcomes": ["outcome"],
    "Bias, confounding, effect modifiers or subgroups": ["confounding", "bias"],
    "Statistical methods": ["statistical methods", "analysis plan"],
    "Study findings": ["findings", "results"],
    "Interpretation and generalizability": ["interpretation", "generalizability"],
    "Limitations": ["limitations"],
}
EXTRA_ITEMS = {                                    # items HARPER and the CDA-AMC guidance both ask for
    "Registration": ["registered", "registration"],
    "Protocol deviations / amendments": ["deviation", "amendment"],
    "Design diagram": ["design diagram"],
    "Sensitivity analyses": ["sensitivity analys"],
    "Data fitness / quality": ["completeness", "fit for purpose", "fit-for-purpose"],
}


def check_protocol(text, sections=None):
    """For each required item, the first heading (## or ###) whose title or body mentions one of its words.
    Returns {item: heading or None}."""
    sections = sections or {**CDA_SECTIONS, **EXTRA_ITEMS}
    parts = re.split(r"^(#{1,3} .*)$", text, flags=re.M)
    blocks = [("(top)", parts[0])] + [(parts[i].lstrip("# ").strip(), parts[i + 1]) for i in range(1, len(parts), 2)]
    found = {}
    for item, words in sections.items():
        found[item] = next((h for h, body in blocks if any(w in (h + " " + body).lower() for w in words)), None)
    return found
```

**Try it (15 min).** Run the checker on the Day 22 protocol table (`docs/target_trial_protocol.md`). Which items are missing?

<details><summary>Solution</summary>

```python
"""Day 29 try it: run the CDA-AMC section checker on the Day 22 protocol table. What is missing?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import ROOT  # noqa: E402
from corridor.reporting import check_protocol  # noqa: E402

text = open(os.path.join(ROOT, "docs", "target_trial_protocol.md"), encoding="utf-8").read()
found = check_protocol(text)
for item, where in found.items():
    print(f"  {'ok ' if where else 'MISSING'}  {item}{'' if not where else '  <- ' + where}")
print(f"\n{sum(v is None for v in found.values())} of {len(found)} items missing")
```

```text
  ok   Research questions and study design  <- Target trial: Renavex and kidney failure in routine care
  MISSING  Setting and context
  MISSING  Data specifications: access, cleaning, linkage
  MISSING  Data sources, data dictionary, variables
  ok   Participants  <- Target trial: Renavex and kidney failure in routine care
  MISSING  Exposure definitions and comparators
  ok   Outcomes  <- Target trial: Renavex and kidney failure in routine care
  MISSING  Bias, confounding, effect modifiers or subgroups
  MISSING  Statistical methods
  MISSING  Study findings
  MISSING  Interpretation and generalizability
  MISSING  Limitations
  MISSING  Registration
  MISSING  Protocol deviations / amendments
  MISSING  Design diagram
  MISSING  Sensitivity analyses
  MISSING  Data fitness / quality

14 of 17 items missing
```

The target trial table covers the design, participants and outcomes, and little else: 14 of 17 items are missing. It even misses "study findings", because its results paragraph is headed "Result" and the checker looks for "results" or "findings". A keyword checker is a first pass that catches whole missing sections; it does not judge quality. The table remains the right first page; the protocol around it is today's mini-project.

</details>

---

## 29.7 Mini-project: the Module 3 protocol (55 min)

Write the Module 3 protocol in HARPER order, mapped to the 12 CDA-AMC sections, with numbers from earlier days and a deviation log, to `docs/rwe_protocol.md`. Then check it.

```python
"""Day 29 mini-project: the Module 3 study protocol in HARPER order, mapped to the CDA-AMC reporting
sections, with a deviation log - written to docs/rwe_protocol.md and checked."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.reporting import Deviation, check_protocol  # noqa: E402

est = pd.read_csv(os.path.join(ROOT, "docs", "m3_estimates.csv"))
fit = pd.read_csv(os.path.join(ROOT, "docs", "data_fitness.csv"))
ato = est.query("method == 'overlap weights'")["risk ratio"].iloc[0]
att = est.query("method == 'AIPW' and estimand == 'ATT'")["risk ratio"].iloc[0]
deviations = [
    Deviation("2026-11-26", "Statistical methods", "Primary estimand changed from all eligible (ATE) to starters (ATT) "
              "and the overlap population", "Poor overlap at high eGFR: ATE weights up to 8.5, ESS 439 of 1,041", True),
    Deviation("2026-11-26", "Exposure definitions", "Sustained strategies defined jointly with SGLT2 status",
              "Co-treatment changes the strategy being estimated", False),
    Deviation("2026-11-26", "Bias, confounding", "Frailty chart-review substudy added for bias analysis",
              "Negative control outcome suggested residual confounding", True)]
text = f"""# Renavex in routine care: an emulated target trial (protocol, HARPER order)

**Registration:** to be registered on the Real-World Evidence Registry before analysis (placeholder ID RWE-0000).
**Version:** 1.1 (see the amendments and deviations log).

## 1. Research question and objectives
Research question: does starting Renavex, compared with not starting, lower the 24-month risk of kidney failure
in adults with type 2 diabetes and CKD stage 3a-4 treated in routine care in Ontario and Quebec? Study design:
an emulated target trial with twelve monthly sequential trials (January-December 2026).

## 2. Setting and context
Setting: publicly funded care in Ontario (listing October 2025) and Quebec (listing February 2026).

## 3. Data sources and data specifications
Data source: the Corridor Health RWE extract (registry, labs, dispensations, events, 2026-2028) linked on person_id
to the 2019-2025 warehouse. Data access: analysts receive a de-identified extract; linkage and cleaning were done
by the data custodian. Data dictionary: docs/data_dictionary_cohort_base.md and the Module 3 file list.
Data fitness: an eGFR test in the previous 365 days for {fit.iloc[0, 1]} of people at the first trial month;
UACR for {fit.iloc[0, 2]} (completeness by trial month in docs/data_fitness.csv).

## 4. Participants
Eligibility at each trial start: alive, free of kidney failure, never dispensed Renavex, latest eGFR 20-60 within
12 months.

## 5. Exposure and comparator
Exposure: a first Renavex dispensing in the trial month. Comparator: no dispensing that month (usual care).

## 6. Outcomes
Primary outcome: kidney failure within 24 months. Secondary outcome: death. Negative control outcome: hospitalization.

## 7. Design diagram
See figures/day29_design_diagram.png (design diagram: eligibility, covariate and follow-up windows).

## 8. Confounding, bias and effect modification
Confounding is addressed by the propensity score and outcome models (DAG, Day 21). Bias from unmeasured frailty is
examined with a negative control outcome, E-values and quantitative bias analysis. Effect modification: pre-specified
subgroups (eGFR, albuminuria, province, age) and quarters of baseline risk.

## 9. Statistical methods (analysis plan)
Primary: overlap weights; secondary: AIPW for the effect in starters; persons resampled for CIs.
Sensitivity analyses: E-values, frailty QBA, alternative eGFR windows (pre-specified, all reported).

## 10. Results
Findings to date: overlap-weighted risk ratio {ato:.2f}; AIPW effect in starters {att:.2f} (docs/m3_estimates.csv).

## 11. Interpretation and generalizability
Results apply to the overlap population and starters (Table 1, Day 24), not to people with eGFR above 45.

## 12. Limitations
Unmeasured frailty; albuminuria measured with error; 24-month horizon only.

## Amendments and deviations
| Date | Section | Change | Reason | After seeing results? |
|---|---|---|---|---|
""" + "\n".join(d.row() for d in deviations) + "\n"
open(os.path.join(ROOT, "docs", "rwe_protocol.md"), "w", encoding="utf-8").write(text)
found = check_protocol(text)
print(f"docs/rwe_protocol.md: {sum(v is not None for v in found.values())} of {len(found)} items found")
for item, where in found.items():
    if where is None:
        print("  missing:", item)
print(f"deviations made after seeing results: {sum(d.after_seeing_results for d in deviations)} of {len(deviations)}")
```

```text
docs/rwe_protocol.md: 17 of 17 items found
deviations made after seeing results: 2 of 3
```

All 17 items are present. The deviation log is honest: two of the three changes were made after seeing results. The switch from ATE to the effect in starters is defensible (poor overlap at high eGFR), but it must be visible. Tomorrow's capstone turns this protocol into the full report. Before then, rewrite sections 8 and 12 in your own words, using Days 27 and 28: the subgroup findings, the negative control, and the frailty bias analysis with its limits.

### 29.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 29: RWE reporting standards, data fitness, design diagram, protocol"
```

### Day 29 checklist

- [ ] I can name the 12 sections of the CDA-AMC Guidance for Reporting Real-World Evidence
- [ ] I write protocols in HARPER order with a design diagram, and register them before analysis
- [ ] I assess data fitness: completeness and timeliness of the variables the question depends on
- [ ] I log every protocol deviation, with its date, reason, and whether results had been seen
- [ ] I report the range of defensible analyses, not the most favourable one

## Bloc français (30 min)

**Thème : les normes de déclaration des données probantes du monde réel.**

> Les lignes directrices de CDA-AMC sur la déclaration des données probantes du monde réel ont été rédigées avec Santé Canada et l'INESSS. Elles demandent un protocole enregistré avant l'analyse et la déclaration de tout écart au protocole. Les chercheurs doivent décrire la provenance et la qualité des données. Pour chaque biais, ils précisent la direction et l'ampleur attendues de son effet.

| Français | English |
|---|---|
| les données probantes du monde réel | real-world evidence |
| les données du monde réel | real-world data |
| le protocole enregistré | the registered protocol |
| l'écart au protocole | the protocol deviation |
| la provenance des données | data provenance |
| l'adéquation des données à l'usage prévu | data fitness for purpose |
| l'exhaustivité | completeness |
| le diagramme du devis | the design diagram |
| le devis de l'étude | the study design |
| la reproductibilité | reproducibility |
| la transparence | transparency |
| la liste de contrôle | the checklist |

**Exercices**

1. Translate: "Two of the three changes were made after seeing the results."
2. Translate: « Le DFGe est presque complet, mais l'albuminurie manque pour un patient sur cinq. »
3. In three French sentences, explain why the most favourable of 24 analyses should not be reported as the main result.

<details><summary>Réponses</summary>

1. *Deux des trois modifications ont été apportées après avoir vu les résultats.*
2. "eGFR is almost complete, but albuminuria is missing for one patient in five."
3. Example: *Chaque analyse comporte une erreur aléatoire. En choisissant la plus favorable, on choisit aussi celle dont l'erreur va dans le sens souhaité. Le résultat principal doit être celui que le protocole avait prévu avant l'analyse.*

</details>
