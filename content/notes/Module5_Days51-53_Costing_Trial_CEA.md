# DAY 51 — Costing I: Perspectives, Micro vs Gross Costing, Ontario Sources

Part A of Module 5 took its costs from the Renavex trial: one regression gave the cost of a year on dialysis ($63,207, Day 43). A Canadian reviewer asks where such a number comes from, and whether it is the cost *to the payer in this province*. Today you cost a year with chronic kidney disease (CKD) and a year on dialysis from Corridor Health's Ontario administrative data. You will find that the claims miss most of what dialysis costs. You then cost the missing part bottom-up, item by item, and join the two without counting anything twice.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 51.1 The perspective decides what counts |
| 0:25 – 0:55 | 51.2 Where Canadian costs come from |
| 0:55 – 1:20 | 51.3 A year with CKD in the claims |
| 1:20 – 1:35 | Break |
| 1:35 – 2:05 | 51.4 Micro-costing a dialysis year |
| 2:05 – 2:40 | 51.5 A complete dialysis year |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 51.6 Truth check |
| 3:20 – 3:40 | 51.7 Counted twice |
| 3:40 – 4:30 | 51.8 Mini-project: the costing table |
| 4:30 – 4:45 | 51.9 Check it in Python |
| 4:45 – 5:00 | 51.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 51.1 The perspective decides what counts (25 min)

Costing has three steps: **identify** the resources the decision changes, **measure** how much of each is used, and **value** each unit. The perspective (Day 47) decides the first step: which resources belong in the analysis at all. For a year on dialysis:

| Resource | Publicly funded health care payer | + social services (Quebec SSSS) | Societal |
|---|---|---|---|
| Hospital stays | yes | yes | yes |
| Physician services (fee-for-service) | yes | yes | yes |
| The dialysis unit: nurses, supplies, machines, space | yes | yes | yes |
| Prescription drugs, the plan's share | yes | yes | yes |
| Prescription drugs, the patient's co-payments | no | no | yes |
| Home support, transport to dialysis | no | yes | yes |
| Patient travel, parking and time | no | no | yes |
| Caregiver time | no | no | yes (Day 52) |
| Lost production | no | no | yes (Day 49) |

Two rules follow from the table. Everything in a column is counted *once*, whoever records it. And a cost that only moves between two parties inside the perspective (a co-payment, from the societal point of view) is not a cost at all. Both rules are broken in today's and tomorrow's bugs.

Measuring and valuing can be done at different levels of detail:

- **Gross costing (top-down):** an average cost for a whole episode, such as a hospital stay valued by its case-mix weight. It is cheap to apply and comparable across hospitals, but it hides what was actually done.
- **Micro-costing (bottom-up):** every resource counted and valued separately, such as nurse-hours, dialyzers and lab tests. It is precise and shows what drives the cost, but it is expensive and often comes from one centre.

Most Canadian evaluations mix the two. Hospital stays are gross-costed. Physician services are close to micro-costed, because each claim is one billed service at its fee. Anything no database records is micro-costed by hand.

---

## 51.2 Where Canadian costs come from (30 min)

The sources an Ontario analyst reaches for:

- **CIHI's cost of a standard hospital stay (CSHS).** CIHI also calls it the cost per weighted case (CPWC). It is the average cost of a hypothetical stay with a resource intensity weight (RIW) of 1. A stay's gross cost is its RIW times the CSHS. Physicians' pay is excluded from it, because physicians bill separately (Day 7). This is why adding OHIP claims to RIW × CSHS does not double count.
- **CIHI's Patient Cost Estimator.** Average costs by case-mix group (CMG), age group and province. For seven jurisdictions it also estimates the cost of physician services during the stay, as a separate component.
- **Ontario case costing (OCCI and its successors).** Patient-level costs reported by participating hospitals. They feed hospital funding and costing algorithms in research, but Ontario does not release the data publicly.
- **The OHIP Schedule of Benefits and the Ontario Drug Benefit (ODB) Formulary.** Fees per service and listed drug prices (Days 1–2).
- **Published micro-costing studies.** These cover what no database records. Dialysis is the classic case. In Ontario, Regional Renal Programs in hospitals deliver dialysis, funded through Ontario Health (Renal Network) as per-patient "bundles" by modality. Nephrologists bill fee-for-service on top. So the claims see the nephrologist's fee and the hospital stays, but not the dialysis unit itself.

Real micro-costings of hemodialysis vary widely with setting. An Edmonton study (Wong et al., *CJKHD* 2014) costed in-centre nocturnal against conventional hemodialysis session by session. A Manitoba study (2013 dollars) found a median of about $99,900 per patient-year in remote satellite units. The course's numbers below are course values, but they have the same structure.

> **Why it matters at work:** "Where did this unit cost come from, and for what year?" is the first question in every CDA-AMC and INESSS review of a cost table. An analyst at Ontario Health, ICES or a consultancy spends much of a costing project finding the right source for each item, and the rest checking that no item appears in two sources.
>
> **Where you'll meet this:** CIHI's Patient Cost Estimator and CSHS indicator; ICES person-level costing algorithms; the Ontario Schedule of Benefits; CDA-AMC's guidance on costing for economic evaluations

---

## 51.3 A year with CKD in the claims (25 min)

The warehouse (Days 4–7) already has a cost for every person-year: hospital stays (RIW × CSHS), physician claims and drug claims, in 2025 dollars. Classify person-years by what the claims show, and export only averages, never person-level rows.

```python
"""Day 51: what a year with CKD, and a year on dialysis, costs in the administrative data (2025 $).

Person-years 2022-2024, observed all year and alive at the end of it, grouped by what the claims show:
  dialysis  dialysis supervision claims (CH103 / Q0103) this year and last year (a full year on dialysis)
  ckd       a CKD diagnosis (ICD-9 585 on a physician claim, N18 on a hospital stay), no dialysis claims
  other     everyone else
Hospital stays are gross-costed (RIW x cost of a standard hospital stay); physician claims and drugs are
the amounts paid. Only aggregates leave the warehouse: docs/m5_admin_costs.csv.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import duckdb  # noqa: E402

con = duckdb.connect("warehouse/corridor.duckdb", read_only=True)
sql = """
WITH dial AS (SELECT DISTINCT person_id, service_year AS year FROM fct_physician_claims
              WHERE fee_code IN ('CH103', 'Q0103')),
     sup AS (SELECT person_id, service_year AS year, sum(paid_amount) AS supervision FROM fct_physician_claims
             WHERE fee_code IN ('CH103', 'Q0103') GROUP BY ALL),
     ckd AS (SELECT DISTINCT person_id, service_year AS year FROM fct_physician_claims WHERE dx_code = '585'
             UNION SELECT DISTINCT person_id, discharge_year FROM fct_hospital_stays
             WHERE mrdx LIKE 'N18%' OR dx2 LIKE 'N18%' OR dx3 LIKE 'N18%' OR dx4 LIKE 'N18%'),
     py AS (
       SELECT c.*, c.total_2025 / nullif(c.total, 0) AS to_2025, coalesce(s.supervision, 0) AS supervision,
              CASE WHEN d.person_id IS NOT NULL AND d0.person_id IS NOT NULL THEN 'dialysis'
                   WHEN d.person_id IS NULL AND k.person_id IS NOT NULL THEN 'ckd' ELSE 'other' END AS state
       FROM fct_person_year_costs c
       LEFT JOIN dial d ON d.person_id = c.person_id AND d.year = c.year
       LEFT JOIN dial d0 ON d0.person_id = c.person_id AND d0.year = c.year - 1
       LEFT JOIN ckd k ON k.person_id = c.person_id AND k.year = c.year
       LEFT JOIN sup s ON s.person_id = c.person_id AND s.year = c.year
       WHERE c.year BETWEEN 2022 AND 2024 AND c.days_observed >= 365 AND NOT c.died
         AND NOT (d.person_id IS NOT NULL AND d0.person_id IS NULL))      -- drop first (partial) dialysis years
SELECT province, state, count(*) AS person_years,
       round(avg(hospital * coalesce(to_2025, 1)), 0) AS hospital,
       round(avg(supervision * coalesce(to_2025, 1)), 0) AS dialysis_supervision,
       round(avg((physician - supervision) * coalesce(to_2025, 1)), 0) AS other_physician,
       round(avg(drug * coalesce(to_2025, 1)), 0) AS drug,
       round(avg(total_2025), 0) AS total
FROM py GROUP BY province, state ORDER BY province, CASE state WHEN 'other' THEN 1 WHEN 'ckd' THEN 2 ELSE 3 END
"""
t = con.sql(sql).df()
money = ["hospital", "dialysis_supervision", "other_physician", "drug", "total"]
t[money] = t[money].astype(int)
assert (t.person_years > 5).all()          # no small cells leave the warehouse
os.makedirs("docs", exist_ok=True)
t.to_csv("docs/m5_admin_costs.csv", index=False)
print(t.to_string(index=False))
```

```text
province    state  person_years  hospital  dialysis_supervision  other_physician  drug  total
      ON    other        431436       820                     0              176    42   1038
      ON      ckd         19374      3395                     0              511   550   4456
      ON dialysis           488      5640                 15071              404   407  21523
      QC    other        263628       777                     0              166    37    980
      QC      ckd         11805      3294                     0              503   446   4244
      QC dialysis           278      5487                 14256              417   506  20666
```

A year with CKD costs about four times a year without it ($4,456 vs $1,038 in Ontario), mostly through hospital stays. A dialysis year costs $21,523 in the claims, and 70% of that is the nephrologist's supervision fee, about three sessions a week at $95.

$21,523 is far below the trial's $63,207 for the extra cost of a dialysis year. Either the trial is wrong, or the claims are missing something.

---

## 51.4 Micro-costing a dialysis year (30 min)

```r
# ---------------------------------------------------------------- costing (Days 51-52)
# Micro-costing: units used per year x unit cost, item by item (data/dialysis_microcosting.csv).
microcost <- function(province = "ON", mc = read.csv("data/dialysis_microcosting.csv")) {
  mc$unit_cost <- mc[[paste0("unit_cost_", tolower(province))]]
  mc$annual <- mc$units_per_year * mc$unit_cost
  mc[, c("item", "unit", "units_per_year", "unit_cost", "annual", "in_claims")]
}
```

```r
# Day 51.4: a micro-costing of one year of in-centre hemodialysis in Ontario. Every resource is counted
# (units per year) and valued (unit cost), then summed. Course values, three sessions a week.
source("r/econ.R")
mc <- microcost("ON")
cat(sprintf("%-52s%8s%8s%10s%10s\n", "item", "unit", "units", "unit $", "per year"))
for (i in seq_len(nrow(mc))) cat(sprintf("%-52s%8s%8d%10s%10s\n", mc$item[i], mc$unit[i], mc$units_per_year[i],
                                         dollars(mc$unit_cost[i]), dollars(mc$annual[i])))
cat(sprintf("%-78s%10s\n", "total, one year on dialysis", dollars(sum(mc$annual))))
cat(sprintf("\nper session: %s; share that is staff time: %.0f%%\n", dollars(sum(mc$annual) / 156),
            100 * mc$annual[1] / sum(mc$annual)))
cat(sprintf("share the physician claims can see: %.0f%%\n", 100 * sum(mc$annual[mc$in_claims == 1]) / sum(mc$annual)))
```

```text
item                                                    unit   units    unit $  per year
nursing and technician time (1 nurse : 3 patients)   session     156       105    16,380
dialyzer, lines, needles and concentrate             session     156        62     9,672
water treatment, machine and space (8-year life)     session     156        70    10,920
nephrologist supervision (CH103 / Q0103)             session     156        95    14,820
ESA, iron and vitamin D given in the unit               year       1     4,200     4,200
monthly bloodwork                                      month      12        35       420
vascular access care                                    year       1     1,500     1,500
total, one year on dialysis                                                       57,912

per session: 371; share that is staff time: 28%
share the physician claims can see: 26%
```

Nursing time is the largest item. The claims can see only a quarter of the micro-costed year: the supervision fee. The other three-quarters (staff, supplies, machines and space, unit-administered drugs, bloodwork, access care) are paid from the renal program's budget, and no claim records them.

