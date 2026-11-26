**What you build in Days 14–16**

| Day | You build | You learn |
|---|---|---|
| 14 | `corridor/trial.py` (the Renavex trial extract), `corridor/parametric.py` | Parametric survival models, why AIC cannot pick an extrapolation, borrowing the hazard's shape from external data, restricted mean survival, survival scenarios for an HTA model |
| 15 | `corridor/competing.py`, `corridor/markov_preview.py` | Cumulative incidence with competing risks, cause-specific and Fine–Gray models, the illness–death model, turning rates into Markov transition probabilities |
| 16 | `corridor/survey.py` | Survey weights, bootstrap replicate weights, design effects, domain estimates, Statistics Canada release flags, weighted regression |

New data (Day 14): run `python data/make_data.py` again. It adds the Renavex pivotal trial extract and a CCHS-style survey, about 10 seconds on top of the usual run. Every earlier file comes out byte-identical. New R packages: `install.packages(c("flexsurv", "survey"))`.

# DAY 14 — Survival II: Parametric Models and Extrapolation

A cost-effectiveness model of a chronic disease runs for a lifetime. The trial behind it ran for three years. Something has to fill the gap. Today you fit five parametric survival models to the Renavex trial and see that they agree inside the trial and disagree wildly outside it, by up to 15 years of mean survival. AIC cannot choose between them. You then borrow the hazard's shape from Corridor Health's own mortality data and check every option against the generator's true lifetimes.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 14.1 The Renavex trial: three years of data, a lifetime question |
| 0:30 – 1:10 | 14.2 Five parametric models |
| 1:10 – 1:25 | Break |
| 1:25 – 2:00 | 14.3 Look at the hazard |
| 2:00 – 2:40 | 14.4 Borrow the shape from external data |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 14.5 Truth check: which extrapolation was right? |
| 3:20 – 3:50 | 14.6 The treatment effect inside and beyond the trial |
| 3:50 – 4:05 | 14.7 Mean survival from a Kaplan–Meier curve |
| 4:05 – 4:50 | 14.8 Mini-project: survival scenarios for the Renavex model |
| 4:50 – 5:00 | 14.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 14.1 The Renavex trial: three years of data, a lifetime question (30 min)

The generator now writes `renavex_trial.csv`, the sponsor's pivotal trial as a CDA-AMC reviewer would receive it. It has 3,000 adults with type 2 diabetes and CKD (eGFR 25–60), randomized 1:1 to Renavex or placebo between March 2021 and August 2022, with a data cut on 1 March 2024. Each row has the randomization date, the dates of kidney failure and death if they happened, the last contact and why follow-up ended. The true event times, without censoring, are in `data/truth/trial_event_times.csv`.

```python
"""Days 14-15: the Renavex pivotal trial extract (data/renavex_trial.csv).

Times are in years from randomization (days / 365.25). Follow-up ends at death, withdrawal or the
data cut (1 March 2024), whichever comes first.
"""

import os

import duckdb

from corridor.db import DATA

TRIAL = os.path.join(DATA, "renavex_trial.csv").replace("\\", "/")

TRIAL_SQL = f"""
SELECT patient_id, arm, (arm = 'renavex')::INT AS renavex, age, sex, egfr, region, randomized,
       date_diff('day', randomized, last_contact) / 365.25 AS t_end,
       (death_date IS NOT NULL)::INT AS died,
       date_diff('day', randomized, coalesce(kidney_failure_date, last_contact)) / 365.25 AS t_kf,
       (kidney_failure_date IS NOT NULL)::INT AS kf,
       end_reason
FROM read_csv('{TRIAL}', types = {{'kidney_failure_date': 'DATE', 'death_date': 'DATE'}})
ORDER BY patient_id"""


def load(con=None):
    """One row per patient: t_end/died (overall survival), t_kf/kf (kidney failure; death or the end
    of follow-up censors)."""
    con = con or duckdb.connect()
    df = con.sql(TRIAL_SQL).df()
    df["t_end"] = df["t_end"].clip(lower=1 / 365.25)   # a death on the day of randomization counts as day 1
    df["t_kf"] = df["t_kf"].clip(lower=1 / 365.25)
    return df
```

```python
"""Day 14.1: the Renavex trial extract - what three years of follow-up can and cannot tell us."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.parametric import rmst_km  # noqa: E402
from corridor.survival import km, surv_at  # noqa: E402
from corridor.trial import load  # noqa: E402

df = load()
print(f"{len(df):,} patients randomized 2021-03-01 to 2022-08-31; data cut 2024-03-01")
print(f"{'arm':<9}{'patients':>9}{'deaths':>8}{'kidney failure':>16}{'withdrew':>10}{'person-years':>14}"
      f"{'max years':>11}{'S(3) KM':>9}{'RMST(3)':>9}")
for arm, g in df.groupby("arm"):
    tab = km(g.t_end, g.died)
    print(f"{arm:<9}{len(g):>9,}{g.died.sum():>8}{g.kf.sum():>16}{(g.end_reason == 'withdrew').sum():>10}"
          f"{g.t_end.sum():>14,.0f}{g.t_end.max():>11.2f}{surv_at(tab, 3):>9.3f}{rmst_km(tab, 3):>9.3f}")
reverse = km(df.t_end, 1 - df.died)            # reverse Kaplan-Meier: "event" = being censored
median_fu = reverse.time[reverse.surv <= 0.5].iloc[0]
print(f"\nmedian follow-up (reverse Kaplan-Meier): {median_fu:.2f} years")
print("Kaplan-Meier never reaches 50% in either arm: median survival is not estimable from the trial.")
```

```text
3,000 patients randomized 2021-03-01 to 2022-08-31; data cut 2024-03-01
arm       patients  deaths  kidney failure  withdrew  person-years  max years  S(3) KM  RMST(3)
placebo      1,485     101             152       100         3,075       3.00    0.892    2.858
renavex      1,515      91             116        99         3,176       3.00    0.907    2.876

median follow-up (reverse Kaplan-Meier): 2.16 years
Kaplan-Meier never reaches 50% in either arm: median survival is not estimable from the trial.
```

Follow-up ends at the data cut for most patients. Because enrolment took 18 months, that cut falls between 1.5 and 3 years after randomization: this is **administrative censoring**, and it is staggered, unlike Module 2's cohort. The median follow-up, estimated by the **reverse Kaplan–Meier** method (treat censoring as the "event"), is 2.2 years. About 89% of placebo patients are alive at 3 years, so the trial cannot estimate median survival, let alone mean survival.

A cost-utility model needs **mean** survival: the area under the survival curve over a lifetime. The trial gives the curve for 3 years. The rest is extrapolation, and NICE DSU Technical Support Document 14 and the CDA-AMC guidelines both ask you to justify it.

---

## 14.2 Five parametric models (40 min)

A parametric model gives $S(t)$ a formula. Each one fixes how the hazard can change over time:

| Model | $S(t)$ | Hazard over time |
|---|---|---|
| Exponential | $e^{-\lambda t}$ | constant |
| Weibull | $e^{-\lambda t^k}$ | always rising ($k>1$) or always falling ($k<1$) |
| Gompertz | $\exp\!\left(-\frac{a}{b}(e^{bt}-1)\right)$ | rises (or falls) exponentially: $h(t) = a e^{bt}$ |
| Log-logistic | $1 / (1 + (t/\alpha)^\beta)$ | can rise, then fall |
| Log-normal | $1 - \Phi\!\left(\frac{\log t - \mu}{\sigma}\right)$ | rises, then falls |

With censoring, each person contributes $\log h(t_i)$ if they had the event and $-H(t_i)$ either way, where $H$ is the cumulative hazard. `corridor/parametric.py` maximizes that log-likelihood:

```python
def _exp(p, t):
    lam = np.exp(p[0])
    return np.log(lam) + 0 * t, lam * t


def _weibull(p, t):                     # S(t) = exp(-lam t^k)
    lam, k = np.exp(p[0]), np.exp(p[1])
    return np.log(lam * k) + (k - 1) * np.log(t), lam * t**k


def _gompertz(p, t):                    # h(t) = a exp(b t); b may be negative
    a, b = np.exp(p[0]), p[1]
    H = a * t if abs(b) < 1e-9 else a / b * np.expm1(b * t)
    return np.log(a) + b * t, H


def _loglogistic(p, t):                 # S(t) = 1 / (1 + (t / alpha)^beta)
    alpha, beta = np.exp(p[0]), np.exp(p[1])
    z = (t / alpha) ** beta
    return np.log(beta / alpha) + (beta - 1) * np.log(t / alpha) - np.log1p(z), np.log1p(z)


def _lognormal(p, t):                   # log T ~ Normal(mu, sigma)
    mu, sigma = p[0], np.exp(p[1])
    z = (np.log(t) - mu) / sigma
    log_s = stats.norm.logsf(z)
    return stats.norm.logpdf(z) - np.log(sigma * t) - log_s, -log_s


DISTRIBUTIONS = {
    "exponential": (_exp, [np.log(0.05)]),
    "Weibull": (_weibull, [np.log(0.05), 0.0]),
    "Gompertz": (_gompertz, [np.log(0.05), 0.0]),
    "log-logistic": (_loglogistic, [np.log(20.0), 0.0]),
    "log-normal": (_lognormal, [3.0, 0.0]),
}


class Fit:
    def __init__(self, name, time, event):
        self.name = name
        f, start = DISTRIBUTIONS[name]
        t, d = np.asarray(time, float), np.asarray(event, float)

        def nll(p):
            log_h, H = f(p, t)
            return -(d * log_h - H).sum()

        res = optimize.minimize(nll, start, method="Nelder-Mead",
                                options={"xatol": 1e-9, "fatol": 1e-9, "maxiter": 20_000})
        self.params, self._f = res.x, f
        self.loglik = -res.fun
        self.k = len(start)
        self.aic = 2 * self.k - 2 * self.loglik
        self.bic = self.k * np.log(len(t)) - 2 * self.loglik

    def hazard(self, t):
        return np.exp(self._f(self.params, np.maximum(np.asarray(t, float), 1e-9))[0])

    def surv(self, t):
        return np.exp(-self._f(self.params, np.maximum(np.asarray(t, float), 1e-9))[1])

    def mean(self, horizon=35.0, step=0.01, discount=0.0):
        """Mean survival restricted to `horizon` years: the area under S(t) (trapezoid rule).
        With `discount` (e.g. 0.015), each year is weighted by (1 + discount)^-t: discounted life-years."""
        return area(self.surv, horizon, step, discount)


def area(surv, horizon=35.0, step=0.01, discount=0.0):
    """Area under a survival function from 0 to `horizon`, optionally discounted continuously."""
    grid = np.arange(0, horizon + step / 2, step)
    s = np.concatenate([[1.0], surv(grid[1:])]) * (1 + discount) ** -grid
    return float(np.trapezoid(s, dx=step))


def rmst_km(km_table, tau):
    """Restricted mean survival time: the area under a Kaplan-Meier step curve up to tau."""
    times = [0.0] + [t for t in km_table["time"] if t < tau] + [tau]
    surv = [1.0] + [s for t, s in zip(km_table["time"], km_table["surv"]) if t < tau]
    return float(sum(s * (b - a) for s, a, b in zip(surv, times[:-1], times[1:])))
```

Fit all five to each arm, and look at the fit inside the trial and the predictions far outside it:

```python
"""Day 14.2-14.3: five parametric models per arm - fit inside the trial, disagreement outside it."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.parametric import DISTRIBUTIONS, Fit  # noqa: E402
from corridor.survival import km, surv_at  # noqa: E402
from corridor.trial import load  # noqa: E402

df = load()
colours = {"exponential": "#9aa6bf", "Weibull": "#4f9cf9", "Gompertz": "#e5484d",
           "log-logistic": "#f5a524", "log-normal": "#3ecf8e"}
fig, ax = plt.subplots(1, 2, figsize=(10, 3.8), sharey=True)
for i, (arm, g) in enumerate(df.groupby("arm")):
    tab = km(g.t_end, g.died)
    print(f"--- {arm}: {len(g):,} patients, {g.died.sum()} deaths; Kaplan-Meier S(3) = {surv_at(tab, 3):.3f}")
    print(f"{'model':<14}{'AIC':>8}{'BIC':>8}{'S(3)':>7}{'S(10)':>7}{'S(20)':>7}{'mean (35 y)':>12}")
    for name in DISTRIBUTIONS:
        f = Fit(name, g.t_end, g.died)
        print(f"{name:<14}{f.aic:>8.1f}{f.bic:>8.1f}{f.surv(3):>7.3f}{f.surv(10):>7.3f}{f.surv(20):>7.3f}{f.mean():>12.1f}")
        grid = np.linspace(0, 30, 301)
        ax[i].plot(grid, f.surv(grid), color=colours[name], lw=1.6, label=name)
    ax[i].step([0] + list(tab.time), [1] + list(tab.surv), where="post", color="black", lw=1.4, label="Kaplan-Meier")
    ax[i].axvspan(0, df.t_end.max(), color="#888", alpha=0.12)
    ax[i].set(title=f"{arm}: overall survival", xlabel="years since randomization", ylim=(0, 1), xlim=(0, 30))
ax[0].set_ylabel("proportion alive")
ax[1].legend(fontsize=8, loc="upper right")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day14_extrapolations.png"), dpi=130)
```

