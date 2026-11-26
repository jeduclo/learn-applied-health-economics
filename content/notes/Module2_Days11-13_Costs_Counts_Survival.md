# Module 2 — Biostatistics and Econometrics for Health Data

Module 1 ended with a clean cohort and its costs. Module 2 asks the statistical questions an HTA or RWE team asks of those files. How much does a person with heart failure cost, on average? How often do people see a doctor or go to hospital? How long until they are admitted, or die? Health data break the textbook assumptions. Costs are skewed, many people have zero, counts vary more than Poisson allows, and follow-up ends before the event for most people. Each day takes one of these problems, fits the standard models in Python, checks them in R, and, where the generator allows, checks them against the true answer.

**What you build in Days 11–13**

| Day | You build | You learn |
|---|---|---|
| 11 | `corridor/m2.py` (the Module 2 analysis file), `corridor/costmodels.py`, `corridor/sim.py` | Why OLS on log costs gives the wrong budget, Duan's smearing, gamma GLMs, the modified Park test, out-of-sample model choice |
| 12 | Two-part and count models in `corridor/costmodels.py` | Zeros and two-part models, the extensive and intensive margins, Poisson with an offset, overdispersion and the negative binomial |
| 13 | `corridor/survival.py` | Censoring, Kaplan–Meier by hand, the log-rank test, Cox models, checking proportional hazards |

New Python packages (add them to your environment): `pip install statsmodels==0.15.0 scipy==1.18.1`. R needs `MASS` and `survival`, which come with R.

# DAY 11 — Skewed Costs: Log Models, Smearing and Gamma GLMs

A budget impact analysis needs the **mean** cost, because the payer pays for everyone. Health care costs are badly skewed, so the mean is hard to model. The habit of taking logs gives a good-looking regression that predicts the wrong mean. Today you fit OLS, log-OLS with Duan's smearing, and gamma GLMs to the cohort's 2025 costs. A simulation with a known answer shows when each one works, and cross-validation shows which predicts best on new people.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 11.1 Set up Module 2: one analysis file |
| 0:25 – 1:05 | 11.2 The shape of costs, and what it does to OLS |
| 1:05 – 1:20 | Break |
| 1:20 – 2:00 | 11.3 Log models and the retransformation problem |
| 2:00 – 2:40 | 11.4 A simulation with a known answer |
| 2:40 – 2:55 | Break |
| 2:55 – 3:35 | 11.5 The gamma GLM: model the mean directly |
| 3:35 – 3:55 | 11.6 Which family? The modified Park test |
| 3:55 – 4:10 | 11.7 A budget from exp(log cost) |
| 4:10 – 4:50 | 11.8 Mini-project: which model predicts best? |
| 4:50 – 5:00 | 11.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 11.1 Set up Module 2: one analysis file (25 min)

Every Module 2 day uses the same people: the Module 1 capstone cohort (6,224 adults aged 66+ with type 2 diabetes and CKD, index date 1 January 2025). One builder joins the capstone files to what the statistics days need from the warehouse: follow-up visit and stay counts, and the day of the first admission.

```text
pip install statsmodels==0.15.0 scipy==1.18.1
python day10/build_capstone.py          # if capstone/output/ is empty
python day11/build_analysis_file.py
```

```python
"""Module 2: one person-level analysis file for Days 11-19.

    python day11/build_analysis_file.py      # writes m2/analysis.parquet (person-level: git-ignored)

It starts from the Module 1 capstone (cohort and 3-year costs, index 2025-01-01) and adds what the
statistics days need from the warehouse: follow-up visit and stay counts, and the first admission.
"""

import os

from corridor.db import ROOT

M2 = os.path.join(ROOT, "m2")
ANALYSIS = os.path.join(M2, "analysis.parquet").replace("\\", "/")
CAPSTONE = os.path.join(ROOT, "capstone", "output").replace("\\", "/")
END = "DATE '2025-12-31'"

ANALYSIS_SQL = f"""
WITH c AS (SELECT * FROM read_parquet('{CAPSTONE}/cohort.parquet')),
k AS (SELECT * FROM read_parquet('{CAPSTONE}/costs_3yr.parquet')),
visits AS (
    SELECT c.person_id, count(*) AS fu_visits
    FROM c JOIN fct_physician_claims p ON p.person_id = c.person_id
         AND p.service_date BETWEEN c.index_date AND c.end_date
    GROUP BY 1),
stays AS (
    SELECT c.person_id, count(*) AS fu_stays, min(s.admit_date) AS first_admit
    FROM c JOIN fct_hospital_stays s ON s.person_id = c.person_id
         AND s.admit_date BETWEEN c.index_date AND c.end_date
    GROUP BY 1)
SELECT c.person_id, c.province, c.region, c.sex, c.age, c.income_quintile, c.rural,
       c.heart_failure, c.hypertension, c.copd, c.prior_stays, c.physician_visits AS base_visits,
       c.nephrology_visit, c.insulin, c.sglt2, c.drug_classes,
       b.total AS base_cost,
       c.index_date, c.end_date, c.died,
       f.days AS fu_days, f.hospital AS fu_hospital, f.physician AS fu_physician, f.drug AS fu_drug,
       f.total AS fu_cost,
       coalesce(v.fu_visits, 0) AS fu_visits, coalesce(s.fu_stays, 0) AS fu_stays,
       -- time to event in days from the index date (day 1 = index date)
       date_diff('day', c.index_date, c.end_date) + 1 AS t_end,
       date_diff('day', c.index_date, s.first_admit) + 1 AS t_admit
FROM c
JOIN k b ON b.person_id = c.person_id AND b.period = 'baseline_1'
JOIN k f ON f.person_id = c.person_id AND f.period = 'follow_up'
LEFT JOIN visits v ON v.person_id = c.person_id
LEFT JOIN stays s ON s.person_id = c.person_id
ORDER BY c.person_id
"""


def build(con):
    """Write m2/analysis.parquet from a warehouse connection and return the row count."""
    os.makedirs(M2, exist_ok=True)
    con.execute(f"COPY ({ANALYSIS_SQL}) TO '{ANALYSIS}' (FORMAT parquet)")
    return con.execute(f"SELECT count(*) FROM '{ANALYSIS}'").fetchall()[0][0]


def load(con=None, survivors=False):
    """The analysis file as a pandas DataFrame, with the derived columns the lessons use."""
    import duckdb
    import numpy as np

    if not os.path.exists(ANALYSIS):
        raise FileNotFoundError("m2/analysis.parquet is missing: run  python day11/build_analysis_file.py")
    con = con or duckdb.connect()
    df = con.sql(f"SELECT * FROM '{ANALYSIS}'").df()
    for col in ("rural", "heart_failure", "hypertension", "copd", "nephrology_visit", "insulin", "sglt2", "died"):
        df[col] = df[col].astype(int)
    df["age10"] = (df["age"] - 75) / 10           # age in decades, centred at 75
    df["male"] = (df["sex"] == "M").astype(int)
    df["qc"] = (df["province"] == "QC").astype(int)
    df["log_base"] = np.log(df["base_cost"] + 100)  # baseline cost on a log scale (+$100 for the few near 0)
    df["py"] = df["fu_days"] / 365.25             # follow-up person-years
    if survivors:
        df = df[df["died"] == 0].reset_index(drop=True)
    return df
```

```python
"""Day 11: build the Module 2 analysis file from the capstone outputs and the warehouse."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import show, warehouse  # noqa: E402
from corridor.m2 import ANALYSIS, build  # noqa: E402

con = warehouse()
n = build(con)
print(f"m2/analysis.parquet: {n:,} people")
show(con, f"""
    SELECT coalesce(province, 'All') AS province, count(*) AS people, sum(died::INT) AS deaths,
           round(avg(fu_cost)) AS mean_cost, sum(fu_visits) AS visits, sum(fu_stays) AS stays,
           count(t_admit) AS admitted
    FROM '{ANALYSIS}' GROUP BY ROLLUP (province) ORDER BY grouping(province), province""")
```

```text
m2/analysis.parquet: 6,224 people
province  people  deaths  mean_cost  visits  stays  admitted
      ON    3956     265       5397   42867   1494      1222
      QC    2268     167       4795   24164    828       652
     All    6224     432       5178   67031   2322      1874
```

`m2/analysis.parquet` is person-level, so `.gitignore` keeps it out of git, like the capstone files. Days 11 and 12 model **costs for the 5,792 people who survived 2025**, because each of them has a full year of costs. People who died have shorter and costlier follow-up. Days 12 and 13 bring them back in with offsets and survival models.

> **Why it matters at work:** One analysis file per project, built by code from versioned inputs, is what lets a reviewer rerun your numbers. Every Module 2 result traces back to the Module 1 capstone's fingerprints.
>
> **Where you'll meet this:** the "analysis dataset" in every statistical analysis plan · ICES and Statistics Canada research data centres, where only the analysis file comes into the project folder

---

## 11.2 The shape of costs, and what it does to OLS (40 min)

```python
"""Day 11.1: the shape of a year of costs, and what it does to OLS."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from scipy import stats  # noqa: E402
from statsmodels.stats.diagnostic import het_breuschpagan  # noqa: E402

from corridor.costmodels import fit_ols  # noqa: E402
from corridor.db import ROOT  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)        # people alive all of 2025: a full year of costs each
y = df["fu_cost"]
print(f"Survivors with a full 2025: {len(df):,}")
print(f"mean {y.mean():,.0f}   median {y.median():,.0f}   sd {y.std():,.0f}   max {y.max():,.0f}")
print(f"skewness {stats.skew(y):.2f}   (log scale: {stats.skew(np.log(y)):.2f})")
print(f"zeros: {(y == 0).sum()}   any hospital stay: {(df.fu_hospital > 0).mean():.1%}")

ols = fit_ols(df, "fu_cost")
lm, pval, _, _ = het_breuschpagan(ols.resid, ols.model.exog)
print(f"\nOLS: R2 {ols.rsquared:.3f}   mean prediction {ols.fittedvalues.mean():,.0f}   "
      f"lowest prediction {ols.fittedvalues.min():,.0f}   negative predictions {(ols.fittedvalues < 0).sum()}")
print(f"Breusch-Pagan test for constant variance: chi2 {lm:,.0f}, p = {pval:.1e}")
print("\nResidual spread by decile of the OLS prediction:")
dec = np.ceil(ols.fittedvalues.rank(pct=True) * 10).astype(int)
spread = ols.resid.groupby(dec).std()
print("  decile  " + "  ".join(f"{d:>6}" for d in spread.index))
print("  sd($)   " + "  ".join(f"{v:>6,.0f}" for v in spread.values))

fig, ax = plt.subplots(1, 2, figsize=(9, 3.2))
ax[0].hist(y / 1000, bins=60, color="#4f9cf9")
ax[0].set(title="2025 cost per survivor", xlabel="$ thousands", ylabel="people")
ax[1].hist(np.log(y), bins=60, color="#a78bfa")
ax[1].set(title="log(cost): two humps", xlabel="log dollars")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day11_shape.png"), dpi=130)
```

```text
Survivors with a full 2025: 5,792
mean 4,841   median 1,528   sd 6,905   max 59,464
skewness 2.51   (log scale: 0.49)
zeros: 0   any hospital stay: 27.7%

OLS: R2 0.098   mean prediction 4,841   lowest prediction 1,374   negative predictions 0
Breusch-Pagan test for constant variance: chi2 159, p = 1.5e-29

Residual spread by decile of the OLS prediction:
  decile       1       2       3       4       5       6       7       8       9      10
  sd($)    4,715   5,093   4,831   5,549   6,135   5,748   6,553   7,218   8,222   9,709
```

![2025 cost per survivor, in dollars and in logs](figures/day11_shape.png)

The mean ($4,841) is three times the median ($1,528), and the skewness is 2.5. On the log scale the distribution is almost symmetric, but it has **two humps**: people without a hospital stay (around $1,100) and people with one (around $12,000). Day 12 models those two groups separately.

OLS on dollars is not wrong for the mean. With an intercept, its predictions average exactly to the observed mean, and its slopes are unbiased under the usual conditions. Its problems are elsewhere:

- **The variance is not constant.** The residual spread doubles from the lowest to the highest decile of prediction (Breusch–Pagan p ≈ 10⁻²⁹). Use robust (HC1) standard errors, which `fit_ols` does.
- **The effects are additive.** Heart failure adds the same dollars to everyone. Costs usually work in proportions: heart failure multiplies an already high cost.
- **Predictions can be negative.** None are here, but with a sicker or healthier subgroup they can be.

The usual fix is to take logs. That fix has a trap.

---

## 11.3 Log models and the retransformation problem (40 min)

Fit OLS to $\log y$:

$$
\log y_i = x_i'\beta + \varepsilon_i
$$