---

## 51.5 A complete dialysis year (35 min)

Join the two sources. Take what the claims record, then add the micro-costed items the claims cannot see. Do *not* add the supervision fee again.

```r
# A complete year on dialysis: what the claims show, plus the micro-costed items the claims cannot see
# (outpatient dialysis is funded through the renal program's budget, not billed). Items that are in the
# claims (in_claims = 1) are not added again.
complete_dialysis_year <- function(province = "ON", admin = read.csv("docs/m5_admin_costs.csv")) {
  a <- admin[admin$province == province, ]
  mc <- microcost(province)
  claims <- a$total[a$state == "dialysis"]
  unseen <- sum(mc$annual[mc$in_claims == 0])
  c(claims = claims, unseen = unseen, total = claims + unseen, ckd = a$total[a$state == "ckd"],
    increment = claims + unseen - a$total[a$state == "ckd"])
}
```

```r
# Day 51.5: a complete year on dialysis, Ontario, 2025 $. The administrative data (gross-costed stays,
# fee-for-service claims, drug claims) plus the micro-costed items that no claim records, compared with
# the trial's regression estimate (Day 43).
source("r/econ.R")
options(width = 120)
suppressPackageStartupMessages(library(ggplot2))
admin <- read.csv("docs/m5_admin_costs.csv")
print(admin[admin$province == "ON", ], row.names = FALSE)
y <- complete_dialysis_year("ON")
k <- read.csv("docs/m5_state_costs.csv"); k <- setNames(k$annual_cost, k$item)
cat(sprintf("\n%-52s%10s\n", "Ontario, per person-year (2025 $)", ""))
cat(sprintf("%-52s%10s\n", "dialysis year, administrative data", dollars(y[["claims"]])))
cat(sprintf("%-52s%10s\n", "+ micro-costed items no claim records", dollars(y[["unseen"]])))
cat(sprintf("%-52s%10s\n", "= complete dialysis year", dollars(y[["total"]])))
cat(sprintf("%-52s%10s\n", "CKD year, administrative data", dollars(y[["ckd"]])))
cat(sprintf("%-52s%10s\n", "extra cost of a dialysis year", dollars(y[["increment"]])))
cat(sprintf("%-52s%10s\n", "trial regression (Day 43): dialysis coefficient", dollars(k[["dialysis"]])))
cat(sprintf("%-52s%10s\n", "administrative data alone: extra cost", dollars(y[["claims"]] - y[["ckd"]])))

mc <- microcost("ON")
a <- admin[admin$province == "ON" & admin$state == "dialysis", ]
bars <- rbind(
  data.frame(source = "administrative data", part = c("hospital stays (RIW x CSHS)", "nephrologist supervision", "other physician", "drugs"),
             cost = c(a$hospital, a$dialysis_supervision, a$other_physician, a$drug)),
  data.frame(source = "micro-costing", part = ifelse(mc$in_claims == 1, "nephrologist supervision", "dialysis unit (not in claims)"),
             cost = mc$annual))
bars$part <- factor(bars$part, levels = c("dialysis unit (not in claims)", "hospital stays (RIW x CSHS)", "nephrologist supervision",
                                          "other physician", "drugs"))
g <- ggplot(bars, aes(source, cost, fill = part)) + geom_col(width = 0.6) +
  scale_y_continuous(labels = function(x) paste0("$", format(x, big.mark = ",", scientific = FALSE))) +
  labs(x = NULL, y = "per year on dialysis, Ontario (2025 $)", fill = NULL,
       title = "The claims see the nephrologist, not the dialysis unit") + theme_minimal(base_size = 12)
ggsave("figures/day51_dialysis_year.png", g, width = 8.5, height = 5, dpi = 110)
```

```text
 province    state person_years hospital dialysis_supervision other_physician drug total
       ON    other       431436      820                    0             176   42  1038
       ON      ckd        19374     3395                    0             511  550  4456
       ON dialysis          488     5640                15071             404  407 21523

Ontario, per person-year (2025 $)                             
dialysis year, administrative data                      21,523
+ micro-costed items no claim records                   43,092
= complete dialysis year                                64,615
CKD year, administrative data                            4,456
extra cost of a dialysis year                           60,159
trial regression (Day 43): dialysis coefficient         63,207
administrative data alone: extra cost                   17,067
```

![Two bars: the administrative data's dialysis year, and the micro-costing's, coloured by component](figures/day51_dialysis_year.png)

A complete Ontario dialysis year costs $64,615, and $60,159 more than a CKD year. That agrees with the trial's regression ($63,207) within 5%. The administrative data alone would have said $17,067. A model using that number would understate the savings from every dialysis year Renavex avoids by more than two-thirds.

**Try it (15 min).** In a self-care unit, trained patients run their own sessions with one nurse for ten patients instead of three, and need half the space. Suppose those are the only changes. How much does a dialysis year cost?

<details><summary>Solution</summary>

```r
# Day 51 Try it: suppose a self-care unit, where trained patients run their own sessions with one nurse
# for ten patients instead of three, and the unit needs half the space per patient. (Assumptions for the
# exercise, not data.) How much of a dialysis year does that save?
source("r/econ.R")
mc <- microcost("ON")
self <- mc
self$unit_cost[grepl("^nursing", self$item)] <- self$unit_cost[grepl("^nursing", self$item)] * 3 / 10
self$unit_cost[grepl("^water", self$item)] <- self$unit_cost[grepl("^water", self$item)] / 2
self$annual <- self$units_per_year * self$unit_cost
cat(sprintf("in-centre, full care: %s\nself-care unit:       %s\nsaving per patient-year: %s (%.0f%%)\n",
            dollars(sum(mc$annual)), dollars(sum(self$annual)), dollars(sum(mc$annual) - sum(self$annual)),
            100 * (1 - sum(self$annual) / sum(mc$annual))))
```

```text
in-centre, full care: 57,912
self-care unit:       40,986
saving per patient-year: 16,926 (29%)
```

Staffing drives the saving. This is why the micro-costing literature on dialysis is mostly about staffing models, and why home and self-care dialysis are cheaper per patient for the program. Part of the cost moves to the patient (water, electricity, time), and only a societal analysis sees that part.

</details>

---

## 51.6 Truth check (25 min)

The administrative costs are only as good as the states the claims assign. Compare the claims-based states with the generator's true histories.

```python
"""Day 51 truth check: do the claims find the right people? Claims-based states (as in build_admin_costs.py)
against the generator's true histories (data/truth/history.csv), for person-years 2022-2024."""

import duckdb
import pandas as pd

con = duckdb.connect("warehouse/corridor.duckdb", read_only=True)
py = con.sql("""
  WITH dial AS (SELECT DISTINCT person_id, service_year AS year FROM fct_physician_claims WHERE fee_code IN ('CH103', 'Q0103')),
       ckd AS (SELECT DISTINCT person_id, service_year AS year FROM fct_physician_claims WHERE dx_code = '585'
               UNION SELECT DISTINCT person_id, discharge_year FROM fct_hospital_stays
               WHERE mrdx LIKE 'N18%' OR dx2 LIKE 'N18%' OR dx3 LIKE 'N18%' OR dx4 LIKE 'N18%')
  SELECT c.person_id, c.year, d.person_id IS NOT NULL AND d0.person_id IS NOT NULL AS dial_claims,
         d.person_id IS NULL AND k.person_id IS NOT NULL AS ckd_claims
  FROM fct_person_year_costs c
  LEFT JOIN dial d ON d.person_id = c.person_id AND d.year = c.year
  LEFT JOIN dial d0 ON d0.person_id = c.person_id AND d0.year = c.year - 1
  LEFT JOIN ckd k ON k.person_id = c.person_id AND k.year = c.year
  WHERE c.year BETWEEN 2022 AND 2024 AND c.days_observed >= 365 AND NOT c.died""").df()
h = pd.read_csv("data/truth/history.csv", usecols=["person_id", "ckd_from_year", "dialysis_from_year"])
py = py.merge(h, on="person_id", how="left")
py["dial_true"] = py.dialysis_from_year.le(py.year - 1)             # on dialysis all year
py["ckd_true"] = py.ckd_from_year.le(py.year) & ~py.dialysis_from_year.le(py.year)
for name in ("dial", "ckd"):
    c, t = py[f"{name}_claims"], py[f"{name}_true"]
    print(f"{name:<5} true person-years {t.sum():>7,}  found by claims {c.sum():>7,}  "
          f"sensitivity {(c & t).sum() / t.sum():.3f}  PPV {(c & t).sum() / c.sum():.3f}")
```

```text
dial  true person-years     766  found by claims     766  sensitivity 1.000  PPV 1.000
ckd   true person-years  34,279  found by claims  31,179  sensitivity 0.821  PPV 0.903
```

Dialysis is found perfectly, because a nephrologist bills three times a week. CKD without dialysis is found in 82% of true CKD person-years. The rest have no CKD code that year, so they sit in "other" and make the "other" group look a little more expensive than it really is. The claims also flag some person-years with a CKD code that the truth does not count (PPV 0.90). Costs by disease state inherit the misclassification of the case definition (Day 3).

---

## 51.7 Counted twice (20 min)

**Bug of the day.** The analyst adds the whole micro-costed year to the claims.

```r
# Day 51.7 bug: the micro-costed year is added to the administrative data whole, so the nephrologist's
# supervision fee is counted twice: once in the physician claims and once in the micro-costing.
source("r/econ.R")
admin <- read.csv("docs/m5_admin_costs.csv")
mc <- microcost("ON")
claims <- admin$total[admin$province == "ON" & admin$state == "dialysis"]
wrong <- claims + sum(mc$annual)
right <- complete_dialysis_year("ON")[["total"]]
cat(sprintf("complete dialysis year, buggy: %s\ncomplete dialysis year, fixed: %s\ndouble-counted: %s (%.0f%%)\n",
            dollars(wrong), dollars(right), dollars(wrong - right), 100 * (wrong / right - 1)))
```

```text
complete dialysis year, buggy: 79,435
complete dialysis year, fixed: 64,615
double-counted: 14,820 (23%)
```

The supervision fee is in both sources, so the dialysis year is overstated by 23%. Every item in a costing table needs a single source, and the micro-costing must say which of its items the other sources already cover. That is the job of the `in_claims` column.

---

## 51.8 Mini-project: the costing table (50 min)

Write the costing table for the dialysis state as it would appear in a submission. Each row needs the item, its quantity, the annual cost, the method (gross or micro), the source, and one statement of the year of the dollars.

```r
# Day 51.8 mini-project: the costing table for the dialysis state, as it would appear in a submission:
# every item, its quantity, unit cost, method (gross or micro), source and year of the dollars.
source("r/econ.R")
admin <- read.csv("docs/m5_admin_costs.csv")
a <- admin[admin$province == "ON" & admin$state == "dialysis", ]
mc <- microcost("ON")
d <- function(x) trimws(dollars(x))
qty <- sprintf("%d %s%s", mc$units_per_year, mc$unit, ifelse(mc$units_per_year > 1, "s", ""))
rows <- c(
  sprintf("| %s | %s | %s | micro-costing | course micro-costing (data/dialysis_microcosting.csv) |",
          mc$item[mc$in_claims == 0], qty[mc$in_claims == 0], d(mc$annual[mc$in_claims == 0])),
  sprintf("| hospital stays | as observed | %s | gross (RIW x cost of a standard hospital stay) | Corridor Health hospital abstracts, 2022-2024 |", d(a$hospital)),
  sprintf("| nephrologist supervision | as billed | %s | micro (fee schedule) | Corridor Health physician claims |", d(a$dialysis_supervision)),
  sprintf("| other physician services | as billed | %s | micro (fee schedule) | Corridor Health physician claims |", d(a$other_physician)),
  sprintf("| prescription drugs | as dispensed | %s | micro (price + markup + fee) | Corridor Health drug claims |", d(a$drug)))
y <- complete_dialysis_year("ON")
md <- c("# Cost of a year on dialysis, Ontario (course exercise)", "",
        "All amounts are 2025 Canadian dollars per person-year, inflated with the health component of the CPI. Course data: invented.", "",
        "| Item | Quantity | Annual cost | Method | Source |", "|---|---|---|---|---|", rows,
        sprintf("| **Total** | | **%s** | | |", d(y[["total"]])), "",
        sprintf("A year with CKD but no dialysis costs %s in the same data, so a dialysis year adds %s.", d(y[["ckd"]]), d(y[["increment"]])),
        sprintf("Administrative data alone would put the dialysis year at %s, because outpatient dialysis is funded through the renal program's budget and no claim records it.", d(y[["claims"]])))
writeLines(md, "docs/m5_dialysis_costing.md")
cat(md, sep = "\n")
```