```text
--- placebo: 1,485 patients, 101 deaths; Kaplan-Meier S(3) = 0.892
model              AIC     BIC   S(3)  S(10)  S(20) mean (35 y)
exponential      894.0   899.3  0.906  0.720  0.518        20.8
Weibull          896.0   906.6  0.906  0.715  0.508        20.5
Gompertz         895.3   905.9  0.902  0.580  0.101        11.6
log-logistic     896.3   907.0  0.907  0.737  0.578        22.6
log-normal       901.9   912.5  0.912  0.802  0.712        26.3
--- renavex: 1,515 patients, 91 deaths; Kaplan-Meier S(3) = 0.907
model              AIC     BIC   S(3)  S(10)  S(20) mean (35 y)
exponential      830.6   835.9  0.918  0.751  0.564        22.1
Weibull          832.6   843.2  0.918  0.751  0.564        22.1
Gompertz         831.5   842.1  0.913  0.568  0.042        10.9
log-logistic     833.0   843.6  0.918  0.768  0.621        23.8
log-normal       838.3   849.0  0.923  0.826  0.745        27.3
```

![Five extrapolations of the same three years](figures/day14_extrapolations.png)

Inside the grey band, the five curves sit on top of the Kaplan–Meier curve and on top of each other. Every AIC is within 8 points, and the exponential, the simplest, has the lowest AIC. Outside it, at 20 years, they predict between 10% and 71% of placebo patients alive, and mean survival from 11.6 to 26.3 years. **Fit statistics measure how well a model describes the data you have. They say nothing about the 32 years you don't have.**

**Check it in R.** flexsurv fits the same models, plus a generalized gamma and a Royston–Parmar spline:

```r
# Day 14: the same models with flexsurv, plus two Python doesn't have: generalized gamma and a spline.
suppressPackageStartupMessages({ library(survival); library(flexsurv) })
tr <- read.csv("data/renavex_trial.csv")
tr$t_end <- pmax(as.numeric(as.Date(tr$last_contact) - as.Date(tr$randomized)) / 365.25, 1 / 365.25)
tr$died <- as.integer(tr$death_date != "")
pla <- subset(tr, arm == "placebo")
dists <- c(exponential = "exp", Weibull = "weibull", Gompertz = "gompertz", `log-logistic` = "llogis",
           `log-normal` = "lnorm", `generalized gamma` = "gengamma")
cat(sprintf("%-20s %9s %8s %7s %7s\n", "placebo model", "logLik", "AIC", "S(10)", "S(20)"))
for (nm in names(dists)) {
  f <- flexsurvreg(Surv(t_end, died) ~ 1, data = pla, dist = dists[[nm]])
  s <- summary(f, t = c(10, 20), ci = FALSE)[[1]]$est
  cat(sprintf("%-20s %9.2f %8.1f %7.3f %7.3f\n", nm, f$loglik, f$AIC, s[1], s[2]))
}
sp <- flexsurvspline(Surv(t_end, died) ~ 1, data = pla, k = 1, scale = "hazard")
s <- summary(sp, t = c(10, 20), ci = FALSE)[[1]]$est
cat(sprintf("%-20s %9.2f %8.1f %7.3f %7.3f\n", "spline, 1 knot", sp$loglik, sp$AIC, s[1], s[2]))
```

```text
placebo model           logLik      AIC   S(10)   S(20)
exponential            -446.01    894.0   0.720   0.518
Weibull                -446.00    896.0   0.715   0.508
Gompertz               -445.66    895.3   0.580   0.101
log-logistic           -446.17    896.3   0.737   0.578
log-normal             -448.93    901.9   0.802   0.712
generalized gamma      -445.83    897.7   0.686   0.392
spline, 1 knot         -445.47    896.9   0.680   0.436
```

The log-likelihoods match Python's to the second decimal. The two flexible models land in the middle (39–44% alive at 20 years). Flexible is not the same as right: they still extrapolate a shape guessed from three years.

---

## 14.3 Look at the hazard (35 min)

The models differ in one thing: what they assume the hazard does after year 3. So look at the hazard the data show, as deaths per 100 person-years in each interval:

```python
"""Day 14.4: look at the hazard - what each model assumes, and what the data show."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.parametric import DISTRIBUTIONS, Fit  # noqa: E402
from corridor.trial import load  # noqa: E402

g = load().query("arm == 'placebo'")
cuts = [0, 0.5, 1.0, 1.5, 2.0, 3.0]
fits = {n: Fit(n, g.t_end, g.died) for n in DISTRIBUTIONS}
print("Placebo deaths per 100 person-years, by interval of follow-up, and each model's hazard at the midpoint")
print(f"{'years':<10}{'deaths':>7}{'PY':>7}{'rate':>7}{'95% CI':>14}" + "".join(f"{n[:8]:>9}" for n in fits))
for a, b in zip(cuts[:-1], cuts[1:]):
    py = (np.clip(g.t_end, a, b) - a).sum()
    d = ((g.died == 1) & (g.t_end > a) & (g.t_end <= b)).sum()
    lo, hi = (100 * np.exp(np.log(d / py) + z / np.sqrt(d)) for z in (-1.96, 1.96))
    mid = (a + b) / 2
    print(f"{a:.1f}-{b:.1f}   {d:>7}{py:>7.0f}{100 * d / py:>7.2f}{lo:>7.2f}-{hi:<6.2f}"
          + "".join(f"{100 * f.hazard(mid):>9.2f}" for f in fits.values()))
print("\nModel hazards per 100 person-years at 10 and 20 years:")
for n, f in fits.items():
    print(f"  {n:<13} {100 * f.hazard(10):6.2f}  {100 * f.hazard(20):6.2f}")
```

```text
Placebo deaths per 100 person-years, by interval of follow-up, and each model's hazard at the midpoint
years      deaths     PY   rate        95% CI exponent  Weibull Gompertz log-logi log-norm
0.0-0.5        19    732   2.60   1.66-4.07       3.28     3.23     2.96     3.25     3.87
0.5-1.0        28    709   3.95   2.73-5.72       3.28     3.28     3.13     3.31     3.54
1.0-1.5        20    683   2.93   1.89-4.54       3.28     3.30     3.32     3.31     3.19
1.5-2.0        19    545   3.48   2.22-5.46       3.28     3.32     3.52     3.29     2.92
2.0-3.0        15    407   3.69   2.22-6.12       3.28     3.33     3.84     3.25     2.61

Model hazards per 100 person-years at 10 and 20 years:
  exponential     3.28    3.28
  Weibull         3.40    3.43
  Gompertz        9.22   29.59
  log-logistic    2.71    2.18
  log-normal      1.45    1.00
```

The observed rates move between 2.6 and 4.0 per 100 person-years, with confidence intervals wide enough to hold every model's hazard. Three years of data cannot tell a flat hazard from a rising one. But the models' hazards at 10 and 20 years differ by a factor of 30: the log-normal says 1 death per 100 person-years at 20 years, the Gompertz says 30.

Ask the clinical question instead. These patients are 66 on average at entry. Will their death rate in their eighties be lower than in their sixties? Every model except the Gompertz says it will stay flat or fall. That is implausible for an aging population, and it is the kind of argument a reviewer expects in the extrapolation section.

---

## 14.4 Borrow the shape from external data (40 min)

The trial cannot tell you how fast the hazard rises, but other data can. Mortality in a cohort rises with age, and a cohort followed for $t$ years is $t$ years older. Module 2's Corridor Health cohort (adults 66+ with diabetes and CKD) tells you how fast. Fix the Gompertz slope $b$ at that value and estimate only the level $a$ from the trial:

```python
class AnchoredGompertz:
    """Gompertz with the slope b fixed from external data (how fast mortality rises with age);
    only the level a is estimated from the trial."""

    name = "Gompertz, b fixed"

    def __init__(self, time, event, b):
        t, d = np.asarray(time, float), np.asarray(event, float)
        self.b = b
        nll = lambda la: -(d * (la + b * t) - np.exp(la) / b * np.expm1(b * t)).sum()  # noqa: E731
        res = optimize.minimize_scalar(nll, bounds=(-15, 2), method="bounded", options={"xatol": 1e-10})
        self.a = float(np.exp(res.x))
        self.loglik, self.k = -res.fun, 1
        self.aic = 2 - 2 * self.loglik

    def hazard(self, t):
        return self.a * np.exp(self.b * np.asarray(t, float))

    def surv(self, t):
        return np.exp(-self.a / self.b * np.expm1(self.b * np.asarray(t, float)))

    mean = Fit.mean
```

```python
"""Day 14.5: borrow the shape from external data - how fast mortality rises with age in Corridor Health."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.m2 import load as load_cohort  # noqa: E402
from corridor.parametric import AnchoredGompertz, Fit  # noqa: E402
from corridor.trial import load  # noqa: E402

cohort = load_cohort()                       # Module 2 analysis file: 6,224 people, 432 deaths in 2025
cox = PHReg.from_formula("t_end ~ age", cohort, status=cohort.died, ties="efron").fit()
b, se = float(cox.params[0]), float(cox.bse[0])
print(f"External evidence: in the Corridor Health CKD-diabetes cohort, each year of age multiplies the "
      f"death hazard by {np.exp(b):.3f} (log HR {b:.4f}, SE {se:.4f}).")
print("A cohort that is followed for t years is t years older, so a Gompertz hazard a*exp(b t) with this b"
      " ages the trial population at the rate seen in the population.\n")
df = load()
print(f"{'arm':<9}{'model':<20}{'AIC':>8}{'S(10)':>7}{'S(20)':>7}{'mean (35 y)':>12}")
for arm, g in df.groupby("arm"):
    for f in (Fit("Gompertz", g.t_end, g.died), AnchoredGompertz(g.t_end, g.died, b)):
        print(f"{arm:<9}{f.name:<20}{f.aic:>8.1f}{f.surv(10):>7.3f}{f.surv(20):>7.3f}{f.mean():>12.1f}")
    free = Fit("Gompertz", g.t_end, g.died)
    print(f"{'':<9}free Gompertz b = {free.params[1]:.3f}; anchored b = {b:.3f}")
```

```text
External evidence: in the Corridor Health CKD-diabetes cohort, each year of age multiplies the death hazard by 1.099 (log HR 0.0942, SE 0.0054).
A cohort that is followed for t years is t years older, so a Gompertz hazard a*exp(b t) with this b ages the trial population at the rate seen in the population.

arm      model                    AIC  S(10)  S(20) mean (35 y)
placebo  Gompertz               895.3  0.580  0.101        11.6
placebo  Gompertz, b fixed      893.3  0.613  0.174        12.7
         free Gompertz b = 0.117; anchored b = 0.094
renavex  Gompertz               831.5  0.568  0.042        10.9
renavex  Gompertz, b fixed      829.6  0.653  0.218        13.6
         free Gompertz b = 0.153; anchored b = 0.094
```

In the administrative data, each year of age multiplies the death hazard by 1.099 ($b$ = 0.094). The free Gompertz fits had estimated a steeper rise from the trial alone (0.117 for placebo, 0.153 for Renavex), with very wide uncertainty. The anchored model has one parameter fewer and a lower AIC. It gives a mean survival of 12.7 years on placebo and 13.6 on Renavex.

This is what HTA guidance means by using **external data**: registry or population mortality to set the long-run shape, with the trial setting the level and the treatment effect. In practice the external source is Statistics Canada life tables, a disease registry or an ICES cohort. Here it is your own Module 1 cohort.

> **Why it matters at work:** In most cost-utility models of a chronic condition, the extrapolation of survival is the assumption that moves the ICER most. CDA-AMC reviewers routinely re-run the sponsor's model with a different curve, and the choice is argued in committee.
>
> **Where you'll meet this:** every partitioned survival and Markov model built on trial data (Module 6) · CDA-AMC clinical and economic review reports · NICE DSU TSD 14 and TSD 21 (flexible methods)

---

## 14.5 Truth check: which extrapolation was right? (25 min)

The generator knows every patient's true lifetime, uncensored. Compare each model's prediction with it:

```python
"""Day 14.6 (truth check): which extrapolation was right? The generator knows every patient's death time."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402

from corridor.parametric import DISTRIBUTIONS, AnchoredGompertz, Fit  # noqa: E402
from corridor.trial import load  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

B_EXTERNAL = 0.0942                       # from day14/anchored_gompertz.py
df = load()
true = duckdb.sql(f"SELECT patient_id, t_death FROM read_csv('{TRUTH}/trial_event_times.csv')").df()
df = df.merge(true, on="patient_id")
for arm, g in df.groupby("arm"):
    t = g.t_death.to_numpy()
    print(f"--- {arm}: TRUE S(10) {np.mean(t > 10):.3f}   S(20) {np.mean(t > 20):.3f}   "
          f"mean (35 y) {np.minimum(t, 35).mean():.1f}")
    fits = [Fit(n, g.t_end, g.died) for n in DISTRIBUTIONS] + [AnchoredGompertz(g.t_end, g.died, B_EXTERNAL)]
    for f in sorted(fits, key=lambda f: abs(f.mean() - np.minimum(t, 35).mean())):
        print(f"  {f.name:<18} S(10) {f.surv(10):.3f}  S(20) {f.surv(20):.3f}  mean {f.mean():5.1f}  "
              f"error {f.mean() - np.minimum(t, 35).mean():+5.1f} years   AIC {f.aic:.1f}")
```

```text
--- placebo: TRUE S(10) 0.565   S(20) 0.154   mean (35 y) 12.2
  Gompertz, b fixed  S(10) 0.613  S(20) 0.174  mean  12.7  error  +0.5 years   AIC 893.3
  Gompertz           S(10) 0.580  S(20) 0.101  mean  11.6  error  -0.6 years   AIC 895.3
  Weibull            S(10) 0.715  S(20) 0.508  mean  20.5  error  +8.3 years   AIC 896.0
  exponential        S(10) 0.720  S(20) 0.518  mean  20.8  error  +8.6 years   AIC 894.0
  log-logistic       S(10) 0.737  S(20) 0.578  mean  22.6  error +10.4 years   AIC 896.3
  log-normal         S(10) 0.802  S(20) 0.712  mean  26.3  error +14.1 years   AIC 901.9
--- renavex: TRUE S(10) 0.620   S(20) 0.203   mean (35 y) 13.4
  Gompertz, b fixed  S(10) 0.653  S(20) 0.218  mean  13.6  error  +0.2 years   AIC 829.6
  Gompertz           S(10) 0.568  S(20) 0.042  mean  10.9  error  -2.5 years   AIC 831.5
  exponential        S(10) 0.751  S(20) 0.564  mean  22.1  error  +8.7 years   AIC 830.6
  Weibull            S(10) 0.751  S(20) 0.564  mean  22.1  error  +8.7 years   AIC 832.6
  log-logistic       S(10) 0.768  S(20) 0.621  mean  23.8  error +10.5 years   AIC 833.0
  log-normal         S(10) 0.826  S(20) 0.745  mean  27.3  error +14.0 years   AIC 838.3
```

In both arms the anchored Gompertz is closest: within 0.5 years of the true mean (12.2 and 13.4 years). The models with the best AIC (exponential and Weibull) overstate mean survival by more than 8 years. The free Gompertz has the right shape but a slope estimated from too few deaths, so in the Renavex arm it is 2.5 years too pessimistic. The log-normal, with a hazard that falls in old age, is 14 years off.

The ranking by AIC and the ranking by accuracy are almost opposite. In real work you never get this table. You get the arguments in 14.3 and 14.4, which pointed to the right answer without it.

---

## 14.6 The treatment effect inside and beyond the trial (30 min)

```python
"""Day 14.7: the treatment effect - restricted mean survival inside the trial, mean survival beyond it."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.parametric import AnchoredGompertz, Fit, rmst_km  # noqa: E402
from corridor.survival import km  # noqa: E402
from corridor.trial import load  # noqa: E402

df = load()
cox = PHReg.from_formula("t_end ~ renavex", df, status=df.died, ties="efron").fit()
lo, hi = np.exp(cox.params[0] - 1.96 * cox.bse[0]), np.exp(cox.params[0] + 1.96 * cox.bse[0])
print(f"Cox HR for death, Renavex vs placebo: {np.exp(cox.params[0]):.3f} (95% CI {lo:.3f} to {hi:.3f})")


def rmst_diff(d, tau=3.0):
    r = {a: rmst_km(km(g.t_end, g.died), tau) for a, g in d.groupby("arm")}
    return r["renavex"] - r["placebo"]


rng = np.random.default_rng(2026)
boot = [rmst_diff(df.iloc[rng.integers(0, len(df), len(df))]) for _ in range(500)]
print(f"RMST to 3 years, Renavex minus placebo: {365.25 * rmst_diff(df):.1f} days "
      f"(bootstrap 95% CI {365.25 * np.quantile(boot, 0.025):.1f} to {365.25 * np.quantile(boot, 0.975):.1f})")

print("\nLifetime (35-year) mean survival gain from separate fits to each arm:")
for name in ("exponential", "Weibull", "Gompertz", "log-logistic", "log-normal"):
    m = {a: Fit(name, g.t_end, g.died).mean() for a, g in df.groupby("arm")}
    print(f"  {name:<18} placebo {m['placebo']:5.1f}  Renavex {m['renavex']:5.1f}  gain {m['renavex'] - m['placebo']:+5.2f} years")
m = {a: AnchoredGompertz(g.t_end, g.died, 0.0942).mean() for a, g in df.groupby("arm")}
print(f"  {'Gompertz, b fixed':<18} placebo {m['placebo']:5.1f}  Renavex {m['renavex']:5.1f}  gain {m['renavex'] - m['placebo']:+5.2f} years")
```

```text
Cox HR for death, Renavex vs placebo: 0.869 (95% CI 0.655 to 1.154)
RMST to 3 years, Renavex minus placebo: 6.8 days (bootstrap 95% CI -7.5 to 19.6)

Lifetime (35-year) mean survival gain from separate fits to each arm:
  exponential        placebo  20.8  Renavex  22.1  gain +1.30 years
  Weibull            placebo  20.5  Renavex  22.1  gain +1.59 years
  Gompertz           placebo  11.6  Renavex  10.9  gain -0.66 years
  log-logistic       placebo  22.6  Renavex  23.8  gain +1.25 years
  log-normal         placebo  26.3  Renavex  27.3  gain +1.01 years
  Gompertz, b fixed  placebo  12.7  Renavex  13.6  gain +0.93 years
```

Inside the trial the survival benefit is small and uncertain. The hazard ratio is 0.87 (95% CI 0.66 to 1.15). The **restricted mean survival time** (RMST) to 3 years, the area under each Kaplan–Meier curve, differs by 6.8 days (−7.5 to 19.6). RMST is the honest within-trial summary: it needs no proportional hazards assumption and no extrapolation.

Beyond the trial, the gain depends on the model: from −0.66 years (free Gompertz, whose curves cross) to +1.59 years (Weibull). The true gain is about 1.2 years. Fitting separate models to each arm lets the curves take different shapes, which is flexible but can produce effects that change direction for no clinical reason. Day 14's mini-project compares that with applying the trial HR to one curve.

**Try it (15 min).** Fit Weibull and exponential models to time to kidney failure in each arm. Is the kidney failure hazard rising? Which model would you carry into the economic model?

<details><summary>Solution</summary>

```python
"""Day 14 try it: a Weibull model for time to kidney failure. Is the hazard rising?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.parametric import Fit  # noqa: E402
from corridor.trial import load  # noqa: E402

df = load()
for arm, g in df.groupby("arm"):
    w, e = Fit("Weibull", g.t_kf, g.kf), Fit("exponential", g.t_kf, g.kf)
    print(f"{arm:<8} {g.kf.sum()} kidney failures   Weibull shape k = {np.exp(w.params[1]):.2f}   "
          f"AIC Weibull {w.aic:.1f} vs exponential {e.aic:.1f}   5-year risk {1 - w.surv(5):.3f} (Weibull) "
          f"{1 - e.surv(5):.3f} (exponential)")
```

```text
placebo  152 kidney failures   Weibull shape k = 1.08   AIC Weibull 1205.4 vs exponential 1204.3   5-year risk 0.243 (Weibull) 0.229 (exponential)
renavex  116 kidney failures   Weibull shape k = 1.22   AIC Weibull 991.2 vs exponential 993.8   5-year risk 0.203 (Weibull) 0.172 (exponential)
```

The Weibull shape is 1.08 for placebo and 1.22 for Renavex, so the hazard may be rising slowly, but AIC barely separates the models. The generator's true shape is 1.25 in both arms. With 116–152 events, the trial cannot pin down the shape. Two different shapes per arm would imply a treatment effect that changes over time, so a reviewer would expect one shape for both arms unless there is a clinical reason.

</details>

---

## 14.7 Mean survival from a Kaplan–Meier curve (15 min)

**Bug of the day.** An analyst needs placebo mean survival for the model, and computes the area under the Kaplan–Meier curve:

```python
"""Day 14 bug of the day: "mean survival" read off the Kaplan-Meier curve."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.parametric import rmst_km  # noqa: E402
from corridor.survival import km  # noqa: E402
from corridor.trial import load  # noqa: E402

g = load().query("arm == 'placebo'")
tab = km(g.t_end, g.died)
print(f"area under the placebo Kaplan-Meier curve: {rmst_km(tab, g.t_end.max()):.2f} years   <- reported as 'mean survival'")
print("the curve stops at 3 years with 89% still alive; the area under it is the mean RESTRICTED to 3 years")
```

```text
area under the placebo Kaplan-Meier curve: 2.86 years   <- reported as 'mean survival'
the curve stops at 3 years with 89% still alive; the area under it is the mean RESTRICTED to 3 years
```

2.86 years against a true mean of 12.2. The area under a curve that stops at 3 years is the mean **restricted** to 3 years, whatever the software calls it. Some packages report it as "mean survival" with a footnote. Report it as RMST with its time limit, and extrapolate if you need the mean.

---

## 14.8 Mini-project: survival scenarios for the Renavex model (45 min)

Build the survival inputs for the Module 6 model: a base case and the scenarios a reviewer will ask for. Report life-years over a 35-year horizon, undiscounted and discounted at 1.5% a year (the CDA-AMC reference case rate).

```python
"""Day 14 mini-project: survival inputs for the Renavex model - a base case and scenarios.

Life-years over a 35-year horizon, undiscounted and discounted at 1.5% a year (CDA-AMC reference case).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.parametric import AnchoredGompertz, Fit, area  # noqa: E402
from corridor.trial import load  # noqa: E402

B = 0.0942
df = load()
arms = {a: g for a, g in df.groupby("arm")}
hr = float(np.exp(PHReg.from_formula("t_end ~ renavex", df, status=df.died, ties="efron").fit().params[0]))
pla = AnchoredGompertz(arms["placebo"].t_end, arms["placebo"].died, B)
ren = AnchoredGompertz(arms["renavex"].t_end, arms["renavex"].died, B)
pooled = AnchoredGompertz(df.t_end, df.died, B)


def waning(t, years=3.0):
    """Renavex at the trial HR for the first `years`, then the placebo hazard (the effect stops)."""
    t = np.asarray(t, float)
    early = pla.surv(t) ** hr
    late = pla.surv(years) ** hr * pla.surv(t) / pla.surv(years)
    return np.where(t <= years, early, late)


SCENARIOS = {
    "Base: Gompertz b fixed, separate arms": (pla.surv, ren.surv),
    "Gompertz b fixed, placebo + trial HR for life": (pla.surv, lambda t: pla.surv(t) ** hr),
    "Effect stops after 3 years": (pla.surv, waning),
    "Weibull, separate arms": (Fit("Weibull", arms["placebo"].t_end, arms["placebo"].died).surv,
                               Fit("Weibull", arms["renavex"].t_end, arms["renavex"].died).surv),
    "Gompertz (free b), separate arms": (Fit("Gompertz", arms["placebo"].t_end, arms["placebo"].died).surv,
                                         Fit("Gompertz", arms["renavex"].t_end, arms["renavex"].died).surv),
}
print(f"trial HR (Cox) = {hr:.3f}; pooled Gompertz a = {pooled.a:.4f}, b = {B}")
print(f"{'scenario':<46}{'LY placebo':>11}{'LY Renavex':>11}{'gain':>7}{'gain, 1.5%':>12}")
for name, (sp, sr) in SCENARIOS.items():
    lp, lr = area(sp), area(sr)
    gain_d = area(sr, discount=0.015) - area(sp, discount=0.015)
    print(f"{name:<46}{lp:>11.2f}{lr:>11.2f}{lr - lp:>7.2f}{gain_d:>12.2f}")
```

