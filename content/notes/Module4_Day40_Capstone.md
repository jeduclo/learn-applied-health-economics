# DAY 40 — Capstone: A Policy Brief on Glucose Monitor Coverage

Today you write the deliverable that policy analysts in Ottawa, Toronto and Quebec City write every week: a **two-page brief** that a deputy minister can read in five minutes, backed by a **technical appendix** that an analyst can check in an afternoon. Quebec's ministry asks what Ontario's coverage of continuous glucose monitors (CGM) achieved and what Quebec could expect. The answer combines Module 4's tools: the synthetic control (Day 34), distributional analysis (Day 38), falsification checks and limitations (Day 39), and a transparent projection. As in every capstone, one command builds everything, release checks run before anything leaves, and the generator grades the result. This is the first writing sample of your portfolio.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 40.1 The request |
| 0:20 – 1:00 | 40.2 One function, every output |
| 1:00 – 1:20 | 40.3 Build it |
| 1:20 – 1:35 | Break |
| 1:35 – 2:10 | 40.4 Read the brief |
| 2:10 – 2:35 | 40.5 The technical appendix |
| 2:35 – 2:55 | 40.6 Release checks |
| 2:55 – 3:10 | Break |
| 3:10 – 3:40 | 40.7 Truth check |
| 3:40 – 4:00 | 40.8 Transferring the wrong number |
| 4:00 – 4:25 | 40.9 The SAS version: ITS data prep |
| 4:25 – 4:35 | 40.10 Check it in R |
| 4:35 – 4:50 | 40.11 Module 4 in review |
| 4:50 – 5:00 | 40.12 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 40.1 The request (20 min)

> *From the ministry's policy director:* "Ontario has covered CGMs for adults with type 2 diabetes on insulin since 2024. We are being asked to do the same. What did it achieve, who benefited, what could we expect, and how sure are you? Two pages, plus whatever technical material our analysts need to check it."

The request fixes the brief's structure:

| The director asks | The brief answers with | Built on |
|---|---|---|
| "What did it achieve?" | Synthetic control effect, per year and in visits avoided | Day 34 |
| "Who benefited?" | Effects by income quintile and rurality; change in the concentration index | Day 38 |
| "What could we expect?" | A projection using Ontario's relative effects on Quebec's own rates and population | today |
| "How sure are you?" | Pre-period fit, placebo rank, leave-one-out range, placebo dates, limitations | Days 34, 39 |
| "Two pages" | Key messages first, at most 1,000 words, two figures | today |

A brief is not a short paper. It leads with the answer, uses plain language, puts numbers in context ("about 10%"), says what it does *not* know, and ends with considerations, not a methods discussion. The methods go in the appendix.

---

## 40.2 One function, every output (40 min)

`corridor/brief.py` follows the capstone pattern of Days 10, 20 and 30: a frozen `Config`, one `run()`, CSV tables, figures with no timestamps, two documents filled from templates, and a `MANIFEST.txt`.

```python
@dataclass(frozen=True)
class Config:
    out_dir: str = "capstone/m4_output"
    treated: str = "ON"
    start: str = "2024Q1"
    target: str = "QC"                 # the province the brief advises
    excluded: tuple = ("SK",)          # donors with the same policy
    steady: str = "2026Q1"             # from here the effect has built up
```

The projection is the new piece. It transfers Ontario's **relative** effect in each income quintile, measured once the policy had matured (2026–2027), to Quebec's own rate and population in that quintile:

```python
def projection(d, dist, config, scale=(1.0, 1.0, 1.0)):
    """Visits avoided per year if the target province adopted the policy: Ontario's steady-state relative effect
    in each income quintile, applied to the target's own latest-year rate and population in that quintile.
    scale = (low, central, high) multipliers from the leave-one-out range."""
    last = d.quarter.max()[:4]
    rows = []
    for q in range(1, 6):
        s = d[(d.province == config.target) & (d.income_quintile == q) & d.quarter.str.startswith(last)]
        rate = 1000 * s.glycemic_ed_visits.sum() / s.adults_with_diabetes.sum()           # per 1,000 per quarter
        people = s.groupby("quarter").adults_with_diabetes.sum().mean()
        rel = dist.set_index("stratum").relative_steady[f"income Q{q}"]
        rows.append({"income_quintile": q, "rate_per_1000_per_quarter": rate, "adults_with_diabetes": people,
                     "relative_effect": rel, "visits_avoided_per_year": -rel * rate * people / 1000 * 4})
    t = pd.DataFrame(rows)
    total = t.visits_avoided_per_year.sum()
    return t.round(4), {"central": total * scale[1], "low": total * scale[0], "high": total * scale[2], "year": last}
```

