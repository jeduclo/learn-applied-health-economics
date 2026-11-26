# DAY 7 — Costing from Administrative Data

Cost-effectiveness analysis, budget impact and burden-of-illness studies all need the same thing: what did these people cost the payer? Today you turn every hospital stay, physician claim and public drug claim into a cost item in a common currency, 2025 dollars. Then you cost the base cohort in the year before its index date and in its 2025 follow-up, and look at the shape of the costs. That shape (most people cheap, a few very expensive) drives the statistics of Module 2.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 7.1 Whose costs? Perspective and components |
| 0:40 – 1:20 | 7.2 Prices change: unit costs by year and inflation |
| 1:20 – 1:35 | Break |
| 1:35 – 2:25 | 7.3 Cost items in the warehouse |
| 2:25 – 3:10 | 7.4 Costing the cohort |
| 3:10 – 3:25 | Break |
| 3:25 – 3:45 | 7.5 The wrong column for the perspective |
| 3:45 – 4:45 | 7.6 Mini-project: how are costs distributed? |
| 4:45 – 5:00 | 7.7 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 7.1 Whose costs? Perspective and components (40 min)

The **perspective** decides which costs count. CDA-AMC's reference case takes the view of the **publicly funded health care payer**. INESSS also asks about wider societal costs in some evaluations, and Module 5 covers both. In Corridor Health, the public payer pays for three things:

| Component | Source | Public payer cost | Not the public payer's |
|---|---|---|---|
| Hospital stays | `fct_hospital_stays` | RIW × cost per weighted case (Day 3) | — |
| Physician services | `fct_physician_claims` | `paid_amount` | — |
| Prescription drugs | `fct_drug_dispensations` | `plan_paid` | `patient_paid` (deductibles, co-payments) |

What administrative data do not show at all: drugs paid by private plans, out-of-pocket care, home care and long-term care (in this course), and time lost from work. A societal analysis would need other sources for these.

Two rules keep a costing honest:

1. **One perspective per analysis.** Do not add patients' co-payments to the payer's costs "to be complete". That answers a different question.
2. **Date every cost.** Costs belong to the window in which they happened, and to the price year in which they were paid.

---

## 7.2 Prices change: unit costs by year and inflation (40 min)

Day 3 priced every stay with the 2024 cost per weighted case (CPWC). That was fine for one year. Across 2019–2025 it is wrong twice over: a 2019 stay was cheaper in 2019 dollars, and 2019 dollars bought more than 2025 dollars. The generator now adds `cpwc_by_year.csv` and `cpi_health.csv` (course values, shaped like a health price index):

$$
\text{cost}_{2025\,\$} = \text{cost}_{\text{year } y} \times \frac{\text{CPI}_{2025}}{\text{CPI}_{y}}
$$

```text
python data/make_data.py       # adds the two small tables; every earlier file is unchanged
```

```python
"""Day 7.2: prices change - one stay, priced in its own year and in 2025 dollars."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
print("--- Cost per weighted case by year, and the health price index")
show(con, """
    SELECT c.year, any_value(c.cost_per_weighted_case) FILTER (c.province = 'ON') AS cpwc_on,
           any_value(c.cost_per_weighted_case) FILTER (c.province = 'QC') AS cpwc_qc, any_value(p.index) AS cpi,
           round((SELECT index FROM stg_cpi_health WHERE year = 2025) / any_value(p.index), 4) AS to_2025_dollars
    FROM stg_cpwc_by_year c JOIN stg_cpi_health p USING (year) GROUP BY 1 ORDER BY 1""")

print("\n--- The same kind of stay (heart failure, Ontario, RIW 1.5) in different years")
show(con, """
    SELECT c.year, 1.5 AS riw, round(1.5 * c.cost_per_weighted_case, 2) AS cost_that_year,
           round(1.5 * c.cost_per_weighted_case * (SELECT index FROM stg_cpi_health WHERE year = 2025) / p.index, 2)
               AS cost_in_2025_dollars,
           round(1.5 * (SELECT cost_per_weighted_case FROM stg_cpwc_by_year WHERE province = 'ON' AND year = 2024), 2)
               AS day3_constant_price
    FROM stg_cpwc_by_year c JOIN stg_cpi_health p USING (year) WHERE c.province = 'ON' ORDER BY 1""")
```

```text
--- Cost per weighted case by year, and the health price index
 year  cpwc_on  cpwc_qc   cpi  to_2025_dollars
 2019     5950     5620 131.4           1.1674
 2020     6080     5730 133.2           1.1517
 2021     6210     5850 135.9           1.1288
 2022     6420     6050 141.3           1.0856
 2023     6630     6250 146.1           1.0500
 2024     6800     6400 149.8           1.0240
 2025     6960     6560 153.4           1.0000

--- The same kind of stay (heart failure, Ontario, RIW 1.5) in different years
 year  riw  cost_that_year  cost_in_2025_dollars  day3_constant_price
 2019  1.5            8925              10419.29                10200
 2020  1.5            9120              10503.06                10200
 2021  1.5            9315              10514.50                10200
 2022  1.5            9630              10454.65                10200
 2023  1.5            9945              10441.91                10200
 2024  1.5           10200              10445.13                10200
 2025  1.5           10440              10440.00                10200
```

Pricing each stay in its own year and then inflating gives $10,419–$10,515 for the same stay in any year. Using one year's price for all years (the Day 3 shortcut) understates every stay by 2–3%. CDA-AMC asks for all costs in a single, stated price year. For real work, use Statistics Canada's consumer price index for health care (table 18-10-0004) and CIHI's published costs per weighted case for each year.

---

## 7.3 Cost items in the warehouse (50 min)

Two new dbt models put every cost in one long table, then roll it up to person-years:

```sql
-- Day 7: every cost item, from the public payer's perspective, in nominal and 2025 dollars.
-- Hospital stays are priced with the cost per weighted case of the admission year.
with cpi as (
    select year, index, (select index from {{ ref('stg_cpi_health') }} where year = 2025) / index as to_2025
    from {{ ref('stg_cpi_health') }}
),
items as (
    select h.person_id, h.province, h.admit_date as cost_date, 'hospital' as component,
           round(h.riw * c.cost_per_weighted_case, 2) as payer_cost, 0.0 as patient_cost
    from {{ ref('fct_hospital_stays') }} h
    join {{ ref('stg_cpwc_by_year') }} c on c.province = h.province and c.year = year(h.admit_date)
    union all
    select person_id, province, service_date, 'physician', paid_amount, 0.0
    from {{ ref('fct_physician_claims') }}
    union all
    select person_id, province, dispense_date, 'drug', plan_paid, patient_paid
    from {{ ref('fct_drug_dispensations') }}
)
select i.person_id, i.province, i.cost_date, year(i.cost_date) as year, i.component,
       i.payer_cost, i.patient_cost,
       round(i.payer_cost * cpi.to_2025, 2) as payer_cost_2025
from items i join cpi on cpi.year = year(i.cost_date)
```

```sql
-- Day 7: one row per person-year (fct_person_years), with public payer costs by component.
with costs as (
    select person_id, year,
           sum(payer_cost) filter (component = 'hospital')        as hospital,
           sum(payer_cost) filter (component = 'physician')       as physician,
           sum(payer_cost) filter (component = 'drug')            as drug,
           sum(payer_cost)                                         as total,
           sum(payer_cost_2025)                                    as total_2025
    from {{ ref('int_cost_items') }}
    group by all
)
select py.person_id, py.year, py.province, py.days_observed, py.died,
       coalesce(c.hospital, 0)   as hospital,
       coalesce(c.physician, 0)  as physician,
       coalesce(c.drug, 0)       as drug,
       coalesce(c.total, 0)      as total,
       coalesce(c.total_2025, 0) as total_2025
from {{ ref('fct_person_years') }} py
left join costs c using (person_id, year)
```

A cost table needs a **reconciliation test**: the items must add up, to the cent, to the claims they came from. Two singular tests check that, and that no cost falls outside an observed person-year:

```sql
-- Day 7: the cost items add up to the claims they came from (to the cent, per component).
with items as (
    select component, round(sum(payer_cost), 2) as items from {{ ref('int_cost_items') }} group by 1
),
sources as (
    select 'physician' as component, round(sum(paid_amount), 2) as source from {{ ref('fct_physician_claims') }}
    union all
    select 'drug', round(sum(plan_paid), 2) from {{ ref('fct_drug_dispensations') }}
    union all
    select 'hospital', round(sum(round(h.riw * c.cost_per_weighted_case, 2)), 2)
    from {{ ref('fct_hospital_stays') }} h
    join {{ ref('stg_cpwc_by_year') }} c on c.province = h.province and c.year = year(h.admit_date)
)
select * from items join sources using (component) where abs(items - source) > 0.01
```

Rebuild the warehouse (`dbt build --profiles-dir .` from `warehouse/`, or):

```python
"""Day 7.3: rebuild the warehouse with the cost models, and list what was built and tested.

Same as running, from the warehouse folder:   dbt build --profiles-dir .
"""

import contextlib
import io
import os
import sys

from dbt.cli.main import dbtRunner

WAREHOUSE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "warehouse")
os.chdir(WAREHOUSE_DIR)

log = io.StringIO()
with contextlib.redirect_stdout(log):          # dbt's own log has timings; we print a stable summary
    result = dbtRunner().invoke(["build", "--profiles-dir", ".", "--quiet"])
if not result.success:
    print(log.getvalue())
    sys.exit("dbt build failed")

rows = []
for r in result.result:
    node = r.node
    kind = node.resource_type.value if hasattr(node.resource_type, "value") else str(node.resource_type)
    mat = node.config.materialized if kind == "model" else ""
    rows.append((kind, mat, node.name, str(r.status)))
order = {"model": 0, "test": 1}
rows.sort(key=lambda x: (order.get(x[0], 2), x[1], x[2]))
print(f"{'type':<7}{'materialized':<14}{'name':<72}status")
for kind, mat, name, status in rows:
    print(f"{kind:<7}{mat:<14}{name[:70]:<72}{status}")
print(f"\n{sum(k == 'model' for k, *_ in rows)} models, {sum(k == 'test' for k, *_ in rows)} tests, "
      f"{sum(s not in ('success', 'pass') for *_, s in rows)} problems")
```

```text
model  table         dim_person                                                              success
model  table         fct_drug_dispensations                                                  success
model  table         fct_hospital_diagnoses                                                  success
model  table         fct_hospital_stays                                                      success
model  table         fct_person_year_costs                                                   success
model  table         fct_person_years                                                        success
model  table         fct_physician_claims                                                    success
model  table         int_cost_items                                                          success
model  table         mart_annual_summary                                                     success
model  table         stg_atc                                                                 success
model  table         stg_cci                                                                 success
model  table         stg_cci_sections                                                        success
model  table         stg_cmg                                                                 success
model  table         stg_cpi_health                                                          success
model  table         stg_cpwc_by_year                                                        success
model  table         stg_drug_plan_eligibility                                               success
model  table         stg_drug_plans                                                          success
model  table         stg_drugs                                                               success
model  table         stg_fee_codes                                                           success
model  table         stg_icd10                                                               success
model  table         stg_icd10_chapters                                                      success
model  table         stg_icd9_dx                                                             success
model  table         stg_persons                                                             success
model  table         stg_pharmacy_pricing                                                    success
model  table         stg_provinces                                                           success
model  table         stg_regions                                                             success
model  table         stg_renavex_milestones                                                  success
...
test                 cost_items_reconcile                                                    pass
...
27 models, 23 tests, 0 problems
```

