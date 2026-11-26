# Module 3 — Causal Inference for Real-World Evidence

Renavex reached Ontario's formulary in October 2025 and Quebec's in February 2026. A payer now asks the question every HTA agency asks after listing: **does it work as well in routine care as in the trial?** The patients are older and sicker, nobody was randomized, and doctors gave the drug to the people they were most worried about. Module 3 answers the question with the methods RWE teams use: causal diagrams, target trial emulation, propensity scores, doubly robust estimators, and sensitivity analysis. As in every module, the generator knows the true effect, so every estimate is graded.

**The real-world extract.** `python data/make_data.py` now also writes the *Renavex RWE extract*: the 9,805 Corridor Health adults with type 2 diabetes and CKD stage 3a–4 who were alive and not on dialysis on 1 January 2026, followed to 31 December 2028. Earlier files come out byte-identical.

| File | What |
|---|---|
| `rwe_persons.csv` | the extract's people, their usual prescriber, nephrology care, and the date of any Renavex start in 2025 |
| `rwe_labs.csv` | eGFR and urine albumin-to-creatinine ratio (UACR) results, 2024–2028 |
| `rwe_dispensations.csv` | Renavex and new SGLT2 inhibitor dispensings (90-day supplies), 2026–2028 |
| `rwe_events.csv` | kidney failure, hospitalization and death, 2026–2028 |
| `truth/rwe_*.csv` | hidden: each person's true kidney function and its decline, their frailty, and their outcomes under other treatment strategies |

Baseline history (diagnoses, drugs, hospital stays) comes from the 2019–2025 warehouse, joined on `person_id`. In the generator, Renavex multiplies the hazard of kidney failure by 0.75 while it is taken and slows eGFR decline by 40%. Doctors start it more often when eGFR is low, albuminuria is present and a nephrologist is involved, and less often in frail patients.

**What you build in Days 21–23**

| Day | You build | You learn |
|---|---|---|
| 21 | `corridor/dag.py`, `corridor/renavex_dag.py`, `corridor/rwe.py` | DAGs, d-separation, the backdoor criterion; confounders, mediators and colliders; confounding by indication |
| 22 | `corridor/tte.py` (sequential target trials) | The target trial protocol, eligibility and time zero, new users, the g-formula, bootstrapping people |
| 23 | `corridor/exposure.py` (dispensing episodes, person-months) | Immortal time, time-varying exposure, grace periods, risk sets with left truncation |

# DAY 21 — DAGs for Clinical Questions

Before any model, write down what causes what. A directed acyclic graph (DAG) turns clinical knowledge into a precise answer to "what should I adjust for?" and an equally precise warning when no adjustment can work. Today you write a small DAG library, test it on the classic structures, draw the DAG for Renavex and kidney failure, and see confounding by indication in the data: the people who get Renavex are the people most likely to have kidney failure anyway.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 21.1 The question and the extract |
| 0:35 – 1:20 | 21.2 DAGs, d-separation and the backdoor criterion |
| 1:20 – 1:35 | Break |
| 1:35 – 2:05 | 21.3 Confounder, mediator, collider: a simulation |
| 2:05 – 2:45 | 21.4 The DAG for Renavex |
| 2:45 – 3:00 | Break |
| 3:00 – 3:35 | 21.5 Confounding by indication in the data |
| 3:35 – 3:50 | 21.6 A dashboard of rates on and off the drug |
| 3:50 – 4:50 | 21.7 Mini-project: a first adjusted comparison |
| 4:50 – 5:00 | 21.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 21.1 The question and the extract (35 min)

A causal question names a population, two (or more) strategies, an outcome and a time frame:

> *Among adults with type 2 diabetes and CKD (eGFR 20–60) in Ontario and Quebec, does starting Renavex, compared with not starting it, reduce the risk of kidney failure within 24 months?*

Every word matters later. "Starting" means new users (Day 22), "within 24 months" fixes time zero and follow-up (Days 22–23), and "compared with not starting" says the comparator is usual care, not placebo.

Regenerate the data, then load the extract with its baseline history:

```text
python data/make_data.py
```

```python
"""Days 21-30: the Renavex real-world extract (2026-2028) joined to the warehouse (2019-2025).

The extract covers adults with type 2 diabetes and CKD stage 3a-4 alive and not on dialysis on
1 January 2026: lab results (eGFR, urine albumin-to-creatinine ratio), Renavex and new SGLT2 inhibitor
dispensations, and outcomes (kidney failure, hospitalization, death) to 31 December 2028.
Baseline history comes from the 2019-2025 claims in the warehouse.
"""

import os

import numpy as np
import pandas as pd

from corridor.cohort import baseline_sql
from corridor.db import DATA

START, END = "2026-01-01", "2028-12-31"
D = DATA.replace("\\", "/")


def register(con):
    """Views rwe_persons, rwe_labs, rwe_dispensations, rwe_events on a connection."""
    for name, types in (("rwe_persons", ""), ("rwe_labs", ""), ("rwe_dispensations", ""), ("rwe_events", "")):
        con.execute(f"CREATE OR REPLACE TEMP VIEW {name} AS SELECT * FROM read_csv('{D}/{name}.csv')")


BASELINE_SQL = f"""
WITH ix AS (SELECT person_id, DATE '{START}' AS index_date FROM rwe_persons),
egfr AS (
    SELECT person_id, arg_max(value, lab_date) AS egfr, max(lab_date) AS egfr_date
    FROM rwe_labs WHERE test = 'egfr' AND lab_date < DATE '{START}' GROUP BY 1),
uacr AS (
    SELECT person_id, arg_max(value, lab_date) AS uacr
    FROM rwe_labs WHERE test = 'uacr' AND lab_date < DATE '{START}' GROUP BY 1),
first_event AS (
    SELECT person_id,
           min(event_date) FILTER (event = 'kidney_failure') AS kf_date,
           min(event_date) FILTER (event = 'death') AS death_date
    FROM rwe_events GROUP BY 1),
start_rx AS (
    SELECT person_id,
           min(dispense_date) FILTER (drug = 'renavex') AS renavex_date,
           min(dispense_date) FILTER (drug = 'sglt2') AS new_sglt2_date
    FROM rwe_dispensations GROUP BY 1)
SELECT p.person_id, d.province, d.region, d.sex, age_on(d.birth_date, DATE '{START}') AS age, d.income_quintile,
       d.rural::INT AS rural, p.usual_prescriber, p.nephrology_care,
       (p.renavex_start_2025 IS NOT NULL)::INT AS renavex_2025,
       e.egfr, e.egfr_date, u.uacr, (u.uacr >= 30)::INT AS albuminuria,
       b.heart_failure::INT AS heart_failure, b.copd::INT AS copd, b.prior_stays, b.sglt2::INT AS sglt2_2025,
       b.insulin::INT AS insulin, b.physician_visits,
       f.kf_date, f.death_date, s.renavex_date, s.new_sglt2_date
FROM rwe_persons p
JOIN dim_person d USING (person_id)
JOIN ({{baseline}}) b USING (person_id)
LEFT JOIN egfr e USING (person_id)
LEFT JOIN uacr u USING (person_id)
LEFT JOIN first_event f USING (person_id)
LEFT JOIN start_rx s USING (person_id)
ORDER BY p.person_id"""


def baseline(con):
    """One row per person: who they were on 1 January 2026, and what happened later (dates)."""
    register(con)
    con.execute(f"CREATE OR REPLACE TEMP TABLE rwe_index AS SELECT person_id, DATE '{START}' AS index_date FROM rwe_persons")
    df = con.sql(BASELINE_SQL.replace("{baseline}", baseline_sql("rwe_index"))).df()
    for c in ("kf_date", "death_date", "renavex_date", "new_sglt2_date", "egfr_date"):
        df[c] = pd.to_datetime(df[c])
    end = pd.Timestamp(END)
    df["end_date"] = df[["death_date"]].min(axis=1).fillna(end)
    df["t_end"] = (df.end_date - pd.Timestamp(START)).dt.days + 1           # days, day 1 = 1 Jan 2026
    df["died"] = df.death_date.notna().astype(int)
    df["kf"] = df.kf_date.notna().astype(int)
    df["t_kf"] = np.where(df.kf == 1, (df.kf_date - pd.Timestamp(START)).dt.days + 1, df.t_end)
    df["t_renavex"] = (df.renavex_date - pd.Timestamp(START)).dt.days + 1    # NaN if never dispensed
    df["egfr10"] = (45 - df.egfr) / 10                                      # lower eGFR = higher value
    df["age10"] = (df.age - 70) / 10
    df["male"] = (df.sex == "M").astype(int)
    df["qc"] = (df.province == "QC").astype(int)
    return df
```

