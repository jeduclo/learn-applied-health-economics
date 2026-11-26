# DAY 4 — Build the Warehouse with DuckDB and dbt

Days 1–3 worked on one year of claims read straight from CSV files. Real studies need many years, a registry that knows who died, and tables that every analyst on a project reads the same way. Today you rebuild the data as a **warehouse**: staging models that read the raw files, mart tables for people, claims, stays, drugs and person-years, and tests that run every time it is built. The tool is **dbt** (data build tool) on DuckDB. It is the same pattern analytics teams use in hospitals, consultancies and pharma RWE groups.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 4.1 Why a warehouse |
| 0:35 – 1:15 | 4.2 Seven years of data, and the people the 2024 file missed |
| 1:15 – 1:30 | Break |
| 1:30 – 2:20 | 4.3 A dbt project: staging and marts |
| 2:20 – 3:00 | 4.4 Build and test |
| 3:00 – 3:15 | Break |
| 3:15 – 3:45 | 4.5 A tour of the warehouse |
| 3:45 – 4:05 | 4.6 A join that copies rows |
| 4:05 – 4:45 | 4.7 Mini-project: seven years at a glance |
| 4:45 – 5:00 | 4.8 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 4.1 Why a warehouse (35 min)

On Day 3, every script repeated the same joins: claims to the fee table, drug claims to the drug table, stays to the province's cost per weighted case. That is fine for one person on one day. It breaks down when four analysts each write the join slightly differently, or when a new year of data arrives.

A warehouse puts each rule in one place:

| Layer | What it does | Example |
|---|---|---|
| **Raw** | The files as delivered. Never edited | `data/physician_claims_2023.csv.gz` |
| **Staging** (`stg_`) | One model per source: read it, set types, stack the years. No business rules | `stg_physician_claims` |
| **Marts** (`dim_`, `fct_`, `mart_`) | Tables analysts use: one row per person, claim, stay or person-year, with the rules applied once | `fct_hospital_stays` (with cost), `fct_person_years` |
| **Tests** | Checks that must pass every build | every `rx_id` unique; every claim inside the person's registry window |

**dbt** turns this into code. Each model is a `SELECT` statement in a `.sql` file. `{{ ref('stg_drugs') }}` points to another model, so dbt knows the build order. Tests are a few lines of YAML or SQL, and `dbt build` builds and tests everything in order. Because it is all text in Git, a reviewer can read exactly how `cost` was computed.

> **Why it matters at work:** HTA reviewers and journal referees ask how each variable was derived. A dbt project answers with the code itself, plus tests showing the rules held.
>
> **Where you'll meet this:** RWE teams in pharma and consulting · hospital analytics groups · any project with more than one analyst · Module 8's reproducible pipelines

---

## 4.2 Seven years of data, and the people the 2024 file missed (40 min)

Run the generator again. It keeps every Days 1–3 file byte for byte and adds:

- claims for 2019–2023 and 2025, as gzipped CSV (`*.csv.gz`, which DuckDB reads directly)
- `registry_deceased_2019_2023.csv`: people who died before 2024
- `registry_updates_2025.csv`: deaths in 2025
- `drug_plan_eligibility_updates.csv`: plan periods for those people, and people who turned 65 in 2025
- Renavex's first claims, in Ontario from its listing on 1 October 2025

```text
python data/make_data.py       # about 2.5 minutes; data/ grows to about 270 MB
```

```python
"""Day 4.2: what the generator added, and why the 2024 file was not enough."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import DATA, show  # noqa: E402
import duckdb  # noqa: E402

con = duckdb.connect()
d = DATA.replace("\\", "/")

print("--- Claim files by year")
show(con, f"""
    SELECT year, physician, hospital, drug FROM (
        SELECT regexp_extract(filename, '(\\d{{4}})', 1)::INT AS year, 'physician' AS kind, count(*) AS n
        FROM read_csv('{d}/physician_claims_*.csv*', union_by_name = true, filename = true,
                      types = {{'fee_code': 'VARCHAR', 'dx_code': 'VARCHAR'}}) GROUP BY ALL
        UNION ALL
        SELECT regexp_extract(filename, '(\\d{{4}})', 1)::INT, 'hospital', count(*)
        FROM read_csv('{d}/hospital_discharges_*.csv*', union_by_name = true, filename = true,
                      types = {{'mrdx': 'VARCHAR', 'dx2': 'VARCHAR', 'dx3': 'VARCHAR', 'dx4': 'VARCHAR',
                                'cmg': 'VARCHAR', 'main_intervention': 'VARCHAR'}}) GROUP BY ALL
        UNION ALL
        SELECT regexp_extract(filename, '(\\d{{4}})', 1)::INT, 'drug', count(*)
        FROM read_csv('{d}/drug_claims_*.csv*', union_by_name = true, filename = true,
                      types = {{'din': 'VARCHAR'}}) GROUP BY ALL)
    PIVOT (sum(n) FOR kind IN ('physician', 'hospital', 'drug')) ORDER BY year""")

print("\n--- The registry, piece by piece")
show(con, f"""
    SELECT 'persons.csv (alive on 2024-01-01)' AS file, count(*) AS people, count(death_date) AS deaths
    FROM '{d}/persons.csv'
    UNION ALL
    SELECT 'registry_deceased_2019_2023.csv', count(*), count(death_date) FROM '{d}/registry_deceased_2019_2023.csv'
    UNION ALL
    SELECT 'registry_updates_2025.csv (deaths in 2025)', count(*), count(death_date)
    FROM '{d}/registry_updates_2025.csv'""")

print("\n--- Why the 2024 file alone misleads: deaths per 1,000 people alive on 1 January")
show(con, f"""
    WITH everyone AS (
        SELECT person_id, registry_start, death_date FROM '{d}/persons.csv'
        UNION ALL BY NAME
        SELECT person_id, registry_start, death_date FROM '{d}/registry_deceased_2019_2023.csv'),
    years AS (SELECT unnest(range(2019, 2025)) AS year)
    SELECT year,
           round(1000 * count_if(year(death_date) = year AND person_id LIKE 'P%')
                 / count_if(person_id LIKE 'P%'), 2)                                   AS using_2024_file_only,
           round(1000 * count_if(year(death_date) = year) / count(*), 2)              AS using_full_registry
    FROM everyone CROSS JOIN years
    WHERE registry_start <= make_date(year, 1, 1)
      AND (death_date IS NULL OR death_date >= make_date(year, 1, 1))
    GROUP BY year ORDER BY year""")
```

```text
--- Claim files by year
 year  physician  hospital   drug
 2019     913844     25427 453469
 2020     925971     25662 510727
 2021     944419     25908 571086
 2022     970894     26389 642689
 2023    1008305     26912 735863
 2024    1058159     27619 823487
 2025    1065145     27206 762447

--- The registry, piece by piece
                                      file  people  deaths
         persons.csv (alive on 2024-01-01)  250000    2479
           registry_deceased_2019_2023.csv   12711   12711
registry_updates_2025.csv (deaths in 2025)    2495    2495

--- Why the 2024 file alone misleads: deaths per 1,000 people alive on 1 January
 year  using_2024_file_only  using_full_registry
 2019                  0.00                10.74
 2020                  0.00                10.34
 2021                  0.00                10.65
 2022                  0.00                10.98
 2023                  0.00                10.69
 2024                  9.94                 9.94
```

Look at the last table. `persons.csv` lists people **alive on 1 January 2024**. Measured with that file alone, nobody died in 2019–2023, because everyone who did is missing from it. This is **survivor bias**, and it creeps into real studies whenever someone takes "the current registry" as the population for earlier years. Any study that follows people from 2019 needs the full registry, deaths included. The warehouse builds that registry once, so nobody has to remember.

---

## 4.3 A dbt project: staging and marts (50 min)

The project lives in `warehouse/`:

```text
warehouse/
├── dbt_project.yml        # project settings
├── profiles.yml           # where the DuckDB file lives
├── macros/                # read_data(), a generic test
├── models/
│   ├── staging/           # stg_*: one per source file
│   └── marts/             # dim_person, fct_*, mart_annual_summary, schema.yml (tests)
└── tests/                 # singular tests: one SQL query that must return no rows
```

```yaml
name: corridor
version: "1.0.0"
config-version: 2
profile: corridor

model-paths: ["models"]
test-paths: ["tests"]
macro-paths: ["macros"]

vars:
  data_dir: "../data"      # relative to this folder: run dbt from warehouse/

models:
  corridor:
    staging:
      +materialized: table      # small: lookups, registry, eligibility
      stg_physician_claims:
        +materialized: ephemeral  # the big claim files are read straight into the marts
      stg_hospital_discharges:
        +materialized: ephemeral
      stg_drug_claims:
        +materialized: ephemeral
    marts:
      +materialized: table
```

```yaml
corridor:
  target: dev
  outputs:
    dev:
      type: duckdb
      path: corridor.duckdb
      threads: 4
```