The prediction $\exp(x_i'\hat\beta)$ estimates the **geometric** mean, not the mean. If $\varepsilon$ is normal with variance $\sigma^2$,

$$
E[y_i \mid x_i] = \exp(x_i'\beta) \times E[e^{\varepsilon_i}] = \exp\!\left(x_i'\beta + \tfrac{\sigma^2}{2}\right)
$$

Duan's **smearing estimator** (1983) drops the normality assumption and estimates $E[e^{\varepsilon}]$ by the average of $\exp(\hat\varepsilon_i)$ over the sample:

```python
def smearing_factor(log_model, groups=None):
    """Duan's smearing factor: the mean of exp(residual). With `groups` (an array aligned with the
    estimation sample), one factor per group, for errors whose variance differs by group."""
    e = np.exp(log_model.resid)
    if groups is None:
        return float(e.mean())
    return e.groupby(np.asarray(groups)).mean().to_dict()


def predict_log_ols(log_model, df, smear=1.0, groups=None):
    """exp(x'b) x smearing. `smear` is a number, or a dict looked up with `groups` (aligned with df)."""
    base = np.exp(log_model.predict(df))
    if isinstance(smear, dict):
        return base * np.array([smear[g] for g in np.asarray(groups)])
    return base * smear
```

```python
"""Day 11.2: OLS on log(cost), and getting back to dollars with Duan's smearing."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.costmodels import fit_log_ols, predict_log_ols, smearing_factor  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
lm = fit_log_ols(df, "fu_cost")
print("log-OLS coefficients (x100 = approximate % change in the GEOMETRIC mean):")
print(lm.params.round(3).to_string())
print(f"residual sd on the log scale: {np.sqrt(lm.scale):.3f}")

naive = predict_log_ols(lm, df)                                  # exp(x'b): the geometric mean
s = smearing_factor(lm)
smeared = predict_log_ols(lm, df, s)
by_hf = smearing_factor(lm, df["heart_failure"])
smeared_hf = predict_log_ols(lm, df, by_hf, df["heart_failure"])
print(f"\nsmearing factor: {s:.3f}    by heart failure: "
      + ", ".join(f"HF={k}: {v:.3f}" for k, v in by_hf.items()))

print("\nMean cost by heart failure: observed and predicted")
print(f"{'group':<8}{'observed':>10}{'exp(xb)':>10}{'smeared':>10}{'smeared by HF':>15}")
for g in (0, 1, "all"):
    m = slice(None) if g == "all" else (df["heart_failure"] == g).to_numpy()
    print(f"{('HF=' + str(g)) if g != 'all' else 'all':<8}{df['fu_cost'][m].mean():>10,.0f}{naive[m].mean():>10,.0f}"
          f"{smeared[m].mean():>10,.0f}{smeared_hf[m].mean():>15,.0f}")
```

```text
log-OLS coefficients (x100 = approximate % change in the GEOMETRIC mean):
Intercept           6.002
age10              -0.010
male                0.005
qc                 -0.230
heart_failure       0.763
copd                0.455
hypertension       -0.055
nephrology_visit    0.298
insulin             0.353
log_base            0.185
residual sd on the log scale: 1.128

smearing factor: 2.046    by heart failure: HF=0: 2.071, HF=1: 1.895

Mean cost by heart failure: observed and predicted
group     observed   exp(xb)   smeared  smeared by HF
HF=0         4,139     2,066     4,227          4,278
HF=1         9,113     5,175    10,588          9,809
all          4,841     2,505     5,125          5,059
```

Three lessons are in that table:

1. **exp(x'b) predicts half the cost.** $2,505 against $4,841 observed. The smearing factor is 2.05: the mean is twice the geometric mean.
2. **One smearing factor assumes the log-scale variance is the same for everyone.** It is not. The factor is 2.07 without heart failure and 1.90 with it. With one factor, the HF group is overpredicted by $1,475.
3. **Even smeared by group, log-OLS overpredicts** ($5,059 vs $4,841). The log-scale errors are not one distribution shifted by $x'\beta$. They are a mixture of two humps, and smearing cannot fix a mixture.

The coefficients are also on a different scale from the question. A log-OLS coefficient of 0.763 for heart failure says the *geometric mean* is $e^{0.763} = 2.14$ times higher. The payer wants the ratio of *means*.

**Try it (10 min).** Compute one smearing factor per province. Compare the predicted mean cost in each province with one factor and with two, and with the observed means.

<details><summary>Solution</summary>

```python
"""Day 11 try it: smearing factors by province. Does one factor fit both provinces?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.costmodels import fit_log_ols, predict_log_ols, smearing_factor  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
lm = fit_log_ols(df, "fu_cost")
one = smearing_factor(lm)
by = smearing_factor(lm, df["province"])
print(f"one factor {one:.3f}   by province: " + ", ".join(f"{k} {v:.3f}" for k, v in by.items()))
for name, p in (("one factor", predict_log_ols(lm, df, one)),
                ("by province", predict_log_ols(lm, df, by, df["province"]))):
    m = p.groupby(df["province"]).mean()
    print(f"{name:<12} ON {m['ON']:,.0f}  QC {m['QC']:,.0f}  difference {m['ON'] - m['QC']:,.0f}")
obs = df.groupby("province")["fu_cost"].mean()
print(f"{'observed':<12} ON {obs['ON']:,.0f}  QC {obs['QC']:,.0f}  difference {obs['ON'] - obs['QC']:,.0f}")
```

```text
one factor 2.046   by province: ON 1.963, QC 2.191
one factor   ON 5,581  QC 4,326  difference 1,255
by province  ON 5,356  QC 4,632  difference 723
observed     ON 5,081  QC 4,421  difference 660
```

The Quebec residuals are more spread out on the log scale (factor 2.19 against 1.96), so one factor exaggerates the provincial gap: $1,255 against $660 observed. Province-specific factors bring it to $723. A smearing factor per group is a model of the variance. You have to choose the groups, and it is easy to choose wrong.

</details>

---

## 11.4 A simulation with a known answer (40 min)

Real data never tell you the true mean. A simulation does. `corridor/sim.py` draws log-normal costs where the log-scale standard deviation is 1.0 for everyone (homoscedastic), or 1.0 without and 1.5 with heart failure (heteroscedastic):

```python
"""Day 11: simulated costs with a known true mean, to see which estimators recover it.

log(cost) = 7.3 + 0.8 hf + 0.1 age10 + e,   e ~ Normal(0, sigma^2)
sigma = 1.0 for everyone (homoscedastic), or 1.0 without and 1.5 with heart failure (heteroscedastic).
The true mean is exp(x'b + sigma^2 / 2), so every estimate can be checked against it.
"""

import numpy as np
import pandas as pd

B0, B_HF, B_AGE = 7.3, 0.8, 0.1


def skewed_costs(n=20_000, hetero=False, seed=2026):
    rng = np.random.default_rng(seed)
    hf = (rng.random(n) < 0.15).astype(int)
    age10 = rng.normal(0, 0.8, n)
    sigma = np.where(hf == 1, 1.5, 1.0) if hetero else np.ones(n)
    xb = B0 + B_HF * hf + B_AGE * age10
    cost = np.exp(xb + rng.normal(0, sigma))
    return pd.DataFrame({"hf": hf, "age10": age10, "cost": cost, "true_mean": np.exp(xb + sigma**2 / 2)})


def true_hf_increment(df, hetero):
    """True average incremental cost of heart failure in this sample (set hf to 1, then to 0)."""
    s1 = 1.5 if hetero else 1.0
    xb0 = B0 + B_AGE * df["age10"]
    return float(np.mean(np.exp(xb0 + B_HF + s1**2 / 2) - np.exp(xb0 + 0.5)))
```

The question is the one an HTA asks: what is the average incremental cost of heart failure? Each estimator answers with **recycled predictions**: predict everyone's cost with heart failure switched on, then off, and take the difference of the averages.

```python
def recycled_difference(predict, df, var, a=1, b=0):
    """Average predicted mean with `var` set to `a` for everyone, minus the same with `var` = `b`.
    `predict` is a function df -> predicted means. This is the incremental effect in dollars."""
    d1, d0 = df.copy(), df.copy()
    d1[var], d0[var] = a, b
    m1, m0 = np.mean(predict(d1)), np.mean(predict(d0))
    return float(m1), float(m0), float(m1 - m0)
```

```python
"""Day 11.3: which estimator recovers the true mean? Simulated costs with a known answer."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import statsmodels.api as sm  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.costmodels import gamma_log, recycled_difference  # noqa: E402
from corridor.sim import skewed_costs, true_hf_increment  # noqa: E402

for hetero in (False, True):
    df = skewed_costs(hetero=hetero)
    truth = true_hf_increment(df, hetero)
    lm = smf.ols("np.log(cost) ~ hf + age10", df).fit()
    s = float(np.mean(np.exp(lm.resid)))
    s_g = np.exp(lm.resid).groupby(df["hf"]).mean()
    gl = smf.glm("cost ~ hf + age10", df, family=gamma_log()).fit()
    ols = smf.ols("cost ~ hf + age10", df).fit()
    preds = {
        "OLS on dollars": ols.predict,
        "log-OLS, exp(xb)": lambda d: np.exp(lm.predict(d)),
        "log-OLS, smeared": lambda d: np.exp(lm.predict(d)) * s,
        "log-OLS, smeared by HF": lambda d: np.exp(lm.predict(d)) * d["hf"].map(s_g),
        "gamma GLM, log link": gl.predict,
    }
    print(f"\n=== {'Heteroscedastic' if hetero else 'Homoscedastic'} errors (sd 1.0{', 1.5 with HF' if hetero else ''})"
          f"   true mean {df.true_mean.mean():,.0f}   true HF increment {truth:,.0f}")
    print(f"{'estimator':<26}{'mean':>9}{'HF increment':>14}{'error':>9}")
    for name, f in preds.items():
        _, _, inc = recycled_difference(f, df, "hf")
        print(f"{name:<26}{np.mean(f(df)):>9,.0f}{inc:>14,.0f}{100 * (inc / truth - 1):>8.1f}%")
    s1 = 1.5 if hetero else 1.0
    print(f"hf slope: log-OLS {lm.params['hf']:.3f} (true 0.8, the log ratio of GEOMETRIC means)   "
          f"gamma GLM {gl.params['hf']:.3f} (true {0.8 + (s1**2 - 1) / 2:.3f}, the log ratio of MEANS)")
```

```text

=== Homoscedastic errors (sd 1.0)   true mean 2,886   true HF increment 3,001
estimator                      mean  HF increment    error
OLS on dollars                2,866         2,975    -0.9%
log-OLS, exp(xb)              1,738         1,764   -41.2%
log-OLS, smeared              2,862         2,905    -3.2%
log-OLS, smeared by HF        2,868         2,988    -0.4%
gamma GLM, log link           2,867         2,986    -0.5%
hf slope: log-OLS 0.784 (true 0.8, the log ratio of GEOMETRIC means)   gamma GLM 0.801 (true 0.800, the log ratio of MEANS)

=== Heteroscedastic errors (sd 1.0, 1.5 with HF)   true mean 3,575   true HF increment 7,732
estimator                      mean  HF increment    error
OLS on dollars                3,562         7,747     0.2%
log-OLS, exp(xb)              1,734         1,735   -77.6%
log-OLS, smeared              3,237         3,240   -58.1%
log-OLS, smeared by HF        3,570         7,807     1.0%
gamma GLM, log link           3,566         7,793     0.8%
hf slope: log-OLS 0.776 (true 0.8, the log ratio of GEOMETRIC means)   gamma GLM 1.437 (true 1.425, the log ratio of MEANS)
```

- With constant variance, every estimator except the naive exp(xb) is within about 3% of the truth.
- When the variance differs by heart failure, one smearing factor misses the increment by **58%**: it reports $3,240 against the true $7,732. Smearing by group fixes it only because we know which group drives the variance.
- The gamma GLM gets it right without being told. Its slope for heart failure is 1.437, not 0.8. It estimates the log ratio of **means**, which is 0.8 + (1.5² − 1²)/2 = 1.425 here. Log-OLS estimates the log ratio of *geometric* means. The two answer different questions, and only one of them is about money.
- OLS on dollars is also unbiased for the mean. It is noisier, and it cannot give a ratio.

---

## 11.5 The gamma GLM: model the mean directly (40 min)

A generalized linear model with a log link models the mean itself:

$$
\log E[y_i \mid x_i] = x_i'\beta \qquad\Longrightarrow\qquad E[y_i \mid x_i] = \exp(x_i'\beta)
$$

There is no retransformation. $e^{\beta_k}$ is a **ratio of means**. The family (gamma, Poisson) only says how the variance grows with the mean. It affects efficiency, not consistency: if the mean is right, the estimates are consistent whatever the true distribution, and robust standard errors take care of inference.

```python
def fit_glm(df, y, family="gamma", x=COVARIATES, offset=None):
    """GLM with a log link. family: 'gamma' or 'poisson' (Poisson here = quasi-likelihood: robust SEs,
    any non-negative y, no assumption that y is a count)."""
    fam = gamma_log() if family == "gamma" else sm.families.Poisson()
    return smf.glm(f"{y} ~ {x}", df, family=fam, offset=offset).fit(cov_type="HC1")
```

```python
"""Day 11.4: a gamma GLM with a log link models the mean directly."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.costmodels import fit_glm, recycled_difference  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
g = fit_glm(df, "fu_cost", "gamma")
ci = g.conf_int()
table = pd.DataFrame({"coef": g.params, "ratio of means": np.exp(g.params),
                      "95% CI low": np.exp(ci[0]), "95% CI high": np.exp(ci[1])})
print("Gamma GLM, log link, robust (HC1) standard errors")
print(table.drop("Intercept").round(3).to_string())
print(f"\nmean prediction {g.fittedvalues.mean():,.0f}  vs observed {df.fu_cost.mean():,.0f}")

print("\nIncremental cost in dollars (recycled predictions: everyone with, then everyone without)")
for var in ("heart_failure", "copd", "insulin", "qc"):
    m1, m0, d = recycled_difference(g.predict, df, var)
    print(f"  {var:<15} with {m1:>7,.0f}   without {m0:>7,.0f}   difference {d:>7,.0f}   ratio {m1 / m0:.3f}")
```

```text
Gamma GLM, log link, robust (HC1) standard errors
                   coef  ratio of means  95% CI low  95% CI high
age10            -0.013           0.987       0.943        1.032
male             -0.011           0.989       0.919        1.065
qc               -0.127           0.881       0.814        0.953
heart_failure     0.708           2.030       1.858        2.218
copd              0.358           1.430       1.260        1.623
hypertension     -0.031           0.969       0.889        1.056
nephrology_visit  0.326           1.385       1.286        1.492
insulin           0.148           1.159       1.072        1.254
log_base          0.135           1.144       1.105        1.185

mean prediction 4,862  vs observed 4,841

Incremental cost in dollars (recycled predictions: everyone with, then everyone without)
  heart_failure   with   8,505   without   4,191   difference   4,315   ratio 2.030
  copd            with   6,769   without   4,734   difference   2,036   ratio 1.430
  insulin         with   5,405   without   4,661   difference     743   ratio 1.159
  qc              with   4,475   without   5,079   difference    -604   ratio 0.881
```

People with heart failure cost 2.03 times as much (95% CI 1.86 to 2.22), holding the other covariates fixed. In dollars, the average increment is $4,315 per person per year. Quebec residents cost 12% less than comparable Ontarians, about $600. The drug exercise below and Day 12 split that between drugs and hospital care. The mean prediction ($4,862) is within 0.5% of the observed mean, with no smearing.

**Check it in R.** The same model with `glm(..., family = Gamma(link = "log"))`:

```r
# Day 11: the same gamma GLM in R. The coefficients should match Python to 3 decimals.
suppressPackageStartupMessages({ library(DBI); library(duckdb) })
con <- dbConnect(duckdb(shared_home = FALSE))
df <- dbGetQuery(con, "SELECT * FROM read_parquet('m2/analysis.parquet') WHERE NOT died")
dbDisconnect(con, shutdown = TRUE)
df <- transform(df, age10 = (age - 75) / 10, male = as.integer(sex == "M"), qc = as.integer(province == "QC"),
                log_base = log(base_cost + 100))
fit <- glm(fu_cost ~ age10 + male + qc + heart_failure + copd + hypertension + nephrology_visit + insulin + log_base,
           family = Gamma(link = "log"), data = df)
cat(sprintf("%-22s %8s %10s\n", "term", "coef", "ratio"))
for (k in names(coef(fit))) cat(sprintf("%-22s %8.3f %10.3f\n", k, coef(fit)[k], exp(coef(fit)[k])))
cat(sprintf("\nmean prediction %s  vs observed %s\n", format(round(mean(fitted(fit))), big.mark = ","),
            format(round(mean(df$fu_cost)), big.mark = ",")))
```

```text
term                       coef      ratio
(Intercept)               7.118   1233.881
age10                    -0.013      0.987
male                     -0.011      0.989
qc                       -0.127      0.881
heart_failureTRUE         0.708      2.030
copdTRUE                  0.358      1.430
hypertensionTRUE         -0.031      0.969
nephrology_visitTRUE      0.326      1.385
insulinTRUE               0.148      1.159
log_base                  0.135      1.144

mean prediction 4,862  vs observed 4,841
```

The coefficients agree to three decimals.

**Try it (10 min).** Model 2025 drug costs for survivors. Some people have none. Which family can you use? What is the Quebec–Ontario ratio, and the difference in dollars?

<details><summary>Solution</summary>

```python
"""Day 11 try it: model 2025 drug costs (some are zero) and compare the provinces."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.costmodels import fit_glm, recycled_difference  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
print(f"people with no public drug cost in 2025: {(df.fu_drug == 0).sum()} ({(df.fu_drug == 0).mean():.1%})")
g = fit_glm(df, "fu_drug", "poisson")         # a Poisson (quasi-likelihood) GLM accepts zeros; a gamma GLM does not
lo, hi = np.exp(g.conf_int().loc["qc"])
print(f"QC vs ON ratio of mean drug cost: {np.exp(g.params['qc']):.3f} (95% CI {lo:.3f} to {hi:.3f})")
m1, m0, d = recycled_difference(g.predict, df, "qc")
print(f"everyone in QC {m1:,.0f}   everyone in ON {m0:,.0f}   difference {d:,.0f} per person")
```

```text
people with no public drug cost in 2025: 156 (2.7%)
QC vs ON ratio of mean drug cost: 0.766 (95% CI 0.715 to 0.821)
everyone in QC 817   everyone in ON 1,067   difference -250 per person
```

A gamma GLM needs every $y > 0$; 156 people have a zero. A Poisson GLM with a log link (often called PPML, Poisson pseudo-maximum likelihood) needs only $y \ge 0$: it does not assume the outcome is a count, and with robust SEs it is a safe default for non-negative outcomes. Quebec's public plan pays 23% less per person than Ontario's for comparable people. That is RAMQ's deductible and coinsurance again (Day 1).

</details>

> **Why it matters at work:** "Patients with heart failure cost $4,315 more per year" is a sentence a payer can put in a budget. "Heart failure raises log costs by 0.76" is not. Report ratios of means with dollar increments from recycled predictions.
>
> **Where you'll meet this:** burden-of-illness studies · cost inputs for CDA-AMC and INESSS models · RWE cost comparisons between treatments (Module 3)

---

## 11.6 Which family? The modified Park test (20 min)

The family should match how the variance grows with the mean: $\text{Var}(y \mid x) \propto \mu^\lambda$. Manning and Mullahy's **modified Park test** estimates $\lambda$ by regressing the log squared residual on the log prediction:

$$
\log (y_i - \hat\mu_i)^2 = \gamma_0 + \lambda \log \hat\mu_i + u_i
$$

```python
def park_test(y, mu):
    """Modified Park test: regress log((y - mu)^2) on log(mu). The slope says how the variance grows
    with the mean: about 0 Gaussian, 1 Poisson, 2 gamma, 3 inverse Gaussian."""
    r = np.log((np.asarray(y) - np.asarray(mu)) ** 2)
    fit = sm.OLS(r, sm.add_constant(np.log(np.asarray(mu)))).fit(cov_type="HC1")
    return float(fit.params[1]), float(fit.bse[1])
```

```python
"""Day 11.5: the modified Park test - how does the variance grow with the mean?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.costmodels import fit_glm, park_test  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
for family in ("gamma", "poisson"):
    g = fit_glm(df, "fu_cost", family)
    lam, se = park_test(df["fu_cost"], g.fittedvalues)
    print(f"start from a {family:<7} GLM: lambda = {lam:.2f}  (95% CI {lam - 1.96 * se:.2f} to {lam + 1.96 * se:.2f})")
print("lambda: 0 = Gaussian (constant variance), 1 = Poisson, 2 = gamma, 3 = inverse Gaussian")
```

```text
start from a gamma   GLM: lambda = 1.27  (95% CI 1.14 to 1.39)
start from a poisson GLM: lambda = 1.30  (95% CI 1.17 to 1.42)
lambda: 0 = Gaussian (constant variance), 1 = Poisson, 2 = gamma, 3 = inverse Gaussian
```

$\lambda \approx 1.3$, with a confidence interval that excludes 2. The variance grows more slowly than the gamma family assumes, closer to Poisson. That is the two-hump mixture again. Both families give consistent means, so the choice matters for efficiency only, and the next section shows how little.

---

## 11.7 A budget from exp(log cost) (15 min)

**Bug of the day.** An analyst fits OLS to log costs (it looks great: symmetric residuals, a higher R²), predicts each person's log cost, exponentiates and adds up:

```python
"""Day 11 bug of the day: a budget built from exp(predicted log cost)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.costmodels import fit_glm, fit_log_ols  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
lm = fit_log_ols(df, "fu_cost")
budget_bug = np.exp(lm.predict(df)).sum()                 # the bug: back-transform without smearing
g = fit_glm(df, "fu_cost", "gamma")
print(f"Actual 2025 spending on these {len(df):,} people: ${df.fu_cost.sum() / 1e6:,.1f} M")
print(f"Budget from exp(log-OLS prediction):            ${budget_bug / 1e6:,.1f} M  "
      f"({100 * (budget_bug / df.fu_cost.sum() - 1):+.0f}%)")
print(f"Budget from the gamma GLM:                      ${g.fittedvalues.sum() / 1e6:,.1f} M  "
      f"({100 * (g.fittedvalues.sum() / df.fu_cost.sum() - 1):+.1f}%)")
```

```text
Actual 2025 spending on these 5,792 people: $28.0 M
Budget from exp(log-OLS prediction):            $14.5 M  (-48%)
Budget from the gamma GLM:                      $28.2 M  (+0.4%)
```

The budget is short by **48%**: $14.5 M against $28.0 M. Nothing errors and the regression output looks textbook. **Never exponentiate a log-scale prediction and call it a mean.** Use a GLM with a log link, or smear and check the result against the observed mean.

---

## 11.8 Mini-project: which model predicts best? (40 min)

Compare five models out of sample. Ten-fold cross-validation fits each model on nine tenths of the people and predicts the tenth it has not seen. Report the root mean squared error (RMSE), the mean absolute error (MAE), the mean error (bias), and the worst gap between mean predicted and mean observed cost across the ten deciles of prediction (calibration).

```python
"""Day 11 mini-project: which cost model predicts best out of sample? Ten-fold cross-validation."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.costmodels import (fit_glm, fit_log_ols, fit_ols, kfold_ids, predict_log_ols,  # noqa: E402
                                 smearing_factor)
from corridor.db import ROOT  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
y = "fu_cost"


def log_smeared(train, test):
    lm = fit_log_ols(train, y)
    return predict_log_ols(lm, test, smearing_factor(lm))


def log_smeared_hf(train, test):
    lm = fit_log_ols(train, y)
    return predict_log_ols(lm, test, smearing_factor(lm, train["heart_failure"]), test["heart_failure"])


MODELS = {
    "OLS": lambda tr, te: fit_ols(tr, y).predict(te),
    "log-OLS + smearing": log_smeared,
    "log-OLS + smearing by HF": log_smeared_hf,
    "gamma GLM": lambda tr, te: fit_glm(tr, y, "gamma").predict(te),
    "Poisson GLM": lambda tr, te: fit_glm(tr, y, "poisson").predict(te),
}

fold = kfold_ids(len(df))
pred = pd.DataFrame(index=df.index, columns=list(MODELS), dtype=float)
for k in range(10):
    train, test = df[fold != k], df[fold == k]
    for name, f in MODELS.items():
        pred.loc[test.index, name] = np.asarray(f(train, test))

rows = []
for name in MODELS:
    e = df[y] - pred[name]
    dec = np.ceil(pred[name].rank(pct=True) * 10).astype(int)
    calib = (df[y].groupby(dec).mean() - pred[name].groupby(dec).mean()).abs().max()
    rows.append({"model": name, "RMSE": np.sqrt((e**2).mean()), "MAE": e.abs().mean(),
                 "mean error": e.mean(), "worst decile gap": calib})
print("Out-of-sample (10-fold) prediction of 2025 cost per survivor, dollars")
print(pd.DataFrame(rows).round(0).to_string(index=False))

fig, ax = plt.subplots(figsize=(5.2, 4.2))
for name, colour in (("log-OLS + smearing", "#e5484d"), ("gamma GLM", "#4f9cf9")):
    dec = np.ceil(pred[name].rank(pct=True) * 10).astype(int)
    ax.plot(pred[name].groupby(dec).mean() / 1000, df[y].groupby(dec).mean() / 1000, "o-", color=colour, label=name)
lim = [0, 16]
ax.plot(lim, lim, color="#888", lw=1, ls="--")
ax.set(xlabel="mean predicted ($ thousands)", ylabel="mean observed ($ thousands)", xlim=lim, ylim=lim,
       title="Calibration by decile of prediction")
ax.legend()
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day11_calibration.png"), dpi=130)
```

```text
Out-of-sample (10-fold) prediction of 2025 cost per survivor, dollars
                   model   RMSE    MAE  mean error  worst decile gap
                     OLS 6572.0 4540.0        -1.0             522.0
      log-OLS + smearing 6704.0 4650.0      -284.0            3008.0
log-OLS + smearing by HF 6672.0 4634.0      -218.0            2323.0
               gamma GLM 6581.0 4558.0       -23.0            1090.0
             Poisson GLM 6578.0 4564.0        -2.0            1012.0
```

![Calibration by decile of prediction](figures/day11_calibration.png)

How to read it:

- **RMSE barely separates the models.** OLS is best ($6,572), the GLMs are within $10, log-OLS is $100–$130 worse. With R² around 0.10, most of the variation in one person's cost is unpredictable from these covariates.
- **Bias and calibration separate them clearly.** Both log-OLS versions over-predict on average (by $218–$284 out of sample; the mean error is observed minus predicted) and over-predict the top decile by $2,300–$3,000. The GLMs are unbiased and their worst decile is off by about $1,000.
- **Choose by the question.** For a mean difference in a large sample, OLS with robust SEs is fine. For ratios, predictions for subgroups, or anything that must stay positive, use a log-link GLM. Log-OLS is the one to avoid when the answer is in dollars.

Write two sentences for your notes: which model you would use for the Renavex budget impact cost inputs, and why.

### 11.9 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 11: analysis file, log-OLS and smearing, gamma GLMs, model choice"
```

### Day 11 checklist

- [ ] `python day11/build_analysis_file.py` builds `m2/analysis.parquet`, and git ignores it
- [ ] I can explain why exp(predicted log cost) is not the mean, and correct it with smearing
- [ ] I fit a gamma GLM with a log link and report ratios of means and dollar increments
- [ ] I can run and read a modified Park test
- [ ] I compare cost models out of sample on bias and calibration, not only RMSE

## Bloc français (30 min)

**Thème : modéliser des coûts asymétriques.**

> Les coûts de santé ont une distribution très asymétrique : la moyenne est trois fois plus élevée que la médiane. Si on applique les moindres carrés au logarithme des coûts, la prédiction retransformée estime la moyenne géométrique et sous-estime le budget. L'estimateur de smearing de Duan corrige ce biais, à condition que la variance soit la même pour tous. Le modèle linéaire généralisé avec une loi gamma et un lien logarithmique modélise directement la moyenne.

| Français | English |
|---|---|
| une distribution asymétrique | a skewed distribution |
| les moindres carrés ordinaires (MCO) | ordinary least squares (OLS) |
| le logarithme des coûts | log costs |
| la retransformation | retransformation (back to dollars) |
| la moyenne géométrique | the geometric mean |
| le modèle linéaire généralisé (MLG) | the generalized linear model (GLM) |
| la loi gamma | the gamma distribution |
| la fonction de lien logarithmique | the log link function |
| l'hétéroscédasticité | heteroscedasticity |
| le rapport des moyennes | the ratio of means |
| le coût différentiel | the incremental cost |
| la validation croisée | cross-validation |

**Exercices**

1. Translate: "The log-OLS prediction estimates the geometric mean, not the mean."
2. Translate: « Le coût différentiel de l'insuffisance cardiaque est de 4 315 $ par personne et par année. »
3. In three French sentences, explain to a manager why the budget from the log model was too low.

<details><summary>Réponses</summary>

1. *La prédiction du modèle log-MCO estime la moyenne géométrique, et non la moyenne.*
2. "The incremental cost of heart failure is $4,315 per person per year."
3. Example: *Le modèle a été estimé sur le logarithme des coûts. Quand on revient aux dollars sans correction, on obtient la moyenne géométrique, qui est environ deux fois plus faible que la moyenne. Le budget était donc sous-estimé de près de moitié.*

</details>

---

# DAY 12 — Zeros, Two-Part Models and Counts

Yesterday's costs had two humps: people with a hospital stay and people without one. Today you model the two groups separately with a two-part model, which also splits an effect into "more people admitted" and "costlier when admitted". Then you model counts: physician visits and hospital stays. You use person-years as an offset, and test for overdispersion with Poisson and negative binomial models. A truth check finds where the overdispersion comes from.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 12.1 Two humps, two groups |
| 0:30 – 1:15 | 12.2 The two-part model |
| 1:15 – 1:30 | Break |
| 1:30 – 1:50 | 12.3 Dropping the zeros |
| 1:50 – 2:35 | 12.4 Counts: Poisson, offsets and overdispersion |
| 2:35 – 2:50 | Break |
| 2:50 – 3:15 | 12.5 Where overdispersion comes from |
| 3:15 – 3:45 | 12.6 Seventy percent zeros are not excess zeros |
| 3:45 – 4:50 | 12.7 Mini-project: hospital cost by province, with bootstrap CIs |
| 4:50 – 5:00 | 12.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 12.1 Two humps, two groups (30 min)

```python
"""Day 12.1: the two humps of Day 11 are two groups of people."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
df["stay"] = np.where(df.fu_hospital > 0, "any stay", "no stay")
g = df.groupby("stay")["fu_cost"]
print(f"{'group':<10}{'people':>8}{'share':>8}{'mean':>9}{'median':>9}{'mean log':>10}")
for k, s in g:
    print(f"{k:<10}{len(s):>8,}{len(s) / len(df):>8.1%}{s.mean():>9,.0f}{s.median():>9,.0f}{np.log(s).mean():>10.2f}")
print(f"\nHospital cost: {(df.fu_hospital == 0).mean():.1%} zeros; "
      f"mean {df.fu_hospital.mean():,.0f}; mean among people with a stay {df.fu_hospital[df.fu_hospital > 0].mean():,.0f}")
```

```text
group       people   share     mean   median  mean log
any stay     1,607   27.7%   13,600   11,399      9.38
no stay      4,185   72.3%    1,478    1,165      7.05

Hospital cost: 72.3% zeros; mean 3,310; mean among people with a stay 11,931
```

The two humps of Day 11 are exactly these groups. A survivor with a stay costs $13,600 on average and one without costs $1,478. Hospital cost itself is zero for 72% of people. When the people with a stay have it, it averages $11,931. One regression has to explain two different things at once: *whether* someone is admitted, and *how much* it costs when they are. Those can depend on covariates in different ways.

---

## 12.2 The two-part model (45 min)

Split the mean into two parts:

$$
E[y \mid x] = \underbrace{\Pr(y > 0 \mid x)}_{\text{part 1: logit}} \times \underbrace{E[y \mid y > 0, x]}_{\text{part 2: gamma GLM, log link}}
$$

```python
class TwoPart:
    """Two-part model: Pr(y > 0) by logit, E[y | y > 0] by a gamma GLM with a log link.
    The mean is the product: E[y] = Pr(y > 0) x E[y | y > 0]."""

    def __init__(self, df, y, x=COVARIATES):
        df = df.assign(_any=(df[y] > 0).astype(int))
        self.part1 = smf.logit(f"_any ~ {x}", df).fit(disp=0)
        self.part2 = smf.glm(f"{y} ~ {x}", df[df._any == 1], family=gamma_log()).fit(cov_type="HC1")

    def prob(self, df):
        return np.asarray(self.part1.predict(df))

    def cond_mean(self, df):
        return np.asarray(self.part2.predict(df))

    def predict(self, df):
        return self.prob(df) * self.cond_mean(df)
```

```python
"""Day 12.2: a two-part model for hospital costs, and its two margins."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.costmodels import TwoPart, fit_glm, recycled_difference  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
tp = TwoPart(df, "fu_hospital")
t = pd.DataFrame({"part 1: odds ratio, any stay": np.exp(tp.part1.params),
                  "part 2: ratio of means, cost if a stay": np.exp(tp.part2.params)}).drop("Intercept")
print(t.round(3).to_string())

ppml = fit_glm(df, "fu_hospital", "poisson")      # one-part alternative: a Poisson GLM on all, zeros included
print(f"\nmean hospital cost: observed {df.fu_hospital.mean():,.0f}   two-part {tp.predict(df).mean():,.0f}   "
      f"one-part Poisson GLM {ppml.fittedvalues.mean():,.0f}")

print("\nHeart failure, incremental hospital cost (recycled predictions)")
p1, p0, dp = recycled_difference(tp.prob, df, "heart_failure")
c1, c0, dc = recycled_difference(tp.cond_mean, df, "heart_failure")
m1, m0, dm = recycled_difference(tp.predict, df, "heart_failure")
_, _, d_one = recycled_difference(ppml.predict, df, "heart_failure")
print(f"  Pr(any stay):        {p1:.3f} vs {p0:.3f}")
print(f"  cost if a stay:      {c1:,.0f} vs {c0:,.0f}")
print(f"  expected cost:       {m1:,.0f} vs {m0:,.0f}   difference {dm:,.0f}   (one-part Poisson GLM: {d_one:,.0f})")
d1, d0 = df.assign(heart_failure=1), df.assign(heart_failure=0)
extensive = np.mean((tp.prob(d1) - tp.prob(d0)) * tp.cond_mean(d0))
print(f"  of which more people admitted (extensive margin): {extensive:,.0f}; "
      f"costlier when admitted (intensive margin): {dm - extensive:,.0f}")
```

```text
                  part 1: odds ratio, any stay  part 2: ratio of means, cost if a stay
age10                                    0.969                                   0.999
male                                     0.990                                   1.007
qc                                       0.881                                   0.987
heart_failure                            3.093                                   1.257
copd                                     1.874                                   1.047
hypertension                             1.045                                   0.967
nephrology_visit                         1.622                                   1.136
insulin                                  1.073                                   0.986
log_base                                 1.076                                   1.027

mean hospital cost: observed 3,310   two-part 3,310   one-part Poisson GLM 3,310

Heart failure, incremental hospital cost (recycled predictions)
  Pr(any stay):        0.490 vs 0.242
  cost if a stay:      13,825 vs 10,997
  expected cost:       6,850 vs 2,703   difference 4,147   (one-part Poisson GLM: 4,035)
  of which more people admitted (extensive margin): 2,746; costlier when admitted (intensive margin): 1,401
```

The two parts tell different stories. Heart failure triples the odds of a stay (OR 3.09) and makes a stay 26% costlier. COPD almost doubles the odds of a stay, but a COPD stay costs about the same as any other. Quebec residents are a little less likely to be admitted, and their stays cost the same.

The **extensive margin** (more people admitted) gives $2,746 of heart failure's $4,147 increment. The **intensive margin** (costlier stays) gives $1,401. A disease management program that prevents admissions acts on the first. A shorter length of stay acts on the second. That split is why payers like two-part models.

The overall answer barely depends on the model. The two-part model and a one-part Poisson GLM both reproduce the mean exactly, and their increments differ by $112. Use the two-part model when the two margins matter for the question, not because there are zeros.

---

## 12.3 Dropping the zeros (20 min)

**Bug of the day.** An analyst can't fit a gamma GLM to hospital costs ("the response must be positive"), so they keep the people with a stay, fit it, and use the predictions as everyone's expected cost:

```python
"""Day 12 bug of the day: a hospital-cost model fitted only to people with a stay."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.costmodels import COVARIATES, TwoPart, gamma_log  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)
pos = df[df.fu_hospital > 0]
g = smf.glm(f"fu_hospital ~ {COVARIATES}", pos, family=gamma_log()).fit()   # the bug: zeros dropped
print(f"Expected hospital cost per person, used for a budget of {len(df):,} people:")
print(f"  gamma GLM on people with a stay: {g.predict(df).mean():>8,.0f}  -> ${g.predict(df).sum() / 1e6:,.1f} M")
print(f"  two-part model:                  {TwoPart(df, 'fu_hospital').predict(df).mean():>8,.0f}  "
      f"-> ${TwoPart(df, 'fu_hospital').predict(df).sum() / 1e6:,.1f} M")
print(f"  observed:                        {df.fu_hospital.mean():>8,.0f}  -> ${df.fu_hospital.sum() / 1e6:,.1f} M")
```

```text
Expected hospital cost per person, used for a budget of 5,792 people:
  gamma GLM on people with a stay:   11,403  -> $66.0 M
  two-part model:                     3,310  -> $19.2 M
  observed:                           3,310  -> $19.2 M
```

The budget is **$66.0 M instead of $19.2 M**. The model answers "what does a stay cost?", not "what does a person cost?". Dropping zeros changes the question. Keep part 1, or use a model that accepts zeros (Poisson GLM).

> **Why it matters at work:** Costs of adverse events, hospital costs, and costs of a rare procedure all have mostly zeros. Reviewers check whether the cost per patient includes the patients who had none.
>
> **Where you'll meet this:** cost inputs for economic models (Module 5) · RWE comparisons of hospital use between drugs · budget impact analyses

---

## 12.4 Counts: Poisson, offsets and overdispersion (45 min)

Now use everyone, including the 432 people who died. Their follow-up is shorter, so they had less time to see a doctor. A count model handles that with an **offset**: $\log(\text{person-years})$ enters the model with its coefficient fixed at 1, so the model is for the *rate*:

$$
\log E[\text{visits}_i] = \log(\text{py}_i) + x_i'\beta \qquad \Longrightarrow \qquad \frac{E[\text{visits}_i]}{\text{py}_i} = e^{x_i'\beta}
$$

$e^{\beta_k}$ is an **incidence rate ratio** (IRR).

```python
def fit_counts(df, y, x=COVARIATES, exposure="py"):
    """Poisson GLM and negative binomial (NB2) for a count, with log(person-years) as the offset."""
    off = np.log(df[exposure])
    pois = smf.glm(f"{y} ~ {x}", df, family=sm.families.Poisson(), offset=off).fit()
    nb = smf.negativebinomial(f"{y} ~ {x}", df, offset=off).fit(disp=0, maxiter=200)
    return pois, nb
```

```python
"""Day 12.4: physician visits as a count - Poisson, overdispersion and the negative binomial."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.costmodels import dispersion, fit_counts  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load()                      # everyone, including the 432 who died: the offset handles short follow-up
print(f"{len(df):,} people, {df.py.sum():,.1f} person-years, {df.fu_visits.sum():,} visits "
      f"({df.fu_visits.sum() / df.py.sum():.2f} per person-year)")
print(f"visits per person: mean {df.fu_visits.mean():.2f}, variance {df.fu_visits.var():.2f}")

pois, nb = fit_counts(df, "fu_visits")
print(f"Poisson Pearson dispersion: {dispersion(pois):.2f}    NB2 alpha: {nb.params['alpha']:.3f}")
robust = pois.model.fit(cov_type="HC1")         # same coefficients, sandwich standard errors
t = pd.DataFrame({"IRR": np.exp(pois.params), "SE Poisson": pois.bse, "SE robust": robust.bse,
                  "IRR NB2": np.exp(nb.params.drop("alpha")), "SE NB2": nb.bse.drop("alpha")})
print(t.drop("Intercept").round(3).to_string())
```

```text
6,224 people, 6,003.8 person-years, 67,031 visits (11.16 per person-year)
visits per person: mean 10.77, variance 20.64
Poisson Pearson dispersion: 1.37    NB2 alpha: 0.032
                    IRR  SE Poisson  SE robust  IRR NB2  SE NB2
age10             1.028       0.005      0.006    1.029   0.006
male              0.992       0.008      0.009    0.992   0.009
qc                0.992       0.008      0.009    0.991   0.009
heart_failure     1.414       0.010      0.012    1.412   0.012
copd              1.139       0.015      0.017    1.138   0.018
hypertension      1.062       0.009      0.011    1.062   0.010
nephrology_visit  1.134       0.008      0.009    1.134   0.009
insulin           1.000       0.009      0.010    0.999   0.010
log_base          1.015       0.004      0.004    1.015   0.004
```

A Poisson count has variance equal to its mean. Here the variance (20.6) is about twice the mean (10.8), and the Pearson dispersion is 1.37. This is **overdispersion**. It does not bias the Poisson coefficients, but the Poisson standard errors are too small, here by 15–20%. Two fixes give the same answer:

- **Robust (sandwich) standard errors** on the Poisson model.
- **A negative binomial (NB2) model**, with variance $\mu + \alpha\mu^2$. Here $\hat\alpha = 0.032$.

The IRRs barely move. Heart failure means 41% more visits per person-year, COPD 14% more.

**Check it in R.** `MASS::glm.nb` reports $\theta = 1/\alpha$. The script also refits the two-part model:

```r
# Day 12: negative binomial and two-part models in R. Compare with the Python output.
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(MASS) })
con <- dbConnect(duckdb(shared_home = FALSE))
df <- dbGetQuery(con, "SELECT * FROM read_parquet('m2/analysis.parquet')")
dbDisconnect(con, shutdown = TRUE)
df <- transform(df, age10 = (age - 75) / 10, male = as.integer(sex == "M"), qc = as.integer(province == "QC"),
                log_base = log(base_cost + 100), py = fu_days / 365.25)