The baseline is 1 January 2026. Lab values come from the last result before that date, and diagnoses, drugs and hospital stays from the 365 days before it (Day 5's `baseline_sql`). Dates of later events stay as dates, so each day can choose its own time zero.

---

## 21.2 DAGs, d-separation and the backdoor criterion (45 min)

A DAG has an arrow from X to Y when X directly affects Y. Paths between treatment A and outcome Y carry association; only the directed ones (A → … → Y) carry causation. Three building blocks decide whether a path is open:

| Structure | Example | Path open? | If you condition on the middle node |
|---|---|---|---|
| chain A → M → Y | Renavex → eGFR later → kidney failure | open | blocked (you remove part of the effect) |
| fork A ← L → Y | Renavex ← low eGFR → kidney failure | open | blocked (confounding removed) |
| collider A → C ← Y | Renavex → hospitalization ← kidney failure | **blocked** | **opened** (selection bias) |

The **backdoor criterion**: a set Z identifies the effect of A on Y if no variable in Z is a descendant of A, and Z blocks every path from A to Y that starts with an arrow into A. `corridor/dag.py` implements d-separation (via the moral ancestral graph) and searches for minimal adjustment sets:

```python
"""Day 21: directed acyclic graphs (DAGs) - d-separation and the backdoor criterion, in plain Python.

A DAG is a dict: node -> list of its parents. Two nodes are d-separated given Z when every path
between them is blocked: a path is blocked at a non-collider that is in Z, or at a collider that is
not in Z and has no descendant in Z. The test below uses the moral ancestral graph (Lauritzen):
keep X, Y, Z and their ancestors, marry parents of a common child, drop arrows, delete Z, and ask
whether X can still reach Y.
"""

from itertools import combinations


class DAG:
    def __init__(self, parents):
        self.parents = {k: list(v) for k, v in parents.items()}
        for v in list(self.parents.values()):
            for p in v:
                self.parents.setdefault(p, [])
        self.nodes = sorted(self.parents)

    def children(self, node):
        return [c for c, ps in self.parents.items() if node in ps]

    def ancestors(self, nodes):
        out, stack = set(nodes), list(nodes)
        while stack:
            for p in self.parents[stack.pop()]:
                if p not in out:
                    out.add(p)
                    stack.append(p)
        return out

    def descendants(self, node):
        out, stack = set(), [node]
        while stack:
            for c in self.children(stack.pop()):
                if c not in out:
                    out.add(c)
                    stack.append(c)
        return out

    def d_separated(self, x, y, z=()):
        z = set(z)
        keep = self.ancestors({x, y} | z)
        adj = {n: set() for n in keep}
        for child in keep:
            ps = [p for p in self.parents[child] if p in keep]
            for p in ps:
                adj[p].add(child)
                adj[child].add(p)
            for a, b in combinations(ps, 2):          # marry the parents
                adj[a].add(b)
                adj[b].add(a)
        seen, stack = {x}, [x]
        while stack:
            for n in adj[stack.pop()] - z:
                if n == y:
                    return False
                if n not in seen:
                    seen.add(n)
                    stack.append(n)
        return True

    def backdoor_ok(self, treatment, outcome, z):
        """Z satisfies the backdoor criterion: no descendant of the treatment, and Z blocks every path
        from treatment to outcome that starts with an arrow INTO the treatment."""
        z = set(z)
        if z & self.descendants(treatment):
            return False
        cut = DAG({n: [p for p in ps if not (p == treatment)] for n, ps in self.parents.items()})
        return cut.d_separated(treatment, outcome, z)

    def adjustment_sets(self, treatment, outcome, candidates=None, minimal=True):
        """All valid backdoor adjustment sets drawn from `candidates` (default: every other node).
        With minimal=True, only those with no valid proper subset."""
        pool = [n for n in (candidates or self.nodes) if n not in (treatment, outcome)]
        valid = [set(c) for k in range(len(pool) + 1) for c in combinations(pool, k)
                 if self.backdoor_ok(treatment, outcome, c)]
        if minimal:
            valid = [s for s in valid if not any(t < s for t in valid)]
        return [sorted(s) for s in valid]
```

```python
"""Day 21.2: d-separation and adjustment sets on three small graphs."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.dag import DAG  # noqa: E402

graphs = {
    "confounder: A <- L -> Y, A -> Y": (DAG({"A": ["L"], "Y": ["A", "L"]}), ["L"]),
    "mediator: A -> M -> Y, A -> Y": (DAG({"M": ["A"], "Y": ["A", "M"]}), ["M"]),
    "collider: A -> C <- Y, A -> Y": (DAG({"C": ["A", "Y"], "Y": ["A"]}), ["C"]),
    "M-bias: A <- U1 -> C <- U2 -> Y": (DAG({"A": ["U1"], "C": ["U1", "U2"], "Y": ["A", "U2"]}), ["C"]),
}
for name, (g, z) in graphs.items():
    print(f"{name}")
    print(f"   adjust for nothing: {'valid' if g.backdoor_ok('A', 'Y', []) else 'NOT valid'};   "
          f"adjust for {z[0]}: {'valid' if g.backdoor_ok('A', 'Y', z) else 'NOT valid'};   "
          f"minimal sets: {g.adjustment_sets('A', 'Y', [n for n in g.nodes if not n.startswith('U')])}")
```

```text
confounder: A <- L -> Y, A -> Y
   adjust for nothing: NOT valid;   adjust for L: valid;   minimal sets: [['L']]
mediator: A -> M -> Y, A -> Y
   adjust for nothing: valid;   adjust for M: NOT valid;   minimal sets: [[]]
collider: A -> C <- Y, A -> Y
   adjust for nothing: valid;   adjust for C: NOT valid;   minimal sets: [[]]
M-bias: A <- U1 -> C <- U2 -> Y
   adjust for nothing: valid;   adjust for C: NOT valid;   minimal sets: [[]]
```

Adjusting is not always safe. Adjusting for the mediator or the collider breaks a correct analysis. In M-bias, a pre-treatment variable that is merely associated with both treatment and outcome (through two different unmeasured causes) is a collider, and adjusting for it opens a path. "Adjust for everything measured at baseline" is a heuristic, not a rule.

---

## 21.3 Confounder, mediator, collider: a simulation (30 min)

Three worlds, each with a true total effect of 1.0:

```python
def dag_structures(n=50_000, seed=2026):
    """Three small worlds, each with a true effect of A on Y of 1.0:
    confounder (L -> A, L -> Y), mediator (A -> M -> Y plus A -> Y), collider (A -> C <- Y)."""
    rng = np.random.default_rng(seed)
    out = {}
    L = rng.normal(size=n)
    A = 0.8 * L + rng.normal(size=n)
    out["confounder"] = pd.DataFrame({"A": A, "L": L, "Y": 1.0 * A + 1.5 * L + rng.normal(size=n)})
    A = rng.normal(size=n)
    M = 0.6 * A + rng.normal(size=n)
    out["mediator"] = pd.DataFrame({"A": A, "M": M, "Y": 0.4 * A + 1.0 * M + rng.normal(size=n)})  # total 0.4 + 0.6
    A = rng.normal(size=n)
    Y = 1.0 * A + rng.normal(size=n)
    out["collider"] = pd.DataFrame({"A": A, "Y": Y, "C": A + Y + rng.normal(size=n)})
    return out
```

```python
"""Day 21.3: adjust or not? Three simulated worlds where the true total effect of A on Y is 1.0."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import statsmodels.formula.api as smf  # noqa: E402

from corridor.sim import dag_structures  # noqa: E402

for name, d in dag_structures().items():
    other = [c for c in d.columns if c not in ("A", "Y")][0]
    crude = smf.ols("Y ~ A", d).fit().params["A"]
    adj = smf.ols(f"Y ~ A + {other}", d).fit().params["A"]
    print(f"{name:<11} crude {crude:5.2f}   adjusted for {other}: {adj:5.2f}   (truth 1.00)")
```

```text
confounder  crude  1.74   adjusted for L:  1.00   (truth 1.00)
mediator    crude  0.99   adjusted for M:  0.40   (truth 1.00)
collider    crude  1.01   adjusted for C:  0.01   (truth 1.00)
```

The DAG predicts each row: adjusting for the confounder fixes the estimate (1.74 → 1.00), adjusting for the mediator removes the indirect effect (1.00 → 0.40), and adjusting for the collider manufactures a near-zero effect out of a real one.

---

## 21.4 The DAG for Renavex (40 min)

```python
"""Day 21: the working DAG for 'does starting Renavex in routine care prevent kidney failure?'.

Arrows say what causes what in the course's world (the generator); 'frailty' is not measured.
"""

from corridor.dag import DAG

RENAVEX_DAG = DAG({
    "renavex": ["egfr", "albuminuria", "nephrology", "age", "frailty", "prescriber", "sglt2", "province"],
    "sglt2": ["egfr", "albuminuria", "nephrology", "prescriber"],
    "nephrology": ["egfr", "albuminuria"],
    "egfr_later": ["egfr", "albuminuria", "renavex", "sglt2"],
    "kidney_failure": ["egfr_later", "renavex", "sglt2"],
    "death": ["age", "frailty", "heart_failure", "copd", "kidney_failure", "renavex", "egfr_later"],
    "heart_failure": ["age"],
    "hospitalization": ["frailty", "heart_failure", "kidney_failure"],
})
UNMEASURED = {"frailty"}
POSITIONS = {"province": (0, 4), "prescriber": (0, 2.6), "age": (1.2, 5), "frailty": (3.2, 5.3),
             "egfr": (0, 1.2), "albuminuria": (0, 0), "nephrology": (1.4, 0.4), "sglt2": (2.2, 2.4),
             "renavex": (2.4, 3.8), "egfr_later": (4.2, 1.2), "kidney_failure": (5.8, 2.2),
             "death": (6.6, 4.2), "heart_failure": (4.4, 5.0), "copd": (5.6, 5.4), "hospitalization": (7.4, 3.0)}
```

```python
"""Day 21.4: the DAG for Renavex and kidney failure, and what to adjust for."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.renavex_dag import POSITIONS, RENAVEX_DAG, UNMEASURED  # noqa: E402

g = RENAVEX_DAG
measured = [n for n in g.nodes if n not in UNMEASURED]
for outcome in ("kidney_failure", "death"):
    sets = g.adjustment_sets("renavex", outcome, [n for n in measured if n not in ("egfr_later", "hospitalization")])
    print(f"--- renavex -> {outcome}: minimal adjustment sets from MEASURED variables")
    print("   " + ("\n   ".join(", ".join(s) for s in sets) if sets else "none: the unmeasured confounder (frailty) leaves a backdoor path open"))
base = ["egfr", "albuminuria", "sglt2"]
for extra in ([], ["egfr_later"], ["prescriber"], ["age", "nephrology"]):
    z = base + extra
    print(f"kidney failure, adjust for {', '.join(z)}: {'valid' if g.backdoor_ok('renavex', 'kidney_failure', z) else 'NOT valid'}")
print(f"death, adjust for everything measured at baseline: "
      f"{'valid' if g.backdoor_ok('renavex', 'death', ['egfr', 'albuminuria', 'sglt2', 'age', 'heart_failure', 'copd', 'nephrology']) else 'NOT valid (frailty is open)'}")

fig, ax = plt.subplots(figsize=(9.5, 5))
for child, ps in g.parents.items():
    for p in ps:
        (x0, y0), (x1, y1) = POSITIONS[p], POSITIONS[child]
        hot = p == "renavex"
        ax.annotate("", xy=(x1, y1), xytext=(x0, y0), arrowprops=dict(
            arrowstyle="-|>", color="#3ecf8e" if hot else "#9aa6bf", lw=1.6 if hot else 0.9, shrinkA=22, shrinkB=22))
for n, (x, y) in POSITIONS.items():
    fc = "#fde2e2" if n in UNMEASURED else ("#d9f7e9" if n in ("renavex", "kidney_failure") else "#eef2ff")
    ax.text(x, y, n.replace("_", " "), ha="center", va="center", fontsize=9,
            bbox=dict(boxstyle="round,pad=0.35", fc=fc, ec="#555", ls="--" if n in UNMEASURED else "-"))
ax.set(xlim=(-0.8, 8.2), ylim=(-0.6, 6))
ax.axis("off")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day21_renavex_dag.png"), dpi=130)
```

```text
--- renavex -> kidney_failure: minimal adjustment sets from MEASURED variables
   albuminuria, egfr, sglt2
--- renavex -> death: minimal adjustment sets from MEASURED variables
   none: the unmeasured confounder (frailty) leaves a backdoor path open
kidney failure, adjust for egfr, albuminuria, sglt2: valid
kidney failure, adjust for egfr, albuminuria, sglt2, egfr_later: NOT valid
kidney failure, adjust for egfr, albuminuria, sglt2, prescriber: valid
kidney failure, adjust for egfr, albuminuria, sglt2, age, nephrology: valid
death, adjust for everything measured at baseline: NOT valid (frailty is open)
```

![The working DAG for Renavex](figures/day21_renavex_dag.png)

For kidney failure the minimal set is **baseline eGFR, albuminuria and SGLT2 use**. Adding age or nephrology care keeps the set valid. Adding eGFR measured *after* starting (a mediator) does not. For **death**, no set of measured variables works: frailty makes doctors less likely to start Renavex and makes death more likely, and it is not in the data. The DAG tells you this before you fit a model, so the report can say which result is credible and which needs a sensitivity analysis (Day 28).

`sglt2` in the DAG means use *at baseline*. An SGLT2 inhibitor started after Renavex is a consequence of the treatment decision, not a confounder of it.

**Try it (15 min).** Is the usual prescriber a confounder, an instrument, or both? Use the DAG functions.

<details><summary>Solution</summary>

```python
"""Day 21 try it: is the usual prescriber a confounder, an instrument, or both? Ask the DAG."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.dag import DAG  # noqa: E402
from corridor.renavex_dag import RENAVEX_DAG as g  # noqa: E402

print("paths from prescriber to kidney failure that avoid Renavex:",
      not g.d_separated("prescriber", "kidney_failure", ["renavex"]))
print("...once SGLT2 is in the adjustment set:",
      not g.d_separated("prescriber", "kidney_failure", ["renavex", "sglt2", "egfr", "albuminuria"]))
no_sglt = DAG({k: [p for p in v if not (k == "sglt2" and p == "prescriber")] for k, v in g.parents.items()})
print("if prescribers did not also drive SGLT2 use, prescriber is an instrument:",
      no_sglt.d_separated("prescriber", "kidney_failure", ["renavex", "egfr", "albuminuria", "sglt2"]))
print("adjustment set with prescriber instead of SGLT2 valid?",
      g.backdoor_ok("renavex", "kidney_failure", ["egfr", "albuminuria", "prescriber", "nephrology"]))
```

```text
paths from prescriber to kidney failure that avoid Renavex: True
...once SGLT2 is in the adjustment set: False
if prescribers did not also drive SGLT2 use, prescriber is an instrument: True
adjustment set with prescriber instead of SGLT2 valid? False
```

Prescribers who like Renavex also start more SGLT2 inhibitors, and SGLT2 inhibitors protect the kidneys. So the prescriber reaches kidney failure through SGLT2 use: a confounder path, closed by adjusting for SGLT2. Once SGLT2 use is adjusted for, the prescriber affects kidney failure only through Renavex, which is what an **instrument** needs (Day 36). Adjusting for the prescriber cannot replace adjusting for SGLT2, because SGLT2 use also directly confounds Renavex.

</details>

---

## 21.5 Confounding by indication in the data (35 min)

Who starts Renavex in 2026, and who has kidney failure in 2026–2028? Fit both models with the same baseline variables:

```python
"""Day 21.5: confounding by indication - who starts Renavex in 2026, and who has kidney failure?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.rwe import baseline  # noqa: E402

b = baseline(warehouse())
print(f"{len(b):,} people in the extract on 1 January 2026; {b.renavex_2025.sum()} already on Renavex (started 2025)")
d = b[(b.renavex_2025 == 0)].copy()
d["start_2026"] = (d.t_renavex <= 365).astype(int)
X = "egfr10 + albuminuria + nephrology_care + sglt2_2025 + age10 + male + qc + heart_failure + copd + prior_stays"
treat = smf.logit(f"start_2026 ~ {X}", d).fit(disp=0)
out = smf.logit(f"kf ~ {X}", d).fit(disp=0)
t = pd.DataFrame({"OR start Renavex in 2026": np.exp(treat.params), "OR kidney failure 2026-28": np.exp(out.params)}).drop("Intercept")
print(f"\n{d.start_2026.sum():,} of {len(d):,} started Renavex in 2026")
print(t.round(2).to_string())
print("\n(egfr10 = 10 points LOWER eGFR at baseline)")
```

```text
9,805 people in the extract on 1 January 2026; 787 already on Renavex (started 2025)

1,356 of 9,018 started Renavex in 2026
                 OR start Renavex in 2026  OR kidney failure 2026-28
egfr10                               1.92                       4.81
albuminuria                          2.05                       1.13
nephrology_care                      2.01                       0.91
sglt2_2025                           1.28                       0.78
age10                                0.75                       0.97
male                                 1.03                       0.84
qc                                   0.94                       0.84
heart_failure                        0.93                       0.88
copd                                 1.07                       0.64
prior_stays                          1.04                       1.11

(egfr10 = 10 points LOWER eGFR at baseline)
```

Each 10 points of lower eGFR doubles the odds of starting Renavex (OR 1.92) and multiplies the odds of kidney failure by almost five (OR 4.81). Albuminuria and nephrology care push towards treatment too. Doctors are doing their job: they treat the people at highest risk. That is **confounding by indication**, and any comparison that ignores it will make the drug look harmful.

> **Why it matters at work:** Confounding by indication is the first objection a CDA-AMC or INESSS reviewer raises to an observational effectiveness claim. The DAG is how you show you thought about it before seeing the results.
>
> **Where you'll meet this:** every RWE protocol (the "confounders" section), comparative effectiveness for reassessment and reimbursement renewals, pharmacovigilance studies

---

## 21.6 A dashboard of rates on and off the drug (15 min)

**Bug of the day.** A provincial analytics team publishes kidney failure rates for person-time on and off Renavex:

```python
"""Day 21 bug of the day: a dashboard of kidney failure rates on and off Renavex."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.rwe import baseline  # noqa: E402

b = baseline(warehouse())
b = b[b.renavex_2025 == 0]
start = b.t_renavex.where(b.t_renavex < b.t_kf)                   # started before any kidney failure
on_py = ((b.t_kf - start).clip(lower=0).fillna(0)) / 365.25
off_py = (start.fillna(b.t_kf) / 365.25)
kf_on = ((b.kf == 1) & start.notna()).sum()
kf_off = ((b.kf == 1) & start.isna()).sum()
print(f"kidney failure per 100 person-years ON Renavex:  {100 * kf_on / on_py.sum():.2f}  ({kf_on} events, {on_py.sum():,.0f} PY)")
print(f"kidney failure per 100 person-years OFF Renavex: {100 * kf_off / off_py.sum():.2f}  ({kf_off} events, {off_py.sum():,.0f} PY)")
print(f"rate ratio {(kf_on / on_py.sum()) / (kf_off / off_py.sum()):.2f}  <- the dashboard's headline: 'Renavex users fail faster'")
```

```text
kidney failure per 100 person-years ON Renavex:  3.94  (197 events, 5,003 PY)
kidney failure per 100 person-years OFF Renavex: 1.08  (214 events, 19,737 PY)
rate ratio 3.63  <- the dashboard's headline: 'Renavex users fail faster'
```

Kidney failure is 3.6 times as common on Renavex. The person-time is counted correctly, and the conclusion is still wrong: the people on Renavex had much lower eGFR to begin with. A rate on treatment versus off treatment answers "who gets the drug?", not "what does the drug do?".

---

## 21.7 Mini-project: a first adjusted comparison (60 min)

Compare people who started Renavex in the first six months of 2026 with people who had not, counting kidney failure **from 1 July 2026** (a landmark: everyone is alive and kidney failure-free at the start of follow-up, so nobody's treatment status depends on surviving). Adjust with the DAG's set, then with more, then (wrongly) with a mediator:

```python
"""Day 21.6: a first comparison - and the bug of adjusting for a mediator.

Landmark at 1 July 2026: people who started Renavex by then vs those who had not, among people alive,
free of kidney failure and not on Renavex before 2026. Kidney failure is counted from 1 July 2026.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.rwe import D, baseline  # noqa: E402

LAND = 182                                         # day 182 = 1 July 2026
b = baseline(warehouse())
d = b[(b.renavex_2025 == 0) & (b.t_kf > LAND) & (b.t_end > LAND)].copy()
d["early"] = (d.t_renavex <= LAND).fillna(False).astype(int)
d["t"] = d.t_kf - LAND
later = duckdb.sql(f"""SELECT person_id, arg_max(value, lab_date) AS egfr_last FROM read_csv('{D}/rwe_labs.csv')
                       WHERE test = 'egfr' GROUP BY 1""").df()      # the LAST eGFR on record
d = d.merge(later, on="person_id", how="left")
d["egfr_last10"] = (45 - d.egfr_last) / 10
print(f"{len(d):,} people at the landmark; {d.early.sum()} started Renavex in the first six months; "
      f"{d.kf.sum()} kidney failures after the landmark")
for label, x in (("crude", "early"),
                 ("adjusted: baseline eGFR, albuminuria, SGLT2 (the DAG's set)", "early + egfr10 + albuminuria + sglt2_2025"),
                 ("+ age, sex, province, nephrology, HF, COPD, prior stays", "early + egfr10 + albuminuria + sglt2_2025 + age10 + male + qc + nephrology_care + heart_failure + copd + prior_stays"),
                 ("+ the last eGFR on record (a mediator: do not)", "early + egfr10 + albuminuria + sglt2_2025 + egfr_last10")):
    m = PHReg.from_formula(f"t ~ {x}", d, status=d.kf, ties="efron").fit()
    b0, se = m.params[0], m.bse[0]
    print(f"{label:<60} HR {np.exp(b0):.2f} ({np.exp(b0 - 1.96 * se):.2f}-{np.exp(b0 + 1.96 * se):.2f})")
```

```text
8,736 people at the landmark; 684 started Renavex in the first six months; 332 kidney failures after the landmark
crude                                                        HR 3.42 (2.64-4.44)
adjusted: baseline eGFR, albuminuria, SGLT2 (the DAG's set)  HR 0.71 (0.54-0.93)
+ age, sex, province, nephrology, HF, COPD, prior stays      HR 0.70 (0.53-0.92)
+ the last eGFR on record (a mediator: do not)               HR 0.72 (0.55-0.95)
```

The crude hazard ratio is 3.42; the DAG's three variables bring it to 0.71, and the extra variables barely move it. Adjusting for the last eGFR on record, a mediator, changes little *here* (0.72), because the eGFR-slowing effect accumulates slowly over two years. In the simulation of 21.3 it removed 60% of the effect: the rule doesn't depend on whether you notice the damage.

The generator says Renavex multiplies the hazard by 0.75 while taken, and also slows eGFR decline, so 0.71 is in the right place. But a landmark analysis answers a narrow question (starting within six months, effect after six months) and wastes everyone who started later. Day 22 does better.

### 21.8 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 21: DAGs, backdoor criterion, confounding by indication"
```

### Day 21 checklist

- [ ] I write the causal question with population, strategies, outcome and time frame
- [ ] I can find valid adjustment sets with d-separation and explain chains, forks and colliders
- [ ] I never adjust for mediators, colliders or other descendants of the treatment
- [ ] I can show confounding by indication with a treatment model and an outcome model
- [ ] I can say when a DAG shows that no measured adjustment is enough (death and frailty)

## Bloc français (30 min)

**Thème : les graphes causaux.**

> Un graphe orienté acyclique représente les liens de cause à effet entre les variables. Le critère de la porte dérobée indique quelles variables il faut ajuster pour estimer l'effet d'un traitement. Les médecins prescrivent le Renavex aux patients les plus à risque : c'est la confusion par indication. Pour le décès, aucune variable mesurée ne suffit, car la fragilité n'est pas observée.

| Français | English |
|---|---|
| le graphe orienté acyclique | the directed acyclic graph (DAG) |
| le facteur de confusion | the confounder |
| la confusion par indication | confounding by indication |
| le médiateur | the mediator |
| le collisionneur | the collider |
| le critère de la porte dérobée | the backdoor criterion |
| l'ensemble d'ajustement | the adjustment set |
| le biais de sélection | selection bias |
| la variable instrumentale | the instrumental variable |
| la fragilité | frailty |
| les données du monde réel | real-world data |
| l'efficacité en contexte réel | real-world effectiveness |

**Exercices**

1. Translate: "Adjusting for a mediator removes part of the effect we want to estimate."
2. Translate: « Les patients qui reçoivent le Renavex ont une fonction rénale plus faible. »
3. In three French sentences, explain confounding by indication to a pharmacist.

<details><summary>Réponses</summary>

1. *Ajuster pour un médiateur retire une partie de l'effet que l'on veut estimer.*
2. "The patients who receive Renavex have lower kidney function."
3. Example: *Les médecins prescrivent le médicament aux patients dont la maladie est la plus avancée. Ces patients ont plus souvent une insuffisance rénale, avec ou sans traitement. Si l'on compare simplement les utilisateurs aux non-utilisateurs, le médicament semble nuisible alors qu'il est bénéfique.*

</details>

---

# DAY 22 — Target Trial Emulation

The most useful idea in observational research of the last decade: **describe the randomized trial you would run, then emulate it with the data you have.** Eligibility, time zero and the start of treatment are aligned, as they are in a trial; only randomization is replaced by adjustment. Today you write the Renavex target trial protocol, emulate it with twelve monthly "sequential" trials, estimate risks with the g-formula and a person-level bootstrap, and check the result against the generator, which ran every eligible person-trial both ways.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 22.1 The target trial protocol |
| 0:40 – 1:20 | 22.2 Sequential trials: eligibility and time zero every month |
| 1:20 – 1:35 | Break |
| 1:35 – 2:35 | 22.3 The g-formula and the person-level bootstrap |
| 2:35 – 2:50 | Break |
| 2:50 – 3:20 | 22.4 Truth check |
| 3:20 – 3:40 | 22.5 A NULL in the treatment column |
| 3:40 – 4:50 | 22.6 Mini-project: the protocol, written down |
| 4:50 – 5:00 | 22.7 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 22.1 The target trial protocol (40 min)

| Component | Target trial (what you would do) | Why it matters in the emulation |
|---|---|---|
| Eligibility | T2D and CKD, eGFR 20–60 measured in the last year, never treated with Renavex | uses only information available at time zero |
| Strategies | start Renavex now vs do not start now | **new users**: prevalent users have already survived the early months on treatment |
| Assignment | random | replaced by adjustment for the confounders at time zero |
| Time zero | randomization | eligibility met, treatment assigned and follow-up starting **at the same moment** |
| Outcome | kidney failure within 24 months | death first counts as no kidney failure (a competing event) |
| Causal contrast | intention to treat | what happens after the start decision is part of the strategy |
| Analysis | compare risks | g-formula; standard errors that know people repeat |

The three time-related rows (eligibility, assignment, follow-up all starting together) are what most flawed observational studies get wrong, and Day 23 shows the damage.

---

## 22.2 Sequential trials: eligibility and time zero every month (40 min)

Anyone eligible could start Renavex in any month, so emulate one trial per month of 2026. In trial *k*, everyone eligible on the first day of month *k* enters; those with a first dispensing that month are "start", everyone else "do not start". A person can enter several trials as a non-starter and, at most once, as a starter, after which they are no longer eligible.

```python
"""Day 22: target trial emulation with sequential (nested) monthly trials.

Trial k starts on the first day of month k of 2026 (k = 0..11). Eligible: in the extract, alive and free
of kidney failure at the start, never dispensed Renavex before (2025 users are prevalent users and never
eligible), and an eGFR of 20-60 measured in the previous 12 months. Treatment strategy: start Renavex in
month k (a first dispensing that month) vs do not start in month k. Outcome: kidney failure within 24
months of the trial start (death first counts as 'no kidney failure': a competing event). Everyone is
followed for 24 months or to death, so the outcome is observed for every person-trial.
"""

import os

import numpy as np
import pandas as pd

from corridor.m2 import M2
from corridor.rwe import START, D

M3 = os.path.join(os.path.dirname(M2), "m3")
TRIALS = os.path.join(M3, "trials.parquet").replace("\\", "/")
N_TRIALS, FOLLOW_MONTHS = 12, 24

TRIALS_SQL = f"""
WITH k AS (SELECT range AS trial, (DATE '{START}' + to_months(range))::DATE AS t0 FROM range({N_TRIALS})),
b AS (SELECT * FROM rwe_base),
labs AS (SELECT * FROM read_csv('{D}/rwe_labs.csv')),
last_egfr AS (
    SELECT k.trial, l.person_id, arg_max(l.value, l.lab_date) AS egfr, max(l.lab_date) AS egfr_date
    FROM k JOIN labs l ON l.test = 'egfr' AND l.lab_date < k.t0 GROUP BY 1, 2),
last_uacr AS (
    SELECT k.trial, l.person_id, arg_max(l.value, l.lab_date) AS uacr
    FROM k JOIN labs l ON l.test = 'uacr' AND l.lab_date < k.t0 GROUP BY 1, 2)
SELECT k.trial, k.t0, b.person_id,
       coalesce(b.renavex_date >= k.t0 AND b.renavex_date < k.t0 + INTERVAL 1 MONTH, false)::INT AS start,
       (b.renavex_date IS NOT NULL)::INT AS ever_renavex,
       e.egfr, date_diff('day', e.egfr_date, k.t0) AS egfr_age_days, coalesce(u.uacr >= 30, false)::INT AS albuminuria,
       (b.sglt2_2025 = 1 OR coalesce(b.new_sglt2_date < k.t0, false))::INT AS sglt2,
       b.age + k.trial / 12 AS age, b.male, b.qc, b.nephrology_care, b.heart_failure, b.copd, b.prior_stays,
       coalesce(b.kf_date < k.t0 + to_months({FOLLOW_MONTHS}), false)::INT AS kf24,
       coalesce(b.death_date < k.t0 + to_months({FOLLOW_MONTHS}), false)::INT AS death24
FROM k CROSS JOIN b
JOIN last_egfr e ON e.trial = k.trial AND e.person_id = b.person_id
LEFT JOIN last_uacr u ON u.trial = k.trial AND u.person_id = b.person_id
WHERE b.renavex_2025 = 0
  AND coalesce(b.renavex_date >= k.t0, true)
  AND coalesce(b.death_date >= k.t0, true) AND coalesce(b.kf_date >= k.t0, true)
  AND e.egfr_date >= k.t0 - INTERVAL 365 DAY AND e.egfr BETWEEN 20 AND 60
ORDER BY k.trial, b.person_id"""
```

```python
"""Day 22.2: build the sequential trials (m3/trials.parquet) from the real-world extract."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.rwe import baseline  # noqa: E402
from corridor.tte import build, load  # noqa: E402

con = warehouse()
n = build(con, baseline(con))
t = load()
print(f"m3/trials.parquet: {n:,} person-trials, {t.person_id.nunique():,} people")
s = t.groupby("trial").agg(eligible=("person_id", "size"), start=("start", "sum"), kf24=("kf24", "sum")).astype(int)
s.index = s.index.astype(int)
print(s.T.to_string())
print(f"\nstarters: {int(t.start.sum()):,} person-trials; each person starts at most once: "
      f"{t[t.start == 1].person_id.is_unique}")
```

```text
m3/trials.parquet: 88,890 person-trials, 8,660 people
trial       0     1     2     3     4     5     6     7     8     9     10    11
eligible  8092  8013  7904  7746  7603  7463  7325  7192  7074  6942  6817  6719
start       61    58   108   100    87   103    77    92   106    94    74    81
kf24       162   156   158   150   139   118   114   108   112   107   104   102

starters: 1,041 person-trials; each person starts at most once: True
```

88,890 person-trials from 8,660 people, 1,041 of them starts. Twelve trials of about 87 starters each would be too small; pooled, they make one study. People who started Renavex in 2025 never enter (prevalent users), and people with kidney failure, death or no recent eGFR before a trial's start are not eligible for it.

---

## 22.3 The g-formula and the person-level bootstrap (60 min)

Fit an outcome model for kidney failure within 24 months with `start` and the confounders at time zero, then predict every person-trial's risk twice, once with `start = 1` and once with `start = 0`, and average. This is the **g-formula** (standardization): risks for the same people under both strategies. Averaging over everyone gives the effect in all eligible person-trials; over starters, the effect in the people who actually started.

```python
def standardized_risks(t, outcome="kf24", x=COVARIATES):
    """Outcome model (logistic, with start x covariates), then predict everyone's risk with start = 1 and
    with start = 0 and average: the g-formula. Returns (model, risk if start, risk if not, the same among starters)."""
    import statsmodels.formula.api as smf
    m = smf.logit(f"{outcome} ~ start + {x}", t).fit(disp=0, method="newton", maxiter=50)
    r1, r0 = m.predict(t.assign(start=1)), m.predict(t.assign(start=0))
    s = t.start == 1
    return m, float(r1.mean()), float(r0.mean()), float(r1[s].mean()), float(r0[s].mean())


def cluster_bootstrap(t, fn, reps=200, seed=2026):
    """Resample PEOPLE (with all their person-trials), recompute fn(t)."""
    rng = np.random.default_rng(seed)
    groups = t.groupby("person_id").indices
    ids = np.array(list(groups))
    out = []
    for _ in range(reps):
        pick = rng.choice(ids, len(ids))
        out.append(fn(t.iloc[np.concatenate([groups[i] for i in pick])]))
    return pd.DataFrame(out)
```

```python
"""Day 22.3-22.4: the emulated trial - crude and adjusted risks, the g-formula, and a Cox model."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import time  # noqa: E402

import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.tte import COVARIATES, cluster_bootstrap, load, standardized_risks  # noqa: E402

t = load()
crude = t.groupby("start").kf24.mean()
print(f"crude 24-month risk of kidney failure: started {crude[1]:.4f}, did not start {crude[0]:.4f} "
      f"(ratio {crude[1] / crude[0]:.2f})")
print("baseline eGFR, mean: started {:.1f}, did not start {:.1f}".format(*t.groupby("start").egfr.mean()[[1, 0]]))

m, r1, r0, r1s, r0s = standardized_risks(t)
print(f"\nadjusted odds ratio for starting: {np.exp(m.params['start']):.2f}")
print(f"g-formula, all eligible person-trials: risk if start {r1:.4f}, if not {r0:.4f}, "
      f"difference {r1 - r0:+.4f}, ratio {r1 / r0:.2f}")
print(f"g-formula, among those who started:     risk if start {r1s:.4f}, if not {r0s:.4f}, "
      f"difference {r1s - r0s:+.4f}, ratio {r1s / r0s:.2f}")
t0 = time.time()
boot = cluster_bootstrap(t, lambda d: dict(zip(("r1", "r0", "r1s", "r0s"), standardized_risks(d)[1:])), reps=200)
lo, hi = np.quantile(boot.r1 / boot.r0, [0.025, 0.975])
lo_s, hi_s = np.quantile(boot.r1s / boot.r0s, [0.025, 0.975])
print(f"95% CI (200 bootstraps of people): risk ratio, all {lo:.2f}-{hi:.2f}; among starters {lo_s:.2f}-{hi_s:.2f}")

t["t"] = np.where(t.kf24 == 1, 1, 0)   # placeholder for Cox time, replaced below
```

```text
crude 24-month risk of kidney failure: started 0.0403, did not start 0.0169 (ratio 2.38)
baseline eGFR, mean: started 35.4, did not start 44.5

adjusted odds ratio for starting: 0.78
g-formula, all eligible person-trials: risk if start 0.0138, if not 0.0173, difference -0.0035, ratio 0.80
g-formula, among those who started:     risk if start 0.0403, if not 0.0502, difference -0.0099, ratio 0.80
95% CI (200 bootstraps of people): risk ratio, all 0.55-1.01; among starters 0.56-1.01
```

Crude, starters had 2.4 times the risk: their eGFR was 9 points lower. After standardization, starting Renavex lowers the 24-month risk of kidney failure from 5.0% to 4.0% among starters (risk ratio 0.80, 95% CI 0.56 to 1.01). Because each person appears in up to 12 trials, the bootstrap resamples **people**, keeping all their person-trials together; resampling rows would treat 12 copies of one person as 12 independent patients.

The outcome is fully observed (24 months for everyone, death being a competing event), so no censoring adjustment is needed. With loss to follow-up, Day 26's inverse probability of censoring weights would be.

**Check it in R:**

```r
# Day 22: the g-formula for the emulated trial in R, from the same person-trial file.
suppressPackageStartupMessages({ library(DBI); library(duckdb) })
con <- dbConnect(duckdb(shared_home = FALSE))
t <- dbGetQuery(con, "SELECT * FROM read_parquet('m3/trials.parquet')")
dbDisconnect(con, shutdown = TRUE)
t <- transform(t, egfr10 = (45 - egfr) / 10, age10 = (age - 70) / 10)
fit <- glm(kf24 ~ start + egfr10 + albuminuria + sglt2 + age10 + male + qc + nephrology_care + heart_failure + copd +
             prior_stays, family = binomial, data = t)
r1 <- predict(fit, transform(t, start = 1), type = "response")
r0 <- predict(fit, transform(t, start = 0), type = "response")
s <- t$start == 1
cat(sprintf("odds ratio %.2f\nall eligible: %.4f vs %.4f (ratio %.2f)\nstarters:     %.4f vs %.4f (ratio %.2f)\n",
            exp(coef(fit)[["start"]]), mean(r1), mean(r0), mean(r1) / mean(r0), mean(r1[s]), mean(r0[s]),
            mean(r1[s]) / mean(r0[s])))
```

```text
odds ratio 0.78
all eligible: 0.0138 vs 0.0173 (ratio 0.80)
starters:     0.0403 vs 0.0502 (ratio 0.80)
```

---

## 22.4 Truth check (30 min)

For every eligible person-trial, the generator ran the person's next 24 months twice with the same random numbers: once starting Renavex that month, once not (and then usual care). Their average is the true effect of exactly the contrast the emulation targets.

```python
"""Day 22.5 (truth check): the generator ran every eligible person-trial twice - starting Renavex that
month and not starting it - with the same luck. Compare the emulated trial with those true risks."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.tte import load, standardized_risks  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

t = load()
truth = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
t["trial"] = t.trial.astype(int)
both = t.merge(truth, on=["person_id", "trial"])
print(f"person-trials: emulation {len(t):,}, generator {len(truth):,}, in both {len(both):,} "
      f"(the rest sit on the eGFR 20/60 boundary after rounding)")
_, r1, r0, r1s, r0s = standardized_risks(t)
s = both.started == 1
print(f"{'':<28}{'risk if start':>14}{'if not':>9}{'ratio':>7}")
print(f"{'emulation, all eligible':<28}{r1:>14.4f}{r0:>9.4f}{r1 / r0:>7.2f}")
print(f"{'TRUTH, all eligible':<28}{both.kf24_start.mean():>14.4f}{both.kf24_no_start.mean():>9.4f}"
      f"{both.kf24_start.mean() / both.kf24_no_start.mean():>7.2f}")
print(f"{'emulation, starters':<28}{r1s:>14.4f}{r0s:>9.4f}{r1s / r0s:>7.2f}")
print(f"{'TRUTH, starters':<28}{both.kf24_start[s].mean():>14.4f}{both.kf24_no_start[s].mean():>9.4f}"
      f"{both.kf24_start[s].mean() / both.kf24_no_start[s].mean():>7.2f}")
```

```text
person-trials: emulation 88,890, generator 88,766, in both 88,766 (the rest sit on the eGFR 20/60 boundary after rounding)
                             risk if start   if not  ratio
emulation, all eligible             0.0138   0.0173   0.80
TRUTH, all eligible                 0.0126   0.0173   0.73
emulation, starters                 0.0403   0.0502   0.80
TRUTH, starters                     0.0395   0.0510   0.77
```

Among starters, the emulation estimates 4.03% vs 5.02% (risk ratio 0.80); the truth is 3.95% vs 5.10% (0.77). The estimate is within its confidence interval of the truth, and the crude comparison (2.38) was not even on the right side of 1. For all eligible person-trials, the emulation gives 0.80 against a true 0.73: the outcome model has to extrapolate from people who started (low eGFR) to the many low-risk people who rarely do.

**Try it (15 min).** Run the same emulation for death within 24 months and compare with the truth.

<details><summary>Solution</summary>

```python
"""Day 22 try it: the same emulated trial for death within 24 months, against the truth."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.tte import load, standardized_risks  # noqa: E402
from corridor.truth import TRUTH  # noqa: E402

t = load()
_, r1, r0, r1s, r0s = standardized_risks(t, outcome="death24")
truth = duckdb.sql(f"SELECT * FROM read_csv('{TRUTH}/rwe_sequential_truth.csv')").df()
s = truth.started == 1
print(f"emulation, starters: risk of death if start {r1s:.4f}, if not {r0s:.4f}, ratio {r1s / r0s:.2f}")
print(f"TRUTH, starters:     risk of death if start {truth.death24_start[s].mean():.4f}, if not "
      f"{truth.death24_no_start[s].mean():.4f}, ratio {truth.death24_start[s].mean() / truth.death24_no_start[s].mean():.2f}")
```

```text
emulation, starters: risk of death if start 0.0749, if not 0.0779, ratio 0.96
TRUTH, starters:     risk of death if start 0.0770, if not 0.0857, ratio 0.90
```

The emulation finds a 4% reduction in deaths among starters, the truth is 10%. Death has more causes than the model sees, frailty above all, which the DAG (21.4) already said could not be adjusted for with these data. Day 28 puts a number on how strong such a confounder would have to be.

</details>

---

## 22.5 A NULL in the treatment column (20 min)

**Bug of the day.** The first version of the trials query built `start` as `(renavex_date in month k)::INT`. For people never dispensed Renavex, `renavex_date` is NULL, a comparison with NULL is NULL, and so was `start`. The model ran without complaint on the rows it could use:

```python
"""Day 22 bug of the day: a NULL in the treatment column.

The first version of the trials query wrote start as (renavex_date in month k)::INT. For people who
never started Renavex, renavex_date is NULL, so start was NULL too - and the model quietly dropped them.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402

from corridor.tte import load, standardized_risks  # noqa: E402

t = load()
buggy = t.copy()
buggy.loc[buggy.ever_renavex == 0, "start"] = np.nan      # what the NULL did: never-users drop out
m, r1, r0, r1s, r0s = standardized_risks(buggy)
print(f"rows in the data {len(buggy):,}; rows the model used {int(m.nobs):,}")
print(f"with the NULLs:  risk ratio among starters {r1s / r0s:.2f}   <- Renavex 'harms' kidneys")
m, r1, r0, r1s, r0s = standardized_risks(t)
print(f"fixed:           risk ratio among starters {r1s / r0s:.2f}")
```

```text
rows in the data 88,890; rows the model used 28,589
with the NULLs:  risk ratio among starters 1.48   <- Renavex 'harms' kidneys
fixed:           risk ratio among starters 0.80
```

The model silently dropped 60,000 person-trials of people who never started, keeping only future users as controls. Future users are sicker, and the drug looked harmful (risk ratio 1.48). One `coalesce(..., false)` fixes it, and `tests/test_days_21_23.py` now checks that `start` is never NULL. **Compare the rows your model used with the rows in your data**, every time.

> **Why it matters at work:** CDA-AMC's guidance for reporting real-world evidence asks for a clear description of the study design. Agencies, journals and sponsors increasingly expect that description framed as a target trial, with a table like this one in the protocol.
>
> **Where you'll meet this:** RWE protocols and statistical analysis plans; comparative effectiveness for reassessments; sequential trial designs in pharmacoepidemiology

---

## 22.6 Mini-project: the protocol, written down (70 min)

Write the protocol table, with the emulation next to each component and the numbers filled in from the data, to `docs/target_trial_protocol.md`:

```python
"""Day 22 mini-project: the target trial protocol, written next to its emulation (docs/target_trial_protocol.md)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import ROOT  # noqa: E402
from corridor.tte import N_TRIALS, load, standardized_risks  # noqa: E402

t = load()
_, r1, r0, r1s, r0s = standardized_risks(t)
rows = [
    ("Eligibility", "Adults with type 2 diabetes and CKD (eGFR 20-60), not on dialysis, never treated with Renavex",
     f"In the extract, alive and free of kidney failure at the trial start, no Renavex dispensing before (2025 users "
     f"excluded), an eGFR of 20-60 in the previous 12 months: {len(t):,} person-trials, {t.person_id.nunique():,} people"),
    ("Treatment strategies", "Start Renavex now vs do not start now (usual care)",
     f"A first Renavex dispensing in the trial month vs none: {int(t.start.sum()):,} starts"),
    ("Assignment", "Random", "Not random: the outcome model adjusts for eGFR, albuminuria, SGLT2 use, age, sex, "
     "province, nephrology care, heart failure, COPD and prior stays (the DAG's set and more)"),
    ("Time zero", "Randomization", f"The first day of the trial month ({N_TRIALS} monthly trials, January-December 2026)"),
    ("Outcome", "Kidney failure within 24 months", "First kidney failure in the extract within 24 months; death first counts as no kidney failure"),
    ("Follow-up", "From randomization for 24 months", "From the first of the month for 24 months (complete for everyone)"),
    ("Causal contrast", "Intention to treat", "Intention to treat: starting in month k, whatever happened after"),
    ("Analysis", "Compare risks by arm", "Logistic outcome model and standardization (g-formula); people resampled in the bootstrap because they appear in up to 12 trials"),
]
lines = ["# Target trial: Renavex and kidney failure in routine care", "",
         "| Component | Target trial | Emulation in the Corridor Health extract |", "|---|---|---|"]
lines += [f"| {a} | {b} | {c} |" for a, b, c in rows]
lines += ["", f"**Result.** Among people who started, 24-month risk of kidney failure {r1s:.1%} vs {r0s:.1%} had they not "
          f"started (risk ratio {r1s / r0s:.2f}); among all eligible person-trials {r1:.1%} vs {r0:.1%} (ratio {r1 / r0:.2f})."]
os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
with open(os.path.join(ROOT, "docs", "target_trial_protocol.md"), "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(lines) + "\n")
print("\n".join(lines))
```

```text
# Target trial: Renavex and kidney failure in routine care

| Component | Target trial | Emulation in the Corridor Health extract |
|---|---|---|
| Eligibility | Adults with type 2 diabetes and CKD (eGFR 20-60), not on dialysis, never treated with Renavex | In the extract, alive and free of kidney failure at the trial start, no Renavex dispensing before (2025 users excluded), an eGFR of 20-60 in the previous 12 months: 88,890 person-trials, 8,660 people |
| Treatment strategies | Start Renavex now vs do not start now (usual care) | A first Renavex dispensing in the trial month vs none: 1,041 starts |
| Assignment | Random | Not random: the outcome model adjusts for eGFR, albuminuria, SGLT2 use, age, sex, province, nephrology care, heart failure, COPD and prior stays (the DAG's set and more) |
| Time zero | Randomization | The first day of the trial month (12 monthly trials, January-December 2026) |
| Outcome | Kidney failure within 24 months | First kidney failure in the extract within 24 months; death first counts as no kidney failure |
| Follow-up | From randomization for 24 months | From the first of the month for 24 months (complete for everyone) |
| Causal contrast | Intention to treat | Intention to treat: starting in month k, whatever happened after |
| Analysis | Compare risks by arm | Logistic outcome model and standardization (g-formula); people resampled in the bootstrap because they appear in up to 12 trials |

**Result.** Among people who started, 24-month risk of kidney failure 4.0% vs 5.0% had they not started (risk ratio 0.80); among all eligible person-trials 1.4% vs 1.7% (ratio 0.80).
```

This table is the first page of the Module 3 capstone protocol (Day 30). Add a paragraph on the two weakest components: assignment (adjustment replaces randomization, and frailty is unmeasured) and the causal contrast (intention to treat; per-protocol needs Day 26).

### 22.7 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 22: target trial emulation with sequential trials and the g-formula"
```

### Day 22 checklist

- [ ] I can write a target trial protocol and its emulation, component by component
- [ ] My eligibility, treatment assignment and start of follow-up all happen at the same time zero
- [ ] I compare new users, never prevalent users
- [ ] I estimate standardized risks with the g-formula and bootstrap people, not rows
- [ ] I check how many rows my model actually used

## Bloc français (30 min)

**Thème : l'émulation d'un essai cible.**

> Pour estimer l'effet du Renavex avec des données administratives, on décrit d'abord l'essai randomisé que l'on voudrait réaliser. On l'émule ensuite avec les données disponibles. Au temps zéro, les patients doivent être admissibles, la décision de traitement doit être prise et le suivi doit commencer. On compare des nouveaux utilisateurs, jamais des utilisateurs prévalents.

| Français | English |
|---|---|
| l'émulation d'un essai cible | target trial emulation |
| le protocole | the protocol |
| les critères d'admissibilité | eligibility criteria |
| le temps zéro | time zero |
| le nouvel utilisateur | the new user |
| l'utilisateur prévalent | the prevalent user |
| l'analyse en intention de traiter | intention-to-treat analysis |
| l'analyse per protocole | per-protocol analysis |
| la standardisation (formule g) | standardization (the g-formula) |
| le risque à 24 mois | the 24-month risk |
| les essais séquentiels | sequential trials |
| le rééchantillonnage par personne | resampling people (cluster bootstrap) |

**Exercices**

1. Translate: "At time zero, eligibility, treatment and follow-up start together."
2. Translate: « Une valeur manquante dans la colonne de traitement a fait disparaître 60 000 lignes. »
3. In three French sentences, explain why we compare new users.

<details><summary>Réponses</summary>

1. *Au temps zéro, l'admissibilité, le traitement et le suivi commencent ensemble.*
2. "A missing value in the treatment column made 60,000 rows disappear."
3. Example: *Les utilisateurs prévalents ont déjà survécu aux premiers mois de traitement. Ceux qui ont arrêté à cause d'effets indésirables ou qui sont décédés ne sont plus là. Les nouveaux utilisateurs permettent de suivre tout le monde depuis le début du traitement.*

</details>

---

# DAY 23 — Immortal Time and Other Time-Related Biases

The most common error in pharmacoepidemiology is not a wrong model but a wrong clock. Classify people by whether they *ever* used a drug and follow everyone from the same date, and every future user is guaranteed to survive until their first prescription: **immortal time**. Today you produce that bias on purpose (it makes Renavex look miraculous), then fix it with time-varying exposure built from dispensing records, test how much the grace period matters, and line up every Renavex estimate from Days 21–23 against the truth.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 23.1 What immortal time is |
| 0:30 – 1:00 | 23.2 'Ever users' vs 'never users' |
| 1:00 – 1:15 | Break |
| 1:15 – 2:20 | 23.3 Time-varying exposure: person-months |
| 2:20 – 2:35 | Break |
| 2:35 – 3:15 | 23.4 Episodes and the grace period |
| 3:15 – 3:45 | 23.5 Dropping the immortal time is not enough |
| 3:45 – 4:50 | 23.6 Mini-project: one question, every design |
| 4:50 – 5:00 | 23.7 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 23.1 What immortal time is (30 min)

```python
"""Day 23.1: what immortal time looks like - four patients followed from 1 January 2026."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from corridor.db import ROOT  # noqa: E402

people = [("A: starts month 14, alive", 14, 36, False), ("B: starts month 3, dies month 20", 3, 20, True),
          ("C: never starts, dies month 6", None, 6, True), ("D: never starts, alive", None, 36, False)]
fig, ax = plt.subplots(figsize=(8, 2.8))
for i, (label, start, end, died) in enumerate(people):
    y = len(people) - i
    if start is None:
        ax.plot([0, end], [y, y], color="#9aa6bf", lw=6, solid_capstyle="butt")
    else:
        ax.plot([0, start], [y, y], color="#f5a524", lw=6, solid_capstyle="butt")
        ax.plot([start, end], [y, y], color="#3ecf8e", lw=6, solid_capstyle="butt")
    if died:
        ax.plot(end, y, "x", color="#e5484d", ms=10, mew=3)
    ax.text(-0.5, y, label, ha="right", va="center", fontsize=9)
ax.plot([], [], color="#f5a524", lw=6, label="'ever user', not yet treated: immortal time")
ax.plot([], [], color="#3ecf8e", lw=6, label="on Renavex")
ax.plot([], [], color="#9aa6bf", lw=6, label="never user")
ax.set(xlim=(-0.5, 37), ylim=(0.3, 4.8), xlabel="months since 1 January 2026", yticks=[])
ax.legend(loc="upper center", bbox_to_anchor=(0.45, -0.3), ncol=3, fontsize=8, frameon=False)
for s in ("left", "right", "top"):
    ax.spines[s].set_visible(False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day23_immortal_time.png"), dpi=130, bbox_inches="tight")
print("Person B is an 'ever user' and person C a never user. Under 'ever vs never', B's first 3 months count as")
print("treated time in which B could not have died - had B died then, B would have been a never user.")
```

```text
Person B is an 'ever user' and person C a never user. Under 'ever vs never', B's first 3 months count as
treated time in which B could not have died - had B died then, B would have been a never user.
```

![Immortal time](figures/day23_immortal_time.png)

Patient B is an "ever user" from 1 January 2026, but only started in month 3. The first three months (orange) are counted as treated, and B could not have died in them: anyone who died before starting would have been a "never user", like C. Treated person-time gets free survival; untreated person-time gets the early deaths. The bias always favours the drug, and it grows with the delay before treatment starts.

---

## 23.2 'Ever users' vs 'never users' (30 min)

**Bug of the day**, made on purpose:

```python
"""Day 23 bug of the day: 'ever users' vs 'never users', followed from the same date."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.exposure import ADJUST  # noqa: E402
from corridor.rwe import baseline  # noqa: E402

b = baseline(warehouse())
b = b[b.renavex_2025 == 0].copy()
b["ever"] = b.t_renavex.notna().astype(int)
print(f"{len(b):,} people; {b.ever.sum():,} start Renavex at some point in 2026-2028")
print(f"deaths: ever users {b.died[b.ever == 1].mean():.1%}, never users {b.died[b.ever == 0].mean():.1%}")
for outcome, t in (("kf", "t_kf"), ("died", "t_end")):
    for label, x in (("crude", "ever"), ("adjusted", f"ever + {ADJUST}")):
        m = PHReg.from_formula(f"{t} ~ {x}", b, status=b[outcome], ties="efron").fit()
        print(f"{'kidney failure' if outcome == 'kf' else 'death':<15}{label:<10} HR {np.exp(m.params[0]):.2f} "
              f"({np.exp(m.params[0] - 1.96 * m.bse[0]):.2f}-{np.exp(m.params[0] + 1.96 * m.bse[0]):.2f})")
```

```text
9,018 people; 3,299 start Renavex at some point in 2026-2028
deaths: ever users 6.7%, never users 16.4%
kidney failure crude      HR 1.50 (1.23-1.81)
kidney failure adjusted   HR 0.22 (0.18-0.28)
death          crude      HR 0.38 (0.33-0.44)
death          adjusted   HR 0.32 (0.27-0.38)
```

16.4% of never users died against 6.7% of ever users, and the adjusted hazard ratio for death is 0.32: a 68% reduction in mortality, from a drug whose true effect on the death hazard is 11%. For kidney failure, confounding by indication (crude 1.50) and immortal time pull in opposite directions; after adjustment, immortal time wins (0.22). Published studies with this design have reported implausibly large benefits (metformin and cancer is the best-known example) until reanalyses with time-varying exposure made most of the benefit disappear.

---

## 23.3 Time-varying exposure: person-months (65 min)

Split each person's follow-up into months. In each month, exposure is what it was **at the start of the month**: off before the first dispensing, on afterwards. Each month's row enters the risk set at its start and leaves at its end, so nobody is ever counted as treated before they were.

```python
"""Day 23: exposure that changes over time - dispensing episodes and a person-month table.

A dispensing of `days_supply` days covers the person from the dispensing date to date + supply - 1.
Consecutive dispensings join into one episode if the gap is no longer than `grace` days; an episode
ends `grace` days after the last supply runs out.
"""

import os

import numpy as np
import pandas as pd

from corridor.rwe import D, START

M3 = os.path.join(os.path.dirname(D), "m3")


def episodes(disp, grace=30):
    """disp: person_id, dispense_date, days_supply (one drug). Returns person_id, ep_start, ep_end."""
    d = disp.sort_values(["person_id", "dispense_date"]).copy()
    d["dispense_date"] = pd.to_datetime(d["dispense_date"])
    d["cover_end"] = d.dispense_date + pd.to_timedelta(d.days_supply - 1, unit="D")
    prev_end = d.groupby("person_id").cover_end.shift()
    new = prev_end.isna() | ((d.dispense_date - prev_end).dt.days - 1 > grace)
    d["ep"] = new.groupby(d.person_id).cumsum()
    e = d.groupby(["person_id", "ep"]).agg(ep_start=("dispense_date", "min"), ep_end=("cover_end", "max")).reset_index()
    e["ep_end"] = e.ep_end + pd.Timedelta(days=grace)
    return e[["person_id", "ep_start", "ep_end"]]


def person_months(base, eps, labs, months=36):
    """One row per person and month of follow-up from 1 January 2026 (month 0): on_renavex (covered at the
    start of the month), started (any Renavex before the month started, ever after), the latest eGFR before
    the month (lagged), and kidney failure / death in the month."""
    start = pd.Timestamp(START)
    ids = base.person_id.to_numpy()
    pm = pd.DataFrame({"person_id": np.repeat(ids, months), "month": np.tile(np.arange(months), len(ids))})
    pm["m_start"] = start + pd.to_timedelta(pm.month * 30.4375, unit="D")
    pm["m_start"] = pm.m_start.dt.normalize()
    pm["m_end"] = pm.groupby("person_id").m_start.shift(-1).fillna(pd.Timestamp("2029-01-01")) - pd.Timedelta(days=1)
    b = base.set_index("person_id")
    pm = pm.join(b[["kf_date", "death_date", "renavex_date", "egfr10", "albuminuria", "sglt2_2025", "age10", "male",
                    "qc", "nephrology_care", "heart_failure", "copd", "prior_stays"]], on="person_id")
    stop = pm[["kf_date", "death_date"]].min(axis=1)
    pm = pm[stop.isna() | (stop >= pm.m_start)].copy()               # still at risk at the month start
    pm["kf"] = ((pm.kf_date >= pm.m_start) & (pm.kf_date <= pm.m_end)).astype(int)
    pm["death"] = ((pm.death_date >= pm.m_start) & (pm.death_date <= pm.m_end)).astype(int)
    pm["started"] = (pm.renavex_date < pm.m_start).astype(int)
    e = eps.merge(pm[["person_id", "month", "m_start"]], on="person_id")
    on = e[(e.ep_start < e.m_start) & (e.ep_end >= e.m_start)][["person_id", "month"]].drop_duplicates()
    on["on_renavex"] = 1
    pm = pm.merge(on, on=["person_id", "month"], how="left").fillna({"on_renavex": 0})
    lab = labs[labs.test == "egfr"].copy()
    lab["lab_date"] = pd.to_datetime(lab.lab_date).astype("datetime64[ns]")
    pm["m_start"] = pm.m_start.astype("datetime64[ns]")
    pm = pd.merge_asof(pm.sort_values("m_start"), lab.sort_values("lab_date")[["person_id", "lab_date", "value"]],
                       left_on="m_start", right_on="lab_date", by="person_id", allow_exact_matches=False)
    pm["egfr_now10"] = (45 - pm.value) / 10
    return pm.drop(columns=["value", "lab_date"]).sort_values(["person_id", "month"]).reset_index(drop=True)
```

```python
def tv_cox(pm, exposure, outcome, extra=""):
    """Cox model on person-months (entry = month, exit = month + 1), exposure first. Returns HR and 95% CI."""
    from statsmodels.duration.hazard_regression import PHReg
    d = pm.dropna(subset=["egfr_now10"]) if "egfr_now10" in extra else pm
    m = PHReg.from_formula(f"exit ~ {exposure} + {ADJUST}{extra}", d.assign(exit=d.month + 1.0), status=d[outcome],
                           entry=d.month + 0.5, ties="breslow").fit()   # (month, month+1]: see Day 23.3
    b, se = m.params[0], m.bse[0]
    return float(np.exp(b)), float(np.exp(b - 1.96 * se)), float(np.exp(b + 1.96 * se))
```

```python
"""Day 23.2-23.3: exposure that switches on when treatment starts - person-months and a time-varying Cox model."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402
from corridor.exposure import build, tv_cox  # noqa: E402

b, pm, _, _ = build(warehouse())
print(f"{len(pm):,} person-months for {pm.person_id.nunique():,} people (m3/person_months.parquet)")
print(f"{int(pm.kf.sum())} kidney failures, {int(pm.death.sum())} deaths; {pm.on_renavex.mean():.1%} of person-months on Renavex")
rows = [("started (once started, always counted)", "started", ""),
        ("on Renavex (covered by a supply + 30 days)", "on_renavex", ""),
        ("on Renavex, + latest eGFR before the month", "on_renavex", " + egfr_now10")]
for outcome, name in (("kf", "kidney failure"), ("death", "death")):
    print(f"--- {name}")
    for label, e, extra in rows:
        hr, lo, hi = tv_cox(pm, e, outcome, extra)
        print(f"  {label:<46} HR {hr:.2f} ({lo:.2f}-{hi:.2f})")
```

```text
297,617 person-months for 9,018 people (m3/person_months.parquet)
411 kidney failures, 1085 deaths; 18.4% of person-months on Renavex
--- kidney failure
  started (once started, always counted)         HR 0.85 (0.67-1.08)
  on Renavex (covered by a supply + 30 days)     HR 0.82 (0.65-1.03)
  on Renavex, + latest eGFR before the month     HR 0.80 (0.64-1.01)
--- death
  started (once started, always counted)         HR 0.96 (0.80-1.14)
  on Renavex (covered by a supply + 30 days)     HR 0.89 (0.74-1.07)
  on Renavex, + latest eGFR before the month     HR 0.88 (0.74-1.06)
```

Three definitions of exposure:

- **started**: once started, always counted as exposed (like intention to treat): HR 0.85 for kidney failure.
- **on Renavex**: exposed while covered by a dispensing plus a 30-day grace period (as treated): 0.82.
- **on Renavex, adjusted for the latest eGFR before each month**: 0.80 (95% CI 0.64 to 1.01). Renavex is started when eGFR falls, so the most recent eGFR is a time-varying confounder, and this model adjusts for it as it changes.

The generator's hazard ratio while on Renavex is 0.75, inside the interval. Day 26 explains why adjusting for a time-varying confounder that the treatment itself affects (eGFR) can still bias this kind of model, and how marginal structural models avoid it.

**A detail worth a paragraph.** statsmodels' `PHReg` puts a row in the risk set at times ≥ its entry time; survival's `coxph` uses (start, stop]. With entry at the month boundary, statsmodels counted each person twice at the end of every month (the ending row and the next one), and gave 0.76 instead of 0.80. Entry at `month + 0.5` gives the (start, stop] risk set, and the two languages now agree:

```r
# Day 23: the time-varying Cox model in R, with counting-process (start, stop] data.
suppressPackageStartupMessages({ library(DBI); library(duckdb); library(survival) })
con <- dbConnect(duckdb(shared_home = FALSE))
pm <- dbGetQuery(con, "SELECT * FROM read_parquet('m3/person_months.parquet')")
dbDisconnect(con, shutdown = TRUE)
adj <- "egfr10 + albuminuria + sglt2_2025 + age10 + male + qc + nephrology_care + heart_failure + copd + prior_stays"
for (out in c("kf", "death")) {
  f <- coxph(as.formula(paste0("Surv(month, month + 1, ", out, ") ~ on_renavex + ", adj, " + egfr_now10")),
             data = pm, ties = "breslow")
  ci <- exp(confint(f)["on_renavex", ])
  cat(sprintf("%-6s on Renavex, + latest eGFR: HR %.2f (%.2f-%.2f)\n", out, exp(coef(f)[["on_renavex"]]), ci[1], ci[2]))
}
```

```text
kf     on Renavex, + latest eGFR: HR 0.80 (0.64-1.01)
death  on Renavex, + latest eGFR: HR 0.88 (0.74-1.06)
```

---

## 23.4 Episodes and the grace period (40 min)

Dispensing records say when a supply was handed over, not when pills were taken. Join dispensings into **episodes** of continuous use, allowing a **grace period** between the end of one supply and the next (late refills), and after the last one:

```python
def episodes(disp, grace=30):
    """disp: person_id, dispense_date, days_supply (one drug). Returns person_id, ep_start, ep_end."""
    d = disp.sort_values(["person_id", "dispense_date"]).copy()
    d["dispense_date"] = pd.to_datetime(d["dispense_date"])
    d["cover_end"] = d.dispense_date + pd.to_timedelta(d.days_supply - 1, unit="D")
    prev_end = d.groupby("person_id").cover_end.shift()
    new = prev_end.isna() | ((d.dispense_date - prev_end).dt.days - 1 > grace)
    d["ep"] = new.groupby(d.person_id).cumsum()
    e = d.groupby(["person_id", "ep"]).agg(ep_start=("dispense_date", "min"), ep_end=("cover_end", "max")).reset_index()
    e["ep_end"] = e.ep_end + pd.Timedelta(days=grace)
    return e[["person_id", "ep_start", "ep_end"]]
```

```python
"""Day 23.4: how long after the last supply is someone still 'on' the drug? The grace period."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.exposure import episodes, person_months, tv_cox  # noqa: E402
from corridor.rwe import D, baseline  # noqa: E402

b = baseline(warehouse())
b = b[b.renavex_2025 == 0].reset_index(drop=True)
disp = duckdb.sql(f"SELECT * FROM read_csv('{D}/rwe_dispensations.csv') WHERE drug = 'renavex'").df()
labs = duckdb.sql(f"SELECT * FROM read_csv('{D}/rwe_labs.csv')").df()
print(f"{'grace (days)':>12}{'episodes':>10}{'% months on':>13}{'kidney failure HR':>22}{'death HR':>20}")
for grace in (0, 30, 90, 180):
    eps = episodes(disp, grace)
    pm = person_months(b, eps, labs)
    kf = tv_cox(pm, "on_renavex", "kf", " + egfr_now10")
    de = tv_cox(pm, "on_renavex", "death", " + egfr_now10")
    print(f"{grace:>12}{len(eps):>10,}{100 * pm.on_renavex.mean():>12.1f}%"
          f"{kf[0]:>9.2f} ({kf[1]:.2f}-{kf[2]:.2f}){de[0]:>9.2f} ({de[1]:.2f}-{de[2]:.2f})")
```

```text
grace (days)  episodes  % months on     kidney failure HR            death HR
           0    16,825        17.7%     0.75 (0.60-0.95)     0.88 (0.73-1.05)
          30     4,394        18.4%     0.80 (0.64-1.01)     0.88 (0.74-1.06)
          90     4,296        18.7%     0.79 (0.63-0.99)     0.90 (0.75-1.08)
         180     4,202        19.1%     0.77 (0.61-0.97)     0.91 (0.76-1.09)
```

Without a grace period, every refill a few days late breaks the episode, and 4,394 episodes become 16,825. The hazard ratios still range only from 0.75 to 0.80 for kidney failure, because the people who stop for good dominate the off-treatment time. Report a sensitivity analysis like this one; reviewers will ask, and a result that hinged on the grace period would need explaining.

---

## 23.5 Dropping the immortal time is not enough (30 min)

**Try it (20 min).** Follow users only from their first dispensing (dropping their immortal time) and never users from 1 January 2026. Does that fix the ever–never analysis?

<details><summary>Solution</summary>

```python
"""Day 23 try it: drop the immortal time - users followed from their first dispensing, never users from 1 January 2026."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import numpy as np  # noqa: E402
from statsmodels.duration.hazard_regression import PHReg  # noqa: E402

from corridor.db import warehouse  # noqa: E402
from corridor.exposure import ADJUST  # noqa: E402
from corridor.rwe import baseline  # noqa: E402

b = baseline(warehouse())
b = b[b.renavex_2025 == 0].copy()
b["ever"] = b.t_renavex.notna().astype(int)
b["entry"] = np.where(b.ever == 1, b.t_renavex - 0.5, 0.0)       # at risk from the first dispensing day
for outcome, t in (("kf", "t_kf"), ("died", "t_end")):
    d = b[b[t] > b.entry]
    m = PHReg.from_formula(f"{t} ~ ever + {ADJUST}", d, status=d[outcome], entry=d.entry, ties="efron").fit()
    print(f"{'kidney failure' if outcome == 'kf' else 'death':<15} HR {np.exp(m.params[0]):.2f} "
          f"({np.exp(m.params[0] - 1.96 * m.bse[0]):.2f}-{np.exp(m.params[0] + 1.96 * m.bse[0]):.2f})")
```

```text
kidney failure  HR 0.37 (0.30-0.48)
death           HR 0.62 (0.52-0.74)
```

Better than 0.22 and 0.32, still far from the truth (0.37 for kidney failure, 0.62 for death). Users now start the clock at their first dispensing, but never users start on 1 January 2026, and "never user" is still defined by the future: a person counted as a never user had to stay off Renavex until the end of the data, often because they died first. Only designs where everyone's exposure is defined by what has already happened (time-varying exposure, landmarks, sequential trials) remove the bias.

</details>

> **Why it matters at work:** Immortal time bias is one of the first things RWE reviewers check, because it is common and always favours the drug. A study that defines exposure as "ever used during follow-up" will not survive an HTA review.
>
> **Where you'll meet this:** drug safety and effectiveness studies from claims, registries and EHRs; critical appraisal of observational evidence (Module 7)

---

## 23.6 Mini-project: one question, every design (65 min)

Put every Renavex estimate from Days 21–23 in one table, with what it estimates and how it compares with the truth:

```python
"""Day 23 mini-project: one question (does Renavex prevent kidney failure?), every design of Days 21-23.

Estimates are copied from this module's outputs (re-run the scripts to refresh them); the truths come
from the generator: Renavex multiplies the kidney failure hazard by 0.75 while taken (and slows eGFR
decline), and the true 24-month risk ratio for starting in the sequential trials is 0.77 among starters.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

rows = [
    ("dashboard: rate on vs off Renavex (Day 21)", "none", "3.63", "confounded by indication"),
    ("ever vs never, adjusted (Day 23 bug)", "baseline covariates", "0.22", "immortal time"),
    ("ever vs never, immortal time dropped (Day 23 try it)", "baseline covariates", "0.37", "time zero still misaligned"),
    ("landmark at 6 months (Day 21)", "the DAG's set", "0.71", "the effect of starting in the first 6 months"),
    ("sequential trials, g-formula (Day 22)", "covariates at each trial start", "0.80 (risk ratio)", "true risk ratio 0.77"),
    ("time-varying, on Renavex, + latest eGFR (Day 23)", "baseline + time-updated eGFR", "0.80", "true hazard ratio while on: 0.75"),
]
print(pd.DataFrame(rows, columns=["design", "adjusted for", "estimate", "what it answers / truth"]).to_string(index=False))
```

```text
                                              design                   adjusted for          estimate                      what it answers / truth
          dashboard: rate on vs off Renavex (Day 21)                           none              3.63                     confounded by indication
                ever vs never, adjusted (Day 23 bug)            baseline covariates              0.22                                immortal time
ever vs never, immortal time dropped (Day 23 try it)            baseline covariates              0.37                   time zero still misaligned
                       landmark at 6 months (Day 21)                  the DAG's set              0.71 the effect of starting in the first 6 months
               sequential trials, g-formula (Day 22) covariates at each trial start 0.80 (risk ratio)                         true risk ratio 0.77
    time-varying, on Renavex, + latest eGFR (Day 23)   baseline + time-updated eGFR              0.80             true hazard ratio while on: 0.75
```

From the same data, the "effect of Renavex on kidney failure" ranges from a 3.6-fold harm to a 78% benefit. The designs that align time zero (landmark, sequential trials, time-varying exposure) all land between 0.71 and 0.80, near the truth. The others are not small variations; they answer the wrong question. Write the paragraph you would send a payer who has seen the dashboard (21.6) and a published "ever user" study (23.2).

### 23.7 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 23: immortal time, time-varying exposure, grace periods"
```

### Day 23 checklist

- [ ] I can draw immortal time on a timeline and say which way it biases
- [ ] I never define exposure using information from after time zero
- [ ] I build time-varying exposure from dispensings with episodes and a stated grace period
- [ ] I check that my risk sets follow (start, stop] and that Python and R agree
- [ ] I can line up several designs and say which question each answers

## Bloc français (30 min)

**Thème : le temps immortel.**

> Si l'on classe les patients selon qu'ils ont utilisé le médicament à un moment quelconque du suivi, les futurs utilisateurs sont protégés jusqu'à leur première ordonnance. C'est le biais du temps immortel. Il favorise toujours le médicament. Pour l'éviter, l'exposition doit varier dans le temps : un patient n'est considéré comme exposé qu'à partir de sa première délivrance.

| Français | English |
|---|---|
| le biais du temps immortel | immortal time bias |
| l'utilisateur à un moment quelconque | the ever user |
| l'exposition variable dans le temps | time-varying exposure |
| la délivrance (en pharmacie) | the dispensing |
| la durée d'approvisionnement | the days' supply |
| l'épisode de traitement | the treatment episode |
| la période de grâce | the grace period |
| l'analyse par repère temporel | landmark analysis |
| la personne-mois | the person-month |
| l'ensemble à risque | the risk set |
| la troncature à gauche | left truncation |
| l'analyse selon le traitement reçu | as-treated analysis |

**Exercices**

1. Translate: "Ever users cannot die before their first dispensing."
2. Translate: « Avec une période de grâce de 30 jours, on compte 4 394 épisodes de traitement. »
3. In three French sentences, explain how a time-varying exposure avoids immortal time.

<details><summary>Réponses</summary>

1. *Les utilisateurs à un moment quelconque ne peuvent pas mourir avant leur première délivrance.*
2. "With a 30-day grace period, there are 4,394 treatment episodes."
3. Example: *On découpe le suivi de chaque patient en mois. Chaque mois, l'exposition est celle qu'on connaît au début du mois. Le temps avant la première délivrance est donc compté comme non exposé.*

</details>

---