```python
"""Day 7.3: the cost items table - totals by component and year, nominal and in 2025 dollars."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
print("--- Public payer spending, all of Corridor Health ($ millions)")
show(con, """
    PIVOT (SELECT year, component, sum(payer_cost) / 1e6 AS m FROM int_cost_items GROUP BY ALL)
    ON component USING round(sum(m), 2) GROUP BY year ORDER BY year""")
print("\n--- Total per person-year: nominal vs 2025 dollars")
show(con, """
    SELECT year, round(sum(total) / (sum(days_observed) / 365.25), 2) AS nominal_per_py,
           round(sum(total_2025) / (sum(days_observed) / 365.25), 2) AS dollars_2025_per_py
    FROM fct_person_year_costs GROUP BY 1 ORDER BY 1""")
print("\n--- What patients paid out of pocket for public-plan drugs ($ millions, outside the payer perspective)")
show(con, """SELECT year, round(sum(patient_cost) / 1e6, 2) AS patient_drug_costs
             FROM int_cost_items WHERE component = 'drug' GROUP BY 1 ORDER BY 1""")
```

```text
--- Public payer spending, all of Corridor Health ($ millions)
 year  drug  hospital  physician
 2019  6.59    199.27      43.83
 2020  7.70    204.21      44.41
 2021  9.14    210.10      45.28
 2022 11.18    222.37      46.82
 2023 14.19    234.27      49.36
 2024 18.11    245.24      53.46
 2025 16.75    246.62      53.43

--- Total per person-year: nominal vs 2025 dollars
 year  nominal_per_py  dollars_2025_per_py
 2019         1073.40              1253.13
 2020         1082.98              1247.22
 2021         1103.86              1246.00
 2022         1152.99              1251.73
 2023         1207.38              1267.71
 2024         1272.78              1303.37
 2025         1287.25              1287.25

--- What patients paid out of pocket for public-plan drugs ($ millions, outside the payer perspective)
 year  patient_drug_costs
 2019                5.00
 2020                5.58
 2021                6.18
 2022                6.89
 2023                7.80
 2024                8.70
 2025                8.17
```

Hospital care is close to 80% of public spending in Corridor Health, physician services about 17%, and public drug plans between 2.6% (2019) and 5.7% (2024). (Remember Day 2: most drug spending for people under 65 is private, so it is invisible here.) In nominal dollars, cost per person-year rises 20% from 2019 to 2025. In 2025 dollars it rises 3%. Most of the apparent growth is prices, not more care.

---

## 7.4 Costing the cohort (45 min)

For a cohort, costs are counted in **windows relative to each person's index date**:

- **Baseline:** the 365 days before index. This is a covariate (Module 3 adjusts for prior costs).
- **Follow-up:** from the index date to death or the end of the data. This is an outcome.

Follow-up ends early for people who die, so report costs **per person-year** as well as per person.

```python
"""Day 7: public payer costs for a cohort, over windows defined relative to each index date."""


def window_costs_sql(index_table, start, end, dollars="payer_cost_2025"):
    """Costs by component per person between `start` and `end` (SQL expressions using i.index_date
    and i.end_date), with the days each person was observed in the window.

    index_table needs person_id, index_date and end_date (last day of follow-up).
    dollars: 'payer_cost_2025' (constant 2025 dollars) or 'payer_cost' (nominal).
    """
    return f"""
    WITH i AS (SELECT person_id, index_date, end_date FROM {index_table}),
    w AS (SELECT person_id, ({start})::DATE AS w_start, least(({end})::DATE, end_date) AS w_end FROM i),
    c AS (
        SELECT w.person_id,
               sum({dollars}) FILTER (component = 'hospital')  AS hospital,
               sum({dollars}) FILTER (component = 'physician') AS physician,
               sum({dollars}) FILTER (component = 'drug')      AS drug
        FROM w JOIN int_cost_items x ON x.person_id = w.person_id AND x.cost_date BETWEEN w.w_start AND w.w_end
        GROUP BY w.person_id)
    SELECT w.person_id, date_diff('day', w.w_start, w.w_end) + 1 AS days,
           coalesce(c.hospital, 0) AS hospital, coalesce(c.physician, 0) AS physician,
           coalesce(c.drug, 0) AS drug,
           coalesce(c.hospital, 0) + coalesce(c.physician, 0) + coalesce(c.drug, 0) AS total
    FROM w LEFT JOIN c USING (person_id)"""


def cohort_follow_up(con, cohort="cohort", last_day="2025-12-31", table="fu"):
    """Add end_date (death or end of data) to a cohort, as temp table `table`."""
    con.execute(f"""
        CREATE OR REPLACE TEMP TABLE {table} AS
        SELECT c.*, least(coalesce(p.death_date, DATE '{last_day}'), DATE '{last_day}') AS end_date,
               p.death_date IS NOT NULL AND p.death_date <= DATE '{last_day}' AS died
        FROM {cohort} c JOIN dim_person p USING (person_id)""")
```

```python
"""Day 7.4: what does the base cohort cost the public payer, before and after the index date?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.costs import cohort_follow_up, window_costs_sql  # noqa: E402
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
build_base_cohort(con)
cohort_follow_up(con)
con.execute(f"""CREATE TEMP TABLE base_costs AS
                {window_costs_sql('fu', 'i.index_date - INTERVAL 365 DAY', 'i.index_date - INTERVAL 1 DAY')}""")
END = "DATE '2025-12-31'"
con.execute(f"CREATE TEMP TABLE fu_costs AS {window_costs_sql('fu', 'i.index_date', END)}")

print("--- Follow-up: deaths and person-time")
show(con, """SELECT count(*) AS people, count_if(died) AS died_in_2025,
                    round(sum(f.days) / 365.25, 1) AS person_years
             FROM fu JOIN fu_costs f USING (person_id)""")

for label, t in (("Baseline year (365 days before index)", "base_costs"), ("Follow-up (2025)", "fu_costs")):
    print(f"\n--- {label}, 2025 dollars")
    show(con, f"""
        SELECT coalesce(c.province, 'All') AS province, count(*) AS people,
               round(sum(x.hospital) / count(*)) AS hospital_per_person,
               round(sum(x.physician) / count(*)) AS physician_per_person,
               round(sum(x.drug) / count(*)) AS drug_per_person,
               round(sum(x.total) / count(*)) AS total_per_person,
               round(sum(x.total) / (sum(x.days) / 365.25)) AS total_per_person_year
        FROM fu c JOIN {t} x USING (person_id)
        GROUP BY ROLLUP (c.province) ORDER BY grouping(c.province), c.province""")

print("\n--- Follow-up: share of cost by component")
show(con, """SELECT round(100 * sum(hospital) / sum(total), 1) AS hospital_pct,
                    round(100 * sum(physician) / sum(total), 1) AS physician_pct,
                    round(100 * sum(drug) / sum(total), 1) AS drug_pct FROM fu_costs""")
```

```text
--- Follow-up: deaths and person-time
 people  died_in_2025  person_years
   6224           432        6003.8

--- Baseline year (365 days before index), 2025 dollars
province  people  hospital_per_person  physician_per_person  drug_per_person  total_per_person  total_per_person_year
      ON    3956                 3927                   580             1137              5644                   5648
      QC    2268                 3744                   569              869              5181                   5185
     All    6224                 3860                   576             1039              5476                   5479

--- Follow-up (2025), 2025 dollars
province  people  hospital_per_person  physician_per_person  drug_per_person  total_per_person  total_per_person_year
      ON    3956                 3800                   544             1053              5397                   5582
      QC    2268                 3503                   526              766              4795                   4991
     All    6224                 3692                   537              948              5178                   5368

--- Follow-up: share of cost by component
 hospital_pct  physician_pct  drug_pct
         71.3           10.4      18.3
```

A person in the base cohort costs the public payer about $5,200 in 2025 ($5,368 per person-year). 71% of that is hospital care. Ontario costs more than Quebec mainly through drugs ($1,053 against $766 per person). Day 1 explains why: RAMQ's deductible and 32% coinsurance shift more of each prescription to the patient.

**Try it (10 min).** Using `fct_person_year_costs`, show the public payer cost per person-year for the whole population, 2019–2025, by province, in nominal and 2025 dollars.

<details><summary>Solution</summary>

```python
"""Day 7 exercise: public payer cost per person-year, 2019-2025, nominal and in 2025 dollars, by province."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
show(con, """
    SELECT year,
           round(sum(total) FILTER (province = 'ON') / (sum(days_observed) FILTER (province = 'ON') / 365.25)) AS on_nominal,
           round(sum(total_2025) FILTER (province = 'ON') / (sum(days_observed) FILTER (province = 'ON') / 365.25)) AS on_2025,
           round(sum(total) FILTER (province = 'QC') / (sum(days_observed) FILTER (province = 'QC') / 365.25)) AS qc_nominal,
           round(sum(total_2025) FILTER (province = 'QC') / (sum(days_observed) FILTER (province = 'QC') / 365.25)) AS qc_2025
    FROM fct_person_year_costs GROUP BY 1 ORDER BY 1""")
```

```text
 year  on_nominal  on_2025  qc_nominal  qc_2025
 2019        1095     1278        1038     1212
 2020        1108     1275        1043     1201
 2021        1141     1288        1043     1178
 2022        1182     1284        1105     1199
 2023        1237     1299        1159     1216
 2024        1294     1325        1238     1268
 2025        1313     1313        1245     1245
```

In 2025 dollars, costs per person-year are almost flat: Ontario goes from $1,278 to $1,313. A chart in nominal dollars would suggest 20% growth. Always label which dollars a chart shows.

</details>

---

## 7.5 The wrong column for the perspective (20 min)

**Bug of the day.** A colleague costs the cohort's 2025 drugs with `total_cost`, what the pharmacy charged, instead of `plan_paid`:

```python
"""Day 7 bug of the day: the wrong column for the perspective.

A colleague costs the cohort's 2025 drugs with total_cost (what the pharmacy charged)
instead of plan_paid (what the public plan paid).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
build_base_cohort(con)
show(con, """
    SELECT c.province,
           round(sum(r.plan_paid) / count(DISTINCT c.person_id))    AS plan_paid_per_person,
           round(sum(r.total_cost) / count(DISTINCT c.person_id))   AS total_cost_per_person,
           round(100 * (sum(r.total_cost) / sum(r.plan_paid) - 1), 1) AS pct_overstated
    FROM cohort c JOIN fct_drug_dispensations r USING (person_id)
    WHERE r.dispense_year = 2025
    GROUP BY 1 ORDER BY 1""")
```