```markdown
# Cost of a year on dialysis, Ontario (course exercise)

All amounts are 2025 Canadian dollars per person-year, inflated with the health component of the CPI. Course data: invented.

| Item | Quantity | Annual cost | Method | Source |
|---|---|---|---|---|
| nursing and technician time (1 nurse : 3 patients) | 156 sessions | 16,380 | micro-costing | course micro-costing (data/dialysis_microcosting.csv) |
| dialyzer, lines, needles and concentrate | 156 sessions | 9,672 | micro-costing | course micro-costing (data/dialysis_microcosting.csv) |
| water treatment, machine and space (8-year life) | 156 sessions | 10,920 | micro-costing | course micro-costing (data/dialysis_microcosting.csv) |
| ESA, iron and vitamin D given in the unit | 1 year | 4,200 | micro-costing | course micro-costing (data/dialysis_microcosting.csv) |
| monthly bloodwork | 12 months | 420 | micro-costing | course micro-costing (data/dialysis_microcosting.csv) |
| vascular access care | 1 year | 1,500 | micro-costing | course micro-costing (data/dialysis_microcosting.csv) |
| hospital stays | as observed | 5,640 | gross (RIW x cost of a standard hospital stay) | Corridor Health hospital abstracts, 2022-2024 |
| nephrologist supervision | as billed | 15,071 | micro (fee schedule) | Corridor Health physician claims |
| other physician services | as billed | 404 | micro (fee schedule) | Corridor Health physician claims |
| prescription drugs | as dispensed | 407 | micro (price + markup + fee) | Corridor Health drug claims |
| **Total** | | **64,615** | | |

A year with CKD but no dialysis costs 4,456 in the same data, so a dialysis year adds 60,159.
Administrative data alone would put the dialysis year at 21,523, because outpatient dialysis is funded through the renal program's budget and no claim records it.
```

Note what a reviewer can check from this table: every row has a source, the two sources don't overlap, and the last sentence says what the claims alone would have given.

---

## 51.9 Check it in Python (15 min)

```python
"""Day 51: the micro-costing and the complete dialysis year recomputed in Python."""

import pandas as pd

mc = pd.read_csv("data/dialysis_microcosting.csv")
admin = pd.read_csv("docs/m5_admin_costs.csv").set_index(["province", "state"])
for prov in ("ON", "QC"):
    annual = mc.units_per_year * mc[f"unit_cost_{prov.lower()}"]
    total = admin.loc[(prov, "dialysis"), "total"] + annual[mc.in_claims == 0].sum()
    print(f"{prov}: micro-costed year {annual.sum():,.0f}; complete dialysis year {total:,.0f}; "
          f"extra over a CKD year {total - admin.loc[(prov, 'ckd'), 'total']:,.0f}")
```

```text
ON: micro-costed year 57,912; complete dialysis year 64,615; extra over a CKD year 60,159
QC: micro-costed year 54,668; complete dialysis year 61,294; extra over a CKD year 57,050
```

### 51.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 51: costs from the administrative data, a micro-costed dialysis year and the costing table"
```

### Day 51 checklist

- [ ] I identify, measure and value costs, and let the perspective decide which resources count
- [ ] I can tell gross costing (RIW × CSHS) from micro-costing, and say when each is used
- [ ] I know what CIHI's CSHS and Patient Cost Estimator contain, and that they exclude physicians' pay
- [ ] I check which costs the claims cannot see (dialysis units funded through renal programs)
- [ ] I join sources without counting any item twice, and state the year of the dollars

## Bloc français (30 min)

**Thème : le calcul des coûts.**

> Le coût d'un séjour est estimé en multipliant sa pondération de la consommation des ressources (PCR) par le coût d'un séjour standard à l'hôpital. Les honoraires des médecins sont exclus de cet indicateur, puisqu'ils sont facturés à part. La dialyse en centre est financée par le budget du programme rénal : aucune réclamation ne l'enregistre. Il faut donc en estimer le coût par microcostage, poste par poste.

| Français | English |
|---|---|
| le coût d'un séjour standard à l'hôpital (CSSH) | the cost of a standard hospital stay (CSHS) |
| la pondération de la consommation des ressources (PCR) | the resource intensity weight (RIW) |
| le groupe de maladies analogues (GMA) | the case mix group (CMG) |
| le microcostage | micro-costing |
| l'estimation globale des coûts | gross costing |
| le coût unitaire | the unit cost |
| le poste de coût | the cost item |
| les données administratives | administrative data |
| la réclamation (la demande de paiement) | the claim |
| l'hémodialyse en centre | in-centre hemodialysis |
| le double comptage | double counting |
| l'année de référence des coûts | the cost year |

**Exercices**

1. Translate: "The claims record the nephrologist's fee but not the cost of the dialysis unit."
2. Translate: « Chaque poste du tableau des coûts doit avoir une seule source. »
3. In three French sentences, explain to a colleague why the administrative data understate the cost of dialysis.

<details><summary>Réponses</summary>

1. *Les réclamations enregistrent les honoraires du néphrologue, mais pas le coût de l'unité de dialyse.*
2. "Every item in the cost table must have a single source."
3. Example: *En Ontario, l'unité de dialyse est financée par le budget du programme rénal de l'hôpital. Les données administratives ne voient donc que les honoraires du néphrologue et les hospitalisations, soit environ 21 500 $ par année. Avec le microcostage des postes manquants, une année de dialyse coûte environ 64 600 $.*

</details>

---

# DAY 52 — Costing II: Quebec Unit Costs, Drug Costs, Caregiver Time

Day 49 adapted the model to Quebec with two multipliers and the pharmacy pricing rules. Today you build the Quebec unit costs themselves, item by item beside Ontario's. You then follow a drug's price to what the plan and the patient each pay, and value the hours a family member spends caring for someone on dialysis. Each step is a choice a reviewer will check. Two of them, how caregiver time is valued and whether co-payments are counted, change the societal result by more than a quarter.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 52.1 Quebec's cost sources |
| 0:30 – 1:05 | 52.2 Ontario and Quebec unit costs |
| 1:05 – 1:20 | Break |
| 1:20 – 2:00 | 52.3 Drug costs: price, markup, fees, and who pays |
| 2:00 – 2:40 | 52.4 Caregiver time |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 52.5 Truth check |
| 3:20 – 3:40 | 52.6 Co-payments are not savings |
| 3:40 – 4:20 | 52.7 Mini-project: the unit cost table |
| 4:20 – 4:35 | 52.8 Dollars of which year? |
| 4:35 – 4:45 | 52.9 Check it in Python |
| 4:45 – 5:00 | 52.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 52.1 Quebec's cost sources (30 min)

Quebec's sources have the same roles as Ontario's but different names:

- **Physician services:** the RAMQ fee schedules (*manuels de facturation*) for general practitioners and specialists, and RAMQ's claims data.
- **Drugs:** the RAMQ *Liste des médicaments*, with the wholesaler's margin and the pharmacist's fees (Day 49).
- **Hospital stays:** Quebec's discharge abstracts (MED-ÉCHO) are grouped with APR-DRG. Researchers have traditionally costed a stay with its relative intensity of resource use (NIRRU, *niveau d'intensité relative des ressources utilisées*). A newer approach costs the patient's whole care pathway (*coût par parcours de soins et de services*, CPSS). The two can give different answers for the same stay.
- **CIHI:** Quebec hospitals do not report to CIHI under the national MIS Standards, but CIHI maps Quebec's financial data to those standards to compute its cost of a standard hospital stay. So a CSHS-based gross cost can be applied in both provinces.

The practical rule: use Quebec sources for a Quebec submission where they exist. Where one is missing, state the Ontario or national value you used and how you adjusted it.

---

## 52.2 Ontario and Quebec unit costs (35 min)

```r
# Day 52.2: Ontario and Quebec unit costs side by side, 2025 $: a standard hospital stay, a dialysis-related
# stay (CMG CH07), physician fees, and the micro-costed and complete dialysis years of Day 51.
source("r/econ.R")
cw <- read.csv("data/cpwc_by_year.csv"); cw <- cw[cw$year == 2025, ]
cshs <- setNames(cw[[3]], cw$province)
fee <- read.csv("data/fee_codes.csv"); f <- function(code) fee$fee[fee$fee_code == code]
riw <- read.csv("data/cmg.csv"); riw <- riw$mean_riw[riw$cmg == "CH07"]
on <- complete_dialysis_year("ON"); qc <- complete_dialysis_year("QC")
admin <- read.csv("docs/m5_admin_costs.csv")
u <- data.frame(
  item = c("standard hospital stay (RIW 1)", "CKD / dialysis stay, CMG CH07 (RIW 1.60)", "specialist consultation",
           "specialist follow-up", "dialysis supervision, per session", "dialysis unit, micro-costed year",
           "complete dialysis year", "CKD year, administrative data"),
  method = c("gross", "gross", "fee schedule", "fee schedule", "fee schedule", "micro", "micro + claims", "claims"),
  on = c(cshs[["ON"]], riw * cshs[["ON"]], f("CH101"), f("CH102"), f("CH103"), sum(microcost("ON")$annual), on[["total"]],
         admin$total[admin$province == "ON" & admin$state == "ckd"]),
  qc = c(cshs[["QC"]], riw * cshs[["QC"]], f("Q0101"), f("Q0102"), f("Q0103"), sum(microcost("QC")$annual), qc[["total"]],
         admin$total[admin$province == "QC" & admin$state == "ckd"]))
u$ratio <- round(u$qc / u$on, 3)
write.csv(u, "docs/m5_unit_costs.csv", row.names = FALSE)
cat(sprintf("%-44s%16s%10s%10s%8s\n", "item (2025 $)", "method", "Ontario", "Quebec", "QC/ON"))
for (i in seq_len(nrow(u))) cat(sprintf("%-44s%16s%10s%10s%8.3f\n", u$item[i], u$method[i], dollars(u$on[i]), dollars(u$qc[i]), u$ratio[i]))
cat(sprintf("\nDay 49 assumed Quebec dialysis = %.2f x the trial's; the unit costs give %.3f\n",
            read.csv("data/quebec_inputs.csv")$value[2], qc[["increment"]] / on[["increment"]]))
```

```text
item (2025 $)                                         method   Ontario    Quebec   QC/ON
standard hospital stay (RIW 1)                         gross     6,960     6,560   0.943
CKD / dialysis stay, CMG CH07 (RIW 1.60)               gross    11,136    10,496   0.943
specialist consultation                         fee schedule       160       150   0.938
specialist follow-up                            fee schedule        75        70   0.933
dialysis supervision, per session               fee schedule        95        90   0.947
dialysis unit, micro-costed year                       micro    57,912    54,668   0.944
complete dialysis year                        micro + claims    64,615    61,294   0.949
CKD year, administrative data                         claims     4,456     4,244   0.952