```python
def run(config=Config(), root="."):
    out = os.path.join(root, config.out_dir)
    os.makedirs(out, exist_ok=True)
    w = load_provinces()
    d = load_by_income()
    r, yearly, placebo, loo = main_effect(w, config)
    pit = placebo_in_time(w, config)
    dist, ci = distributional(d, config)
    post, late = w.index >= config.start, w.index >= config.steady
    rel_main = float((r["gap"][late] / r["synthetic"][late]).mean())
    scale = (loo.relative.max() / rel_main if len(loo) else 1.0, 1.0, loo.relative.min() / rel_main if len(loo) else 1.0)
    proj, ptotal = projection(d, dist, config, scale)
    n_on = d[d.province == config.treated].groupby("quarter").adults_with_diabetes.sum()
    total_avoided = float(-(r["gap"][post] * n_on[post] / 1000).sum())
    tables = {"weights": r["weights"].rename("weight").rename_axis("donor").reset_index().round(4),
              "effect_by_year": yearly, "leave_one_out": loo, "placebo_in_time": pit,
              "distributional": dist.round(4), "projection_target": proj,
              "checks": pd.DataFrame([{"pre_rmspe": round(r["pre_rmspe"], 4), "placebo_rank": placebo["rank"],
                                       "placebo_units": placebo["units"], "placebo_p": round(placebo["p"], 4),
                                       "post_pre_ratio": round(placebo["ratio"], 3)}])}
    for name, t in tables.items():
        t.to_csv(os.path.join(out, f"{name}.csv"), index=False)
    _figures(w, r, dist, config, out)
    nums = _numbers(config, r, yearly, placebo, loo, pit, dist, ci, proj, ptotal, total_avoided, rel_main, w)
    for name in ("brief", "appendix"):
        with open(os.path.join(root, "capstone", f"{name}_template.md"), encoding="utf-8") as f:
            text = f.read().format(**nums)
        with open(os.path.join(out, f"{name}.md"), "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    files = sorted(x for x in os.listdir(out) if x != "MANIFEST.txt")
    with open(os.path.join(out, "MANIFEST.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("".join(f"{sha256(os.path.join(out, x))}  {x}\n" for x in files))
    return nums
```

The templates (`capstone/brief_template.md`, `capstone/appendix_template.md`) contain the prose; `_numbers()` supplies every number. `tests/test_day_40.py` checks that every field in both templates has a value.

---

## 40.3 Build it (20 min)

```python
"""Day 40.3: build the Module 4 policy brief and its technical appendix - one command, every output.

    python day40/build_brief.py [--target QC] [--out capstone/m4_output]
"""

import argparse
import os
import shutil
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.brief import Config, run  # noqa: E402
from corridor.db import ROOT  # noqa: E402

parser = argparse.ArgumentParser(description="Build the Module 4 policy brief.")
parser.add_argument("--target", default="QC", help="province the brief advises (default QC)")
parser.add_argument("--out", default="capstone/m4_output", help="output folder, relative to the repository")
args = parser.parse_args()
config = Config(out_dir=args.out, target=args.target)
n = run(config, root=ROOT)
print(f"Brief built for {n['target']}: effect -{n['effect_rel']}%, {n['visits_avoided']} visits avoided in {n['treated']}, "
      f"projection {n['proj_central']} per year; outputs in {config.out_dir}/\n")
print(open(os.path.join(ROOT, config.out_dir, "MANIFEST.txt"), encoding="utf-8").read())
if config.out_dir == "capstone/m4_output":
    for f in ("figure1_effect.png", "figure2_equity.png"):
        shutil.copy(os.path.join(ROOT, config.out_dir, f), os.path.join(ROOT, "figures", f"day40_{f}"))
```

```text
Brief built for Quebec: effect -10%, 9,100 visits avoided in Ontario, projection 1,190 per year; outputs in capstone/m4_output/

f754d53cd85d8131  appendix.md
ea346c6ec4581a68  brief.md
86703f506aaa1f27  checks.csv
cd0aeedc7bb9551a  distributional.csv
0a62b040d6c9fa69  effect_by_year.csv
2911865f506e9dd2  figure1_effect.png
c4843336c9303fb1  figure2_equity.png
d40ea6522f8799e6  leave_one_out.csv
f0dd5d8c54156474  placebo_in_time.csv
0f1b3c64342f2110  projection_target.csv
a5da3b4c16dc547f  weights.csv
```

---

## 40.4 Read the brief (35 min)