x <- "age10 + male + qc + heart_failure + copd + hypertension + nephrology_visit + insulin + log_base"

nb <- glm.nb(as.formula(paste("fu_visits ~", x, "+ offset(log(py))")), data = df)
cat(sprintf("NB2 visits: theta %.1f, so alpha = 1/theta = %.3f;  HF IRR %.3f\n",
            nb$theta, 1 / nb$theta, exp(coef(nb)[["heart_failureTRUE"]])))

s <- subset(df, !died)
p1 <- glm(as.formula(paste("I(fu_hospital > 0) ~", x)), family = binomial, data = s)
p2 <- glm(as.formula(paste("fu_hospital ~", x)), family = Gamma(link = "log"), data = subset(s, fu_hospital > 0))
pred <- function(d) predict(p1, d, type = "response") * predict(p2, d, type = "response")
cat(sprintf("two-part mean hospital cost %s (observed %s)\n",
            format(round(mean(pred(s))), big.mark = ","), format(round(mean(s$fu_hospital)), big.mark = ",")))
hf1 <- transform(s, heart_failure = TRUE); hf0 <- transform(s, heart_failure = FALSE)
cat(sprintf("HF increment %s\n", format(round(mean(pred(hf1)) - mean(pred(hf0))), big.mark = ",")))
```

```text
NB2 visits: theta 31.4, so alpha = 1/theta = 0.032;  HF IRR 1.412
two-part mean hospital cost 3,310 (observed 3,310)
HF increment 4,147
```

**Try it (10 min).** Add `died` to the visit model and fit it with and without the offset. What happens to the IRR for `died`?

<details><summary>Solution</summary>

```python
"""Day 12 try it: the visit model without the person-years offset."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import statsmodels.api as sm  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.costmodels import COVARIATES  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load()
x = COVARIATES + " + died"
with_off = smf.glm(f"fu_visits ~ {x}", df, family=sm.families.Poisson(), offset=np.log(df.py)).fit()
no_off = smf.glm(f"fu_visits ~ {x}", df, family=sm.families.Poisson()).fit()
for name, m in (("with offset", with_off), ("no offset", no_off)):
    print(f"{name:<12} IRR for died: {np.exp(m.params['died']):.2f}")
rate = df.groupby("died").apply(lambda g: g.fu_visits.sum() / g.py.sum(), include_groups=False)
count = df.groupby("died").fu_visits.mean()
print(f"visits per person:      survivors {count[0]:.1f}, died {count[1]:.1f}")
print(f"visits per person-year: survivors {rate[0]:.1f}, died {rate[1]:.1f}")
```

```text
with offset  IRR for died: 1.04
no offset    IRR for died: 0.52
visits per person:      survivors 11.1, died 6.4
visits per person-year: survivors 11.1, died 12.9
```

Without the offset, people who died seem to use half as much care (IRR 0.52). Per person-year, they use slightly more (12.9 against 11.1 visits). Forgetting the offset turns "observed for less time" into "uses less care". That is Day 7's per-person versus per-person-year lesson, in a regression.

</details>

---

## 12.5 Where overdispersion comes from (25 min)

**Truth check.** Overdispersion usually means unobserved differences between people: some see the doctor more for reasons the data don't record. The generator gives each person a hidden **frailty** that multiplies their visit rate. Real data never have this column; `data/truth/` does.

```python
"""Day 12.5 (truth check): where does the overdispersion in visits come from?