Day 49 assumed Quebec dialysis = 0.93 x the trial's; the unit costs give 0.948
```

Item by item, Quebec's unit costs are about 5 to 7% below Ontario's in the course data. Day 49 assumed a dialysis multiplier of 0.93. The unit costs give 0.948, close enough that the Day 49 result stands. A reviewer would still ask for the unit costs rather than the multiplier, because only they can be checked against sources.

Day 20's adjusted ratio for *all* care (0.881) is lower than any single unit cost ratio, so Quebec patients in the course data must also use fewer services, not just cheaper ones. A multiplier on unit costs and a multiplier on total costs answer different questions.

---

## 52.3 Drug costs: price, markup, fees, and who pays (40 min)

A drug's cost to the system is what the pharmacy charges: ingredient cost, plus markup, plus a dispensing fee per fill. The plan and the patient then split that amount. The plan design (Day 1) decides the split: deductibles, co-payments, coinsurance and maximums.

```r
# What the patient pays in a year for a set of drugs filled together every 90 days (fills in months 1, 4, 7
# and 10), under one plan of data/drug_plans.csv: deductible, co-payment, coinsurance and maximum, applied
# prescription by prescription as in Day 1's share_cost(). `per_fill` = pharmacy total of each drug per fill.
patient_share <- function(per_fill, plan_id, fills = 4, plans = read.csv("data/drug_plans.csv")) {
  pl <- plans[plans$plan_id == plan_id, ]
  ded_paid <- list(); oop <- list(); paid <- 0
  for (m in seq(1, by = 12 / fills, length.out = fills)) {
    kd <- if (pl$deductible_period == "month") as.character(m) else "year"
    km <- if (pl$max_period == "month") as.character(m) else "year"
    for (total in per_fill[per_fill > 0]) {
      pt <- 0; rest <- total
      if (pl$deductible > 0) {
        take <- min(max(pl$deductible - (if (is.null(ded_paid[[kd]])) 0 else ded_paid[[kd]]), 0), rest)
        ded_paid[[kd]] <- (if (is.null(ded_paid[[kd]])) 0 else ded_paid[[kd]]) + take
        pt <- pt + take; rest <- rest - take
      }
      pt <- pt + min(pl$copay_per_rx, rest) + pl$coinsurance * max(rest - min(pl$copay_per_rx, rest), 0)
      if (!is.na(pl$max_out_of_pocket)) pt <- min(pt, max(pl$max_out_of_pocket - (if (is.null(oop[[km]])) 0 else oop[[km]]), 0))
      oop[[km]] <- (if (is.null(oop[[km]])) 0 else oop[[km]]) + pt
      paid <- paid + pt
    }
  }
  paid
}
```

```r
# Day 52.3: what a year of each drug costs, and who pays it. Pharmacy total = ingredient + markup + four
# dispensing fees; the patient's share under each province's public plan for people 65+ (course values,
# data/drug_plans.csv) for someone taking only these drugs.
source("r/econ.R")
o <- read.csv("data/comparator_inputs.csv")
o$ingredient <- o$annual_cost + 2400 * o$renavex
plans <- c(ON = "ODB-65", QC = "RAMQ-PUB")
rows <- list()
for (pv in names(plans)) for (i in which(o$ingredient > 0)) {
  ing <- c(sglt2 = o$annual_cost[i], renavex = 2400 * o$renavex[i])
  total <- sum(drug_year(ing, pv))
  per_fill <- drug_year(ing, pv) / 4
  pt <- patient_share(per_fill, plans[[pv]])
  rows[[length(rows) + 1]] <- data.frame(province = pv, option = o$option[i], ingredient = sum(ing), pharmacy_total = total,
                                         patient = pt, plan = total - pt)
}
d <- do.call(rbind, rows)
write.csv(d, "docs/m5_drug_costs.csv", row.names = FALSE)
cat(sprintf("%-4s%-38s%11s%11s%10s%10s\n", "", "option (per year)", "ingredient", "pharmacy", "patient", "plan"))
for (i in seq_len(nrow(d))) cat(sprintf("%-4s%-38s%11s%11s%10s%10s\n", d$province[i], d$option[i], dollars(d$ingredient[i]),
                                        dollars(d$pharmacy_total[i]), dollars(d$patient[i]), dollars(d$plan[i])))
sep <- d[d$option %in% c("SGLT2 inhibitor (generic)", "Renavex"), ]
both <- d[d$option == "Renavex + SGLT2 inhibitor (generic)", ]
cat("\nPatient share of the combination vs the two drugs bought separately:\n")
for (pv in names(plans)) cat(sprintf("  %s: %s together, %s separately\n", pv, dollars(both$patient[both$province == pv]),
                                     dollars(sum(sep$patient[sep$province == pv]))))
```

```text
    option (per year)                      ingredient   pharmacy   patient      plan
ON  SGLT2 inhibitor (generic)                     450        521       124       397
ON  SGLT2 inhibitor (brand)                     1,100      1,223       124     1,099
ON  Renavex                                     2,400      2,627       124     2,503
ON  Renavex + SGLT2 inhibitor (generic)         2,850      3,149       149     3,000
QC  SGLT2 inhibitor (generic)                     450        516       227       289
QC  SGLT2 inhibitor (brand)                     1,100      1,208       385       824
QC  Renavex                                     2,400      2,593       385     2,208
QC  Renavex + SGLT2 inhibitor (generic)         2,850      3,109       385     2,724

Patient share of the combination vs the two drugs bought separately:
  ON: 149 together, 249 separately
  QC: 385 together, 612 separately
```

Three points to notice:

- **The pharmacy total is the same in every perspective.** Only the split changes.
- **Quebec's patients pay more** under the course plan values: 32% coinsurance up to a monthly maximum, against Ontario's annual deductible and small co-payment. A Quebec patient on Renavex pays $385 a year, against $124 in Ontario.
- **Shares are not additive.** Deductibles and maximums are shared across all of a patient's prescriptions. Two drugs together cost the patient less than the two shares computed separately ($385 vs $612 in Quebec). A real patient on dialysis takes many drugs and often reaches the maximum anyway.

> **Why it matters at work:** drug-plan analysts at the Ontario Ministry of Health and RAMQ, and pricing teams at manufacturers, work with this split every day. A budget impact analysis (Days 57–58) counts the plan's share. A societal evaluation counts the pharmacy total. Mixing the two is one of the commonest errors in submissions.

---

## 52.4 Caregiver time (40 min)

The course assumes a family member gives 6 hours a week of unpaid care to a person on dialysis. That is 312 hours a year, and nobody pays for them. A societal analysis must still put a value on them. There are three common methods:

- **Replacement cost (proxy good):** what it would cost to hire someone to do the same tasks, here a home support worker at $25 an hour.
- **Opportunity cost:** what the caregiver gives up, valued at their own earnings.
- **Opportunity cost by kind of time:** hours taken from paid work at earnings, hours taken from leisure at a lower value (course value: 35% of earnings).

```r
# The Quebec societal analysis of Days 49 and 52: Quebec costs (`qc` from quebec_inputs()), SSSS items,
# patient travel, `caregiver` dollars per year on dialysis, and friction-cost productivity.
quebec_societal <- function(tr, p, u, qc, caregiver = 7800, pc = read.csv("data/perspective_costs.csv"),
                            pr = read.csv("data/productivity_inputs.csv")) {
  pr <- setNames(pr$value, pr$item)
  keep <- pc$perspective %in% c("health and social services", "societal") & !grepl("lost earnings|caregiver", pc$item)
  extra <- c(ckd = sum(pc$annual_cost[keep & pc$per_year_of == "ckd"]),
             dialysis = sum(pc$annual_cost[keep & pc$per_year_of == "dialysis"]) + caregiver)
  r <- evaluate_options(tr, p, qc$options, u, qc$k, extra = extra, ages = TRUE)
  r$cost <- r$cost + pr[["annual_earnings"]] * pr[["employment_rate_before_65"]] * pr[["friction_period_years"]] * r$kf_working
  r
}
combo_icer <- function(r) {
  f <- frontier(r[, c("option", "qaly", "cost")])
  f$icer[f$option == "Renavex + SGLT2 inhibitor (generic)"]
}
```

```r
# Day 52.4: valuing a caregiver's time three ways, and what each does to the Quebec societal result
# (Quebec costs, SSSS items, patient travel and friction-cost productivity as on Day 49, plus caregiver time).
source("r/econ.R")
ci <- read.csv("data/caregiver_inputs.csv"); ci <- setNames(as.numeric(ci$value), ci$item)
hours <- ci[["hours_per_week"]] * 52
w <- ci[["caregiver_hourly_earnings"]]; s <- ci[["share_of_hours_from_paid_work"]]
value <- c(none = 0, replacement = hours * ci[["replacement_wage"]],
           opportunity = hours * w,
           opportunity_mixed = hours * (s * w + (1 - s) * ci[["leisure_value_share"]] * w))
cat(sprintf("%.0f hours a year of unpaid care for a person on dialysis\n", hours))
cat(sprintf("  %-46s%10s\n", "replacement cost (a home support worker)", dollars(value[["replacement"]])))
cat(sprintf("  %-46s%10s\n", "opportunity cost, every hour at earnings", dollars(value[["opportunity"]])))
cat(sprintf("  %-46s%10s\n", "opportunity cost, work hours vs leisure hours", dollars(value[["opportunity_mixed"]])))

tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v)
qc <- quebec_inputs(state_costs(v), read_options())
icer <- sapply(value, function(x) combo_icer(quebec_societal(tr, p, u, qc, caregiver = x)))
cat("\nCombination vs generic SGLT2 inhibitor, Quebec, societal perspective:\n")
for (m in names(value)) cat(sprintf("  caregiver time %-20s ICER %s\n", m, dollars(icer[[m]])))
write.csv(data.frame(caregiver_method = names(value), caregiver_cost = value, combo_icer = icer), "docs/m5_caregiver.csv", row.names = FALSE)
```

```text
312 hours a year of unpaid care for a person on dialysis
  replacement cost (a home support worker)           7,800
  opportunity cost, every hour at earnings           9,984
  opportunity cost, work hours vs leisure hours      5,441

Combination vs generic SGLT2 inhibitor, Quebec, societal perspective:
  caregiver time none                 ICER 11,721
  caregiver time replacement          ICER 8,938
  caregiver time opportunity          ICER 8,159
  caregiver time opportunity_mixed    ICER 9,780
```

The method moves the caregiver's year from $5,441 to $9,984. Caregiver time is a cost of dialysis, and Renavex avoids dialysis years, so every method lowers the combination's ICER: from $11,721 without caregiver time to between $8,159 and $9,780. The method is a value judgement. Report the one your guideline names, give the others as scenarios, and always report the hours as well as the dollars, so a reader can apply their own value.

---

## 52.5 Truth check (25 min)

```r
# Day 52 truth check: the Quebec societal result with each caregiver valuation, from the generator's true
# hazards, utilities and costs, against the model's (docs/m5_caregiver.csv).
source("r/econ.R")
tr <- trial_load(); ti <- true_inputs(tr)
qc <- quebec_inputs(ti$k, read_options())
m <- read.csv("docs/m5_caregiver.csv")
cat(sprintf("%-20s%12s%12s\n", "caregiver time", "model", "truth"))
for (i in seq_len(nrow(m)))
  cat(sprintf("%-20s%12s%12s\n", m$caregiver_method[i], dollars(m$combo_icer[i]),
              dollars(combo_icer(quebec_societal(tr, ti$p, ti$u, qc, caregiver = m$caregiver_cost[i])))))
```

```text
caregiver time             model       truth
none                      11,721       9,070
replacement                8,938       6,106
opportunity                8,159       5,276
opportunity_mixed          9,780       7,002
```

The true model ranks the caregiver methods in the same order, and caregiver time lowers the ICER by about as much in both ($1,900 to $3,800 below the analysis without it). As in every truth check this module, the estimated model's ICERs are higher than the truth's. The gap comes from the survival and cost estimates (Days 42–43), not from the caregiver values, which are inputs.

---

## 52.6 Co-payments are not savings (20 min)

**Bug of the day.** A "societal" analysis takes drug costs from the plan's claims, so it counts only what the plan paid.

```r
# Day 52.6 bug: a societal analysis that counts only what the drug plan pays. The patient's co-payments
# and coinsurance are moved from the plan to the patient, not saved: society still pays the pharmacy total.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v)
qc <- quebec_inputs(state_costs(v), read_options())
d <- read.csv("docs/m5_drug_costs.csv"); d <- d[d$province == "QC", ]
share <- setNames(d$patient, d$option)
wrong <- qc
for (o in c("SGLT2 inhibitor (generic)", "SGLT2 inhibitor (brand)"))              # SGLT2 alone: plan share only
  wrong$options$annual_cost[wrong$options$option == o] <- d$plan[d$option == o]