```text
trial HR (Cox) = 0.869; pooled Gompertz a = 0.0276, b = 0.0942
scenario                                       LY placebo LY Renavex   gain  gain, 1.5%
Base: Gompertz b fixed, separate arms               12.70      13.63   0.93        0.74
Gompertz b fixed, placebo + trial HR for life       12.70      13.65   0.95        0.76
Effect stops after 3 years                          12.70      12.85   0.15        0.13
Weibull, separate arms                              20.52      22.12   1.59        1.17
Gompertz (free b), separate arms                    11.58      10.93  -0.66       -0.49
```

- **Base case and the PH version agree** (gain 0.93 vs 0.95 years): with the shape anchored, separate arms and "placebo curve plus trial HR" tell the same story.
- **Treatment waning dominates.** If Renavex's effect stops at 3 years, the gain falls to 0.15 years. Whether a treatment effect persists after the trial is often a bigger uncertainty than which curve you fit, and reviewers test it routinely.
- **Unanchored models swing the gain** from −0.66 to +1.59 years.

Write the extrapolation paragraph for the dossier: the curve you chose, the external evidence for its shape, the scenarios, and which assumption matters most.

### 14.9 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 14: parametric survival, anchored extrapolation, RMST, scenarios"
```

### Day 14 checklist

- [ ] I can fit exponential, Weibull, Gompertz, log-logistic and log-normal models to censored data and compare their AIC
- [ ] I can explain why AIC within the trial does not choose an extrapolation
- [ ] I check the hazard each model implies against clinical sense and external data
- [ ] I report RMST within the trial and mean survival only from an extrapolated curve
- [ ] I present extrapolation and treatment-waning scenarios, discounted and undiscounted

## Bloc français (30 min)

**Thème : extrapoler la survie.**

> L'essai a suivi les patients pendant trois ans, mais le modèle économique couvre toute la vie. Il faut donc extrapoler la courbe de survie. Les modèles paramétriques s'ajustent tous bien aux données observées, mais leurs prédictions divergent après la fin de l'essai. Le critère d'information d'Akaike ne permet pas de choisir l'extrapolation. On utilise plutôt des données externes, comme la mortalité selon l'âge, et la plausibilité clinique.

| Français | English |
|---|---|
| extrapoler | to extrapolate |
| un modèle paramétrique | a parametric model |
| la loi de Weibull, la loi de Gompertz | the Weibull, Gompertz distribution |
| le risque instantané | the hazard |
| la survie moyenne | mean survival |
| la survie moyenne restreinte | restricted mean survival time (RMST) |
| le critère d'information d'Akaike (AIC) | the Akaike information criterion |
| les données externes | external data |
| la plausibilité clinique | clinical plausibility |
| l'horizon temporel | the time horizon |
| l'atténuation de l'effet du traitement | treatment effect waning |
| l'analyse de scénarios | scenario analysis |

**Exercices**

1. Translate: "All five models fit the trial data well, but they disagree after year three."
2. Translate: « Si l'effet du traitement cesse après trois ans, le gain de survie diminue fortement. »
3. In three French sentences, justify the choice of the Gompertz model to a committee.

<details><summary>Réponses</summary>

1. *Les cinq modèles s'ajustent bien aux données de l'essai, mais ils divergent après la troisième année.*
2. "If the treatment effect stops after three years, the survival gain falls sharply."
3. Example: *Le risque de décès augmente avec l'âge dans la population atteinte de diabète et d'insuffisance rénale chronique. Le modèle de Gompertz est le seul qui reproduit cette hausse. Nous avons fixé la pente à partir des données administratives et estimé le niveau à partir de l'essai.*

</details>

---

# DAY 15 — Competing Risks and Multi-State Models

Kidney failure is Renavex's primary outcome, but a patient who dies first can never reach it. Today you estimate the cumulative incidence of kidney failure with death as a competing risk. You compare cause-specific and Fine–Gray models, and build the illness–death model (no kidney failure → kidney failure → death) that becomes the backbone of Module 6's Markov model. The mini-project turns the trial's rates into annual transition probabilities and checks the model's trace against the data.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 15.1 Competing risks: what 1 − KM gets wrong |
| 0:30 – 1:10 | 15.2 The cumulative incidence function |
| 1:10 – 1:25 | Break |
| 1:25 – 1:50 | 15.3 Truth check: over a lifetime the gap grows |
| 1:50 – 2:35 | 15.4 Cause-specific hazards and Fine–Gray |
| 2:35 – 2:50 | Break |
| 2:50 – 3:35 | 15.5 The illness–death model |
| 3:35 – 3:50 | 15.6 One probability per exit |
| 3:50 – 4:50 | 15.7 Mini-project: Markov transition probabilities from the trial |
| 4:50 – 5:00 | 15.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 15.1 Competing risks: what 1 − KM gets wrong (30 min)

Each patient's first event is kidney failure, death without kidney failure, or neither by the end of follow-up. Day 13 treated death as censoring for admission. That is fine for a hazard: "how fast does kidney failure happen among people still alive?". It is wrong for a probability. Kaplan–Meier assumes censored people could still have the event later. A dead patient cannot. So $1 - \text{KM}$ with death censored estimates the risk of kidney failure **in a world where nobody dies first**. That is a hypothetical quantity, and it is always higher than the share of patients who actually reach kidney failure.

The **cumulative incidence function** (CIF) answers the real question: what share of patients have kidney failure by time $t$, given that some die first?

---

## 15.2 The cumulative incidence function (40 min)

At each event time $t_j$, with $n_j$ at risk and $d_{kj}$ events of cause $k$, the Aalen–Johansen estimator is

$$
\text{CIF}_k(t) = \sum_{t_j \le t} \hat S(t_{j-1}) \, \frac{d_{kj}}{n_j}
$$

where $\hat S$ is the Kaplan–Meier curve for *any* first event. You can only fail from cause $k$ at $t_j$ if you have survived everything up to then.

```python
def cif(time, cause, k):
    """Aalen-Johansen cumulative incidence of cause k. Returns a table: time, at_risk, events, cif."""
    t, c = np.asarray(time, float), np.asarray(cause, int)
    s, total, rows = 1.0, 0.0, []
    for u in np.unique(t[c > 0]):
        n = int((t >= u).sum())
        d_all = int(((t == u) & (c > 0)).sum())
        d_k = int(((t == u) & (c == k)).sum())
        total += s * d_k / n
        s *= 1 - d_all / n
        rows.append((u, n, d_k, total))
    return pd.DataFrame(rows, columns=["time", "at_risk", "events", "cif"])


def value_at(table, col, t):
    before = table[table["time"] <= t]
    return 0.0 if before.empty else float(before[col].iloc[-1])
```

```python
"""Day 15.2: the cumulative incidence of kidney failure, with death as a competing risk."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from corridor.competing import cif, value_at  # noqa: E402
from corridor.db import ROOT  # noqa: E402
from corridor.survival import km, surv_at  # noqa: E402
from corridor.trial import load  # noqa: E402

df = load()
df["cause"] = np.where(df.kf == 1, 1, np.where(df.died == 1, 2, 0))   # first event: 1 kidney failure, 2 death
print("First event during follow-up:")
print(df.groupby("arm").cause.value_counts().unstack().rename(columns={0: "none (censored)", 1: "kidney failure",
                                                                         2: "death first"}).to_string())
fig, ax = plt.subplots(figsize=(6, 3.8))
print(f"\n{'arm':<9}{'year':>5}{'1 - KM (kidney failure)':>25}{'CIF kidney failure':>20}{'CIF death first':>17}")
for arm, g in df.groupby("arm"):
    k, c1, c2 = km(g.t_kf, g.kf), cif(g.t_kf, g.cause, 1), cif(g.t_kf, g.cause, 2)
    for y in (1, 2, 3):
        print(f"{arm:<9}{y:>5}{1 - surv_at(k, y):>25.4f}{value_at(c1, 'cif', y):>20.4f}{value_at(c2, 'cif', y):>17.4f}")
    colour = "#e5484d" if arm == "placebo" else "#4f9cf9"
    ax.step([0] + list(k.time), [0] + list(1 - k.surv), where="post", color=colour, ls="--", lw=1.2,
            label=f"{arm}: 1 - KM")
    ax.step([0] + list(c1.time), [0] + list(c1.cif), where="post", color=colour, lw=1.8, label=f"{arm}: CIF")
ax.set(xlabel="years since randomization", ylabel="kidney failure", xlim=(0, 3), title="Kidney failure")
ax.legend(fontsize=8)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day15_cif.png"), dpi=130)
```

```text
First event during follow-up:
cause    none (censored)  kidney failure  death first
arm                                                  
placebo             1245             152           88
renavex             1319             116           80

arm       year  1 - KM (kidney failure)  CIF kidney failure  CIF death first
placebo      1                   0.0486              0.0479           0.0301
placebo      2                   0.0957              0.0930           0.0572
placebo      3                   0.1514              0.1446           0.0808
renavex      1                   0.0313              0.0309           0.0248
renavex      2                   0.0684              0.0666           0.0451
renavex      3                   0.1127              0.1082           0.0816
```

![1 − KM and the cumulative incidence of kidney failure](figures/day15_cif.png)

At 3 years, 1 − KM says 15.1% of placebo patients have kidney failure; the CIF says 14.5%. The difference is small inside the trial because only 8% die first. The CIFs for kidney failure and for death first add up to the overall 1 − KM, which 1 − KM for each cause separately does not.

**Try it (15 min).** Compute the three-year CIFs of kidney failure and of death first by baseline eGFR (25–39 vs 40–60) and arm.

<details><summary>Solution</summary>

```python
"""Day 15 try it: three-year cumulative incidence of kidney failure and of death first, by baseline eGFR."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.competing import cif, value_at  # noqa: E402
from corridor.trial import load  # noqa: E402

df = load()
df["cause"] = np.where(df.kf == 1, 1, np.where(df.died == 1, 2, 0))
df["egfr_group"] = np.where(df.egfr < 40, "eGFR 25-39", "eGFR 40-60")
print(f"{'group':<12}{'arm':<9}{'people':>7}{'CIF KF':>8}{'CIF death first':>17}")
for (grp, arm), g in df.groupby(["egfr_group", "arm"]):
    print(f"{grp:<12}{arm:<9}{len(g):>7}{value_at(cif(g.t_kf, g.cause, 1), 'cif', 3):>8.3f}"
          f"{value_at(cif(g.t_kf, g.cause, 2), 'cif', 3):>17.3f}")
```

```text
group       arm       people  CIF KF  CIF death first
eGFR 25-39  placebo      644   0.200            0.097
eGFR 25-39  renavex      636   0.143            0.103
eGFR 40-60  placebo      841   0.105            0.068
eGFR 40-60  renavex      879   0.082            0.064
```

Patients with lower eGFR have twice the risk of kidney failure (20.0% vs 10.5% on placebo). Renavex lowers it in both groups: by 5.7 percentage points with low eGFR and by 2.3 points with high eGFR. That is a similar relative effect but a larger absolute benefit where the risk is higher, which is what an HTA subgroup analysis should report.

</details>

---

## 15.3 Truth check: over a lifetime the gap grows (25 min)

The generator draws death and kidney failure independently, so here the "world without death first" is well defined, and the truth file lets you compute both quantities with no censoring at all:

```python
"""Day 15.3 (truth check): over a lifetime, 1 - KM and the cumulative incidence part ways.

The generator knows every patient's true times with no censoring. Death and kidney failure are drawn
independently, so '1 - KM with death as censoring' estimates a real quantity here: the risk of kidney
failure in a world where nobody dies first. The cumulative incidence is the share who actually get it.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402

from corridor.survival import km, surv_at  # noqa: E402
from corridor.trial import load  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

t = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/trial_event_times.csv')").df().merge(load()[["patient_id", "arm"]])
t["t_first"] = t[["t_kidney_failure", "t_death"]].min(axis=1)
t["kf_first"] = t["t_kidney_failure"].notna().astype(int)
print(f"{'arm':<9}{'year':>5}{'true CIF':>10}{'1 - KM, death censored':>24}{'gap':>7}")
for arm, g in t.groupby("arm"):
    k = km(g.t_first, g.kf_first)
    for y in (3, 10, 20):
        true_cif = np.mean(g.t_kidney_failure.fillna(np.inf) <= y)
        print(f"{arm:<9}{y:>5}{true_cif:>10.3f}{1 - surv_at(k, y):>24.3f}{1 - surv_at(k, y) - true_cif:>+7.3f}")
```

```text
arm       year  true CIF  1 - KM, death censored    gap
placebo      3     0.151                   0.158 +0.007
placebo     10     0.439                   0.513 +0.074
placebo     20     0.596                   0.803 +0.207
renavex      3     0.117                   0.122 +0.005
renavex     10     0.358                   0.414 +0.055
renavex     20     0.520                   0.700 +0.180
```

At 3 years the two differ by under one percentage point. At 20 years, 60% of placebo patients reach kidney failure, but 1 − KM says 80%. A lifetime model that took 1 − KM as the probability of dialysis would put 20% too many patients on dialysis and inflate dialysis costs by a third. The gap grows with time because more people die first, and economic models run for a lifetime.

---

## 15.4 Cause-specific hazards and Fine–Gray (45 min)

Two regression models, two questions:

- **Cause-specific Cox model:** the hazard of kidney failure among people alive and free of it, with death censoring. Its HR describes the biology: how fast does Renavex slow progression?
- **Fine–Gray model:** the hazard of the *subdistribution*, which keeps people who died in the risk set. Its HR describes the CIF: does Renavex change the share who end up with kidney failure? It mixes the effect on kidney failure with the effect on death.

```python
"""Day 15.4: cause-specific Cox models - one model per cause, the other cause censors."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.trial import load  # noqa: E402