```text
province  plan_paid_per_person  total_cost_per_person  pct_overstated
      ON                  1056                   1271            20.3
      QC                   769                   1197            55.6
```

Drug costs are overstated by 20% in Ontario and 56% in Quebec. Worse, the error differs between provinces, so a comparison of the two provinces is biased as well as inflated. The cause is Day 1's cost sharing: RAMQ patients pay a larger share. **Name the perspective in the column you sum.** `payer_cost` in `int_cost_items` is the only cost column the course's analyses use.

---

## 7.6 Mini-project: how are costs distributed? (60 min)

Describe the cohort's follow-up costs: mean and median, the share of cost in the top 10% of people, decedents against survivors, and whether last year's costs predict this year's. Save the person-level costs for Days 8–10.

```python
"""Day 7 mini-project: how are follow-up costs distributed, and who costs the most?

Saves warehouse/cohort_costs.parquet (baseline and follow-up costs, 2025 dollars) for Days 8-10.
"""

import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.costs import cohort_follow_up, window_costs_sql  # noqa: E402
from corridor.db import ROOT, show, warehouse  # noqa: E402

con = warehouse()
build_base_cohort(con)
cohort_follow_up(con)
con.execute(f"""CREATE TEMP TABLE b AS
                {window_costs_sql('fu', 'i.index_date - INTERVAL 365 DAY', 'i.index_date - INTERVAL 1 DAY')}""")
END = "DATE '2025-12-31'"
con.execute(f"CREATE TEMP TABLE f AS {window_costs_sql('fu', 'i.index_date', END)}")
con.execute("""
    CREATE TEMP TABLE cohort_costs AS
    SELECT fu.person_id, fu.province, fu.died, fu.end_date, fu.heart_failure, fu.prior_stays,
           b.total AS baseline_cost, f.days AS fu_days, f.hospital AS fu_hospital, f.physician AS fu_physician,
           f.drug AS fu_drug, f.total AS fu_cost
    FROM fu JOIN b USING (person_id) JOIN f USING (person_id) ORDER BY person_id""")

print("--- Follow-up cost per person (2025 dollars)")
show(con, """
    SELECT round(avg(fu_cost)) AS mean, round(median(fu_cost)) AS median,
           round(quantile_cont(fu_cost, 0.9)) AS p90, round(max(fu_cost)) AS max,
           round(100 * avg((fu_cost = 0)::INT), 1) AS pct_zero,
           round(100 * (SELECT sum(fu_cost) FROM (SELECT fu_cost FROM cohort_costs ORDER BY fu_cost DESC
                         LIMIT (SELECT count(*) // 10 FROM cohort_costs))) / sum(fu_cost), 1) AS top10pct_share
    FROM cohort_costs""")

print("\n--- People who died vs survivors: per person and per person-year")
show(con, """
    SELECT died, count(*) AS people, round(avg(fu_days)) AS mean_days,
           round(avg(fu_cost)) AS cost_per_person,
           round(sum(fu_cost) / (sum(fu_days) / 365.25)) AS cost_per_person_year
    FROM cohort_costs GROUP BY 1 ORDER BY 1""")

print("\n--- Does the baseline year predict the follow-up year? (quintiles of baseline cost)")
show(con, """
    SELECT q AS baseline_quintile, count(*) AS people, round(avg(baseline_cost)) AS mean_baseline,
           round(sum(fu_cost) / (sum(fu_days) / 365.25)) AS fu_cost_per_person_year
    FROM (SELECT *, ntile(5) OVER (ORDER BY baseline_cost, person_id) AS q FROM cohort_costs)
    GROUP BY 1 ORDER BY 1""")

df = con.sql("SELECT fu_cost FROM cohort_costs").df()
fig, ax = plt.subplots(figsize=(7, 3.4))
ax.hist(df.fu_cost / 1000, bins=60, color="#2563eb")
ax.axvline(df.fu_cost.mean() / 1000, color="#d97706", lw=2, label=f"mean ${df.fu_cost.mean():,.0f}")
ax.axvline(df.fu_cost.median() / 1000, color="#059669", lw=2, ls="--", label=f"median ${df.fu_cost.median():,.0f}")
ax.set_xlabel("Follow-up cost in 2025 (thousands of 2025 dollars)")
ax.set_ylabel("People")
ax.legend(frameon=False)
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day07_costs.png"), dpi=130, metadata={"Software": None})

path = os.path.join(ROOT, "warehouse", "cohort_costs.parquet")
con.execute(f"COPY cohort_costs TO '{path}' (FORMAT parquet)")
print("\nSaved figures/day07_costs.png and warehouse/cohort_costs.parquet")
```

```text
--- Follow-up cost per person (2025 dollars)
 mean  median   p90   max  pct_zero  top10pct_share
 5178    1567 14911 59464       0.1            43.6

--- People who died vs survivors: per person and per person-year
 died  people  mean_days  cost_per_person  cost_per_person_year
False    5792        365             4841                  4845
 True     432        182             9687                 19396

--- Does the baseline year predict the follow-up year? (quintiles of baseline cost)
 baseline_quintile  people  mean_baseline  fu_cost_per_person_year
                 1    1245            583                     3481
                 2    1245           1135                     4463
                 3    1245           1797                     5293
                 4    1245           6390                     6655
                 5    1244          17484                     6973

Saved figures/day07_costs.png and warehouse/cohort_costs.parquet
```

![Distribution of follow-up costs](figures/day07_costs.png)

Health care costs have a shape you will meet in every dataset:

- **Right-skewed.** The mean ($5,178) is more than three times the median ($1,567). The 10% most expensive people account for 43.6% of all costs. Most people have no hospital stay, and one stay costs thousands. Module 2 starts with models built for this shape (log models, gamma GLMs, two-part models).
- **The last months of life are expensive.** The 432 people who died cost $19,396 per person-year, four times survivors. Per person, they look only twice as expensive, because their follow-up is short. Per person-year is the fair comparison.
- **Past costs predict future costs, but they regress to the mean.** The top baseline quintile cost $17,484 in the year before index, and $6,973 per person-year after it. A year with a big hospital stay is often followed by a quieter one. This regression to the mean will matter in Module 4, when programs target last year's high-cost patients.