```markdown
# Covering continuous glucose monitors: what Ontario's policy achieved, and what Quebec could expect

*Policy brief. Course scenario: the policy, provinces' data and results are simulated for training.*

## Key messages

- Since 2024, Ontario has covered continuous glucose monitors (CGM) for adults with type 2 diabetes on insulin. Emergency department (ED) visits for glycemic emergencies fell by about 10% over 2024–2027 (11% once the policy had matured), compared with what would have happened without it: about 9,100 visits avoided in four years.
- The benefit went mostly to lower-income people: 82% of the visits avoided were in the two lowest income quintiles, and the income gap in glycemic emergencies narrowed by about a quarter.
- If Quebec adopted the same policy, it could expect roughly 1,190 fewer glycemic ED visits a year (range 910 to 1,390).
- The evidence is strong for Ontario's average effect. It is weaker for rural areas, and the cost of the policy has not been assessed.

## The issue

Adults with type 2 diabetes who use insulin risk severe low and high blood sugar, which often ends in the emergency department. CGMs warn users before glucose becomes dangerous. In 2024, Ontario added CGMs to public coverage for these adults. Quebec is considering the same change and asked what Ontario's experience shows.

## What happened in Ontario

Before the policy, Ontario recorded 4.47 ED visits for glycemic emergencies per 1,000 adults with diabetes per quarter. Rates were falling slowly everywhere, so a before-and-after comparison would overstate the effect. Instead, we compared Ontario with a "synthetic Ontario": a weighted combination of other provinces (British Columbia 58%, Nova Scotia 21%, Quebec 11%, Manitoba 9%) that tracked Ontario closely from 2016 to 2023, including through the 2020 pandemic dip.

After the policy, Ontario fell below its synthetic comparison: by 0.26 visits per 1,000 per quarter in 2024, growing to 0.44 by 2027 as people started using CGMs (Figure 1). Over 2024–2027, the rate was 0.41 visits per 1,000 per quarter lower, about 10%.

![Figure 1. Ontario and its synthetic comparison](figure1_effect.png)

## Who benefited

Lower-income adults with diabetes have about twice the rate of glycemic emergencies of higher-income adults, and they gained most: a reduction of about 17% in the lowest income quintile, against 1% in the highest, where many people already had private coverage for CGMs (Figure 2). The Q1-to-Q5 rate ratio fell from 2.12 to 1.78. Rural and urban adults appear to have benefited similarly (11% and 11%), but the rural comparison fits less well, so a smaller rural benefit cannot be ruled out.

![Figure 2. Visits avoided by income quintile](figure2_equity.png)

## What Quebec could expect

Applying Ontario's effect in each income quintile to Quebec's own rates and population in 2027 gives about **1,190 fewer glycemic ED visits per year** once the policy has matured (range 910 to 1,390, depending on which provinces form the comparison). About 81% of the benefit would go to the two lowest income quintiles. This assumes the policy would be implemented similarly, with similar uptake, and that private coverage is distributed across incomes as in Ontario.

## How confident can we be?

- **The average effect is credible.** The comparison matched Ontario closely before the policy; no "effect" appears at fake earlier start dates; and Ontario's change was the largest of 9 provinces tested the same way.
- **The size is somewhat uncertain.** Leaving out one comparison province at a time gives reductions between 9% and 13%. With only nine provinces, formal statistical significance cannot go below p = 0.11.
- **Rural and high-income results are less certain:** the rural comparison fits less well, and high-income effects are small.
- **Costs were not assessed.** The policy's net cost depends on device prices, uptake and the cost of the visits avoided; a budget impact analysis is the next step.

## Considerations for Quebec

1. The health benefit observed in Ontario is meaningful and favours lower-income adults, which aligns with equity goals.
2. Rural uptake should be monitored; starting CGMs requires diabetes education that may be harder to reach outside cities.
3. A budget impact analysis and cost-effectiveness analysis should precede a decision.
4. If adopted, Quebec should collect ED, device and uptake data by income and region from the start, so the policy can be evaluated.

*Technical appendix: methods, data, robustness checks and limitations (appendix.md).*
```

![Figure 1. Ontario and its synthetic comparison](figures/day40_figure1_effect.png)

![Figure 2. Visits avoided by income quintile](figures/day40_figure2_equity.png)

Read it as the director would.

- **The answer comes first.** The four key messages fit on a phone screen: the effect, who benefited, what Quebec could expect, and how strong the evidence is.
- **Numbers carry their context.** "About 10% … about 9,100 visits", never "β = −0.41".
- **The method is one sentence.** "We compared Ontario with a 'synthetic Ontario' …", and the details go to the appendix.
- **Uncertainty is concrete.** The brief gives a range (910 to 1,390), names what is less certain (rural, high income), and names what was not assessed (costs).
- **It ends with considerations, not a verdict.** The decision belongs to the ministry. The brief says what the evidence supports and what must happen before or after a decision.

**Try it (15 min).** Nova Scotia is smaller, more rural and has higher rates. Rebuild the brief with Nova Scotia as the target.

<details><summary>Solution</summary>

```python
"""Day 40 try it: the same brief for Nova Scotia - a smaller, more rural province with higher rates."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.brief import Config, run  # noqa: E402
from corridor.db import ROOT  # noqa: E402

n = run(Config(out_dir="capstone/m4_output_ns", target="NS"), root=ROOT)
print(f"projection for {n['target']}: {n['proj_central']} visits avoided per year (range {n['proj_low']} to {n['proj_high']}), "
      f"{n['proj_q12']}% in the two lowest income quintiles")
print(open(os.path.join(ROOT, "capstone", "m4_output_ns", "brief.md"), encoding="utf-8").read().split("## What")[2][:700])
```

```text
projection for Nova Scotia: 200 visits avoided per year (range 150 to 230), 80% in the two lowest income quintiles
 Nova Scotia could expect

Applying Ontario's effect in each income quintile to Nova Scotia's own rates and population in 2027 gives about **200 fewer glycemic ED visits per year** once the policy has matured (range 150 to 230, depending on which provinces form the comparison). About 80% of the benefit would go to the two lowest income quintiles. This assumes the policy would be implemented similarly, with similar uptake, and that private coverage is distributed across incomes as in Ontario.

## How confident can we be?

- **The average effect is credible.** The comparison matched Ontario closely before the policy; no "effect" appears at fake earlier start dates; and Ontario's change was the
```