df = load()
df["death_first"] = ((df.kf == 0) & (df.died == 1)).astype(int)
df["egfr10"] = (df.egfr - 40) / 10
df["age10"] = (df.age - 66) / 10
TRUE = {"kidney failure": {"renavex": -0.36, "egfr10": -0.45, "age10": -0.10},
        "death before kidney failure": {"renavex": -0.12, "egfr10": -0.10, "age10": 0.75}}
for label, event in (("kidney failure", "kf"), ("death before kidney failure", "death_first")):
    m = PHReg.from_formula("t_kf ~ renavex + egfr10 + age10", df, status=df[event], ties="efron").fit()
    ci = np.exp(m.conf_int())
    t = pd.DataFrame({"HR": np.exp(m.params), "95% CI": [f"{a:.2f}-{b:.2f}" for a, b in ci],
                      "true HR": [np.exp(TRUE[label][v]) for v in m.model.exog_names]}, index=m.model.exog_names)
    print(f"--- cause-specific hazard of {label} ({df[event].sum()} events)")
    print(t.round(3).to_string())
```

```text
--- cause-specific hazard of kidney failure (268 events)
            HR     95% CI  true HR
renavex  0.724  0.57-0.92    0.698
egfr10   0.704  0.62-0.80    0.638
age10    1.046  0.91-1.20    0.905
--- cause-specific hazard of death before kidney failure (168 events)
            HR     95% CI  true HR
renavex  0.867  0.64-1.17    0.887
egfr10   0.813  0.70-0.95    0.905
age10    2.223  1.85-2.67    2.117
```

The cause-specific HRs are close to the generator's: Renavex 0.72 for kidney failure (true 0.70), 0.87 for death first (true 0.89). Higher eGFR protects against kidney failure much more than against death. Age works the other way: it barely changes kidney failure but doubles death per decade.

**Check it in R.** The survival package gives the Aalen–Johansen CIF, a Fine–Gray model via `finegray()`, and the illness–death model in the next section:

```r
# Day 15: cumulative incidence, Fine-Gray and the illness-death model with the survival package.
suppressPackageStartupMessages(library(survival))
tr <- read.csv("data/renavex_trial.csv")
yrs <- function(a, b) pmax(as.numeric(as.Date(b) - as.Date(a)) / 365.25, 1 / 365.25)
tr$t_end <- yrs(tr$randomized, tr$last_contact)
tr$kf <- as.integer(tr$kidney_failure_date != "")
tr$t_kf <- ifelse(tr$kf == 1, yrs(tr$randomized, tr$kidney_failure_date), tr$t_end)
tr$died <- as.integer(tr$death_date != "")
tr$cause <- factor(ifelse(tr$kf == 1, "kf", ifelse(tr$died == 1, "death", "censor")),
                   levels = c("censor", "kf", "death"))
tr$renavex <- as.integer(tr$arm == "renavex")

aj <- survfit(Surv(t_kf, cause) ~ arm, data = tr)          # Aalen-Johansen
s <- summary(aj, times = 3)
cat("CIF at 3 years (rows: arm; columns: state)\n")
print(round(s$pstate, 4))

fg <- finegray(Surv(t_kf, cause) ~ ., data = tr[, c("t_kf", "cause", "renavex")], etype = "kf")
sh <- coxph(Surv(fgstart, fgstop, fgstatus) ~ renavex, weight = fgwt, data = fg)
cs <- coxph(Surv(t_kf, kf) ~ renavex, data = tr)
cat(sprintf("\nRenavex, kidney failure: cause-specific HR %.3f;  Fine-Gray subdistribution HR %.3f\n",
            exp(coef(cs)), exp(coef(sh))))

# illness-death: one row per interval, the state at the end of each interval
long <- do.call(rbind, lapply(seq_len(nrow(tr)), function(i) {
  r <- tr[i, ]
  if (r$kf == 1) data.frame(id = i, arm = r$arm, tstart = c(0, r$t_kf), tstop = c(r$t_kf, max(r$t_end, r$t_kf + 1e-6)),
                            state = c("kf", if (r$died == 1) "dead" else "censor"))
  else data.frame(id = i, arm = r$arm, tstart = 0, tstop = r$t_end, state = if (r$died == 1) "dead" else "censor")
}))
long$state <- factor(long$state, levels = c("censor", "kf", "dead"))
ms <- survfit(Surv(tstart, tstop, state) ~ arm, data = long, id = id)
cat("\nIllness-death state occupation at 3 years:\n")
print(round(summary(ms, times = 3)$pstate, 3))
```

```text
CIF at 3 years (rows: arm; columns: state)
       (s0)     kf  death
[1,] 0.7747 0.1446 0.0808
[2,] 0.8102 0.1082 0.0816

Renavex, kidney failure: cause-specific HR 0.724;  Fine-Gray subdistribution HR 0.728

Illness-death state occupation at 3 years:
      (s0)    kf  dead
[1,] 0.775 0.109 0.117
[2,] 0.810 0.096 0.094
```

The CIFs match Python to four decimals. Here the Fine–Gray subdistribution HR (0.728) is almost the cause-specific HR (0.724), because few patients die first and Renavex hardly changes death. With a common competing event, or a treatment that also changes it, they can differ a lot. For a **Markov or multi-state model, use cause-specific hazards**: each transition is its own rate. Fine–Gray is for describing or predicting the CIF.

---

## 15.5 The illness–death model (45 min)

Three states: alive without kidney failure (0), alive with kidney failure (1), dead (2). Three transitions: 0→1, 0→2 and 1→2. This is the structure of most chronic disease models, and of Module 6's Renavex model.

```python
def illness_death(t_ill, ill, t_end, dead):
    """State occupation probabilities for the illness-death model
    (0 = alive without the illness, 1 = alive with it, 2 = dead), by Aalen-Johansen.

    t_ill/ill: time of the illness (or of leaving state 0 without it) and whether it happened.
    t_end/dead: end of follow-up and whether it ended in death. People with ill = 0 and dead = 1
    died directly from state 0 at t_ill (= t_end).
    Returns a table: time, p0, p1, p2.
    """
    t_ill, ill = np.asarray(t_ill, float), np.asarray(ill, int)
    t_end, dead = np.asarray(t_end, float), np.asarray(dead, int)
    to1 = ill == 1
    d01 = to1
    d02 = (~to1) & (dead == 1)
    d12 = to1 & (dead == 1)
    times = np.unique(np.concatenate([t_ill[d01 | d02], t_end[d12]]))
    p0, p1, rows = 1.0, 0.0, []
    for u in times:
        y0 = (t_ill >= u).sum()
        y1 = (to1 & (t_ill < u) & (t_end >= u)).sum()
        n01 = (d01 & (t_ill == u)).sum()
        n02 = (d02 & (t_ill == u)).sum()
        n12 = (d12 & (t_end == u)).sum()
        a01 = n01 / y0 if y0 else 0.0
        a02 = n02 / y0 if y0 else 0.0
        a12 = n12 / y1 if y1 else 0.0
        p0, p1 = p0 * (1 - a01 - a02), p1 * (1 - a12) + p0 * a01
        rows.append((u, p0, p1, 1 - p0 - p1))
    return pd.DataFrame(rows, columns=["time", "p0", "p1", "p2"])
```

```python
"""Day 15.6: the illness-death model - no kidney failure -> kidney failure -> death."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.competing import illness_death, value_at  # noqa: E402
from corridor.trial import load  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

df = load()
print("Transitions observed:")
print(f"  no KF -> KF:     {df.kf.sum()}")
print(f"  no KF -> death:  {((df.kf == 0) & (df.died == 1)).sum()}")
print(f"  KF -> death:     {((df.kf == 1) & (df.died == 1)).sum()}  (of {df.kf.sum()} people with kidney failure)")

print("\nState occupation at 1, 2 and 3 years (Aalen-Johansen):")
print(f"{'arm':<9}{'year':>5}{'alive, no KF':>14}{'alive with KF':>15}{'dead':>7}")
for arm, g in df.groupby("arm"):
    s = illness_death(g.t_kf, g.kf, g.t_end, g.died)
    for y in (1, 2, 3):
        print(f"{arm:<9}{y:>5}{value_at(s, 'p0', y):>14.3f}{value_at(s, 'p1', y):>15.3f}{value_at(s, 'p2', y):>7.3f}")


def split(d, t_kf, kf, t_end, died):
    """Counting-process rows (entry, exit, death, after_kf): one row before kidney failure, one after."""
    rows = []
    for r in d.itertuples():
        a, k, e, dd = getattr(r, t_kf), getattr(r, kf), getattr(r, t_end), getattr(r, died)
        if k:
            rows.append((0.0, a, 0, 0, r.renavex, r.age))
            rows.append((a, max(e, a + 1e-6), dd, 1, r.renavex, r.age))
        else:
            rows.append((0.0, e, dd, 0, r.renavex, r.age))
    out = pd.DataFrame(rows, columns=["entry", "exit", "death", "after_kf", "renavex", "age"])
    out["age10"] = (out.age - 66) / 10
    return out


def death_hr(long):
    m = PHReg.from_formula("exit ~ after_kf + renavex + age10", long, status=long.death, entry=long.entry,
                           ties="efron").fit()
    j = m.model.exog_names.index("after_kf")
    return np.exp(m.params[j]), np.exp(m.params[j] - 1.96 * m.bse[j]), np.exp(m.params[j] + 1.96 * m.bse[j])


hr, lo, hi = death_hr(split(df, "t_kf", "kf", "t_end", "died"))
print(f"\nDeath hazard after kidney failure vs before (Cox, time-varying): HR {hr:.2f} (95% CI {lo:.2f} to {hi:.2f})")
true = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/trial_event_times.csv')").df().merge(
    df[["patient_id", "renavex", "age"]])
true["kf"] = true.t_kidney_failure.notna().astype(int)
true["t_kf"] = true.t_kidney_failure.fillna(true.t_death)
true["died"] = 1
hr, lo, hi = death_hr(split(true, "t_kf", "kf", "t_death", "died"))
print(f"Same model on the true, uncensored lifetimes: HR {hr:.2f} (95% CI {lo:.2f} to {hi:.2f}); generator 3.5")
```

```text
Transitions observed:
  no KF -> KF:     268
  no KF -> death:  168
  KF -> death:     24  (of 268 people with kidney failure)

State occupation at 1, 2 and 3 years (Aalen-Johansen):
arm       year  alive, no KF  alive with KF   dead
placebo      1         0.922          0.046  0.032
placebo      2         0.850          0.087  0.063
placebo      3         0.775          0.109  0.117
renavex      1         0.944          0.030  0.025
renavex      2         0.888          0.060  0.052
renavex      3         0.810          0.096  0.094

Death hazard after kidney failure vs before (Cox, time-varying): HR 3.08 (95% CI 1.99 to 4.78)
Same model on the true, uncensored lifetimes: HR 3.64 (95% CI 3.36 to 3.93); generator 3.5
```

At 3 years, 10.9% of placebo patients are alive with kidney failure and 11.7% are dead. R's multi-state `survfit` (15.4) gives the same state probabilities. The death hazard after kidney failure is 3.1 times the hazard before it (95% CI 2.0 to 4.8). That estimate rests on only 24 deaths after kidney failure. On the uncensored lifetimes the same Cox model gives 3.64 (3.36 to 3.93), around the generator's 3.5. The model uses time since randomization as its clock and kidney failure as a time-varying covariate, which matches the generator's "clock-forward" (Markov) structure.

> **Why it matters at work:** "Death after kidney failure" is usually the least-informed transition in a CKD model, because trials stop soon after it. Sponsors take it from registries (the Canadian Organ Replacement Register, for example), and reviewers check that registry patients look like trial patients.
>
> **Where you'll meet this:** Markov and multi-state models in Module 6 · cancer models (progression-free and post-progression survival) · CDA-AMC reviews that question a transition borrowed from another population

---

## 15.6 One probability per exit (15 min)

**Bug of the day.** A modeller has two rates out of "no kidney failure": 0.05 per year to kidney failure and 0.03 to death. They convert each with $p = 1 - e^{-r}$:

```python
def exits(rates, cycle=1.0):
    total = sum(rates)
    leave = 1 - np.exp(-total * cycle)
    return [r / total * leave for r in rates]
```

```python
"""Day 15 bug of the day: each exit converted to a probability on its own."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.markov_preview import exits  # noqa: E402