The generator gives each person a hidden frailty that multiplies their visit rate. Real data have
no such column; here data/truth/ has it, so we can add it and watch the overdispersion shrink.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402

from corridor.costmodels import COVARIATES, dispersion, fit_counts  # noqa: E402
from corridor.m2 import load  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

df = load()
frailty = duckdb.sql(f"SELECT person_id, frailty FROM read_csv('{TRUTH}/persons_truth.csv')").df()
df = df.merge(frailty, on="person_id")
df["log_frailty"] = np.log(df["frailty"])
print(f"hidden frailty in the cohort: mean {df.frailty.mean():.2f}, sd {df.frailty.std():.2f}")
for label, x in (("observed covariates", COVARIATES), ("+ hidden frailty", COVARIATES + " + log_frailty")):
    pois, nb = fit_counts(df, "fu_visits", x)
    print(f"{label:<22} Poisson dispersion {dispersion(pois):.2f}   NB2 alpha {nb.params['alpha']:.3f}   "
          f"HF IRR {np.exp(pois.params['heart_failure']):.3f}")
```

```text
hidden frailty in the cohort: mean 1.10, sd 0.53
observed covariates    Poisson dispersion 1.37   NB2 alpha 0.032   HF IRR 1.414
+ hidden frailty       Poisson dispersion 1.11   NB2 alpha 0.009   HF IRR 1.438
```

With the hidden frailty added, the dispersion falls from 1.37 to 1.11 and $\alpha$ from 0.032 to 0.009. The negative binomial's $\alpha$ was standing in for frailty. This is the gamma–Poisson mixture behind NB2: a Poisson rate multiplied by a gamma-distributed frailty gives a negative binomial count. The heart failure IRR rises a little when frailty is controlled (1.414 to 1.438). For a count model the omitted frailty is independent of heart failure here, so it adds noise rather than bias.

---

## 12.6 Seventy percent zeros are not excess zeros (30 min)

Seventy percent of the cohort had no hospital stay in follow-up. That tempts people to fit a zero-inflated model. First ask: does a plain Poisson already predict 70% zeros?

```python
"""Day 12.6: hospital stays - 70% zeros, but are they EXCESS zeros?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from scipy import stats  # noqa: E402

from corridor.costmodels import dispersion, fit_counts  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load()
pois, nb = fit_counts(df, "fu_stays")
mu_p = pois.fittedvalues.to_numpy()
mu_n = nb.predict(df, offset=np.log(df.py)).to_numpy()
a = nb.params["alpha"]
k = np.arange(3)
rows = {"observed": [(df.fu_stays == j).mean() for j in k] + [(df.fu_stays >= 3).mean()],
        "Poisson": [stats.poisson.pmf(j, mu_p).mean() for j in k] + [stats.poisson.sf(2, mu_p).mean()],
        "NB2": [stats.nbinom.pmf(j, 1 / a, 1 / (1 + a * mu_n)).mean() for j in k]
        + [stats.nbinom.sf(2, 1 / a, 1 / (1 + a * mu_n)).mean()]}
print("Share of people with 0, 1, 2, 3+ stays in follow-up")
print((100 * pd.DataFrame(rows, index=["0", "1", "2", "3+"]).T).round(2).to_string())
print(f"\nPoisson dispersion {dispersion(pois):.2f}   NB2 alpha {a:.4f}")
r2 = pois.resid_pearson**2
top = r2.sort_values(ascending=False).index[:10]
print(f"the 10 largest Pearson terms: {r2[top].sum():.0f} of {r2.sum():,.0f}; all 10 died within "
      f"{df.loc[top, 'fu_days'].max()} days of index with a stay")
surv, _ = fit_counts(df[df.died == 0], "fu_stays")
print(f"Poisson dispersion among survivors: {dispersion(surv):.2f}")
print("IRRs (Poisson):", ", ".join(f"{v} {np.exp(pois.params[v]):.2f}" for v in ("heart_failure", "copd", "nephrology_visit", "qc")))
```

```text
Share of people with 0, 1, 2, 3+ stays in follow-up
              0      1    2    3+
observed  69.89  24.12  5.0  1.00
Poisson   70.07  23.85  5.0  1.08
NB2       70.07  23.84  5.0  1.08

Poisson dispersion 1.37   NB2 alpha 0.0002
the 10 largest Pearson terms: 905 of 8,504; all 10 died within 31 days of index with a stay
Poisson dispersion among survivors: 1.04
IRRs (Poisson): heart_failure 2.30, copd 1.49, nephrology_visit 1.44, qc 0.98
```

Yes. The Poisson model predicts 70.07% zeros against 69.89% observed, and gets the 1s, 2s and 3+ right too. The NB2 model finds almost no extra variance ($\alpha$ = 0.0002). Many zeros are not **excess** zeros: a rare event with a low rate gives lots of zeros on its own. Check observed against predicted counts before you reach for a zero-inflated model.

The Pearson dispersion of 1.37 is misleading here. Ten people who died within a month of index, each with a stay, contribute 905 of the Pearson statistic's 8,504. Their offset is tiny, so one stay is a huge residual. Among survivors, the dispersion is 1.04. Look at what drives a diagnostic before you act on it.

---

## 12.7 Mini-project: hospital cost by province, with bootstrap CIs (65 min)

The burden-of-illness question for Module 2's capstone: what is the expected hospital cost per person in each province, and what is heart failure's increment? Standardize both provinces to the whole cohort's case mix (recycled predictions), and get 95% confidence intervals from 200 bootstrap samples: draw people with replacement, refit both parts, recompute. It takes about 30 seconds.

```python
"""Day 12 mini-project: expected hospital cost by province and for heart failure, with bootstrap CIs."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.costmodels import TwoPart, recycled_difference  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load(survivors=True)