wrong$k[["renavex"]] <- qc$k[["renavex"]] - share[["Renavex"]]                    # Renavex: plan share only
combo <- wrong$options$option == "Renavex + SGLT2 inhibitor (generic)"            # what SGLT2 adds to the patient's share
wrong$options$annual_cost[combo] <- qc$options$annual_cost[combo] - (share[["Renavex + SGLT2 inhibitor (generic)"]] - share[["Renavex"]])
right <- combo_icer(quebec_societal(tr, p, u, qc))
bad <- combo_icer(quebec_societal(tr, p, u, wrong))
cat(sprintf("combination ICER, societal, pharmacy totals:  %s\ncombination ICER, societal, plan share only: %s (%.0f%%)\n",
            dollars(right), dollars(bad), 100 * (bad / right - 1)))
```

```text
combination ICER, societal, pharmacy totals:  8,938
combination ICER, societal, plan share only: 6,472 (-28%)
```

The ICER falls by 28%, and nothing real has changed. A co-payment moves a cost from the plan to the patient, and society is both. In a payer analysis the plan's share is right. In a societal analysis it must be the pharmacy total.

---

## 52.7 Mini-project: the unit cost table (40 min)

Write the unit cost table of the Quebec adaptation: every item, the method, Ontario and Quebec values, the ratio and the source.

```r
# Day 52.7 mini-project: the unit cost table of a Quebec adaptation, with Ontario beside it, the method, the
# source and the year of the dollars for every row (docs/m5_unit_costs.md).
source("r/econ.R")
u <- read.csv("docs/m5_unit_costs.csv")
d <- read.csv("docs/m5_drug_costs.csv")
src <- c("CIHI-style cost of a standard hospital stay (course values, data/cpwc_by_year.csv)",
         "CMG CH07 RIW x cost of a standard hospital stay", "OHIP / RAMQ-style fee schedule (course codes)",
         "OHIP / RAMQ-style fee schedule (course codes)", "OHIP / RAMQ-style fee schedule (course codes)",
         "course micro-costing (data/dialysis_microcosting.csv)", "Day 51: claims + micro-costing",
         "Corridor Health claims, 2022-2024")
m <- function(x) trimws(dollars(x))
drug <- d[d$option %in% c("SGLT2 inhibitor (generic)", "Renavex"), ]
md <- c("# Unit costs for the Quebec adaptation (course exercise)", "",
        "2025 Canadian dollars. Every value is a course value or comes from the invented Corridor Health data.", "",
        "| Item | Method | Ontario | Quebec | QC/ON | Source |", "|---|---|---|---|---|---|",
        sprintf("| %s | %s | %s | %s | %.3f | %s |", u$item, u$method, m(u$on), m(u$qc), u$ratio, src),
        sprintf("| %s, one year | ingredient + markup + 4 fees | %s | %s | %.3f | data/pharmacy_pricing.csv |",
                drug$option[drug$province == "ON"], m(drug$pharmacy_total[drug$province == "ON"]),
                m(drug$pharmacy_total[drug$province == "QC"]),
                drug$pharmacy_total[drug$province == "QC"] / drug$pharmacy_total[drug$province == "ON"], "x"))
md <- sub("\\| x \\|$", "| data/pharmacy_pricing.csv |", md)
writeLines(md, "docs/m5_unit_costs.md")
cat(md, sep = "\n")
```

```markdown
# Unit costs for the Quebec adaptation (course exercise)

2025 Canadian dollars. Every value is a course value or comes from the invented Corridor Health data.

| Item | Method | Ontario | Quebec | QC/ON | Source |
|---|---|---|---|---|---|
| standard hospital stay (RIW 1) | gross | 6,960 | 6,560 | 0.943 | CIHI-style cost of a standard hospital stay (course values, data/cpwc_by_year.csv) |
| CKD / dialysis stay, CMG CH07 (RIW 1.60) | gross | 11,136 | 10,496 | 0.943 | CMG CH07 RIW x cost of a standard hospital stay |
| specialist consultation | fee schedule | 160 | 150 | 0.938 | OHIP / RAMQ-style fee schedule (course codes) |
| specialist follow-up | fee schedule | 75 | 70 | 0.933 | OHIP / RAMQ-style fee schedule (course codes) |
| dialysis supervision, per session | fee schedule | 95 | 90 | 0.947 | OHIP / RAMQ-style fee schedule (course codes) |
| dialysis unit, micro-costed year | micro | 57,912 | 54,668 | 0.944 | course micro-costing (data/dialysis_microcosting.csv) |
| complete dialysis year | micro + claims | 64,615 | 61,294 | 0.949 | Day 51: claims + micro-costing |
| CKD year, administrative data | claims | 4,456 | 4,244 | 0.952 | Corridor Health claims, 2022-2024 |
| SGLT2 inhibitor (generic), one year | ingredient + markup + 4 fees | 521 | 516 | 0.990 | data/pharmacy_pricing.csv |
| Renavex, one year | ingredient + markup + 4 fees | 2,627 | 2,593 | 0.987 | data/pharmacy_pricing.csv |
```

---

## 52.8 Dollars of which year? (15 min)

Every unit cost in a submission must be in the same year's dollars, and the table must say which year. Costs from older sources are brought forward with a price index. The course uses the health component of the consumer price index (Day 7).

```r
# Inflate to `to` dollars with the health component of the CPI (data/cpi_health.csv, Day 7).
inflate <- function(x, from, to = 2025, cpi = read.csv("data/cpi_health.csv")) {
  x * cpi[cpi$year == to, 2] / cpi[cpi$year == from, 2]
}
```

**Try it (10 min).** A published Quebec micro-costing gives $350 per hemodialysis session in 2019 dollars (a made-up figure for the exercise). What is that in 2025 dollars, and how does it compare with the course's Quebec session?

<details><summary>Solution</summary>

```r
# Day 52 Try it: a published Quebec micro-costing reports $350 per hemodialysis session in 2019 dollars
# (a made-up figure for the exercise). Put it in 2025 dollars and compare it with the course's Quebec session.
source("r/econ.R")
mc <- microcost("QC")
course <- sum(mc$unit_cost[mc$unit == "session"])
cat(sprintf("$350 in 2019 = $%.0f in 2025 (health CPI %.1f -> %.1f)\ncourse Quebec session (staff, supplies, machine, supervision): $%.0f\n",
            inflate(350, 2019), read.csv("data/cpi_health.csv")$index[1], read.csv("data/cpi_health.csv")$index[7], course))
cat(sprintf("year on dialysis at the published session cost: $%s vs $%s\n", dollars(156 * inflate(350, 2019)), dollars(156 * course)))
```

```text
$350 in 2019 = $409 in 2025 (health CPI 131.4 -> 153.4)
course Quebec session (staff, supplies, machine, supervision): $314
year on dialysis at the published session cost: $63,742 vs $48,984
```

Inflation adds 17% over six years. The published session would still cost more than the course's, and the gap would be worth asking about: a different staffing model, overheads, or items the course counts per year rather than per session (unit-administered drugs and access care). Inflating a cost does not make it comparable. Check what the source counted.

</details>

---

## 52.9 Check it in Python (10 min)

```python
"""Day 52: drug costs per year and caregiver values recomputed in Python."""

import pandas as pd

ph = pd.read_csv("data/pharmacy_pricing.csv").set_index("province")
for prov in ("ON", "QC"):
    r = ph.loc[prov]
    print(f"{prov}: Renavex {2400 * (1 + r.markup_rate) + 4 * r.dispensing_fee:,.0f}, "
          f"generic SGLT2 {450 * (1 + r.markup_rate) + 4 * r.dispensing_fee:,.0f} a year")
ci = pd.read_csv("data/caregiver_inputs.csv").set_index("item").value.astype(float)
h, w, s = ci.hours_per_week * 52, ci.caregiver_hourly_earnings, ci.share_of_hours_from_paid_work
print(f"caregiver: replacement {h * ci.replacement_wage:,.0f}, opportunity {h * w:,.0f}, "
      f"mixed {h * (s * w + (1 - s) * ci.leisure_value_share * w):,.0f}")
d = pd.read_csv("docs/m5_drug_costs.csv")
assert (abs(d.patient + d.plan - d.pharmacy_total) < 0.01).all()
print("patient + plan = pharmacy total in every row")
```

```text
ON: Renavex 2,627, generic SGLT2 521 a year
QC: Renavex 2,593, generic SGLT2 516 a year
caregiver: replacement 7,800, opportunity 9,984, mixed 5,441
patient + plan = pharmacy total in every row
```

### 52.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 52: Quebec unit costs, drug cost sharing, caregiver time and the unit cost table"
```

### Day 52 checklist

- [ ] I know Quebec's cost sources (RAMQ fee schedules and List, MED-ÉCHO with APR-DRG, NIRRU or CPSS costing)
- [ ] I build unit costs item by item for each province and state their ratio
- [ ] I split a drug's pharmacy total between plan and patient, and use the right one for each perspective
- [ ] I value caregiver time by replacement cost and by opportunity cost, and report the hours too
- [ ] I put every cost in one year's dollars with the health CPI, and check what an older source counted

## Bloc français (30 min)

**Thème : les coûts unitaires, les médicaments et les proches aidants.**

> Au Québec, le coût d'un séjour hospitalier est souvent estimé à partir du NIRRU, et plus récemment du coût par parcours de soins et de services. Le coût d'un médicament comprend le prix, la marge du grossiste et les honoraires du pharmacien; la RAMQ et la personne assurée se partagent ce montant selon la franchise, la coassurance et la contribution maximale. Dans une perspective sociétale, le temps des proches aidants est aussi compté.

| Français | English |
|---|---|
| le niveau d'intensité relative des ressources utilisées (NIRRU) | relative intensity of resource use |
| le coût par parcours de soins et de services (CPSS) | cost per care and services pathway |
| la franchise | the deductible |
| la coassurance | coinsurance |
| la contribution maximale | the maximum (out-of-pocket) contribution |
| la personne assurée | the insured person |
| le proche aidant, la proche aidante | the (family) caregiver |
| le coût de remplacement | replacement cost |
| le coût d'opportunité | opportunity cost |
| le temps de loisir | leisure time |
| l'indice des prix à la consommation (IPC) | the consumer price index (CPI) |
| les dollars constants de 2025 | constant 2025 dollars |

**Exercices**

1. Translate: "Co-payments move a cost from the plan to the patient; they do not reduce it."
2. Translate: « Le temps des proches aidants est évalué selon la méthode du coût de remplacement. »
3. In three French sentences, explain to a manager why the societal ICER depends on how caregiver time is valued.

<details><summary>Réponses</summary>

1. *La coassurance et la franchise font passer un coût du régime à la personne assurée; elles ne le réduisent pas.*
2. "Caregivers' time is valued with the replacement cost method."
3. Example: *Une personne en dialyse reçoit environ 312 heures d'aide par année d'un proche. Selon la méthode, ces heures valent entre 5 400 $ et 10 000 $. Comme Renavex évite des années de dialyse, le ratio de l'association passe d'environ 11 700 $ à entre 8 200 $ et 9 800 $ par AVAQ gagnée.*

</details>

---

# DAY 53 — Trial-Based CEA I: Patient-Level Costs and QALYs, Censoring and Missing Data

A within-trial cost-effectiveness analysis uses the trial's own patients: each patient's QALYs and costs over the follow-up, compared between arms, with no model and no extrapolation. It is the evidence a model is checked against, and some decisions rest on it alone. The difficulty is that trials end before everyone is followed for the whole window, and questionnaires and cost records go missing. Day 18 imputed the missing records but kept only the patients seen at 24 months. Today you add the patients who died or were censored, and get an estimate for everyone randomized. Two more days build on the result: Day 54 puts intervals around it, and Day 55 adjusts it with regression.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 53.1 Within-trial and model-based |
| 0:25 – 1:00 | 53.2 Patient-level QALYs and costs |
| 1:00 – 1:15 | Break |
| 1:15 – 1:50 | 53.3 Censored and missing are different problems |
| 1:50 – 2:30 | 53.4 Inverse probability of censoring weights |
| 2:30 – 2:45 | Break |
| 2:45 – 3:25 | 53.5 Impute, then weight |
| 3:25 – 3:45 | 53.6 Censored is not zero |
| 3:45 – 4:10 | 53.7 Truth check |
| 4:10 – 4:40 | 53.8 Mini-project: the results table |
| 4:40 – 4:50 | 53.9 Check it in Python |
| 4:50 – 5:00 | 53.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 53.1 Within-trial and model-based (25 min)