### 7.7 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 7: cost items, 2025 dollars, cohort costs"
```

### Day 7 checklist

- [ ] I can state the public payer perspective and list which cost columns it includes
- [ ] Every cost is dated, priced in its own year, and converted to 2025 dollars with the CPI
- [ ] My cost items reconcile to the claims to the cent (dbt test)
- [ ] I report cohort costs per person and per person-year, in baseline and follow-up windows
- [ ] I can describe the shape of health care costs: skewed, concentrated, highest near death

## Bloc français (30 min)

**Thème : les coûts.**

> Selon la perspective du payeur public, on compte les séjours hospitaliers, les services médicaux et les médicaments remboursés par le régime public. La contribution du patient n'en fait pas partie. Comme les prix changent, on exprime tous les coûts en dollars constants de 2025 grâce à l'indice des prix à la consommation. Les coûts de santé sont très asymétriques : la moyenne dépasse largement la médiane, et 10 % des patients représentent près de la moitié des dépenses.

| Français | English |
|---|---|
| la perspective du payeur public | the public payer perspective |
| un poste de coût | a cost component (item) |
| les dollars constants | constant dollars |
| l'indice des prix à la consommation (IPC) | the consumer price index (CPI) |
| le coût par personne-année | the cost per person-year |
| la moyenne, la médiane | the mean, the median |
| une distribution asymétrique | a skewed distribution |
| la fin de vie | the end of life |
| la contribution du patient | the patient's contribution (cost share) |
| les dépenses de santé | health spending |
| la période de suivi | the follow-up period |
| la régression vers la moyenne | regression to the mean |

**Exercices**

1. Translate: "From the public payer perspective, the patient's co-payment is not a cost."
2. Translate: « En dollars constants de 2025, le coût par personne-année est presque stable. »
3. In three French sentences, explain why we report costs per person-year and not only per person.

<details><summary>Réponses</summary>

1. *Selon la perspective du payeur public, la quote-part du patient n'est pas un coût.*
2. "In constant 2025 dollars, the cost per person-year is almost flat."
3. Example: *Les personnes qui meurent pendant le suivi sont observées moins longtemps. Leur coût par personne semble donc faible, alors que leur coût par jour est très élevé. Le coût par personne-année tient compte de la durée du suivi.*

</details>

---

# DAY 8 — R Day: The Cohort in R

Canadian health research runs on R as well as Python. Many ICES analysts, most HTA modellers, and every package from Module 5 onward use it. Today you rebuild Days 5–7 in R: the diabetes definition, the base cohort and its costs. Each result is checked against the Python number to the last person and the last cent. You will see that R and Python are two front ends to the same engine. dbplyr turns dplyr code into SQL, and DuckDB runs it.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 8.1 Set up R |
| 0:30 – 0:55 | 8.2 Hand the warehouse to R as Parquet |
| 0:55 – 1:35 | 8.3 R for a Python programmer |
| 1:35 – 1:50 | Break |
| 1:50 – 2:30 | 8.4 dbplyr: dplyr in, SQL out |
| 2:30 – 3:10 | 8.5 The diabetes definition in R |
| 3:10 – 3:25 | Break |
| 3:25 – 4:00 | 8.6 The cohort and its costs in R |
| 4:00 – 4:20 | 8.7 NA is not FALSE |
| 4:20 – 4:50 | 8.8 Mini-project: Table 1 as an R function |
| 4:50 – 5:00 | 8.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 8.1 Set up R (30 min)

**Windows.** Install R (4.5 or newer) from CRAN, then an editor: **Positron** (Posit's newer editor, which feels like VS Code) or **RStudio**. VS Code with the R extension also works. Then install the course packages once, from the repository folder:

```r
# Day 8: install the R packages the course uses (run once).
install.packages(c("DBI", "duckdb", "dplyr", "dbplyr", "tidyr", "ggplot2", "scales"))
```

Run course scripts from the repository root, in a terminal:

```text
Rscript day08/case_definition.R
```

or open them in Positron/RStudio with the working directory set to the repository. The course was tested with R 4.5.3, duckdb 1.5.5, DBI 1.3.0, dplyr 1.2.1, dbplyr 2.6.0 and ggplot2 4.0.4.

You will see a note from duckdb about a temporary directory for extensions. It is informational and does not affect the results.

---

## 8.2 Hand the warehouse to R as Parquet (25 min)

The warehouse is a DuckDB database file, and **a DuckDB file can only be opened by a DuckDB version that understands its storage format**. The Python package (2.0.1) wrote it. The R package available here (1.5.5) is older and refuses to open it. Version mismatches between tools are routine in real projects. The robust hand-off is **Parquet**: an open, typed, compressed column format that every tool reads (R, Python, Spark, Power BI, even recent SAS Viya).

```python
"""Day 8.2: hand the warehouse to R (and anything else) as Parquet files in warehouse/export/.

Also writes warehouse/export/python_reference.csv: key numbers from the Python lessons,
which the R scripts check themselves against.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import diabetes_case_dates, build_base_cohort  # noqa: E402
from corridor.costs import cohort_follow_up, window_costs_sql  # noqa: E402
from corridor.db import ROOT, warehouse  # noqa: E402

TABLES = ["dim_person", "fct_physician_claims", "fct_hospital_diagnoses", "fct_hospital_stays",
          "fct_drug_dispensations", "fct_person_years", "int_cost_items", "stg_drug_plan_eligibility"]
out = os.path.join(ROOT, "warehouse", "export")
os.makedirs(out, exist_ok=True)
con = warehouse()
for t in TABLES:
    path = os.path.join(out, f"{t}.parquet").replace("\\", "/")
    con.execute(f"COPY (SELECT * FROM {t}) TO '{path}' (FORMAT parquet)")
    print(f"{t:<28}{con.sql(f'SELECT count(*) FROM {t}').fetchall()[0][0]:>12,} rows")
for name in ("cohort_base", "cohort_costs"):
    src = os.path.join(ROOT, "warehouse", f"{name}.parquet").replace("\\", "/")
    dst = os.path.join(out, f"{name}.parquet").replace("\\", "/")
    con.execute(f"COPY (SELECT * FROM read_parquet('{src}')) TO '{dst}' (FORMAT parquet)")
    print(f"{name:<28}{con.sql(f'SELECT count(*) FROM read_parquet(' + chr(39) + dst + chr(39) + ')').fetchall()[0][0]:>12,} rows")

# reference numbers from the Python lessons (Days 5-7)
END = "2024-12-31"
pop = f"""SELECT person_id FROM dim_person
          WHERE registry_start <= DATE '{END}' AND (death_date IS NULL OR death_date > DATE '{END}')"""
ref = {}
for d in ("two_claims", "ontario"):
    ref[f"diabetes_{d}_found"] = con.sql(f"""SELECT count(*) FROM ({pop}) JOIN ({diabetes_case_dates(con, d, END)})
                                              USING (person_id)""").fetchall()[0][0]
attrition = build_base_cohort(con)
for i, (label, n, _) in enumerate(attrition.steps):
    ref[f"attrition_step_{i}"] = n
cohort_follow_up(con)
END25 = "DATE '2025-12-31'"
con.execute(f"CREATE TEMP TABLE f AS {window_costs_sql('fu', 'i.index_date', END25)}")
for prov, total, days in con.sql("""SELECT coalesce(province, 'All'), sum(total), sum(days)
                                    FROM fu JOIN f USING (person_id) GROUP BY ROLLUP (province)""").fetchall():
    ref[f"fu_cost_per_py_{prov}"] = round(total / (days / 365.25), 2)
with open(os.path.join(out, "python_reference.csv"), "w", encoding="utf-8") as fh:
    fh.write("name,value\n")
    for k in sorted(ref):
        fh.write(f"{k},{ref[k]}\n")
print(f"\npython_reference.csv: {len(ref)} numbers")
```

```text
dim_person                       262,711 rows
fct_physician_claims           6,886,737 rows
fct_hospital_diagnoses           323,570 rows
fct_hospital_stays               185,123 rows
fct_drug_dispensations         4,499,768 rows
fct_person_years               1,717,853 rows
int_cost_items                11,571,628 rows
stg_drug_plan_eligibility        118,784 rows
cohort_base                        6,224 rows
cohort_costs                       6,224 rows

python_reference.csv: 13 numbers
```

The export also writes `python_reference.csv`, the key numbers from Days 5–7. The R scripts check themselves against it, so "the R version gives the same answer" is a test, not an impression.

The R helper file opens an in-memory DuckDB with one view per Parquet file, just like `corridor.db.connect()` did for CSVs on Day 1:

```r
# Corridor Health helpers for R (Day 8).
# Run scripts from the repository root, e.g.  Rscript day08/case_definition.R

suppressPackageStartupMessages({
  library(DBI)
  library(duckdb)
  library(dplyr)
  library(dbplyr)
})
options(width = 140, dplyr.summarise.inform = FALSE)

# An in-memory DuckDB with one view per Parquet file in warehouse/export/.
corridor_connect <- function(root = ".") {
  con <- dbConnect(duckdb())
  files <- list.files(file.path(root, "warehouse", "export"), pattern = "\\.parquet$", full.names = TRUE)
  if (length(files) == 0) stop("No Parquet files: run  python day08/build_exports.py  first")
  for (f in files) {
    name <- sub("\\.parquet$", "", basename(f))
    path <- normalizePath(f, winslash = "/")
    dbExecute(con, sprintf("CREATE VIEW %s AS SELECT * FROM read_parquet('%s')", name, path))
  }
  con
}

# Exact age in whole years on date d (same rule as age_on() in Python), as SQL for mutate(age = sql(...)).
age_on_sql <- function(birth_col, d) {
  sprintf("date_diff('year', %s, DATE '%s') - (strftime(DATE '%s', '%%m-%%d') < strftime(%s, '%%m-%%d'))::INT",
          birth_col, d, d, birth_col)
}

# Print a data frame the way the Python lessons do: no row names, all rows.
show <- function(df) {
  print(as.data.frame(df), row.names = FALSE)
  invisible(df)
}

# The Python lessons' reference numbers (written by day08/build_exports.py).
python_reference <- function(root = ".") {
  ref <- read.csv(file.path(root, "warehouse", "export", "python_reference.csv"))
  setNames(ref$value, ref$name)
}
```

---

## 8.3 R for a Python programmer (40 min)

| Python (pandas) | R (dplyr) | SQL |
|---|---|---|
| `df[df.age >= 80]` | `filter(df, age >= 80)` | `WHERE age >= 80` |
| `df[["a", "b"]]` | `select(df, a, b)` | `SELECT a, b` |
| `df.assign(x=...)` | `mutate(df, x = ...)` | `SELECT ..., ... AS x` |
| `df.groupby("g").agg(...)` | `group_by(df, g) \|> summarise(...)` | `GROUP BY g` |
| `df.sort_values("x")` | `arrange(df, x)` | `ORDER BY x` |
| `a.merge(b, on="id")` | `inner_join(a, b, by = "id")` | `JOIN ... USING (id)` |
| `None` / `NaN` | `NA` | `NULL` |
| method chaining | the pipe `\|>` | nesting |

R counts from 1, `<-` assigns, and a "vector" (`c(1, 2, 3)`) is the basic unit: every column is one.

```r
# Day 8.3: R for a Python programmer - the base cohort as a data frame.
source("r/corridor.R")
con <- corridor_connect()

cohort <- tbl(con, "cohort_base") |> collect()   # 6,224 rows: small enough to pull into R
cat("Rows and columns:", nrow(cohort), ncol(cohort), "\n")
cat("Column classes:\n")
print(vapply(cohort[, c("person_id", "age", "rural", "index_date", "prior_stays")], function(x) class(x)[1], ""))

cat("\n--- Base R: a vector, a mean, a table\n")
ages <- cohort$age
cat("mean age", round(mean(ages), 1), "| median", median(ages), "| range", range(ages), "\n")
print(table(cohort$province, cohort$sex))

cat("\n--- dplyr: the same verbs as SQL, joined with the pipe |>\n")
cohort |>
  filter(age >= 80) |>
  group_by(province) |>
  summarise(people = n(),
            mean_age = round(mean(age), 1),
            pct_heart_failure = round(100 * mean(heart_failure), 1),
            pct_sglt2 = round(100 * mean(sglt2), 1)) |>
  arrange(province) |>
  show()
```

```text
Rows and columns: 6224 20 
Column classes:
  person_id         age       rural  index_date prior_stays 
"character"   "numeric"   "logical"      "Date"   "numeric" 

--- Base R: a vector, a mean, a table
mean age 79.2 | median 78 | range 66 100 
    
        F    M
  ON 1908 2048
  QC 1091 1177

--- dplyr: the same verbs as SQL, joined with the pipe |>
 province people mean_age pct_heart_failure pct_sglt2
       ON   1779     87.1              23.3      43.2
       QC   1018     86.9              22.4      38.3
```

Three things to notice: `rural` arrives from Parquet as a true R logical, `index_date` as a `Date`, and `age` as a double (`numeric`) because DuckDB's 64-bit integers map to doubles in R. `collect()` pulled 6,224 rows into R memory. For the 6.9 million claims you will not do that.

---

## 8.4 dbplyr: dplyr in, SQL out (40 min)

`tbl(con, "fct_physician_claims")` does not read anything. It is a lazy reference. dplyr verbs on it build a SQL query, which runs only when you `collect()` (or print) the result.

```r
# Day 8.4: dbplyr - write dplyr, DuckDB runs SQL. Nothing is computed until collect().
source("r/corridor.R")
con <- corridor_connect()

claims <- tbl(con, "fct_physician_claims")
by_year <- claims |>
  filter(dx_code == "250") |>
  group_by(service_year) |>
  summarise(claims = n(), people = n_distinct(person_id)) |>
  arrange(service_year)

cat("--- The query dbplyr wrote\n")
show_query(by_year)
cat("\n--- The result (7 rows came back to R, not 6.9 million)\n")
by_year |> collect() |> show()
```

```text
--- The query dbplyr wrote
<SQL>
SELECT
  service_year,
  COUNT(*) AS claims,
  COUNT(DISTINCT row(person_id)) AS people
FROM fct_physician_claims
WHERE (dx_code = '250')
GROUP BY service_year
ORDER BY service_year

--- The result (7 rows came back to R, not 6.9 million)
 service_year claims people
         2019  65378  21772
         2020  70095  23114
         2021  76471  24847
         2022  83564  26853
         2023  94258  29709
         2024 101218  27648
         2025 117737  35945
```

`show_query()` is your friend. When a dbplyr result looks wrong, read the SQL it wrote. Two dbplyr rules prevent most surprises:

1. Functions dbplyr knows (`n()`, `n_distinct()`, `lag()`, `pmin()`, `is.na()`, `%in%`, `%LIKE%`) become SQL. **Any other function name is passed to the database as-is.** To use an R value, compute it first and inject it with `!!`, or write SQL directly with `sql("...")`.
2. Aggregates in SQL skip missing values. Write `min(x, na.rm = TRUE)` to say you know.

**Try it (10 min).** With dbplyr, find the five most common main diagnoses of the cohort's hospital stays in 2025. Look at the SQL first.

<details><summary>Solution</summary>

```r
# Day 8 exercise: the cohort's five most common reasons for a hospital stay in 2025 (dbplyr).
source("r/corridor.R")
con <- corridor_connect()

top <- tbl(con, "fct_hospital_stays") |>
  filter(admit_date >= sql("DATE '2025-01-01'")) |>
  semi_join(tbl(con, "cohort_base"), by = "person_id") |>
  count(mrdx, sort = TRUE) |>
  head(5)
show_query(top)
cat("\n")
show(collect(top))
```

```text
<SQL>
SELECT mrdx, COUNT(*) AS n
FROM (
  SELECT LHS.*
  FROM (
    SELECT *
    FROM fct_hospital_stays
    WHERE (admit_date >= DATE '2025-01-01')
) AS LHS
  WHERE EXISTS (
    SELECT 1 FROM cohort_base
    WHERE (LHS.person_id = cohort_base.person_id)
  )
) AS q01
GROUP BY mrdx
ORDER BY n DESC
LIMIT 5

 mrdx   n
 I500 425
 N179 349
 N184 300
 E112 230
 J189 222
```

`semi_join()` became `WHERE EXISTS`, the efficient way to say "only people in the cohort". Heart failure, acute kidney injury and CKD lead, as you would expect in this population.

</details>

---

## 8.5 The diabetes definition in R (40 min)

The Day 5 window function, `lag()` over each person's claims in date order, is `group_by() |> window_order() |> mutate(previous = lag(...))` in dbplyr:

```r
# Day 8.5: the Ontario diabetes definition (Day 5) in dplyr - and a check against Python.
source("r/corridor.R")
con <- corridor_connect()
ref <- python_reference()
end <- "2024-12-31"

# two physician claims (ICD-9 250) within 730 days: the date of the second
two_claims <- tbl(con, "fct_physician_claims") |>
  filter(dx_code == "250", service_date <= sql(sprintf("DATE '%s'", end))) |>
  group_by(person_id) |>
  window_order(service_date) |>
  mutate(previous = lag(service_date)) |>
  ungroup() |>
  filter(!is.na(previous), sql("date_diff('day', previous, service_date)") <= 730) |>
  group_by(person_id) |>
  summarise(case_date = min(service_date, na.rm = TRUE))

# one hospital stay with type 2 diabetes (E11*) in any position
hospital <- tbl(con, "fct_hospital_diagnoses") |>
  filter(code %LIKE% "E11%", admit_date <= sql(sprintf("DATE '%s'", end))) |>
  group_by(person_id) |>
  summarise(case_date = min(admit_date, na.rm = TRUE))

ontario <- union_all(two_claims, hospital) |>
  group_by(person_id) |>
  summarise(case_date = min(case_date, na.rm = TRUE))

population <- tbl(con, "dim_person") |>
  filter(registry_start <= sql(sprintf("DATE '%s'", end)),
         is.na(death_date) | death_date > sql(sprintf("DATE '%s'", end))) |>
  select(person_id)

n_two <- population |> semi_join(two_claims, by = "person_id") |> count() |> pull(n)
n_ont <- population |> semi_join(ontario, by = "person_id") |> count() |> pull(n)
cat(sprintf("two claims within 2 years: %s people (Python %s)\n", format(n_two, big.mark = ","),
            format(ref[["diabetes_two_claims_found"]], big.mark = ",")))
cat(sprintf("Ontario definition:        %s people (Python %s)\n", format(n_ont, big.mark = ","),
            format(ref[["diabetes_ontario_found"]], big.mark = ",")))
stopifnot(n_two == ref[["diabetes_two_claims_found"]], n_ont == ref[["diabetes_ontario_found"]])
cat("Both match.\n")
```

```text
two claims within 2 years: 28,110 people (Python 28,110)
Ontario definition:        28,239 people (Python 28,239)
Both match.
```

Same people, to the last one. When two implementations in two languages agree on 28,239 people, you can be confident that both implement the definition you wrote down.

---

## 8.6 The cohort and its costs in R (35 min)

The Day 6 rules, written as R functions over lazy tables. `keep()` records the count after each step, like `Attrition` in Python:

```r
# Day 8: the Day 5-6 cohort rules in dplyr (lazy: DuckDB does the work).

d <- function(x) sql(sprintf("DATE '%s'", x))

diabetes_cases <- function(con, end = "2099-12-31") {
  two <- tbl(con, "fct_physician_claims") |>
    filter(dx_code == "250", service_date <= !!d(end)) |>
    group_by(person_id) |> window_order(service_date) |>
    mutate(previous = lag(service_date)) |> ungroup() |>
    filter(!is.na(previous), sql("date_diff('day', previous, service_date)") <= 730) |>
    group_by(person_id) |> summarise(case_date = min(service_date, na.rm = TRUE))
  hosp <- tbl(con, "fct_hospital_diagnoses") |>
    filter(code %LIKE% "E11%", admit_date <= !!d(end)) |>
    group_by(person_id) |> summarise(case_date = min(admit_date, na.rm = TRUE))
  union_all(two, hosp) |> group_by(person_id) |> summarise(case_date = min(case_date, na.rm = TRUE))
}

ckd_cases <- function(con, end = "2099-12-31") {
  two <- tbl(con, "fct_physician_claims") |>
    filter(dx_code == "585", service_date <= !!d(end)) |>
    group_by(person_id) |> window_order(service_date) |>
    mutate(previous = lag(service_date)) |> ungroup() |>
    filter(!is.na(previous), sql("date_diff('day', previous, service_date)") <= 730) |>
    group_by(person_id) |> summarise(case_date = min(service_date, na.rm = TRUE))
  hosp <- tbl(con, "fct_hospital_diagnoses") |>
    filter(code %LIKE% "N18%" | code == "Z491", admit_date <= !!d(end)) |>
    group_by(person_id) |> summarise(case_date = min(admit_date, na.rm = TRUE))
  dial <- tbl(con, "fct_physician_claims") |>
    filter(fee_code %in% c("CH103", "Q0103"), service_date <= !!d(end)) |>
    group_by(person_id) |> summarise(case_date = min(service_date, na.rm = TRUE))
  union_all(two, hosp, dial) |> group_by(person_id) |> summarise(case_date = min(case_date, na.rm = TRUE))
}

# Days on a public drug plan in the 365 days before the index date.
covered_days <- function(con, index) {
  w_start <- format(as.Date(index) - 365)
  w_end <- format(as.Date(index) - 1)
  tbl(con, "stg_drug_plan_eligibility") |>
    mutate(s = pmax(start_date, !!d(w_start)), e = pmin(coalesce(end_date, !!d(w_end)), !!d(w_end))) |>
    filter(e >= s) |>
    group_by(person_id) |>
    summarise(covered_days = sum(sql("date_diff('day', s, e) + 1"), na.rm = TRUE))
}

# The base cohort, one step at a time; returns the remaining people (lazy) and the counts.
build_base_cohort_r <- function(con, index = "2025-01-01") {
  before <- format(as.Date(index) - 1)
  steps <- list()
  keep <- function(x, label) {
    n <- x |> count() |> pull(n)
    steps[[length(steps) + 1]] <<- data.frame(step = length(steps), criterion = label, remaining = n)
    x
  }
  dx_before <- diabetes_cases(con) |> filter(case_date <= !!d(before))
  ckd_before <- ckd_cases(con) |> filter(case_date <= !!d(before))
  dialysis <- union_all(
    tbl(con, "fct_physician_claims") |> filter(fee_code %in% c("CH103", "Q0103"), service_date <= !!d(before)) |>
      select(person_id),
    tbl(con, "fct_hospital_diagnoses") |> filter(code == "Z491", admit_date <= !!d(before)) |> select(person_id))
  x <- tbl(con, "dim_person") |> keep("Start")
  x <- x |> filter(registry_start <= !!d(index), is.na(death_date) | death_date >= !!d(index)) |>
    keep("Alive and registered on the index date")
  x <- x |> filter(registry_start <= !!d(format(as.Date(index) - 365))) |>
    keep("Registered for at least 365 days before the index date")
  x <- x |> mutate(age = sql(age_on_sql("birth_date", index))) |> filter(age >= 66) |>
    keep("Aged 66 or older on the index date")
  x <- x |> semi_join(dx_before, by = "person_id") |> keep("Diabetes before the index date (Ontario definition)")
  x <- x |> semi_join(ckd_before, by = "person_id") |> keep("Chronic kidney disease before the index date")
  x <- x |> semi_join(covered_days(con, index) |> filter(covered_days >= 365), by = "person_id") |>
    keep("On a public drug plan for all 365 days before the index date")
  x <- x |> anti_join(dialysis, by = "person_id") |> keep("No dialysis before the index date")
  list(cohort = x, attrition = do.call(rbind, steps))
}
```

```r
# Day 8.6: the Day 6 base cohort, rebuilt in R, step by step - and checked against Python.
source("r/corridor.R")
source("r/cohort.R")
con <- corridor_connect()
ref <- python_reference()

res <- build_base_cohort_r(con)
att <- res$attrition
att$python <- vapply(att$step, function(i) ref[[paste0("attrition_step_", i)]], numeric(1))
att$match <- att$remaining == att$python
show(att)
stopifnot(all(att$match))
cat("\nEvery step matches the Python cohort.\n")
```

```text
 step                                                    criterion remaining python match
    0                                                        Start    262711 262711  TRUE
    1                       Alive and registered on the index date    247521 247521  TRUE
    2       Registered for at least 365 days before the index date    246147 246147  TRUE
    3                           Aged 66 or older on the index date     58608  58608  TRUE
    4          Diabetes before the index date (Ontario definition)     15574  15574  TRUE
    5                 Chronic kidney disease before the index date      6664   6664  TRUE
    6 On a public drug plan for all 365 days before the index date      6521   6521  TRUE
    7                            No dialysis before the index date      6224   6224  TRUE

Every step matches the Python cohort.
```

And Day 7's follow-up costs, with a ggplot2 chart:

```r
# Day 8.7: follow-up costs of the cohort (Day 7) in R, and a ggplot2 chart.
source("r/corridor.R")
suppressPackageStartupMessages(library(ggplot2))
con <- corridor_connect()
ref <- python_reference()

fu <- tbl(con, "cohort_base") |>
  select(person_id, province, index_date) |>
  inner_join(tbl(con, "dim_person") |> select(person_id, death_date), by = "person_id") |>
  mutate(end_date = pmin(coalesce(death_date, sql("DATE '2025-12-31'")), sql("DATE '2025-12-31'")),
         days = sql("date_diff('day', index_date, end_date) + 1"))

costs <- fu |>
  inner_join(tbl(con, "int_cost_items") |> select(person_id, cost_date, component, payer_cost_2025),
             by = "person_id") |>
  filter(cost_date >= index_date, cost_date <= end_date) |>
  group_by(province, component) |>
  summarise(cost = sum(payer_cost_2025, na.rm = TRUE)) |>
  collect()
person_years <- fu |> group_by(province) |> summarise(py = sum(days, na.rm = TRUE) / 365.25) |> collect()

by_component <- costs |>
  inner_join(person_years, by = "province") |>
  mutate(per_py = cost / py) |>
  arrange(province, component)
show(by_component |> mutate(cost = round(cost), py = round(py, 1), per_py = round(per_py)))

totals <- by_component |>
  group_by(province) |> summarise(per_py = round(sum(cost) / first(py), 2))
all_py <- round(sum(costs$cost) / sum(person_years$py), 2)
cat("\nTotal per person-year, R vs Python:\n")
check <- data.frame(group = c(totals$province, "All"), r = c(totals$per_py, all_py),
                    python = c(ref[["fu_cost_per_py_ON"]], ref[["fu_cost_per_py_QC"]], ref[["fu_cost_per_py_All"]]))
show(check)
stopifnot(isTRUE(all.equal(check$r, check$python, tolerance = 1e-6)))

p <- ggplot(by_component, aes(x = province, y = per_py, fill = component)) +
  geom_col(width = 0.6) +
  scale_y_continuous(labels = scales::dollar) +
  scale_fill_manual(values = c(drug = "#d97706", hospital = "#2563eb", physician = "#059669")) +
  labs(x = NULL, y = "Public payer cost per person-year (2025 $)", fill = NULL,
       title = "Base cohort, 2025 follow-up") +
  theme_minimal(base_size = 11)
ggsave("figures/day08_costs_r.png", p, width = 5.5, height = 3.6, dpi = 130)
cat("\nSaved figures/day08_costs_r.png\n")
```

```text
 province component     cost     py per_py
       ON      drug  4166106 3825.0   1089
       ON  hospital 15033938 3825.0   3930
       ON physician  2151300 3825.0    562
       QC      drug  1736348 2178.8    797
       QC  hospital  7945497 2178.8   3647
       QC physician  1192667 2178.8    547

Total per person-year, R vs Python:
 group       r  python
    ON 5582.10 5582.10
    QC 4991.00 4991.00
   All 5367.59 5367.59

Saved figures/day08_costs_r.png
```

![Follow-up cost per person-year by component, made in R](figures/day08_costs_r.png)

---

## 8.7 NA is not FALSE (20 min)

**Bug of the day.** A colleague keeps people "alive on the index date" with `filter(death_date >= index)`:

```r
# Day 8 bug of the day: a comparison with a missing value is neither TRUE nor FALSE.
# A colleague keeps people "alive on the index date" with death_date >= index.
source("r/corridor.R")
con <- corridor_connect()
index <- "2025-01-01"
people <- tbl(con, "dim_person") |> filter(registry_start <= sql(sprintf("DATE '%s'", index)))

wrong <- people |> filter(death_date >= sql(sprintf("DATE '%s'", index))) |> count() |> pull(n)
right <- people |> filter(is.na(death_date) | death_date >= sql(sprintf("DATE '%s'", index))) |> count() |> pull(n)
cat(sprintf("death_date >= index:                   %7s people\n", format(wrong, big.mark = ",")))
cat(sprintf("is.na(death_date) | death_date >= index: %5s people\n", format(right, big.mark = ",")))

cat("\nIn R itself:\n")
x <- as.Date(c("2025-06-01", NA))
print(x >= as.Date(index))
print(subset(data.frame(x = x), x >= as.Date(index)))
```

```text
death_date >= index:                     2,495 people
is.na(death_date) | death_date >= index: 247,521 people

In R itself:
[1] TRUE   NA
           x
1 2025-06-01
```

The cohort collapses from 247,521 to 2,495: only people who die later are kept. Everyone still alive has `death_date = NA`, and `NA >= index` is `NA`, not `TRUE`. `filter()`, `subset()` and SQL `WHERE` all drop rows where the condition is `NA`. Python's `Attrition.keep()` guards against this with `coalesce(condition, false)`, which turns unknown into excluded. In R, write the missing case out: `is.na(death_date) | death_date >= index`. The step counts in 8.6 would have caught it, which is one more reason to count after every step.

---

## 8.8 Mini-project: Table 1 as an R function (30 min)

Write `table_one_r()`: means (SD) and counts (%) by group, small cells hidden, standardized differences. Check it against Day 6, and save it as a CSV a report can use.

```r
# Day 8 mini-project: Table 1 (Day 6) as an R function, checked against the Python numbers,
# and saved as a CSV for a report.
source("r/corridor.R")
con <- corridor_connect()
cohort <- tbl(con, "cohort_base") |> collect()

smd_mean <- function(a, b) (mean(a) - mean(b)) / sqrt((var(a) + var(b)) / 2)
smd_prop <- function(a, b) {
  p1 <- mean(a); p2 <- mean(b)
  (p1 - p2) / sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / 2)
}
cell <- function(x, small = 6) {
  n <- sum(x)
  if (n > 0 && n < small) sprintf("<%d", small) else sprintf("%s (%.1f%%)", format(n, big.mark = ","), 100 * mean(x))
}

table_one_r <- function(df, group, binary, continuous) {
  g <- sort(unique(df[[group]]))
  a <- df[df[[group]] == g[1], ]
  b <- df[df[[group]] == g[2], ]
  rows <- list(data.frame(characteristic = "People", A = format(nrow(a), big.mark = ","),
                          B = format(nrow(b), big.mark = ","), smd = ""))
  for (v in continuous) {
    rows[[length(rows) + 1]] <- data.frame(
      characteristic = paste0(v, ", mean (SD)"),
      A = sprintf("%.1f (%.1f)", mean(a[[v]]), sd(a[[v]])), B = sprintf("%.1f (%.1f)", mean(b[[v]]), sd(b[[v]])),
      smd = sprintf("%.2f", smd_mean(a[[v]], b[[v]])))
  }
  for (v in binary) {
    rows[[length(rows) + 1]] <- data.frame(
      characteristic = paste0(v, ", n (%)"), A = cell(a[[v]]), B = cell(b[[v]]),
      smd = sprintf("%.2f", smd_prop(a[[v]], b[[v]])))
  }
  out <- do.call(rbind, rows)
  names(out)[2:3] <- g
  out
}

cohort$female <- cohort$sex == "F"
t1 <- table_one_r(cohort, "province",
                  binary = c("female", "rural", "heart_failure", "sglt2", "insulin"),
                  continuous = c("age", "physician_visits"))
show(t1)

# the same values as Day 6's Python Table 1
stopifnot(t1$smd[t1$characteristic == "rural, n (%)"] == "-0.22",
          t1$smd[t1$characteristic == "age, mean (SD)"] == "0.02",
          t1$ON[t1$characteristic == "sglt2, n (%)"] == "1,648 (41.7%)")
write.csv(t1, "docs/table_one_r.csv", row.names = FALSE)
cat("\nMatches Day 6. Saved docs/table_one_r.csv\n")
```

```text
              characteristic            ON            QC   smd
                      People         3,956         2,268      
              age, mean (SD)    79.3 (8.5)    79.1 (8.4)  0.02
 physician_visits, mean (SD)    11.3 (4.3)    11.3 (4.3) -0.00
               female, n (%) 1,908 (48.2%) 1,091 (48.1%)  0.00
                rural, n (%)   468 (11.8%)   452 (19.9%) -0.22
        heart_failure, n (%)   605 (15.3%)   346 (15.3%)  0.00
                sglt2, n (%) 1,648 (41.7%)   865 (38.1%)  0.07
              insulin, n (%) 1,067 (27.0%)   568 (25.0%)  0.04

Matches Day 6. Saved docs/table_one_r.csv
```

### 8.9 Save your work

```text
git add .
git commit -m "Day 8: the cohort in R, checked against Python"
```

`warehouse/export/` is generated, so it stays out of Git, like the warehouse itself.

### Day 8 checklist

- [ ] R, the packages and an editor are installed, and `Rscript day08/case_definition.R` runs
- [ ] I can explain why the hand-off between tools is Parquet, not the DuckDB file
- [ ] I can translate pandas and SQL operations into dplyr, and read dbplyr's SQL with `show_query()`
- [ ] My R diabetes definition, attrition and costs match Python exactly
- [ ] I handle `NA` explicitly in every filter on a column that can be missing

## Bloc français (30 min)

**Thème : travailler avec plusieurs langages.**

> Dans une équipe de recherche, certains analystes utilisent R, d'autres Python ou SAS. Pour échanger les données, on utilise un format ouvert comme Parquet. On vérifie ensuite que chaque langage donne le même résultat, à la personne près. Attention aux valeurs manquantes : en R, une comparaison avec NA donne NA, et la ligne est exclue sans avertissement. Il faut donc traiter les valeurs manquantes de façon explicite.

| Français | English |
|---|---|
| un langage de programmation | a programming language |
| une valeur manquante | a missing value |
| un format ouvert | an open format |
| échanger des données | to exchange data |
| une requête | a query |
| une fonction | a function |
| une trousse (un paquet) | a package |
| vérifier un résultat | to check a result |
| à la personne près | down to the last person |
| sans avertissement | without warning |
| reproduire une analyse | to reproduce an analysis |
| le répertoire de travail | the working directory |

**Exercices**

1. Translate: "The R version and the Python version find the same 28,239 people."
2. Translate: « Une comparaison avec une valeur manquante ne donne ni vrai ni faux. »
3. In three French sentences, explain to a colleague why we exchange data in Parquet.

<details><summary>Réponses</summary>

1. *La version R et la version Python repèrent les mêmes 28 239 personnes.*
2. "A comparison with a missing value gives neither true nor false."
3. Example: *Le fichier DuckDB ne peut être lu que par une version compatible de DuckDB. Parquet est un format ouvert que R, Python et d'autres outils savent lire. On évite ainsi les problèmes de versions entre les outils.*

</details>

---

# DAY 9 — SAS Day: The Cohort in SAS

SAS still runs a large share of Canadian health research. ICES and many agencies, hospitals and pharma groups have decades of SAS programs, and job postings ask for it. Today you meet SAS the way a new analyst usually does: with an extract for your cohort and a list of results to reproduce. You will write DATA steps with explicit types, BY-group processing for the two-claims rule, PROC SQL for joins and costs, PROC MEANS and PROC FREQ for Table 1, a macro, and an Excel report.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 9.1 Set up SAS OnDemand for Academics |
| 0:35 – 1:00 | 9.2 Build and upload the extract |
| 1:00 – 1:40 | 9.3 DATA step: read with explicit types |
| 1:40 – 1:55 | Break |
| 1:55 – 2:40 | 9.4 BY-group processing: two claims within two years |
| 2:40 – 3:10 | 9.5 Table 1 with PROC MEANS, PROC FREQ and PROC SQL |
| 3:10 – 3:25 | Break |
| 3:25 – 4:00 | 9.6 Costs with PROC SQL and a macro variable |
| 4:00 – 4:20 | 9.7 PROC IMPORT and the leading zero |
| 4:20 – 4:50 | 9.8 Mini-project: a macro and an Excel report |
| 4:50 – 5:00 | 9.9 Save your work |
| 5:00 – 5:30 | Bloc français |

> **How to check your work today.** SAS runs in SAS's cloud, not on your machine, so the course cannot run these programs for you. Instead, `day09/expected_results.py` computes the result of every program from the same extract with DuckDB, and the course tests check that each program's `INPUT` statement matches the columns of the file it reads. Your SAS output should match the expected results. Money may differ in the last cent because of rounding.

---

## 9.1 Set up SAS OnDemand for Academics (35 min)

**SAS OnDemand for Academics** is free for learners and runs SAS Studio in your browser:

1. Create a SAS profile and register for SAS OnDemand for Academics on SAS's website. Sign in and open **SAS Studio**.
2. In the left pane, open **Server Files and Folders**, right-click **Files (Home)** → **New** → **Folder**, and name it `corridor`.
3. Right-click the new folder → **Properties**, and copy its **Location** (something like `/home/u12345678/corridor`). Every program starts with `%let path = ...;`: paste your location there.

SAS Studio has a program editor, a log and a results tab. **Read the log after every run.** SAS reports many problems as NOTEs and WARNINGs that let the program continue.

---

## 9.2 Build and upload the extract (25 min)

You don't upload the warehouse. Real analysts receive an **extract**: the cohort, plus the records needed for the analysis, as plain files with a documented layout. Build one:

```python
"""Day 9.2: a small CSV extract to upload to SAS OnDemand for Academics (sas_extract/).