Nova Scotia could expect about 200 fewer visits a year, 80% of them in the two lowest income quintiles. The text adapts because every number comes from code. One assumption deserves more weight here than for Quebec. Nova Scotia is 41% rural against Ontario's 14%, and Ontario's rural estimate is the least certain. An analyst adapting the brief would add that sentence by hand.

</details>

---

## 40.5 The technical appendix (25 min)

```markdown
# Technical appendix: covering continuous glucose monitors in Ontario

*Course scenario: data simulated for training.*

## A1. Question and design

Effect of Ontario's CGM coverage (from 2024Q1) on ED visits for glycemic emergencies among adults with diabetes, and its distribution by income and rurality; projection for Quebec. Design: synthetic control (Abadie, Diamond and Hainmueller), donor pool of the other provinces except Saskatchewan, which adopted a similar policy during follow-up. Weights fitted on 2016–2023 quarterly rates only.

## A2. Data

`provincial_diabetes_quarterly.csv`: ED visits for glycemic emergencies and adults with diabetes, 10 provinces, 2016 Q1–2027 Q4. `provincial_diabetes_quarterly_by_income.csv`: the same counts by neighbourhood income quintile (1 = lowest) and rurality. All data are aggregate; no small cells.

## A3. Main results

| Quantity | Value | File |
|---|---|---|
| Donor weights | British Columbia 58%, Nova Scotia 21%, Quebec 11%, Manitoba 9% | weights.csv |
| Pre-period fit (RMSPE, per 1,000 per quarter) | 0.11 | checks.csv |
| Effect 2024–2027 (per 1,000 per quarter) | −0.41 (−10%) | effect_by_year.csv |
| Visits avoided 2024–2027 | 9,100 | effect_by_year.csv |
| Placebo-in-space rank (post/pre RMSPE ratio) | 1 of 9, p = 0.11 | checks.csv |
| Leave-one-out range (relative effect) | −9% to −13% | leave_one_out.csv |
| Placebo start dates 2021 Q1, 2022 Q1 | +0.08, +0.01 | placebo_in_time.csv |
| Concentration index 2026–2027 (with / without policy) | -0.107 / -0.141 | distributional.csv |
| Projection for Quebec, visits avoided per year | 1,190 (910 to 1,390) | projection_target.csv |

## A4. Distributional analysis

A separate synthetic control for each income quintile and for rural and urban adults, with the same stratum in the donor provinces. Steady-state relative effects (2026–2027) are used for the projection. The rural synthetic control fits less well (pre-period RMSPE 0.26), so the rural estimate is less reliable.

## A5. Projection method

For each income quintile q: visits avoided per year = (relative effect in Ontario, quintile q) × (Quebec's 2027 rate in q) × (Quebec's adults with diabetes in q) / 1,000 × 4. Relative, not absolute, effects are transferred, because Quebec's baseline rates differ from Ontario's. The range scales the projection by the leave-one-out range of the overall relative effect.

## A6. Limitations and threats to validity

| Threat | Assessment |
|---|---|
| Other events in Ontario at the same time (history) | Cannot be excluded by the design; no placebo can test the post-period. No other provincial diabetes policy is known to have started in 2024. |
| Interpolation and donor pool | Ontario lies within the donors' range; one donor carries most of the weight, so leave-one-out estimates are reported. |
| Spillovers / contaminated donors | Saskatchewan excluded; other donors assumed unaffected. |
| Inference with few units | Smallest attainable permutation p-value is 0.11; results are presented with ranks and ranges, not significance alone. |
| Neighbourhood income | Area-based income is a proxy for individual income (ecological misclassification attenuates gradients). |
| Transferability to Quebec | Assumes similar uptake, implementation and private coverage by income. |
| Costs | Not assessed; required before a decision. |

## A7. Reproducibility

`python day40/build_brief.py` rebuilds every file in this folder; `python day40/release_checks.py` runs the release checks; `MANIFEST.txt` fingerprints each file.
```