r01, r02 = 0.05, 0.03                               # rates per year out of "no kidney failure"
for cycle in (1.0, 5.0):
    wrong = [1 - np.exp(-r * cycle) for r in (r01, r02)]
    right = exits([r01, r02], cycle)
    print(f"cycle {cycle:.0f} year(s): separately {wrong[0]:.4f} + {wrong[1]:.4f} = {sum(wrong):.4f}   "
          f"jointly {right[0]:.4f} + {right[1]:.4f} = {sum(right):.4f}   "
          f"(true chance of leaving: {1 - np.exp(-(r01 + r02) * cycle):.4f})")
```

```text
cycle 1 year(s): separately 0.0488 + 0.0296 = 0.0783   jointly 0.0481 + 0.0288 = 0.0769   (true chance of leaving: 0.0769)
cycle 5 year(s): separately 0.2212 + 0.1393 = 0.3605   jointly 0.2060 + 0.1236 = 0.3297   (true chance of leaving: 0.3297)
```

Converted separately, the exits add up to more than the chance of leaving the state: 0.0783 against 0.0769 for a one-year cycle, and 0.36 against 0.33 for a five-year cycle. Each conversion assumes the other exit cannot happen first. Convert the **total** rate to a probability of leaving, then split it in proportion to the rates.

---

## 15.7 Mini-project: Markov transition probabilities from the trial (60 min)

Estimate a constant rate for each transition (events / person-years in the state), build the annual transition matrix, run the cohort for three cycles, and compare the trace with the Aalen–Johansen state probabilities from the data. This is model **validation**: does the model reproduce the data it came from?

```python
"""Day 15 mini-project: transition probabilities for an annual Markov model, checked against the data."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.competing import illness_death, value_at  # noqa: E402
from corridor.markov_preview import illness_death_matrix, trace  # noqa: E402
from corridor.trial import load  # noqa: E402

df = load()
np.set_printoptions(precision=4, suppress=True)
for arm, g in df.groupby("arm"):
    py0 = g.t_kf.sum()                                   # person-years before kidney failure
    py1 = (g.t_end - g.t_kf)[g.kf == 1].sum()            # person-years after it
    r01 = g.kf.sum() / py0
    r02 = ((g.kf == 0) & (g.died == 1)).sum() / py0
    r12 = ((g.kf == 1) & (g.died == 1)).sum() / py1
    m = illness_death_matrix(r01, r02, r12)
    tr = trace(m, 3)
    aj = illness_death(g.t_kf, g.kf, g.t_end, g.died)
    print(f"--- {arm}: rates per person-year  KF {r01:.4f}  death before KF {r02:.4f}  death after KF {r12:.4f}")
    print("annual transition matrix (rows: from no KF, KF, dead):")
    print(m)
    print(f"{'year':>6}{'Markov: no KF':>15}{'KF':>8}{'dead':>8}   {'data (AJ): no KF':>17}{'KF':>8}{'dead':>8}")
    for y in (1, 2, 3):
        print(f"{y:>6}{tr[y, 0]:>15.3f}{tr[y, 1]:>8.3f}{tr[y, 2]:>8.3f}   {value_at(aj, 'p0', y):>17.3f}"
              f"{value_at(aj, 'p1', y):>8.3f}{value_at(aj, 'p2', y):>8.3f}")
```

```text
--- placebo: rates per person-year  KF 0.0521  death before KF 0.0302  death after KF 0.0832
annual transition matrix (rows: from no KF, KF, dead):
[[0.9211 0.05   0.0289]
 [0.     0.9202 0.0798]
 [0.     0.     1.    ]]
  year  Markov: no KF      KF    dead    data (AJ): no KF      KF    dead
     1          0.921   0.050   0.029               0.922   0.046   0.032
     2          0.848   0.092   0.060               0.850   0.087   0.063
     3          0.781   0.127   0.092               0.775   0.109   0.117
--- renavex: rates per person-year  KF 0.0378  death before KF 0.0261  death after KF 0.1008
annual transition matrix (rows: from no KF, KF, dead):
[[0.9381 0.0366 0.0253]
 [0.     0.9041 0.0959]
 [0.     0.     1.    ]]
  year  Markov: no KF      KF    dead    data (AJ): no KF      KF    dead
     1          0.938   0.037   0.025               0.944   0.030   0.025
     2          0.880   0.067   0.052               0.888   0.060   0.052
     3          0.826   0.093   0.081               0.810   0.096   0.094
```

For one and two years the trace matches the data within about one percentage point. By year 3 the model has too few deaths (9.2% vs 11.7% on placebo) and too many patients with kidney failure. Constant rates cannot follow a death hazard that rises with age (Day 14), so they drift. Module 6 fixes it with time-dependent transitions. Write down which transition drifts and what you would change.

### 15.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 15: competing risks, Fine-Gray, illness-death model, Markov inputs"
```

### Day 15 checklist

- [ ] I report the cumulative incidence (Aalen–Johansen), not 1 − KM, when other events can happen first
- [ ] I can explain the difference between a cause-specific HR and a Fine–Gray subdistribution HR, and which one a Markov model needs
- [ ] I can estimate state probabilities in an illness–death model and a time-varying effect of an intermediate event
- [ ] I turn competing rates into transition probabilities with the total rate, not one exit at a time
- [ ] I validate a model's trace against the data it was built from

## Bloc français (30 min)

**Thème : les risques concurrents.**

> Un patient qui meurt avant l'insuffisance rénale terminale ne pourra jamais l'atteindre : le décès est un risque concurrent. L'incidence cumulée estime la proportion de patients qui atteignent réellement l'insuffisance rénale. Le complément de Kaplan-Meier surestime ce risque, surtout sur un horizon à vie. Le modèle multi-états décrit le passage de l'absence d'insuffisance rénale à l'insuffisance rénale, puis au décès.

| Français | English |
|---|---|
| les risques concurrents | competing risks |
| l'incidence cumulée | cumulative incidence |
| l'insuffisance rénale terminale | kidney failure (end-stage kidney disease) |
| la dialyse | dialysis |
| le risque spécifique à la cause | the cause-specific hazard |
| le modèle de Fine et Gray | the Fine–Gray model |
| le modèle multi-états | the multi-state model |
| le modèle maladie-décès | the illness–death model |
| la probabilité de transition | the transition probability |
| la matrice de transition | the transition matrix |
| le cycle annuel | the annual cycle |
| la validation interne | internal validation |

**Exercices**

1. Translate: "Death is a competing risk for kidney failure."
2. Translate: « Le complément de Kaplan-Meier surestime la proportion de patients qui atteignent la dialyse. »
3. In three French sentences, explain to a modeller how to turn two competing rates into probabilities.

<details><summary>Réponses</summary>

1. *Le décès est un risque concurrent de l'insuffisance rénale terminale.*
2. "One minus Kaplan–Meier overestimates the share of patients who reach dialysis."
3. Example: *On additionne d'abord les deux taux pour obtenir le taux total de sortie de l'état. On calcule la probabilité de quitter l'état avec ce taux total. Ensuite, on répartit cette probabilité entre les deux sorties en proportion de leurs taux.*

</details>

---

# DAY 16 — Survey Data and Bootstrap Weights

Administrative data cover everyone with a health card but say nothing about whether people have a family doctor, how they rate their health, or whether they had a flu shot. Surveys do, for a sample. Statistics Canada's Canadian Community Health Survey (CCHS) is the main source in the corridor, and it ships with a final weight and bootstrap replicate weights. Today you estimate prevalence, differences and regressions from a CCHS-style file. You see why the naive standard error is too small, apply Statistics Canada's release rules, and check the bootstrap by running the whole survey 300 more times.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 16.1 The survey file and its weights |
| 0:35 – 1:15 | 16.2 Weighted estimates and bootstrap standard errors |
| 1:15 – 1:30 | Break |
| 1:30 – 2:10 | 16.3 Domains, differences and release flags |
| 2:10 – 2:40 | 16.4 Truth check: run the survey 300 more times |
| 2:40 – 2:55 | Break |
| 2:55 – 3:35 | 16.5 Regression with survey weights |
| 3:35 – 3:50 | 16.6 The right weights, the wrong standard error |
| 3:50 – 4:50 | 16.7 Mini-project: survey indicators for the burden-of-illness report |
| 4:50 – 5:00 | 16.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 16.1 The survey file and its weights (35 min)

`cchs_2024.csv` is a synthetic survey of Corridor Health adults in mid-2024. The design is shaped like the CCHS, simplified:

1. **Strata:** the 11 health regions. Each gets the same sample size, so small regions (Laval, Outaouais) are heavily over-sampled.
2. **Clusters:** in each region, 10 of 30 collection areas are drawn, then 45 adults in each. People in the same area are more alike than strangers (access to a doctor, for example).
3. **Nonresponse:** older and higher-income people respond more; people in poor health respond less. 2,806 of 4,950 responded (57%).
4. **Weights:** design weight × nonresponse adjustment (within region and age group) × calibration to the population by province, age group and sex. That is `wts_m`.
5. **Bootstrap weights:** `bsw1`–`bsw500` in `cchs_2024_bootstrap.csv.gz`. Each repeats the whole weighting on a resample of collection areas (the Rao–Wu rescaled bootstrap), so it carries the clustering, stratification and weighting into the variance.

Like the CCHS public file, the survey has no area codes and no link to the health card number. The bootstrap weights are the only route to correct standard errors.

```python
def load():
    """Respondents and their bootstrap weights: (DataFrame, n x B array aligned with it)."""
    con = duckdb.connect()
    df = con.sql(f"SELECT * FROM read_csv('{SURVEY}') ORDER BY resp_id").df()
    bw = con.sql(f"SELECT * FROM read_csv('{BOOT}') ORDER BY resp_id").df()
    assert (bw.resp_id.to_numpy() == df.resp_id.to_numpy()).all()
    df["fair_or_poor_health"] = (df.self_rated_health >= 4).astype(int)
    return df, bw.drop(columns="resp_id").to_numpy()


def estimate(stat, df, w, reps):
    """Apply stat(df, weights) -> number with the final weight and every replicate weight."""
    theta = stat(df, w)
    boot = np.array([stat(df, reps[:, b]) for b in range(reps.shape[1])])
    se = float(np.sqrt(np.mean((boot - theta) ** 2)))
    return theta, se


def proportion(var, mask=None):
    """A stat for estimate(): the weighted share with var == 1 (optionally within a domain mask)."""
    def stat(df, w):
        m = np.ones(len(df), bool) if mask is None else np.asarray(mask)
        return float(np.sum(w[m] * df[var].to_numpy()[m]) / np.sum(w[m]))
    return stat
```

```python
"""Day 16.1: what is in the survey file, and why every respondent has a different weight."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.db import DATA  # noqa: E402
from corridor.survey import load  # noqa: E402

df, reps = load()
print(f"{len(df):,} respondents, {reps.shape[1]} bootstrap weights; final weights sum to {df.wts_m.sum():,.0f} adults")
print(f"weights: min {df.wts_m.min():.1f}, median {df.wts_m.median():.1f}, max {df.wts_m.max():.1f}")
PERSONS = os.path.join(DATA, "persons.csv").replace("\\", "/")
pop = duckdb.sql(f"""SELECT region, count(*) AS adults FROM read_csv('{PERSONS}')
                     WHERE (death_date IS NULL OR death_date >= DATE '2024-07-01')
                       AND registry_start <= DATE '2024-07-01' GROUP BY 1""").df().set_index("region")
by = df.groupby("region").agg(respondents=("resp_id", "size"), weighted=("wts_m", "sum"), mean_weight=("wts_m", "mean"))
by = by.join(pop)
by["share of sample"] = by.respondents / by.respondents.sum()
by["share of adults"] = by.adults / by.adults.sum()
print(by.round(3).to_string())
ages = df.groupby("age_group").agg(n=("resp_id", "size"), w=("wts_m", "sum"))
print("\nAge structure: unweighted sample vs weighted (= population)")
print((ages / ages.sum()).round(3).rename(columns={"n": "sample", "w": "weighted"}).to_string())
```

```text
2,806 respondents, 500 bootstrap weights; final weights sum to 248,765 adults
weights: min 9.2, median 88.4, max 226.3
        respondents   weighted  mean_weight  adults  share of sample  share of adults