Researchers rarely get the whole database: they get an extract for their cohort.
Booleans are written as 0/1 and dates as YYYY-MM-DD, so SAS reads them without guessing.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import ROOT, warehouse  # noqa: E402

out = os.path.join(ROOT, "sas_extract").replace("\\", "/")
os.makedirs(out, exist_ok=True)
con = warehouse()
cohort = os.path.join(ROOT, "warehouse", "cohort_base.parquet").replace("\\", "/")
con.execute(f"CREATE TEMP VIEW cohort AS SELECT * FROM read_parquet('{cohort}')")
con.execute("""
    CREATE TEMP VIEW followup AS
    SELECT c.person_id, c.province, c.index_date,
           least(coalesce(p.death_date, DATE '2025-12-31'), DATE '2025-12-31') AS end_date,
           (p.death_date IS NOT NULL AND p.death_date <= DATE '2025-12-31')::INT AS died
    FROM cohort c JOIN dim_person p USING (person_id)""")

files = {
    "cohort_base.csv": """
        SELECT person_id, province, region, sex, age, income_quintile, rural::INT AS rural, index_date,
               heart_failure::INT AS heart_failure, hypertension::INT AS hypertension, copd::INT AS copd,
               prior_stays, physician_visits, nephrology_visit::INT AS nephrology_visit, metformin::INT AS metformin,
               sglt2::INT AS sglt2, insulin::INT AS insulin, ace_inhibitor::INT AS ace_inhibitor,
               statin::INT AS statin, drug_classes
        FROM cohort ORDER BY person_id""",
    "dx250_claims_2019_2024.csv": """
        SELECT person_id, service_date FROM fct_physician_claims
        WHERE dx_code = '250' AND service_date <= DATE '2024-12-31' ORDER BY claim_id""",
    "cohort_followup.csv": """
        SELECT person_id, province, index_date, end_date, died,
               date_diff('day', index_date, end_date) + 1 AS days
        FROM followup ORDER BY person_id""",
    "cohort_cost_items.csv": """
        SELECT x.person_id, x.cost_date, x.year, x.component, x.payer_cost
        FROM int_cost_items x JOIN followup f USING (person_id)
        WHERE x.cost_date BETWEEN f.index_date AND f.end_date
        ORDER BY x.person_id, x.cost_date, x.component, x.payer_cost""",
    "cpi_health.csv": "SELECT year, index AS cpi FROM stg_cpi_health ORDER BY year",
    "cohort_drug_2025.csv": """
        SELECT r.rx_id, r.person_id, r.dispense_date, r.din, r.plan_paid, r.total_cost
        FROM fct_drug_dispensations r JOIN cohort USING (person_id)
        WHERE r.dispense_year = 2025 ORDER BY r.rx_id""",
    "drugs.csv": "SELECT din, product, ingredient, atc FROM stg_drugs ORDER BY din",
}
for name, sql in files.items():
    con.execute(f"COPY ({sql}) TO '{out}/{name}' (HEADER, DELIMITER ',')")
    n = con.sql(f"SELECT count(*) FROM ({sql})").fetchall()[0][0]
    size = os.path.getsize(f"{out}/{name}") / 1e6
    print(f"{name:<30}{n:>9,} rows {size:>7.1f} MB")
