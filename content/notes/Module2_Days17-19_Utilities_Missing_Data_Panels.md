**What you build in Days 17–19**

| Day | You build | You learn |
|---|---|---|
| 17 | `corridor/eq5d.py` (Canadian EQ-5D-5L value set, response mapping), `trial.visits()` | The EQ-5D-5L descriptive system, scoring with the Canadian value set, direct and response mapping, health-state utilities with clustered SEs |
| 18 | `corridor/missing.py` (MICE with predictive mean matching, Rubin's rules) | MCAR, MAR and MNAR; complete-case bias; multiple imputation within arms; delta-adjustment sensitivity analysis |
| 19 | `corridor/panel.py` (person-year panel, fixed effects, clustered SEs) | Pooled OLS vs person fixed effects, clustered standard errors, event studies, diagnosis date vs onset |

New data (Day 17): run `python data/make_data.py` again. It adds `renavex_trial_visits.csv`: the trial's visits at months 0, 12 and 24, with EQ-5D-5L answers, a kidney symptom score and 12-month costs, and the gaps a real trial has. Every earlier file comes out byte-identical. New R packages: `install.packages(c("mice", "fixest"))`.

# DAY 17 — Utilities: EQ-5D-5L and Mapping

A QALY weights each year of life by a utility between 0 (dead) and 1 (full health). Canadian HTA submissions usually take utilities from the EQ-5D-5L, scored with the Canadian value set. Today you read the EQ-5D-5L answers collected in the Renavex trial and score them. You map a disease-specific symptom score onto utilities, as sponsors do when a trial did not collect the EQ-5D. Then you estimate the utility of each health state in the Renavex model. A truth check shows those utilities are too high, which sets up Day 18.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 17.1 The EQ-5D-5L descriptive system |
| 0:30 – 1:10 | 17.2 The Canadian value set |
| 1:10 – 1:25 | Break |
| 1:25 – 1:45 | 17.3 The utility of the average profile |
| 1:45 – 2:40 | 17.4 Mapping a symptom score to utility |
| 2:40 – 2:55 | Break |
| 2:55 – 3:25 | 17.5 Check it in R |
| 3:25 – 4:50 | 17.6 Mini-project: health-state utilities for the Renavex model |
| 4:50 – 5:00 | 17.7 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 17.1 The EQ-5D-5L descriptive system (30 min)

The EQ-5D-5L asks about five dimensions: **mobility (MO), self-care (SC), usual activities (UA), pain/discomfort (PD) and anxiety/depression (AD)**. Each has five levels, from 1 (no problems) to 5 (extreme problems or unable). An answer is a five-digit profile such as 21131, one of 3,125 possible states.

The trial collected it at randomization and at months 12 and 24, along with a course instrument, the **kidney symptom score** (KSS, 0–100, higher is better), and the public payer costs of the previous 12 months.

```python
VISITS = os.path.join(DATA, "renavex_trial_visits.csv").replace("\\", "/")


def visits(con=None):
    """Trial visits (months 0, 12, 24) with EQ-5D-5L levels, kidney symptom score (kss, 0-100, higher is
    better), the 12 months' costs (cost_12m, missing at month 0), and whether kidney failure had
    happened by the visit. Adds the Canadian utility (NaN when the questionnaire is missing)."""
    from corridor.eq5d import utility

    con = con or duckdb.connect()
    v = con.sql(f"""
        SELECT v.*, t.arm, (t.arm = 'renavex')::INT AS renavex, t.age, t.sex, t.egfr,
               (t.kidney_failure_date IS NOT NULL AND t.kidney_failure_date <= v.visit_date)::INT AS kf_now
        FROM read_csv('{VISITS}') v
        JOIN read_csv('{TRIAL}', types = {{'kidney_failure_date': 'DATE'}}) t USING (patient_id)
        ORDER BY patient_id, visit_month""").df()
    v["utility"] = utility(v)
    return v
```

```python
"""Day 17.1: the EQ-5D-5L descriptive system in the Renavex trial."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.eq5d import DIMS, profile  # noqa: E402
from corridor.trial import visits  # noqa: E402

v = visits()
base = v[v.visit_month == 0]
print(f"{len(v):,} visits; questionnaire completed at {v.mo.notna().sum():,}")
print("\nBaseline: % of patients at each level")
t = pd.DataFrame({d: base[d].value_counts(normalize=True).reindex(range(1, 6), fill_value=0) for d in DIMS}).T
t.columns = ["1 none", "2 slight", "3 moderate", "4 severe", "5 extreme"]
print((100 * t).round(1).to_string())
states = pd.Series(profile(base))
print(f"\n{states.nunique()} different health states among {len(base):,} patients; "
      f"{(states == '11111').mean():.1%} report no problems at all (11111)")
print("most common states:", ", ".join(f"{s} ({n})" for s, n in states.value_counts().head(6).items()))
```

```text
7,555 visits; questionnaire completed at 6,680

Baseline: % of patients at each level
    1 none  2 slight  3 moderate  4 severe  5 extreme
mo    50.3      32.5        13.9       2.9        0.4
sc    77.8      18.1         3.8       0.4        0.0
ua    59.7      28.4         9.8       1.8        0.3
pd    34.9      35.5        21.8       6.5        1.3
ad    56.1      29.5        11.7       2.3        0.3

243 different health states among 3,000 patients; 26.1% report no problems at all (11111)
most common states: 11111 (782), 11121 (313), 21121 (141), 21111 (92), 21222 (84), 11122 (79)
```

Pain/discomfort is the dimension with the most problems; self-care the least. A quarter of patients report no problems at all (11111). Levels 4 and 5 are rare. That shape (a big ceiling, a long tail) is typical of the EQ-5D in a chronic disease population.

---

## 17.2 The Canadian value set (40 min)

A **value set** turns each profile into a utility, using preferences elicited from the general population (here, by time trade-off). The Canadian EQ-5D-5L value set (Xie et al., *Medical Care* 2016) is

$$
U = 1.1351 - 0.0389\,MO - 0.0458\,SC - 0.0195\,UA - 0.0444\,PD - 0.0376\,AD - 0.0510\,MO_{45} - 0.0584\,SC_{45} - 0.1103\,UA_{45} - 0.1409\,PD_{45} - 0.1277\,AD_{45} + 0.0085\,N_{45}^2
$$

The dimensions enter as their level (1–5). $XX_{45}$ is 1 if that dimension is at level 4 or 5. $N_{45}^2$ is the squared number of dimensions at level 4 or 5 *beyond the first*.

```python
DIMS = ["mo", "sc", "ua", "pd", "ad"]
CONSTANT = 1.1351
LINEAR = {"mo": 0.0389, "sc": 0.0458, "ua": 0.0195, "pd": 0.0444, "ad": 0.0376}
LEVEL45 = {"mo": 0.0510, "sc": 0.0584, "ua": 0.1103, "pd": 0.1409, "ad": 0.1277}
NUM45SQ = 0.0085


def utility(levels):
    """Canadian EQ-5D-5L utility. `levels` is an (n, 5) array (or a DataFrame with columns mo..ad)
    of integers 1-5; rows with any missing level give NaN."""
    if hasattr(levels, "columns"):
        lv = levels[DIMS].to_numpy(dtype=float, na_value=np.nan)
    else:
        lv = np.atleast_2d(np.asarray(levels, dtype=float))
    severe = lv >= 4
    n45 = severe.sum(axis=1)
    u = (CONSTANT - lv @ np.array([LINEAR[d] for d in DIMS])
         - severe @ np.array([LEVEL45[d] for d in DIMS])
         + NUM45SQ * np.maximum(n45 - 1, 0) ** 2)
    u[np.isnan(lv).any(axis=1)] = np.nan
    return u
```

```python
"""Day 17.2: score EQ-5D-5L with the Canadian value set."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.eq5d import utility  # noqa: E402
from corridor.trial import visits  # noqa: E402

for state in ("11111", "21111", "11112", "22222", "33333", "11151", "55555"):
    print(f"{state}: {utility(np.array([[int(c) for c in state]]))[0]:.4f}")

v = visits()
print("\nMean utility (questionnaires completed), by arm and visit")
print(v.pivot_table(index="visit_month", columns="arm", values="utility", aggfunc=["mean", "count"]).round(3).to_string())
print("\nBy kidney failure status at the visit")
print(v.groupby("kf_now").utility.agg(["mean", "std", "count"]).round(3).to_string())
```

```text
11111: 0.9489
21111: 0.9100
11112: 0.9113
22222: 0.7627
33333: 0.5765
11151: 0.6304
55555: -0.1482

Mean utility (questionnaires completed), by arm and visit
               mean           count        
arm         placebo renavex placebo renavex
visit_month                                
0             0.807   0.817    1485    1515
12            0.797   0.820    1120    1183
24            0.779   0.818     644     733

By kidney failure status at the visit
         mean    std  count
kf_now                     
0       0.813  0.169   6535
1       0.594  0.275    145
```

Two facts to remember:

- **Full health scores 0.949, not 1.** Every dimension enters at its level, including level 1. The worst state (55555) scores −0.148, worse than dead.
- **Severe problems cost far more than their level suggests.** 11151 (extreme pain, nothing else) scores 0.630, barely above 33333 (moderate problems on every dimension, 0.577). The level-4/5 terms make extreme pain and anxiety the most costly answers.

Patients on Renavex keep their utility (0.817 → 0.818). Placebo patients decline (0.807 → 0.779). Kidney failure goes with a much lower utility (0.594 against 0.813), but only 145 questionnaires come from patients with kidney failure.

---

## 17.3 The utility of the average profile (20 min)

**Bug of the day.** An analyst averages each dimension's level, then scores the average profile:

```python
"""Day 17 bug of the day: the utility of the average profile."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.eq5d import DIMS, utility  # noqa: E402
from corridor.trial import visits  # noqa: E402

v = visits().dropna(subset=["mo"])
for kf, g in v.groupby("kf_now"):
    mean_levels = g[DIMS].mean().to_numpy()
    print(f"kidney failure = {kf}: mean levels {np.round(mean_levels, 2)}  ->  utility of the mean profile "
          f"{utility(mean_levels[None, :])[0]:.3f};  mean of the utilities {g.utility.mean():.3f}")
```

```text
kidney failure = 0: mean levels [1.71 1.26 1.53 2.04 1.61]  ->  utility of the mean profile 0.830;  mean of the utilities 0.813
kidney failure = 1: mean levels [2.57 1.86 2.3  3.02 2.48]  ->  utility of the mean profile 0.678;  mean of the utilities 0.594
```

The average profile overstates utility: by 0.017 without kidney failure and by 0.084 with it. The value set is not linear: the level-4/5 terms only switch on for the few patients with severe problems, and averaging the levels hides them. **Score each person, then average the utilities.**

---

## 17.4 Mapping a symptom score to utility (55 min)

When a trial collected a disease-specific instrument but no EQ-5D, the sponsor **maps**: estimates the relationship in a dataset that has both, then predicts utilities. Two approaches:

- **Direct mapping:** regress the utility on the symptom score (and age, sex).
- **Response mapping:** model each EQ-5D dimension's level (an ordered logit per dimension), predict the probabilities of each level, then score the predicted profiles. Its advantage: once fitted, any value set can be applied.

```python
def expected_utility(probs, draws=200, seed=2026):
    """Response mapping: expected utility from per-dimension level probabilities.

    probs: dict dim -> (n, 5) array of predicted probabilities for levels 1-5. Dimensions are drawn
    independently given the predictors (a simplification: real answers are correlated), and the
    utility is averaged over `draws` simulated profiles per person.
    """
    rng = np.random.default_rng(seed)
    n = next(iter(probs.values())).shape[0]
    total = np.zeros(n)
    cum = {d: np.cumsum(probs[d], axis=1) for d in DIMS}
    for _ in range(draws):
        u = rng.random((n, len(DIMS)))
        lv = np.column_stack([1 + (u[:, j, None] > cum[d][:, :4]).sum(axis=1) for j, d in enumerate(DIMS)])
        total += utility(lv)
    return total / draws
```

Estimate on half the patients and validate on the other half, so no patient is in both:

```python
"""Day 17.4-17.5: map a kidney symptom score to EQ-5D-5L utility - direct and response mapping."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402
from statsmodels.miscmodels.ordinal_model import OrderedModel  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.eq5d import DIMS, expected_utility  # noqa: E402
from corridor.trial import visits  # noqa: E402

v = visits().dropna(subset=["mo"]).reset_index(drop=True)
v["kss10"] = (v.kss - 70) / 10
v["age10"] = (v.age - 66) / 10
v["male"] = (v.sex == "M").astype(int)
for d in DIMS:
    v[d] = v[d].astype(int)
# estimation and validation samples: split by PATIENT, so no one is in both
ids = v.patient_id.unique()
test_ids = set(np.random.default_rng(2026).choice(ids, len(ids) // 2, replace=False))
test = v.patient_id.isin(test_ids)
train, val = v[~test], v[test].copy()
X = "kss10 + I(kss10**2) + age10 + male"

ols = smf.ols(f"utility ~ {X}", train).fit()
val["direct"] = ols.predict(val)
probs = {}
for d in DIMS:
    m = OrderedModel.from_formula(f"{d} ~ kss10 + I(kss10**2) + age10 + male", train, distr="logit").fit(
        method="bfgs", disp=False, maxiter=500)
    p = np.asarray(m.predict(val))
    probs[d] = np.pad(p, ((0, 0), (0, 5 - p.shape[1])))      # levels never seen in training get probability 0
val["response"] = expected_utility(probs)

print(f"estimation sample {len(train):,} visits, validation sample {len(val):,} visits (different patients)")
print(f"direct OLS: R2 {ols.rsquared:.3f};  utility = {ols.params['Intercept']:.3f} + {ols.params['kss10']:.3f} x (KSS-70)/10 + ...")
rows = []
for name in ("direct", "response"):
    e = val.utility - val[name]
    rows.append({"mapping": name, "MAE": e.abs().mean(), "RMSE": np.sqrt((e**2).mean()), "mean": val[name].mean(),
                 "SD": val[name].std(), "min": val[name].min()})
rows.append({"mapping": "observed", "mean": val.utility.mean(), "SD": val.utility.std(), "min": val.utility.min()})
print(pd.DataFrame(rows).round(3).to_string(index=False))
val["band"] = pd.cut(val.utility, [-1, 0.5, 0.7, 0.85, 1.0], labels=["< 0.5", "0.5-0.7", "0.7-0.85", "0.85+"])
print("\nMean prediction by band of OBSERVED utility")
print(val.groupby("band", observed=True)[["utility", "direct", "response"]].agg(["mean"]).round(3)
      .droplevel(1, axis=1).assign(n=val.groupby("band", observed=True).size()).to_string())

fig, ax = plt.subplots(figsize=(5.4, 4))
for name, colour in (("direct", "#e5484d"), ("response", "#4f9cf9")):
    q = pd.qcut(val[name].rank(method="first"), 10, labels=False)
    ax.plot(val.groupby(q)[name].mean(), val.groupby(q).utility.mean(), "o-", color=colour, label=f"{name} mapping")
ax.plot([0.3, 1], [0.3, 1], ls="--", color="#888", lw=1)
ax.set(xlabel="mean predicted utility (decile)", ylabel="mean observed utility", title="Mapping calibration")
ax.legend()
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day17_mapping.png"), dpi=130)

pd_all = OrderedModel.from_formula("pd ~ kss10", v, distr="logit").fit(method="bfgs", disp=False)
print(f"\nfor the R check: pain/discomfort ordered logit on all visits, slope for (KSS-70)/10 = {pd_all.params['kss10']:.3f}")
```

```text
estimation sample 3,358 visits, validation sample 3,322 visits (different patients)
direct OLS: R2 0.527;  utility = 0.837 + 0.094 x (KSS-70)/10 + ...
 mapping   MAE  RMSE  mean    SD    min
  direct 0.078 0.117 0.811 0.128 -0.070
response 0.077 0.117 0.810 0.126  0.071
observed   NaN   NaN 0.806 0.179 -0.102

Mean prediction by band of OBSERVED utility
          utility  direct  response     n
band                                     
< 0.5       0.304   0.569     0.568   254
0.5-0.7     0.635   0.689     0.689   309
0.7-0.85    0.787   0.785     0.785   981
0.85+       0.918   0.882     0.878  1778

for the R check: pain/discomfort ordered logit on all visits, slope for (KSS-70)/10 = -1.476
```

![Mapping calibration by decile](figures/day17_mapping.png)

Both mappings predict the mean utility within 0.005 and have the same error (MAE 0.077–0.078). Both also share mapping's main weakness: **the predictions are compressed toward the mean**. The predicted SD is 0.13 against 0.18 observed. Patients with observed utility below 0.5 are predicted at 0.57; the healthiest are predicted too low. Mapped utilities are fine for mean utilities by group. They understate how much utilities vary between patients, which matters for patient-level analyses and probabilistic models. CDA-AMC and NICE both prefer EQ-5D collected directly; mapping is a fallback, and the mapping study should be reported (MAPS checklist).

**Try it (10 min).** What share of completed questionnaires is at the ceiling (11111), by visit and kidney failure status? What does the ceiling mean for detecting a treatment benefit?

<details><summary>Solution</summary>

```python
"""Day 17 try it: how many patients are at the ceiling (11111), by visit and kidney failure status?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.eq5d import profile  # noqa: E402
from corridor.trial import visits  # noqa: E402

v = visits().dropna(subset=["utility"])
v["ceiling"] = [s == "11111" for s in profile(v)]
print(v.pivot_table(index="visit_month", columns="kf_now", values="ceiling", aggfunc="mean").round(3).to_string())
print(f"\nhighest possible utility: {v.utility.max():.4f}; share of all completed questionnaires at it: {v.ceiling.mean():.3f}")
```

```text
kf_now           0      1
visit_month              
0            0.261    NaN
12           0.264  0.062
24           0.236  0.031

highest possible utility: 0.9489; share of all completed questionnaires at it: 0.252
```

A quarter of patients without kidney failure are at the ceiling at every visit. Their utility cannot improve, so a treatment that makes healthy patients feel better shows no utility gain. Renavex's utility benefit comes from preventing decline, not from improvement. After kidney failure, almost nobody is at the ceiling (3–6%).

</details>

> **Why it matters at work:** Utilities drive the QALY side of every cost-utility analysis. Reviewers check the instrument, the value set (Canadian, for CDA-AMC and INESSS), whether utilities were scored per patient, and whether mapped utilities were validated.
>
> **Where you'll meet this:** health-state utilities in Module 5–6 models · trial-based CUAs (Days 53–55) · CDA-AMC reviews that replace a sponsor's mapped utilities with published EQ-5D values

---

## 17.5 Check it in R (30 min)

Score the Canadian value set with a hand-written R function (an R package such as `eq5d` does the same), and fit one ordered logit with `MASS::polr`:

```r
# Day 17: the Canadian EQ-5D-5L value set in R, and an ordered logit for one dimension (MASS::polr).
suppressPackageStartupMessages(library(MASS))
eq5d_ca <- function(mo, sc, ua, pd, ad) {
  lv <- cbind(mo, sc, ua, pd, ad)
  s45 <- lv >= 4
  n45 <- rowSums(s45)
  1.1351 - drop(lv %*% c(0.0389, 0.0458, 0.0195, 0.0444, 0.0376)) -
    drop(s45 %*% c(0.0510, 0.0584, 0.1103, 0.1409, 0.1277)) + 0.0085 * pmax(n45 - 1, 0)^2
}
cat(sprintf("11111 %.4f   55555 %.4f\n", eq5d_ca(1, 1, 1, 1, 1), eq5d_ca(5, 5, 5, 5, 5)))
v <- read.csv("data/renavex_trial_visits.csv")
tr <- read.csv("data/renavex_trial.csv")
v <- merge(v, tr[, c("patient_id", "arm")], by = "patient_id")
v <- v[!is.na(v$mo), ]
v$utility <- with(v, eq5d_ca(mo, sc, ua, pd, ad))
print(round(tapply(v$utility, list(v$visit_month, v$arm), mean), 3))
v$kss10 <- (v$kss - 70) / 10
fit <- polr(factor(pd, levels = 1:5) ~ kss10, data = v, method = "logistic")
cat(sprintf("\npain/discomfort ordered logit, all visits: slope for (KSS-70)/10 = %.3f\n", coef(fit)[["kss10"]]))
```

```text
11111 0.9489   55555 -0.1482
   placebo renavex
0    0.807   0.817
12   0.797   0.820
24   0.779   0.818

pain/discomfort ordered logit, all visits: slope for (KSS-70)/10 = -1.476
```

The anchor states, the mean utilities and the ordered-logit slope (−1.476) match Python.

---

## 17.6 Mini-project: health-state utilities for the Renavex model (85 min)

The Module 6 model needs a utility for each state: alive without kidney failure, alive with kidney failure. Estimate both with 95% CIs from a bootstrap that resamples **patients** (each has up to three visits), and the adjusted decrement for kidney failure with SEs clustered by patient.

```python
"""Day 17 mini-project: health-state utilities for the Renavex model, and a truth check.

States: alive without kidney failure, alive with kidney failure. Report the mean utility in each state
with a patient-level bootstrap CI, and the adjusted decrement for kidney failure with SEs clustered by
patient (each patient contributes up to three visits).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.eq5d import utility  # noqa: E402
from corridor.trial import visits  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

v = visits()
obs = v.dropna(subset=["utility"]).copy()
obs["age10"] = (obs.age - 66) / 10


def state_means(d):
    return d.groupby("kf_now").utility.mean().reindex([0, 1]).to_numpy()


rng = np.random.default_rng(2026)
groups = {p: g for p, g in obs.groupby("patient_id")}
ids = np.array(list(groups))
boot = []
for _ in range(500):
    sample = obs.iloc[np.concatenate([groups[p].index.to_numpy() for p in rng.choice(ids, len(ids))]) - obs.index[0]]         if False else obs.loc[np.concatenate([groups[p].index.to_numpy() for p in rng.choice(ids, len(ids))])]
    boot.append(state_means(sample))
boot = np.array(boot)
m = state_means(obs)
for k, label in enumerate(("no kidney failure", "kidney failure")):
    lo, hi = np.nanquantile(boot[:, k], [0.025, 0.975])
    print(f"{label:<18} mean utility {m[k]:.3f} (95% CI {lo:.3f} to {hi:.3f}), {int((obs.kf_now == k).sum())} visits")

fit = smf.ols("utility ~ kf_now + age10 + egfr + C(visit_month) + renavex", obs).fit(
    cov_type="cluster", cov_kwds={"groups": obs.patient_id.astype("category").cat.codes})
naive = smf.ols("utility ~ kf_now + age10 + egfr + C(visit_month) + renavex", obs).fit()
b, se = fit.params["kf_now"], fit.bse["kf_now"]
print(f"\nadjusted decrement for kidney failure: {b:.3f} (SE clustered by patient {se:.3f}; naive SE {naive.bse['kf_now']:.3f})")

full = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/trial_visits_complete.csv')").df()
full = full.merge(v[["patient_id", "visit_month", "kf_now", "arm"]], on=["patient_id", "visit_month"], how="left")
full["utility"] = utility(full)
seen = full.dropna(subset=["kf_now"])      # visits that happened before follow-up ended
print("\nTruth check: every questionnaire answered (from the generator)")
print(f"  no kidney failure {seen[seen.kf_now == 0].utility.mean():.3f}   kidney failure {seen[seen.kf_now == 1].utility.mean():.3f}")
```

```text
no kidney failure  mean utility 0.813 (95% CI 0.808 to 0.818), 6535 visits
kidney failure     mean utility 0.594 (95% CI 0.545 to 0.645), 145 visits

adjusted decrement for kidney failure: -0.216 (SE clustered by patient 0.023; naive SE 0.014)

Truth check: every questionnaire answered (from the generator)
  no kidney failure 0.797   kidney failure 0.511
```

The kidney failure decrement is −0.216 after adjustment. Clustering by patient raises its SE from 0.014 to 0.023: repeated visits from one patient are not independent observations.

Then the truth check, using every questionnaire the generator knows, answered or not. The true state utilities are **0.797 and 0.511**, not 0.813 and 0.594. Patients in worse health skipped more questionnaires, so the answered ones are too healthy, most of all after kidney failure. Day 18 deals with that.

### 17.7 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 17: EQ-5D-5L Canadian value set, mapping, state utilities"
```

### Day 17 checklist

- [ ] I can describe the EQ-5D-5L's five dimensions and five levels, and read a profile such as 21131
- [ ] I score each patient with the Canadian value set (11111 = 0.949, 55555 = −0.148) before averaging
- [ ] I can fit and validate direct and response mappings, and explain why mapped utilities vary too little
- [ ] I report state utilities with patient-level bootstrap CIs or SEs clustered by patient
- [ ] I check who answered the questionnaire before trusting the means

## Bloc français (30 min)

**Thème : les utilités.**

> Le questionnaire EQ-5D-5L comporte cinq dimensions : la mobilité, l'autonomie, les activités courantes, la douleur ou l'inconfort, et l'anxiété ou la dépression. Chaque dimension a cinq niveaux. Le jeu de valeurs canadien transforme chaque profil en un score d'utilité. L'état de pleine santé vaut 0,949, et certains états sont jugés pires que la mort. On calcule l'utilité de chaque patient avant de faire la moyenne.

| Français | English |
|---|---|
| l'utilité | utility |
| l'année de vie ajustée par la qualité (AVAQ) | the quality-adjusted life-year (QALY) |
| le jeu de valeurs | the value set |
| l'arbitrage temporel | time trade-off |
| la mobilité | mobility |
| l'autonomie | self-care |
| les activités courantes | usual activities |
| la douleur ou l'inconfort | pain/discomfort |
| l'anxiété ou la dépression | anxiety/depression |
| l'effet plafond | the ceiling effect |
| la mise en correspondance (mapping) | mapping |
| la décrémentation d'utilité | the utility decrement |

**Exercices**

1. Translate: "Full health scores 0.949 with the Canadian value set."
2. Translate: « Les utilités obtenues par mise en correspondance varient moins que les utilités observées. »
3. In three French sentences, explain why the mean utility after kidney failure is overstated.

<details><summary>Réponses</summary>

1. *Avec le jeu de valeurs canadien, l'état de pleine santé vaut 0,949.*
2. "Mapped utilities vary less than observed utilities."
3. Example: *Les patients en moins bonne santé remplissent moins souvent le questionnaire. Les réponses disponibles viennent donc surtout des patients qui vont mieux. La moyenne observée surestime l'utilité réelle après l'insuffisance rénale.*

</details>

---

# DAY 18 — Missing Data and Multiple Imputation

Every trial and every cohort has gaps. A fifth of the Renavex questionnaires at 24 months are missing, and Day 17 showed that the people who skipped them were sicker. Today you classify the missingness, show how much complete-case analysis is off, and fix most of it with multiple imputation by chained equations. Rubin's rules carry the uncertainty about the imputed values into the standard errors. A delta-adjustment analysis then asks how wrong the imputation's assumption would have to be to change the conclusion. The truth file grades every step.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 18.1 What is missing, and for whom? |
| 0:40 – 1:10 | 18.2 Complete-case analysis |
| 1:10 – 1:25 | Break |
| 1:25 – 2:20 | 18.3 Multiple imputation by chained equations |
| 2:20 – 2:45 | 18.4 Truth check: what MI fixes and what it cannot |
| 2:45 – 3:00 | Break |
| 3:00 – 3:15 | 18.5 Filling the gaps with the mean |
| 3:15 – 3:50 | 18.6 Sensitivity analysis: delta adjustment |
| 3:50 – 4:50 | 18.7 Mini-project: two-year QALYs and costs |
| 4:50 – 5:00 | 18.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 18.1 What is missing, and for whom? (40 min)

Rubin's three mechanisms:

| Mechanism | Missingness depends on | Complete-case analysis | Multiple imputation |
|---|---|---|---|
| **MCAR**: missing completely at random | nothing related to the data | unbiased, less precise | unbiased |
| **MAR**: missing at random | values we **observed** (e.g. last visit's utility) | biased | unbiased if the imputation model uses those values |
| **MNAR**: missing not at random | the **missing value itself** | biased | biased: needs a sensitivity analysis |

The data can tell MCAR from MAR. Nothing in the data can rule out MNAR.

The analysis population is the 1,735 patients whose 24-month visit took place. One row per patient:

```python
def wide(v):
    """Visits (from corridor.trial.visits) -> one row per patient with a 24-month visit."""
    w = v.pivot_table(index="patient_id", columns="visit_month", values=["utility", "cost_12m"], dropna=False)
    out = pd.DataFrame({"u0": w[("utility", 0)], "u12": w[("utility", 12)], "u24": w[("utility", 24)],
                        "c12": w[("cost_12m", 12)], "c24": w[("cost_12m", 24)]})
    had24 = v[v.visit_month == 24].patient_id
    base = v[v.visit_month == 0].set_index("patient_id")[["arm", "renavex", "age", "egfr"]]
    kf = v[v.visit_month == 24].set_index("patient_id").kf_now.rename("kf24")
    out = out.loc[out.index.isin(had24)].join(base).join(kf)
    return out.reset_index()


def pattern(df, cols=WIDE_COLS):
    """Missing-data pattern per row, e.g. 'u0 u12 . c12 .' with '.' for missing."""
    return df[cols].isna().apply(lambda r: " ".join("." if m else c for c, m in zip(cols, r)), axis=1)
```

```python
"""Day 18.1-18.2: what is missing, for whom, and does it depend on what we saw before?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.missing import WIDE_COLS, pattern, wide  # noqa: E402
from corridor.trial import visits  # noqa: E402

v = visits()
w = wide(v)
print(f"{len(w):,} patients had their 24-month visit")
print("\nMissing, by variable (%):")
print((100 * w[WIDE_COLS].isna().mean()).round(1).to_string())
print("\nMissing-data patterns ('.' = missing):")
print(pattern(w).value_counts().head(8).to_string())
print(f"complete on all five: {(pattern(w) == ' '.join(WIDE_COLS)).mean():.1%}")

print("\nIs the 24-month questionnaire missing at random? Compare what we DID see earlier:")
w["m24"] = w.u24.isna().astype(int)
print(w.groupby("m24")[["u0", "u12", "kf24", "age"]].mean().round(3).rename(index={0: "answered", 1: "missing"}).to_string())
fit = smf.logit("m24 ~ u12 + renavex + age + kf24", w.dropna(subset=["u12"])).fit(disp=0)
print(f"\nlogit(missing at 24 months): OR per 0.1 higher utility at 12 months = {np.exp(0.1 * fit.params['u12']):.2f} "
      f"(p = {fit.pvalues['u12']:.1e}); OR for kidney failure = {np.exp(fit.params['kf24']):.2f}")
```

```text
1,735 patients had their 24-month visit

Missing, by variable (%):
u0      0.0
u12    18.2
u24    20.6
c12     8.3
c24     9.9

Missing-data patterns ('.' = missing):
u0 u12 u24 c12 c24    991
u0 u12 . c12 c24      200
u0 . u24 c12 c24      166
u0 u12 u24 c12 .       88
u0 . . c12 c24         77
u0 u12 u24 . c24       72
u0 u12 . . c24         30
u0 u12 . c12 .         29
complete on all five: 57.1%

Is the 24-month questionnaire missing at random? Compare what we DID see earlier:
             u0    u12   kf24     age
m24                                  
answered  0.841  0.840  0.047  64.784
missing   0.701  0.679  0.154  67.824

logit(missing at 24 months): OR per 0.1 higher utility at 12 months = 0.67 (p = 3.1e-23); OR for kidney failure = 2.45
```

Only 57% of patients have everything. The ones who skipped the 24-month questionnaire had a mean utility of 0.68 at 12 months, against 0.84 for those who answered. Each 0.1 of utility at 12 months cuts the odds of skipping by a third. Kidney failure more than doubles them. Missingness depends on observed data, so it is **not MCAR**. Whether it is MAR or MNAR, the data cannot say.

---

## 18.2 Complete-case analysis (30 min)

The default in most software: drop anyone with a missing value.

```python
"""Day 18.3: the complete-case analysis - analyse only the people who answered."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.missing import wide  # noqa: E402
from corridor.trial import visits  # noqa: E402

w = wide(visits())
w["cost"] = w.c12 + w.c24
for var, label in (("u24", "utility at 24 months"), ("cost", "two-year cost")):
    g = {a: d[var].dropna() for a, d in w.groupby("arm")}
    diff = g["renavex"].mean() - g["placebo"].mean()
    se = np.sqrt(sum(x.var() / len(x) for x in g.values()))
    f = (lambda x: f"{x:.4f}") if var == "u24" else (lambda x: f"{x:,.0f}")
    print(f"{label:<22} placebo {f(g['placebo'].mean()):>7} (n={len(g['placebo'])})  renavex {f(g['renavex'].mean()):>7} "
          f"(n={len(g['renavex'])})  difference {f(diff):>6} (SE {f(se)})")
```

```text
utility at 24 months   placebo  0.7788 (n=644)  renavex  0.8179 (n=733)  difference 0.0391 (SE 0.0100)
two-year cost          placebo  12,385 (n=702)  renavex  14,629 (n=732)  difference  2,243 (SE 1,115)
```

The complete-case utilities are high in both arms because the sickest patients are missing. The Renavex benefit is 0.039. Each analysis also uses a different set of patients (644 placebo patients for utility, 702 for costs), so utility and cost results don't describe the same people.

---

## 18.3 Multiple imputation by chained equations (55 min)

**MICE** fills each incomplete variable from a regression on all the others, cycling through the variables until the imputations settle. To carry the uncertainty, it does this $m$ times, drawing the regression coefficients from their posterior each time. **Predictive mean matching** (PMM) then gives each missing value the *observed* value of a patient with a similar prediction. That keeps imputed costs positive and skewed, and utilities within the value set's range.

```python
def _pmm_draw(rng, X_obs, y_obs, X_mis, k=5):
    """One Bayesian-regression draw, then predictive mean matching: each missing value takes the
    observed value of one of the k observed cases with the closest predicted mean."""
    n, p = X_obs.shape
    beta, *_ = np.linalg.lstsq(X_obs, y_obs, rcond=None)
    resid = y_obs - X_obs @ beta
    sigma2 = resid @ resid / rng.chisquare(n - p)
    cov = sigma2 * np.linalg.inv(X_obs.T @ X_obs)
    beta_star = rng.multivariate_normal(beta, cov)
    pred_obs, pred_mis = X_obs @ beta, X_mis @ beta_star
    order = np.argsort(np.abs(pred_mis[:, None] - pred_obs[None, :]), axis=1)[:, :k]
    pick = order[np.arange(len(X_mis)), rng.integers(0, k, len(X_mis))]
    return y_obs[pick]


def mice_pmm(df, cols=WIDE_COLS, covariates=("age", "egfr", "kf24"), m=20, iterations=10, seed=2026):
    """m completed copies of df. Each incomplete column is imputed from all the others plus covariates,
    cycling `iterations` times. Run it separately for each trial arm."""
    rng = np.random.default_rng(seed)
    miss = {c: df[c].isna().to_numpy() for c in cols}
    out = []
    for _ in range(m):
        d = df.copy()
        for c in cols:                         # start from random observed values
            obs = d.loc[~miss[c], c].to_numpy()
            d.loc[miss[c], c] = rng.choice(obs, miss[c].sum())
        for _ in range(iterations):
            for c in cols:
                if not miss[c].any():
                    continue
                others = [x for x in cols if x != c] + list(covariates)
                X = np.column_stack([np.ones(len(d)), d[others].to_numpy(float)])
                d.loc[miss[c], c] = _pmm_draw(rng, X[~miss[c]], d.loc[~miss[c], c].to_numpy(float), X[miss[c]])
        out.append(d)
    return out
```

Analyse each completed dataset, then combine with **Rubin's rules**. The pooled estimate is the average. The variance adds the average within-imputation variance $\bar U$ and the between-imputation variance $B$:

$$
T = \bar U + \left(1 + \tfrac{1}{m}\right) B
$$

```python
def rubin(estimates, variances):
    """Rubin's rules: pooled estimate, total variance, and the share of variance due to missing data."""
    q, u = np.asarray(estimates), np.asarray(variances)
    m = len(q)
    qbar, ubar, b = q.mean(), u.mean(), q.var(ddof=1)
    t = ubar + (1 + 1 / m) * b
    return float(qbar), float(t), float((1 + 1 / m) * b / t)
```

In a trial, **impute each arm separately**, so the imputation model allows every relationship to differ by treatment.

```python
"""Day 18.4: multiple imputation by chained equations (predictive mean matching), within each arm."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.missing import arm_contrast, mice_pmm, wide  # noqa: E402
from corridor.trial import visits  # noqa: E402

w = wide(visits())
imps = {arm: mice_pmm(g.reset_index(drop=True), m=20, seed=2026 + k) for k, (arm, g) in enumerate(w.groupby("arm"))}
for label, stat in (("utility at 24 months", lambda d: d.u24), ("two-year cost", lambda d: d.c12 + d.c24)):
    r = arm_contrast(imps, stat)
    f = (lambda x: f"{x:.4f}") if "utility" in label else (lambda x: f"{x:,.0f}")
    print(f"--- {label} (20 imputations, Rubin's rules)")
    for k in ("placebo", "renavex", "difference"):
        est, var, fmi = r[k]
        print(f"  {k:<11} {f(est):>8}  SE {f(var ** 0.5):>6}  95% CI {f(est - 1.96 * var ** 0.5)} to "
              f"{f(est + 1.96 * var ** 0.5)}  fraction of missing information {fmi:.2f}")
```

```text
--- utility at 24 months (20 imputations, Rubin's rules)
  placebo       0.7404  SE 0.0095  95% CI 0.7219 to 0.7590  fraction of missing information 0.25
  renavex       0.7885  SE 0.0070  95% CI 0.7747 to 0.8023  fraction of missing information 0.15
  difference    0.0480  SE 0.0117  95% CI 0.0252 to 0.0709  fraction of missing information 0.20
--- two-year cost (20 imputations, Rubin's rules)
  placebo       12,346  SE    784  95% CI 10,810 to 13,882  fraction of missing information 0.03
  renavex       14,798  SE    679  95% CI 13,468 to 16,128  fraction of missing information 0.07
  difference     2,452  SE  1,036  95% CI 421 to 4,484  fraction of missing information 0.05
```

The imputed utilities are lower than the complete-case ones in both arms (0.740 and 0.789), and the benefit is larger: 0.048. The **fraction of missing information** says how much of the uncertainty comes from the gaps. It is 0.20 for the utility difference: a fifth of the variance is due to missing data. For costs it is only 0.05, because costs are less often missing and easy to predict from the other year's cost.

**Check it in R** with mice, the reference implementation:

```r
# Day 18: the same imputation with the mice package (predictive mean matching), within each arm.
suppressPackageStartupMessages(library(mice))
v <- read.csv("data/renavex_trial_visits.csv")
tr <- read.csv("data/renavex_trial.csv")
eq5d_ca <- function(mo, sc, ua, pd, ad) {
  lv <- cbind(mo, sc, ua, pd, ad); s45 <- lv >= 4
  1.1351 - drop(lv %*% c(0.0389, 0.0458, 0.0195, 0.0444, 0.0376)) -
    drop(s45 %*% c(0.0510, 0.0584, 0.1103, 0.1409, 0.1277)) + 0.0085 * pmax(rowSums(s45) - 1, 0)^2
}
v$u <- with(v, eq5d_ca(mo, sc, ua, pd, ad))
tr$kf_date <- as.Date(ifelse(tr$kidney_failure_date == "", NA, tr$kidney_failure_date))
w <- reshape(v[, c("patient_id", "visit_month", "u", "cost_12m")], idvar = "patient_id", timevar = "visit_month",
             direction = "wide")
w <- w[w$patient_id %in% v$patient_id[v$visit_month == 24], ]
names(w) <- c("patient_id", "u0", "c0", "u12", "c12", "u24", "c24")
w <- merge(w[, c("patient_id", "u0", "u12", "u24", "c12", "c24")], tr[, c("patient_id", "arm", "age", "egfr", "kf_date")])
d24 <- v[v$visit_month == 24, c("patient_id", "visit_date")]
w <- merge(w, d24)
w$kf24 <- as.integer(!is.na(w$kf_date) & w$kf_date <= as.Date(w$visit_date))
res <- list()
for (a in c("placebo", "renavex")) {
  d <- w[w$arm == a, c("u0", "u12", "u24", "c12", "c24", "age", "egfr", "kf24")]
  imp <- mice(d, m = 20, method = "pmm", maxit = 10, seed = 2026, printFlag = FALSE)
  est <- sapply(1:20, function(i) mean(complete(imp, i)$u24))
  vr <- sapply(1:20, function(i) var(complete(imp, i)$u24) / nrow(d))
  res[[a]] <- list(est = est, var = vr)
  cat(sprintf("%-8s complete case %.4f   MI %.4f\n", a, mean(d$u24, na.rm = TRUE), mean(est)))
}
q <- res$renavex$est - res$placebo$est
u <- res$renavex$var + res$placebo$var
t <- mean(u) + (1 + 1 / 20) * var(q)
cat(sprintf("difference (Rubin): %.4f, SE %.4f\n", mean(q), sqrt(t)))
```

```text
placebo  complete case 0.7788   MI 0.7409
renavex  complete case 0.8179   MI 0.7897
difference (Rubin): 0.0488, SE 0.0111
```

mice gives a difference of 0.0488 against Python's 0.0480: the same method, with different random draws.

---

## 18.4 Truth check: what MI fixes and what it cannot (25 min)

The generator made people skip questionnaires partly because of their utility at the **previous** visit (MAR) and partly because of their utility **at that visit** (MNAR). Compare both analyses with the answers nobody gave:

```python
"""Day 18.5 (truth check): complete case vs multiple imputation vs the answers nobody gave.

The generator made people skip questionnaires partly because of their utility at the PREVIOUS visit
(missing at random given the data) and partly because of their utility at THIS visit (missing not at
random). Multiple imputation can fix the first part, not the second.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.missing import arm_contrast, mice_pmm, truth_wide, wide  # noqa: E402
from corridor.trial import visits  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

w = wide(visits())
full = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/trial_visits_complete.csv')").df()
w = truth_wide(full, w)
imps = {arm: mice_pmm(g.reset_index(drop=True), m=20, seed=2026 + k) for k, (arm, g) in enumerate(w.groupby("arm"))}
mi = arm_contrast(imps, lambda d: d.u24)
print("Mean utility at 24 months")
print(f"{'':<11}{'complete case':>14}{'MI':>8}{'truth':>8}")
for arm in ("placebo", "renavex"):
    g = w[w.arm == arm]
    print(f"{arm:<11}{g.u24.mean():>14.4f}{mi[arm][0]:>8.4f}{g.true_u24.mean():>8.4f}")
cc = w[w.arm == "renavex"].u24.mean() - w[w.arm == "placebo"].u24.mean()
tr = w[w.arm == "renavex"].true_u24.mean() - w[w.arm == "placebo"].true_u24.mean()
print(f"{'difference':<11}{cc:>14.4f}{mi['difference'][0]:>8.4f}{tr:>8.4f}")
```

```text
Mean utility at 24 months
            complete case      MI   truth
placebo            0.7788  0.7404  0.7328
renavex            0.8179  0.7885  0.7800
difference         0.0391  0.0480  0.0472
```

Complete-case analysis overstates utility by 0.046 (placebo) and 0.038 (Renavex), and understates the benefit by 17%. MI removes about 80% of the bias in each arm and gets the difference within 0.001. The rest is the MNAR part: no model of the observed data can see it.

**Try it (15 min).** Impute the 24-month utility from baseline covariates only (age, eGFR, kidney failure), without the earlier utilities. How much bias comes back?

<details><summary>Solution</summary>

```python
"""Day 18 try it: impute the 24-month utility from baseline covariates only (no earlier utilities)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.missing import arm_contrast, mice_pmm, wide  # noqa: E402
from corridor.trial import visits  # noqa: E402

w = wide(visits())
for cols, label in ((["u0", "u12", "u24", "c12", "c24"], "all visits as predictors"),
                    (["u24"], "covariates only (age, eGFR, kidney failure)")):
    imps = {arm: mice_pmm(g.reset_index(drop=True), cols=cols, m=20, seed=2026 + k)
            for k, (arm, g) in enumerate(w.groupby("arm"))}
    r = arm_contrast(imps, lambda d: d.u24)
    print(f"{label:<45} placebo {r['placebo'][0]:.4f}  renavex {r['renavex'][0]:.4f}  difference {r['difference'][0]:.4f}")
```

```text
all visits as predictors                      placebo 0.7404  renavex 0.7885  difference 0.0480
covariates only (age, eGFR, kidney failure)   placebo 0.7696  renavex 0.8124  difference 0.0428
```

Without the earlier utilities, the imputed means (0.770 and 0.812) fall back most of the way to the complete-case values. MI is only as good as its predictors: missingness depended on last year's utility, so last year's utility must be in the model. **Include every variable that predicts the missing value or its missingness**, even if it is not in the analysis model.

</details>

---

## 18.5 Filling the gaps with the mean (15 min)

**Bug of the day.** An analyst replaces each missing 24-month utility with the arm's mean, and analyses 1,735 "observations":

```python
"""Day 18 bug of the day: fill the gaps with the mean and carry on."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.missing import wide  # noqa: E402
from corridor.trial import visits  # noqa: E402

w = wide(visits())
w["u24_filled"] = w.groupby("arm").u24.transform(lambda s: s.fillna(s.mean()))
g = {a: d.u24_filled for a, d in w.groupby("arm")}
diff = g["renavex"].mean() - g["placebo"].mean()
se = np.sqrt(sum(x.var() / len(x) for x in g.values()))
print(f"mean-imputed: difference {diff:.4f}, SE {se:.4f}, n = {len(w):,} 'observations'")
print(f"the filled-in values have SD {w.u24_filled.std():.3f}; the observed values have SD {w.u24.std():.3f}")
```

```text
mean-imputed: difference 0.0391, SE 0.0079, n = 1,735 'observations'
the filled-in values have SD 0.164; the observed values have SD 0.183
```

The difference is exactly the complete-case one (0.039), so all the bias stays. The SE falls from 0.0100 to 0.0079, because 358 invented values are treated as data and the spread shrinks (SD 0.164 against 0.183). Mean imputation (and last observation carried forward) is biased *and* overconfident. Use multiple imputation, and say so in the methods.

---

## 18.6 Sensitivity analysis: delta adjustment (35 min)

If the data are MNAR, the patients who skipped were worse off than MI assumes. **Delta adjustment** asks how much worse it would take to change the conclusion. Subtract δ from every imputed utility, re-estimate, and find the **tipping point**.

```python
"""Day 18.6: MNAR sensitivity analysis - what if the people who skipped were worse off than MI assumes?

Delta adjustment: after imputing under MAR, subtract delta from every IMPUTED 24-month utility, then
re-estimate. Scenario A: the same delta in both arms. Scenario B: only in the Renavex arm (the
benefit could be an artefact of who answered). Find the delta at which the conclusion changes.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.missing import arm_contrast, mice_pmm, wide  # noqa: E402
from corridor.trial import visits  # noqa: E402

w = wide(visits())
miss = {arm: g.u24.isna().to_numpy() for arm, g in w.groupby("arm")}
imps = {arm: mice_pmm(g.reset_index(drop=True), m=20, seed=2026 + k) for k, (arm, g) in enumerate(w.groupby("arm"))}
print(f"{'delta':>6}{'both arms: difference (95% CI)':>34}{'Renavex arm only: difference (95% CI)':>42}")
for delta in (0.0, 0.02, 0.05, 0.10, 0.15, 0.20):
    out = []
    for arms in (("placebo", "renavex"), ("renavex",)):
        adj = {a: [d.assign(u24=d.u24 - delta * (miss[a] if a in arms else 0)) for d in imps[a]] for a in imps}
        est, var, _ = arm_contrast(adj, lambda d: d.u24)["difference"]
        out.append(f"{est:.4f} ({est - 1.96 * var ** 0.5:.4f} to {est + 1.96 * var ** 0.5:.4f})")
    print(f"{delta:>6.2f}{out[0]:>34}{out[1]:>42}")
```

```text
 delta    both arms: difference (95% CI)     Renavex arm only: difference (95% CI)
  0.00         0.0480 (0.0252 to 0.0709)                 0.0480 (0.0252 to 0.0709)
  0.02         0.0491 (0.0261 to 0.0722)                 0.0444 (0.0215 to 0.0674)
  0.05         0.0508 (0.0273 to 0.0742)                 0.0390 (0.0159 to 0.0622)
  0.10         0.0535 (0.0293 to 0.0776)                 0.0300 (0.0066 to 0.0535)
  0.15         0.0562 (0.0311 to 0.0812)                0.0210 (-0.0028 to 0.0449)
  0.20         0.0589 (0.0329 to 0.0849)                0.0120 (-0.0122 to 0.0363)
```

If the non-responders are worse off by the same amount in both arms, the benefit *grows* (placebo has more missing values). If only Renavex's non-responders are worse off, the benefit's confidence interval reaches zero between δ = 0.10 and 0.15. That is a large shift: 0.15 is more than the gap between full health and a moderate problem on one dimension. Report it as "the conclusion holds unless Renavex patients who skipped the questionnaire were about 0.14 worse than similar patients who answered". The truth check (18.4) suggests the real shift here is much smaller: MI was within 0.01 of the truth in each arm.

> **Why it matters at work:** Missing utilities and costs are routine in trial-based CEAs. CDA-AMC and NICE reviewers expect multiple imputation, a description of the imputation model, and an MNAR sensitivity analysis; a complete-case CEA is usually questioned.
>
> **Where you'll meet this:** trial-based CEA (Days 53–55) · RWE studies with missing lab values or BMI · the "missing data" section of every statistical analysis plan

---

## 18.7 Mini-project: two-year QALYs and costs (60 min)

QALYs over two years by the trapezoid rule, $\frac{u_0+u_{12}}{2} + \frac{u_{12}+u_{24}}{2}$, and two-year costs, by arm and as increments, three ways:

```python
"""Day 18 mini-project: two-year QALYs and costs by arm - complete case, multiple imputation, truth.

Population: patients whose 24-month visit took place. (Module 5 handles deaths and censoring properly.)
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.missing import arm_contrast, mice_pmm, qaly, truth_wide, wide  # noqa: E402
from corridor.trial import visits  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

w = wide(visits())
w = truth_wide(duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/trial_visits_complete.csv')").df(), w)
w["qaly"] = qaly(w.u0, w.u12, w.u24)
w["cost"] = w.c12 + w.c24
imps = {arm: mice_pmm(g.reset_index(drop=True), m=20, seed=2026 + k) for k, (arm, g) in enumerate(w.groupby("arm"))}
rows = {"QALYs": (lambda d: qaly(d.u0, d.u12, d.u24), "qaly", "true_qaly", "{:.4f}"),
        "costs": (lambda d: d.c12 + d.c24, "cost", "true_cost", "{:,.0f}")}
print(f"{'':<8}{'':<12}{'complete case':>15}{'n':>6}{'MI (Rubin)':>12}{'truth':>10}")
for label, (stat, col, true_col, fmt) in rows.items():
    mi = arm_contrast(imps, stat)
    for arm in ("placebo", "renavex"):
        g = w[w.arm == arm]
        print(f"{label:<8}{arm:<12}{fmt.format(g[col].mean()):>15}{g[col].notna().sum():>6}"
              f"{fmt.format(mi[arm][0]):>12}{fmt.format(g[true_col].mean()):>10}")
    cc = w[w.arm == "renavex"][col].mean() - w[w.arm == "placebo"][col].mean()
    tr = w[w.arm == "renavex"][true_col].mean() - w[w.arm == "placebo"][true_col].mean()
    est, var, _ = mi["difference"]
    print(f"{label:<8}{'increment':<12}{fmt.format(cc):>15}{'':>6}{fmt.format(est):>12}{fmt.format(tr):>10}"
          f"   (MI 95% CI {fmt.format(est - 1.96 * var ** 0.5)} to {fmt.format(est + 1.96 * var ** 0.5)})")
```

```text
                      complete case     n  MI (Rubin)     truth
QALYs   placebo              1.6582   525      1.5525    1.5461
QALYs   renavex              1.6934   632      1.6034    1.5913
QALYs   increment            0.0352            0.0509    0.0451   (MI 95% CI 0.0171 to 0.0847)
costs   placebo              12,385   702      12,346    12,156
costs   renavex              14,629   732      14,798    14,729
costs   increment             2,243             2,452     2,573   (MI 95% CI 421 to 4,484)
```

Complete case keeps only 525 placebo patients for QALYs (all three questionnaires answered). It overstates QALYs by about 0.1 in each arm and understates the QALY gain (0.035 against a true 0.045). MI gets QALYs within 0.012 and the gain within 0.006, and its interval contains the truth. For costs, the differences are smaller and all three methods give similar increments: costs were less often missing, and their missingness was only weakly related to health.

Write two sentences for the CEA's methods: the imputation model and the sensitivity analysis.

### 18.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 18: missing data patterns, MICE with PMM, Rubin's rules, delta adjustment"
```

### Day 18 checklist

- [ ] I describe missingness by variable and pattern, and test whether it depends on observed data
- [ ] I can explain MCAR, MAR and MNAR, and what complete-case analysis and MI assume
- [ ] I run MICE with predictive mean matching within each arm, with all predictors of missingness, and pool with Rubin's rules
- [ ] I never use mean imputation or LOCF for a primary analysis
- [ ] I report a delta-adjustment (tipping-point) analysis for MNAR

## Bloc français (30 min)

**Thème : les données manquantes.**

> Un cinquième des questionnaires sont manquants à 24 mois. Les patients qui n'ont pas répondu étaient en moins bonne santé lors de la visite précédente : les données ne sont donc pas manquantes de façon complètement aléatoire. L'imputation multiple remplace chaque valeur manquante plusieurs fois, puis combine les résultats selon les règles de Rubin. Une analyse de sensibilité vérifie si la conclusion résiste à des données manquantes non aléatoires.

| Français | English |
|---|---|
| les données manquantes | missing data |
| manquant de façon complètement aléatoire | missing completely at random (MCAR) |
| manquant de façon aléatoire | missing at random (MAR) |
| manquant de façon non aléatoire | missing not at random (MNAR) |
| l'analyse des cas complets | complete-case analysis |
| l'imputation multiple | multiple imputation |
| les équations chaînées | chained equations |
| l'appariement sur la moyenne prédite | predictive mean matching |
| les règles de Rubin | Rubin's rules |
| la fraction d'information manquante | the fraction of missing information |
| le point de bascule | the tipping point |
| l'analyse de sensibilité | sensitivity analysis |

**Exercices**

1. Translate: "Complete-case analysis overstates utility because the sickest patients are missing."
2. Translate: « On impute chaque groupe de traitement séparément. »
3. In three French sentences, explain why mean imputation is a bad idea.

<details><summary>Réponses</summary>

1. *L'analyse des cas complets surestime l'utilité parce que les patients les plus malades sont absents.*
2. "Each treatment arm is imputed separately."
3. Example: *L'imputation par la moyenne ne corrige pas le biais des cas complets. Elle traite des valeurs inventées comme de vraies données. Les erreurs-types sont donc trop petites et les intervalles de confiance trop étroits.*

</details>

---

# DAY 19 — Panel Econometrics on Claims

Administrative data follow the same people year after year, which is a panel. Panels let you compare each person with themselves, removing everything about them that does not change over time. Today you build a person-year panel from the warehouse and estimate the annual public cost of a diabetes diagnosis. You compare pooled OLS with fixed effects, cluster the standard errors by person, and draw an event study around the diagnosis year. The truth check shows that the year diabetes enters the claims is not always the year it began.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 19.1 A person-year panel from the warehouse |
| 0:35 – 1:15 | 19.2 Pooled OLS and fixed effects |
| 1:15 – 1:30 | Break |
| 1:30 – 2:00 | 19.3 Clustered standard errors |
| 2:00 – 2:40 | 19.4 Event study: before and after the diagnosis |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 19.5 Truth check: diagnosis is not onset |
| 3:20 – 3:35 | 19.6 Fixed effects without year effects |
| 3:35 – 4:50 | 19.7 Mini-project: the annual cost of diabetes, by component |
| 4:50 – 5:00 | 19.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 19.1 A person-year panel from the warehouse (35 min)

Population: adults aged 40–79 on 1 January 2019, observed all of 2019, with no diabetes diagnosis by the end of 2019 (Day 5's Ontario case definition). One row for each full calendar year they were observed, 2019–2025, with their public payer costs in 2025 dollars (Day 7's `fct_person_year_costs`). `dx` switches to 1 in the year of their first diabetes diagnosis and stays on.

```python
"""Day 19: a person-year panel from the warehouse, and fixed-effects regression with clustered SEs.

Panel: adults aged 40-79 on 1 January 2019, observed for all of 2019, with no diabetes diagnosis by the
end of 2019 (Ontario case definition). Each full calendar year 2019-2025 they are observed is a row.
dx = 1 from the year of a first diabetes diagnosis (2020-2025) onward. Costs are public payer costs in
2025 dollars.
"""

import os

import numpy as np
import pandas as pd

from corridor.cohort import diabetes_case_dates
from corridor.m2 import M2

PANEL = os.path.join(M2, "panel.parquet").replace("\\", "/")


def panel_sql(con):
    dx = diabetes_case_dates(con, "ontario")
    return f"""
    WITH dx AS ({dx}),
    base AS (
        SELECT y.person_id FROM fct_person_years y
        WHERE y.year = 2019 AND y.days_observed = 365 AND y.age_jan1 BETWEEN 40 AND 79
          AND y.person_id NOT IN (SELECT person_id FROM dx WHERE case_date <= DATE '2019-12-31'))
    SELECT y.person_id, y.year, y.province, y.sex, y.age_jan1 AS age, y.income_quintile,
           year(d.case_date) AS dx_year,
           (d.case_date IS NOT NULL AND year(d.case_date) <= y.year)::INT AS dx,
           c.hospital, c.physician, c.drug, c.total_2025 AS cost
    FROM fct_person_years y
    JOIN base USING (person_id)
    JOIN fct_person_year_costs c USING (person_id, year)
    LEFT JOIN dx d USING (person_id)
    WHERE y.days_observed = date_diff('day', make_date(y.year, 1, 1), make_date(y.year, 12, 31)) + 1
                                                         -- full calendar years only (2020 and 2024 have 366 days)
    ORDER BY y.person_id, y.year"""
```

```python
"""Day 19: build the person-year panel (m2/panel.parquet) from the warehouse."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.panel import build, load  # noqa: E402

n = build(warehouse())
p = load()
print(f"m2/panel.parquet: {n:,} person-years, {p.person_id.nunique():,} people, years {p.year.min()}-{p.year.max()}")
first = p.groupby("person_id").dx_year.first()
print(f"diagnosed with diabetes during 2020-2025: {first.notna().sum():,} people; never: {first.isna().sum():,}")
print(first.value_counts().sort_index().rename("people diagnosed").to_string())
print(f"person-years per person: mean {p.groupby('person_id').size().mean():.2f} (deaths and late registration make the panel unbalanced)")
```

```text
m2/panel.parquet: 826,358 person-years, 121,421 people, years 2019-2025
diagnosed with diabetes during 2020-2025: 15,270 people; never: 106,151
dx_year
2020.0    2750
2021.0    2045
2022.0    2212
2023.0    2568
2024.0    2714
2025.0    2981
person-years per person: mean 6.81 (deaths and late registration make the panel unbalanced)
```

One detail caught this lesson's first draft: "full year" first meant `days_observed = 365`, which silently dropped every person-year in 2020, a leap year. 2024 had been special-cased, 2020 had not. The panel looked fine, and the models ran. Only the year dummy for 2020 came out with two observations. **Count rows by year before you model a panel.**

---

## 19.2 Pooled OLS and fixed effects (40 min)

Two ways to estimate what a diagnosis does to annual cost:

- **Pooled OLS** compares person-years with and without diabetes, adjusting for observed characteristics (age, sex, year). Anything unobserved that differs between people who get diabetes and people who don't (frailty, income, habits) is mixed into the estimate.
- **Person fixed effects** give each person their own intercept, so each person is compared with themselves before and after. Anything stable about a person drops out. Computationally, subtract each person's mean from every variable (the **within** transformation) and run OLS.

$$
\text{cost}_{it} = \alpha_i + \lambda_t + \beta\, \text{dx}_{it} + \gamma\, \text{age}^2_{it} + \varepsilon_{it}
$$

```python
def demean(df, cols, by="person_id"):
    """Subtract each person's mean (the within transformation)."""
    return df[cols] - df.groupby(by)[cols].transform("mean")


def ols_cluster(y, X, groups, names):
    """OLS (X includes its own constant) with three kinds of SE: classical, heteroskedasticity-robust (HC1)
    and clustered by group (CR1)."""
    return _fit(np.asarray(y, float), np.asarray(X, float), np.asarray(groups), names, 0)


def fe_cluster(df, y, x, by="person_id"):
    """Person fixed effects by demeaning, then OLS with clustered SEs (by person)."""
    d = demean(df, [y] + x, by)
    return _fit(d[y].to_numpy(float), d[x].to_numpy(float), df[by].to_numpy(), x, df[by].nunique())


def _fit(y, X, g, names, absorbed):
    n, k = X.shape
    xtx_inv = np.linalg.inv(X.T @ X)
    b = xtx_inv @ X.T @ y
    e = y - X @ b
    dof = n - k - absorbed
    v_classic = xtx_inv * (e @ e / dof)
    meat_hc = (X * e[:, None]).T @ (X * e[:, None])
    v_hc1 = xtx_inv @ meat_hc @ xtx_inv * n / dof
    codes, uniq = pd.factorize(g)
    G = len(uniq)
    sums = np.zeros((G, k))
    np.add.at(sums, codes, X * e[:, None])
    v_cl = xtx_inv @ (sums.T @ sums) @ xtx_inv * (G / (G - 1)) * ((n - 1) / (n - k))
    return pd.DataFrame({"coef": b, "se_classic": np.sqrt(np.diag(v_classic)), "se_hc1": np.sqrt(np.diag(v_hc1)),
                         "se_cluster": np.sqrt(np.diag(v_cl))}, index=names)
```

```python
"""Day 19.2: pooled OLS vs person fixed effects for the annual cost of a diabetes diagnosis."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.panel import YEARS, fe_cluster, load, ols_cluster  # noqa: E402

p = load()
ever = p.dx_year.notna()
print(f"mean cost per person-year: never diagnosed {p.cost[~ever].mean():,.0f}; "
      f"ever diagnosed, before diagnosis {p.cost[ever & (p.dx == 0)].mean():,.0f}, after {p.cost[p.dx == 1].mean():,.0f}")
X = np.column_stack([np.ones(len(p)), p[["dx", "male", "age", "age2"] + YEARS].to_numpy(float)])
pooled = ols_cluster(p.cost, X, p.person_id, ["const", "dx", "male", "age", "age2"] + YEARS)
fe = fe_cluster(p, "cost", ["dx", "age2"] + YEARS)
print(f"\npooled OLS (age, sex, year):             diabetes adds {pooled.coef['dx']:,.0f} per year (cluster SE {pooled.se_cluster['dx']:.0f})")
print(f"person + year fixed effects (within):    diabetes adds {fe.coef['dx']:,.0f} per year (cluster SE {fe.se_cluster['dx']:.0f})")
print("(age is absorbed by person + year effects except its curvature, age2)")
```

```text
mean cost per person-year: never diagnosed 1,172; ever diagnosed, before diagnosis 1,417, after 2,827

pooled OLS (age, sex, year):             diabetes adds 1,438 per year (cluster SE 30)
person + year fixed effects (within):    diabetes adds 1,382 per year (cluster SE 36)
(age is absorbed by person + year effects except its curvature, age2)
```

People who will be diagnosed already cost more before diagnosis ($1,417 against $1,172 per year): they are older and sicker. Pooled OLS with age and sex gives $1,438 per year after a diagnosis, and fixed effects give $1,382. They are close here because, in the generator, who develops diabetes depends on age, sex and income, which pooled OLS controls for. In real data, unobserved stable traits usually make the gap larger. The test `test_fixed_effects_remove_a_stable_confounder` builds a panel where pooled OLS is badly biased and fixed effects are not.

With person and year effects, age itself cannot be estimated: within a person, age rises by one each year, exactly like the year effects. Only its curvature (`age2`) remains.

---

## 19.3 Clustered standard errors (30 min)

Each person contributes up to 7 rows, and a person's costs are correlated from year to year. Classical standard errors treat the 826,358 rows as independent. **Clustered** standard errors treat each person as one unit of information:

```python
"""Day 19.3: one person, up to seven rows - standard errors that know it."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.panel import YEARS, fe_cluster, load, ols_cluster  # noqa: E402

p = load()
names = ["const", "dx", "male", "age", "age2"] + YEARS
X = np.column_stack([np.ones(len(p)), p[names[1:]].to_numpy(float)])
models = {"pooled OLS": ols_cluster(p.cost, X, p.person_id, names).loc["dx"],
          "person fixed effects": fe_cluster(p, "cost", ["dx", "age2"] + YEARS).loc["dx"]}
print(f"{p.person_id.nunique():,} people (clusters), {len(p):,} person-years")
print(f"{'':<22}{'estimate':>9}{'classical':>11}{'HC1':>8}{'clustered':>11}{'ratio':>7}")
for name, r in models.items():
    print(f"{name:<22}{r.coef:>9,.0f}{r.se_classic:>11.1f}{r.se_hc1:>8.1f}{r.se_cluster:>11.1f}"
          f"{r.se_cluster / r.se_classic:>7.2f}")
```

```text
121,421 people (clusters), 826,358 person-years
                       estimate  classical     HC1  clustered  ratio
pooled OLS                1,438       18.0    24.5       29.9   1.66
person fixed effects      1,382       27.4    33.4       35.6   1.30
```

Clustering raises the SE by 1.66× for pooled OLS and 1.30× for fixed effects. Fixed effects already absorb part of the within-person correlation (the stable part), so the correction is smaller. Cluster at the level where the correlation is, here the person. With few clusters (11 health regions, 2 provinces), clustered SEs are unreliable; Module 4 uses the wild cluster bootstrap for that.

---

## 19.4 Event study: before and after the diagnosis (40 min)

One coefficient for "after diagnosis" hides how the effect changes over time, and whether costs were already moving before. An **event study** replaces `dx` with one dummy for each year relative to the diagnosis (−4 to +5), leaving out the year before (−1) as the reference:

```python
"""Day 19.4: an event study - cost in each year before and after diagnosis, relative to the year before."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.panel import EVENTS, YEARS, fe_cluster, load  # noqa: E402

p = load()
r = fe_cluster(p, "cost", EVENTS + ["age2"] + YEARS).loc[EVENTS]
ks = [int(e.replace("e_m", "-").replace("e_", "")) for e in EVENTS]
print("years from diagnosis   cost difference vs the year before   95% CI")
for k, (_, row) in zip(ks, r.iterrows()):
    print(f"{k:>20}   {row.coef:>12,.0f}   {row.coef - 1.96 * row.se_cluster:>9,.0f} to {row.coef + 1.96 * row.se_cluster:,.0f}")
fig, ax = plt.subplots(figsize=(6.4, 3.6))
ax.errorbar(ks + [-1], list(r.coef) + [0], yerr=list(1.96 * r.se_cluster) + [0], fmt="o", color="#a78bfa", capsize=3)
ax.axhline(0, color="#888", lw=1)
ax.axvline(-0.5, color="#e5484d", lw=1, ls="--")
ax.set(xlabel="years from the first diabetes diagnosis", ylabel="extra cost per year (2025 $)",
       title="Event study: public cost around a diabetes diagnosis")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day19_event_study.png"), dpi=130)
```

```text
years from diagnosis   cost difference vs the year before   95% CI
                  -4             -1        -100 to 98
                  -3             48         -44 to 139
                  -2             16         -68 to 101
                   0          1,228       1,133 to 1,322
                   1          1,420       1,311 to 1,529
                   2          1,544       1,422 to 1,667
                   3          1,632       1,489 to 1,775
                   4          1,867       1,694 to 2,040
                   5          1,733       1,521 to 1,944
```

![Event study around a diabetes diagnosis](figures/day19_event_study.png)

- **No pre-trend.** The years before diagnosis are within $50 of the reference year. If costs had been rising before diagnosis, the post-diagnosis jump would partly reflect that rise rather than the diagnosis.
- **A jump, then growth.** Costs rise by $1,228 in the year of diagnosis and keep climbing to about $1,800 four to five years later, as complications accumulate. The single fixed-effects coefficient ($1,382) is a weighted average of these.
- **Caution for Module 4.** With diagnoses staggered over 2020–2025, two-way fixed effects compare newly diagnosed people with people diagnosed earlier, and when effects grow over time those comparisons can bias the single coefficient. Day 33 covers the estimators built for that (Callaway–Sant'Anna).

**Check it in R** with fixest, which absorbs both sets of fixed effects:

```r
# Day 19: the same two-way fixed-effects models with fixest (person and year fixed effects absorbed).
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(fixest) })
con <- dbConnect(duckdb(shared_home = FALSE))
p <- dbGetQuery(con, "SELECT * FROM read_parquet('m2/panel.parquet')")
dbDisconnect(con, shutdown = TRUE)
p$age2 <- (p$age - 60)^2 / 100
fe <- feols(cost ~ dx + age2 | person_id + year, data = p, cluster = ~person_id)
cat(sprintf("dx: %.1f  SE clustered by person %.1f   (observations %d)\n", coef(fe)[["dx"]], se(fe)[["dx"]], nobs(fe)))
p$rel <- ifelse(is.na(p$dx_year), -1000, p$year - p$dx_year)          # never diagnosed: a reference value
es <- feols(cost ~ i(rel, ref = c(-1, -1000), keep = -4:5) + age2 | person_id + year, data = p, cluster = ~person_id)
print(round(coeftable(es)[grep("rel", names(coef(es))), 1:2], 0))
```

```text
dx: 1382.4  SE clustered by person 35.6   (observations 825400)
        Estimate Std. Error
rel::-4       -1         51
rel::-3       48         47
rel::-2       16         43
rel::0      1228         48
rel::1      1420         56
rel::2      1544         63
rel::3      1632         73
rel::4      1867         88
rel::5      1733        108
```

fixest reproduces the coefficient, the clustered SE and every event-study estimate. It drops 958 singleton person-years (people seen only once), which carry no within-person information.

---

## 19.5 Truth check: diagnosis is not onset (25 min)

The panel measures diabetes by its first diagnosis in the claims. The truth file has the year it began.

```python
"""Day 19.5 (truth check): the claims diagnosis year is not the year diabetes began.

data/truth/history.csv has each person's true onset date. People whose first CLAIMS diagnosis falls in
2020-2025 include some whose diabetes started years earlier but showed no claims in 2019.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.panel import YEARS, fe_cluster, load  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

p = load()
h = duckdb.sql(f"""SELECT person_id, year(diabetes_from::DATE) AS onset FROM read_csv('{TRUTH}/history.csv')
                   WHERE diabetes_from IS NOT NULL""").df()
p = p.merge(h, on="person_id", how="left")
people = p.groupby("person_id")[["dx_year", "onset"]].first()
dx = people[people.dx_year.notna()]
print(f"{len(dx):,} people with a first claims diagnosis in 2020-2025; their TRUE onset:")
print(f"  same year {(dx.onset == dx.dx_year).mean():.1%}, earlier {(dx.onset < dx.dx_year).mean():.1%}, "
      f"later {(dx.onset > dx.dx_year).mean():.1%}, no diabetes at all (false positive) {dx.onset.isna().mean():.1%}")
print(f"  of those with true onset in 2020-2025, diagnosed in the claims by end-2025: "
      f"{people[(people.onset >= 2020)].dx_year.notna().mean():.1%}")
truth = p[~(p.onset < 2020)].copy()                       # drop people whose diabetes began before the panel
truth["dx_true"] = (truth.onset <= truth.year).astype(float)
r_claims = fe_cluster(p, "cost", ["dx", "age2"] + YEARS).loc["dx"]
r_true = fe_cluster(truth, "cost", ["dx_true", "age2"] + YEARS).loc["dx_true"]
print(f"\nfixed effects, claims diagnosis year: {r_claims.coef:,.0f} (SE {r_claims.se_cluster:.0f})")
print(f"fixed effects, TRUE onset year:       {r_true.coef:,.0f} (SE {r_true.se_cluster:.0f})")
```

```text
15,270 people with a first claims diagnosis in 2020-2025; their TRUE onset:
  same year 78.3%, earlier 16.4%, later 0.4%, no diabetes at all (false positive) 4.9%
  of those with true onset in 2020-2025, diagnosed in the claims by end-2025: 97.1%

fixed effects, claims diagnosis year: 1,382 (SE 36)
fixed effects, TRUE onset year:       1,273 (SE 38)
```

Of the people first diagnosed in the claims during 2020–2025, 78% truly developed diabetes that year. 16% had it earlier, but had no claims in 2019 (Day 6's look-back problem), and 5% are false positives. With the true onset year, the fixed-effects estimate is $1,273, not $1,382. Some of the "effect of diagnosis" belongs to people whose diabetes was already established and more expensive. A claims-based exposure is measured with error, and the error moves the estimate.

**Try it (15 min).** Estimate the effect on **public drug** costs separately for people aged 40–64 and 65–79 in 2019. Why do they differ so much?

<details><summary>Solution</summary>

```python
"""Day 19 try it: the diabetes effect on PUBLIC DRUG costs, for people under and over 65 in 2019."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.panel import YEARS, fe_cluster, load  # noqa: E402

p = load()
age19 = p[p.year == 2019].set_index("person_id").age
p["group"] = p.person_id.map(lambda i: "65-79 in 2019" if age19.get(i, 0) >= 65 else "40-64 in 2019")
for g, d in p.groupby("group"):
    r = fe_cluster(d, "drug", ["dx", "age2"] + YEARS).loc["dx"]
    print(f"{g}: public drug cost +{r.coef:,.0f} per year (95% CI {r.coef - 1.96 * r.se_cluster:,.0f} to "
          f"{r.coef + 1.96 * r.se_cluster:,.0f}), {d.person_id.nunique():,} people")
```

```text
40-64 in 2019: public drug cost +195 per year (95% CI 181 to 209), 88,979 people
65-79 in 2019: public drug cost +461 per year (95% CI 438 to 484), 32,442 people
```

The public drug plan pays $461 more a year for people 65–79, and $195 for people under 65. Diabetes drugs cost the same at any age. The difference is **who pays**: in Ontario most people under 65 have their drugs paid by private plans, invisible to public data (Days 1–2). A panel of public claims measures the public payer's cost, not the cost of the disease.

</details>

---

## 19.6 Fixed effects without year effects (15 min)

**Bug of the day.** An analyst runs person fixed effects on nominal costs, without year effects:

```python
"""Day 19 bug of the day: fixed effects in nominal dollars, without year effects."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.db import WAREHOUSE  # noqa: E402
from corridor.panel import YEARS, fe_cluster, load  # noqa: E402

p = load()
con = duckdb.connect(WAREHOUSE, read_only=True)
nominal = con.sql("SELECT person_id, year, total AS cost_nominal FROM fct_person_year_costs").df()
p = p.merge(nominal, on=["person_id", "year"])
for label, y, x in (("nominal $, no year effects", "cost_nominal", ["dx"]),
                    ("nominal $, year effects", "cost_nominal", ["dx", "age2"] + YEARS),
                    ("2025 $, year effects", "cost", ["dx", "age2"] + YEARS)):
    r = fe_cluster(p, y, x).loc["dx"]
    print(f"{label:<28} diabetes adds {r.coef:>6,.0f} per year")
```

```text
nominal $, no year effects   diabetes adds  1,539 per year
nominal $, year effects      diabetes adds  1,348 per year
2025 $, year effects         diabetes adds  1,382 per year
```

Without year effects, the estimate is $1,539, $191 too high. Everyone's nominal costs rise over time with prices, and diagnosed person-years are, by construction, later years. Year effects (or constant dollars, or both) take the common trend out. Fixed effects remove what is stable about a person, not what changes for everyone.

---

## 19.7 Mini-project: the annual cost of diabetes, by component (75 min)

For the Module 2 capstone: the extra annual public cost after a diabetes diagnosis, by component, with 95% CIs clustered by person, and by province.

```python
"""Day 19 mini-project: the annual cost of a diabetes diagnosis, by component, for the burden-of-illness report."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.panel import YEARS, fe_cluster, load  # noqa: E402

p = load()
rows = []
for comp in ("hospital", "physician", "drug", "cost"):
    r = fe_cluster(p, comp, ["dx", "age2"] + YEARS).loc["dx"]
    base = p[(p.dx == 0) & p.dx_year.notna()][comp].mean()
    rows.append({"component": "total" if comp == "cost" else comp, "extra per year": round(r.coef),
                 "95% CI": f"{r.coef - 1.96 * r.se_cluster:,.0f} to {r.coef + 1.96 * r.se_cluster:,.0f}",
                 "mean before diagnosis": round(base)})
t = pd.DataFrame(rows)
print("Person and year fixed effects, SEs clustered by person, public payer, 2025 dollars")
print(t.to_string(index=False))
by_prov = {prov: fe_cluster(d, "cost", ["dx", "age2"] + YEARS).loc["dx"] for prov, d in p.groupby("province")}
print("\nby province: " + "; ".join(f"{k} {r.coef:,.0f} (SE {r.se_cluster:.0f})" for k, r in by_prov.items()))
```

```text
Person and year fixed effects, SEs clustered by person, public payer, 2025 dollars
component  extra per year         95% CI  mean before diagnosis
 hospital             757     697 to 818                   1016
physician             286     268 to 305                    211
     drug             305     292 to 317                     34
    total            1382 1,313 to 1,452                   1417

by province: ON 1,403 (SE 46); QC 1,349 (SE 57)
```

A diagnosis adds about $1,380 a year (95% CI $1,313 to $1,452), roughly doubling the public cost of the people diagnosed. Hospital care is the largest part ($757). Drugs rise from almost nothing to $305 a year, though that is the public share only (19.5). Ontario and Quebec are within one standard error of each other. Write one paragraph for the report, with the 19.5 caveat about diagnosis dates.

### 19.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 19: person-year panel, fixed effects, clustered SEs, event study"
```

### Day 19 checklist

- [ ] I can build a person-year panel from claims and check its rows by year
- [ ] I can explain what person fixed effects remove and what they cannot (things that change over time)
- [ ] I cluster standard errors by person, and I know when clustering is unreliable (few clusters)
- [ ] I draw an event study, check pre-trends, and know that a single TWFE coefficient averages dynamic effects
- [ ] I include year effects (and constant dollars), and I treat a claims diagnosis date as a measured exposure, not onset

## Bloc français (30 min)

**Thème : les données de panel.**

> Les données administratives suivent les mêmes personnes année après année : ce sont des données de panel. Les effets fixes individuels comparent chaque personne à elle-même avant et après le diagnostic. Ils éliminent toutes les caractéristiques stables, observées ou non. Les erreurs-types doivent être regroupées par personne, car les coûts d'une même personne sont corrélés d'une année à l'autre.

| Français | English |
|---|---|
| les données de panel | panel data |
| la personne-année | the person-year |
| les effets fixes individuels | person fixed effects |
| les effets fixes temporels | year (time) fixed effects |
| la transformation intra-individuelle | the within transformation |
| les moindres carrés ordinaires groupés | pooled OLS |
| les erreurs-types regroupées | clustered standard errors |
| l'étude d'événement | the event study |
| la tendance préalable | the pre-trend |
| la date de diagnostic | the diagnosis date |
| l'apparition de la maladie | disease onset |
| les dollars constants | constant dollars |

**Exercices**

1. Translate: "Fixed effects compare each person with themselves."
2. Translate: « Sans effets fixes temporels, l'inflation gonfle l'effet du diagnostic. »
3. In three French sentences, explain why the diagnosis year is not the onset year.

<details><summary>Réponses</summary>

1. *Les effets fixes comparent chaque personne à elle-même.*
2. "Without year fixed effects, inflation inflates the effect of the diagnosis."
3. Example: *La date de diagnostic dans les données administratives est la date de la première facturation correspondante. Certaines personnes avaient le diabète depuis plusieurs années sans réclamation en 2019. Leur « nouveau » diagnostic est donc en réalité un cas déjà établi.*

</details>

---