| | Within-trial | Model-based (Days 41–49) |
|---|---|---|
| Time horizon | the trial's follow-up (here two years) | a lifetime |
| Unit of analysis | the patient | the cohort, through states |
| Uncertainty | sampling, by bootstrap (Day 54) | parameters, by PSA (Day 48) |
| Comparators | the trial's arms only | every relevant option |
| Main problems | censoring and missing data | extrapolation and structure |

The CDA-AMC reference case asks for a horizon long enough to capture every difference, so a two-year within-trial analysis is never the reference case for Renavex. It still matters. It shows what the trial itself says, with no extrapolation. It is the test of the model's first two years. And in trials of short-term treatments it may be the whole analysis.

---

## 53.2 Patient-level QALYs and costs (35 min)

The estimand: mean QALYs and mean costs per patient randomized over the first two years, by arm. Deaths count as zero QALYs and zero costs after death. Within each year:

- **A year lived whole:** QALYs are the area under the utility line between the two visits (trapezoid, Day 17). The cost is the 12-month cost record.
- **The year someone dies:** the last utility is carried forward to the date of death. The course trial collects costs at the annual visit, so there is no cost record for the year in which a patient dies. The estimand counts recorded years. A real analysis would recover those costs from hospital records, and a model (Day 43) prices them.

$$\text{QALY}_i = \sum_{j=1}^{2} \begin{cases} \tfrac{1}{2}(u_{i,j-1} + u_{i,j}) & \text{alive at the end of year } j \\ u_{i,j-1}\,(t_i - (j-1)) & \text{dies in year } j \text{ at time } t_i \end{cases}$$

```r
# One row per patient for the first `years` years (1 or 2): utilities at 0/12/24 months and the 12-month
# cost records, whether follow-up is complete (died within the window, or the last visit took place),
# and the time follow-up ends inside the window. Values are NA where an item is missing or the visit
# never happened; `happened_12`/`happened_24` tell the two apart.
trial_wide <- function(tr, v, years = 2) {
  w <- data.frame(patient_id = tr$patient_id, arm = tr$arm, rx = tr$rx, age10 = tr$age10, egfr10 = tr$egfr10)
  for (m in c(0, 12, 24)) {
    s <- v[v$visit_month == m, ]
    i <- match(w$patient_id, s$patient_id)
    w[[paste0("happened_", m)]] <- !is.na(i)
    w[[paste0("u", m)]] <- s$utility[i]
    if (m > 0) { w[[paste0("c", m)]] <- s$cost_12m[i]; w[[paste0("dial", m)]] <- ifelse(is.na(i), 0, s$dialysis_years[i]) }
  }
  w$t_death <- ifelse(tr$died, tr$t_end, NA)
  w$died_in <- !is.na(w$t_death) & w$t_death < years
  w$complete <- w$died_in | w[[paste0("happened_", 12 * years)]]
  w$t_stop <- ifelse(w$died_in, w$t_death, pmin(tr$t_end, years))     # where follow-up ends inside the window
  w$kf12 <- tr$kf & tr$t_kf <= 1
  w$kf24 <- tr$kf & tr$t_kf <= 2
  w
}

# Patient-level QALYs and costs over the window. A year lived whole: trapezoid between the two visits.
# The year someone dies: the last utility, carried to the date of death. Costs: the 12-month records of
# the years lived whole (the trial has no record for the year a patient dies).
patient_outcomes <- function(w, years = 2) {
  q <- 0; cst <- 0
  for (j in seq_len(years)) {
    a <- j - 1
    ua <- w[[paste0("u", 12 * a)]]; ub <- w[[paste0("u", 12 * j)]]
    alive_end <- is.na(w$t_death) | w$t_death >= j
    alive_start <- is.na(w$t_death) | w$t_death >= a
    q <- q + ifelse(alive_end, (ua + ub) / 2, ifelse(alive_start, ua * (w$t_death - a), 0))
    cst <- cst + ifelse(alive_end, w[[paste0("c", 12 * j)]], 0)
  }
  data.frame(qaly = q, cost = cst)
}
```

```r
# Day 53.2: patient-level QALYs and costs over two years, for four kinds of patient: followed for two
# years, died in the second year, censored at the data cut, and a missing questionnaire.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr)
w <- trial_wide(tr, v)
o <- patient_outcomes(w)
pick <- c(which(w$happened_24 & !is.na(w$u24) & !is.na(w$c24) & !is.na(w$u12))[1],
          which(w$died_in & w$t_death > 1)[1],
          which(!w$complete)[1],
          which(w$happened_24 & is.na(w$u12))[1])
show <- cbind(w[pick, c("patient_id", "arm", "u0", "u12", "u24", "c12", "c24", "t_death", "t_stop", "complete")], round(o[pick, ], 3))
show$t_death <- round(show$t_death, 2); show$t_stop <- round(show$t_stop, 2)
show[, c("u0", "u12", "u24")] <- round(show[, c("u0", "u12", "u24")], 3)
options(width = 130)
print(show, row.names = FALSE)
cat(sprintf("\nall patients: %d; complete two-year follow-up %d (%d died, %d seen at 24 months); censored %d\n",
            nrow(w), sum(w$complete), sum(w$died_in), sum(w$complete & !w$died_in), sum(!w$complete)))
cat(sprintf("complete follow-up but a questionnaire or cost record missing: %d\n",
            sum(w$complete & is.na(o$qaly + o$cost))))
```

```text
 patient_id     arm    u0   u12   u24     c12      c24 t_death t_stop complete  qaly     cost
      T0010 renavex 0.846 0.763 0.808 4187.16  2801.99      NA   2.00     TRUE 1.590  6989.15
      T0009 placebo 0.866 0.910    NA  567.06       NA    1.58   1.58     TRUE 1.415   567.06
      T0001 renavex 0.949 0.949    NA 3437.34       NA      NA   1.57    FALSE    NA       NA
      T0003 placebo 0.667    NA 0.885 4235.89 12030.70      NA   2.00     TRUE    NA 16266.59

all patients: 3000; complete two-year follow-up 1894 (159 died, 1735 seen at 24 months); censored 1106
complete follow-up but a questionnaire or cost record missing: 762
```

T0010 was followed for two years with every record. T0009 died at 1.58 years, so the second year adds 0.91 × 0.58 QALYs and no recorded cost. T0001 was randomized in August 2022 and the data cut came after 1.57 years, so their two-year totals are unknown, not zero. T0003's 12-month questionnaire is missing, so their QALYs are unknown although their follow-up is complete. Of 3,000 patients, 1,894 have complete two-year follow-up, and 762 of those are missing at least one record.

---

## 53.3 Censored and missing are different problems (35 min)

Two different things make a patient's totals unknown, and they need different fixes:

- **Censoring:** follow-up stopped before two years (data cut or withdrawal). Everything after is unobserved.
- **Missing records:** the patient was followed, but a questionnaire or cost record is blank.

```r
# Day 53.3: why follow-up stops, and whether that depends on health. Censoring at the data cut depends on
# when a patient was randomized; a missing questionnaire depends on how unwell the patient was.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr)
w <- trial_wide(tr, v)
w$randomized <- as.Date(tr$randomized)
cat("End of follow-up for patients censored within two years:\n")
print(table(tr$end_reason[!w$complete]))
cat(sprintf("\nrandomized before 2022-03-01: %.1f%% complete; after: %.1f%%\n",
            100 * mean(w$complete[w$randomized < as.Date("2022-03-01")]), 100 * mean(w$complete[w$randomized >= as.Date("2022-03-01")])))
cat(sprintf("baseline utility: complete %.3f, censored %.3f\n", mean(w$u0[w$complete]), mean(w$u0[!w$complete])))
cat(sprintf("24-month questionnaire missing, by 12-month utility: below 0.7 %.1f%%, 0.7 and above %.1f%%\n",
            100 * mean(is.na(w$u24[w$happened_24 & w$u12 < 0.7 & !is.na(w$u12)])),
            100 * mean(is.na(w$u24[w$happened_24 & w$u12 >= 0.7 & !is.na(w$u12)]))))
wt <- ipcw(w)
for (a in c("placebo", "renavex")) {
  s <- w$arm == a
  km <- survfit(Surv(w$t_stop[s], !w$complete[s]) ~ 1)
  cat(sprintf("%-8s K(1) = %.3f, K(2) = %.3f; weights %.2f to %.2f, sum %.0f of %d patients\n", a,
              summary(km, times = 1)$surv, summary(km, times = 1.999)$surv, min(wt[s & wt > 0]), max(wt[s]), sum(wt[s]), sum(s)))
}
```

```text
End of follow-up for patients censored within two years:

data cut withdrew 
     937      169 

randomized before 2022-03-01: 94.3% complete; after: 5.2%
baseline utility: complete 0.810, censored 0.817
24-month questionnaire missing, by 12-month utility: below 0.7 44.3%, 0.7 and above 13.1%
placebo  K(1) = 0.966, K(2) = 0.604; weights 1.00 to 1.65, sum 1485 of 1485 patients
renavex  K(1) = 0.970, K(2) = 0.622; weights 1.00 to 1.61, sum 1515 of 1515 patients
```

Censoring here is almost entirely the data cut. Whether a patient was censored depends on *when* they were randomized (94% of those randomized before March 2022 are complete, 5% after) and not on how well they were: baseline utilities are 0.810 and 0.817. That is the assumption the weights in 53.4 need, that censoring is independent of outcomes given what you condition on.

Missing records are different. A patient whose 12-month utility was below 0.7 skipped the 24-month questionnaire three times as often (44% vs 13%). So the patients with complete records are healthier than those without. That calls for multiple imputation using earlier values (Day 18), not weighting by time.

---

## 53.4 Inverse probability of censoring weights (40 min)

Why not just average the patients with complete follow-up? Because "complete" over-represents deaths. A patient who dies at month 8 is always complete, but a survivor is complete only if randomized early enough. Simply dropping the censored patients would tilt the sample towards those who died. Long survival and its costs are exactly what censoring hides.

The fix (Bang and Tsiatis, *Biometrika* 2000) weights each patient with complete follow-up by the inverse of the probability that they would remain uncensored until their follow-up ended:

$$\hat\mu = \frac{\sum_i \Delta_i\, C_i / \hat K(T_i^-)}{\sum_i \Delta_i / \hat K(T_i^-)}$$

Here Δ is 1 if follow-up is complete, C is the patient's cost (or QALYs), T is death or two years, whichever comes first, and K is the Kaplan–Meier curve of *remaining uncensored*, estimated by arm with censoring as the "event". A death at month 8 gets weight close to 1, because almost nobody is censored that early. A survivor seen at 24 months gets about 1.6, standing in for the patients who would have been seen had the data cut come later. Dividing by the sum of the weights rather than by n is the Hájek form, which is a little more stable.

```r
# Inverse probability of censoring weights (Bang and Tsiatis 2000, "simple weighted" estimator): patients
# with complete follow-up get 1 / K(t-), K the Kaplan-Meier curve of staying uncensored (by arm), t the
# time their follow-up ends; censored patients get 0.
ipcw <- function(w, years = 2) {
  cens <- !w$complete
  wt <- numeric(nrow(w))
  for (a in unique(w$arm)) {
    s <- w$arm == a
    km <- survfit(Surv(w$t_stop[s], cens[s]) ~ 1)
    t_end <- ifelse(w$died_in[s], w$t_death[s], years) - 1e-9          # K just before follow-up ends
    k <- summary(km, times = t_end, extend = TRUE)$surv
    wt[s] <- ifelse(w$complete[s], 1 / k, 0)
  }
  wt
}
```