```

```text
cohort_base.csv                   6,224 rows     0.4 MB
dx250_claims_2019_2024.csv      490,984 rows    11.3 MB
cohort_followup.csv               6,224 rows     0.3 MB
cohort_cost_items.csv           240,341 rows     9.5 MB
cpi_health.csv                        7 rows     0.0 MB
cohort_drug_2025.csv            170,988 rows     9.6 MB
drugs.csv                            16 rows     0.0 MB
```

About 31 MB in seven files. Upload them all into your `corridor` folder (right-click the folder → **Upload files**). Booleans are written as 0/1 and dates as `YYYY-MM-DD`, so nothing has to be guessed.

---

## 9.3 DATA step: read with explicit types (40 min)

A SAS **DATA step** reads or changes data one row at a time. `INFILE` names the file, `LENGTH` fixes the text columns' widths, and `INPUT` lists every column in order, with `$` for text and an informat such as `:yymmdd10.` for dates. A **library** (`libname corr "&path";`) is a folder of SAS datasets. `corr.cohort` is saved on disk, and `work.x` disappears when you sign out.

```sas
/* Day 9.3: read the extract with explicit types, then look at it.
   Change the path to your folder: in SAS Studio, right-click the folder > Properties > Location. */
%let path = /home/u00000000/corridor;
libname corr "&path";