region                                                                               
ON-CEN          278  46342.182      166.698   46263            0.099            0.186
ON-EST          250  40252.728      161.011   40188            0.089            0.162
ON-NTH          243   7705.113       31.708    7789            0.087            0.031
ON-TOR          260  32615.874      125.446   32556            0.093            0.131
ON-WST          253  27441.104      108.463   27561            0.090            0.111
QC-03           253   8386.033       33.146    8444            0.090            0.034
QC-06           249  22692.697       91.135   22796            0.089            0.092
QC-07           268   5043.690       18.820    4712            0.096            0.019
QC-13           258   4702.389       18.226    4717            0.092            0.019
QC-16           244  17040.647       69.839   16949            0.087            0.068
QC-OTH          250  36542.544      146.170   36790            0.089            0.148

Age structure: unweighted sample vs weighted (= population)
           sample  weighted
age_group                  
18-34       0.206     0.258
35-49       0.231     0.249
50-64       0.259     0.243
65-79       0.216     0.186
80+         0.088     0.063
```

Every region has about 250 respondents, but they stand for anything from 4,700 adults (Laval) to 46,000 (Central Ontario). The weights run from 9 to 226. Weighted, the age structure is the population's: the unweighted sample has too few young adults because they respond less. The regional totals are close to, not exactly, the population, because calibration is by province, age and sex, not by region.

---

## 16.2 Weighted estimates and bootstrap standard errors (40 min)

Every estimate is computed once with `wts_m`, then once with each of the 500 bootstrap weights. The variance is the average squared distance of the 500 replicate estimates from the main one:

$$
\widehat{\text{Var}}(\hat\theta) = \frac{1}{B}\sum_{b=1}^{B} (\hat\theta_b - \hat\theta)^2
$$

```python
def estimate(stat, df, w, reps):
    """Apply stat(df, weights) -> number with the final weight and every replicate weight."""
    theta = stat(df, w)
    boot = np.array([stat(df, reps[:, b]) for b in range(reps.shape[1])])
    se = float(np.sqrt(np.mean((boot - theta) ** 2)))
    return theta, se
```

```python
"""Day 16.2-16.3: weighted prevalence with bootstrap standard errors, and what ignoring the design costs."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.survey import estimate, flag, load, proportion, srs_se  # noqa: E402

df, reps = load()
w = df.wts_m.to_numpy()
ITEMS = ["diabetes", "high_blood_pressure", "regular_provider", "flu_shot_past_year", "fair_or_poor_health"]
print(f"{'item':<22}{'unweighted':>11}{'weighted':>9}{'boot SE':>9}{'95% CI':>17}{'CV %':>6}{'flag':>5}"
      f"{'naive SE':>9}{'design effect':>14}")
for v in ITEMS:
    est, se = estimate(proportion(v), df, w, reps)
    naive = srs_se(df, v, w)
    print(f"{v:<22}{df[v].mean():>11.3f}{est:>9.3f}{se:>9.4f}{est - 1.96 * se:>9.3f}-{est + 1.96 * se:.3f}"
          f"{100 * se / est:>6.1f}{flag(est, se, len(df)):>5}{naive:>9.4f}{(se / naive) ** 2:>14.2f}")
```

```text
item                   unweighted weighted  boot SE           95% CI  CV % flag naive SE design effect
diabetes                    0.120    0.105   0.0072    0.091-0.119   6.8        0.0058          1.53
high_blood_pressure         0.283    0.251   0.0088    0.234-0.268   3.5        0.0082          1.15
regular_provider            0.686    0.683   0.0139    0.655-0.710   2.0        0.0088          2.51
flu_shot_past_year          0.310    0.278   0.0110    0.257-0.300   4.0        0.0085          1.70
fair_or_poor_health         0.133    0.124   0.0072    0.110-0.138   5.8        0.0062          1.35
```

- **Weights move the estimates.** Unweighted, 28.3% report high blood pressure; weighted, 25.1%. The sample has too many older people (they respond more), and older people have more hypertension.
- **The design inflates the variance.** The **design effect** is the ratio of the true variance to the simple-random-sample variance. It is 2.5 for having a regular provider: clustering matters most when the outcome depends on the area. Every design effect is above 1.
- **Every estimate here is releasable**: the CVs are 2–7%.

---

## 16.3 Domains, differences and release flags (40 min)

A **domain** estimate (a province, an age group) uses the whole design and only the domain's respondents. A difference between domains is estimated in each replicate, so its SE accounts for both estimates coming from the same survey.

Statistics Canada's CCHS rules for releasing an estimate use its coefficient of variation (CV = SE / estimate):

| CV | Flag | Release |
|---|---|---|
| 0–16.5% | none | release |
| 16.6–33.3% | E | release with a warning: use with caution |
| over 33.3% | F | suppress: too unreliable |
| fewer than 10 respondents | F | suppress |

```python
def flag(est, se, n):
    """Statistics Canada-style quality flag from the CV and the unweighted count."""
    if n < 10:
        return "F (n<10)"
    cv = se / est if est else np.inf
    return "" if cv <= 0.165 else ("E" if cv <= 0.333 else "F")
```

```python
"""Day 16.4: estimates for subgroups (domains), a difference between provinces, and release flags."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.survey import estimate, load, table  # noqa: E402

df, reps = load()
w = df.wts_m.to_numpy()
print("Regular health care provider, by province")
print(table(df, w, reps, "regular_provider", "province").round(3).to_string(index=False))


def gap(d, wt):
    on, qc = (d.province == "ON").to_numpy(), (d.province == "QC").to_numpy()
    p = lambda m: np.sum(wt[m] * d.regular_provider.to_numpy()[m]) / np.sum(wt[m])  # noqa: E731
    return float(p(on) - p(qc))


est, se = estimate(gap, df, w, reps)
print(f"\nON minus QC: {est:.3f} (95% CI {est - 1.96 * se:.3f} to {est + 1.96 * se:.3f}); the difference is"
      f" estimated replicate by replicate, so its SE accounts for the shared design")

df["region_age"] = df.region + " " + df.age_group
t = table(df, w, reps, "fair_or_poor_health", "region_age")
print(f"\nFair or poor health by region x age group: {len(t)} cells; flags: "
      + ", ".join(f"{k or 'none'} {v}" for k, v in t.flag.value_counts().items()))
print(t[t.region_age.str.startswith("QC-07")].round(3).to_string(index=False))
```

```text
Regular health care provider, by province
province    n  estimate    se  ci_low  ci_high    cv flag
      ON 1284     0.725 0.019   0.688    0.762 0.026     
      QC 1522     0.614 0.019   0.576    0.651 0.031     

ON minus QC: 0.111 (95% CI 0.059 to 0.163); the difference is estimated replicate by replicate, so its SE accounts for the shared design

Fair or poor health by region x age group: 55 cells; flags: F 30, E 23, none 2
 region_age  n  estimate    se  ci_low  ci_high    cv flag
QC-07 18-34 51     0.016 0.017  -0.018    0.049 1.110    F
QC-07 35-49 59     0.094 0.048  -0.000    0.188 0.511    F
QC-07 50-64 68     0.178 0.036   0.108    0.248 0.202    E
QC-07 65-79 60     0.232 0.059   0.116    0.348 0.256    E
  QC-07 80+ 30     0.346 0.095   0.160    0.533 0.274    E
```

72.5% of Ontario adults and 61.4% of Quebec adults have a regular provider: a gap of 11.1 points (95% CI 5.9 to 16.3). Quebec's lower attachment to a family physician is built into the generator, as in the real corridor.

Cross region by age group and most cells become unreliable: 30 of 55 must be suppressed (F) and 23 need an E flag. A survey designed for regional estimates cannot answer every regional subgroup question. Report what the design supports, or pool years.

**Try it (10 min).** Estimate fair or poor self-rated health by income quintile, with CIs and flags.

<details><summary>Solution</summary>

```python
"""Day 16 try it: fair or poor self-rated health by income quintile, with flags."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.survey import load, table  # noqa: E402

df, reps = load()
print(table(df, df.wts_m.to_numpy(), reps, "fair_or_poor_health", "income_quintile").round(3).to_string(index=False))
```

```text
 income_quintile   n  estimate    se  ci_low  ci_high    cv flag
               1 495     0.187 0.022   0.145    0.230 0.116     
               2 478     0.127 0.018   0.091    0.163 0.145     
               3 587     0.118 0.016   0.087    0.149 0.134     
               4 607     0.100 0.012   0.075    0.124 0.125     
               5 639     0.101 0.012   0.076    0.125 0.124     
```

18.7% of adults in the lowest income quintile rate their health as fair or poor, against 10.1% in the highest. Every estimate is releasable without a flag (CVs 12–15%). The gradient is the kind of equity result Module 4 returns to.

</details>

---

## 16.4 Truth check: run the survey 300 more times (30 min)

A standard error is a claim about what would happen if the survey were repeated. The truth folder has the sampling frame, so you can repeat it: draw areas and people, simulate nonresponse, weight, estimate, 300 times. The spread of those 300 estimates is the true standard error.

```python
"""Day 16.6 (truth check): run the whole survey again 300 times and see how much the estimate moves.

data/truth/ has the sampling frame: every adult's region, collection area, answers and probability of
responding. Redrawing the survey (10 of 30 areas per region, 45 people per area, nonresponse, weighting)
gives the true sampling distribution of each estimate. The bootstrap SE from ONE survey should match its
spread; the naive SE should not.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.survey import estimate, load, proportion, srs_se  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

frame = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/cchs_frame.csv.gz') ORDER BY person_id").df()
frame["fair_or_poor_health"] = (frame.self_rated_health >= 4).astype(int)
ITEMS = ["diabetes", "regular_provider", "fair_or_poor_health"]
totals = frame.groupby(["province", "age_group", "sex"]).size().rename("N")
areas = {k: v.to_numpy() for k, v in frame.groupby(["region", "area"]).groups.items()}
regions = sorted(frame.region.unique())
rng = np.random.default_rng(2026)


def one_survey():
    idx, base = [], []
    for r in regions:
        for a in rng.choice(30, 10, replace=False):
            people = areas[(r, a)]
            take = rng.choice(people, min(45, len(people)), replace=False)
            idx.append(take)
            base.append(np.full(len(take), 3.0 * len(people) / len(take)))
    s = frame.loc[np.concatenate(idx)].assign(w=np.concatenate(base))
    s["resp"] = rng.random(len(s)) < s.response_probability
    nr = s.groupby(["region", "age_group"]).w.transform("sum") /         s.w.where(s.resp, 0).groupby([s.region, s.age_group]).transform("sum")
    s = s[s.resp].assign(w=lambda d: d.w * nr[d.index])
    ps = s.join(totals, on=["province", "age_group", "sex"])
    s["w"] = s.w * ps.N / s.groupby(["province", "age_group", "sex"]).w.transform("sum")
    return {v: float(np.average(s[v], weights=s.w)) for v in ITEMS}


sims = pd.DataFrame([one_survey() for _ in range(300)])
df, reps = load()
w = df.wts_m.to_numpy()
print(f"{'item':<22}{'population':>11}{'mean of 300':>12}{'true SD':>9}{'boot SE (file)':>15}{'naive SE':>10}")
for v in ITEMS:
    _, se = estimate(proportion(v), df, w, reps)
    print(f"{v:<22}{frame[v].mean():>11.3f}{sims[v].mean():>12.3f}{sims[v].std():>9.4f}{se:>15.4f}"
          f"{srs_se(df, v, w):>10.4f}")