A small macro reads raw files with code columns kept as text (Day 3's lesson). The pattern `physician_claims_*.csv*` picks up the 2024 CSV and every `.csv.gz` year at once:

```sql
{# Read one CSV (or a glob of CSV and .csv.gz files) from data/, keeping code columns as text. #}
{% macro read_data(pattern, text_cols=[]) -%}
read_csv('{{ var("data_dir") }}/{{ pattern }}', union_by_name = true
         {%- if text_cols %}, types = { {%- for c in text_cols %}'{{ c }}': 'VARCHAR'{% if not loop.last %}, {% endif %}{% endfor -%} }{% endif %})
{%- endmacro %}
```

**Staging.** The registry model stacks the two registry files and applies the 2025 deaths. Claims models are one line each:

```sql
-- The registry: people alive on 2024-01-01, people who died in 2019-2023, and 2025 deaths.
with base as (
    select *, true as in_2024_file from {{ read_data('persons.csv') }}
    union all by name
    select *, false as in_2024_file from {{ read_data('registry_deceased_2019_2023.csv') }}
),
updates as (
    select person_id, death_date as death_date_2025 from {{ read_data('registry_updates_2025.csv') }}
)
select
    b.person_id, b.province, b.region, b.sex, b.birth_date, b.income_quintile, b.rural,
    b.registry_start,
    coalesce(b.death_date, u.death_date_2025) as death_date,
    b.in_2024_file
from base b
left join updates u using (person_id)
```

```sql
select * from {{ read_data('physician_claims_*.csv*', ['fee_code', 'dx_code']) }}
```

The three claim models are `ephemeral`: dbt pastes them into the marts as subqueries instead of creating views. A DuckDB view would store the relative path `../data/...`, and that path only works when you run from `warehouse/`.

**Marts.** Each mart applies one rule. Hospital stays get their cost (Day 3), diagnoses are unpivoted (Day 3), and `fct_person_years` gives one row per person per year they were observed:

```sql
-- One row per discharge, costed as RIW x cost per weighted case (Day 3).
select
    h.abstract_id, h.person_id, h.province, h.admit_date, h.discharge_date, year(h.discharge_date) as discharge_year,
    h.los_days, h.mrdx, h.dx2, h.dx3, h.dx4, h.main_intervention, h.cmg, h.riw, h.discharge_disposition,
    round(h.riw * p.cost_per_weighted_case, 2) as cost
from {{ ref('stg_hospital_discharges') }} h
join {{ ref('stg_provinces') }} p using (province)
```

```sql
-- One row per person and calendar year they were observed (2019-2025):
-- observed days, death in the year, age on 1 January, and days on a public drug plan.
with years as (select unnest(range(2019, 2026)) as year),
spans as (
    select p.person_id, p.province, p.region, p.sex, p.birth_date, p.income_quintile, p.rural, y.year,
           greatest(p.registry_start, make_date(y.year, 1, 1))                        as obs_start,
           least(coalesce(p.death_date, make_date(y.year, 12, 31)), make_date(y.year, 12, 31)) as obs_end,
           p.death_date
    from {{ ref('dim_person') }} p cross join years y
),
observed as (
    select * from spans where obs_end >= obs_start
),
plan_days as (
    select o.person_id, o.year,
           sum(date_diff('day', greatest(o.obs_start, e.start_date),
                         least(o.obs_end, coalesce(e.end_date, o.obs_end))) + 1) as public_plan_days
    from observed o
    join {{ ref('stg_drug_plan_eligibility') }} e
      on e.person_id = o.person_id
     and e.start_date <= o.obs_end
     and coalesce(e.end_date, o.obs_end) >= o.obs_start
    group by all
)
select
    o.person_id, o.year, o.province, o.region, o.sex, o.income_quintile, o.rural,
    date_diff('year', o.birth_date, make_date(o.year, 1, 1))
        - (strftime(o.birth_date, '%m-%d') > '01-01')::int                  as age_jan1,
    o.obs_start, o.obs_end,
    date_diff('day', o.obs_start, o.obs_end) + 1                            as days_observed,
    coalesce(o.death_date between o.obs_start and o.obs_end, false)          as died,
    coalesce(pd.public_plan_days, 0)                                         as public_plan_days
from observed o
left join plan_days pd using (person_id, year)
```

`fct_person_years` is the denominator table for the rest of the course. It holds days observed, death in the year, age on 1 January, and days on a public drug plan (Day 2's coverage gap, now for every year).

**Tests.** `schema.yml` declares generic tests: `unique`, `not_null`, `accepted_values`, and `relationships`, which checks that every claim's person exists in `dim_person`:

```yaml
version: 2

models:
  - name: dim_person
    description: One row per person in the registry, 2019-2025.
    columns:
      - name: person_id
        data_tests: [unique, not_null]
      - name: province
        data_tests:
          - accepted_values:
              arguments:
                values: ["ON", "QC"]
      - name: registry_start
        data_tests: [not_null]

  - name: fct_physician_claims
    columns:
      - name: claim_id
        data_tests: [unique, not_null]
      - name: person_id
        data_tests:
          - relationships:
              arguments:
                to: ref('dim_person')
                field: person_id
      - name: fee_description
        data_tests: [not_null]

  - name: fct_hospital_stays
    columns:
      - name: abstract_id
        data_tests: [unique, not_null]
      - name: person_id
        data_tests:
          - relationships:
              arguments:
                to: ref('dim_person')
                field: person_id
      - name: cost
        data_tests: [not_null]

  - name: fct_drug_dispensations
    columns:
      - name: rx_id
        data_tests: [unique, not_null]
      - name: person_id
        data_tests:
          - relationships:
              arguments:
                to: ref('dim_person')
                field: person_id
      - name: atc
        data_tests: [not_null]

  - name: fct_person_years
    data_tests:
      - unique_combination:
          arguments:
            columns: ["person_id", "year"]
```

A **singular test** is a query that must return no rows. Two catch rules that a type check cannot:

```sql
-- Every physician claim falls between the person's registry start and death.
select c.claim_id
from {{ ref('fct_physician_claims') }} c
join {{ ref('dim_person') }} p using (person_id)
where c.service_date < p.registry_start
   or c.service_date > coalesce(p.death_date, date '9999-12-31')
```

```sql
-- Every public drug claim falls inside one of the person's public plan periods, for that plan.
select r.rx_id
from {{ ref('fct_drug_dispensations') }} r
where not exists (
    select 1 from {{ ref('stg_drug_plan_eligibility') }} e
    where e.person_id = r.person_id and e.plan_id = r.plan_id
      and r.dispense_date >= e.start_date
      and r.dispense_date <= coalesce(e.end_date, date '9999-12-31')
)
```

---

## 4.4 Build and test (40 min)

From the `warehouse` folder:

```text
cd warehouse
dbt build --profiles-dir .
```

`dbt build` runs every model and test in dependency order, and stops downstream models if a test fails. The course script calls dbt from Python and prints a summary without timings, so your output matches the notes:

```python
"""Day 4.4: build the warehouse with dbt and list what was built and tested.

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
type   materialized  name                                                                    status
model  table         dim_person                                                              success
model  table         fct_drug_dispensations                                                  success
model  table         fct_hospital_diagnoses                                                  success
model  table         fct_hospital_stays                                                      success
model  table         fct_person_years                                                        success
model  table         fct_physician_claims                                                    success
model  table         mart_annual_summary                                                     success
model  table         stg_atc                                                                 success
model  table         stg_cci                                                                 success
model  table         stg_cci_sections                                                        success
model  table         stg_cmg                                                                 success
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
test                 accepted_values_dim_person_province__ON__QC                             pass
test                 claims_inside_registry_window                                           pass
test                 din_is_eight_characters                                                 pass
test                 drug_claims_on_a_public_plan                                            pass
test                 not_null_dim_person_person_id                                           pass
test                 not_null_dim_person_registry_start                                      pass
test                 not_null_fct_drug_dispensations_atc                                     pass
test                 not_null_fct_drug_dispensations_rx_id                                   pass
test                 not_null_fct_hospital_stays_abstract_id                                 pass
test                 not_null_fct_hospital_stays_cost                                        pass
test                 not_null_fct_physician_claims_claim_id                                  pass
test                 not_null_fct_physician_claims_fee_description                           pass
test                 relationships_fct_drug_dispensations_person_id__person_id__ref_dim_per  pass
test                 relationships_fct_hospital_stays_person_id__person_id__ref_dim_person_  pass
test                 relationships_fct_physician_claims_person_id__person_id__ref_dim_perso  pass
test                 stays_end_after_they_start                                              pass
test                 unique_combination_fct_person_years_person_id__year                     pass
test                 unique_dim_person_person_id                                             pass
test                 unique_fct_drug_dispensations_rx_id                                     pass
test                 unique_fct_hospital_stays_abstract_id                                   pass
test                 unique_fct_physician_claims_claim_id                                    pass

23 models, 21 tests, 0 problems
```

Python code now opens the warehouse read-only with `corridor.db.warehouse()`:

```python
def warehouse():
    """Read-only connection to the dbt-built warehouse (Day 4 onward)."""
    if not os.path.exists(WAREHOUSE):
        raise FileNotFoundError("warehouse/corridor.duckdb is missing: run  cd warehouse; dbt build --profiles-dir .")
    con = duckdb.connect(WAREHOUSE, read_only=True)
    con.execute("""CREATE TEMP MACRO age_on(birth, d) AS
                   date_diff('year', birth, d) - (strftime(d, '%m-%d') < strftime(birth, '%m-%d'))::INT""")
    return con
```

**Try it (10 min).** Write a singular test that fails if any hospital stay is discharged before it was admitted, or if `los_days` doesn't match the dates. Save it in `warehouse/tests/` and rebuild.

<details><summary>Solution</summary>

```sql
-- Day 4 exercise: no hospital stay is discharged before it is admitted,
-- and the length of stay matches the dates.
select abstract_id
from {{ ref('fct_hospital_stays') }}
where discharge_date < admit_date
   or los_days <> date_diff('day', admit_date, discharge_date) + 1
```

It appears in the build summary above as `stays_end_after_they_start ... pass`. Tests like this cost nothing to keep, and they catch a broken data delivery before it reaches an analysis.

</details>

---

## 4.5 A tour of the warehouse (30 min)

```python
"""Day 4.5: a tour of the warehouse."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()

print("--- Tables (marts) and their size")
show(con, """
    SELECT table_name, estimated_size AS rows
    FROM duckdb_tables() WHERE schema_name = 'main' ORDER BY table_name""")

print("\n--- One person's 2025 in the warehouse")
pid = con.sql("""SELECT person_id FROM fct_drug_dispensations WHERE din = '09900171'
                 ORDER BY person_id LIMIT 1""").fetchall()[0][0]
show(con, f"SELECT * FROM fct_person_years WHERE person_id = '{pid}' AND year >= 2023 ORDER BY year")
show(con, f"""SELECT dispense_date, ingredient, plan_id, total_cost, patient_paid, plan_paid
              FROM fct_drug_dispensations WHERE person_id = '{pid}' AND dispense_date >= DATE '2025-09-01'
              ORDER BY dispense_date, ingredient""")

print("\n--- Person-years by province and year")
show(con, """
    PIVOT (SELECT province, year, sum(days_observed) / 365.25 AS py FROM fct_person_years GROUP BY ALL)
    ON year USING round(sum(py))::BIGINT GROUP BY province ORDER BY province""")
```

```text
--- Tables (marts) and their size
               table_name    rows
               dim_person  262711
   fct_drug_dispensations 4499768
   fct_hospital_diagnoses  323570
       fct_hospital_stays  185123
         fct_person_years 1717853
     fct_physician_claims 6886737
      mart_annual_summary      14
                  stg_atc      45
                  stg_cci       6
         stg_cci_sections       7
                  stg_cmg      13
stg_drug_plan_eligibility  118784
           stg_drug_plans       9
                stg_drugs      16
            stg_fee_codes      13
                stg_icd10      19
       stg_icd10_chapters       9
              stg_icd9_dx      12
              stg_persons  262711
     stg_pharmacy_pricing       2
            stg_provinces       2
              stg_regions      11
   stg_renavex_milestones       9

--- One person's 2025 in the warehouse
  person_id  year province region sex  income_quintile  rural  age_jan1  obs_start    obs_end  days_observed  died  public_plan_days
P00AB8A5E97  2024       ON ON-WST   F                5      0        99 2024-03-21 2024-12-31            286 False               286
P00AB8A5E97  2025       ON ON-WST   F                5      0       100 2025-01-01 2025-12-31            365 False               365
dispense_date              ingredient plan_id  total_cost  patient_paid  plan_paid
   2025-09-11           dapagliflozin  ODB-65       83.67          6.11      77.56
   2025-09-18                ramipril  ODB-65       12.23          6.11       6.12
   2025-10-10           dapagliflozin  ODB-65       83.67          6.11      77.56
   2025-10-19                ramipril  ODB-65       12.23          6.11       6.12
   2025-11-13           dapagliflozin  ODB-65       83.67          6.11      77.56
   2025-11-20                ramipril  ODB-65       12.23          6.11       6.12
   2025-11-23 renavexiban (fictional)  ODB-65      133.57          6.11     127.46
   2025-12-14           dapagliflozin  ODB-65       83.67          6.11      77.56
   2025-12-21                ramipril  ODB-65       12.23          6.11       6.12
   2025-12-27 renavexiban (fictional)  ODB-65      133.57          6.11     127.46

--- Person-years by province and year
province   2019   2020   2021   2022   2023   2024   2025
      ON 144572 147029 148774 151008 153132 154461 152707
      QC  88047  89657  90858  92159  93531  94450  93399
```

One person, three tables. In `fct_person_years` she joins the registry in March 2024, so 2024 has 286 observed days. In `fct_drug_dispensations` her autumn 2025 shows dapagliflozin and ramipril every month, and then, from 23 November, Renavex at $6.11 a fill to her and $127.46 to ODB. Those are Day 1's numbers, now part of a seven-year history.

---

## 4.6 A join that copies rows (20 min)

**Bug of the day.** A colleague wants each drug claim with the person's plan description, and joins claims to the eligibility table on `person_id` alone:

```python
"""Day 4 bug of the day: a join that copies rows (fan-out).

A colleague wants each drug claim with the person's plan description, and joins the
claims to the eligibility table on person_id alone.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import warehouse  # noqa: E402

con = warehouse()
right = con.sql("""SELECT count(*), sum(plan_paid) FROM fct_drug_dispensations
                   WHERE dispense_year = 2025""").fetchall()[0]
wrong = con.sql("""
    SELECT count(*), sum(r.plan_paid), count(DISTINCT r.rx_id)
    FROM fct_drug_dispensations r
    JOIN stg_drug_plan_eligibility e ON e.person_id = r.person_id      -- the bug: no date or plan condition
    WHERE r.dispense_year = 2025""").fetchall()[0]
fixed = con.sql("""
    SELECT count(*), sum(r.plan_paid)
    FROM fct_drug_dispensations r
    JOIN stg_drug_plan_eligibility e
      ON e.person_id = r.person_id AND e.plan_id = r.plan_id
     AND r.dispense_date BETWEEN e.start_date AND coalesce(e.end_date, DATE '9999-12-31')
    WHERE r.dispense_year = 2025""").fetchall()[0]

print(f"2025 drug claims:            {right[0]:>9,}   plan paid ${right[1]:>14,.2f}")
print(f"after the person-only join:  {wrong[0]:>9,}   plan paid ${wrong[1]:>14,.2f}   "
      f"({wrong[2]:,} distinct claims)")
print(f"after joining on dates too:  {fixed[0]:>9,}   plan paid ${fixed[1]:>14,.2f}")
print(f"\nThe bug adds {wrong[0] - right[0]:,} copies and ${wrong[1] - right[1]:,.2f} of spending that never happened.")
print("dbt's unique test on rx_id would fail on the buggy model:",
      f"{wrong[0] - wrong[2]:,} duplicate rx_id rows.")
```

```text
2025 drug claims:              762,447   plan paid $ 16,745,079.56
after the person-only join:    775,062   plan paid $ 17,046,244.38   (762,447 distinct claims)
after joining on dates too:    762,447   plan paid $ 16,745,079.56

The bug adds 12,615 copies and $301,164.82 of spending that never happened.
dbt's unique test on rx_id would fail on the buggy model: 12,615 duplicate rx_id rows.
```

People with two plan periods (social assistance before 65, then seniors' coverage) appear twice, once per period. That adds 12,615 claims and $301,164.82 of plan spending that never happened. The fix is to join on what makes the match unique: the plan and the date. The defence is a `unique` test on the key of every fact table. dbt would have failed the build before anyone saw the inflated cost.

**Rule:** after every join, check that the row count is what you expect. If one claim should match one plan period, the counts before and after must be equal.

---

## 4.7 Mini-project: seven years at a glance (40 min)

Build `mart_annual_summary`: one row per province and year, with person-years, deaths, physician claims, hospital stays and cost per person-year, people with two or more diabetes claims, SGLT2 users and Renavex users.

```sql
-- Day 4 mini-project: one row per province and year.
with py as (
    select province, year, count(*) as people_observed, sum(days_observed) / 365.25 as person_years,
           count_if(died) as deaths, sum(public_plan_days) / 365.25 as public_plan_years
    from {{ ref('fct_person_years') }} group by all
),
visits as (
    select province, service_year as year, count(*) as physician_claims, sum(paid_amount) as physician_paid
    from {{ ref('fct_physician_claims') }} group by all
),
diabetes as (
    -- two or more diabetes claims in the year: one-off rule-out visits barely move it
    select province, year, count(*) as people_2plus_diabetes_claims
    from (select person_id, any_value(province) as province, service_year as year
          from {{ ref('fct_physician_claims') }} where dx_code = '250'
          group by person_id, service_year having count(*) >= 2)
    group by all
),
stays as (
    select province, discharge_year as year, count(*) as stays, sum(cost) as hospital_cost
    from {{ ref('fct_hospital_stays') }} group by all
),
drugs as (
    select province, dispense_year as year, count(*) as drug_claims, sum(plan_paid) as drug_plan_paid,
           count(distinct person_id) filter (atc like 'A10BK%') as sglt2_users,
           count(distinct person_id) filter (din = '09900171') as renavex_users
    from {{ ref('fct_drug_dispensations') }} group by all
)
select
    province, year, people_observed, round(person_years) as person_years, deaths,
    round(1000 * deaths / person_years, 2)                 as deaths_per_1000_py,
    round(physician_claims / person_years, 2)              as claims_per_py,
    round(1000 * stays / person_years, 1)                  as stays_per_1000_py,
    round(hospital_cost / person_years, 2)                 as hospital_cost_per_py,
    round(public_plan_years)                               as public_plan_years,
    drug_claims, round(drug_plan_paid) as drug_plan_paid,
    people_2plus_diabetes_claims, sglt2_users, renavex_users
from py
left join visits using (province, year)
left join diabetes using (province, year)
left join stays using (province, year)
left join drugs using (province, year)
order by province, year
```

```python
"""Day 4 mini-project: seven years at a glance, from the annual summary mart."""

import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import ROOT, show, warehouse  # noqa: E402

con = warehouse()
df = show(con, """SELECT province, year, people_observed, person_years, deaths_per_1000_py, claims_per_py,
                         stays_per_1000_py, hospital_cost_per_py, people_2plus_diabetes_claims, sglt2_users,
                         renavex_users
                  FROM mart_annual_summary ORDER BY province, year""")

fig, axes = plt.subplots(1, 3, figsize=(13, 3.6))
panels = [("people_2plus_diabetes_claims", "People with 2+ diabetes claims in the year"),
          ("sglt2_users", "SGLT2 inhibitor users (public plans)"),
          ("stays_per_1000_py", "Hospital stays per 1,000 person-years")]
for ax, (col, title) in zip(axes, panels):
    for prov, colour in (("ON", "#2563eb"), ("QC", "#d97706")):
        part = df[df.province == prov]
        ax.plot(part.year, part[col], marker="o", color=colour, label=prov)
    ax.set_title(title, fontsize=10)
    ax.set_xticks(range(2019, 2026))
    ax.tick_params(labelsize=8)
    ax.grid(alpha=0.3)
    ax.set_ylim(bottom=0)
axes[0].legend(frameon=False)
fig.tight_layout()
path = os.path.join(ROOT, "figures", "day04_trends.png")
fig.savefig(path, dpi=130, metadata={"Software": None})
print("\nSaved figures/day04_trends.png")
```

```text
province  year  people_observed  person_years  deaths_per_1000_py  claims_per_py  stays_per_1000_py  hospital_cost_per_py  people_2plus_diabetes_claims  sglt2_users  renavex_users
      ON  2019           147214        144572               10.50           3.94              107.1                972.12                          9179         1324              0
      ON  2020           149360        147029               10.54           3.93              108.1                989.99                          9826         1491              0
      ON  2021           151506        148774               10.49           3.96              109.0                991.09                         10750         1722              0
      ON  2022           153830        151008               11.01           4.01              108.8                989.18                         11838         2144              0
      ON  2023           155942        153132               10.90           4.09              109.3                994.98                         13309         2931              0
      ON  2024           155122        154461                9.90           4.25              110.5               1001.61                         15116         3348              0
      ON  2025           153593        152707               10.27           4.33              110.9                994.62                         16812         3647            724
      QC  2019            89686         88047               10.95           3.91              109.0                929.90                          5391          840              0
      QC  2020            91125         89657                9.76           3.88              109.2                929.99                          5777          967              0
      QC  2021            92547         90858               10.72           3.92              106.6                906.08                          6424         1142              0
      QC  2022            93846         92159               10.73           3.96              107.6                927.89                          7093         1380              0
      QC  2023            95276         93531               10.16           4.09              108.9                938.72                          8024         1902              0
      QC  2024            94878         94450               10.06           4.25              111.7                960.95                          9205         2212              0
      QC  2025            93928         93399                9.91           4.33              109.9                950.90                         10283         2367              0

Saved figures/day04_trends.png
```

![Trends 2019-2025 by province](figures/day04_trends.png)

What to notice:

- **Hospital use is flat** at about 110 stays per 1,000 person-years, and hospital cost per person-year stays close to $1,000 in Ontario and $950 in Quebec.
- **Diabetes and SGLT2 use climb every year.** Corridor Health has many recent diabetes diagnoses, a steeper rise than in real Canadian data. It makes incidence questions (Day 5) have enough cases.
- **Renavex appears in Ontario only**, with 724 users in its first three months. Quebec lists it in February 2026, after the end of the data.
- **Why "2+ claims in the year"?** Plain "any diabetes claim" counts one-off rule-out visits too, which makes it noisy. Day 5 measures exactly how noisy.

---

## 4.8 Save your work (15 min)

The DuckDB file, dbt's `target/` and `logs/` folders, and the generated data are all rebuilt from code, so `.gitignore` keeps them out:

```text
.venv/
__pycache__/
.pytest_cache/
*.duckdb
*.duckdb.wal
warehouse/target/
warehouse/logs/
warehouse/.user.yml
logs/
figures/*.png
# generated data: rebuild with python data/make_data.py
data/*.csv
data/*.csv.gz
data/truth/
```

```text
python -m pytest -q
git add .
git commit -m "Day 4: dbt warehouse, 2019-2025"
```

### Day 4 checklist

- [ ] I can explain raw, staging and mart layers, and why each rule lives in one model
- [ ] `dbt build --profiles-dir .` builds 23 models and passes 21 tests
- [ ] I can explain survivor bias in a "current" registry
- [ ] I check row counts after every join, and every fact table has a `unique` test on its key
- [ ] `mart_annual_summary` and the trend chart are built from the warehouse

## Bloc français (30 min)

**Thème : l'entrepôt de données.**

> Un entrepôt de données rassemble les fichiers bruts et les transforme en tables prêtes pour l'analyse. Chaque règle est écrite une seule fois, dans un modèle, et des tests vérifient les données à chaque construction. Par exemple, un test s'assure que chaque réclamation appartient à une personne inscrite au registre. Le registre doit inclure les personnes décédées ; sinon, l'analyse ne voit que les survivants. Après chaque jointure, on vérifie le nombre de lignes pour éviter les doublons.

| Français | English |
|---|---|
| un entrepôt de données | a data warehouse |
| les fichiers bruts | raw files |
| une table de faits | a fact table |
| une jointure | a join |
| un doublon | a duplicate |
| le nombre de lignes | the row count |
| le registre des assurés | the registry of insured persons |
| une personne décédée | a deceased person |
| le biais du survivant | survivor bias |
| les personnes-années | person-years |
| construire, tester | to build, to test |
| une règle de gestion | a business rule |

**Exercices**

1. Translate: "Each fact table has a uniqueness test on its key."
2. Translate: « La jointure sur la personne seulement a créé 12 615 doublons. »
3. In three French sentences, explain why the 2024 registry file alone shows no deaths in 2019–2023.

<details><summary>Réponses</summary>

1. *Chaque table de faits a un test d'unicité sur sa clé.*
2. "The join on the person only created 12,615 duplicates."
3. Example: *Le fichier de 2024 contient seulement les personnes vivantes au 1er janvier 2024. Les personnes décédées entre 2019 et 2023 n'y figurent pas. On croit donc à tort que personne n'est mort pendant ces années : c'est le biais du survivant.*

</details>

---

# DAY 5 — Cohort Building I: Index Dates, Look-Back Windows and Case Definitions

A cohort study needs answers to three questions for every person. **Who** is in it: someone with diabetes, according to which definition? **When** does their follow-up start, the index date? And **what could we see** before that date? Today you validate case definitions for diabetes and kidney disease against the hidden truth. Then you define new users of a drug, and find the error that has misled more Canadian drug studies than any other: treating the start of drug *coverage* as the start of drug *use*.

| Time | Block |
|---|---|
| 0:00 – 0:35 | 5.1 The vocabulary of a cohort |
| 0:35 – 1:25 | 5.2 Case definitions for diabetes |
| 1:25 – 1:40 | Break |
| 1:40 – 2:15 | 5.3 Case definitions for kidney disease |
| 2:15 – 3:00 | 5.4 New users and look-back windows |
| 3:00 – 3:15 | Break |
| 3:15 – 3:40 | 5.5 The new users who weren't |
| 3:40 – 4:40 | 5.6 Mini-project: new cases of diabetes per year |
| 4:40 – 5:00 | 5.7 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 5.1 The vocabulary of a cohort (35 min)

```text
          look-back (baseline) window          index date             follow-up
   |---------------- 365 days ----------------|--------------------------------------------->
   characteristics are measured here           cohort entry           outcomes are counted here
   (and the wash-out is checked here)          (time zero)            until outcome, death, move or end of data
```

| Term | Meaning | Example in this course |
|---|---|---|
| **Case definition** | The rule, in codes, that says a person has a condition | Ontario diabetes definition: 1 hospital stay with diabetes, or 2 physician claims within 2 years |
| **Index date** | The day follow-up starts (time zero) | 1 January 2025, or the date of a first Renavex fill |
| **Look-back window** | The period before the index date where you measure characteristics | 365 days before index |
| **Wash-out** | A look-back with nothing in it: no earlier use of the drug, no earlier diagnosis | No SGLT2 claim in the 365 days before |
| **Observability** | Whether the person *could* have had a record in the window | Registered and on a public drug plan all 365 days |
| **Incident / prevalent** | New in the period, or already present | First diabetes record in 2023 vs diagnosed in 2015 |

The last row of the vocabulary decides how much the wash-out is worth. A wash-out with no records means nothing if the person could not have had records in it.

**Validation.** How accurate is a case definition? In real research you compare it with a reference standard, usually primary care charts or a clinical registry. The answer is reported as sensitivity (what share of true cases it finds) and positive predictive value (PPV: what share of the people it finds are true cases). Ontario's diabetes definition was validated that way against primary care charts, and it is now the standard. In this course the generator's hidden truth plays the role of the charts. `corridor/truth.py` exposes it, for validation exercises only.

---

## 5.2 Case definitions for diabetes (50 min)

`corridor/cohort.py` writes each definition as SQL. The "two claims within two years" rule uses a window function: the case date is the first claim that has an earlier one within 730 days.

```python
def _second_claim_sql(dx_code, end, start="2019-01-01"):
    """Date of the first physician claim with `dx_code` that has an earlier one within 730 days."""
    return f"""
        SELECT person_id, min(service_date) AS case_date FROM (
            SELECT person_id, service_date,
                   lag(service_date) OVER (PARTITION BY person_id ORDER BY service_date) AS previous
            FROM fct_physician_claims
            WHERE dx_code = '{dx_code}' AND service_date BETWEEN DATE '{start}' AND DATE '{end}')
        WHERE previous IS NOT NULL AND date_diff('day', previous, service_date) <= 730
        GROUP BY person_id"""


def diabetes_case_dates(con, definition="ontario", end="2025-12-31", start="2019-01-01"):
    """person_id and the date each person first meets a diabetes definition (data from `start` to `end`).

    one_claim        1 physician claim with ICD-9 250
    two_claims       2 such claims within 2 years (date of the second)
    ontario          1 hospital stay with E11 in any position, or 2 claims within 2 years
    ontario_or_drug  the Ontario definition, or 1 public drug claim for an A10 drug
    """
    window = f"BETWEEN DATE '{start}' AND DATE '{end}'"
    one = f"""SELECT person_id, min(service_date) AS case_date FROM fct_physician_claims
              WHERE dx_code = '{DIABETES_DX9}' AND service_date {window} GROUP BY 1"""
    two = _second_claim_sql(DIABETES_DX9, end, start)
    hosp = f"""SELECT person_id, min(admit_date) AS case_date FROM fct_hospital_diagnoses
               WHERE code LIKE '{DIABETES_DX10}%' AND admit_date {window} GROUP BY 1"""
    drug = f"""SELECT person_id, min(dispense_date) AS case_date FROM fct_drug_dispensations
               WHERE atc LIKE '{DIABETES_ATC}%' AND dispense_date {window} GROUP BY 1"""
    parts = {"one_claim": [one], "two_claims": [two], "ontario": [two, hosp], "ontario_or_drug": [two, hosp, drug]}
    union = "\nUNION ALL\n".join(parts[definition])
    return f"SELECT person_id, min(case_date) AS case_date FROM ({union}) GROUP BY person_id"
```

```python
def validate(con, found_sql, truth_sql, population_sql):
    """Compare a definition with the truth in a population: counts and accuracy measures."""
    tp, fp, fn, tn = con.sql(f"""
        WITH pop AS ({population_sql}), found AS ({found_sql}), truth AS ({truth_sql})
        SELECT count_if(f.person_id IS NOT NULL AND t.person_id IS NOT NULL),
               count_if(f.person_id IS NOT NULL AND t.person_id IS NULL),
               count_if(f.person_id IS NULL AND t.person_id IS NOT NULL),
               count_if(f.person_id IS NULL AND t.person_id IS NULL)
        FROM pop p LEFT JOIN found f USING (person_id) LEFT JOIN truth t USING (person_id)""").fetchall()[0]
    n = tp + fp + fn + tn
    return {
        "found": tp + fp, "true_cases": tp + fn,
        "sensitivity": tp / (tp + fn) if tp + fn else float("nan"),
        "specificity": tn / (tn + fp) if tn + fp else float("nan"),
        "ppv": tp / (tp + fp) if tp + fp else float("nan"),
        "npv": tn / (tn + fn) if tn + fn else float("nan"),
        "prevalence_found": (tp + fp) / n, "prevalence_true": (tp + fn) / n,
    }
```

```python
"""Day 5.2-5.3: how accurate are case definitions for diabetes and CKD?

Population: everyone alive and registered on 2024-12-31. Data: 2019-2024 claims.
Truth: the hidden health states (a stand-in for a chart-review validation study).
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor import truth  # noqa: E402
from corridor.cohort import ckd_case_dates, diabetes_case_dates, validate  # noqa: E402
from corridor.db import warehouse  # noqa: E402

con = warehouse()
truth.register(con)
END = "2024-12-31"
POP = f"""SELECT person_id, province,
                 CASE WHEN age_on(birth_date, DATE '{END}') >= 66 THEN '66+' ELSE '18-65' END AS age_group
          FROM dim_person
          WHERE registry_start <= DATE '{END}' AND (death_date IS NULL OR death_date > DATE '{END}')"""
TRUE_DM = f"SELECT person_id FROM truth_history WHERE diabetes_from <= DATE '{END}'"
TRUE_CKD = "SELECT person_id FROM truth_history WHERE ckd_from_year <= 2024"


def row(label, r):
    print(f"{label:<34}{r['found']:>8,}{r['true_cases']:>8,}{r['sensitivity']:>8.3f}{r['specificity']:>8.4f}"
          f"{r['ppv']:>8.3f}{100 * r['prevalence_found']:>8.2f}{100 * r['prevalence_true']:>8.2f}")


HEAD = f"{'definition':<34}{'found':>8}{'true':>8}{'sens':>8}{'spec':>8}{'ppv':>8}{'prev%':>8}{'true%':>8}"

print("--- Diabetes, all adults (data 2019-2024)")
print(HEAD)
for d in ("one_claim", "two_claims", "ontario", "ontario_or_drug"):
    row(d, validate(con, diabetes_case_dates(con, d, END), TRUE_DM, POP))

print("\n--- Diabetes by age group: does adding drug claims help?")
print(HEAD)
for group in ("18-65", "66+"):
    pop = f"SELECT person_id FROM ({POP}) WHERE age_group = '{group}'"
    for d in ("ontario", "ontario_or_drug"):
        row(f"{d}, age {group}", validate(con, diabetes_case_dates(con, d, END), TRUE_DM, pop))

print("\n--- Diabetes, Ontario definition, by province")
print(HEAD)
for prov in ("ON", "QC"):
    pop = f"SELECT person_id FROM ({POP}) WHERE province = '{prov}'"
    row(f"ontario, {prov}", validate(con, diabetes_case_dates(con, "ontario", END), TRUE_DM, pop))

print("\n--- Chronic kidney disease (any stage)")
print(HEAD)
for d in ("one_claim", "two_claims_or_hospital"):
    row(d, validate(con, ckd_case_dates(con, d, END), TRUE_CKD, POP))

print("\n--- Who does the CKD definition miss? Sensitivity by true stage")
for stage in ("3a", "3b", "4", "5"):
    t = f"""SELECT h.person_id FROM truth_history h
            JOIN (SELECT person_id, ckd_stage FROM read_csv('{truth.TRUTH}/persons_truth.csv')
                  UNION ALL SELECT person_id, ckd_stage FROM read_csv('{truth.TRUTH}/persons_truth_deceased.csv'))
            USING (person_id) WHERE ckd_from_year <= 2024 AND ckd_stage = '{stage}'"""
    r = validate(con, ckd_case_dates(con, "two_claims_or_hospital", END), t, POP)
    print(f"  stage {stage:<3} true cases {r['true_cases']:>6,}   sensitivity {r['sensitivity']:.3f}")
```

```text
--- Diabetes, all adults (data 2019-2024)
definition                           found    true    sens    spec     ppv   prev%   true%
one_claim                           50,292  27,867   0.995  0.8973   0.551   20.32   11.26
two_claims                          28,110  27,867   0.976  0.9958   0.968   11.36   11.26
ontario                             28,239  27,867   0.981  0.9958   0.968   11.41   11.26
ontario_or_drug                     28,564  27,867   0.992  0.9958   0.968   11.54   11.26

--- Diabetes by age group: does adding drug claims help?
definition                           found    true    sens    spec     ppv   prev%   true%
ontario, age 18-65                  12,598  12,214   0.978  0.9963   0.948    6.68    6.48
ontario_or_drug, age 18-65          12,664  12,214   0.984  0.9963   0.949    6.71    6.48
ontario, age 66+                    15,641  15,653   0.982  0.9939   0.983   26.54   26.56
ontario_or_drug, age 66+            15,900  15,653   0.999  0.9939   0.983   26.98   26.56

--- Diabetes, Ontario definition, by province
definition                           found    true    sens    spec     ppv   prev%   true%
ontario, ON                         17,547  17,318   0.982  0.9960   0.969   11.42   11.28
ontario, QC                         10,692  10,549   0.978  0.9955   0.965   11.38   11.23
```

Read the first block:

- **One claim** finds 99.5% of true cases, but only 55.1% of the people it finds have diabetes. It nearly doubles the prevalence (20.3% vs 11.3%), because rule-out visits are billed with the code being ruled out.
- **Two claims within two years** keeps almost all the sensitivity (97.6%), and the PPV jumps to 96.8%. A second claim is strong evidence.
- **Adding hospital diagnoses** (the Ontario definition) finds a few more cases at the same PPV.
- **Adding drug claims** helps only where drug claims exist. At 66+ (everyone on a public plan in Ontario, most in Quebec), sensitivity reaches 99.9%. Under 66, it barely moves (Day 2's coverage gap again).

The definition works equally well in both provinces. That matters for Module 4, where you will compare them.

**Try it (10 min).** How much history does a definition need? Validate `two_claims` and `ontario` using only 2021–2024, 2023–2024 and 2024 data.

<details><summary>Solution</summary>

```python
"""Day 5 exercise: what if we only had two years of data (2023-2024)?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor import truth  # noqa: E402
from corridor.cohort import diabetes_case_dates, validate  # noqa: E402
from corridor.db import warehouse  # noqa: E402

con = warehouse()
truth.register(con)
END = "2024-12-31"
POP = f"""SELECT person_id FROM dim_person
          WHERE registry_start <= DATE '{END}' AND (death_date IS NULL OR death_date > DATE '{END}')"""
TRUE_DM = f"SELECT person_id FROM truth_history WHERE diabetes_from <= DATE '{END}'"
print(f"{'data window':<26}{'definition':<18}{'found':>8}{'sens':>8}{'ppv':>8}")
for start in ("2019-01-01", "2021-01-01", "2023-01-01", "2024-01-01"):
    for d in ("two_claims", "ontario"):
        r = validate(con, diabetes_case_dates(con, d, END, start), TRUE_DM, POP)
        print(f"{start[:4]}-2024{'':<17}{d:<18}{r['found']:>8,}{r['sensitivity']:>8.3f}{r['ppv']:>8.3f}")
```

```text
data window               definition           found    sens     ppv
2019-2024                 two_claims          28,110   0.976   0.968
2019-2024                 ontario             28,239   0.981   0.968
2021-2024                 two_claims          27,609   0.976   0.985
2021-2024                 ontario             27,741   0.980   0.985
2023-2024                 two_claims          27,006   0.969   1.000
2023-2024                 ontario             27,216   0.977   1.000
2024-2024                 two_claims          23,870   0.857   1.000
2024-2024                 ontario             24,700   0.886   1.000
```

With one year of data, the Ontario definition misses 11% of people with diabetes. Someone with well-controlled diabetes may see their doctor about it once a year, so they never get two claims within one year. PPV rises with shorter windows only because there are fewer years in which two stray rule-out claims can pile up. The usual choice in Canadian studies is at least two years of history.

</details>

---

## 5.3 Case definitions for kidney disease (35 min)

```python
def ckd_case_dates(con, definition="two_claims_or_hospital", end="2025-12-31"):
    """person_id and the first date a CKD definition is met.

    one_claim               1 physician claim with ICD-9 585
    two_claims_or_hospital  2 such claims within 2 years, or 1 hospital stay with N18/Z491, or a dialysis fee
    """
    one = f"""SELECT person_id, min(service_date) AS case_date FROM fct_physician_claims
              WHERE dx_code = '{CKD_DX9}' AND service_date <= DATE '{end}' GROUP BY 1"""
    two = _second_claim_sql(CKD_DX9, end)
    hosp = f"""SELECT person_id, min(admit_date) AS case_date FROM fct_hospital_diagnoses
               WHERE (code LIKE '{CKD_DX10}%' OR code = '{DIALYSIS_DX10}') AND admit_date <= DATE '{end}'
               GROUP BY 1"""
    fees = ", ".join(f"'{f}'" for f in DIALYSIS_FEES)
    dial = f"""SELECT person_id, min(service_date) AS case_date FROM fct_physician_claims
               WHERE fee_code IN ({fees}) AND service_date <= DATE '{end}' GROUP BY 1"""
    parts = {"one_claim": [one], "two_claims_or_hospital": [two, hosp, dial]}
    union = "\nUNION ALL\n".join(parts[definition])
    return f"SELECT person_id, min(case_date) AS case_date FROM ({union}) GROUP BY person_id"
```

```text
--- Chronic kidney disease (any stage)
definition                           found    true    sens    spec     ppv   prev%   true%
one_claim                           19,680  14,522   0.937  0.9739   0.691    7.95    5.87
two_claims_or_hospital              12,827  14,522   0.872  0.9993   0.987    5.18    5.87

--- Who does the CKD definition miss? Sensitivity by true stage
  stage 3a  true cases  7,298   sensitivity 0.792
  stage 3b  true cases  4,052   sensitivity 0.928
  stage 4   true cases  2,177   sensitivity 0.978
  stage 5   true cases    995   sensitivity 0.987
```

Kidney disease is harder. Two claims or a hospital diagnosis gives an excellent PPV (98.7%) but misses 13% of cases. The misses are concentrated in early disease: only 79% of stage 3a cases are found, against 98–99% at stages 4 and 5. Early CKD is mostly an abnormal lab result, followed in primary care without a CKD code on the claim. Canadian CKD studies therefore use laboratory eGFR values where they can. You will add lab data in Module 2.

> **Why it matters at work:** Renavex's indication is CKD in type 2 diabetes. A claims-only definition makes the study population sicker than the label population, so effects and costs will not transfer directly. A CDA-AMC reviewer would raise this.
>
> **Where you'll meet this:** the "population" section of every RWE protocol · generalizability arguments · budget impact models (how many eligible patients?)

---

## 5.4 New users and look-back windows (45 min)

To compare two drugs fairly (Module 3), you follow people from the day they **start** a drug: the **new-user design**. People who have taken a drug for years are survivors of its early side effects and committed to it. Mixing them with starters biases every comparison.

So who is a new SGLT2 user in 2025? Index date = first SGLT2 claim in 2025. Wash-out = no SGLT2 claim in the 365 days before. And observability: was the person on a public drug plan for all of those 365 days?

```python
"""Day 5: look-back windows - was the person observable before the index date?"""


def covered_days_sql(index_table, days=365):
    """Days of public drug plan coverage in the `days` before each person's index date.

    index_table must have person_id and index_date.
    """
    return f"""
        SELECT i.person_id,
               coalesce(sum(date_diff('day',
                    greatest(e.start_date, i.index_date - INTERVAL {days} DAY)::DATE,
                    least(coalesce(e.end_date, i.index_date - INTERVAL 1 DAY), i.index_date - INTERVAL 1 DAY)::DATE) + 1)
                    FILTER (e.person_id IS NOT NULL), 0) AS covered_days
        FROM {index_table} i
        LEFT JOIN stg_drug_plan_eligibility e
          ON e.person_id = i.person_id
         AND e.start_date <= i.index_date - INTERVAL 1 DAY
         AND coalesce(e.end_date, DATE '9999-12-31') >= i.index_date - INTERVAL {days} DAY
        GROUP BY i.person_id"""
```

```python
"""Day 5.4: new users of SGLT2 inhibitors in 2025 - and how a look-back can fool you."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor import truth  # noqa: E402
from corridor.db import show, warehouse  # noqa: E402
from corridor.windows import covered_days_sql  # noqa: E402

con = warehouse()
truth.register(con)

# index date = first SGLT2 claim in 2025; wash-out = no SGLT2 claim in the 365 days before
con.execute("""
    CREATE TEMP TABLE first_2025 AS
    SELECT r.person_id, any_value(r.province) AS province, min(r.dispense_date) AS index_date
    FROM fct_drug_dispensations r
    WHERE r.atc LIKE 'A10BK%' AND r.dispense_year = 2025
    GROUP BY r.person_id""")
con.execute("""
    CREATE TEMP TABLE candidates AS
    SELECT f.*, age_on(p.birth_date, f.index_date) AS age,
           NOT EXISTS (SELECT 1 FROM fct_drug_dispensations r
                       WHERE r.person_id = f.person_id AND r.atc LIKE 'A10BK%'
                         AND r.dispense_date >= f.index_date - INTERVAL 365 DAY
                         AND r.dispense_date < f.index_date)                     AS no_prior_claim
    FROM first_2025 f JOIN dim_person p USING (person_id)""")
con.execute(f"CREATE TEMP TABLE cov AS {covered_days_sql('candidates')}")
con.execute("""
    CREATE TEMP TABLE users AS
    SELECT c.*, v.covered_days,
           EXISTS (SELECT 1 FROM truth_drug_starts t
                   WHERE t.person_id = c.person_id AND t.ingredient IN ('empagliflozin', 'dapagliflozin')
                     AND t.start_date > c.index_date - INTERVAL 365 DAY
                     AND t.start_date <= c.index_date)                           AS truly_new
    FROM candidates c JOIN cov v USING (person_id)""")

print("--- 'New users' in 2025 under three definitions (truth: really started in the past year)")
show(con, """
    SELECT 'A: no SGLT2 claim in the 365 days before' AS definition,
           count(*) AS people, count_if(truly_new) AS truly_new,
           round(100 * avg(truly_new::INT), 1) AS pct_truly_new
    FROM users WHERE no_prior_claim
    UNION ALL
    SELECT 'B: A + on a public plan all 365 days before', count(*), count_if(truly_new),
           round(100 * avg(truly_new::INT), 1)
    FROM users WHERE no_prior_claim AND covered_days >= 365
    UNION ALL
    SELECT 'C: B + age 66 or older (Ontario-style)', count(*), count_if(truly_new),
           round(100 * avg(truly_new::INT), 1)
    FROM users WHERE no_prior_claim AND covered_days >= 365 AND age >= 66""")

print("\n--- Definition B by province")
show(con, """
    SELECT province, count(*) AS people, round(100 * avg(truly_new::INT), 1) AS pct_truly_new
    FROM users WHERE no_prior_claim AND covered_days >= 365 GROUP BY 1 ORDER BY 1""")
```

```text
--- 'New users' in 2025 under three definitions (truth: really started in the past year)
                                 definition  people  truly_new  pct_truly_new
   A: no SGLT2 claim in the 365 days before    1183       1052           88.9
B: A + on a public plan all 365 days before    1025       1014           98.9
     C: B + age 66 or older (Ontario-style)     890        879           98.8

--- Definition B by province
province  people  pct_truly_new
      ON     625           98.7
      QC     400           99.3
```

Definition A, a wash-out with no observability check, calls 1,183 people new users, and 11% of them are not. Requiring a full year on a public plan (B) brings the share of true new users to 98.9%. The remaining errors come from people who had a gap in filling their prescriptions longer than a year.

---

## 5.5 The new users who weren't (25 min)

**Bug of the day.** Where do definition A's false new users come from? Count them by age on the index date:

```python
"""Day 5 bug of the day: 'new users' who are really old users we could not see.

Count people whose first public SGLT2 claim in 2025 had no claim in the year before
(definition A only), by age on the index date.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor import truth  # noqa: E402
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
truth.register(con)
show(con, """
    WITH first_2025 AS (
        SELECT person_id, any_value(province) AS province, min(dispense_date) AS index_date
        FROM fct_drug_dispensations WHERE atc LIKE 'A10BK%' AND dispense_year = 2025 GROUP BY 1),
    naive AS (
        SELECT f.*, age_on(p.birth_date, f.index_date) AS age,
               EXISTS (SELECT 1 FROM truth_drug_starts t
                       WHERE t.person_id = f.person_id AND t.ingredient IN ('empagliflozin', 'dapagliflozin')
                         AND t.start_date > f.index_date - INTERVAL 365 DAY
                         AND t.start_date <= f.index_date) AS truly_new
        FROM first_2025 f JOIN dim_person p USING (person_id)
        WHERE NOT EXISTS (SELECT 1 FROM fct_drug_dispensations r
                          WHERE r.person_id = f.person_id AND r.atc LIKE 'A10BK%'
                            AND r.dispense_date >= f.index_date - INTERVAL 365 DAY
                            AND r.dispense_date < f.index_date))
    SELECT age,
           count_if(province = 'ON') AS ontario_new_users, count_if(province = 'ON' AND truly_new) AS ontario_truly_new,
           count_if(province = 'QC') AS quebec_new_users, count_if(province = 'QC' AND truly_new) AS quebec_truly_new
    FROM naive WHERE age BETWEEN 60 AND 70 GROUP BY age ORDER BY age""")
```

```text
 age  ontario_new_users  ontario_truly_new  quebec_new_users  quebec_truly_new
  60                  2                  2                 3                 3
  61                  3                  3                 3                 3
  62                  2                  2                 9                 9
  63                  1                  1                 5                 5
  64                  1                  1                 8                 8
  65                123                 26                37                14
  66                 24                 24                17                17
  67                 22                 21                13                13
  68                 23                 23                11                11
  69                 30                 30                10                10
  70                 33                 33                16                16
```

At 65, Ontario's "new users" jump from a handful to 123, and only 26 of them really started. These are people who took an SGLT2 inhibitor for years through a workplace plan. At 65 they moved to ODB, and their first public claim looks like a new start. Quebec shows the same jump, smaller, because many Quebecers aged 25–64 are already on RAMQ.

This is why Ontario drug studies so often start at **age 66**. One year after ODB eligibility begins, everyone has a full year of observable drug history. The rule generalizes: **a wash-out window is only as good as the person's coverage during it.**

---

## 5.6 Mini-project: new cases of diabetes per year (60 min)

Count new (incident) cases of diabetes per year from 2019 to 2025. A person's incidence date is their first diabetes record of any kind (claim, hospital diagnosis or A10 drug), among people who meet the Ontario definition. Compare three versions with the truth: no wash-out, and wash-outs of one and two years (the person must have been observable for that long before their first record).

```python
"""Day 5 mini-project: new cases of diabetes per year - and why the first years lie.

A person's 'incidence date' is their first diabetes record (claim 250, hospital E11 or an
A10 drug) among people who meet the Ontario definition. A wash-out of W years counts the
case only if the person was observable for W years before that first record.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor import truth  # noqa: E402
from corridor.cohort import diabetes_case_dates  # noqa: E402
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
truth.register(con)
con.execute(f"CREATE TEMP TABLE cases AS {diabetes_case_dates(con, 'ontario', '2025-12-31')}")
con.execute("""
    CREATE TEMP TABLE first_record AS
    SELECT c.person_id, min(d) AS first_date
    FROM cases c JOIN (
        SELECT person_id, service_date AS d FROM fct_physician_claims WHERE dx_code = '250'
        UNION ALL SELECT person_id, admit_date FROM fct_hospital_diagnoses WHERE code LIKE 'E11%'
        UNION ALL SELECT person_id, dispense_date FROM fct_drug_dispensations WHERE atc LIKE 'A10%') r
      USING (person_id)
    GROUP BY c.person_id""")
con.execute("""
    CREATE TEMP TABLE inc AS
    SELECT f.person_id, f.first_date, year(f.first_date) AS year,
           date_diff('day', greatest(p.registry_start, DATE '2019-01-01'), f.first_date) AS lookback_days
    FROM first_record f JOIN dim_person p USING (person_id)""")

show(con, """
    WITH years AS (SELECT unnest(range(2019, 2026)) AS year),
    true_new AS (
        SELECT year(t.diabetes_from) AS year, count(*) AS n
        FROM truth_history t JOIN dim_person p USING (person_id)
        WHERE t.diabetes_from >= p.registry_start
          AND (p.death_date IS NULL OR t.diabetes_from <= p.death_date)
        GROUP BY 1)
    SELECT y.year,
           coalesce(t.n, 0)                                                          AS truly_new,
           (SELECT count(*) FROM inc WHERE inc.year = y.year)                          AS no_washout,
           CASE WHEN y.year >= 2020 THEN
               (SELECT count(*) FROM inc WHERE inc.year = y.year AND lookback_days >= 365) END AS washout_1y,
           CASE WHEN y.year >= 2021 THEN
               (SELECT count(*) FROM inc WHERE inc.year = y.year AND lookback_days >= 730) END AS washout_2y
    FROM years y LEFT JOIN true_new t USING (year) ORDER BY y.year""")
```

```text
 year  truly_new  no_washout  washout_1y  washout_2y
 2019       2303       17758        <NA>        <NA>
 2020       2049        3102        2914        <NA>
 2021       2441        3105        2901        2865
 2022       2779        3203        2944        2915
 2023       3469        3637        3323        3292
 2024       4119        3739        3461        3372
 2025       4141        3122        3118        3082
```

What it shows:

- **Without a wash-out, the first year is nonsense.** 17,758 "new" cases in 2019, against 2,303 real ones. Everyone with long-standing diabetes has their first *record* in 2019, because that is when the data start.
- **Wash-outs help but do not fix it.** Even with two years, 2021 shows 2,865 cases against 2,441 real ones. Some people with long-standing diabetes go more than two years without a diabetes claim.
- **The last year is too low** (3,082 against 4,141). People diagnosed late in 2025 have not yet had a second claim. A definition that needs two events lags the truth.
- **The middle years are close.** For incidence, use the middle of your data. Report the wash-out you used, and expect the first and last years to be biased.

### 5.7 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 5: case definitions, new users, incidence"
```

### Day 5 checklist

- [ ] I can define index date, look-back, wash-out and observability, and draw the timeline
- [ ] I validated four diabetes definitions and two CKD definitions, and can explain sensitivity and PPV
- [ ] I can explain why one claim is not enough, and why CKD definitions miss early disease
- [ ] I check coverage during every wash-out, and I can explain the spike in new users at 65
- [ ] I know why incidence is biased in the first and last years of the data

## Bloc français (30 min)

**Thème : définitions de cas et date index.**

> Une définition de cas traduit une maladie en codes. Pour le diabète, on exige souvent une hospitalisation ou deux réclamations de médecin en deux ans. On mesure sa validité par la sensibilité et la valeur prédictive positive. La date index marque le début du suivi. Avant elle, une période de référence permet de mesurer les caractéristiques des patients et de vérifier qu'ils sont de nouveaux utilisateurs. Encore faut-il que la personne ait été couverte par le régime public pendant toute cette période.

| Français | English |
|---|---|
| une définition de cas | a case definition |
| la sensibilité | sensitivity |
| la valeur prédictive positive (VPP) | positive predictive value (PPV) |
| la date index | the index date |
| la période de référence | the look-back (baseline) period |
| le suivi | follow-up |
| un nouvel utilisateur | a new user |
| un utilisateur prévalent | a prevalent user |
| l'incidence, la prévalence | incidence, prevalence |
| un cas incident | an incident (new) case |
| une visite pour écarter un diagnostic | a rule-out visit |
| être couvert par le régime public | to be covered by the public plan |

**Exercices**

1. Translate: "One claim is not enough: its positive predictive value is only 55%."
2. Translate: « À 65 ans, beaucoup de nouveaux utilisateurs apparents prenaient déjà le médicament. »
3. In three French sentences, explain why incidence is too high in the first year of the data.

<details><summary>Réponses</summary>

1. *Une seule réclamation ne suffit pas : sa valeur prédictive positive n'est que de 55 %.*
2. "At 65, many apparent new users were already taking the drug."
3. Example: *Les données commencent en 2019. Une personne diabétique depuis longtemps a donc son premier enregistrement en 2019. On la compte à tort comme un nouveau cas, ce qui gonfle l'incidence de la première année.*

</details>

---

# DAY 6 — Cohort Building II: Attrition, Baseline Characteristics and the Data Dictionary

Today you build the cohort that the rest of the course studies: adults aged 66 and over with type 2 diabetes and chronic kidney disease, on a public drug plan and not on dialysis, on 1 January 2025. Every criterion is applied one step at a time and counted, giving the **attrition** table and diagram that every study report starts with. Then come baseline characteristics from the year before index, a **Table 1** comparing the provinces, a **data dictionary** generated from the data, and the cohort saved for later modules.

| Time | Block |
|---|---|
| 0:00 – 0:50 | 6.1 Inclusion and exclusion, one step at a time |
| 0:50 – 1:30 | 6.2 Baseline characteristics |
| 1:30 – 1:45 | Break |
| 1:45 – 2:40 | 6.3 Table 1 and standardized differences |
| 2:40 – 3:10 | 6.4 The data dictionary |
| 3:10 – 3:25 | Break |
| 3:25 – 3:50 | 6.5 A baseline that looks into the future |
| 3:50 – 4:45 | 6.6 Mini-project: save the cohort and check it |
| 4:45 – 5:00 | 6.7 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 6.1 Inclusion and exclusion, one step at a time (50 min)

The `Attrition` class keeps the cohort in a temporary table and applies one criterion at a time, recording how many people each step removes:

```python
@dataclass
class Attrition:
    """Apply inclusion/exclusion steps one at a time to a temp table and record who is left.

    con.execute(f"CREATE TEMP TABLE {name} AS ...") must hold the starting population, one row per person.
    """
    con: object
    table: str
    steps: list = field(default_factory=list)

    def __post_init__(self):
        self.steps.append(("Start", self.count(), 0))

    def count(self):
        return self.con.sql(f"SELECT count(*) FROM {self.table}").fetchall()[0][0]

    def keep(self, label, condition):
        """Keep the rows where `condition` (SQL on the table's columns) is true."""
        before = self.count()
        self.con.execute(f"DELETE FROM {self.table} WHERE NOT coalesce(({condition}), false)")
        after = self.count()
        self.steps.append((label, after, before - after))
        return after

    def table_rows(self):
        return [(i, label, n, removed) for i, (label, n, removed) in enumerate(self.steps)]

    def show(self):
        print(f"{'step':<5}{'criterion':<62}{'remaining':>10}{'excluded':>10}")
        for i, label, n, removed in self.table_rows():
            print(f"{i:<5}{label:<62}{n:>10,}{(removed if i else 0):>10,}")
```

Two details matter. `coalesce(condition, false)` means that a person whose condition is unknown (NULL) is excluded, not silently kept. And the order of the steps is the order in the report, so put the broad criteria first (alive, registered, age), then the clinical ones.

The cohort builder reuses Day 5's definitions, with every date strictly before the index date:

```python
def build_base_cohort(con, index_date=INDEX_DATE, table="cohort"):
    """Adults 66+ with diabetes and CKD, on a public drug plan, not on dialysis, on `index_date`.

    Creates temp table `table` (one row per person, demographics + baseline covariates)
    and returns the Attrition record.
    """
    from corridor.windows import covered_days_sql
    con.execute(f"""
        CREATE OR REPLACE TEMP TABLE {table} AS
        SELECT person_id, province, region, sex, birth_date, income_quintile, rural, registry_start, death_date,
               DATE '{index_date}' AS index_date
        FROM dim_person""")
    a = Attrition(con, table)
    before = f"DATE '{index_date}' - INTERVAL 1 DAY"
    a.keep("Alive and registered on the index date",
           f"registry_start <= DATE '{index_date}' AND (death_date IS NULL OR death_date >= DATE '{index_date}')")
    a.keep("Registered for at least 365 days before the index date",
           f"registry_start <= DATE '{index_date}' - INTERVAL 365 DAY")
    a.keep("Aged 66 or older on the index date", f"age_on(birth_date, DATE '{index_date}') >= 66")
    a.keep("Diabetes before the index date (Ontario definition)",
           f"person_id IN (SELECT person_id FROM ({diabetes_case_dates(con, 'ontario', '2099-12-31')}) "
           f"WHERE case_date <= {before})")
    a.keep("Chronic kidney disease before the index date",
           f"person_id IN (SELECT person_id FROM ({ckd_case_dates(con, 'two_claims_or_hospital', '2099-12-31')}) "
           f"WHERE case_date <= {before})")
    con.execute(f"CREATE OR REPLACE TEMP TABLE _cov AS {covered_days_sql(table)}")
    a.keep("On a public drug plan for all 365 days before the index date",
           "person_id IN (SELECT person_id FROM _cov WHERE covered_days >= 365)")
    fees = ", ".join(f"'{f}'" for f in DIALYSIS_FEES)
    a.keep("No dialysis before the index date",
           f"person_id NOT IN (SELECT person_id FROM fct_physician_claims WHERE fee_code IN ({fees}) "
           f"AND service_date <= {before}) AND person_id NOT IN (SELECT person_id FROM fct_hospital_diagnoses "
           f"WHERE code = 'Z491' AND admit_date <= {before})")
    con.execute(f"""
        CREATE OR REPLACE TEMP TABLE {table} AS
        SELECT c.person_id, c.province, c.region, c.sex, age_on(c.birth_date, c.index_date) AS age,
               c.income_quintile, c.rural::BOOLEAN AS rural, c.index_date, b.* EXCLUDE (person_id)
        FROM {table} c JOIN ({baseline_sql(table)}) b USING (person_id)
        ORDER BY c.person_id""")
    return a
```

```python
"""Day 6.1: build the base cohort one criterion at a time, and draw the attrition diagram."""

import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.db import ROOT, warehouse  # noqa: E402

con = warehouse()
attrition = build_base_cohort(con)
attrition.show()

# the diagram: one box per step, with the number excluded beside each arrow
steps = attrition.table_rows()
fig, ax = plt.subplots(figsize=(7.2, 0.95 * len(steps) + 0.4))
ax.set_xlim(0, 8.6)
ax.set_ylim(-len(steps) + 0.4, 0.8)
ax.axis("off")
for i, label, n, removed in steps:
    y = -i
    text = f"{'Everyone in the registry, 2019-2025' if i == 0 else label}\nn = {n:,}"
    ax.text(3.6, y, text, ha="center", va="center", fontsize=8.5,
            bbox=dict(boxstyle="round,pad=0.4", fc="#eef2ff", ec="#2563eb"))
    if i:
        ax.annotate("", xy=(3.6, y + 0.3), xytext=(3.6, y + 0.7), arrowprops=dict(arrowstyle="->", color="#555"))
        ax.text(6.5, y + 0.5, f"excluded {removed:,}", ha="left", va="center", fontsize=8, color="#b91c1c")
fig.tight_layout()
fig.savefig(os.path.join(ROOT, "figures", "day06_attrition.png"), dpi=130, metadata={"Software": None})
print("\nSaved figures/day06_attrition.png")
```

```text
step criterion                                                      remaining  excluded
0    Start                                                            262,711         0
1    Alive and registered on the index date                           247,521    15,190
2    Registered for at least 365 days before the index date           246,147     1,374
3    Aged 66 or older on the index date                                58,608   187,539
4    Diabetes before the index date (Ontario definition)               15,574    43,034
5    Chronic kidney disease before the index date                       6,664     8,910
6    On a public drug plan for all 365 days before the index date       6,521       143
7    No dialysis before the index date                                  6,224       297

Saved figures/day06_attrition.png
```

![Attrition diagram](figures/day06_attrition.png)

Each step has a reason a reviewer will ask for:

| Step | Why |
|---|---|
| Alive and registered on the index date | Follow-up needs a living, insured person |
| Registered 365 days before | A full look-back window (Day 5) |
| Aged 66+ | A full year of public drug history in Ontario (Day 5.5) |
| Diabetes, CKD before index | The study population, by validated definitions |
| Public plan all 365 days | Drug history observable for everyone (this also removes Quebecers who kept a private plan after 65) |
| No dialysis | Renavex's (fictional) indication excludes kidney failure on dialysis |

---

## 6.2 Baseline characteristics (40 min)

Characteristics come from the 365 days before index, never after. The window is one parameter of `baseline_sql()`:

```python
def baseline_sql(index_table, lookback_days=365, window_end=None):
    """Baseline covariates measured in the `lookback_days` before each index date.

    window_end=None ends the window the day before the index date, as it should.
    Passing a later date makes the look-back peek into the future (Day 6 bug).
    """
    end = "i.index_date - INTERVAL 1 DAY" if window_end is None else f"DATE '{window_end}'"
    start = f"i.index_date - INTERVAL {lookback_days} DAY"
    return f"""
    WITH i AS (SELECT person_id, index_date FROM {index_table}),
    claims AS (
        SELECT c.person_id, c.dx_code, c.specialty, c.fee_code
        FROM fct_physician_claims c JOIN i USING (person_id)
        WHERE c.service_date BETWEEN {start} AND {end}),
    dx AS (
        SELECT d.person_id, d.code
        FROM fct_hospital_diagnoses d JOIN i USING (person_id)
        WHERE d.admit_date BETWEEN {start} AND {end}),
    stays AS (
        SELECT s.person_id, count(*) AS n
        FROM fct_hospital_stays s JOIN i USING (person_id)
        WHERE s.admit_date BETWEEN {start} AND {end} GROUP BY 1),
    rx AS (
        SELECT r.person_id, r.atc
        FROM fct_drug_dispensations r JOIN i USING (person_id)
        WHERE r.dispense_date BETWEEN {start} AND {end})
    SELECT i.person_id,
        i.person_id IN (SELECT person_id FROM claims WHERE dx_code = '428')
            OR i.person_id IN (SELECT person_id FROM dx WHERE code LIKE 'I50%')            AS heart_failure,
        i.person_id IN (SELECT person_id FROM claims WHERE dx_code = '401')
            OR i.person_id IN (SELECT person_id FROM dx WHERE code = 'I10')                 AS hypertension,
        i.person_id IN (SELECT person_id FROM claims WHERE dx_code = '496')
            OR i.person_id IN (SELECT person_id FROM dx WHERE code LIKE 'J44%')            AS copd,
        coalesce((SELECT n FROM stays WHERE stays.person_id = i.person_id), 0)              AS prior_stays,
        (SELECT count(*) FROM claims WHERE claims.person_id = i.person_id
                                     AND fee_code NOT IN ('CH103', 'Q0103'))               AS physician_visits,
        i.person_id IN (SELECT person_id FROM claims WHERE specialty = 'nephrology')        AS nephrology_visit,
        i.person_id IN (SELECT person_id FROM rx WHERE atc LIKE 'A10BA%')                   AS metformin,
        i.person_id IN (SELECT person_id FROM rx WHERE atc LIKE 'A10BK%')                   AS sglt2,
        i.person_id IN (SELECT person_id FROM rx WHERE atc LIKE 'A10A%')                    AS insulin,
        i.person_id IN (SELECT person_id FROM rx WHERE atc LIKE 'C09%')                     AS ace_inhibitor,
        i.person_id IN (SELECT person_id FROM rx WHERE atc LIKE 'C10%')                     AS statin,
        (SELECT count(DISTINCT left(atc, 5)) FROM rx WHERE rx.person_id = i.person_id)      AS drug_classes
    FROM i"""
```

```python
"""Day 6.2: baseline covariates from the 365 days before the index date."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
build_base_cohort(con)

print("--- Three people in the cohort")
show(con, "SELECT * FROM cohort ORDER BY person_id LIMIT 3")

print("\n--- How common is each characteristic? (share of the cohort, %)")
show(con, """
    UNPIVOT (SELECT round(100 * avg(heart_failure::INT), 1) AS heart_failure,
                    round(100 * avg(hypertension::INT), 1) AS hypertension,
                    round(100 * avg(copd::INT), 1) AS copd,
                    round(100 * avg((prior_stays > 0)::INT), 1) AS any_hospital_stay,
                    round(100 * avg(nephrology_visit::INT), 1) AS nephrology_visit,
                    round(100 * avg(metformin::INT), 1) AS metformin,
                    round(100 * avg(sglt2::INT), 1) AS sglt2_inhibitor,
                    round(100 * avg(insulin::INT), 1) AS insulin,
                    round(100 * avg(ace_inhibitor::INT), 1) AS ace_inhibitor,
                    round(100 * avg(statin::INT), 1) AS statin
             FROM cohort)
    ON COLUMNS(*) INTO NAME characteristic VALUE pct""")
```

```text
--- Three people in the cohort
  person_id province region sex  age  income_quintile  rural index_date  heart_failure  hypertension  copd  prior_stays  physician_visits  nephrology_visit  metformin  sglt2  insulin  ace_inhibitor  statin  drug_classes
P0002F79A12       ON ON-EST   M   79                4   True 2025-01-01          False          True False            0                12             False       True  False    False           True    True             4
P0007D6585F       QC  QC-03   F   69                1  False 2025-01-01          False          True False            1                 8             False       True   True    False           True    True             5
P001D4B3D21       QC QC-OTH   F   82                5   True 2025-01-01          False          True False            0                16              True       True  False    False           True    True             4

--- How common is each characteristic? (share of the cohort, %)
   characteristic  pct
    heart_failure 15.3
     hypertension 70.8
             copd  6.3
any_hospital_stay 32.5
 nephrology_visit 42.7
        metformin 84.4
  sglt2_inhibitor 40.4
          insulin 26.3
    ace_inhibitor 61.1
           statin 78.0
```

A typical person in the cohort is 79, takes four drug classes, and saw a physician 11 times last year. 40% are already on an SGLT2 inhibitor, the class Renavex will be compared with in Module 3.

---

## 6.3 Table 1 and standardized differences (55 min)

Every cohort study's first table describes the people in each group. When groups are compared, it also needs a measure of balance that does not depend on sample size: the **standardized mean difference (SMD)**.

$$
\text{SMD}_{\text{continuous}} = \frac{\bar x_1 - \bar x_2}{\sqrt{(s_1^2 + s_2^2)/2}}
\qquad
\text{SMD}_{\text{binary}} = \frac{p_1 - p_2}{\sqrt{\big(p_1(1-p_1) + p_2(1-p_2)\big)/2}}
$$

A common rule of thumb treats |SMD| above 0.1 as a meaningful imbalance. Unlike a p-value, the SMD does not shrink or grow with the number of people. Module 3 uses it to check propensity-score weighting.

```python
"""Day 6: Table 1 (baseline characteristics by group) with standardized differences."""

import math

import pandas as pd

from corridor.privacy import SMALL


def _smd_mean(a, b):
    s = math.sqrt((a.var(ddof=1) + b.var(ddof=1)) / 2)
    return (a.mean() - b.mean()) / s if s else 0.0


def _smd_prop(p1, p2):
    s = math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / 2)
    return (p1 - p2) / s if s else 0.0


def _count(n, total, small=SMALL):
    if 0 < n < small:
        return f"<{small}"
    return f"{n:,} ({100 * n / total:.1f}%)"


def table_one(df, group, binary=(), continuous=(), labels=None, small=SMALL):
    """Rows = characteristics; columns = each group, overall, and the standardized difference
    between the first two groups. Counts from 1 to small-1 are suppressed."""
    labels = labels or {}
    groups = sorted(df[group].unique())
    a, b = (df[df[group] == g] for g in groups[:2])
    rows = [("People", *[f"{(df[group] == g).sum():,}" for g in groups], f"{len(df):,}", "")]
    for col in continuous:
        cells = [f"{df[df[group] == g][col].mean():.1f} ({df[df[group] == g][col].std():.1f})" for g in groups]
        rows.append((labels.get(col, col) + ", mean (SD)", *cells,
                     f"{df[col].mean():.1f} ({df[col].std():.1f})", f"{_smd_mean(a[col], b[col]):.2f}"))
    for col in binary:
        cells = [_count(int(df[df[group] == g][col].sum()), int((df[group] == g).sum()), small) for g in groups]
        rows.append((labels.get(col, col) + ", n (%)", *cells, _count(int(df[col].sum()), len(df), small),
                     f"{_smd_prop(a[col].mean(), b[col].mean()):.2f}"))
    return pd.DataFrame(rows, columns=["characteristic", *groups, "overall", "smd"])
```

```python
"""Day 6.3: Table 1 - the cohort by province, with standardized differences and small cells hidden."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.db import warehouse  # noqa: E402
from corridor.table_one import table_one  # noqa: E402

con = warehouse()
build_base_cohort(con)
df = con.sql("SELECT *, sex = 'F' AS female, income_quintile = 1 AS lowest_income_quintile, "
             "prior_stays > 0 AS any_hospital_stay, prior_stays >= 3 AS three_plus_stays FROM cohort").df()
labels = {"age": "Age (years)", "physician_visits": "Physician visits in the past year",
          "drug_classes": "Drug classes dispensed", "female": "Female", "lowest_income_quintile": "Income quintile 1",
          "rural": "Rural", "heart_failure": "Heart failure", "hypertension": "Hypertension", "copd": "COPD",
          "any_hospital_stay": "Any hospital stay", "nephrology_visit": "Nephrology visit",
          "metformin": "Metformin", "sglt2": "SGLT2 inhibitor", "insulin": "Insulin",
          "ace_inhibitor": "ACE inhibitor", "statin": "Statin", "three_plus_stays": "3+ hospital stays"}
t = table_one(df, "province",
              binary=["female", "lowest_income_quintile", "rural", "heart_failure", "hypertension", "copd",
                      "any_hospital_stay", "nephrology_visit", "metformin", "sglt2", "insulin", "ace_inhibitor",
                      "statin"],
              continuous=["age", "physician_visits", "drug_classes"], labels=labels)
print(t.to_string(index=False))

print("\n--- The same, for one small region: Outaouais (QC-07) vs North (ON-NTH)")
small = df[df.region.isin(["QC-07", "ON-NTH"])]
print(table_one(small, "region", binary=["female", "heart_failure", "copd", "insulin", "three_plus_stays"],
                continuous=["age"], labels=labels).to_string(index=False))
```

```text
                              characteristic            ON            QC       overall   smd
                                      People         3,956         2,268         6,224      
                      Age (years), mean (SD)    79.3 (8.5)    79.1 (8.4)    79.2 (8.5)  0.02
Physician visits in the past year, mean (SD)    11.3 (4.3)    11.3 (4.3)    11.3 (4.3) -0.00
           Drug classes dispensed, mean (SD)     4.0 (1.2)     3.9 (1.2)     3.9 (1.2)  0.05
                               Female, n (%) 1,908 (48.2%) 1,091 (48.1%) 2,999 (48.2%)  0.00
                    Income quintile 1, n (%)   928 (23.5%)   549 (24.2%) 1,477 (23.7%) -0.02
                                Rural, n (%)   468 (11.8%)   452 (19.9%)   920 (14.8%) -0.22
                        Heart failure, n (%)   605 (15.3%)   346 (15.3%)   951 (15.3%)  0.00
                         Hypertension, n (%) 2,789 (70.5%) 1,620 (71.4%) 4,409 (70.8%) -0.02
                                 COPD, n (%)    238 (6.0%)    154 (6.8%)    392 (6.3%) -0.03
                    Any hospital stay, n (%) 1,279 (32.3%)   741 (32.7%) 2,020 (32.5%) -0.01
                     Nephrology visit, n (%) 1,693 (42.8%)   962 (42.4%) 2,655 (42.7%)  0.01
                            Metformin, n (%) 3,359 (84.9%) 1,893 (83.5%) 5,252 (84.4%)  0.04
                      SGLT2 inhibitor, n (%) 1,648 (41.7%)   865 (38.1%) 2,513 (40.4%)  0.07
                              Insulin, n (%) 1,067 (27.0%)   568 (25.0%) 1,635 (26.3%)  0.04
                        ACE inhibitor, n (%) 2,383 (60.2%) 1,417 (62.5%) 3,800 (61.1%) -0.05
                               Statin, n (%) 3,093 (78.2%) 1,761 (77.6%) 4,854 (78.0%)  0.01

--- The same, for one small region: Outaouais (QC-07) vs North (ON-NTH)
          characteristic     ON-NTH      QC-07     overall   smd
                  People        201        119         320      
  Age (years), mean (SD) 79.5 (8.4) 78.6 (8.3)  79.2 (8.4)  0.11
           Female, n (%) 97 (48.3%) 61 (51.3%) 158 (49.4%) -0.06
    Heart failure, n (%) 22 (10.9%) 14 (11.8%)  36 (11.2%) -0.03
             COPD, n (%)  14 (7.0%)   8 (6.7%)   22 (6.9%)  0.01
          Insulin, n (%) 61 (30.3%) 27 (22.7%)  88 (27.5%)  0.17
3+ hospital stays, n (%)         <6         <6    6 (1.9%)  0.02
```

The provinces are well balanced on everything except rurality (SMD −0.22: 19.9% rural in Quebec against 11.8% in Ontario). Keep that in mind for Module 4: a difference between provinces could partly be a rural–urban difference.

The second table shows small-cell suppression at work. Two small regions, each with fewer than 6 people with three or more hospital stays, have those cells hidden. One caution: in real releases the SMD of a suppressed row can leak information, so suppress it too.

---

## 6.4 The data dictionary (30 min)

A cohort without a dictionary cannot be reviewed or reused. Write it from the data itself (types, missing values, ranges) plus one human-written line per column, and regenerate it whenever the cohort changes:

```python
"""Day 6: a data dictionary written from the data itself, plus human descriptions."""

import pandas as pd


def describe(df, descriptions):
    rows = []
    for col in df.columns:
        s = df[col]
        kind = str(s.dtype)
        if s.dtype == bool or kind == "boolean":
            values = f"true {int(s.sum()):,} / false {int((~s.astype(bool)).sum()):,}"
        elif pd.api.types.is_numeric_dtype(s):
            values = f"{s.min():g} to {s.max():g}"
        elif pd.api.types.is_datetime64_any_dtype(s):
            values = f"{s.min().date()} to {s.max().date()}"
        else:
            levels = sorted(s.dropna().astype(str).unique())
            values = ", ".join(levels) if len(levels) <= 6 else f"{len(levels):,} distinct values"
        rows.append((col, kind, descriptions.get(col, "(no description)"), int(s.isna().sum()), values))
    return pd.DataFrame(rows, columns=["column", "type", "description", "missing", "values"])


def to_markdown(table, title):
    lines = [f"# {title}", "", "| " + " | ".join(table.columns) + " |",
             "|" + "---|" * len(table.columns)]
    for r in table.itertuples(index=False):
        lines.append("| " + " | ".join(str(v).replace("|", "/") for v in r) + " |")
    return "\n".join(lines) + "\n"
```

```python
"""Day 6.4: write the cohort's data dictionary from the data."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.db import ROOT, warehouse  # noqa: E402
from corridor.dictionary import describe, to_markdown  # noqa: E402

DESCRIPTIONS = {
    "person_id": "Encrypted person key (links to every warehouse table)",
    "province": "Province of residence (registry)",
    "region": "Health region (registry); see regions lookup",
    "sex": "Sex recorded in the registry",
    "age": "Age in whole years on the index date",
    "income_quintile": "Neighbourhood income quintile, 1 = lowest",
    "rural": "Lives in a rural area (registry)",
    "index_date": "Cohort entry date (2025-01-01 for everyone in the base cohort)",
    "heart_failure": "Claim 428 or hospital diagnosis I50* in the 365 days before index",
    "hypertension": "Claim 401 or hospital diagnosis I10 in the 365 days before index",
    "copd": "Claim 496 or hospital diagnosis J44* in the 365 days before index",
    "prior_stays": "Hospital admissions in the 365 days before index",
    "physician_visits": "Physician claims in the 365 days before index, excluding dialysis supervision",
    "nephrology_visit": "Any nephrology claim in the 365 days before index",
    "metformin": "Public drug claim for ATC A10BA* in the 365 days before index",
    "sglt2": "Public drug claim for ATC A10BK* in the 365 days before index",
    "insulin": "Public drug claim for ATC A10A* in the 365 days before index",
    "ace_inhibitor": "Public drug claim for ATC C09* in the 365 days before index",
    "statin": "Public drug claim for ATC C10* in the 365 days before index",
    "drug_classes": "Distinct ATC level-4 classes dispensed in the 365 days before index",
}

con = warehouse()
build_base_cohort(con)
table = describe(con.sql("SELECT * FROM cohort").df(), DESCRIPTIONS)
print(table.to_string(index=False, max_colwidth=58))
path = os.path.join(ROOT, "docs", "data_dictionary_cohort_base.md")
with open(path, "w", encoding="utf-8") as f:
    f.write(to_markdown(table, "Data dictionary: base cohort (index 2025-01-01)"))
print("\nWrote docs/data_dictionary_cohort_base.md")
```

```text
          column           type                                                description  missing                   values
       person_id            str      Encrypted person key (links to every warehouse table)        0    6,224 distinct values
        province            str                           Province of residence (registry)        0                   ON, QC
          region            str               Health region (registry); see regions lookup        0       11 distinct values
             sex            str                               Sex recorded in the registry        0                     F, M
             age          int64                       Age in whole years on the index date        0                66 to 100
 income_quintile          int64                  Neighbourhood income quintile, 1 = lowest        0                   1 to 5
           rural           bool                           Lives in a rural area (registry)        0   true 920 / false 5,304
      index_date datetime64[us] Cohort entry date (2025-01-01 for everyone in the base ...        0 2025-01-01 to 2025-01-01
   heart_failure           bool Claim 428 or hospital diagnosis I50* in the 365 days be...        0   true 951 / false 5,273
    hypertension           bool Claim 401 or hospital diagnosis I10 in the 365 days bef...        0 true 4,409 / false 1,815
            copd           bool Claim 496 or hospital diagnosis J44* in the 365 days be...        0   true 392 / false 5,832
     prior_stays          int64           Hospital admissions in the 365 days before index        0                   0 to 6
physician_visits          int64 Physician claims in the 365 days before index, excludin...        0                  0 to 33
nephrology_visit           bool          Any nephrology claim in the 365 days before index        0 true 2,655 / false 3,569
       metformin           bool Public drug claim for ATC A10BA* in the 365 days before...        0   true 5,252 / false 972
           sglt2           bool Public drug claim for ATC A10BK* in the 365 days before...        0 true 2,513 / false 3,711
         insulin           bool Public drug claim for ATC A10A* in the 365 days before ...        0 true 1,635 / false 4,589
   ace_inhibitor           bool Public drug claim for ATC C09* in the 365 days before i...        0 true 3,800 / false 2,424
          statin           bool Public drug claim for ATC C10* in the 365 days before i...        0 true 4,854 / false 1,370
    drug_classes          int64 Distinct ATC level-4 classes dispensed in the 365 days ...        0                   0 to 9

Wrote docs/data_dictionary_cohort_base.md
```

The Markdown version is written to `docs/data_dictionary_cohort_base.md`. It goes into the study's appendix, and on Day 10 into the capstone.

---

## 6.5 A baseline that looks into the future (25 min)

**Bug of the day.** A colleague measured baseline characteristics from 1 January 2024 to the end of the data "to catch more of them":

```python
"""Day 6 bug of the day: a baseline window that runs past the index date.

A colleague measured baseline characteristics from 2024-01-01 to the end of the data
(2025-12-31) 'to catch more of them'.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import baseline_sql, build_base_cohort  # noqa: E402
from corridor.db import show, warehouse  # noqa: E402

con = warehouse()
build_base_cohort(con)
con.execute(f"CREATE TEMP TABLE right_window AS {baseline_sql('cohort')}")
con.execute(f"CREATE TEMP TABLE wrong_window AS {baseline_sql('cohort', window_end='2025-12-31')}")
show(con, """
    SELECT 'baseline = 365 days before index' AS window,
           round(100 * avg(heart_failure::INT), 1) AS heart_failure_pct,
           round(100 * avg(sglt2::INT), 1) AS sglt2_pct,
           round(avg(prior_stays), 3) AS stays_per_person
    FROM right_window
    UNION ALL
    SELECT 'colleague: 2024-01-01 to 2025-12-31',
           round(100 * avg(heart_failure::INT), 1), round(100 * avg(sglt2::INT), 1), round(avg(prior_stays), 3)
    FROM wrong_window""")
print()
show(con, """
    SELECT count_if(w.sglt2 AND NOT r.sglt2) AS sglt2_only_after_index,
           count_if(w.prior_stays > r.prior_stays) AS stays_added_after_index
    FROM right_window r JOIN wrong_window w USING (person_id)""")
```

```text
                             window  heart_failure_pct  sglt2_pct  stays_per_person
   baseline = 365 days before index               15.3       40.4             0.405
colleague: 2024-01-01 to 2025-12-31               15.9       47.5             0.778

 sglt2_only_after_index  stays_added_after_index
                    444                     1874
```

"Baseline" SGLT2 use rises from 40.4% to 47.5%, and hospital stays per person nearly double. 444 people are counted as SGLT2 users only because they started *after* the index date, and 1,874 people gain stays that happened during follow-up. In a comparative study, that is fatal. If you adjust for a "baseline" variable that partly records the outcome, you adjust away part of the effect you are trying to measure. **Every covariate window ends the day before the index date.** In `baseline_sql()` that is the default, and the only way to change it is a parameter whose name gives the change away.

---

## 6.6 Mini-project: save the cohort and check it (55 min)

Save the cohort as Parquet for Days 7–10 and Module 2. Check it against the truth. And release a table of hospital stays by region with small cells suppressed.

```python
"""Day 6 mini-project: save the base cohort for later modules, and check it against the truth."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor import truth  # noqa: E402
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.db import ROOT, show, warehouse  # noqa: E402

con = warehouse()
truth.register(con)
attrition = build_base_cohort(con)
path = os.path.join(ROOT, "warehouse", "cohort_base.parquet")
con.execute(f"COPY (SELECT * FROM cohort ORDER BY person_id) TO '{path}' (FORMAT parquet)")
print(f"Saved warehouse/cohort_base.parquet: {attrition.count():,} people, "
      f"{len(con.sql('SELECT * FROM cohort').columns)} columns")

print("\n--- How many of them truly have diabetes and CKD before the index date?")
show(con, """
    SELECT count(*) AS people,
           count_if(t.diabetes_from < DATE '2025-01-01')                             AS true_diabetes,
           count_if(t.ckd_from_year <= 2024)                                         AS true_ckd,
           count_if(t.diabetes_from < DATE '2025-01-01' AND t.ckd_from_year <= 2024) AS true_both,
           round(100 * count_if(t.diabetes_from < DATE '2025-01-01' AND t.ckd_from_year <= 2024)
                 / count(*), 1)                                                      AS pct_both
    FROM cohort c JOIN truth_history t USING (person_id)""")

print("\n--- Hospital stays in the year before index, by region (counts under 6 hidden)")
from corridor.privacy import suppress  # noqa: E402
counts = con.sql("""SELECT region, CASE WHEN prior_stays >= 3 THEN '3+' ELSE prior_stays::VARCHAR END AS stays
                    FROM cohort""").df().pivot_table(index="region", columns="stays", aggfunc="size", fill_value=0)
safe, hidden = suppress(counts)
print(safe.to_string())
print(f"{hidden} cells hidden")
```

```text
Saved warehouse/cohort_base.parquet: 6,224 people, 20 columns

--- How many of them truly have diabetes and CKD before the index date?
 people  true_diabetes  true_ckd  true_both  pct_both
   6224           6201      6204       6181      99.3

--- Hospital stays in the year before index, by region (counts under 6 hidden)
stays     0    1   2  3+
region                  
ON-CEN  810  269  60   9
ON-EST  714  272  50  11
ON-NTH  142   49  <6  <6
ON-TOR  568  227  56  12
ON-WST  443  206  42   6
QC-03   136   58  <6  <6
QC-06   359  135  28   7
QC-07    79   31  <6  <6
QC-13    77   31  <6  <6
QC-16   288  108  <6  <6
QC-OTH  588  226  52  13
10 cells hidden
```

99.3% of the cohort truly has both diabetes and CKD before the index date. Requiring two claims or a hospital diagnosis, for both conditions, buys a very clean population. The price is the early CKD that Day 5 showed you miss. The suppressed table shows the usual pattern: the rare category (3+ stays) is hidden in the smaller regions, and secondary suppression hides one more cell in each of those rows.

**Try it (10 min).** Build the same cohort with the index date on Ontario's Renavex listing day, 1 October 2025. How does the attrition change?

<details><summary>Solution</summary>

```python
"""Day 6 exercise: the same cohort with the index date on Ontario's Renavex listing day (2025-10-01)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.cohort import build_base_cohort  # noqa: E402
from corridor.db import warehouse  # noqa: E402

con = warehouse()
for index in ("2025-01-01", "2025-10-01"):
    a = build_base_cohort(con, index_date=index, table=f"cohort_{index[:4]}_{index[5:7]}")
    print(f"--- index {index}")
    a.show()
    print()
```

```text
--- index 2025-01-01
step criterion                                                      remaining  excluded
0    Start                                                            262,711         0
1    Alive and registered on the index date                           247,521    15,190
2    Registered for at least 365 days before the index date           246,147     1,374
3    Aged 66 or older on the index date                                58,608   187,539
4    Diabetes before the index date (Ontario definition)               15,574    43,034
5    Chronic kidney disease before the index date                       6,664     8,910
6    On a public drug plan for all 365 days before the index date       6,521       143
7    No dialysis before the index date                                  6,224       297

--- index 2025-10-01
step criterion                                                      remaining  excluded
0    Start                                                            262,711         0
1    Alive and registered on the index date                           245,623    17,088
2    Registered for at least 365 days before the index date           245,623         0
3    Aged 66 or older on the index date                                60,333   185,290
4    Diabetes before the index date (Ontario definition)               16,775    43,558
5    Chronic kidney disease before the index date                       7,164     9,611
6    On a public drug plan for all 365 days before the index date       7,006       158
7    No dialysis before the index date                                  6,705       301
```

The October cohort is larger: 6,705 against 6,224. Nine more months of claims mean more people meet the case definitions (Day 5.6), and more people have turned 66. No one is excluded for less than a year of registration, because the registry starts in 2019. Choosing the index date is a design decision, and it changes who is studied.

</details>

### 6.7 Save your work

```text
python -m pytest -q
git add .
git commit -m "Day 6: base cohort, attrition, Table 1, data dictionary"
```

The tests for Days 4–6 check the attrition counter, covered days across a leap year, Table 1's SMD and suppression, and the built cohort:

```python
"""Known-answer tests for Days 4-6 (toy tables, plus checks on the built warehouse)."""

import os

import duckdb
import pandas as pd
import pytest

from corridor.cohort import Attrition, validate
from corridor.db import WAREHOUSE
from corridor.dictionary import describe
from corridor.table_one import table_one
from corridor.windows import covered_days_sql


@pytest.fixture()
def toy():
    con = duckdb.connect()
    con.execute("""CREATE TABLE stg_drug_plan_eligibility AS SELECT * FROM (VALUES
        ('A', 'ODB-65', DATE '2023-06-01', NULL),                       -- covered the whole year
        ('B', 'ODB-SA', DATE '2024-01-01', DATE '2024-03-31'),          -- window starts 2024-01-02: 90 days
        ('B', 'ODB-65', DATE '2024-10-01', NULL))                       -- 92 more days
        t(person_id, plan_id, start_date, end_date)""")
    con.execute("""CREATE TABLE idx AS SELECT * FROM (VALUES
        ('A', DATE '2025-01-01'), ('B', DATE '2025-01-01'), ('C', DATE '2025-01-01'))
        t(person_id, index_date)""")
    return con


def test_covered_days(toy):
    got = dict(toy.sql(covered_days_sql("idx")).fetchall())
    assert got == {"A": 365, "B": 90 + 92, "C": 0}   # 2024 is a leap year


def test_attrition_counts(toy):
    toy.execute("CREATE TEMP TABLE pop AS SELECT * FROM range(10) t(x)")
    a = Attrition(toy, "pop")
    a.keep("even", "x % 2 = 0")
    a.keep("big", "x >= 4")
    assert [(label, n, removed) for _, label, n, removed in a.table_rows()] == [
        ("Start", 10, 0), ("even", 5, 5), ("big", 3, 2)]


def test_attrition_null_condition_is_excluded(toy):
    toy.execute("CREATE TEMP TABLE pop2 AS SELECT * FROM (VALUES (1), (NULL)) t(x)")
    a = Attrition(toy, "pop2")
    assert a.keep("x is one", "x = 1") == 1


def test_validate_measures(toy):
    pop = "SELECT * FROM (VALUES ('a'), ('b'), ('c'), ('d')) t(person_id)"
    found = "SELECT * FROM (VALUES ('a'), ('b')) t(person_id)"
    truth = "SELECT * FROM (VALUES ('a'), ('c')) t(person_id)"
    r = validate(toy, found, truth, pop)
    assert (r["sensitivity"], r["specificity"], r["ppv"], r["npv"]) == (0.5, 0.5, 0.5, 0.5)


def test_table_one_smd_and_suppression():
    df = pd.DataFrame({"g": ["x"] * 10 + ["y"] * 10, "flag": [1] * 5 + [0] * 5 + [1] * 3 + [0] * 7,
                       "age": list(range(10)) * 2})
    t = table_one(df, "g", binary=["flag"], continuous=["age"])
    flag = t[t.characteristic == "flag, n (%)"].iloc[0]
    assert flag["x"] == "<6" and flag["y"] == "<6" and flag["overall"] == "8 (40.0%)"
    assert flag["smd"] == "0.42"     # (0.5 - 0.3) / sqrt((0.25 + 0.21) / 2) = 0.417
    assert t[t.characteristic == "age, mean (SD)"].iloc[0]["smd"] == "0.00"


def test_describe():
    d = describe(pd.DataFrame({"a": [1, 3], "b": ["x", None]}), {"a": "a number"})
    assert d.loc[0, "values"] == "1 to 3" and d.loc[1, "missing"] == 1 and d.loc[1, "description"] == "(no description)"


@pytest.mark.skipif(not os.path.exists(WAREHOUSE), reason="build the warehouse first (Day 4)")
def test_warehouse_and_cohort():
    from corridor.cohort import build_base_cohort
    from corridor.db import warehouse
    con = warehouse()
    years = con.sql("SELECT min(year), max(year), count(*) FROM fct_person_years").fetchall()[0]
    assert years[:2] == (2019, 2025)
    a = build_base_cohort(con)
    assert a.count() > 1000
    assert con.sql("SELECT min(age), count(*) - count(DISTINCT person_id) FROM cohort").fetchall()[0] == (66, 0)
```

### Day 6 checklist

- [ ] My cohort is built one criterion at a time, and the attrition table and diagram match
- [ ] Every baseline window ends the day before the index date
- [ ] My Table 1 shows SMDs and hides small cells, and I can say why the SMD is better than a p-value here
- [ ] The data dictionary is generated from the data and saved with the cohort
- [ ] `warehouse/cohort_base.parquet` holds 6,224 people with 20 columns

## Bloc français (30 min)

**Thème : la cohorte et le tableau 1.**

> On construit la cohorte en appliquant les critères d'inclusion et d'exclusion un à un, et on compte les personnes exclues à chaque étape. Le diagramme de flux qui en résulte ouvre tout rapport d'étude. Les caractéristiques initiales sont mesurées pendant l'année qui précède la date index, jamais après. Le tableau 1 compare les groupes à l'aide de la différence moyenne standardisée. Enfin, le dictionnaire de données décrit chaque variable : son type, sa définition et ses valeurs.

| Français | English |
|---|---|
| les critères d'inclusion et d'exclusion | inclusion and exclusion criteria |
| le diagramme de flux | the flow (attrition) diagram |
| une personne exclue | an excluded person |
| les caractéristiques initiales | baseline characteristics |
| le tableau 1 | Table 1 |
| la différence moyenne standardisée | the standardized mean difference |
| un déséquilibre | an imbalance |
| le dictionnaire de données | the data dictionary |
| une variable | a variable |
| la dialyse | dialysis |
| l'insuffisance rénale chronique | chronic kidney disease |
| le milieu rural | rural areas |

**Exercices**

1. Translate: "Every baseline window ends the day before the index date."
2. Translate: « Les deux provinces sont bien équilibrées, sauf pour la proportion de personnes vivant en milieu rural. »
3. In three French sentences, describe the cohort: who is in it, how many people, and its average age.

<details><summary>Réponses</summary>

1. *Chaque période de mesure des caractéristiques initiales se termine la veille de la date index.*
2. "The two provinces are well balanced, except for the proportion of people living in rural areas."
3. Example: *La cohorte comprend des personnes de 66 ans et plus atteintes de diabète de type 2 et d'insuffisance rénale chronique. Elle compte 6 224 personnes, couvertes par un régime public et non dialysées au 1er janvier 2025. Leur âge moyen est de 79 ans.*

</details>