The appendix serves the analyst who must check the brief. It gives the design and why, the data, a results table that points to the file behind every number, the projection method in one formula, the limitations by threat (Day 39's format), and how to rebuild everything. Nothing in the brief should be absent from the appendix, and nothing in the appendix should be needed to understand the brief.

> **Why it matters at work:** briefing notes and policy briefs are the core product of policy analysts in federal departments, provincial ministries, CDA-AMC and INESSS, and of consultants who work for them. Hiring processes often include a timed writing exercise of exactly this kind. A brief with a reproducible appendix is a strong portfolio piece: it shows you can write for decision-makers *and* that your numbers are right.
>
> **Where you'll meet this:** briefing notes to deputy ministers; INESSS and CDA-AMC summaries; consulting deliverables; the writing test in public service hiring

---

## 40.6 Release checks (20 min)

```python
"""Day 40.5: six checks before the brief goes to the ministry."""

import re  # noqa: E402
import shutil  # noqa: E402
import tempfile  # noqa: E402

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.brief import Config, run  # noqa: E402
from corridor.db import ROOT  # noqa: E402

OUT = os.path.join(ROOT, "capstone", "m4_output")
results = []


def check(name, ok, detail):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {name:<56}{detail}")


brief = open(os.path.join(OUT, "brief.md"), encoding="utf-8").read()
appx = open(os.path.join(OUT, "appendix.md"), encoding="utf-8").read()
t = {f[:-4]: pd.read_csv(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith(".csv")}

# 1. filled in, and the headline numbers are the tables' numbers
proj = t["projection_target"].visits_avoided_per_year.sum()
ok = "{" not in brief + appx and f"{round(proj, -1):,.0f}" in brief and f"{-t['effect_by_year'].difference.iloc[0]:.2f}" in brief
check("brief and appendix filled; numbers match the tables", ok, f"projection {proj:,.0f} per year")

# 2. two pages: at most 1,000 words, key messages first
words = len(re.findall(r"\w+", brief))
ok = words <= 1000 and brief.split("##")[1].strip().startswith("Key messages")
check("brief within two pages (<= 1,000 words), key messages first", ok, f"{words} words")

# 3. every figure referenced exists
figs = re.findall(r"\]\(([^)]+\.png)\)", brief + appx)
ok = figs and all(os.path.exists(os.path.join(OUT, f)) for f in figs)
check("every figure referenced exists", ok, f"{len(set(figs))} figures")

# 4. aggregate only: no identifiers, no small counts
cols = {c for d in t.values() for c in d.columns}
small = [v for d in t.values() for c in d.columns if c in ("adults_with_diabetes",) for v in d[c] if 0 < v < 6]
check("no identifiers, no counts below 6", not ({"person_id", "region"} & cols) and not small, f"{len(t)} tables")

# 5. the limitations and the course-scenario label are there
threats = len(re.findall(r"^\| [A-Z].*\| .* \|$", appx.split("## A6")[1].split("## A7")[0], flags=re.M)) - 1
ok = "simulated for training" in brief and "simulated for training" in appx and threats >= 6
check("limitations table and course-scenario label present", ok, f"{threats} threats listed")

# 6. a rebuild from scratch gives identical files
tmp = tempfile.mkdtemp()
os.makedirs(os.path.join(tmp, "capstone"))
for f in ("brief_template.md", "appendix_template.md"):
    shutil.copy(os.path.join(ROOT, "capstone", f), os.path.join(tmp, "capstone"))
run(Config(), root=tmp)
same = open(os.path.join(tmp, "capstone", "m4_output", "MANIFEST.txt")).read() == open(os.path.join(OUT, "MANIFEST.txt")).read()
shutil.rmtree(tmp)
check("rebuild in a fresh folder: identical fingerprints", same, "MANIFEST.txt compared")
print(f"\n{sum(results)}/{len(results)} checks passed")
```

```text
PASS  brief and appendix filled; numbers match the tables     projection 1,190 per year
PASS  brief within two pages (<= 1,000 words), key messages first745 words
PASS  every figure referenced exists                          2 figures
PASS  no identifiers, no counts below 6                       7 tables
PASS  limitations table and course-scenario label present     7 threats listed
PASS  rebuild in a fresh folder: identical fingerprints       MANIFEST.txt compared

6/6 checks passed
```

The six checks, adapted to a brief:

1. Filled-in numbers match the tables.
2. Two pages: at most 1,000 words, with the key messages first.
3. Every figure the text refers to exists.
4. Aggregate data only: no identifiers, no counts below 6.
5. Limitations and the course-scenario label are present.
6. A rebuild from scratch gives identical files.

The word limit is a check because briefs grow: every reviewer adds a caveat. A test that fails at 1,001 words forces a choice about what to cut.

---

## 40.7 Truth check (30 min)

```python
"""Day 40 truth check: the brief's numbers against the generator - including what Quebec would really gain."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import load_by_income, truth_by_income  # noqa: E402

sys.path.insert(0, os.path.join(ROOT, "data"))
import make_data as gen  # noqa: E402

OUT = os.path.join(ROOT, "capstone", "m4_output")
d = load_by_income()
t = truth_by_income().merge(d, on=["province", "quarter", "income_quintile", "rural"])
on = t[(t.province == "ON") & (t.quarter >= "2024")]
eff = (on.rate_per_1000 - on.rate_no_cgm_policy) * on.adults_with_diabetes / 1000
y = pd.read_csv(os.path.join(OUT, "effect_by_year.csv"))
people = d[d.province == "ON"].groupby("quarter").adults_with_diabetes.sum()
gap = y.set_index("year").difference
brief_total = sum(-gap[int(q[:4])] * people[q] / 1000 for q in people.index if q >= "2024")
print(f"Ontario visits avoided 2024-2027: brief {brief_total:,.0f} (rounded to {round(brief_total, -2):,.0f} in the text), "
      f"truth {-eff.sum():,.0f}")
n = on.groupby(on.quarter.str[:4]).apply(
    lambda s: ((s.rate_per_1000 - s.rate_no_cgm_policy) * s.adults_with_diabetes).sum() / s.groupby("quarter").adults_with_diabetes.sum().sum(),
    include_groups=False)
print("difference per 1,000 per quarter by year: " + "   ".join(f"{k}: brief {-v:.2f} / truth {-n[k]:.2f}"
                                                         for k, v in zip(y.year.astype(str), y.difference)))
# Quebec, if it adopted: the generator's rule (mature effect, ramp = 1) applied to Quebec's 2027 counterfactual
q = t[(t.province == "QC") & t.quarter.str.startswith("2027")].copy()
q["h"] = [gen.INCOME_EFFECT[i - 1] * (0.6 if r else 1.0) for i, r in zip(q.income_quintile, q.rural)]
tot = 0.0
for quarter, s in q.groupby("quarter"):
    cf = (s.rate_no_cgm_policy * s.adults_with_diabetes).sum() / s.adults_with_diabetes.sum()
    wsum = (s.adults_with_diabetes * s.rate_no_cgm_policy * s.h).sum() / s.adults_with_diabetes.sum() / cf
    tot += (0.12 * s.h / wsum * s.rate_no_cgm_policy * s.adults_with_diabetes / 1000).sum()
proj = pd.read_csv(os.path.join(OUT, "projection_target.csv")).visits_avoided_per_year.sum()
print(f"\nQuebec, visits avoided per year if it adopted (mature policy): brief {proj:,.0f}, generator {tot:,.0f}")
```

```text
Ontario visits avoided 2024-2027: brief 9,112 (rounded to 9,100 in the text), truth 9,253
difference per 1,000 per quarter by year: 2024: brief 0.26 / truth 0.28   2025: brief 0.48 / truth 0.44   2026: brief 0.45 / truth 0.47   2027: brief 0.44 / truth 0.47

Quebec, visits avoided per year if it adopted (mature policy): brief 1,190, generator 1,308
```

The brief's estimate for Ontario is close: 9,100 visits avoided against a true 9,253, and each year's effect is within 0.04 of the truth.

The projection for Quebec can be checked too. The generator has a rule for how the policy would work in any province: the same effect pattern by income and rurality, applied to that province's own rates. Applied to Quebec, it gives 1,308 visits avoided per year. The brief's 1,190 is 9% low, and inside its stated range (910 to 1,390). The shortfall comes mostly from the two highest income quintiles, where Ontario's effects were estimated at almost zero (the truth is small but not zero, Day 38). A projection inherits every estimate it is built on.

---

## 40.8 Transferring the wrong number (20 min)

**Bug of the day.** The first draft projected Ontario's *absolute* effect onto Quebec:

```python
"""Day 40 bug of the day: projecting Ontario's ABSOLUTE effect onto Quebec."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pandas as pd  # noqa: E402

from corridor.db import ROOT  # noqa: E402
from corridor.evaluation import load_by_income  # noqa: E402

OUT = os.path.join(ROOT, "capstone", "m4_output")
y = pd.read_csv(os.path.join(OUT, "effect_by_year.csv"))
p = pd.read_csv(os.path.join(OUT, "projection_target.csv"))
d = load_by_income()
qc = d[(d.province == "QC") & d.quarter.str.startswith("2027")]
n = qc.groupby("quarter").adults_with_diabetes.sum().mean()
absolute = -y.difference.iloc[-1] * n / 1000 * 4                    # Ontario's 2027 gap x Quebec's population
print(f"Ontario's 2027 effect, {-y.difference.iloc[-1]:.2f} fewer visits per 1,000 per quarter, x {n:,.0f} Quebec adults "
      f"with diabetes x 4 = {absolute:,.0f} visits per year")
print(f"relative effects by income quintile, on Quebec's own rates:          {p.visits_avoided_per_year.sum():,.0f} visits per year")
pre = d[d.quarter < "2024"].groupby("province")[["glycemic_ed_visits", "adults_with_diabetes"]].sum()
r = 1000 * pre.glycemic_ed_visits / pre.adults_with_diabetes
print(f"(2016-2023 rates per 1,000 per quarter: Ontario {r['ON']:.2f}, Quebec {r['QC']:.2f})")
```

```text
Ontario's 2027 effect, 0.44 fewer visits per 1,000 per quarter, x 850,000 Quebec adults with diabetes x 4 = 1,498 visits per year
relative effects by income quintile, on Quebec's own rates:          1,190 visits per year
(2016-2023 rates per 1,000 per quarter: Ontario 4.74, Quebec 3.65)
```

Ontario's 0.44 fewer visits per 1,000 per quarter, applied to Quebec's 850,000 adults with diabetes, gives 1,498 visits per year, 15% above the generator's 1,308. Quebec's baseline rate is lower (3.65 against Ontario's 4.74), so the same *proportional* reduction avoids fewer visits there. Transferring relative effects, by subgroup, to the target's own baseline is the standard approach in HTA (it is how trial results are applied to a jurisdiction's population). It errs by 9% here instead of 15%. The general rule: when transferring an effect, ask which scale is likely to be stable across settings.

---

## 40.9 The SAS version: ITS data prep (25 min)

Many ministries' analytics teams work in SAS. The SAS deliverable prepares the quarterly series for an interrupted time series (Day 31) of Ontario's rate, a complementary design for the appendix: rates, time variables (t, post, quarters since), the pandemic indicator and quarter dummies, then the segmented regression by OLS and with AR(1) errors.

```python
"""Day 40.8: the extract for the SAS ITS data prep - aggregate provincial quarterly counts (no person-level data)."""

import os
import shutil
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import DATA, ROOT  # noqa: E402

os.makedirs(os.path.join(ROOT, "sas_extract"), exist_ok=True)
dst = os.path.join(ROOT, "sas_extract", "provincial_diabetes_quarterly.csv")
shutil.copy(os.path.join(DATA, "provincial_diabetes_quarterly.csv"), dst)
print(f"sas_extract/provincial_diabetes_quarterly.csv: {sum(1 for _ in open(dst)) - 1} rows (aggregate)")
```

```text
sas_extract/provincial_diabetes_quarterly.csv: 480 rows (aggregate)
```

```sas
/* Day 40.8: interrupted time series data prep in SAS - Ontario's quarterly glycemic ED visit rate,
   time variables for a segmented regression, and the regression itself (OLS, then AR(1) errors).
   Upload sas_extract/provincial_diabetes_quarterly.csv to your corridor folder. */
%let path = /home/u00000000/corridor;

data work.prov;
  infile "&path/provincial_diabetes_quarterly.csv" dsd firstobs=2 truncover;
  length province $2 quarter $6;
  input province $ quarter $ adults_with_diabetes glycemic_ed_visits;
  rate = 1000 * glycemic_ed_visits / adults_with_diabetes;
  year = input(substr(quarter, 1, 4), 4.);
  qtr  = input(substr(quarter, 6, 1), 1.);
  t    = (year - 2016) * 4 + qtr - 1;          /* 0 = 2016 Q1 */
  post = (t >= 32);                             /* 2024 Q1 */
  since = max(t - 31, 0) * post;
  covid = (17 <= t <= 20);                      /* 2020 Q2 - 2021 Q1 */
  q2 = (qtr = 2); q3 = (qtr = 3); q4 = (qtr = 4);
run;

data work.its;
  set work.prov;
  where province = "ON";
run;

proc means data=work.its n mean min max maxdec=3;
  class post;
  var rate;
  title "Ontario: quarterly glycemic ED visits per 1,000, before and after CGM coverage";
run;

proc reg data=work.its;
  model rate = t post since covid q2 q3 q4 / dw;
  title "Segmented regression, OLS (with Durbin-Watson)";
run;

proc autoreg data=work.its;
  model rate = t post since covid q2 q3 q4 / nlag=1 method=ml;
  title "Segmented regression with AR(1) errors";
run;
title;
```

`expected_sas.py` does the same prep and the OLS fit in Python, so you know exactly what SAS should print:

```python
"""Day 40.8: what its_prep.sas should print - the same data prep and OLS in Python (AR(1) by GLS: close to,
not identical to, PROC AUTOREG's maximum likelihood)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402
import numpy as np  # noqa: E402
import statsmodels.api as sm  # noqa: E402
import statsmodels.formula.api as smf  # noqa: E402
from statsmodels.stats.stattools import durbin_watson  # noqa: E402

from corridor.db import DATA  # noqa: E402

d = duckdb.sql(f"SELECT * FROM read_csv('{DATA}/provincial_diabetes_quarterly.csv') WHERE province = 'ON'").df()
d["rate"] = 1000 * d.glycemic_ed_visits / d.adults_with_diabetes
d["t"] = (d.quarter.str[:4].astype(int) - 2016) * 4 + d.quarter.str[5].astype(int) - 1
d["post"] = (d.t >= 32).astype(int)
d["since"] = np.maximum(d.t - 31, 0) * d.post
d["covid"] = d.t.between(17, 20).astype(int)
for k in (2, 3, 4):
    d[f"q{k}"] = (d.quarter.str[5].astype(int) == k).astype(int)
print("--- PROC MEANS")
print(d.groupby("post").rate.agg(["count", "mean", "min", "max"]).round(3).to_string())
f = "rate ~ t + post + since + covid + q2 + q3 + q4"
m = smf.ols(f, d).fit()
print("--- PROC REG")
print(m.params.round(4).to_string())
print(f"Durbin-Watson D {durbin_watson(m.resid):.3f}")
g = sm.GLSAR.from_formula(f, d, rho=1).iterative_fit(maxiter=20)
print(f"--- AR(1) (GLS; PROC AUTOREG ML will be close): post {g.params['post']:+.3f}, since {g.params['since']:+.4f}, "
      f"rho {g.model.rho[0]:.2f}")
eff = m.params.post + m.params.since * d[d.post == 1].since.mean()
print(f"OLS average effect over 2024-2027: {eff:+.3f} per 1,000 per quarter (synthetic control: -0.41)")
```

```text
--- PROC MEANS
      count   mean    min    max
post                            
0        32  4.736  3.674  5.523
1        16  3.706  3.219  4.289
--- PROC REG
Intercept    5.4431
t           -0.0296
post        -0.2315
since       -0.0243
covid       -0.9596
q2          -0.1554
q3          -0.2738
q4          -0.0828
Durbin-Watson D 1.909
--- AR(1) (GLS; PROC AUTOREG ML will be close): post -0.235, since -0.0250, rho -0.00
OLS average effect over 2024-2027: -0.438 per 1,000 per quarter (synthetic control: -0.41)
```

The ITS gives an average effect of −0.44 per 1,000 per quarter, close to the synthetic control's −0.41. Here the residuals are not autocorrelated (Durbin–Watson 1.91, ρ ≈ 0), so OLS and AR(1) agree. Two designs with different assumptions agreeing is worth one sentence in the appendix.

---

## 40.10 Check it in R (10 min)

```r
# Day 40: an independent check of the brief's projection and equity numbers in R.
proj <- read.csv("capstone/m4_output/projection_target.csv")
d <- read.csv("data/provincial_diabetes_quarterly_by_income.csv")
qc <- subset(d, province == "QC" & substr(quarter, 1, 4) == "2027")
g <- aggregate(cbind(glycemic_ed_visits, adults_with_diabetes) ~ income_quintile, data = qc, FUN = sum)
g$rate <- 1000 * g$glycemic_ed_visits / g$adults_with_diabetes          # per 1,000 per quarter
g$people <- g$adults_with_diabetes / 4
v <- -proj$relative_effect * g$rate * g$people / 1000 * 4
cat(sprintf("Quebec projection recomputed: %.0f visits per year (brief: %.0f)\n", sum(v), sum(proj$visits_avoided_per_year)))
dist <- read.csv("capstone/m4_output/distributional.csv")
q <- dist[grepl("income", dist$stratum), ]
cat(sprintf("share of Ontario's visits avoided in Q1-Q2: %.0f%%\n", 100 * sum(q$visits_avoided[1:2]) / sum(q$visits_avoided)))
```

```text
Quebec projection recomputed: 1190 visits per year (brief: 1190)
share of Ontario's visits avoided in Q1-Q2: 82%
```

---

## 40.11 Module 4 in review (15 min)

| Day | Design | What went wrong without care |
|---|---|---|
| 31 | Interrupted time series | Before-after comparison had the wrong sign; a coincident shock inflated the effect |
| 32 | Difference-in-differences | Converging trends doubled the estimate; a treated control halved it |
| 33 | Staggered adoption | TWFE understated by 21%, and by 56% without never-treated regions |
| 34 | Synthetic control | Fitting the weights on post-policy data shrank the effect by 44% |
| 35 | Regression discontinuity | The jump at 25 reported as the effect of coverage |
| 36 | Instrumental variables | A strong instrument that violated the exclusion restriction |
| 37 | Program evaluation | Performance indicators read as impact |
| 38 | Equity | Reversed quintile coding flipped the gradient |
| 39 | Falsification | A non-significant placebo read as no bias |
| 40 | Policy brief | An absolute effect transferred to a province with lower rates |

Module 5 turns from "what did it do?" to "is it worth it?": economic evaluation. The visits avoided here, and Module 3's kidney failures avoided, become inputs to cost-effectiveness and budget impact analyses.

### 40.12 Save your work

```text
python -m pytest -q
python day40/release_checks.py
git add .
git commit -m "Day 40: Module 4 capstone - policy brief on CGM coverage"
```

### Day 40 checklist

- [ ] My brief leads with key messages, fits on two pages and ends with considerations
- [ ] Every number in the brief and appendix comes from code and matches the tables
- [ ] My projection transfers relative effects by subgroup to the target's own baseline and states its assumptions
- [ ] My appendix lets an analyst check every number and rebuild every file
- [ ] My release checks cover length, figures, aggregation, limitations and reproducibility

## Bloc français (30 min)

**Thème : la note d'information.**

> Depuis 2024, l'Ontario rembourse les glucomètres en continu aux adultes atteints de diabète de type 2 qui utilisent de l'insuline. Les visites à l'urgence pour une urgence glycémique ont diminué d'environ 10 %, surtout chez les personnes à faible revenu. Si le Québec adoptait la même politique, il pourrait éviter environ 1 200 visites par année. Les coûts de la politique n'ont pas encore été évalués.

| Français | English |
|---|---|
| la note d'information | the briefing note |
| les messages clés | key messages |
| le sous-ministre | the deputy minister |
| le remboursement | reimbursement (coverage) |
| le glucomètre en continu | the continuous glucose monitor |
| la projection | the projection |
| la transférabilité | transferability |
| l'annexe technique | the technical appendix |
| les éléments à considérer | considerations |
| l'analyse d'impact budgétaire | budget impact analysis |
| l'incertitude | uncertainty |
| la fourchette | the range |

**Exercices**

1. Translate: "The benefit went mostly to lower-income adults."
2. Translate: « Une analyse d'impact budgétaire devrait précéder la décision. »
3. Write the brief's key messages in French, in four bullet points.

<details><summary>Réponses</summary>

1. *Le bénéfice est allé surtout aux adultes à faible revenu.*
2. "A budget impact analysis should precede the decision."
3. Example:
   - *En Ontario, le remboursement des glucomètres en continu a réduit d'environ 10 % les visites à l'urgence pour une urgence glycémique, soit environ 9 100 visites en quatre ans.*
   - *82 % des visites évitées l'ont été dans les deux quintiles de revenu les plus bas.*
   - *Le Québec pourrait éviter environ 1 200 visites par année (de 900 à 1 400).*
   - *Les données sont solides pour l'effet moyen, moins pour les régions rurales; les coûts n'ont pas été évalués.*

</details>