```

```text
item                   population mean of 300  true SD boot SE (file)  naive SE
diabetes                    0.115       0.113   0.0066         0.0072    0.0058
regular_provider            0.684       0.688   0.0135         0.0139    0.0088
fair_or_poor_health         0.145       0.128   0.0070         0.0072    0.0062
```

The bootstrap SE from the one survey you have is within 10% of the true SD for all three items. The naive SE is 35% too small for regular provider. The bootstrap gets the variance right.

The table also shows what weights cannot fix. Across 300 surveys, fair or poor health averages 12.8% against a true 14.5%. People in poor health respond less, *within* every age and income group, and calibration to age, sex and province cannot see that. This is **nonresponse bias**: it doesn't shrink with sample size, and no standard error measures it. CCHS documentation discusses it; your methods section should too.

---

## 16.5 Regression with survey weights (40 min)

Fit the model with the final weight, then refit it with each bootstrap weight; the spread of each coefficient across the 500 fits is its SE. That takes about 15 seconds here.

```python
"""Day 16.5: a weighted logistic regression with bootstrap standard errors."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.api as sm  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.survey import load  # noqa: E402

df, reps = load()
F = "flu_shot_past_year ~ C(age_group) + regular_provider + C(province) + C(income_quintile)"


def fit(weights):
    return smf.glm(F, df, family=sm.families.Binomial(), var_weights=weights / weights.mean()).fit().params


main = fit(df.wts_m.to_numpy())
boot = np.array([fit(reps[:, b]).to_numpy() for b in range(reps.shape[1])])
se_boot = np.sqrt(((boot - main.to_numpy()) ** 2).mean(axis=0))
naive = smf.glm(F, df, family=sm.families.Binomial()).fit()
t = pd.DataFrame({"OR (weighted)": np.exp(main), "SE boot": se_boot,
                  "95% CI": [f"{np.exp(b - 1.96 * s):.2f}-{np.exp(b + 1.96 * s):.2f}" for b, s in zip(main, se_boot)],
                  "OR (unweighted)": np.exp(naive.params), "SE unweighted": naive.bse})
print("Flu shot in the past year: odds ratios")
print(t.drop("Intercept").round(3).to_string())
```

```text
Flu shot in the past year: odds ratios
                         OR (weighted)  SE boot      95% CI  OR (unweighted)  SE unweighted
C(age_group)[T.35-49]            1.527    0.169   1.10-2.13            1.983          0.172
C(age_group)[T.50-64]            3.461    0.162   2.52-4.75            4.063          0.161
C(age_group)[T.65-79]            5.933    0.163   4.31-8.17            7.282          0.163
C(age_group)[T.80+]             11.265    0.208  7.50-16.93           13.673          0.195
C(province)[T.QC]                1.239    0.118   0.98-1.56            1.237          0.090
C(income_quintile)[T.2]          1.215    0.191   0.84-1.77            1.141          0.155
C(income_quintile)[T.3]          1.556    0.190   1.07-2.26            1.222          0.147
C(income_quintile)[T.4]          1.619    0.179   1.14-2.30            1.387          0.146
C(income_quintile)[T.5]          1.833    0.197   1.25-2.69            1.607          0.143
regular_provider                 1.647    0.123   1.29-2.10            1.856          0.107
```

**Check it in R.** The survey package does all of Day 16 with `svrepdesign(type = "bootstrap", ..., mse = TRUE)`:

```r
# Day 16: the same estimates with the survey package and the bootstrap weights.
suppressPackageStartupMessages(library(survey))
df <- read.csv("data/cchs_2024.csv")
bw <- read.csv(gzfile("data/cchs_2024_bootstrap.csv.gz"))
stopifnot(identical(df$resp_id, bw$resp_id))
df <- cbind(df, bw[, -1])
df$fair_or_poor_health <- as.integer(df$self_rated_health >= 4)
des <- svrepdesign(data = df, weights = ~wts_m, repweights = "bsw[0-9]+", type = "bootstrap",
                   combined.weights = TRUE, scale = 1 / 500, rscales = 1, mse = TRUE)
for (v in c("diabetes", "high_blood_pressure", "regular_provider", "flu_shot_past_year", "fair_or_poor_health")) {
  m <- svymean(as.formula(paste0("~", v)), des)
  cat(sprintf("%-22s %.3f  SE %.4f\n", v, coef(m), SE(m)))
}
cat("\nRegular provider by province:\n")
print(svyby(~regular_provider, ~province, des, svymean))
fit <- svyglm(flu_shot_past_year ~ age_group + regular_provider + province + factor(income_quintile),
              design = des, family = quasibinomial())
cat("\nFlu shot: odds ratios (survey-weighted)\n")
print(round(exp(coef(fit))[-1], 3))
```

```text
diabetes               0.105  SE 0.0072
high_blood_pressure    0.251  SE 0.0088
regular_provider       0.683  SE 0.0139
flu_shot_past_year     0.278  SE 0.0110
fair_or_poor_health    0.124  SE 0.0072

Regular provider by province:
   province regular_provider         se
ON       ON        0.7247593 0.01894264
QC       QC        0.6135682 0.01908884

Flu shot: odds ratios (survey-weighted)
          age_group35-49           age_group50-64           age_group65-79 
                   1.527                    3.461                    5.933 
            age_group80+         regular_provider               provinceQC 
                  11.265                    1.647                    1.239 
factor(income_quintile)2 factor(income_quintile)3 factor(income_quintile)4 
                   1.215                    1.556                    1.619 
factor(income_quintile)5 
                   1.833 
```

Python and R agree to every printed digit. Two things change between the weighted and unweighted models:

- **The SEs.** The bootstrap SE for Quebec is 0.118, against 0.090 unweighted. Province, like having a provider, varies between clusters.
- **The age ORs.** Weighted, adults 80+ have 11 times the odds of a flu shot compared with 18–34-year-olds; unweighted, 14 times. When the design or the nonresponse depends on things related to the outcome, the unweighted model estimates something about the sample, not the population. For population-level statements in HTA or policy, use the weights.

---

## 16.6 The right weights, the wrong standard error (15 min)

**Bug of the day.** An analyst weights the estimate correctly, then builds the confidence interval with the textbook formula $\sqrt{p(1-p)/n}$:

```python
"""Day 16 bug of the day: the right weights, the wrong standard error."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.stats.proportion as smp  # noqa: E402

from corridor.survey import estimate, load, proportion  # noqa: E402

df, reps = load()
w = df.wts_m.to_numpy()
qc = (df.province == "QC").to_numpy()
est, se = estimate(proportion("regular_provider", qc), df, w, reps)
lo, hi = smp.proportion_confint(round(est * qc.sum()), qc.sum(), method="normal")   # the bug: n respondents, SRS
print(f"Quebec adults with a regular provider: {est:.3f}")
print(f"  'CI' from the SRS formula with n = {qc.sum():,}:  {lo:.3f} to {hi:.3f}   (width {hi - lo:.3f})")
print(f"  CI from the bootstrap weights:                 {est - 1.96 * se:.3f} to {est + 1.96 * se:.3f}   "
      f"(width {3.92 * se:.3f})")
```

```text
Quebec adults with a regular provider: 0.614
  'CI' from the SRS formula with n = 1,522:  0.589 to 0.638   (width 0.049)
  CI from the bootstrap weights:                 0.576 to 0.651   (width 0.075)
```

The naive interval is two-thirds as wide as the correct one. Section 16.4 showed the bootstrap matches the truth, so the naive interval would miss the true value far more often than 5% of the time. It looks more precise, and a provincial comparison built on it would find "significant" differences that are not there. **If a file comes with bootstrap weights, every SE uses them.**

> **Why it matters at work:** Survey estimates feed HTA models (utilities, prevalence, productivity) and policy briefs. Reviewers and Statistics Canada's research data centres check that variance estimates use the bootstrap weights and that releases follow the CV rules. Results that don't are sent back.
>
> **Where you'll meet this:** CCHS and the Canadian Health Measures Survey in Statistics Canada research data centres · prevalence inputs for budget impact analyses · EQ-5D from surveys (Day 17)

---

## 16.7 Mini-project: survey indicators for the burden-of-illness report (60 min)

Build the survey table for the Module 2 capstone: self-reported diabetes and high blood pressure, by province and age group, with percentages, estimated numbers of adults, 95% CIs and release flags. Suppress F estimates. The table is aggregate, so it goes into `docs/`.

```python
"""Day 16 mini-project: a survey indicator table for the burden-of-illness report.

Self-reported diabetes and high blood pressure, by province and age group: prevalence, estimated number
of adults, 95% CIs and release flags. The table is aggregate and safe to share (docs/).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.survey import estimate, flag, load, proportion, total  # noqa: E402

df, reps = load()
w = df.wts_m.to_numpy()
rows = []
for item in ("diabetes", "high_blood_pressure"):
    for prov in ("ON", "QC"):
        for age in ["All"] + sorted(df.age_group.unique()):
            m = (df.province == prov).to_numpy() & ((df.age_group == age).to_numpy() if age != "All" else True)
            p, se = estimate(proportion(item, m), df, w, reps)
            n_adults, se_n = estimate(total(item, m), df, w, reps)
            f = flag(p, se, int(m.sum()))
            show = not f.startswith("F")
            rows.append({"item": item, "province": prov, "age_group": age, "respondents": int(m.sum()),
                         "percent": round(100 * p, 1) if show else None,
                         "ci_95": f"{100 * (p - 1.96 * se):.1f}-{100 * (p + 1.96 * se):.1f}" if show else "",
                         "adults": int(round(n_adults, -2)) if show else None,
                         "adults_ci_95": f"{round(n_adults - 1.96 * se_n, -2):,.0f}-{round(n_adults + 1.96 * se_n, -2):,.0f}"
                         if show else "", "flag": f})
t = pd.DataFrame(rows).astype({"percent": "Float64", "adults": "Int64"})
os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
t.to_csv(os.path.join(ROOT, "docs", "survey_indicators.csv"), index=False)
print(t[t.item == "diabetes"].to_string(index=False))
print(f"\n{len(t)} rows written to docs/survey_indicators.csv; flags: "
      + ", ".join(f"{k or 'none'} {v}" for k, v in t.flag.value_counts().items()))
```

```text
    item province age_group  respondents  percent     ci_95  adults  adults_ci_95 flag
diabetes       ON       All         1284     11.0  9.0-13.1   17000 13,900-20,200     
diabetes       ON     18-34          271     <NA>              <NA>                  F
diabetes       ON     35-49          316      5.1   2.0-8.2    2000     800-3,200    E
diabetes       ON     50-64          329      7.9  4.2-11.6    3000   1,600-4,400    E
diabetes       ON     65-79          263     23.1 16.5-29.7    6700   4,800-8,600     
diabetes       ON       80+          105     42.0 31.1-52.9    4100   3,000-5,200     
diabetes       QC       All         1522      9.7  8.2-11.3    9200  7,700-10,600     
diabetes       QC     18-34          307     <NA>              <NA>                  F
diabetes       QC     35-49          331      5.4   2.6-8.2    1300     600-1,900    E
diabetes       QC     50-64          398      8.5  5.5-11.5    1900   1,300-2,600    E
diabetes       QC     65-79          343     19.2 15.7-22.7    3400   2,700-4,000     
diabetes       QC       80+          143     31.5 19.4-43.6    1900   1,200-2,600    E

24 rows written to docs/survey_indicators.csv; flags: none 14, E 8, F 2
```

About 17,000 Ontario adults and 9,200 Quebec adults in Corridor Health report diabetes, 11.0% and 9.7%. The young-adult estimates are suppressed and most middle-age ones carry an E flag. Two cautions for the report:

- **Self-report is not diagnosis.** In the generator, 7% of adults with diabetes don't report it and a few without it say they have it. Even a perfect survey measures self-report: across the whole frame it is 11.5%, and this one sample's 10.5% is within 1.5 SE of that. Day 5's administrative case definition answers a different question, and the report should give both.
- **The burden is in the oldest groups**: 42% of Ontario adults 80+ report diabetes. That is where the CKD cohort comes from.

Write one paragraph that a provincial reader can quote, flags included.

### 16.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 16: survey weights, bootstrap variance, release flags, survey indicators"
```

### Day 16 checklist

- [ ] I weight every population estimate with the final weight and get every SE from the bootstrap weights
- [ ] I can explain a design effect and why clustering and unequal weights inflate the variance
- [ ] I apply the CV and minimum-count release rules and flag E and F estimates
- [ ] I fit weighted regressions with replicate-weight SEs, in Python and with R's survey package
- [ ] I can name a bias that weighting does not fix (nonresponse related to the outcome)

## Bloc français (30 min)

**Thème : les données d'enquête.**

> L'Enquête sur la santé dans les collectivités canadiennes fournit un poids final et 500 poids bootstrap pour chaque répondant. Les estimations pondérées représentent la population. Les poids bootstrap permettent de calculer la variance en tenant compte du plan de sondage. Une estimation dont le coefficient de variation dépasse 33,3 % ne doit pas être diffusée.

| Français | English |
|---|---|
| l'enquête | the survey |
| le répondant, la répondante | the respondent |
| le poids d'échantillonnage | the sampling weight |
| les poids bootstrap | bootstrap weights |
| le plan de sondage | the survey design |
| la strate, la grappe | the stratum, the cluster |
| l'effet du plan | the design effect |
| la non-réponse | nonresponse |
| le coefficient de variation (CV) | the coefficient of variation |
| à utiliser avec prudence | use with caution |
| trop peu fiable pour être publié | too unreliable to be published |
| l'auto-évaluation de la santé | self-rated health |

**Exercices**

1. Translate: "Every standard error must use the bootstrap weights."
2. Translate: « La moitié des cellules région par groupe d'âge sont trop peu fiables pour être publiées. »
3. In three French sentences, explain nonresponse bias to a manager.

<details><summary>Réponses</summary>

1. *Chaque erreur-type doit être calculée avec les poids bootstrap.*
2. "Half of the region-by-age-group cells are too unreliable to be published."
3. Example: *Les personnes en mauvaise santé répondent moins souvent à l'enquête. Les poids corrigent l'âge, le sexe et la province, mais pas l'état de santé. L'enquête sous-estime donc la proportion d'adultes en mauvaise santé.*

</details>

---