data corr.cohort;
  infile "&path/cohort_base.csv" dsd firstobs=2 truncover;
  length person_id $11 province $2 region $6 sex $1;
  input person_id $ province $ region $ sex $ age income_quintile rural
        index_date :yymmdd10. heart_failure hypertension copd prior_stays physician_visits
        nephrology_visit metformin sglt2 insulin ace_inhibitor statin drug_classes;
  format index_date yymmdd10.;
  label rural = "Lives in a rural area (1 = yes)"
        heart_failure = "Heart failure in the year before index (1 = yes)";
run;

proc contents data=corr.cohort varnum;
run;

proc freq data=corr.cohort;
  tables province sex / nocum;
run;
```

Expected results (PROC FREQ):

```text
=== 01_import.sas: PROC FREQ of province and sex
province  frequency  percent
      ON       3956    63.56
      QC       2268    36.44
sex  frequency  percent
  F       2999    48.18
  M       3225    51.82
```

PROC CONTENTS should list 20 variables: `person_id`, `province`, `region` and `sex` as character (Char), everything else as numeric (Num). SAS has only two types. A date is a number, the days since 1 January 1960, shown through a format such as `yymmdd10.`.

---

## 9.4 BY-group processing: two claims within two years (45 min)

The Day 5 window function, in SAS's own idiom. Sort by person and date. A `BY` statement then gives you `first.person_id` on each person's first row. `LAG()` returns the previous row's value. `RETAIN` keeps a variable's value from one row to the next.

```sas
/* Day 9.4: "two physician claims within two years" (Day 5) with BY-group processing.
   Run 01_import.sas first in the same session (it sets &path and the CORR library). */
data corr.dx250;
  infile "&path/dx250_claims_2019_2024.csv" dsd firstobs=2;
  length person_id $11;
  input person_id $ service_date :yymmdd10.;
  format service_date yymmdd10.;
run;

proc sort data=corr.dx250;
  by person_id service_date;
run;

data corr.two_claims (keep=person_id case_date);
  set corr.dx250;
  by person_id;
  retain found;
  previous = lag(service_date);          /* call LAG on every row, never inside an IF */
  if first.person_id then do;
    previous = .;
    found = 0;
  end;
  if not found and previous ne . and service_date - previous <= 730 then do;
    case_date = service_date;            /* the second claim is the case date */
    found = 1;
    output;
  end;
  format case_date yymmdd10.;
run;

proc sql;
  select count(*) as people format=comma10.,
         min(case_date) as first_case format=yymmdd10.,
         max(case_date) as last_case format=yymmdd10.
  from corr.two_claims;
quit;

proc freq data=corr.two_claims;
  tables case_date / nocum nopercent;
  format case_date year4.;
run;
```

Expected results:

```text
=== 02_two_claims.sas: people with two claims within 730 days, and case dates by year
 people first_case  last_case
  32980 2019-01-01 2024-12-31
 case_year  frequency
      2019      14570
      2020       4198
      2021       2943
      2022       3175
      2023       3852
      2024       4242
```

This extract counts everyone with two claims, including people who died before 2025. Day 5's 28,110 counted only people alive on 31 December 2024. Two SAS traps to remember:

- **Call `LAG()` on every row.** `LAG` returns the value from the last time *that line of code ran*, not the previous row. Inside an `IF`, it skips rows and returns the wrong date, silently.
- **2019 is inflated** (14,570 case dates) for the same reason as Day 5.6: long-standing cases have their first two claims at the start of the data.

---

## 9.5 Table 1 with PROC MEANS, PROC FREQ and PROC SQL (30 min)

```sas
/* Day 9.5: the pieces of Table 1 (Day 6) with PROC MEANS, PROC FREQ and PROC SQL. */
proc means data=corr.cohort n mean std maxdec=1;
  class province;
  var age physician_visits drug_classes;
run;

proc freq data=corr.cohort;
  tables province*(heart_failure sglt2 rural) / nocol nopercent;
run;

/* standardized difference for a 0/1 variable */
proc sql;
  create table work.rural as
  select mean(case when province = 'ON' then rural end) as p_on,
         mean(case when province = 'QC' then rural end) as p_qc
  from corr.cohort;
  select p_on format=6.4, p_qc format=6.4,
         (p_on - p_qc) / sqrt((p_on * (1 - p_on) + p_qc * (1 - p_qc)) / 2) as smd format=6.2
  from work.rural;
quit;
```

Expected results:

```text
=== 03_table_one.sas: PROC MEANS by province
province    n  age_mean  age_std  visits_mean  classes_mean
      ON 3956      79.3      8.5         11.3           4.0
      QC 2268      79.1      8.4         11.3           3.9
PROC FREQ row percents (value = 1)
province  heart_failure_pct  sglt2_pct  rural_pct
      ON              15.29      41.66      11.83
      QC              15.26      38.14      19.93
  p_on   p_qc   smd
0.1183 0.1993 -0.22
```

PROC FREQ shows each cell's count with row percentages. The row percentage for value 1 is the share above. PROC SQL computes the standardized difference for rurality, the same −0.22 as Day 6.

---

## 9.6 Costs with PROC SQL and a macro variable (35 min)

`SELECT ... INTO :cpi2025` stores a value in a **macro variable**. `&cpi2025` then pastes it into later code as text. The cost query joins follow-up, cost items and the price index, inflates to 2025 dollars, and sums by person.

```sas
/* Day 9.6: follow-up costs (Day 7) - join, inflate to 2025 dollars, summarize. */
data corr.followup;
  infile "&path/cohort_followup.csv" dsd firstobs=2;
  length person_id $11 province $2;
  input person_id $ province $ index_date :yymmdd10. end_date :yymmdd10. died days;
  format index_date end_date yymmdd10.;