def estimates(d):
    tp = TwoPart(d, "fu_hospital")
    p_on, p_qc = (tp.prob(d.assign(qc=v)).mean() for v in (0, 1))
    m_qc, m_on, d_qc = recycled_difference(tp.predict, d, "qc")
    _, _, d_hf = recycled_difference(tp.predict, d, "heart_failure")
    return {"Pr(stay) ON": p_on, "Pr(stay) QC": p_qc, "cost ON": m_on, "cost QC": m_qc,
            "QC - ON": d_qc, "HF increment": d_hf}


point = estimates(df)
rng = np.random.default_rng(2026)
boot = pd.DataFrame([estimates(df.iloc[rng.integers(0, len(df), len(df))]) for _ in range(200)])
print("Two-part model, hospital cost per survivor in 2025 (standardized to the whole cohort's mix)")
print(f"{'quantity':<14}{'estimate':>10}{'95% CI (bootstrap, 200)':>28}")
for k, v in point.items():
    lo, hi = boot[k].quantile([0.025, 0.975])
    fmt = (lambda z: f"{z:.3f}") if k.startswith("Pr") else (lambda z: f"{z:,.0f}")
    print(f"{k:<14}{fmt(v):>10}{fmt(lo):>16} to {fmt(hi):>8}")
```

```text
Two-part model, hospital cost per survivor in 2025 (standardized to the whole cohort's mix)
quantity        estimate     95% CI (bootstrap, 200)
Pr(stay) ON        0.286           0.272 to    0.301
Pr(stay) QC        0.262           0.244 to    0.281
cost ON            3,425           3,261 to    3,636
cost QC            3,108           2,859 to    3,439
QC - ON             -317            -650 to       39
HF increment       4,147           3,602 to    4,739
```

At the same case mix, Quebec residents are a little less likely to have a stay (26.2% vs 28.6%), and their expected hospital cost is $317 lower, but the interval includes zero (−$650 to $39). Heart failure adds $4,147 (95% CI $3,602 to $4,739). The bootstrap resamples **people**, not rows, so it respects the fact that each person's two parts come from the same data.

Write a short paragraph a provincial analyst could read: the expected cost in each province, the uncertainty, and the heart failure increment, split into its two margins (12.2).

### 12.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 12: two-part models, count models with offsets, overdispersion"
```

### Day 12 checklist

- [ ] I can fit a two-part model and split an effect into its extensive and intensive margins
- [ ] I never model costs only among people with a positive cost when I need the cost per person
- [ ] My count models use log(person-years) as an offset, and I report incidence rate ratios
- [ ] I check overdispersion and use robust SEs or a negative binomial model
- [ ] I compare observed and predicted zeros before considering a zero-inflated model

## Bloc français (30 min)

**Thème : les zéros et les données de comptage.**

> Sept personnes sur dix n'ont eu aucun séjour à l'hôpital. Le modèle en deux parties estime d'abord la probabilité d'un séjour, puis le coût d'un séjour. Pour les visites médicales, on utilise un modèle de Poisson avec le logarithme des personnes-années comme terme de décalage. La variance des visites dépasse leur moyenne : c'est la surdispersion. Le modèle binomial négatif en tient compte.

| Français | English |
|---|---|
| le modèle en deux parties | the two-part model |
| la probabilité d'un séjour | the probability of a stay |
| la marge extensive | the extensive margin |
| la marge intensive | the intensive margin |
| les données de comptage | count data |
| le terme de décalage | the offset |
| le rapport des taux d'incidence | the incidence rate ratio (IRR) |
| la surdispersion | overdispersion |
| la loi binomiale négative | the negative binomial distribution |
| l'excès de zéros | excess zeros |
| le rééchantillonnage (bootstrap) | the bootstrap |
| l'intervalle de confiance | the confidence interval |

**Exercices**

1. Translate: "Without the offset, people who died seem to use less care."
2. Translate: « La plupart des zéros ne sont pas un excès de zéros. »
3. In three French sentences, explain the two margins of the heart failure increment.

<details><summary>Réponses</summary>

1. *Sans le terme de décalage, les personnes décédées semblent utiliser moins de soins.*
2. "Most of the zeros are not excess zeros."
3. Example: *L'insuffisance cardiaque augmente la probabilité d'être hospitalisé : c'est la marge extensive. Elle augmente aussi le coût d'un séjour : c'est la marge intensive. Environ deux tiers du coût différentiel viennent de la première marge.*

</details>

---

# DAY 13 — Survival I: Kaplan–Meier and Cox

Time to death and time to first hospital admission are core outcomes in HTA: survival curves feed a model's health states, and hazard ratios often carry the treatment effect. Today you estimate survival curves with censored data (Kaplan–Meier, by hand and with statsmodels), compare groups with the log-rank test, fit Cox models, and check the proportional hazards assumption. A truth check fits Cox to the whole population with the generator's own covariates and recovers its death model.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 13.1 Time-to-event data |
| 0:30 – 1:10 | 13.2 Kaplan–Meier by hand |
| 1:10 – 1:25 | Break |
| 1:25 – 2:00 | 13.3 Curves by group and the log-rank test |
| 2:00 – 2:40 | 13.4 The Cox model |
| 2:40 – 2:55 | Break |
| 2:55 – 3:30 | 13.5 Checking proportional hazards |
| 3:30 – 4:00 | 13.6 Truth check: does Cox recover the generator? |
| 4:00 – 4:15 | 13.7 The status column |
| 4:15 – 4:50 | 13.8 Mini-project: what predicts a first admission? |
| 4:50 – 5:00 | 13.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 13.1 Time-to-event data (30 min)

Every survival analysis needs two columns per person:

| Column | In `m2/analysis.parquet` | Meaning |
|---|---|---|
| time | `t_end` (death), `t_admit` or `t_end` (admission) | days from the index date to the event or to the end of observation (index date = day 1) |
| status | `died`, or "has a `t_admit`" | 1 = the event happened at that time, 0 = **censored**: still event-free when observation stopped |

Censoring is information, not missing data. A person who reached 31 December 2025 alive tells you they survived at least 365 days. Two shortcuts throw that away:

- **"Proportion who died"** counts censored people as survivors for the whole period. It is right only if everyone is followed for the same length of time. In this cohort they are (everyone starts on 1 January 2025), which is why it matches Kaplan–Meier for death. In a cohort with staggered entry, it does not.
- **Mean time to event among people who had it** ignores everyone who did not have it yet.

For time to first admission, death **censors**: a person who died on day 100 without an admission was at risk for 100 days. This answers "how fast are people admitted, while alive?". Day 15 asks the different question "what share of people are admitted before they die?", which needs competing-risks methods.

```python
def admission_outcome(df):
    """Time to first hospital admission; death or the end of follow-up censors."""
    event = df["t_admit"].notna().astype(int)
    time = np.where(event == 1, df["t_admit"], df["t_end"]).astype(int)
    return time, event.to_numpy()
```

---

## 13.2 Kaplan–Meier by hand (40 min)

At each time $t_j$ when someone has the event, with $n_j$ people still at risk and $d_j$ events,

$$
\hat S(t) = \prod_{t_j \le t} \left(1 - \frac{d_j}{n_j}\right)
$$

Censored people stay in the risk set up to their censoring time, then leave. Greenwood's formula gives the standard error.

```python
def km(time, event):
    """Kaplan-Meier product-limit estimate, one row per distinct event time.

    At each time t: S(t) = S(t-) x (1 - d / n), where n = people still at risk just before t
    (not yet failed or censored) and d = events at t. Censored people leave the risk set after t.
    Greenwood's formula gives the standard error.
    """
    t, e = np.asarray(time), np.asarray(event).astype(int)
    rows, s, gw = [], 1.0, 0.0
    for u in np.unique(t[e == 1]):
        n = int((t >= u).sum())
        d = int(((t == u) & (e == 1)).sum())
        s *= 1 - d / n
        gw += d / (n * (n - d)) if n > d else 0.0
        rows.append((u, n, d, s, s * np.sqrt(gw)))
    return pd.DataFrame(rows, columns=["time", "at_risk", "events", "surv", "se"])


def surv_at(table, t):
    """S(t) from a km() table (a step function: the last value at or before t)."""
    before = table[table["time"] <= t]
    return 1.0 if before.empty else float(before["surv"].iloc[-1])
```

```python
"""Day 13.2: Kaplan-Meier by hand on eight people, then on the cohort."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from statsmodels.duration.survfunc import SurvfuncRight  # noqa: E402

from corridor.m2 import load  # noqa: E402
from corridor.survival import km, surv_at  # noqa: E402

# eight people: days followed, and whether follow-up ended with the event (1) or censoring (0)
time = [30, 45, 45, 90, 120, 200, 300, 365]
event = [1, 1, 0, 1, 0, 1, 0, 0]
print("Eight people:", list(zip(time, event)))
print(km(time, event).round(3).to_string(index=False))
print(f"naive 'share without the event': {1 - sum(event) / len(event):.3f}   KM at day 365: {surv_at(km(time, event), 365):.3f}")

df = load()
tab = km(df.t_end, df.died)
sf = SurvfuncRight(df.t_end, df.died)
print(f"\nCohort, time to death: {len(df):,} people, {df.died.sum()} deaths")
for day in (90, 180, 365):
    print(f"  S({day}) = {surv_at(tab, day):.4f}   (statsmodels: {sf.surv_prob[sf.surv_times <= day][-1]:.4f})")
```

```text
Eight people: [(30, 1), (45, 1), (45, 0), (90, 1), (120, 0), (200, 1), (300, 0), (365, 0)]
 time  at_risk  events  surv    se
   30        8       1 0.875 0.117
   45        7       1 0.750 0.153
   90        5       1 0.600 0.182
  200        3       1 0.400 0.203
naive 'share without the event': 0.500   KM at day 365: 0.400

Cohort, time to death: 6,224 people, 432 deaths
  S(90) = 0.9833   (statsmodels: 0.9833)
  S(180) = 0.9647   (statsmodels: 0.9647)
  S(365) = 0.9306   (statsmodels: 0.9306)
```

Work the eight-person table on paper. At day 45 one person has the event and one is censored: the risk set at day 90 is 5, not 6. Kaplan–Meier gives 0.40 at day 365. The naive "4 of 8 had no event" gives 0.50, because it counts the people censored at days 45, 120 and 300 as if they were followed to day 365. In the cohort, one-year survival is 93.1%, and the hand-written function matches statsmodels to four decimals.

---

## 13.3 Curves by group and the log-rank test (35 min)

```python
"""Day 13.3: survival curves by heart failure, and the log-rank test."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from statsmodels.duration.survfunc import survdiff  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.m2 import load  # noqa: E402
from corridor.survival import admission_outcome, km, surv_at  # noqa: E402

df = load()
df["t_adm"], df["admitted"] = admission_outcome(df)
fig, ax = plt.subplots(1, 2, figsize=(9.5, 3.6))
for i, (t, e, title) in enumerate((("t_end", "died", "Alive"), ("t_adm", "admitted", "Not yet admitted"))):
    print(f"--- {title}")
    for hf, colour in ((0, "#4f9cf9"), (1, "#e5484d")):
        g = df[df.heart_failure == hf]
        tab = km(g[t], g[e])
        print(f"  HF={hf}: {len(g):>5,} people, {g[e].sum():>5,} events, S(365) = {surv_at(tab, 365):.3f}")
        ax[i].step([0] + list(tab.time), [1] + list(tab.surv), where="post", color=colour,
                   label="heart failure" if hf else "no heart failure")
    chi2, p = survdiff(df[t], df[e], df.heart_failure)
    print(f"  log-rank chi2 = {chi2:.1f}, p " + (f"= {p:.1e}" if p > 0 else "< 1e-15"))
    ax[i].set(title=title, xlabel="days since 1 January 2025", ylim=(0.4 if i else 0.8, 1.0), xlim=(0, 365))
ax[0].set_ylabel("Kaplan-Meier estimate")
ax[0].legend(loc="lower left")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day13_km.png"), dpi=130)
```

```text
--- Alive
  HF=0: 5,273 people,   299 events, S(365) = 0.943
  HF=1:   951 people,   133 events, S(365) = 0.860
  log-rank chi2 = 88.6, p < 1e-15
--- Not yet admitted
  HF=0: 5,273 people, 1,372 events, S(365) = 0.737
  HF=1:   951 people,   502 events, S(365) = 0.456
  log-rank chi2 = 337.7, p < 1e-15
```

![Kaplan–Meier curves by heart failure](figures/day13_km.png)

One-year survival is 86.0% with heart failure and 94.3% without. Admission-free at one year: 45.6% against 73.7%. The **log-rank test** compares the observed events in each group with those expected if the curves were the same, at every event time. It is a test, not an effect size: it says the curves differ, not by how much. For that you need a model.

**Try it (15 min).** Is first admission faster in one province? Compare Ontario and Quebec with Kaplan–Meier, the log-rank test, and a Cox model with only province, then adjusted.

<details><summary>Solution</summary>

```python
"""Day 13 try it: is first admission faster in one province? Kaplan-Meier, log-rank and Cox."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402
from statsmodels.duration.survfunc import survdiff  # noqa: E402

from corridor.costmodels import COVARIATES  # noqa: E402
from corridor.m2 import load  # noqa: E402
from corridor.survival import admission_outcome, km, surv_at  # noqa: E402

df = load()
df["t_adm"], df["admitted"] = admission_outcome(df)
for prov, g in df.groupby("province"):
    print(f"{prov}: {len(g):,} people, admission-free at one year {surv_at(km(g.t_adm, g.admitted), 365):.3f}")
chi2, p = survdiff(df.t_adm, df.admitted, df.province)
print(f"log-rank chi2 {chi2:.2f}, p {p:.3f}")
for x in ("qc", COVARIATES):
    m = PHReg.from_formula(f"t_adm ~ {x}", df, status=df.admitted, ties="efron").fit()
    j = m.model.exog_names.index("qc")
    print(f"Cox HR for QC vs ON, {'unadjusted' if x == 'qc' else 'adjusted'}: {np.exp(m.params[j]):.3f} "
          f"(95% CI {np.exp(m.params[j] - 1.96 * m.bse[j]):.3f} to {np.exp(m.params[j] + 1.96 * m.bse[j]):.3f})")
```

```text
ON: 3,956 people, admission-free at one year 0.687
QC: 2,268 people, admission-free at one year 0.708
log-rank chi2 2.53, p 0.111
Cox HR for QC vs ON, unadjusted: 0.926 (95% CI 0.842 to 1.018)
Cox HR for QC vs ON, adjusted: 0.936 (95% CI 0.851 to 1.030)
```

68.7% of Ontarians and 70.8% of Quebecers are admission-free at one year. The log-rank p is 0.11, and the hazard ratio is 0.93 (95% CI 0.84 to 1.02) before and after adjustment. There is no clear provincial difference in how fast people are admitted. This matches Day 12: Quebec's lower hospital cost came mostly from slightly fewer admissions, with a wide interval.

</details>

---

## 13.4 The Cox model (40 min)

The Cox proportional hazards model says each person's hazard is a common baseline hazard, of any shape, multiplied by a factor that depends on their covariates:

$$
h(t \mid x_i) = h_0(t)\, e^{x_i'\beta}
$$

$e^{\beta_k}$ is a **hazard ratio** (HR): the ratio of instantaneous event rates, assumed the same at every time. The baseline $h_0(t)$ is never estimated in the fit. The partial likelihood compares, at each event time, the person who had the event with everyone at risk.

```python
"""Day 13.4: the Cox proportional hazards model for death."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.costmodels import COVARIATES  # noqa: E402
from corridor.m2 import load  # noqa: E402

df = load()
fits = {ties: PHReg.from_formula(f"t_end ~ {COVARIATES}", df, status=df.died, ties=ties).fit()
        for ties in ("breslow", "efron")}
m = fits["efron"]
ci = m.conf_int()
t = pd.DataFrame({"HR": np.exp(m.params), "95% CI low": np.exp(ci[:, 0]), "95% CI high": np.exp(ci[:, 1]),
                  "p": m.pvalues, "log HR (Breslow ties)": fits["breslow"].params}, index=m.model.exog_names)
t["log HR (Efron ties)"] = m.params
print(f"Cox model for death: {len(df):,} people, {df.died.sum()} deaths")
print(t.round(3).to_string())
```

```text
Cox model for death: 6,224 people, 432 deaths
                     HR  95% CI low  95% CI high      p  log HR (Breslow ties)  log HR (Efron ties)
age10             2.442       2.180        2.735  0.000                  0.893                0.893
male              1.102       0.912        1.332  0.312                  0.097                0.098
qc                1.149       0.947        1.395  0.160                  0.139                0.139
heart_failure     1.549       1.234        1.944  0.000                  0.437                0.437
copd              1.384       1.022        1.875  0.036                  0.325                0.325
hypertension      0.863       0.686        1.084  0.205                 -0.148               -0.148
nephrology_visit  1.216       1.005        1.472  0.044                  0.196                0.196
insulin           1.053       0.847        1.308  0.643                  0.051                0.051
log_base          1.002       0.917        1.094  0.970                  0.002                0.002
```

Each decade of age multiplies the hazard of death by 2.44. Heart failure multiplies it by 1.55 (95% CI 1.23 to 1.94), COPD by 1.38. Quebec's HR of 1.15 has a wide interval that includes 1.

**Ties.** When several people have the event on the same day, the partial likelihood needs a rule. Breslow's is the simpler approximation; Efron's is more accurate, and it is R's default. statsmodels defaults to Breslow. With death dates spread over the year, the two agree to the third decimal here. With weekly or monthly time they can differ, so state which you used and use the same one in every language.

**Check it in R** (`survival::coxph`, Efron ties):

```r
# Day 13: Kaplan-Meier, log-rank and Cox in R with the survival package, plus R's PH test (cox.zph).
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(survival) })
con <- dbConnect(duckdb(shared_home = FALSE))
df <- dbGetQuery(con, "SELECT * FROM read_parquet('m2/analysis.parquet')")
dbDisconnect(con, shutdown = TRUE)
df <- transform(df, age10 = (age - 75) / 10, male = as.integer(sex == "M"), qc = as.integer(province == "QC"),
                log_base = log(base_cost + 100))

km <- survfit(Surv(t_end, died) ~ heart_failure, data = df)
s <- summary(km, times = 365)
cat(sprintf("S(365): no HF %.3f, HF %.3f\n", s$surv[1], s$surv[2]))
lr <- survdiff(Surv(t_end, died) ~ heart_failure, data = df)
cat(sprintf("log-rank chi2 %.1f\n", lr$chisq))

fit <- coxph(Surv(t_end, died) ~ age10 + male + qc + heart_failure + copd + hypertension + nephrology_visit +
               insulin + log_base, data = df)               # R's default ties method is Efron
cat("\nCox model for death (Efron ties): log HR and HR\n")
for (k in names(coef(fit))) cat(sprintf("  %-22s %7.3f %7.3f\n", k, coef(fit)[k], exp(coef(fit)[k])))
cat("\nProportional hazards test, cox.zph (rank of time):\n")
z <- cox.zph(fit, transform = "rank")
print(round(z$table, 3))
```

```text
S(365): no HF 0.943, HF 0.860
log-rank chi2 88.6

Cox model for death (Efron ties): log HR and HR
  age10                    0.893   2.442
  male                     0.098   1.102
  qc                       0.139   1.149
  heart_failureTRUE        0.437   1.549
  copdTRUE                 0.325   1.384
  hypertensionTRUE        -0.148   0.863
  nephrology_visitTRUE     0.196   1.216
  insulinTRUE              0.051   1.053
  log_base                 0.002   1.002

Proportional hazards test, cox.zph (rank of time):
                 chisq df     p
age10            0.950  1 0.330
male             0.532  1 0.466
qc               0.606  1 0.436
heart_failure    0.346  1 0.556
copd             5.704  1 0.017
hypertension     1.032  1 0.310
nephrology_visit 0.449  1 0.503
insulin          0.219  1 0.640
log_base         0.030  1 0.863
GLOBAL           9.647  9 0.380
```

The Kaplan–Meier values, the log-rank statistic and every coefficient match Python. The proportional hazards table at the end is for 13.5.

---

## 13.5 Checking proportional hazards (35 min)

The Cox model assumes each HR is constant over time. **Schoenfeld residuals** test it. At each event, compare the person who had the event with the risk-weighted average of everyone at risk. Scaled, the residuals estimate $\beta(t)$, the log HR at time $t$. If the hazards are proportional, $\beta(t)$ is flat.

```python
def schoenfeld(time, event, X, beta):
    """Schoenfeld residuals: for each event, the person's covariates minus the risk-weighted mean
    covariates of everyone still at risk at that time (Breslow handling of ties).
    Returns (event times, residual matrix with one row per event). Under proportional hazards the
    residuals have no trend over time."""
    t, e = np.asarray(time), np.asarray(event).astype(bool)
    X = np.asarray(X, dtype=float)
    w = np.exp(X @ np.asarray(beta))
    order = np.argsort(-t, kind="stable")                  # latest first: cumulative sums give risk sets
    ts = t[order]
    cw = np.cumsum(w[order])
    cwx = np.cumsum(w[order, None] * X[order], axis=0)
    last = np.searchsorted(-ts, -t, side="right") - 1      # last row (in sorted order) with time >= t_i
    mean_x = cwx[last] / cw[last, None]
    return t[e], X[e] - mean_x[e]
```

```python
"""Day 13.5: do the hazards stay proportional? Scaled Schoenfeld residuals against time."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.costmodels import COVARIATES  # noqa: E402
from corridor.db import ROOT  # noqa: E402
from corridor.m2 import load  # noqa: E402
from corridor.survival import admission_outcome, ph_test  # noqa: E402

df = load()
df["t_adm"], df["admitted"] = admission_outcome(df)
fig, ax = plt.subplots(1, 2, figsize=(9.5, 3.4))
for i, (t, e, label) in enumerate((("t_end", "died", "death"), ("t_adm", "admitted", "first admission"))):
    m = PHReg.from_formula(f"{t} ~ {COVARIATES}", df, status=df[e], ties="breslow").fit()
    times, scaled, tests = ph_test(m, df[t], df[e])
    print(f"--- {label} ({len(times):,} events): correlation of scaled Schoenfeld residuals with rank of time")
    for name, rho, p in tests:
        print(f"  {name:<17} rho {rho:+.3f}   p {p:.3f}" + ("  <- look at the plot" if p < 0.01 else ""))
    j = m.model.exog_names.index("heart_failure")
    order = np.argsort(times)
    k = 51 if i == 0 else 151
    smooth = np.convolve(scaled[order, j], np.ones(k) / k, mode="valid")
    ax[i].plot(times[order][k // 2: -(k // 2)], smooth, color="#e5484d", lw=2, label="moving average")
    ax[i].axhline(m.params[j], color="#4f9cf9", lw=1.5, ls="--", label=f"Cox log HR {m.params[j]:.2f}")
    ax[i].set(title=f"Heart failure: beta(t), {label}", xlabel="day of event", xlim=(0, 365))
    ax[i].legend(loc="upper right", fontsize=8)
ax[0].set_ylabel("scaled Schoenfeld residual")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day13_schoenfeld.png"), dpi=130)
```

```text
--- death (432 events): correlation of scaled Schoenfeld residuals with rank of time
  age10             rho +0.002   p 0.963
  male              rho -0.019   p 0.692
  qc                rho -0.066   p 0.171
  heart_failure     rho +0.032   p 0.506
  copd              rho +0.138   p 0.004  <- look at the plot
  hypertension      rho +0.006   p 0.909
  nephrology_visit  rho +0.114   p 0.017
  insulin           rho +0.030   p 0.532
  log_base          rho -0.011   p 0.817
--- first admission (1,874 events): correlation of scaled Schoenfeld residuals with rank of time
  age10             rho -0.009   p 0.682
  male              rho +0.030   p 0.197
  qc                rho -0.029   p 0.214
  heart_failure     rho +0.031   p 0.180
  copd              rho +0.038   p 0.099
  hypertension      rho +0.033   p 0.158
  nephrology_visit  rho +0.023   p 0.322
  insulin           rho -0.019   p 0.422
  log_base          rho +0.002   p 0.938
```

![Scaled Schoenfeld residuals for heart failure](figures/day13_schoenfeld.png)

For heart failure, the moving average wanders around the Cox estimate with no trend, for death and for admission. Two death covariates have small p-values in this quick check: COPD (0.004) and nephrology visit (0.017). R's `cox.zph` (13.4) is the proper Grambsch–Therneau test, with the full variance. It gives 0.017 for COPD, 0.50 for nephrology, and a global p of 0.38. Read a PH check in three steps:

1. **Use the formal test from a tested implementation** (`cox.zph` in R, `PROC PHREG` with `ASSESS PH` in SAS). The quick Python version is for plots and screening.
2. **Correct for the number of tests.** Nine covariates at 0.05 will flag one by chance about a third of the time.
3. **Look at the plot.** A real violation (a treatment effect that fades, a surgical risk that is early) shows as a clear trend. If it's there, Day 14's parametric and time-varying models handle it.

---

## 13.6 Truth check: does Cox recover the generator? (30 min)

The generator decides each 2025 death with a logistic model: log odds of death rise 0.09 per year of age, 0.6 with heart failure, 0.5 with CKD stage 4–5, 0.3 with COPD, 0.25 with diabetes and 0.2 per unit of log frailty. Death dates are spread evenly over the year. For a rare event, log odds ratios and log hazard ratios are close. So a Cox model with the **true** covariates, in everyone alive on 1 January 2025, should land near those numbers.

```python
"""Day 13.6 (truth check): does Cox recover the generator's death model?

The generator draws each person's 2025 death from a logistic model in age, heart failure, CKD stage 4-5,
COPD, diabetes and log(frailty), and a date uniform over the year. For a rare event the log odds ratios
are close to log hazard ratios. With the TRUE covariates, Cox should land near the generator's numbers.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.db import DATA  # noqa: E402
from corridor.m2 import load  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

GENERATOR = {"age10": 0.9, "hf": 0.6, "ckd45": 0.5, "copd": 0.3, "dm": 0.25, "log_frailty": 0.2}
data = DATA.replace("\\", "/")
pop = duckdb.sql(f"""
    SELECT p.person_id, (2025 - year(p.birth_date) - 1 - 75) / 10 AS age10,
           t.heart_failure AS hf, coalesce(t.ckd_stage IN ('4', '5'), false)::INT AS ckd45, t.copd,
           t.diabetes AS dm, ln(t.frailty + 0.01) AS log_frailty,
           (u.death_date IS NOT NULL)::INT AS died,
           coalesce(date_diff('day', DATE '2025-01-01', u.death_date) + 1, 365) AS t_end
    FROM read_csv('{data}/persons.csv') p
    JOIN read_csv('{TRUTH}/persons_truth.csv') t USING (person_id)
    LEFT JOIN read_csv('{data}/registry_updates_2025.csv') u USING (person_id)
    WHERE p.death_date IS NULL            -- alive on 1 January 2025
    ORDER BY p.person_id""").df()
x = " + ".join(GENERATOR)
# Newton's method (the default) overshoots from its zero start on 250,000 rows and returns NaN;
# BFGS gets close, and Newton finishes. Always check convergence on a big fit: the score (gradient) must be about 0.
model = PHReg.from_formula(f"t_end ~ {x}", pop, status=pop.died, ties="breslow")
start = model.fit(method="bfgs").params                 # BFGS gets close ...
m = model.fit(start_params=start)                       # ... then Newton finishes from there
grad = np.abs(m.model.score(m.params)).max()
assert grad < 0.1, f"not converged (largest gradient {grad:.3g})"
t = pd.DataFrame({"generator": GENERATOR.values(), "Cox log HR": np.asarray(m.params), "SE": np.asarray(m.bse)}, index=list(GENERATOR))
t["z vs generator"] = (t["Cox log HR"] - t["generator"]) / t["SE"]
print(f"Whole population alive on 1 January 2025: {len(pop):,} people, {pop.died.sum():,} deaths in 2025")
print(t.round(3).to_string())

c = load().merge(pop[["person_id", "hf", "ckd45", "copd", "log_frailty"]].rename(columns={"copd": "copd_t"}),
                 on="person_id")
c = c.drop(columns="age10")
c["age10"] = (c["age"] - 75) / 10
mc = PHReg.from_formula("t_end ~ age10 + hf + ckd45 + copd_t + log_frailty", c, status=c.died, ties="efron").fit()
hf = list(mc.model.exog_names).index("hf")
lo, hi = mc.params[hf] - 1.96 * mc.bse[hf], mc.params[hf] + 1.96 * mc.bse[hf]
print(f"\nSame model in the 6,224-person cohort ({c.died.sum()} deaths): log HR for true heart failure "
      f"{mc.params[hf]:.3f} (95% CI {lo:.3f} to {hi:.3f}); generator 0.6")
```

```text
Whole population alive on 1 January 2025: 247,521 people, 2,495 deaths in 2025
             generator  Cox log HR     SE  z vs generator
age10             0.90       0.879  0.016          -1.332
hf                0.60       0.504  0.059          -1.632
ckd45             0.50       0.423  0.079          -0.977
copd              0.30       0.351  0.070           0.723
dm                0.25       0.286  0.045           0.799
log_frailty       0.20       0.224  0.045           0.538

Same model in the 6,224-person cohort (432 deaths): log HR for true heart failure 0.366 (95% CI 0.150 to 0.581); generator 0.6
```

In the whole population (2,495 deaths), every estimate is within 1.7 standard errors of the generator's value. In the 6,224-person cohort, with 432 deaths, the same model gives 0.37 for heart failure, with an interval (0.15 to 0.58) that just misses 0.6. With a few hundred events, an estimate two standard errors from the truth is not rare: about one in twenty of them is that far off. One cohort's hazard ratio is one draw from a sampling distribution. Report the interval, not only the point.

Two practical notes from the big fit. statsmodels' default Newton method returns NaN on 250,000 rows from its zero starting point, so the script starts it from a BFGS solution and checks that the gradient is close to zero. Silent non-convergence is a real risk in large fits: always check.

> **Why it matters at work:** Hazard ratios from RWE and trials become the treatment effects in CDA-AMC and INESSS models. Reviewers ask about the PH assumption, the ties method and the number of events behind each estimate, and they discount HRs with wide intervals.
>
> **Where you'll meet this:** survival inputs for partitioned survival and Markov models (Module 6) · indirect comparisons of hazard ratios (Module 7) · RWE studies of mortality and hospitalization (Module 3)

---

## 13.7 The status column (15 min)

**Bug of the day.** An analyst who learned SAS writes `time*censored(1)` in `PROC LIFETEST`, where the value in brackets names the *censoring* code. In Python they pass the same `censored` column as `status`:

```python
"""Day 13 bug of the day: the status column means the opposite of what the function expects."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from statsmodels.duration.survfunc import SurvfuncRight  # noqa: E402

from corridor.m2 import load  # noqa: E402

df = load()
df["censored"] = 1 - df["died"]            # SAS habit: PROC LIFETEST ... time*censored(1)
wrong = SurvfuncRight(df.t_end, df.censored)   # the bug: statsmodels wants 1 = EVENT
right = SurvfuncRight(df.t_end, df.died)
print(f"one-year survival, status = censored: {wrong.surv_prob[-1]:.3f}")
print(f"one-year survival, status = died:     {right.surv_prob[-1]:.3f}")
print(f"share who died: {df.died.mean():.3f}")
```

```text
one-year survival, status = censored: 0.001
one-year survival, status = died:     0.931
share who died: 0.069
```

One-year "survival" comes out at 0.1%: the curve now estimates time to censoring. statsmodels' `status`, R's `Surv(time, event)` and lifelines' `event_observed` all expect **1 = event**. SAS asks for the *censoring* value. Name the column for what 1 means (`died`, `admitted`), and sanity-check every curve against the simple proportion.

---

## 13.8 Mini-project: what predicts a first admission? (35 min)

Fit a Cox model for time to first admission, with death censoring. Compare its hazard ratios with odds ratios from a logistic regression of "admitted in 2025, yes or no", which ignores timing.

```python
"""Day 13 mini-project: what predicts a first hospital admission? Cox against logistic regression."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.costmodels import COVARIATES  # noqa: E402
from corridor.m2 import load  # noqa: E402
from corridor.survival import admission_outcome  # noqa: E402

df = load()
df["t_adm"], df["admitted"] = admission_outcome(df)
print(f"{len(df):,} people, {df.admitted.sum():,} first admissions, "
      f"{((df.died == 1) & (df.admitted == 0)).sum()} deaths without an admission (censored)")
print(f"median days to first admission among the admitted: {df.t_adm[df.admitted == 1].median():.0f}")

cox = PHReg.from_formula(f"t_adm ~ {COVARIATES}", df, status=df.admitted, ties="efron").fit()
logit = smf.logit(f"admitted ~ {COVARIATES}", df).fit(disp=0)
ci = cox.conf_int()
t = pd.DataFrame({"Cox HR": np.exp(cox.params), "HR 95% CI": [f"{np.exp(a):.2f}-{np.exp(b):.2f}" for a, b in ci],
                  "logistic OR": np.exp(logit.params.drop("Intercept").to_numpy())},
                 index=cox.model.exog_names)
print("\nFirst admission in 2025: hazard ratios (Cox) and odds ratios (logistic, ignores timing)")
print(t.round(3).to_string())
```

```text
6,224 people, 1,874 first admissions, 165 deaths without an admission (censored)
median days to first admission among the admitted: 158

First admission in 2025: hazard ratios (Cox) and odds ratios (logistic, ignores timing)
                  Cox HR  HR 95% CI  logistic OR
age10              1.074  1.02-1.14        1.063
male               0.999  0.91-1.09        1.003
qc                 0.936  0.85-1.03        0.902
heart_failure      2.296  2.05-2.57        2.931
copd               1.490  1.27-1.75        1.781
hypertension       1.022  0.92-1.14        1.041
nephrology_visit   1.414  1.29-1.55        1.525
insulin            1.052  0.95-1.17        1.075
log_base           1.047  1.00-1.09        1.050
```

Heart failure more than doubles the admission hazard (HR 2.30), and the logistic OR is larger (2.93). The two aren't estimating the same thing. With 30% of people admitted, the outcome is not rare, so odds ratios are further from 1 than risk ratios or hazard ratios. The logistic model also treats the 165 people who died before any admission as "not admitted", as if they had been at risk all year. When follow-up time varies or the event is common, use the hazard ratio.

Write three sentences for the burden-of-illness report: which characteristics predict a first admission, by how much, and what the HRs do and do not tell a payer (they give relative speed, not the number of admissions; Day 12 gives that).

### 13.9 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 13: Kaplan-Meier, log-rank, Cox, PH checks, truth check"
```

### Day 13 checklist

- [ ] I build every survival dataset with a time column and a status column where 1 = event
- [ ] I can compute a Kaplan–Meier curve by hand with censoring, and explain why it differs from a simple proportion
- [ ] I compare groups with the log-rank test and quantify differences with a Cox model
- [ ] I report HRs with CIs, the ties method and the number of events, and I check proportional hazards
- [ ] I can explain why a cohort HR can miss the true value by two standard errors

## Bloc français (30 min)

**Thème : l'analyse de survie.**

> Dans une analyse de survie, chaque personne a une durée de suivi et un indicateur d'événement. Une personne encore vivante à la fin de l'étude est censurée : on sait seulement qu'elle a survécu au moins jusqu'à cette date. L'estimateur de Kaplan-Meier tient compte de la censure. Le modèle de Cox estime des rapports de risques instantanés, en supposant que ces rapports restent constants dans le temps.

| Français | English |
|---|---|
| l'analyse de survie | survival analysis |
| la durée de suivi | the follow-up time |
| l'indicateur d'événement | the event indicator (status) |
| une observation censurée | a censored observation |
| l'estimateur de Kaplan-Meier | the Kaplan–Meier estimator |
| la courbe de survie | the survival curve |
| le test du log-rank | the log-rank test |
| le modèle à risques proportionnels de Cox | the Cox proportional hazards model |
| le rapport de risques instantanés (RRI) | the hazard ratio (HR) |
| le risque de base | the baseline hazard |
| les résidus de Schoenfeld | Schoenfeld residuals |
| le premier séjour hospitalier | the first hospital admission |

**Exercices**

1. Translate: "A person who died without an admission is censored at the date of death."
2. Translate: « L'insuffisance cardiaque multiplie le risque instantané de décès par 1,55. »
3. In three French sentences, explain why Kaplan–Meier is better than the proportion of people without the event.

<details><summary>Réponses</summary>

1. *Une personne décédée sans hospitalisation est censurée à la date du décès.*
2. "Heart failure multiplies the hazard of death by 1.55."
3. Example: *La simple proportion considère que les personnes censurées ont été suivies jusqu'à la fin. Kaplan-Meier les garde dans le groupe à risque seulement jusqu'à leur date de censure. Il utilise donc toute l'information disponible sans la surestimer.*

</details>

---