The weights in 53.3 run from 1.00 to 1.65 and sum to each arm's number of randomized patients, as they should. Lin's partitioned estimator (Lin et al., *Biometrics* 1997) is an alternative. It splits the window into intervals and combines each interval's mean cost with Kaplan–Meier survival. Both need censoring to be independent, and both use the patients who died.

---

## 53.5 Impute, then weight (40 min)

Combine the two fixes. Impute the missing records for every visit that took place, by chained equations, using arm, age, eGFR, kidney failure and dialysis time, and the other utilities and costs. Then apply the censoring weights to each completed data set, and average the estimates over the imputations.

```r
# Multiple imputation of missing questionnaires and cost records, for visits that took place only
# (mice, predictive mean matching). Returns a list of completed wide data sets.
impute_items <- function(w, m = 10, seed = 2026) {
  cols <- c("rx", "age10", "egfr10", "kf12", "kf24", "dial12", "dial24", "u0", "u12", "u24", "c12", "c24")
  d <- w[cols]; d$kf12 <- as.numeric(d$kf12); d$kf24 <- as.numeric(d$kf24)
  where <- is.na(d)
  where[, c("u12", "c12")] <- where[, c("u12", "c12")] & w$happened_12
  where[, c("u24", "c24")] <- where[, c("u24", "c24")] & w$happened_24
  imp <- mice::mice(d, m = m, where = where, method = "pmm", maxit = 10, seed = seed, printFlag = FALSE)
  lapply(seq_len(m), function(i) { x <- w; x[cols] <- mice::complete(imp, i); x })
}

# Mean QALYs and costs per arm, and the increments (Renavex minus placebo), with weights `wt`.
arm_means <- function(o, arm, wt = rep(1, length(arm))) {
  ok <- wt > 0 & !is.na(o$qaly) & !is.na(o$cost)
  m <- sapply(c("placebo", "renavex"), function(a) {
    s <- ok & arm == a
    c(qaly = sum(wt[s] * o$qaly[s]) / sum(wt[s]), cost = sum(wt[s] * o$cost[s]) / sum(wt[s]), n = sum(s))
  })
  c(qaly_placebo = m["qaly", 1], qaly_renavex = m["qaly", 2], cost_placebo = m["cost", 1], cost_renavex = m["cost", 2],
    d_qaly = m["qaly", 2] - m["qaly", 1], d_cost = m["cost", 2] - m["cost", 1], n = sum(m["n", ]))
}
```

```r
# Day 53.5: two-year costs and QALYs per arm, four ways:
#   complete case        patients seen at 24 months with every record (deaths and censored left out)
#   IPCW, complete items complete follow-up weighted by 1/K, but only patients with every record
#   MI, survivors        missing records imputed, patients seen at 24 months only (as on Day 18)
#   MI + IPCW            missing records imputed, then complete follow-up (deaths included) weighted by 1/K
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr)
w <- trial_wide(tr, v)
o <- patient_outcomes(w)
survivors <- as.numeric(w$happened_24 & !w$died_in)
imps <- impute_items(w, m = 20)
res <- rbind(
  "complete case" = arm_means(o, w$arm, survivors),
  "IPCW, complete items" = arm_means(o, w$arm, ipcw(w)),
  "MI, survivors" = rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x), x$arm, survivors))),
  "MI + IPCW" = rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x), x$arm, ipcw(x)))))
res <- data.frame(method = rownames(res), res, row.names = NULL)
res$icer <- res$d_cost / res$d_qaly
write.csv(res, "docs/m5_within_trial.csv", row.names = FALSE)
cat(sprintf("%-22s%6s%9s%9s%9s%10s%10s%9s%10s\n", "method", "n", "QALY P", "QALY R", "dQALY", "cost P", "cost R", "dCost", "ICER"))
for (i in seq_len(nrow(res))) with(res[i, ], cat(sprintf("%-22s%6d%9.3f%9.3f%9.4f%10s%10s%9s%10s\n", method, n, qaly_placebo,
                                                          qaly_renavex, d_qaly, dollars(cost_placebo), dollars(cost_renavex), dollars(d_cost), dollars(icer))))
```

```text
method                     n   QALY P   QALY R    dQALY    cost P    cost R    dCost      ICER
complete case            991    1.668    1.706   0.0386     9,740    12,663    2,923    75,802
IPCW, complete items    1132    1.580    1.630   0.0493     8,908    11,923    3,015    61,208
MI, survivors           1735    1.555    1.602   0.0476    12,279    14,708    2,430    51,035
MI + IPCW               1876    1.512    1.559   0.0466    11,675    14,151    2,476    53,140
```

The four estimates tell a story:

- **Complete case** keeps 991 healthy, surviving patients with every record. It has the highest QALYs, the lowest costs and an ICER of $75,802.
- **Weighting alone** brings back the deaths, but still only patients with every record.
- **Imputation alone** brings back the incomplete records of survivors (Day 18's analysis), and costs rise by $2,000 to $2,500 per arm over the complete case.
- **MI + IPCW** uses 1,876 patients and represents all 3,000: QALYs 1.512 vs 1.559 (+0.047), costs $11,675 vs $14,151 (+$2,476), and $53,140 per QALY over two years.

A two-year ICER is not the lifetime ICER of Renavex against standard care ($10,163 undiscounted, Day 43). Two years capture Renavex's cost every year but hardly any of the dialysis it delays. That is why the reference case needs a lifetime model, and why the model's first two years should match this table.

**Try it (15 min).** Repeat the four estimates over one year.

<details><summary>Solution</summary>

```r
# Day 53 Try it: the same four estimates over one year instead of two. Almost everyone reached the
# 12-month visit before the data cut, so censoring matters much less; missing records still matter.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr)
w <- trial_wide(tr, v, years = 1)
o <- patient_outcomes(w, years = 1)
surv <- as.numeric(w$happened_12 & !w$died_in)
imps <- impute_items(w, m = 10)
res <- rbind("complete case" = arm_means(o, w$arm, surv), "IPCW, complete items" = arm_means(o, w$arm, ipcw(w, 1)),
             "MI, survivors" = rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x, 1), x$arm, surv))),
             "MI + IPCW" = rowMeans(sapply(imps, function(x) arm_means(patient_outcomes(x, 1), x$arm, ipcw(x, 1)))))
cat(sprintf("censored within one year: %d of %d\n", sum(!w$complete), nrow(w)))
for (i in seq_len(nrow(res))) cat(sprintf("%-22s n %5d  QALYs %.3f / %.3f  costs %s / %s\n", rownames(res)[i], res[i, "n"],
                                          res[i, "qaly_placebo"], res[i, "qaly_renavex"], dollars(res[i, "cost_placebo"]), dollars(res[i, "cost_renavex"])))
```

```text
censored within one year: 95 of 3000
complete case          n  2118  QALYs 0.822 / 0.838  costs 4,656 / 5,920
IPCW, complete items   n  2203  QALYs 0.805 / 0.821  costs 4,459 / 5,721
MI, survivors          n  2545  QALYs 0.806 / 0.819  costs 4,632 / 6,178
MI + IPCW              n  2630  QALYs 0.792 / 0.805  costs 4,468 / 6,003
```

Only 95 patients are censored within a year, so weighting changes little. Imputation still matters, because records went missing at 12 months too. The longer the window, the more censoring there is to correct.

</details>

---

## 53.6 Censored is not zero (20 min)

**Bug of the day.** The analyst sums whatever was recorded for every patient randomized, so a patient censored after one year has no QALYs and no costs in year two.

```r
# Day 53.6 bug: summing whatever was recorded for every randomized patient, so a patient censored at the
# data cut after one year counts as having no QALYs and no costs in the second year.
source("r/econ.R")
tr <- trial_load(); v <- trial_visits(tr)
w <- trial_wide(tr, v)
x <- w
for (m in c("u12", "u24", "c12", "c24")) x[[m]][!x[[sub("[uc]", "happened_", m)]]] <- 0     # never seen = 0
o <- patient_outcomes(x)
r <- arm_means(o, x$arm)
ok <- read.csv("docs/m5_within_trial.csv"); ok <- ok[ok$method == "MI + IPCW", ]
cat(sprintf("censored as zero: QALYs %.3f / %.3f, costs %s / %s (%d patients with every record)\n",
            r[["qaly_placebo"]], r[["qaly_renavex"]], dollars(r[["cost_placebo"]]), dollars(r[["cost_renavex"]]), r[["n"]]))
cat(sprintf("MI + IPCW:        QALYs %.3f / %.3f, costs %s / %s\n", ok$qaly_placebo, ok$qaly_renavex,
            dollars(ok$cost_placebo), dollars(ok$cost_renavex)))
```

```text
censored as zero: QALYs 1.351 / 1.423, costs 6,520 / 8,867 (1981 patients with every record)
MI + IPCW:        QALYs 1.512 / 1.559, costs 11,675 / 14,151
```

Both arms lose about 0.15 QALYs and $5,200. The increments move too (from +0.047 to +0.072 QALYs), and by how much depends on when the data cut happened, which has nothing to do with Renavex. Unobserved is not zero. The only zeros in a within-trial analysis are after death.

---

## 53.7 Truth check (25 min)

The complete visit file (data/truth) has every visit for every patient while alive, with every record. Compute the same estimand for all 3,000 patients.

```r
# Day 53 truth check: the same two-year QALYs and costs computed from the complete visits (every visit while
# alive, every record) for all 3,000 patients, against each estimate in docs/m5_within_trial.csv.
source("r/econ.R")
tr <- trial_load()
et <- read.csv("data/truth/trial_event_times.csv")
et <- et[match(tr$patient_id, et$patient_id), ]
tt <- tr                                                      # follow-up never stops early in the full data
tt$died <- et$t_death < 2
tt$t_end <- ifelse(tt$died, et$t_death, 2.5)
tt$kf <- !is.na(et$t_kidney_failure) & et$t_kidney_failure < tt$t_end
tt$t_kf <- ifelse(tt$kf, et$t_kidney_failure, tt$t_end)
wf <- trial_wide(tt, trial_visits(tt, file = "data/truth/trial_visits_complete.csv"))
truth <- arm_means(patient_outcomes(wf), wf$arm)
r <- read.csv("docs/m5_within_trial.csv")
cat(sprintf("%-22s%9s%9s%9s%10s%10s%9s%10s\n", "", "QALY P", "QALY R", "dQALY", "cost P", "cost R", "dCost", "ICER"))
for (i in seq_len(nrow(r))) with(r[i, ], cat(sprintf("%-22s%9.3f%9.3f%9.4f%10s%10s%9s%10s\n", method, qaly_placebo, qaly_renavex,
                                                      d_qaly, dollars(cost_placebo), dollars(cost_renavex), dollars(d_cost), dollars(icer))))
cat(sprintf("%-22s%9.3f%9.3f%9.4f%10s%10s%9s%10s\n", "truth (complete data)", truth[["qaly_placebo"]], truth[["qaly_renavex"]],
            truth[["d_qaly"]], dollars(truth[["cost_placebo"]]), dollars(truth[["cost_renavex"]]), dollars(truth[["d_cost"]]),
            dollars(truth[["d_cost"]] / truth[["d_qaly"]])))

# Where the remaining gap comes from: IPCW applied to the complete records of the same completers, and
# the complete-data costs of the patients the data cut censored.
w <- trial_wide(tr, trial_visits(tr))
of <- patient_outcomes(wf)
ic <- arm_means(of, wf$arm, ipcw(w))
cat(sprintf("%-22s%9.3f%9.3f%9.4f%10s%10s%9s\n", "IPCW, no missing data", ic[["qaly_placebo"]], ic[["qaly_renavex"]], ic[["d_qaly"]],
            dollars(ic[["cost_placebo"]]), dollars(ic[["cost_renavex"]]), dollars(ic[["d_cost"]])))
for (a in c("placebo", "renavex")) {
  s <- wf$arm == a
  cat(sprintf("%-8s complete-data cost, censored %s vs completers %s (t-test p = %.3f)\n", a, dollars(mean(of$cost[s & !w$complete])),
              dollars(mean(of$cost[s & w$complete])), t.test(of$cost[s & !w$complete], of$cost[s & w$complete])$p.value))
}
```

```text
                         QALY P   QALY R    dQALY    cost P    cost R    dCost      ICER
complete case             1.668    1.706   0.0386     9,740    12,663    2,923    75,802
IPCW, complete items      1.580    1.630   0.0493     8,908    11,923    3,015    61,208
MI, survivors             1.555    1.602   0.0476    12,279    14,708    2,430    51,035
MI + IPCW                 1.512    1.559   0.0466    11,675    14,151    2,476    53,140
truth (complete data)     1.494    1.549   0.0548    12,442    14,637    2,194    40,031
IPCW, no missing data     1.498    1.546   0.0478    11,562    14,168    2,606
placebo  complete-data cost, censored 14,388 vs completers 11,271 (t-test p = 0.014)
renavex  complete-data cost, censored 15,943 vs completers 13,896 (t-test p = 0.056)
```

Read it in two steps:

1. **Imputation did its job.** IPCW applied to the *complete* records of the same completers gives 1.498 / 1.546 QALYs and $11,562 / $14,168. MI + IPCW, which had to impute 762 patients' records, gives 1.512 / 1.559 and $11,675 / $14,151. The remaining 0.014 in QALYs is the part of the questionnaire missingness that depends on the patient's health *at the missed visit* (Day 18's MNAR component), which no imputation from observed data can recover.
2. **The rest is chance.** Censoring here is independent of health by construction. Yet the 1,106 censored patients happen to have higher complete-data costs than the completers (placebo $14,388 vs $11,271, p = 0.014). With dialysis years costing $60,000, a few patients move a mean. So all 3,000 patients' true means differ from what any estimator using the completers can see. The truth ICER is $40,031, against $53,140. Day 54's bootstrap shows how wide the interval around $53,140 is. The answer is very wide.

The complete-case estimate is wrong for a reason that has nothing to do with chance: it is $75,802 because it studies a healthier, surviving subset.

---

## 53.8 Mini-project: the results table (30 min)

Write the within-trial results table, with the primary method stated, as the base for Day 54.

```r
# Day 53.7 mini-project: the within-trial results table, as the base for Day 54's bootstrap, and a figure
# of how much the handling of censoring and missing data moves each arm's means.
source("r/econ.R")
suppressPackageStartupMessages(library(ggplot2))
r <- read.csv("docs/m5_within_trial.csv")
f <- function(x) trimws(dollars(x))
md <- c("# Two-year within-trial results, Renavex vs placebo (course exercise)", "",
        "Undiscounted (the window is two years), trial costs in the trial's own dollars. Course data: invented.", "",
        "| Method | Patients | QALYs placebo | QALYs Renavex | Increment | Costs placebo | Costs Renavex | Increment | ICER |",
        "|---|---|---|---|---|---|---|---|---|",
        sprintf("| %s | %d | %.3f | %.3f | %.4f | %s | %s | %s | %s |", r$method, r$n, r$qaly_placebo, r$qaly_renavex, r$d_qaly,
                f(r$cost_placebo), f(r$cost_renavex), f(r$d_cost), f(r$icer)), "",
        "Primary analysis: MI + IPCW (missing records imputed by chained equations, 20 imputations; complete follow-up weighted by the inverse probability of remaining uncensored, by arm). Uncertainty: Day 54.")
writeLines(md, "docs/m5_within_trial.md")
cat(md, sep = "\n")
long <- rbind(data.frame(method = r$method, arm = "placebo", qaly = r$qaly_placebo, cost = r$cost_placebo),
              data.frame(method = r$method, arm = "Renavex", qaly = r$qaly_renavex, cost = r$cost_renavex))
long$method <- factor(long$method, levels = r$method)
g <- ggplot(long, aes(qaly, cost, colour = method, shape = arm)) + geom_point(size = 3.5) +
  geom_line(aes(group = method), linewidth = 0.4) +
  scale_y_continuous(labels = function(x) paste0("$", format(x, big.mark = ",", scientific = FALSE))) +
  labs(x = "mean QALYs over two years", y = "mean costs over two years", colour = NULL, shape = NULL,
       title = "Leaving out deaths and incomplete records makes both arms look healthier and cheaper") +
  theme_minimal(base_size = 12)
ggsave("figures/day53_within_trial.png", g, width = 9, height = 5.2, dpi = 110)
```

```markdown
# Two-year within-trial results, Renavex vs placebo (course exercise)

Undiscounted (the window is two years), trial costs in the trial's own dollars. Course data: invented.

| Method | Patients | QALYs placebo | QALYs Renavex | Increment | Costs placebo | Costs Renavex | Increment | ICER |
|---|---|---|---|---|---|---|---|---|
| complete case | 991 | 1.668 | 1.706 | 0.0386 | 9,740 | 12,663 | 2,923 | 75,802 |
| IPCW, complete items | 1132 | 1.580 | 1.630 | 0.0493 | 8,908 | 11,923 | 3,015 | 61,208 |
| MI, survivors | 1735 | 1.555 | 1.602 | 0.0476 | 12,279 | 14,708 | 2,430 | 51,035 |
| MI + IPCW | 1876 | 1.512 | 1.559 | 0.0466 | 11,675 | 14,151 | 2,476 | 53,140 |

Primary analysis: MI + IPCW (missing records imputed by chained equations, 20 imputations; complete follow-up weighted by the inverse probability of remaining uncensored, by arm). Uncertainty: Day 54.
```

![Mean QALYs and costs per arm under each method; complete case sits far to the healthier, cheaper side](figures/day53_within_trial.png)

> **Why it matters at work:** trial-based CEAs alongside Canadian trials (the CCTG, PHRI and CIHR-funded networks), and the within-trial analyses manufacturers present beside their models, are judged on how they handle censoring and missing data. Reviewers ask "what share of costs was imputed?" and "how was administrative censoring handled?". A complete-case analysis is hard to defend as the primary analysis.
>
> **Where you'll meet this:** economic evaluations alongside randomized trials (ISPOR's good research practices for CEA alongside clinical trials); Willan and Briggs, *Statistical Analysis of Cost-effectiveness Data*

---

## 53.9 Check it in Python (10 min)

```python
"""Day 53: the 'IPCW, complete items' estimate recomputed in Python with a hand-written Kaplan-Meier curve."""

import numpy as np
import pandas as pd

YEAR = 365.25
tr = pd.read_csv("data/renavex_trial.csv")
v = pd.read_csv("data/renavex_trial_visits.csv")
d0 = pd.to_datetime(tr.randomized)
t_death = (pd.to_datetime(tr.death_date) - d0).dt.days / YEAR
t_last = (pd.to_datetime(tr.last_contact) - d0).dt.days / YEAR
t_end = np.maximum(np.where(t_death.notna(), t_death, t_last), 1 / YEAR)
w = pd.DataFrame({"patient_id": tr.patient_id, "arm": tr.arm, "t_death": t_death})
lv = np.array([0.0389, 0.0458, 0.0195, 0.0444, 0.0376]); l45 = np.array([0.0510, 0.0584, 0.1103, 0.1409, 0.1277])
q = v[["mo", "sc", "ua", "pd", "ad"]].to_numpy()
v["u"] = 1.1351 - q @ lv - (q >= 4) @ l45 + 0.0085 * np.maximum((q >= 4).sum(1) - 1, 0) ** 2
for m in (0, 12, 24):
    s = v[v.visit_month == m].set_index("patient_id")
    w[f"seen{m}"] = w.patient_id.isin(s.index)
    w[f"u{m}"] = w.patient_id.map(s.u)
    w[f"c{m}"] = w.patient_id.map(s.cost_12m)
died_in = w.t_death.notna() & (w.t_death < 2)
complete = died_in | w.seen24
t_stop = np.where(died_in, w.t_death, np.minimum(t_end, 2))
qaly = np.zeros(len(w)); cost = np.zeros(len(w))
for j in (1, 2):
    ua, ub = w[f"u{12 * (j - 1)}"], w[f"u{12 * j}"]
    alive_end = w.t_death.isna() | (w.t_death >= j)
    alive_start = w.t_death.isna() | (w.t_death >= j - 1)
    qaly += np.where(alive_end, (ua + ub) / 2, np.where(alive_start, ua * (w.t_death - (j - 1)), 0))
    cost += np.where(alive_end, w[f"c{12 * j}"], 0)
out = {}
for arm in ("placebo", "renavex"):
    s = (w.arm == arm).to_numpy()
    t, c = t_stop[s], (~complete).to_numpy()[s]
    times = np.sort(np.unique(t[c]))
    surv = np.cumprod([1 - ((t == x) & c).sum() / (t >= x).sum() for x in times])
    end = np.where(died_in[s], w.t_death[s], 2) - 1e-9
    k = np.array([surv[times <= e][-1] if (times <= e).any() else 1.0 for e in end])
    wt = np.where(complete[s], 1 / k, 0)
    ok = (wt > 0) & ~np.isnan(qaly[s] + cost[s])
    out[arm] = (np.sum(wt[ok] * qaly[s][ok]) / wt[ok].sum(), np.sum(wt[ok] * cost[s][ok]) / wt[ok].sum())
print(f"IPCW, complete items: QALYs {out['placebo'][0]:.3f} / {out['renavex'][0]:.3f}, "
      f"costs {out['placebo'][1]:,.0f} / {out['renavex'][1]:,.0f}")
```

```text
IPCW, complete items: QALYs 1.580 / 1.630, costs 8,908 / 11,923
```

It matches the R estimate 'IPCW, complete items' exactly, with a hand-written Kaplan–Meier curve.

### 53.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 53: within-trial costs and QALYs with censoring weights and multiple imputation"
```

### Day 53 checklist

- [ ] I compute patient-level QALYs and costs over a window, with zeros only after death
- [ ] I tell censoring (follow-up stopped) from missing records (follow-up but a blank), and check what each depends on
- [ ] I weight complete follow-up by 1 / K(T−), with K the Kaplan–Meier curve of remaining uncensored
- [ ] I impute missing records first, then weight, and average over imputations
- [ ] I can explain why the complete-case ICER is biased and the remaining gap to the truth is chance

## Bloc français (30 min)

**Thème : l'analyse coût-efficacité fondée sur un essai.**

> L'analyse porte sur les patients de l'essai, sur deux ans. La censure administrative dépend de la date de randomisation, et non de l'état de santé; on la corrige par la pondération par l'inverse de la probabilité de censure. Les questionnaires manquants dépendent de l'état de santé; on les traite par imputation multiple. L'analyse des cas complets surestime les AVAQ et sous-estime les coûts.

| Français | English |
|---|---|
| l'analyse fondée sur un essai | the within-trial (trial-based) analysis |
| la censure administrative | administrative censoring |
| la date de fin de collecte (la date de gel) | the data cut |
| le retrait de l'étude | withdrawal |
| la pondération par l'inverse de la probabilité de censure | inverse probability of censoring weighting |
| l'imputation multiple par équations chaînées | multiple imputation by chained equations |
| l'analyse des cas complets | complete-case analysis |
| la donnée manquante | the missing value |
| l'estimateur de Kaplan-Meier | the Kaplan-Meier estimator |
| la fenêtre de suivi | the follow-up window |
| le coût moyen par patient | the mean cost per patient |
| l'intervalle de confiance | the confidence interval |

**Exercices**

1. Translate: "A censored patient is not a patient with zero costs."
2. Translate: « Les patients décédés au cours de la première année ont un suivi complet. »
3. In three French sentences, explain to a reviewer why you weighted for censoring and imputed the missing questionnaires.

<details><summary>Réponses</summary>

1. *Un patient censuré n'est pas un patient dont les coûts sont nuls.*
2. "Patients who died during the first year have complete follow-up."
3. Example: *La censure vient surtout de la date de fin de collecte et ne dépend pas de l'état de santé; nous l'avons corrigée par la pondération par l'inverse de la probabilité de censure. Les questionnaires manquaient plus souvent chez les patients en moins bonne santé, ce dont l'imputation multiple tient compte à partir des valeurs antérieures. L'analyse des cas complets aurait donné un ratio d'environ 75 800 $ par AVAQ, contre environ 53 100 $ avec nos méthodes.*

</details>