run;

data corr.cost_items;
  infile "&path/cohort_cost_items.csv" dsd firstobs=2;
  length person_id $11 component $9;
  input person_id $ cost_date :yymmdd10. year component $ payer_cost;
  format cost_date yymmdd10.;
run;

data corr.cpi;
  infile "&path/cpi_health.csv" dsd firstobs=2;
  input year cpi;
run;

/* the 2025 index into a macro variable */
proc sql noprint;
  select cpi into :cpi2025 trimmed from corr.cpi where year = 2025;
quit;
%put NOTE: CPI 2025 = &cpi2025;

proc sql;
  create table corr.fu_costs as
  select f.person_id, f.province, f.days,
         coalesce(sum(i.payer_cost * &cpi2025 / c.cpi), 0) as cost_2025
  from corr.followup as f
       left join corr.cost_items as i on i.person_id = f.person_id
       left join corr.cpi as c on c.year = i.year
  group by f.person_id, f.province, f.days;

  title "Follow-up cost, 2025 dollars";
  select province, count(*) as people,
         sum(cost_2025) / count(*) as per_person format=dollar10.,
         sum(cost_2025) / (sum(days) / 365.25) as per_person_year format=dollar10.
  from corr.fu_costs
  group by province;
  select 'All' as province, count(*) as people,
         sum(cost_2025) / count(*) as per_person format=dollar10.,
         sum(cost_2025) / (sum(days) / 365.25) as per_person_year format=dollar10.
  from corr.fu_costs;
  title;
quit;
```

Expected results:

```text
=== 04_costs.sas: follow-up cost per person and per person-year, 2025 dollars
province  people  per_person  per_person_year
      ON    3956        5397             5582
      QC    2268        4795             4991
     All    6224        5178             5368
```

These are Day 7's numbers ($5,582, $4,991 and $5,368 per person-year): three languages, one answer. SAS PROC SQL allows a `GROUP BY` with columns that are neither grouped nor summarized, and fills them in with a NOTE about "remerging". If you see that NOTE, check your `GROUP BY`.

---

## 9.7 PROC IMPORT and the leading zero (20 min)

**Bug of the day.** PROC IMPORT is the quick way to read a CSV: SAS guesses each column's type. It guesses that a DIN is a number.

```sas
/* Day 9 bug of the day: PROC IMPORT guesses types, and a DIN becomes a number. */
proc import datafile="&path/cohort_drug_2025.csv" out=work.rx_guess dbms=csv replace;
  guessingrows=max;
run;

proc contents data=work.rx_guess varnum;   /* din: Num - 09900066 is now 9900066 */
run;

/* a code list typed as text, the way formularies print DINs */
data work.sglt2;
  length din $8;
  input din $;
  datalines;
09900066
09900074
;
run;

/* 1. joining a number to text: SAS stops with an ERROR about different data types */
proc sql;
  select count(*) as matches from work.rx_guess as r inner join work.sglt2 as s on r.din = s.din;
quit;

/* 2. the tempting "fix" runs, but PUT(din, 8.) writes "9900066" with a leading blank, not "09900066" */
proc sql;
  select count(*) as matches_put_8 from work.rx_guess as r
         inner join work.sglt2 as s on put(r.din, 8.) = s.din;
quit;

/* 3. the real fix: read the DIN as text in the first place */
data work.rx;
  infile "&path/cohort_drug_2025.csv" dsd firstobs=2;
  length rx_id $12 person_id $11 din $8;
  input rx_id $ person_id $ dispense_date :yymmdd10. din $ plan_paid total_cost;
  format dispense_date yymmdd10.;
run;

proc sql;
  select count(*) as sglt2_claims from work.rx as r inner join work.sglt2 as s on r.din = s.din;
quit;
```

Expected results:

```text
=== 05_bug_proc_import.sas: SGLT2 claims in the cohort's 2025 drug extract
 sglt2_claims_with_text_din
                      19306
 matches_after_put_8
                   0
```

What happens at each step:

1. PROC CONTENTS shows `din` as **Num**, and `09900066` is stored as 9900066 (Day 3's bug, in SAS).
2. Joining that number to a text code list stops with an **ERROR**: the expressions have different data types. At least SAS refuses loudly.
3. The tempting fix, `put(r.din, 8.)`, runs without an error and matches **0** claims. It produces `" 9900066"`, right-aligned with a blank where the zero was. (`put(r.din, z8.)` would restore the zero. Knowing that is good, but needing it is the warning sign.)
4. Reading `din` as `$8` text in a DATA step gives the 19,306 SGLT2 claims.

Rule: **use PROC IMPORT to look at a file, and a DATA step with explicit types to read it.**

---

## 9.8 Mini-project: a macro and an Excel report (30 min)

A SAS **macro** writes SAS code for you. `%share(sglt2)` generates the PROC SQL that summarizes one variable, and five calls build the table. ODS sends results to Excel, and PROC EXPORT writes a CSV.

```sas
/* Day 9 mini-project: a macro that adds one line per characteristic, and an Excel report. */
proc datasets lib=work nolist;
  delete table1;
quit;

%macro share(var);
  proc sql;
    create table work._row as
    select "&var" as characteristic length=20,
           sum(case when province = 'ON' then &var else 0 end) as on_n,
           mean(case when province = 'ON' then &var end) as on_pct format=percent8.1,
           sum(case when province = 'QC' then &var else 0 end) as qc_n,
           mean(case when province = 'QC' then &var end) as qc_pct format=percent8.1
    from corr.cohort;
  quit;
  proc append base=work.table1 data=work._row force;
  run;
%mend share;

%share(heart_failure)
%share(hypertension)
%share(copd)
%share(sglt2)
%share(insulin)

proc print data=work.table1 noobs;
run;

ods excel file="&path/table1_sas.xlsx" options(sheet_name="Table 1");
proc print data=work.table1 noobs;
run;
ods excel close;

proc export data=corr.fu_costs outfile="&path/fu_costs_sas.csv" dbms=csv replace;
run;
```

Expected results (`table1_sas.xlsx`, with the percentages shown as `15.3%`):

```text
=== 06_mini_project_report.sas: share with each condition or drug, by province
characteristic  on_n  on_pct  qc_n  qc_pct
 heart_failure   605    15.3   346    15.3
  hypertension  2789    70.5  1620    71.4
          copd   238     6.0   154     6.8
         sglt2  1648    41.7   865    38.1
       insulin  1067    27.0   568    25.0
```

**Try it (10 min).** Without creating a new variable, count the cohort by age group (66–74, 75–84, 85+) and province. Use PROC FORMAT.

<details><summary>Solution</summary>

```sas
/* Day 9 exercise: age groups with PROC FORMAT - no new variable needed. */
proc format;
  value agegrp 66-74 = '66-74'
               75-84 = '75-84'
               85-high = '85+';
run;

proc freq data=corr.cohort;
  tables age*province / norow nocol nopercent;
  format age agegrp.;
run;
```

Expected results:

```text
=== 07_exercise_age_groups.sas: age groups by province (PROC FORMAT)
age_group   ON  QC
    66-74 1318 762
    75-84 1580 902
      85+ 1058 604
```

A format changes how values are *displayed and grouped*, not the values themselves. That is why PROC FREQ can group ages into three bands without a new column.

</details>

### 9.9 Save your work

Download your programs from SAS Studio (right-click → Download) into `day09/sas/`, then commit. The extract is generated, so keep `sas_extract/` out of Git.

```python
def sas_inputs():
    """(csv file, variables in the INPUT statement) for every DATA step that reads a CSV."""
    found = []
    for name in sorted(os.listdir(SAS)):
        text = open(os.path.join(SAS, name), encoding="utf-8").read()
        for m in re.finditer(r'infile\s+"&path/([\w.]+)".*?;\s*(?:length[^;]*;\s*)?input\s+([^;]*);', text, re.S | re.I):
            tokens = [t for t in m.group(2).split() if not t.startswith(":") and t != "$" and not t.endswith(".")]
            found.append((name, m.group(1), [t.lower() for t in tokens]))
    return found


@pytest.mark.skipif(not os.path.exists(EXTRACT), reason="build the SAS extract first (Day 9)")
@pytest.mark.parametrize("program,file,variables", sas_inputs())
def test_sas_input_matches_csv_header(program, file, variables):
    with open(os.path.join(EXTRACT, file), newline="", encoding="utf-8") as f:
        header = [h.lower() for h in next(csv.reader(f))]
    assert variables == header, f"{program} reads {file} with the wrong columns"
```

```text
python -m pytest -q
git add .
git commit -m "Day 9: the cohort in SAS"
```

### Day 9 checklist

- [ ] SAS Studio runs, my `corridor` folder holds the extract, and `%let path` points to it
- [ ] I read every file with a DATA step and explicit types, and I read the log after every run
- [ ] My BY-group program finds the same two-claims people as the expected results
- [ ] PROC MEANS, PROC FREQ and PROC SQL reproduce Table 1 and the Day 7 costs
- [ ] I can explain the PROC IMPORT leading-zero trap and why `put(din, 8.)` does not fix it

## Bloc français (30 min)

**Thème : un extrait de données et un programme SAS.**

> Le chercheur ne reçoit pas toute la base de données, mais un extrait limité à sa cohorte. Il lit chaque fichier avec une étape DATA en précisant le type de chaque variable. Avant d'analyser les résultats, il consulte toujours le journal, car SAS signale plusieurs problèmes par de simples avertissements. Une macro permet de répéter le même calcul pour plusieurs variables sans copier le code.

| Français | English |
|---|---|
| un extrait de données | a data extract |
| la base de données | the database |
| une étape DATA | a DATA step |
| une procédure | a procedure (PROC) |
| le journal | the log |
| un avertissement | a warning |
| une erreur | an error |
| le type (numérique, caractère) | the type (numeric, character) |
| un format | a format |
| une macro, une variable macro | a macro, a macro variable |
| un rapport | a report |
| télécharger, téléverser | to download, to upload |

**Exercices**

1. Translate: "Read the log after every run."
2. Translate: « PROC IMPORT a lu le DIN comme un nombre, et le zéro initial a disparu. »
3. In three French sentences, explain what a SAS format does in the age-group exercise.

<details><summary>Réponses</summary>

1. *Lisez le journal après chaque exécution.*
2. "PROC IMPORT read the DIN as a number, and the leading zero disappeared."
3. Example: *Un format change la façon d'afficher et de regrouper les valeurs, sans les modifier. Avec le format agegrp., PROC FREQ regroupe les âges en trois tranches. On n'a donc pas besoin de créer une nouvelle variable.*

</details>
