# Module 1 — The Canadian Health System and Health Data Engineering

Module 1 runs for ten days. By Day 10 you will have turned raw administrative tables into an analysis-ready cohort with three years of costs, built in Python, R and SAS. Days 1–3 come first because nothing later makes sense without them. You need to know who pays for care in Ontario and Quebec, which records that payment leaves behind, and how those records are coded.

**The running case.** *Corridor Health* is a synthetic population of 250,000 adults: 62% in Ontario and 38% in Quebec. Its tables have the shape of the files a health economist meets at ICES, CIHI or RAMQ: a registry, physician claims, hospital discharge abstracts and public drug claims. Everyone in it is invented. So are the prices, fees, plan amounts and every code marked "course code". *Renavex* is a fictional drug for chronic kidney disease in type 2 diabetes. Over the course you will follow it from its first reimbursement review to a full health technology assessment.

**What you build in Days 1–3**

| Day | You build | You learn |
|---|---|---|
| 1 | `corridor/db.py` (all tables as DuckDB views), `corridor/costshare.py` (who pays for a prescription) | How health care and drugs are paid for in Ontario and Quebec, and how a new drug reaches public coverage |
| 2 | `corridor/privacy.py` (small-cell suppression, uniqueness checks) | Who holds health data in the corridor, how access and privacy work, person-time, and what each data source cannot see |
| 3 | `corridor/codes.py` and `codelists/diabetes_ckd.csv` | ICD-10, ICD-9, CCI, DIN, ATC, fee codes, case-mix groups and resource weights, and hospital costing |

**Folder layout after Day 3**

```text
corridor-health/
├── requirements.txt
├── .gitignore
├── data/
│   ├── make_data.py          # the generator (run once; ~25 s; writes ~165 MB of CSV)
│   ├── *.csv                 # generated tables (not committed to Git)
│   └── truth/                # hidden answers for later days - do not open
├── corridor/                 # your course package, one module at a time
│   ├── __init__.py
│   ├── db.py                 # Day 1
│   ├── costshare.py          # Day 1
│   ├── privacy.py            # Day 2
│   └── codes.py              # Day 3
├── codelists/diabetes_ckd.csv
├── day01/ day02/ day03/      # one script per section
└── tests/                    # pytest known-answer tests
```

**Packages.** M1–M4 use Python. R joins on Day 8 and SAS on Day 9.

```text
# Corridor Health course: Python packages (Modules 1-4). Tested versions.
duckdb==2.0.1
pandas==3.1.1
numpy==2.5.5
matplotlib==3.11.2
pytest==9.2.0
```

> **A note on the numbers.** Plan rules, fees and prices are course values that look like the real ones. They are not today's amounts. Real plans change their amounts every year (RAMQ every 1 July), so always look up current values before real work.

---

# DAY 1 — Who Pays? Health Care and Drug Coverage in Ontario and Quebec

Every health economic analysis starts from one question: who pays for what? A cost-effectiveness analysis for Canada's Drug Agency takes the view of the public health care payer. A budget impact analysis has to say what each provincial drug plan will spend. A market access plan depends on which patients' plans will cover the drug at all. Today you learn the payment system and follow Renavex from approval to listing. Then you code the cost-sharing rules of five public drug plans and check them against 823,487 real-shaped claims.

| Time | Block |
|---|---|
| 0:00 – 0:45 | 1.1 Who pays for health care in Canada |
| 0:45 – 1:25 | 1.2 Drug coverage in Ontario and Quebec |
| 1:25 – 1:40 | Break |
| 1:40 – 2:20 | 1.3 From approval to a listing: Renavex's route |
| 2:20 – 3:00 | 1.4 Set up, and a first look at the data |
| 3:00 – 3:15 | Break |
| 3:15 – 4:00 | 1.5 Who pays for one prescription |
| 4:00 – 4:45 | 1.6 Mini-project: a year of Renavex for seven people |
| 4:45 – 5:00 | 1.7 Save your work with Git |
| 5:00 – 5:30 | Bloc français |

---

## 1.1 Who pays for health care in Canada (45 min)

Canada does not have one health system. It has thirteen provincial and territorial systems held together by a federal law. The **Canada Health Act** (1984) sets the conditions a province must meet to receive its full federal cash transfer. There are five criteria:

| Criterion | In plain words |
|---|---|
| Public administration | The provincial plan is run on a non-profit basis by a public authority |
| Comprehensiveness | It covers all *insured services*: medically necessary hospital and physician services |
| Universality | All insured residents are covered on uniform terms |
| Portability | Coverage continues when you move or travel within Canada (with waiting periods and limits) |
| Accessibility | No extra billing or user charges for insured services |

The key word is **insured services**. Doctors' visits and hospital care must be covered, and they are free at the point of care. Prescription drugs taken *outside* hospital are not insured services under the Act. Each province decides whom its public drug plan covers, and everyone else relies on private insurance or pays out of pocket. That single fact explains most of what you will see in drug data:

- **Physician claims** exist for almost everyone, because the province pays the doctor (in Ontario, OHIP; in Quebec, RAMQ).
- **Hospital records** exist for everyone, because hospitals report every discharge, whoever pays.
- **Drug claims** in provincial data exist only for people whose drugs the public plan pays for. Drugs paid by private insurers are invisible.

Overall, about 70% of Canada's health spending is public and 30% private. Private spending is concentrated in prescription drugs, dental care, vision care and other professionals.

> **Why it matters at work:** a health economic evaluation must state its *perspective*. CDA-AMC's reference case is the publicly funded health care payer. That means you count what OHIP, RAMQ, hospitals and public drug plans pay. Patients' co-payments and private insurers' costs fall outside it.
>
> **Where you'll meet this:** the perspective section of a CDA-AMC submission · budget impact models by plan · an INESSS evaluation that also reports a societal view · burden-of-illness reports that split public and private costs

**Try it (5 min).** For each item, is it an insured service under the Canada Health Act? (a) A family doctor visit for a cough. (b) Insulin used during a hospital stay. (c) Insulin picked up at a community pharmacy. (d) A dental cleaning.

<details><summary>Solution</summary>

(a) Yes: a medically necessary physician service. (b) Yes: drugs given in hospital are part of hospital services. (c) No: outpatient drugs are covered only if a provincial drug plan or a private plan pays. (d) No: dental care outside hospital is not an insured service. (Federal dental programs are separate from the Act.)

</details>

---

## 1.2 Drug coverage in Ontario and Quebec (40 min)

The two provinces of the corridor solved the drug-coverage gap in very different ways. The difference matters for every analysis you will do in this course.

**Ontario: public coverage for specific groups.** The **Ontario Drug Benefit (ODB)** program pays for drugs on its formulary for:

- residents aged 65 and over (from the first day of the month after their 65th birthday)
- people on Ontario Works or ODSP (social assistance), in long-term care or receiving home care
- **OHIP+**: residents under 25 *who have no private drug plan*. OHIP+ began in January 2018 for everyone under 25. Since April 2019 it has excluded young people covered by a private plan.
- the **Trillium Drug Program**: anyone whose drug costs are high compared with household income. You pay a yearly deductible of about 4% of household income, and then a small co-payment per prescription.

Everyone else between 25 and 64 has a workplace or private plan, or pays out of pocket.

**Quebec: everyone must be insured.** Since 1997, everyone living permanently in Quebec must have prescription drug insurance at all times. If a group plan is available to you (through work, a spouse or parents), you must join it. Otherwise you register with RAMQ's **Public Prescription Drug Insurance Plan**. At 65 you are registered with the public plan automatically, and you may keep a private plan if you are still eligible for one. Group plans must give at least the basic coverage of the public plan.

**Cost sharing.** Public plans rarely pay 100%. The tools are always the same:

| Tool | Meaning | Course example |
|---|---|---|
| Deductible | You pay everything until you have paid this amount in the period | ODB seniors: $100 a year · RAMQ: $22.90 a month |
| Co-payment | A fixed amount per prescription | ODB seniors: $6.11 · low income and social assistance: $2.00 |
| Coinsurance | A share of the cost after the deductible | RAMQ: 32% |
| Out-of-pocket maximum | The most you pay in the period | RAMQ: $96.25 a month |

The course stores these rules in `data/drug_plans.csv`:

```text
plan_id,province,name,who,deductible,deductible_period,copay_per_rx,coinsurance,max_out_of_pocket,max_period,public
ODB-65,ON,ODB seniors,"Ontario residents 65+ (single, above the low-income threshold)",100.00,year,6.11,0.00,,,1
ODB-65L,ON,"ODB seniors, low income",Ontario residents 65+ below the low-income threshold,0.00,,2.00,0.00,,,1
ODB-SA,ON,ODB social assistance,Ontario Works / ODSP recipients,0.00,,2.00,0.00,,,1
OHIP+,ON,OHIP+,Ontario residents under 25 with no private drug plan,0.00,,0.00,0.00,,,1
ON-PRIV,ON,Ontario private group plan (typical),Employees and dependants with a workplace plan,0.00,,0.00,0.20,,,0
ON-NONE,ON,No drug coverage,Ontario residents under 65 with no plan (may apply to Trillium),0.00,,0.00,1.00,,,0
RAMQ-PUB,QC,RAMQ public plan,"Quebec residents with no access to a private plan, and most 65+",22.90,month,0.00,0.32,96.25,month,1
RAMQ-SA,QC,"RAMQ, last-resort financial assistance",Social assistance recipients,0.00,,0.00,0.00,,,1
QC-PRIV,QC,Quebec private group plan (typical),Anyone with access to a group plan must join it,0.00,,0.00,0.32,96.25,month,0
```

**National pharmacare.** The federal *Pharmacare Act* (October 2024) set out first-dollar public coverage of diabetes drugs and contraceptives, delivered through bilateral agreements with each province. Four jurisdictions signed agreements. Ontario and Quebec did not, and Quebec said it would opt out. The plans in this course are therefore the ones that pay for Renavex's comparators in the corridor. Check Health Canada's pharmacare page for the current status before you write about it.

**Try it (10 min).** Which plan pays for each person's drugs in 2024? (a) Aisha, 23, a student in Toronto covered by her mother's workplace plan. (b) Luc, 23, a student in Sherbrooke whose parents have no group plan. (c) Ming, 66, in Ottawa, retired with no private plan. (d) Robert, 66, in Laval, still working with a group plan.

<details><summary>Solution</summary>

(a) Her mother's private plan. OHIP+ excludes anyone with private coverage. (b) RAMQ's public plan: with no group plan available, he must register with RAMQ. (c) ODB, from the first day of the month after he turned 65. (d) He can choose. At 65 he was registered with the public plan automatically, but he may keep his group plan instead (or as well) while he is eligible for it.

</details>

---

## 1.3 From approval to a listing: Renavex's route (40 min)

A new drug passes through several bodies before a public plan pays for it.

1. **Health Canada** reviews safety, efficacy and quality, then issues a *Notice of Compliance* (NOC). The drug can now be sold.
2. The **Patented Medicine Prices Review Board (PMPRB)** makes sure the price of a patented medicine is not excessive. It sets a ceiling, not the price plans pay.
3. A **health technology assessment (HTA)** body reviews clinical and cost-effectiveness evidence and recommends whether public plans should pay, and on what conditions. **Canada's Drug Agency (CDA-AMC, called CADTH until 2024)** advises every federal, provincial and territorial plan except Quebec's. Quebec has its own HTA body: **INESSS** (*Institut national d'excellence en santé et en services sociaux*). Its recommendation (*avis*) goes to Quebec's health minister. Manufacturers often file before the NOC, so the reviews overlap with Health Canada's.
4. The **pan-Canadian Pharmaceutical Alliance (pCPA)** negotiates prices jointly for public plans, including Quebec's. A successful negotiation ends with a *letter of intent*.
5. **Each plan lists the drug** on its own formulary and sets its own conditions. Ontario uses General Benefit, Limited Use (prescriber must confirm criteria) or the Exceptional Access Program (case-by-case approval). Quebec uses its *Liste des médicaments*, where *médicaments d'exception* need specific criteria to be met.

Renavex's (fictional) timeline is in `data/renavex_milestones.csv`. Today's script lines up the dates:

```python
"""Day 1.3: Renavex's route from approval to public coverage."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()

print("--- Milestones in date order (days counted from the Notice of Compliance)")
show(con, """
    SELECT date, jurisdiction, milestone,
           date_diff('day', (SELECT date FROM renavex_milestones WHERE milestone = 'health_canada_noc'), date)
               AS days_from_noc
    FROM renavex_milestones ORDER BY date""")

print("\n--- How long each step took")
steps = [
    ("CDA-AMC review", "cda_submission", "cda_recommendation"),
    ("INESSS review", "inesss_submission", "inesss_avis"),
    ("Wait for pCPA to start", "cda_recommendation", "pcpa_start"),
    ("pCPA negotiation", "pcpa_start", "pcpa_loi"),
    ("Letter of intent to Ontario listing", "pcpa_loi", "on_listing"),
    ("Letter of intent to Quebec listing", "pcpa_loi", "qc_listing"),
    ("Approval to Ontario listing", "health_canada_noc", "on_listing"),
    ("Approval to Quebec listing", "health_canada_noc", "qc_listing"),
]
dates = dict(con.sql("SELECT milestone, date FROM renavex_milestones").fetchall())
for label, a, b in steps:
    days = (dates[b] - dates[a]).days
    print(f"{label:<38}{days:>5} days  ({days / 30.44:4.1f} months)")

gap = (dates["qc_listing"] - dates["on_listing"]).days
print(f"\nOntario lists Renavex {gap} days before Quebec: "
      f"{dates['on_listing']} vs {dates['qc_listing']}.")
```

```text
--- Milestones in date order (days counted from the Notice of Compliance)
      date jurisdiction          milestone  days_from_noc
2024-03-25          ALL     cda_submission            -50
2024-04-15           QC  inesss_submission            -29
2024-05-14          ALL  health_canada_noc              0
2024-12-10          ALL cda_recommendation            210
2025-02-03           QC        inesss_avis            265
2025-03-03          ALL         pcpa_start            293
2025-07-22          ALL           pcpa_loi            434
2025-10-01           ON         on_listing            505
2026-02-04           QC         qc_listing            631

--- How long each step took
CDA-AMC review                          260 days  ( 8.5 months)
INESSS review                           294 days  ( 9.7 months)
Wait for pCPA to start                   83 days  ( 2.7 months)
pCPA negotiation                        141 days  ( 4.6 months)
Letter of intent to Ontario listing      71 days  ( 2.3 months)
Letter of intent to Quebec listing      197 days  ( 6.5 months)
Approval to Ontario listing             505 days  (16.6 months)
Approval to Quebec listing              631 days  (20.7 months)

Ontario lists Renavex 126 days before Quebec: 2025-10-01 vs 2026-02-04.
```

Two things to notice. First, approval is not access: Ontarians on ODB wait 505 days from the NOC, and Quebecers on RAMQ wait 631. Second, the two provinces' listing dates differ by 126 days. For four months, very similar patients in Ottawa and Gatineau have different access to the same drug. In Module 4 you will use that gap as a natural experiment (difference-in-differences across provinces).

> **Why it matters at work:** market access teams plan launch budgets around these steps. HTA researchers use listing dates to define "before" and "after" in policy evaluations.
>
> **Where you'll meet this:** time-to-listing analyses · uptake curves in budget impact models · interrupted time series around a listing date · pCPA price-reduction scenarios in Module 7

---

## 1.4 Set up, and a first look at the data (40 min)

You will use VS Code on your own machine or a GitHub Codespace. Python 3.13 is the course version.

**Windows (PowerShell in VS Code's terminal):**

```text
git clone https://github.com/<you>/corridor-health.git     # or: mkdir corridor-health
cd corridor-health
py -3.13 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python data/make_data.py
```

**macOS, Linux or Codespaces:** the same, with `python3.13 -m venv .venv` and `source .venv/bin/activate`.

If PowerShell refuses to run `Activate.ps1`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once and try again. In VS Code, choose the `.venv` interpreter (Ctrl+Shift+P → *Python: Select Interpreter*).

`make_data.py` uses only Python's standard library and a fixed seed (2026), so everyone gets byte-identical files. It writes 22 CSV files into `data/` and one hidden file into `data/truth/`. The full generator is on the site's **Course data** page.

**Your first module: `corridor/db.py`.** Instead of loading CSVs into a database, we let DuckDB read them in place through views. Two details matter: code columns are read as text, and a small `age_on()` macro gives the exact age on any date.

```python
"""Open the Corridor Health tables in DuckDB.

Every CSV in data/ becomes a view with the same name. Code columns (DINs,
diagnosis codes, fee codes) are read as text, so leading zeros survive and
'250' stays a code rather than a number.
"""

import os

import duckdb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

# view name -> (file, columns that must stay text)
TABLES = {
    "provinces": ("provinces.csv", []),
    "regions": ("regions.csv", []),
    "persons": ("persons.csv", []),
    "drug_plan_eligibility": ("drug_plan_eligibility.csv", []),
    "physician_claims": ("physician_claims_2024.csv", ["fee_code", "dx_code"]),
    "hospital_discharges": ("hospital_discharges_2024.csv", ["mrdx", "dx2", "dx3", "dx4", "cmg"]),
    "drug_claims": ("drug_claims_2024.csv", ["din"]),
    "drug_plans": ("drug_plans.csv", []),
    "pharmacy_pricing": ("pharmacy_pricing.csv", []),
    "drugs": ("drugs.csv", ["din", "atc"]),
    "atc": ("atc.csv", ["atc"]),
    "icd9_dx": ("icd9_dx.csv", ["dx_code"]),
    "icd10": ("icd10.csv", ["code"]),
    "icd10_chapters": ("icd10_chapters.csv", []),
    "cci": ("cci.csv", []),
    "cci_sections": ("cci_sections.csv", []),
    "cmg": ("cmg.csv", []),
    "fee_codes": ("fee_codes.csv", ["fee_code"]),
    "renavex_milestones": ("renavex_milestones.csv", []),
    "personas": ("personas.csv", []),
}


def connect(database=":memory:"):
    """Return a DuckDB connection with one view per course table."""
    con = duckdb.connect(database)
    for name, (file, text_cols) in TABLES.items():
        path = os.path.join(DATA, file).replace("\\", "/")
        if not os.path.exists(path):
            raise FileNotFoundError(f"{file} is missing: run  python data/make_data.py  first")
        types = ", ".join(f"'{c}': 'VARCHAR'" for c in text_cols)
        con.execute(f"CREATE VIEW {name} AS SELECT * FROM read_csv('{path}', types = {{{types}}})")
    # exact age in whole years on a date
    con.execute("""CREATE MACRO age_on(birth, d) AS
                   date_diff('year', birth, d) - (strftime(d, '%m-%d') < strftime(birth, '%m-%d'))::INT""")
    return con


def show(con, sql, **params):
    """Run a query and print it as a plain table (no index)."""
    df = con.execute(sql, params).df() if params else con.sql(sql).df()
    for col in df.columns:  # counts can arrive as floats; show them as whole numbers
        if df[col].dtype.kind == "f" and df[col].notna().all() and (df[col] % 1 == 0).all():
            df[col] = df[col].astype("int64")
    print(df.to_string(index=False))
    return df
```

```python
"""Day 1.4: a first look at Corridor Health."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import TABLES, connect, show  # noqa: E402

con = connect()

print("--- Tables and row counts")
for name in TABLES:
    n = con.sql(f"SELECT count(*) FROM {name}").fetchall()[0][0]
    print(f"{name:<24}{n:>12,}")

print("\n--- People by province")
show(con, """
    SELECT province,
           count(*)                                                   AS people,
           round(avg(age_on(birth_date, DATE '2024-01-01')), 1)       AS mean_age,
           count(death_date)                                          AS died_2024
    FROM persons GROUP BY province ORDER BY province""")

print("\n--- Public drug plan on 1 July 2024")
show(con, """
    SELECT p.province, e.plan_id, count(*) AS people
    FROM drug_plan_eligibility e JOIN persons p USING (person_id)
    WHERE e.start_date <= DATE '2024-07-01'
      AND (e.end_date IS NULL OR e.end_date >= DATE '2024-07-01')
      AND (p.death_date IS NULL OR p.death_date >= DATE '2024-07-01')
    GROUP BY ALL ORDER BY 1, 2""")

print("\n--- Share of adults with a public drug plan on 1 July 2024, by age group")
show(con, """
    WITH alive AS (
        SELECT person_id, province,
               CASE WHEN age_on(birth_date, DATE '2024-07-01') < 25 THEN '18-24'
                    WHEN age_on(birth_date, DATE '2024-07-01') < 65 THEN '25-64'
                    ELSE '65+' END AS age_group
        FROM persons
        WHERE registry_start <= DATE '2024-07-01'
          AND (death_date IS NULL OR death_date >= DATE '2024-07-01')),
    covered AS (
        SELECT DISTINCT person_id FROM drug_plan_eligibility
        WHERE start_date <= DATE '2024-07-01' AND (end_date IS NULL OR end_date >= DATE '2024-07-01'))
    SELECT province, age_group, count(*) AS people,
           round(100 * avg((c.person_id IS NOT NULL)::INT), 1) AS pct_public_plan
    FROM alive a LEFT JOIN covered c USING (person_id)
    GROUP BY ALL ORDER BY 1, 2""")
```

```text
--- Tables and row counts
provinces                          2
regions                           11
persons                      250,000
drug_plan_eligibility        103,844
physician_claims           1,058,159
hospital_discharges           27,619
drug_claims                  823,487
drug_plans                         9
pharmacy_pricing                   2
drugs                             16
atc                               45
icd9_dx                           12
icd10                             19
icd10_chapters                     9
cci                                6
cci_sections                       7
cmg                               13
fee_codes                         13
renavex_milestones                 9
personas                           7

--- People by province
province  people  mean_age  died_2024
      ON  155122      49.5       1529
      QC   94878      49.5        950

--- Public drug plan on 1 July 2024
province  plan_id  people
      ON   ODB-65   32485
      ON  ODB-65L    6036
      ON   ODB-SA    8480
      ON    OHIP+    3635
      QC RAMQ-PUB   44425
      QC  RAMQ-SA    5150

--- Share of adults with a public drug plan on 1 July 2024, by age group
province age_group  people  pct_public_plan
      ON     18-24   14189             33.0
      ON     25-64  101643              7.3
      ON       65+   38525            100.0
      QC     18-24    8973             39.5
      QC     25-64   61918             38.8
      QC       65+   23517             93.7
```

Look at the last table. Every Ontarian aged 65+ has a public drug plan, but only 7.3% of Ontarians aged 25–64 do. In Quebec the figure for 25–64 is 38.8%, because everyone without a group plan must join RAMQ. Day 2 shows what that does to anything you count from drug claims.

---

## 1.5 Who pays for one prescription (45 min)

A pharmacy charges the drug cost, plus a markup, plus a dispensing fee. The plan's rules then split the total between patient and plan, in a fixed order: deductible first, then the co-payment, then coinsurance on the rest, and finally the out-of-pocket maximum caps what the patient pays.

```python
"""Day 1: who pays for a prescription?

price_prescription() turns a drug's list price into what the pharmacy charges.
split_cost() splits that total between the patient and the plan, using the
plan's deductible, co-payment, coinsurance and out-of-pocket maximum.
All amounts are course values (see data/drug_plans.csv).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Plan:
    plan_id: str
    deductible: float = 0.0
    deductible_period: str = ""   # "year", "month" or ""
    copay_per_rx: float = 0.0
    coinsurance: float = 0.0      # share of the rest the patient pays
    max_out_of_pocket: float | None = None
    max_period: str = ""          # "year", "month" or ""


def load_plans(con):
    rows = con.sql("SELECT * FROM drug_plans").fetchall()
    cols = [c[0] for c in con.sql("SELECT * FROM drug_plans").description]
    plans = {}
    for r in rows:
        d = dict(zip(cols, r))
        plans[d["plan_id"]] = Plan(
            plan_id=d["plan_id"],
            deductible=float(d["deductible"] or 0),
            deductible_period=d["deductible_period"] or "",
            copay_per_rx=float(d["copay_per_rx"] or 0),
            coinsurance=float(d["coinsurance"] or 0),
            max_out_of_pocket=None if d["max_out_of_pocket"] is None else float(d["max_out_of_pocket"]),
            max_period=d["max_period"] or "",
        )
    return plans


def price_prescription(unit_price, quantity, markup_rate, dispensing_fee):
    """Drug cost + pharmacy markup + dispensing fee, each rounded to the cent."""
    cost = round(unit_price * quantity, 2)
    markup = round(cost * markup_rate, 2)
    return cost, markup, dispensing_fee, round(cost + markup + dispensing_fee, 2)


def new_tracker():
    """Running totals the plan rules need: deductible paid and out-of-pocket paid, by period."""
    return {"deductible": {}, "out_of_pocket": {}}


def _period(kind, month):
    return month if kind == "month" else "year"


def split_cost(plan, total, tracker, month):
    """Return (patient, plan) for one prescription costing `total`.

    month is "YYYY-MM"; the tracker is updated in place, so pass the same
    tracker for every prescription of the same person and plan, in date order.
    """
    patient, rest = 0.0, total

    # 1. deductible: the patient pays everything until it is used up
    if plan.deductible:
        key = _period(plan.deductible_period, month)
        left = max(plan.deductible - tracker["deductible"].get(key, 0.0), 0.0)
        paid = min(left, rest)
        tracker["deductible"][key] = tracker["deductible"].get(key, 0.0) + paid
        patient += paid
        rest -= paid

    # 2. fixed co-payment per prescription, then coinsurance on what is left
    copay = min(plan.copay_per_rx, rest)
    patient += copay + plan.coinsurance * (rest - copay)

    # 3. out-of-pocket maximum for the period
    if plan.max_out_of_pocket is not None:
        key = _period(plan.max_period, month)
        room = max(plan.max_out_of_pocket - tracker["out_of_pocket"].get(key, 0.0), 0.0)
        patient = min(patient, room)

    patient = round(patient, 2)
    key = _period(plan.max_period, month)
    tracker["out_of_pocket"][key] = tracker["out_of_pocket"].get(key, 0.0) + patient
    return patient, round(total - patient, 2)
```

```python
"""Day 1.5: who pays for a prescription, and does our rule match the claims?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.costshare import load_plans, new_tracker, price_prescription, split_cost  # noqa: E402
from corridor.db import connect  # noqa: E402

con = connect()
plans = load_plans(con)
pharmacy = {p: (m, f) for p, m, f in con.sql("SELECT * FROM pharmacy_pricing").fetchall()}
unit = con.sql("SELECT unit_price FROM drugs WHERE product = 'Renavex 25'").fetchall()[0][0]

print("--- One 30-day Renavex prescription (30 tablets)")
for prov in ("ON", "QC"):
    cost, markup, fee, total = price_prescription(unit, 30, *pharmacy[prov])
    print(f"{prov}: drug ${cost:.2f} + markup ${markup:.2f} + dispensing fee ${fee:.2f} = ${total:.2f}")

print("\n--- Three fills in a row, by plan (patient pays / plan pays)")
for plan_id, prov in (("ODB-65", "ON"), ("ODB-65L", "ON"), ("RAMQ-PUB", "QC"), ("RAMQ-SA", "QC")):
    total = price_prescription(unit, 30, *pharmacy[prov])[3]
    tracker = new_tracker()
    cells = []
    for month in ("2026-03", "2026-04", "2026-05"):
        patient, payer = split_cost(plans[plan_id], total, tracker, month)
        cells.append(f"{month}: {patient:7.2f} / {payer:7.2f}")
    print(f"{plan_id:<9}" + "   ".join(cells))

print("\n--- Check: recompute patient_paid for every 2024 public drug claim")
claims = con.sql("""SELECT rx_id, person_id, plan_id, strftime(dispense_date, '%Y-%m') AS month,
                           total_cost, patient_paid
                    FROM drug_claims ORDER BY person_id, rx_id""").fetchall()
trackers, wrong, n = {}, 0, 0
for rx_id, person, plan_id, month, total, paid in claims:
    tracker = trackers.setdefault((person, plan_id), new_tracker())
    patient, _ = split_cost(plans[plan_id], total, tracker, month)
    n += 1
    if abs(patient - paid) > 0.005:
        wrong += 1
print(f"{n:,} claims checked, {wrong:,} disagree with the rule.")
```

```text
--- One 30-day Renavex prescription (30 tablets)
ON: drug $115.50 + markup $9.24 + dispensing fee $8.83 = $133.57
QC: drug $115.50 + markup $7.51 + dispensing fee $9.25 = $132.26

--- Three fills in a row, by plan (patient pays / plan pays)
ODB-65   2026-03:  106.11 /   27.46   2026-04:    6.11 /  127.46   2026-05:    6.11 /  127.46
ODB-65L  2026-03:    2.00 /  131.57   2026-04:    2.00 /  131.57   2026-05:    2.00 /  131.57
RAMQ-PUB 2026-03:   57.90 /   74.36   2026-04:   57.90 /   74.36   2026-05:   57.90 /   74.36
RAMQ-SA  2026-03:    0.00 /  132.26   2026-04:    0.00 /  132.26   2026-05:    0.00 /  132.26

--- Check: recompute patient_paid for every 2024 public drug claim
823,487 claims checked, 0 disagree with the rule.
```

The first Ontario fill costs the senior $106.11: the whole $100 deductible plus the $6.11 co-payment. Every later fill costs $6.11. In Quebec the deductible is monthly, so every fill in a new month costs $22.90 plus 32% of the rest. The last line is the real test: applied in date order, your rules reproduce what patients paid on every one of the 823,487 public claims in 2024.

**Bug of the day.** A colleague reused the Ontario logic for Quebec and applied the deductible once a year:

```python
"""Day 1 bug of the day: RAMQ's deductible is monthly, not yearly.

A colleague reused the Ontario logic (one deductible per year) for Quebec.
"""

import os
import sys
from dataclasses import replace

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.costshare import load_plans, new_tracker, split_cost  # noqa: E402
from corridor.db import connect  # noqa: E402

con = connect()
plans = load_plans(con)
wrong_plan = replace(plans["RAMQ-PUB"], deductible_period="year")   # the bug

claims = con.sql("""SELECT person_id, strftime(dispense_date, '%Y-%m') AS month, total_cost, patient_paid
                    FROM drug_claims WHERE plan_id = 'RAMQ-PUB' ORDER BY person_id, rx_id""").fetchall()
trackers = {}
bug_total = real_total = 0.0
for person, month, total, paid in claims:
    tracker = trackers.setdefault(person, new_tracker())
    patient, _ = split_cost(wrong_plan, total, tracker, month)
    bug_total += patient
    real_total += paid

people = len(trackers)
print(f"RAMQ-PUB claims: {len(claims):,} for {people:,} people")
print(f"Patients really paid      ${real_total:14,.2f}  (${real_total / people:,.2f} a person)")
print(f"Yearly-deductible version ${bug_total:14,.2f}  (${bug_total / people:,.2f} a person)")
print(f"The bug moves ${real_total - bug_total:,.2f} from patients to RAMQ "
      f"({100 * (real_total - bug_total) / real_total:.1f}% of what patients paid).")
```

```text
RAMQ-PUB claims: 310,339 for 19,585 people
Patients really paid      $  4,804,604.88  ($245.32 a person)
Yearly-deductible version $  3,042,146.18  ($155.33 a person)
The bug moves $1,762,458.70 from patients to RAMQ (36.7% of what patients paid).
```

Nothing crashes, and the totals look plausible. But a third of patients' payments move to RAMQ. In a budget impact analysis that error goes straight into the plan's predicted spending. The fix is the one-word `deductible_period="month"`, plus a test against the claims, like the one in `cost_sharing.py`.

**Try it (10 min).** Total the 2024 public drug claims by plan: claims, total cost, patient share and plan share. Which plan's patients pay the largest share?

<details><summary>Solution</summary>

```python
"""Day 1 exercise 1.5: who paid for 2024's public drug claims?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()
show(con, """
    SELECT plan_id, count(*) AS claims, round(sum(total_cost)) AS total,
           round(sum(patient_paid)) AS patient, round(sum(plan_paid)) AS plan,
           round(100 * sum(patient_paid) / sum(total_cost), 1) AS pct_patient
    FROM drug_claims GROUP BY 1 ORDER BY 1""")
```

```text
 plan_id  claims    total  patient    plan  pct_patient
  ODB-65  379464 12331906  3690254 8641652         29.9
 ODB-65L   75718  2470446   151436 2319010          6.1
  ODB-SA   26631   833844    53262  780582          6.4
   OHIP+    2315    70252        0   70252          0.0
RAMQ-PUB  310339 10069883  4804605 5265278         47.7
 RAMQ-SA   29020  1031798        0 1031798          0.0
```

RAMQ's public plan: patients pay 47.7% of the cost. Most claims are for cheap generics, where the monthly deductible takes most of the total. Ontario seniors pay 29.9%, mostly through the $6.11 co-payment on cheap drugs.

</details>

---

## 1.6 Mini-project: a year of Renavex for seven people (45 min)

Seven personas (`data/personas.csv`) each need twelve 30-day fills of Renavex in 2026, on the 10th of every month. Renavex is on Ontario's formulary from 1 October 2025 and on RAMQ's list from 4 February 2026. Before a drug is listed, the public plan pays nothing.

Your job: compute what each person and their plan pays in the year. For Daniel, who has no plan, also try the Trillium Drug Program. (Course version: a yearly deductible of 4% of his $41,000 income, then $2 a fill.)

```python
"""Day 1 mini-project: what does a year of Renavex cost seven people, and who pays?

Twelve 30-day fills in 2026, one on the 10th of each month. Renavex is on the
ODB formulary from 2025-10-01 and on RAMQ's list from 2026-02-04. Before a drug
is listed, the public plan pays nothing (course assumption: private plans cover
it from approval).
"""

import datetime as dt
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.costshare import Plan, load_plans, new_tracker, price_prescription, split_cost  # noqa: E402
from corridor.db import connect, show  # noqa: E402

con = connect()
plans = load_plans(con)
pharmacy = {p: (m, f) for p, m, f in con.sql("SELECT * FROM pharmacy_pricing").fetchall()}
unit = con.sql("SELECT unit_price FROM drugs WHERE product = 'Renavex 25'").fetchall()[0][0]
listed = {"ON": dt.date(2025, 10, 1), "QC": dt.date(2026, 2, 4)}
public = {p for p, v in con.sql("SELECT plan_id, public FROM drug_plans").fetchall() if v == 1}
fills = [dt.date(2026, m, 10) for m in range(1, 13)]


def year_of_renavex(plan, prov, is_public):
    total = price_prescription(unit, 30, *pharmacy[prov])[3]
    tracker, patient_sum, plan_sum, covered = new_tracker(), 0.0, 0.0, 0
    for d in fills:
        if is_public and d < listed[prov]:
            patient_sum += total          # not on the formulary yet: patient pays it all
            continue
        patient, payer = split_cost(plan, total, tracker, d.strftime("%Y-%m"))
        patient_sum, plan_sum, covered = patient_sum + patient, plan_sum + payer, covered + 1
    return covered, round(patient_sum, 2), round(plan_sum, 2)


rows = []
for name, prov, age, plan_id, low, income, note in con.sql("SELECT * FROM personas").fetchall():
    covered, patient, payer = year_of_renavex(plans[plan_id], prov, plan_id in public)
    rows.append((name, prov, age, plan_id, covered, patient, payer))
    if plan_id == "ON-NONE":
        # Trillium (course version): yearly deductible of 4% of household income, then $2 a fill
        trillium = Plan("TRILLIUM", deductible=round(0.04 * income, 2), deductible_period="year", copay_per_rx=2.0)
        covered, patient, payer = year_of_renavex(trillium, prov, True)
        rows.append((name + " (Trillium)", prov, age, "TRILLIUM", covered, patient, payer))

con.execute("CREATE TEMP TABLE result (persona VARCHAR, province VARCHAR, age INT, plan VARCHAR, "
            "fills_covered INT, patient_pays DOUBLE, plan_pays DOUBLE)")
con.executemany("INSERT INTO result VALUES (?, ?, ?, ?, ?, ?, ?)", rows)
print("--- One year of Renavex (12 fills, 2026)")
show(con, "SELECT *, round(patient_pays + plan_pays, 2) AS total FROM result")
```

```text
--- One year of Renavex (12 fills, 2026)
          persona province  age     plan  fills_covered  patient_pays  plan_pays   total
         Margaret       ON   72   ODB-65             12        173.32    1429.52 1602.84
           Joseph       ON   69  ODB-65L             12         24.00    1578.84 1602.84
            Priya       ON   52  ON-PRIV             12        320.52    1282.32 1602.84
           Daniel       ON   58  ON-NONE             12       1602.84       0.00 1602.84
Daniel (Trillium)       ON   58 TRILLIUM             12       1602.84       0.00 1602.84
           Sylvie       QC   74 RAMQ-PUB             11        769.16     817.96 1587.12
            Karim       QC   47  QC-PRIV             12        507.84    1079.28 1587.12
         Nathalie       QC   55 RAMQ-PUB             11        769.16     817.96 1587.12
```

What the table tells a health economist:

- **The same drug has seven different prices to patients**, from $24 (Joseph, low-income senior) to $1,602.84 (Daniel, uninsured).
- **Trillium does not help Daniel** on Renavex alone. His deductible ($1,640) is more than a year of the drug ($1,602.84).
- **Listing dates cost Quebecers money.** Sylvie's and Nathalie's January fill came before RAMQ's listing, so they paid the full $132.26.
- **The public payer's cost is not the list price.** ODB pays $1,429.52 for Margaret and $1,578.84 for Joseph. That difference matters when CDA-AMC's reference case counts only public payer costs.

**Try it (10 min).** Daniel's doctor adds semaglutide, one pen a month. Does Trillium help now?

<details><summary>Solution</summary>

```python
"""Day 1 exercise 1.6: Daniel also needs semaglutide. Does Trillium help now?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.costshare import Plan, new_tracker, price_prescription, split_cost  # noqa: E402
from corridor.db import connect  # noqa: E402

con = connect()
markup, fee = con.sql("SELECT markup_rate, dispensing_fee FROM pharmacy_pricing WHERE province = 'ON'").fetchall()[0]
price = dict(con.sql("SELECT product, unit_price FROM drugs").fetchall())
renavex = price_prescription(price["Renavex 25"], 30, markup, fee)[3]
sema = price_prescription(price["Semaglutide pen"], 1, markup, fee)[3]   # one pen = 4 weekly doses
total_year = 12 * (renavex + sema)
trillium = Plan("TRILLIUM", deductible=0.04 * 41000, deductible_period="year", copay_per_rx=2.0)
tracker, patient = new_tracker(), 0.0
for m in range(1, 13):
    for total in (renavex, sema):
        patient += split_cost(trillium, total, tracker, f"2026-{m:02d}")[0]
print(f"Renavex fill ${renavex:.2f}, semaglutide pen ${sema:.2f}")
print(f"A year of both: ${total_year:,.2f}")
print(f"Without Trillium Daniel pays ${total_year:,.2f}; with Trillium ${patient:,.2f} "
      f"(Trillium pays ${total_year - patient:,.2f})")
```

```text
Renavex fill $133.57, semaglutide pen $243.19
A year of both: $4,521.12
Without Trillium Daniel pays $4,521.12; with Trillium $1,670.61 (Trillium pays $2,850.51)
```

Yes. A year of both drugs costs $4,521.12, well above his $1,640 deductible. Trillium pays $2,850.51 and Daniel pays $1,670.61.

</details>

---

## 1.7 Save your work with Git (15 min)

The generated CSVs are large and can be rebuilt from `make_data.py`, so `.gitignore` keeps them out of Git:

```text
.venv/
__pycache__/
.pytest_cache/
*.duckdb
*.duckdb.wal
# generated data: rebuild with python data/make_data.py
data/*.csv
data/truth/
```

Run the tests, then commit:

```text
python -m pytest -q
git init
git add .
git commit -m "Day 1: corridor.db, cost sharing, Renavex timeline"
```

Push to a new private GitHub repository (in VS Code: *Source Control → Publish Branch*).

### Day 1 checklist

- [ ] I can explain why physician and hospital records cover everyone but provincial drug claims do not
- [ ] I can name the public drug programs in Ontario (ODB, OHIP+, Trillium) and Quebec (RAMQ public plan, mandatory group plans)
- [ ] I can list the steps from Health Canada approval to a provincial listing, and say what CDA-AMC, INESSS and pCPA each do
- [ ] `corridor/db.py` opens every table, and `split_cost()` reproduces all 2024 claims
- [ ] I computed a year of Renavex for seven people and can explain why the amounts differ

## Bloc français (30 min)

**Thème : l'assurance médicaments.** Read the text aloud once, then do the exercises.

> Au Québec, l'assurance médicaments est obligatoire. Une personne qui a accès à un régime d'assurance collective, par son emploi ou celui de son conjoint, doit y adhérer. Les autres s'inscrivent au régime public, administré par la RAMQ. À la pharmacie, la personne assurée paie une franchise mensuelle, puis une coassurance, jusqu'à une contribution maximale. Un nouveau médicament n'est remboursé qu'après son inscription à la Liste des médicaments, sur recommandation de l'INESSS. Certains médicaments d'exception ne sont remboursés que si le patient répond à des critères précis.

| Français | English |
|---|---|
| l'assurance médicaments | prescription drug insurance |
| le régime public / l'assurance collective | the public plan / group insurance |
| adhérer à un régime | to join a plan |
| la franchise | the deductible |
| la coassurance | coinsurance |
| la contribution maximale | the maximum (out-of-pocket) contribution |
| l'ordonnance | the prescription |
| les honoraires du pharmacien | the pharmacist's (dispensing) fee |
| l'inscription à la Liste des médicaments | listing on the List of Medications |
| un médicament d'exception | an exception drug |
| un avis de l'INESSS | an INESSS recommendation |
| le remboursement | reimbursement |

**Exercices**

1. Translate into French: "Ontario seniors pay a yearly deductible, then a co-payment for each prescription."
2. Translate into English: « Le régime public ne rembourse rien avant l'inscription du médicament. »
3. Write three French sentences about Sylvie's year of Renavex (1.6): her plan, what she pays in January, and what she pays afterwards.

<details><summary>Réponses</summary>

1. *Les personnes âgées de l'Ontario paient une franchise annuelle, puis une quote-part (un copaiement) pour chaque ordonnance.*
2. "The public plan reimburses nothing before the drug is listed."
3. Example: *Sylvie est assurée par le régime public de la RAMQ. En janvier, le Renavex n'est pas encore inscrit à la Liste des médicaments : elle paie donc le prix complet, 132,26 $. À partir de février, elle paie la franchise mensuelle et la coassurance, soit 57,90 $ par mois.*

Note the French number format: a comma for decimals and the dollar sign after the amount (132,26 $).

</details>

---

# DAY 2 — Health Data in the Corridor: Who Holds What, and What It Can't See

Day 1 showed that payment leaves records behind. Today is about those records: who holds them in Ontario and Quebec, how researchers get access, and what privacy rules apply to anything you take out. Most of all, it is about what each source *cannot* see. You will profile the Corridor Health registry and measure person-time. You will find a gap in drug data that would wreck a naive analysis. Then you will make a table safe to release.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 2.1 Who holds which data |
| 0:40 – 1:20 | 2.2 Access, privacy and identifiers |
| 1:20 – 1:35 | Break |
| 1:35 – 2:20 | 2.3 Profile the registry: people and person-time |
| 2:20 – 3:00 | 2.4 What drug claims cannot see |
| 3:00 – 3:15 | Break |
| 3:15 – 3:35 | 2.5 Counting claims instead of people |
| 3:35 – 4:30 | 2.6 Mini-project: could someone be recognized? |
| 4:30 – 5:00 | 2.7 Write a data request |
| 5:00 – 5:30 | Bloc français |

---

## 2.1 Who holds which data (40 min)

| Holder | What it holds | Typical use |
|---|---|---|
| **ICES** (Ontario) | Ontario's health administrative data, linked person by person with an encrypted key: the registry (RPDB), OHIP physician claims, hospital (DAD) and emergency (NACRS) records from CIHI, ODB drug claims, and many registries and surveys | Most Ontario population studies and HEOR real-world evidence |
| **CIHI** (national) | Hospital discharges (DAD; Quebec's are in the Hospital Morbidity Database), emergency visits (NACRS), public drug plan claims (NPDUIS), physician payments, health spending | Cross-province comparisons, hospital costing (Day 3), health system indicators |
| **RAMQ** (Quebec) | Registry of insured persons, physician claims, public drug plan claims | Quebec claims studies |
| **MSSS** (Quebec) | Hospital discharges in **MED-ÉCHO**, Quebec's own system (not DAD) | Quebec hospital studies |
| **ISQ** (Quebec) | Statistics, and support for research access to linked Quebec data | Linked Quebec studies |
| **Statistics Canada** | Surveys such as the Canadian Community Health Survey (CCHS), accessed through Research Data Centres | Health-related quality of life, risk factors, self-reported conditions (Day 16) |
| **HDRN Canada** | A network that coordinates access requests across provinces | Multi-province studies |

Two warnings. First, the provinces' files do not share a format: Quebec's hospital data come from MED-ÉCHO, not DAD, and RAMQ's claims layouts differ from OHIP's. Corridor Health uses one harmonized format for both provinces. That keeps the lessons simple, but in real work, harmonizing the files is part of the job. Second, these are administrative data. They were collected to pay providers and manage hospitals, not for research. Every variable records what someone was paid for or reported, not necessarily what happened to the patient.

> **Why it matters at work:** the first page of every real-world evidence protocol lists its data sources and their known gaps. Reviewers at CDA-AMC and INESSS check that page first.
>
> **Where you'll meet this:** RWE protocols (Module 3) · CDA-AMC's real-world evidence guidance · ICES project descriptions · HDRN multi-province requests

---

## 2.2 Access, privacy and identifiers (40 min)

**Ontario.** The *Personal Health Information Protection Act* (PHIPA) governs health information. ICES is a *prescribed entity* under PHIPA, which allows it to receive and link personal health information for analysis without individual consent, under strict rules. Analysts work with coded data inside ICES's secure environment, and only results that pass a privacy review leave it.

**Quebec.** Most of the *Act respecting health and social services information* came into force on 1 July 2024. It sets one framework for health information across the Quebec system, including how researchers can be authorized to access it. It also lets people restrict access to their information, including by researchers.

**Kinds of identifiers.**

| Kind | Examples | Rule |
|---|---|---|
| Direct identifiers | Name, health card number, address | Removed before analysis; replaced by an encrypted key |
| Quasi-identifiers | Birth date, sex, postal code, dates of events, rare diagnoses | Kept only as needed; coarsened when possible (birth year, age group, region) |
| Linkage keys | ICES's encrypted health card number; `person_id` in this course | Used to join tables, never released |

**Small cells.** A table that shows "2 deaths among women aged 18–44 in the North region" can identify someone. Many Canadian data holders, ICES among them, do not allow counts from 1 to 5 to leave the secure environment. Some holders have stricter rules, so check the agreement for each project.

**Minimum necessary.** Ask only for the variables and years your question needs. Every extra variable adds privacy risk and slows the approval.

**Try it (5 min).** Which of these columns in `persons.csv` are quasi-identifiers? `person_id`, `province`, `region`, `sex`, `birth_date`, `income_quintile`, `rural`, `registry_start`, `death_date`.

<details><summary>Solution</summary>

All of them except `person_id`, which is a linkage key. The riskiest are `birth_date` and `death_date`: exact dates are close to unique (you will measure this in 2.6). `registry_start` can reveal a recent move to the province.

</details>

---

## 2.3 Profile the registry: people and person-time (45 min)

The registry tells you who could have generated records, and when. Corridor Health follows people from `registry_start` (1 January 2019, or their arrival in the province) until death. For 2024, each person contributes **person-time** from their later of `registry_start` and 1 January to their earlier of death and 31 December:

$$
\text{person-years}_i = \frac{\min(\text{death}_i,\ \text{Dec 31}) - \max(\text{start}_i,\ \text{Jan 1}) + 1}{365.25}
$$

Rates use person-time in the denominator, because someone who arrived in November could not have had a hospital stay in March.

```python
"""Day 2.3: profile the registry - who is in it, and for how long in 2024?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()
con.execute("""
    CREATE TEMP VIEW observed_2024 AS
    SELECT p.*,
           greatest(registry_start, DATE '2024-01-01')                       AS obs_start,
           least(coalesce(death_date, DATE '2024-12-31'), DATE '2024-12-31') AS obs_end
    FROM persons p
    WHERE registry_start <= DATE '2024-12-31'
      AND (death_date IS NULL OR death_date >= DATE '2024-01-01')""")

print("--- Who is in the registry")
show(con, """
    SELECT province,
           count(*)                                              AS people,
           round(100 * avg((sex = 'F')::INT), 1)                 AS pct_female,
           round(100 * avg(rural), 1)                            AS pct_rural,
           count_if(registry_start > DATE '2019-01-01')          AS joined_after_2019,
           count_if(registry_start > DATE '2024-01-01')          AS joined_in_2024
    FROM persons GROUP BY 1 ORDER BY 1""")

print("\n--- Age groups on 1 January 2024 (people)")
show(con, """
    PIVOT (SELECT province,
                  CASE WHEN a < 45 THEN '18-44' WHEN a < 65 THEN '45-64'
                       WHEN a < 80 THEN '65-79' ELSE '80+' END AS age_group
           FROM (SELECT province, age_on(birth_date, DATE '2024-01-01') AS a FROM persons))
    ON age_group USING count(*) GROUP BY province ORDER BY province""")

print("\n--- Person-time in 2024 and the crude death rate")
show(con, """
    SELECT province,
           count(*)                                                        AS people_observed,
           round(sum(date_diff('day', obs_start, obs_end) + 1) / 365.25)::BIGINT AS person_years,
           count(death_date)                                               AS deaths,
           round(1000 * count(death_date)
                 / (sum(date_diff('day', obs_start, obs_end) + 1) / 365.25), 2) AS deaths_per_1000_py
    FROM observed_2024 GROUP BY 1 ORDER BY 1""")

print("\n--- Deaths per 1,000 person-years by age group")
show(con, """
    PIVOT (SELECT province, age_group,
                  round(1000 * count(death_date) / (sum(days) / 365.25), 1) AS rate
           FROM (SELECT province, death_date,
                        CASE WHEN a < 45 THEN '18-44' WHEN a < 65 THEN '45-64'
                             WHEN a < 80 THEN '65-79' ELSE '80+' END AS age_group,
                        date_diff('day', obs_start, obs_end) + 1 AS days
                 FROM (SELECT *, age_on(birth_date, DATE '2024-01-01') AS a FROM observed_2024))
           GROUP BY ALL)
    ON age_group USING first(rate) GROUP BY province ORDER BY province""")
```

```text
--- Who is in the registry
province  people  pct_female  pct_rural  joined_after_2019  joined_in_2024
      ON  155122        51.0       11.6              19451             844
      QC   94878        50.7       20.0              12165             546

--- Age groups on 1 January 2024 (people)
province  18-44  45-64  65-79  80+
      ON  67566  49675  28505 9376
      QC  41447  30282  17372 5777

--- Person-time in 2024 and the crude death rate
province  people_observed  person_years  deaths  deaths_per_1000_py
      ON           155122        154461    1529                9.90
      QC            94878         94450     950               10.06

--- Deaths per 1,000 person-years by age group
province  18-44  45-64  65-79  80+
      ON    0.5    4.3     19 82.5
      QC    0.4    4.0     20 83.9
```

The two provinces have similar age structures and death rates. 2024's crude death rate is about 10 per 1,000 person-years, rising from under 1 at ages 18–44 to more than 80 at ages 80+. When you compare provinces later in the course, differences in rates will come from the data, not the population.

**Try it (10 min).** Compute person-years, deaths and the death rate per 1,000 person-years for each region, sorted from highest rate to lowest.

<details><summary>Solution</summary>

```python
"""Day 2 exercise 2.3: person-years and deaths per 1,000 by region."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()
show(con, """
    WITH obs AS (
        SELECT region, death_date,
               date_diff('day', greatest(registry_start, DATE '2024-01-01'),
                         least(coalesce(death_date, DATE '2024-12-31'), DATE '2024-12-31')) + 1 AS days
        FROM persons
        WHERE registry_start <= DATE '2024-12-31'
          AND (death_date IS NULL OR death_date >= DATE '2024-01-01'))
    SELECT o.region, r.name, round(sum(days) / 365.25)::BIGINT AS person_years, count(death_date) AS deaths,
           round(1000 * count(death_date) / (sum(days) / 365.25), 2) AS per_1000_py
    FROM obs o JOIN regions r USING (region)
    GROUP BY ALL ORDER BY per_1000_py DESC""")
```

```text
region                name  person_years  deaths  per_1000_py
 QC-07           Outaouais          4714      57        12.09
 QC-13               Laval          4720      53        11.23
 QC-03  Capitale-Nationale          8448      94        11.13
ON-NTH               North          7797      84        10.77
ON-WST                West         27582     296        10.73
QC-OTH       Other regions         36801     372        10.11
ON-CEN             Central         46304     450         9.72
 QC-16          Montérégie         16961     164         9.67
ON-TOR             Toronto         32569     313         9.61
ON-EST East (incl. Ottawa)         40209     386         9.60
 QC-06            Montréal         22806     210         9.21
```

The rates differ more by region than by province, and the smallest regions (Outaouais, Laval) have the widest swings. With about 55 deaths, one region's rate can move by a point from chance alone. Always report counts next to rates.

</details>

---

## 2.4 What drug claims cannot see (40 min)

Physician claims cover everyone, because the province pays every doctor. Drug claims in provincial data cover only people on a public plan. The next script counts, per 1,000 adults, people with a diabetes visit (ICD-9 code 250) and people with a metformin claim, by province and age group:

```python
"""Day 2.4: what each data source can and cannot see.

Physician claims cover everyone (medically necessary physician care is insured).
Public drug claims cover only people while they are on a public drug plan.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()
con.execute("""
    CREATE TEMP VIEW people AS
    SELECT person_id, province,
           CASE WHEN age_on(birth_date, DATE '2024-07-01') < 45 THEN '18-44'
                WHEN age_on(birth_date, DATE '2024-07-01') < 65 THEN '45-64'
                ELSE '65+' END AS age_group
    FROM persons
    WHERE registry_start <= DATE '2024-07-01'
      AND (death_date IS NULL OR death_date >= DATE '2024-07-01')""")
con.execute("""
    CREATE TEMP VIEW flags AS
    SELECT p.*,
           person_id IN (SELECT person_id FROM physician_claims WHERE dx_code = '250')  AS diabetes_visit,
           person_id IN (SELECT r.person_id FROM drug_claims r JOIN drugs d USING (din)
                         WHERE d.ingredient = 'metformin')                               AS metformin_claim,
           person_id IN (SELECT person_id FROM drug_plan_eligibility
                         WHERE start_date <= DATE '2024-07-01'
                           AND (end_date IS NULL OR end_date >= DATE '2024-07-01'))      AS public_plan
    FROM people p""")

print("--- Per 1,000 adults alive on 1 July 2024")
show(con, """
    SELECT province, age_group, count(*) AS people,
           round(1000 * avg(diabetes_visit::INT), 1)   AS with_diabetes_visit,
           round(1000 * avg(metformin_claim::INT), 1)  AS with_metformin_claim,
           round(100 * avg(public_plan::INT), 1)       AS pct_public_plan
    FROM flags GROUP BY ALL ORDER BY 1, 2""")

print("\n--- Among people with a diabetes visit: how many have a metformin claim we can see?")
show(con, """
    SELECT province, age_group,
           count(*)                                               AS diabetes_visit_people,
           round(100 * avg(metformin_claim::INT), 1)              AS pct_metformin_visible,
           round(100 * avg(metformin_claim::INT) FILTER (public_plan), 1) AS pct_if_public_plan
    FROM flags WHERE diabetes_visit GROUP BY ALL ORDER BY 1, 2""")
```

```text
--- Per 1,000 adults alive on 1 July 2024
province age_group  people  with_diabetes_visit  with_metformin_claim  pct_public_plan
      ON     18-44   66287                 32.0                   3.6             12.8
      ON     45-64   49545                101.8                  10.2              7.3
      ON       65+   38525                255.0                 223.2            100.0
      QC     18-44   40648                 32.5                  11.9             39.0
      QC     45-64   30243                 99.6                  38.0             38.7
      QC       65+   23517                257.3                 209.7             93.7

--- Among people with a diabetes visit: how many have a metformin claim we can see?
province age_group  diabetes_visit_people  pct_metformin_visible  pct_if_public_plan
      ON     18-44                   2118                   11.0                88.0
      ON     45-64                   5043                    9.5                85.5
      ON       65+                   9824                   84.6                84.6
      QC     18-44                   1323                   35.1                84.9
      QC     45-64                   3011                   37.0                86.1
      QC       65+                   6051                   78.7                83.6
```

Read the first table across. Diabetes visits look almost identical in the two provinces. Metformin claims do not: in Ontario at ages 45–64 only 10.2 per 1,000 adults have one, against 38.0 in Quebec. A naive analyst would conclude that Quebec treats middle-aged diabetes four times as often. The real reason is in the last column: 7.3% of these Ontarians have a public drug plan, against 38.7% in Quebec.

The second table says the same thing from the patient side. Among Ontarians with a diabetes visit aged 45–64, only 9.5% have a visible metformin claim. Among those with a public plan, 85.5% do, which is as high as in Quebec. The drug data are complete *for the people they cover*.

The lesson for the rest of the course: **a drug-based study in Ontario is a study of seniors and people on social assistance**, unless you restrict it to the covered population and say so. This is why so many Ontario drug studies start at age 66. That gives everyone at least a year of ODB history before the study starts (Day 5).

> **Why it matters at work:** an RWE study of Renavex in Ontario under 65 would be biased toward low-income patients without saying so. CDA-AMC reviewers look for this.
>
> **Where you'll meet this:** "age 66+" cohort restrictions in ICES drug studies · generalizability sections · choosing between Ontario and Quebec data for a question

---

## 2.5 Counting claims instead of people (20 min)

**Bug of the day.** A quick "diabetes prevalence" from physician claims:

```python
"""Day 2 bug of the day: counting claims instead of people."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect  # noqa: E402

con = connect()
adults = con.sql("SELECT count(*) FROM persons").fetchall()[0][0]

# the bug: one row per claim, so a person with eight diabetes visits counts eight times
claims = con.sql("SELECT count(*) FROM physician_claims WHERE dx_code = '250'").fetchall()[0][0]
# the fix: one row per person
people = con.sql("SELECT count(DISTINCT person_id) FROM physician_claims WHERE dx_code = '250'").fetchall()[0][0]

print(f"Adults in the registry:               {adults:>9,}")
print(f"Diabetes claims (dx 250):             {claims:>9,}  -> 'prevalence' {100 * claims / adults:5.1f}%")
print(f"People with at least one such claim:  {people:>9,}  -> {100 * people / adults:5.1f}%")
print(f"Claims per person: {claims / people:.2f}")
```

```text
Adults in the registry:                 250,000
Diabetes claims (dx 250):               101,218  -> 'prevalence'  40.5%
People with at least one such claim:     27,648  ->  11.1%
Claims per person: 3.66
```

Counting rows gives 40.5%. Counting people gives 11.1%. People with diabetes see their doctor for it 3.66 times a year on average, so every row-based count overstates prevalence about four-fold. The rule: **decide the unit of your answer first** (people, stays, claims, or dollars), and make sure `count(*)` counts that unit. Even 11.1% is not prevalence yet. One claim with code 250 can be a rule-out visit, which is why Day 5 uses validated case definitions.

---

## 2.6 Mini-project: could someone be recognized? (55 min)

**Part A.** For different combinations of quasi-identifiers, what share of people are *unique*, the only person with that combination? **Part B.** Build a table of 2024 deaths by region and age group, then make it safe to release: hide counts from 1 to 5, and hide one more cell in any row where a single hidden cell could be recovered from the row total.

```python
"""Day 2: small-cell suppression for tables that leave the secure environment.

Many Canadian data holders (ICES among them) do not allow counts of 1 to 5 to be
released, because a small count can identify a person. Zero is usually allowed.
"""

import pandas as pd

SMALL = 6  # counts 1..SMALL-1 are suppressed


def suppress(table, small=SMALL, secondary=True):
    """Return a copy of a wide count table (rows x columns) with small cells hidden.

    Primary suppression hides counts 1..small-1. If a row then has exactly one
    hidden cell, the row total would give it away, so (secondary=True) the
    smallest other non-zero cell in that row is hidden too.
    """
    counts = table.copy()
    hide = (counts > 0) & (counts < small)
    if secondary:
        for idx in counts.index:
            row = hide.loc[idx]
            if row.sum() == 1:
                others = counts.loc[idx][(~row) & (counts.loc[idx] > 0)]
                if len(others):
                    hide.loc[idx, others.idxmin()] = True
    out = counts.astype(object)
    out[hide] = f"<{small}"
    return out, int(hide.values.sum())


def uniqueness(df, columns):
    """Share of people who are the only person with their combination of `columns`."""
    sizes = df.groupby(columns, dropna=False).size()
    return float((sizes == 1).sum() / len(df)), int(sizes.size)


__all__ = ["SMALL", "suppress", "uniqueness", "pd"]
```

```python
"""Day 2 mini-project: could someone be recognized from what we release?

Part A: how many people are unique on a few everyday facts (quasi-identifiers)?
Part B: suppress small cells in a table of 2024 deaths before it leaves the
secure environment.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect  # noqa: E402
from corridor.privacy import suppress, uniqueness  # noqa: E402

con = connect()
df = con.sql("""SELECT province, region, sex, birth_date, year(birth_date) AS birth_year,
                       (2024 - year(birth_date)) // 5 * 5 AS age_5yr, rural, income_quintile, death_date
                FROM persons""").df()

print("--- A. Share of people who are unique on each combination")
combos = [
    ["birth_date", "sex", "region"],
    ["birth_date", "sex", "province"],
    ["birth_year", "sex", "region", "rural", "income_quintile"],
    ["birth_year", "sex", "region"],
    ["age_5yr", "sex", "region"],
    ["birth_date", "sex", "region", "death_date"],
]
for cols in combos:
    share, groups = uniqueness(df, cols)
    print(f"{' + '.join(cols):<52}{groups:>8,} groups  {100 * share:5.1f}% unique")

dead = df[df.death_date.notna()].copy()
share, _ = uniqueness(dead, ["birth_year", "sex", "region"])
print(f"\nAmong the {len(dead):,} people who died in 2024, "
      f"{100 * share:.1f}% are unique on birth year + sex + region.")

print("\n--- B. Deaths in 2024 by region and age group, before and after suppression")
dead["age_group"] = (2024 - dead.birth_year).map(
    lambda a: "18-44" if a < 45 else "45-64" if a < 65 else "65-79" if a < 80 else "80+")
table = dead.pivot_table(index="region", columns="age_group", values="sex", aggfunc="count", fill_value=0)
table["total"] = table.sum(axis=1)
print(table.to_string())
safe, hidden = suppress(table.drop(columns="total"))
safe["total"] = table["total"]
print()
print(safe.to_string())
print(f"\n{hidden} cells hidden.")
```

```text
--- A. Share of people who are unique on each combination
birth_date + sex + region                            186,168 groups   54.6% unique
birth_date + sex + province                           92,419 groups   10.3% unique
birth_year + sex + region + rural + income_quintile   14,207 groups    0.5% unique
birth_year + sex + region                              1,800 groups    0.0% unique
age_5yr + sex + region                                   395 groups    0.0% unique
birth_date + sex + region + death_date               186,852 groups   55.1% unique

Among the 2,479 people who died in 2024, 12.5% are unique on birth year + sex + region.

--- B. Deaths in 2024 by region and age group, before and after suppression
age_group  18-44  45-64  65-79  80+  total
region                                    
ON-CEN         8     58    157  227    450
ON-EST        11     57    116  202    386
ON-NTH         3      6     33   42     84
ON-TOR         4     42    102  165    313
ON-WST         6     35     96  159    296
QC-03          0     16     30   48     94
QC-06          3     20     82  105    210
QC-07          1      8     16   32     57
QC-13          1      6     19   27     53
QC-16          6     22     52   84    164
QC-OTH         5     32    135  200    372

age_group 18-44 45-64 65-79  80+  total
region                                 
ON-CEN        8    58   157  227    450
ON-EST       11    57   116  202    386
ON-NTH       <6    <6    33   42     84
ON-TOR       <6    <6   102  165    313
ON-WST        6    35    96  159    296
QC-03         0    16    30   48     94
QC-06        <6    <6    82  105    210
QC-07        <6    <6    16   32     57
QC-13        <6    <6    19   27     53
QC-16         6    22    52   84    164
QC-OTH       <6    <6   135  200    372

12 cells hidden.
```

What to take from it:

- **Exact birth dates are nearly unique.** Birth date + sex + region singles out 54.6% of people. Birth *year* + sex + region singles out almost no one, until you look at a small group: 12.5% of the people who died in 2024 are unique even on birth year + sex + region. Small groups break coarse identifiers.
- **Secondary suppression matters.** In the ON-TOR row, hiding only the 4 would let anyone recover it from the total (313). So the 42 is hidden too. Without that step, the table would still leak.
- **Zero is shown.** QC-03 had no deaths at 18–44, and zeros are usually allowed.

**Try it (10 min).** Some agreements use a stricter threshold, such as hiding counts under 11. Apply that to the same table (without the total column). How many of the 44 cells survive?

<details><summary>Solution</summary>

```python
"""Day 2 exercise 2.6: the same death table with a stricter threshold (counts under 11 hidden)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect  # noqa: E402
from corridor.privacy import suppress  # noqa: E402

con = connect()
dead = con.sql("""SELECT region,
                         CASE WHEN 2024 - year(birth_date) < 45 THEN '18-44'
                              WHEN 2024 - year(birth_date) < 65 THEN '45-64'
                              WHEN 2024 - year(birth_date) < 80 THEN '65-79' ELSE '80+' END AS age_group
                  FROM persons WHERE death_date IS NOT NULL""").df()
table = dead.pivot_table(index="region", columns="age_group", aggfunc="size", fill_value=0)
for small in (6, 11):
    safe, hidden = suppress(table, small=small)
    print(f"threshold <{small}: {hidden} of {table.size} cells hidden")
safe, _ = suppress(table, small=11)
print(safe.to_string())
```

```text
threshold <6: 12 of 44 cells hidden
threshold <11: 18 of 44 cells hidden
age_group 18-44 45-64 65-79  80+
region                          
ON-CEN      <11   <11   157  227
ON-EST       11    57   116  202
ON-NTH      <11   <11    33   42
ON-TOR      <11   <11   102  165
ON-WST      <11   <11    96  159
QC-03         0    16    30   48
QC-06       <11   <11    82  105
QC-07       <11   <11    16   32
QC-13       <11   <11    19   27
QC-16       <11   <11    52   84
QC-OTH      <11   <11   135  200
```

At under 11, 18 of 44 cells are hidden, and the youngest age group is almost entirely gone. The fix is usually to merge categories (18–64 instead of 18–44 and 45–64) rather than to publish a table full of hidden cells.

</details>

---

## 2.7 Write a data request (30 min)

Data holders approve projects, not curiosity. Write a half-page request for a future study: *"Kidney outcomes and costs in adults with type 2 diabetes and chronic kidney disease in Ontario and Quebec, 2019–2025, before and after Renavex was listed."* Use these headings:

1. **Question** (one sentence)
2. **Population** (who, which years, which provinces)
3. **Data sources and variables**: name each table and justify every variable you ask for
4. **What you will not request, and why**
5. **Outputs**: what leaves the secure environment, and the small-cell rule you will apply

<details><summary>Example answer (shortened)</summary>

**Question.** Did Renavex's listing change the rate of kidney failure and the costs of care for adults with type 2 diabetes and CKD?
**Population.** Adults 18+ with diabetes and CKD by validated algorithms, Ontario and Quebec, 2019–2025.
**Sources and variables.** Registry: encrypted ID, birth year and month (for age and the age-65 drug-plan rule), sex, region, income quintile, rurality, death date. Physician claims: date, diagnosis code, fee code, specialty, amount (case definitions, visits, costs). Hospital abstracts: dates, diagnoses, interventions, CMG, RIW (outcomes, costs). Public drug claims: date, DIN, quantity, days' supply, plan paid (exposure, drug costs). Drug plan eligibility dates (to know when drug data can be seen).
**Not requested.** Names, health card numbers, postal codes (region and rurality are enough), exact birth day (month is enough for the age-65 rule), and drug claims for unrelated conditions.
**Outputs.** Aggregate tables and model estimates only. No cell from 1 to 5, with secondary suppression. Age groups merged where needed.

</details>

### Day 2 checklist

- [ ] I can say who holds Ontario and Quebec health data, and name one way the two provinces' files differ
- [ ] I can explain PHIPA and prescribed entities, Quebec's 2024 health information act, and the small-cell rule
- [ ] I computed person-time and death rates from the registry
- [ ] I can explain why Ontario drug studies often start at age 66
- [ ] I know which unit `count(*)` counts in every query I write
- [ ] `suppress()` hides small cells, with secondary suppression, and I wrote a data request

## Bloc français (30 min)

**Thème : les données et la vie privée.**

> Les données administratives de santé sont recueillies pour payer les soins, pas pour la recherche. Pour réaliser une étude, le chercheur présente une demande d'accès qui précise sa question, la population visée et les variables nécessaires. Les identifiants directs, comme le nom ou le numéro d'assurance maladie, sont retirés et remplacés par une clé chiffrée qui permet de jumeler les fichiers. Avant de sortir un tableau de l'environnement sécurisé, on masque les cellules de faible effectif. Enfin, les taux sont calculés en personnes-années, car chaque personne n'est pas suivie pendant toute l'année.

| Français | English |
|---|---|
| les données administratives | administrative data |
| les renseignements de santé | health information |
| une demande d'accès | an access request |
| un chercheur, une chercheuse | a researcher |
| le numéro d'assurance maladie | the health insurance (card) number |
| une clé chiffrée | an encrypted key |
| jumeler (apparier) des fichiers | to link files |
| une cellule de faible effectif | a small cell |
| masquer | to suppress (hide) |
| les personnes-années | person-years |
| le taux de mortalité | the death rate |
| le dénominateur | the denominator |

**Exercices**

1. Translate: "Drug claims only cover people who have a public plan."
2. Translate: « On masque toute cellule de un à cinq. »
3. In three French sentences, explain to a colleague why the Ontario metformin rate at ages 45–64 is so low (2.4).

<details><summary>Réponses</summary>

1. *Les demandes de remboursement de médicaments (les réclamations) ne couvrent que les personnes inscrites à un régime public.*
2. "Any cell from one to five is suppressed."
3. Example: *En Ontario, la plupart des adultes de 45 à 64 ans ont une assurance privée. Leurs médicaments n'apparaissent donc pas dans les données du Programme de médicaments de l'Ontario. Le taux est faible parce que les données ne voient pas ces personnes, pas parce qu'elles ne sont pas traitées.*

</details>

---

# DAY 3 — The Codes: Diagnoses, Interventions, Drugs, Fees and Case Mix

Administrative data speak in codes. A hospital stay is a diagnosis code, an intervention code, a case-mix group and a resource weight. A doctor's visit is a fee code and a three-digit diagnosis. A prescription is a DIN. Today you learn to read each system, connect codes across systems, and turn a resource weight into dollars. You also meet two bugs that have quietly ruined real studies. The day ends with a code list, the first building block of the case definitions on Day 5.

| Time | Block |
|---|---|
| 0:00 – 0:45 | 3.1 Diagnoses and interventions in hospital abstracts |
| 0:45 – 1:25 | 3.2 Physician claims: diagnosis and fee codes |
| 1:25 – 1:40 | Break |
| 1:40 – 2:25 | 3.3 Drugs: DIN and ATC |
| 2:25 – 3:05 | 3.4 What does a hospital stay cost? |
| 3:05 – 3:20 | Break |
| 3:20 – 3:45 | 3.5 Two code bugs |
| 3:45 – 4:45 | 3.6 Mini-project: one code list, three sources |
| 4:45 – 5:00 | 3.7 Save your work |
| 5:00 – 5:30 | Bloc français |

**The systems at a glance**

| System | Where | What it codes | Shape in this course |
|---|---|---|---|
| ICD-10-CA | Hospital and ED abstracts | Diagnoses | Letter + digits, no dot: `E112`, `N184` |
| ICD-9 (3-digit) | Physician claims, Ontario and Quebec | The visit's main diagnosis | Three digits as text: `250`, `585` |
| CCI | Hospital abstracts | Interventions | `1.PZ.21.^^` (section.group.intervention.qualifiers) |
| Fee codes | Physician claims | What the doctor was paid for | OHIP `A007`, `K030`; course codes `CH…`, `Q…` |
| DIN | Drug claims | One specific product | 8 digits as text: `09900066` |
| ATC | Drug lookup | Groups of drugs | `A10BK03` (5 levels) |
| CMG and RIW | Hospital abstracts | Groups of similar stays, and their expected resource use | `CH01`, RIW `1.4554` |

ICD-10-CA is Canada's version of the WHO's ICD-10, maintained by CIHI. It extends some WHO codes with extra characters (diabetes is an example). This course uses WHO-level codes to keep the tables short. For real studies, take code lists from CIHI's classification and from published, validated algorithms.

---

## 3.1 Diagnoses and interventions in hospital abstracts (45 min)

Each hospital abstract has one **most responsible diagnosis** (MRDx): the condition that accounted for most of the stay. It then lists other diagnoses. In real DAD data each of these has a *diagnosis type* (for example, a comorbidity present before admission, or one that arose after admission). Corridor Health keeps only their position: `dx2` to `dx4`.

```python
"""Day 3.1: ICD-10 codes in hospital discharge abstracts."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()

print("--- Ten most common most-responsible diagnoses (MRDx)")
show(con, """
    SELECT h.mrdx, i.description, count(*) AS stays
    FROM hospital_discharges h LEFT JOIN icd10 i ON i.code = h.mrdx
    GROUP BY ALL ORDER BY stays DESC, h.mrdx LIMIT 10""")

print("\n--- Stays by ICD-10 chapter (first letter of the MRDx)")
show(con, """
    SELECT left(mrdx, 1) AS chapter, c.name, count(*) AS stays
    FROM hospital_discharges h LEFT JOIN icd10_chapters c ON c.chapter = left(h.mrdx, 1)
    GROUP BY ALL ORDER BY stays DESC""")

print("\n--- Diabetes in hospital: main reason or one of the other diagnoses?")
show(con, """
    SELECT count(*)                                                        AS all_stays,
           count_if(mrdx LIKE 'E11%')                                      AS mrdx_type2_diabetes,
           count_if(mrdx LIKE 'E11%' OR dx2 LIKE 'E11%' OR dx3 LIKE 'E11%' OR dx4 LIKE 'E11%')
                                                                           AS any_type2_diabetes,
           count(DISTINCT person_id) FILTER (mrdx LIKE 'E11%')             AS people_mrdx,
           count(DISTINCT person_id) FILTER (mrdx LIKE 'E11%' OR dx2 LIKE 'E11%'
                                            OR dx3 LIKE 'E11%' OR dx4 LIKE 'E11%') AS people_any
    FROM hospital_discharges""")

print("\n--- Same question with an unpivoted (long) diagnosis table")
show(con, """
    WITH dx AS (
        UNPIVOT (SELECT abstract_id, person_id, mrdx, dx2, dx3, dx4 FROM hospital_discharges)
        ON mrdx, dx2, dx3, dx4 INTO NAME position VALUE code)
    SELECT position, count(*) AS rows, count_if(code LIKE 'E11%') AS type2_diabetes,
           count_if(code LIKE 'N18%') AS ckd
    FROM dx GROUP BY 1 ORDER BY 1""")

print("\n--- Interventions (CCI-style course codes) and their section")
show(con, """
    SELECT h.main_intervention, c.description, s.name AS section, count(*) AS stays
    FROM hospital_discharges h
    JOIN cci c ON c.code = h.main_intervention
    JOIN cci_sections s ON s.section = c.section
    GROUP BY ALL ORDER BY stays DESC""")
```

```text
--- Ten most common most-responsible diagnoses (MRDx)
mrdx                                                   description  stays
J189                                        Pneumonia, unspecified   5781
R074                                       Chest pain, unspecified   4360
N390                   Urinary tract infection, site not specified   3834
I500                                      Congestive heart failure   2453
A419                                           Sepsis, unspecified   2290
S720                                     Fracture of neck of femur   2067
K358                     Acute appendicitis, other and unspecified   1570
J441 Chronic obstructive pulmonary disease with acute exacerbation   1082
I639                              Cerebral infarction, unspecified   1078
N179                             Acute kidney failure, unspecified    905

--- Stays by ICD-10 chapter (first letter of the MRDx)
chapter                                                                          name  stays
      J                                  Diseases of the respiratory system (J00-J99)   6863
      N                                Diseases of the genitourinary system (N00-N99)   5728
      R                               Symptoms, signs and abnormal findings (R00-R99)   4360
      I                                  Diseases of the circulatory system (I00-I99)   3585
      A                           Certain infectious and parasitic diseases (A00-B99)   2290
      S Injury, poisoning and certain other consequences of external causes (S00-T98)   2067
      K                                    Diseases of the digestive system (K00-K93)   1570
      E                       Endocrine, nutritional and metabolic diseases (E00-E90)   1156

--- Diabetes in hospital: main reason or one of the other diagnoses?
 all_stays  mrdx_type2_diabetes  any_type2_diabetes  people_mrdx  people_any
     27619                 1156                7323         1129        6155

--- Same question with an unpivoted (long) diagnosis table
position  rows  type2_diabetes  ckd
     dx2 13973            6167 1210
     dx3  5947               0 2950
     dx4  2411               0    0
    mrdx 27619            1156  989

--- Interventions (CCI-style course codes) and their section
main_intervention                                         description                                          section  stays
       1.VA.53.^^        Implantation of hip prosthesis (course code) Physical/physiological therapeutic interventions   2067
       1.NT.87.^^                  Excision of appendix (course code) Physical/physiological therapeutic interventions   1570
       1.PZ.21.^^                              Dialysis (course code) Physical/physiological therapeutic interventions    189
       3.IP.10.^^ X-ray of heart with coronary arteries (course code)                 Diagnostic imaging interventions    164
       1.IJ.50.^^         Dilation of coronary arteries (course code) Physical/physiological therapeutic interventions     54
```

Three habits to build now:

1. **Always join to the lookup**, so that you read "Congestive heart failure" rather than `I500`.
2. **Decide which positions count.** Only 1,156 stays have type 2 diabetes as the main reason, but 7,323 mention it somewhere: six times as many. "Hospitalized *for* diabetes" and "hospitalized *with* diabetes" are different questions.
3. **Unpivot wide diagnosis columns into a long table** (one row per stay and diagnosis). Every later query then becomes a simple filter.

Interventions use **CCI**, the *Canadian Classification of Health Interventions*. The first character is the *section* (1 = therapeutic, 2 = diagnostic, 3 = diagnostic imaging, and so on). The next characters name the body system, the type of intervention, and qualifiers for approach and device. The course's CCI-style codes are illustrative. Real CCI codes are longer and come from CIHI.

---

## 3.2 Physician claims: diagnosis and fee codes (40 min)

Physician claims in both provinces carry one **three-digit ICD-9-based diagnosis code**, the main reason for the visit. The doctor picks it when billing, and only one fits on a claim. So a visit for diabetes and hypertension shows up as one or the other.

The **fee code** says what the province paid for. In Ontario, `A007` is an intermediate assessment by a family doctor, and `K030` a diabetic management assessment. The course fees are invented. In real work, look codes up in the OHIP *Schedule of Benefits* or RAMQ's billing manuals, and check the version for your study years. Codes and fees change.

```python
"""Day 3.2: diagnosis and fee codes in physician claims."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()

print("--- Diagnosis codes on physician claims (3-digit ICD-9)")
show(con, """
    SELECT c.dx_code, d.description, count(*) AS claims, count(DISTINCT person_id) AS people
    FROM physician_claims c LEFT JOIN icd9_dx d USING (dx_code)
    GROUP BY ALL ORDER BY claims DESC""")

print("\n--- Fee codes: what was billed and paid in 2024")
show(con, """
    SELECT c.province, c.fee_code, f.description, count(*) AS claims,
           round(sum(c.paid_amount)) AS paid, f.source
    FROM physician_claims c JOIN fee_codes f USING (province, fee_code)
    GROUP BY ALL ORDER BY c.province, paid DESC""")

print("\n--- Who billed: claims and payments by specialty")
show(con, """
    SELECT specialty, count(*) AS claims, round(sum(paid_amount)) AS paid,
           round(100 * sum(paid_amount) / sum(sum(paid_amount)) OVER (), 1) AS pct_paid
    FROM physician_claims GROUP BY 1 ORDER BY paid DESC""")

print("\n--- The same disease in two coding systems: chronic kidney disease")
show(con, """
    SELECT 'physician claims, ICD-9 585' AS source, count(DISTINCT person_id) AS people
    FROM physician_claims WHERE dx_code = '585'
    UNION ALL
    SELECT 'hospital, ICD-10 N18 (any position)', count(DISTINCT person_id)
    FROM hospital_discharges
    WHERE mrdx LIKE 'N18%' OR dx2 LIKE 'N18%' OR dx3 LIKE 'N18%' OR dx4 LIKE 'N18%'
    UNION ALL
    SELECT 'both', count(*) FROM (
        SELECT person_id FROM physician_claims WHERE dx_code = '585'
        INTERSECT
        SELECT person_id FROM hospital_discharges
        WHERE mrdx LIKE 'N18%' OR dx2 LIKE 'N18%' OR dx3 LIKE 'N18%' OR dx4 LIKE 'N18%')""")
```

```text
--- Diagnosis codes on physician claims (3-digit ICD-9)
dx_code                                                    description  claims  people
    460                            Acute nasopharyngitis (common cold)  155302  109525
    780                                               General symptoms  141216  102433
    724                        Other and unspecified disorders of back  127165   94810
    585                                         Chronic kidney disease  120370   11690
    250                                              Diabetes mellitus  101218   27648
    300                 Anxiety, dissociative and somatoform disorders   99518   78942
    786 Symptoms involving respiratory system and other chest symptoms   99058   78650
    401                                         Essential hypertension   95101   51347
    311                  Depressive disorder, not elsewhere classified   85378   69697
    428                                                  Heart failure   24706    5444
    496           Chronic airway obstruction, not elsewhere classified    8848    4192
    410                                    Acute myocardial infarction     279     215

--- Fee codes: what was billed and paid in 2024
province fee_code                                                  description  claims     paid                source
      ON     A007                                      Intermediate assessment  311982 12479280 OHIP code, course fee
      ON     A003                                           General assessment  101556  9140040 OHIP code, course fee
      ON    CH103                                 Dialysis session supervision   58152  5524440           course code
      ON     A001                                             Minor assessment  133252  3331300 OHIP code, course fee
      ON     K030                               Diabetic management assessment   30920  1391400 OHIP code, course fee
      ON    CH102                                   Specialist follow-up visit   15469  1160175           course code
      ON    CH101                                      Specialist consultation    5057   809120           course code
      QC    Q0001                            Visite ordinaire (ordinary visit)  252969  8095008           course code
      QC    Q0002                        Examen complet (complete examination)   61904  5261840           course code
      QC    Q0103             Supervision d'hémodialyse (dialysis supervision)   35885  3229650           course code
      QC    Q0003 Suivi de clientèle vulnérable (vulnerable patient follow-up)   38744  1937200           course code
      QC    Q0102          Visite de suivi, spécialiste (specialist follow-up)    9230   646100           course code
      QC    Q0101    Consultation par un spécialiste (specialist consultation)    3039   455850           course code

--- Who billed: claims and payments by specialty
        specialty  claims     paid  pct_paid
  family_medicine  931327 41636068      77.9
       nephrology  105637  9847805      18.4
internal_medicine   10558   988930       1.8
       cardiology   10637   988600       1.8

--- The same disease in two coding systems: chronic kidney disease
                             source  people
        physician claims, ICD-9 585   11690
hospital, ICD-10 N18 (any position)    4185
                               both    3305
```

What to notice:

- **Dialysis dominates kidney claims.** Code 585 has 120,370 claims but only 11,690 people, because people on dialysis generate a supervision claim three times a week. That is why nephrology gets 18.4% of physician payments.
- **Codes do not map one-to-one between systems.** 11,690 people have an ICD-9 585 claim and 4,185 have an ICD-10 N18 hospital diagnosis, but only 3,305 have both. Each source finds people the other misses (3.6 builds on this).
- **Not every doctor bills fee-for-service.** In real data, doctors paid by salary or alternative plans may submit "shadow billing" claims, or none at all. Visit counts then understate care for their patients, and the gap differs by region and specialty.

---

## 3.3 Drugs: DIN and ATC (45 min)

Health Canada assigns each drug product a **Drug Identification Number (DIN)**: eight digits that identify one manufacturer's product at one strength in one form. Metformin 500 mg and metformin 850 mg have different DINs. So does each generic version. Provincial plans also create pseudo-DINs (PINs) for products without one, which this course leaves out.

To group products, you use the WHO's **Anatomical Therapeutic Chemical (ATC)** classification. It has five levels:

```text
A        Alimentary tract and metabolism            (level 1, anatomical group)
A10      Drugs used in diabetes                     (level 2, therapeutic group)
A10B     Blood glucose lowering drugs, excl. insulins (level 3)
A10BK    SGLT2 inhibitors                           (level 4, chemical subgroup)
A10BK03  empagliflozin                              (level 5, substance)
```

So `atc LIKE 'A10BK%'` means "any SGLT2 inhibitor", whatever the product, strength or manufacturer.

```python
"""Day 3.3: DINs identify products; ATC codes group them."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()

print("--- The ATC path of one product: empagliflozin")
show(con, """
    SELECT a.level, a.atc, a.name
    FROM drugs d JOIN atc a ON starts_with(d.atc, a.atc)
    WHERE d.ingredient = 'empagliflozin' ORDER BY a.level""")

print("\n--- 2024 public drug claims grouped at ATC level 4 (chemical subgroup)")
show(con, """
    SELECT left(d.atc, 5) AS atc4, a.name, count(*) AS claims,
           count(DISTINCT r.person_id) AS people, round(sum(r.total_cost)) AS total_cost
    FROM drug_claims r JOIN drugs d USING (din) JOIN atc a ON a.atc = left(d.atc, 5)
    GROUP BY ALL ORDER BY total_cost DESC""")

print("\n--- Everything under 'Drugs used in diabetes' (A10), by plan")
show(con, """
    SELECT r.plan_id, count(DISTINCT r.person_id) AS people, count(*) AS claims,
           round(sum(r.plan_paid)) AS plan_paid, round(sum(r.patient_paid)) AS patient_paid
    FROM drug_claims r JOIN drugs d USING (din)
    WHERE d.atc LIKE 'A10%' GROUP BY 1 ORDER BY 1""")

print("\n--- SGLT2 inhibitor users (A10BK) and what else they take")
show(con, """
    WITH sglt2 AS (SELECT DISTINCT person_id FROM drug_claims JOIN drugs USING (din)
                   WHERE atc LIKE 'A10BK%')
    SELECT d.ingredient, count(DISTINCT r.person_id) AS sglt2_users_also_on_it
    FROM drug_claims r JOIN drugs d USING (din) JOIN sglt2 USING (person_id)
    WHERE d.atc NOT LIKE 'A10BK%' GROUP BY 1 ORDER BY 2 DESC LIMIT 6""")
```

```text
--- The ATC path of one product: empagliflozin
 level     atc                                               name
     1       A                    Alimentary tract and metabolism
     2     A10                             Drugs used in diabetes
     3    A10B       Blood glucose lowering drugs, excl. insulins
     4   A10BK Sodium-glucose co-transporter 2 (SGLT2) inhibitors
     5 A10BK03                                      empagliflozin

--- 2024 public drug claims grouped at ATC level 4 (chemical subgroup)
 atc4                                               name  claims  people  total_cost
A10BJ          Glucagon-like peptide-1 (GLP-1) analogues   11966    1633     6565138
A10BK Sodium-glucose co-transporter 2 (SGLT2) inhibitors   41252    5560     4522612
A10AE  Insulins and analogues for injection, long-acting   32066    4329     3213426
C09AA                              ACE inhibitors, plain  208056   28003     2795818
C10AA                       HMG CoA reductase inhibitors  164920   22151     2380011
C08CA                        Dihydropyridine derivatives  128822   17291     1643324
A10BH          Dipeptidyl peptidase 4 (DPP-4) inhibitors   25485    3475     1630927
A10BA                                         Biguanides  120068   16211     1603843
R03BB                                   Anticholinergics   15759    2091     1316481
R03AC           Selective beta-2-adrenoreceptor agonists   28649    3793      477676
A10BB                                      Sulfonylureas   21554    2952      400192
C03CA                                Sulfonamides, plain   24890    3430      258682

--- Everything under 'Drugs used in diabetes' (A10), by plan
 plan_id  people  claims  plan_paid  patient_paid
  ODB-65    8295  115017    7098421       1175908
 ODB-65L    1738   24271    1616121         48542
  ODB-SA     646    8608     544552         17216
   OHIP+      65     774      48554             0
RAMQ-PUB    6777   94018    4493365       2177760
 RAMQ-SA     713    9703     715699             0

--- SGLT2 inhibitor users (A10BK) and what else they take
      ingredient  sglt2_users_also_on_it
       metformin                    4677
        ramipril                    2989
    atorvastatin                    2444
      amlodipine                    1902
    rosuvastatin                    1740
insulin glargine                    1248
```

Look at the second table. GLP-1 analogues have the fewest diabetes-drug users (1,633) but the highest total cost ($6.57 million). Metformin has ten times the users at a quarter of the cost. That is the pattern of new drugs in a budget impact analysis: a small, growing share of patients and a large share of spending. Renavex will join that list in 2025.

**Try it (10 min).** How many people in each province had both an SGLT2 inhibitor and a GLP-1 analogue in 2024?

<details><summary>Solution</summary>

```python
"""Day 3 exercise 3.3: how many people had both an SGLT2 inhibitor and a GLP-1 analogue in 2024?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()
show(con, """
    WITH users AS (
        SELECT r.person_id, any_value(r.province) AS province,
               bool_or(d.atc LIKE 'A10BK%') AS sglt2, bool_or(d.atc LIKE 'A10BJ%') AS glp1
        FROM drug_claims r JOIN drugs d USING (din) GROUP BY 1)
    SELECT province, count_if(sglt2) AS sglt2_users, count_if(glp1) AS glp1_users,
           count_if(sglt2 AND glp1) AS both
    FROM users GROUP BY 1 ORDER BY 1""")
```

```text
province  sglt2_users  glp1_users  both
      ON         3348         946   290
      QC         2212         687   189
```

One row per person, with `bool_or()` flags, makes "both", "either" and "neither" one-line counts. Remember Day 2: these are public-plan users only.

</details>

---

## 3.4 What does a hospital stay cost? (40 min)

Hospitals in Canada are mostly funded by global budgets, so a stay has no "price" in the data. Health economists estimate its cost in three steps.

1. **Group the stay.** CIHI's grouping method assigns each stay to a **case-mix group (CMG)** of clinically similar stays that use similar resources (heart failure, hip replacement, and so on).
2. **Weight the stay.** Each stay gets a **resource intensity weight (RIW)**: its expected resource use relative to the average stay, which has an RIW of 1.0. The RIW depends on the CMG, the length of stay, age and complications.
3. **Price the weight.** Multiply the RIW by a **cost per weighted case (CPWC)**: what an average stay (RIW 1.0) costs in that province and year. CIHI publishes this as the cost of a standard hospital stay.

$$
\text{cost of a stay} = \text{RIW} \times \text{CPWC}
$$

The course uses a CPWC of $6,800 for Ontario and $6,400 for Quebec.

```python
"""Day 3.4: what does a hospital stay cost? RIW x cost per weighted case."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()
con.execute("""
    CREATE TEMP VIEW stay_costs AS
    SELECT h.*, p.cost_per_weighted_case, round(h.riw * p.cost_per_weighted_case, 2) AS cost
    FROM hospital_discharges h JOIN provinces p USING (province)""")

print("--- One stay, worked through")
show(con, """
    SELECT abstract_id, province, cmg, los_days, riw, cost_per_weighted_case, cost
    FROM stay_costs WHERE abstract_id = 'H0000001'""")

print("\n--- Cost by case-mix group (both provinces)")
show(con, """
    SELECT s.cmg, c.description, count(*) AS stays, round(avg(los_days), 1) AS mean_los,
           round(avg(riw), 3) AS mean_riw, round(avg(cost)) AS mean_cost, round(sum(cost)) AS total_cost
    FROM stay_costs s JOIN cmg c USING (cmg)
    GROUP BY ALL ORDER BY total_cost DESC""")

print("\n--- Hospital spending in 2024 by province")
show(con, """
    SELECT province, count(*) AS stays, round(sum(riw), 1) AS weighted_cases,
           round(sum(cost)) AS total_cost,
           round(1000 * count(*) / any_value(n), 1) AS stays_per_1000,
           round(sum(cost) / any_value(n), 2) AS cost_per_adult
    FROM stay_costs JOIN (SELECT province, count(*) AS n FROM persons GROUP BY 1) USING (province)
    GROUP BY 1 ORDER BY 1""")

print("\n--- Why not just average cost per day? Cost per day by length of stay")
show(con, """
    SELECT CASE WHEN los_days <= 2 THEN '1-2' WHEN los_days <= 5 THEN '3-5'
                WHEN los_days <= 10 THEN '6-10' ELSE '11+' END AS los_group,
           count(*) AS stays, round(avg(cost)) AS mean_cost, round(sum(cost) / sum(los_days)) AS cost_per_day
    FROM stay_costs GROUP BY 1 ORDER BY min(los_days)""")
```

```text
--- One stay, worked through
abstract_id province  cmg  los_days    riw  cost_per_weighted_case    cost
   H0000001       ON CH13         4 0.8363                    6800 5686.84

--- Cost by case-mix group (both provinces)
 cmg                                             description  stays  mean_los  mean_riw  mean_cost  total_cost
CH05                                               Pneumonia   5781       6.5     1.161       7721    44635845
CH09                                                  Sepsis   2290      10.3     2.670      17727    40594984
CH11                           Hip fracture with replacement   2067      11.9     2.477      16462    34026431
CH01                                           Heart failure   2453       7.4     1.455       9674    23729346
CH13                                 Urinary tract infection   3834       4.6     0.868       5769    22117005
CH03                                                  Stroke   1078      11.0     2.401      15951    17194645
CH12                                Chest pain, investigated   4360       1.9     0.575       3823    16667163
CH07         Chronic kidney disease / dialysis complications    989       6.9     1.605      10675    10557420
CH10                                            Appendectomy   1570       2.6     0.975       6476    10167376
CH04                                       COPD exacerbation   1082       5.9     1.208       8036     8695150
CH08                             Diabetes with complications   1156       4.9     1.047       6962     8047708
CH06                                     Acute kidney injury    905       6.7     1.333       8855     8013839
CH02 Acute myocardial infarction, with coronary intervention     54       4.6     2.203      14683      792892

--- Hospital spending in 2024 by province
province  stays  weighted_cases  total_cost  stays_per_1000  cost_per_adult
      ON  17050         22683.5   154247829           109.9          994.36
      QC  10569         14217.5    90991976           111.4          959.04

--- Why not just average cost per day? Cost per day by length of stay
los_group  stays  mean_cost  cost_per_day
      1-2   8044       4592          3158
      3-5   8110       7141          1839
     6-10   6759      10227          1338
      11+   4706      17268          1065
```

The last table explains why you do not just use an average cost per day. The first days of a stay are the expensive ones (tests, procedures, intensive care), so a short stay costs $3,158 a day and a long one $1,065. Multiplying days by an average daily cost would overstate long stays and understate short ones.

Two cautions for costing studies. RIW-based costs are *expected* costs for that kind of stay, not what that patient's care actually cost. And they exclude physicians' fees, which are paid through OHIP or RAMQ. To get the full cost of a stay, add the physician claims during the stay, and be careful not to count them twice.

**Try it (10 min).** For people with at least one heart failure stay (MRDx `I500`) in 2024, compute per person: the cost of their heart failure stays, and the cost of all their stays.

<details><summary>Solution</summary>

```python
"""Day 3 exercise 3.4: hospital cost per person for people admitted for heart failure (MRDx I500)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect, show  # noqa: E402

con = connect()
show(con, """
    WITH costs AS (
        SELECT h.person_id, h.province, h.mrdx, h.riw * p.cost_per_weighted_case AS cost
        FROM hospital_discharges h JOIN provinces p USING (province)),
    hf_people AS (SELECT DISTINCT person_id FROM costs WHERE mrdx = 'I500')
    SELECT province, count(DISTINCT person_id) AS people,
           round(sum(cost) FILTER (mrdx = 'I500') / count(DISTINCT person_id)) AS hf_stays_cost_per_person,
           round(sum(cost) / count(DISTINCT person_id)) AS all_stays_cost_per_person
    FROM costs JOIN hf_people USING (person_id) GROUP BY 1 ORDER BY 1""")
```

```text
province  people  hf_stays_cost_per_person  all_stays_cost_per_person
      ON    1274                     11793                      13709
      QC     812                     10720                      12456
```

About 14% of these patients' hospital costs come from stays for other reasons. A model that counts only "heart failure stays" misses that part of the disease's burden. Module 2 will compare costs with a matched group without the disease.

</details>

---

## 3.5 Two code bugs (25 min)

**Bug 1: the dot.** People write ICD-10 codes with a dot ("E11.2"), but hospital abstracts store them without it ("E112").

```python
"""Day 3 bug of the day (part 1): ICD-10 codes are stored without the dot,
and a prefix that is one character too short catches other diseases."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import connect  # noqa: E402

con = connect()
for pattern in ("E11.%", "E11%", "E1%"):
    n = con.execute("SELECT count(*) FROM hospital_discharges WHERE mrdx LIKE ?", [pattern]).fetchall()[0][0]
    in_lookup = con.execute("SELECT string_agg(code || ' ' || description, '; ' ORDER BY code) FROM icd10 "
                            "WHERE code LIKE ?", [pattern]).fetchall()[0][0]
    print(f"LIKE '{pattern}': {n:>5} stays in 2024 | lookup codes: {in_lookup}")
```

```text
LIKE 'E11.%':     0 stays in 2024 | lookup codes: None
LIKE 'E11%':  1156 stays in 2024 | lookup codes: E112 Type 2 diabetes mellitus with renal complications; E119 Type 2 diabetes mellitus without complications
LIKE 'E1%':  1156 stays in 2024 | lookup codes: E109 Type 1 diabetes mellitus without complications; E112 Type 2 diabetes mellitus with renal complications; E119 Type 2 diabetes mellitus without complications
```

`LIKE 'E11.%'` returns nothing, and no error warns you. The prefix one character too short (`E1%`) looks right on 2024's data, because there were no type 1 diabetes stays. But the lookup shows it would also catch `E109`, type 1 diabetes. **Write code lists at the level of the concept** (`E11` for type 2), and check every pattern against the lookup, not just against this year's data.

**Bug 2: the leading zero.** A DIN is a code that happens to contain digits.

```python
"""Day 3 bug of the day (part 2): a DIN is a code, not a number."""

import os
import sys

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.db import DATA  # noqa: E402

drugs = pd.read_csv(os.path.join(DATA, "drugs.csv"))                     # the bug: default types
claims = pd.read_csv(os.path.join(DATA, "drug_claims_2024.csv"), usecols=["rx_id", "din"])
print("pandas guessed:", drugs["din"].dtype, "->", drugs["din"].iloc[0])

# a colleague's code list of SGLT2 DINs, typed in as text (as every formulary prints them)
sglt2 = pd.DataFrame({"din": ["09900066", "09900074"], "drug": ["empagliflozin", "dapagliflozin"]})
claims["din"].astype(str).head(1).pipe(lambda s: print("claims DIN as text:", s.iloc[0]))
matched = claims.assign(din=claims["din"].astype(str)).merge(sglt2, on="din")
print(f"SGLT2 claims matched with default types: {len(matched):,}")

claims = pd.read_csv(os.path.join(DATA, "drug_claims_2024.csv"), usecols=["rx_id", "din"], dtype={"din": str})
matched = claims.merge(sglt2, on="din")
print(f"SGLT2 claims matched with dtype={{'din': str}}: {len(matched):,}")
```

```text
pandas guessed: int64 -> 9900015
claims DIN as text: 9900031
SGLT2 claims matched with default types: 0
SGLT2 claims matched with dtype={'din': str}: 41,252
```

pandas reads `09900066` as the number 9900066, and the zero is gone. A join to a DIN list typed as text then matches **zero** claims, and you might conclude nobody took the drug. Postal codes, ICD-9 codes such as `250` and fee codes all have the same problem. The fix is to declare code columns as text when you read them, which `corridor/db.py` does for every table.

---

## 3.6 Mini-project: one code list, three sources (60 min)

A **code list** records, in one place, which codes define a concept in each data source. Analysts, reviewers and your future self can then read it without digging through SQL. Here is the course's first one:

```text
concept,source,code_system,code,match,note
diabetes,physician_claims,ICD-9,250,exact,diabetes mellitus (type not recorded on claims)
diabetes,hospital_discharges,ICD-10,E11,prefix,type 2 diabetes in any diagnosis position
diabetes,drug_claims,ATC,A10,prefix,any drug used in diabetes (public plans only)
ckd,physician_claims,ICD-9,585,exact,chronic kidney disease
ckd,hospital_discharges,ICD-10,N18,prefix,chronic kidney disease in any diagnosis position
ckd,hospital_discharges,ICD-10,Z491,exact,dialysis
ckd,physician_claims,FEE,CH103,exact,dialysis supervision (Ontario course code)
ckd,physician_claims,FEE,Q0103,exact,dialysis supervision (Quebec course code)
```

`corridor/codes.py` turns each row into SQL and collects the people it finds:

```python
"""Day 3: code lists - one file says which codes define a concept in each source."""

import csv

DX_COLUMNS = ("mrdx", "dx2", "dx3", "dx4")


def load_codelist(path):
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _condition(column, code, match):
    code = code.replace("'", "''")
    return f"{column} LIKE '{code}%'" if match == "prefix" else f"{column} = '{code}'"


def people_sql(row):
    """SQL returning the distinct person_ids that one code-list row captures."""
    src, system, code, match = row["source"], row["code_system"], row["code"], row["match"]
    if src == "physician_claims":
        col = "fee_code" if system == "FEE" else "dx_code"
        return f"SELECT DISTINCT person_id FROM physician_claims WHERE {_condition(col, code, match)}"
    if src == "hospital_discharges":
        cond = " OR ".join(_condition(c, code, match) for c in DX_COLUMNS)
        return f"SELECT DISTINCT person_id FROM hospital_discharges WHERE {cond}"
    if src == "drug_claims":
        return ("SELECT DISTINCT r.person_id FROM drug_claims r JOIN drugs d USING (din) "
                f"WHERE {_condition('d.atc', code, match)}")
    raise ValueError(f"unknown source {src!r}")


def flag_people(con, codelist, concept):
    """Return {source: set(person_id)} for one concept."""
    found = {}
    for row in codelist:
        if row["concept"] != concept:
            continue
        ids = {r[0] for r in con.sql(people_sql(row)).fetchall()}
        found.setdefault(row["source"], set()).update(ids)
    return found
```

```python
"""Day 3 mini-project: one code list, three sources - who does each source find?"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from corridor.codes import flag_people, load_codelist  # noqa: E402
from corridor.db import ROOT, connect  # noqa: E402

con = connect()
codelist = load_codelist(os.path.join(ROOT, "codelists", "diabetes_ckd.csv"))
ever_public = {r[0] for r in con.sql("SELECT DISTINCT person_id FROM drug_plan_eligibility").fetchall()}

for concept in ("diabetes", "ckd"):
    found = flag_people(con, codelist, concept)
    sources = sorted(found)
    everyone = set().union(*found.values())
    print(f"--- {concept}: {len(everyone):,} people found by at least one source")
    for s in sources:
        print(f"  {s:<22}{len(found[s]):>8,}")
    if len(sources) == 3:
        print("  pattern (physician / hospital / drug):")
        patterns = {}
        for pid in everyone:
            key = tuple(int(pid in found[s]) for s in ("physician_claims", "hospital_discharges", "drug_claims"))
            patterns[key] = patterns.get(key, 0) + 1
        for key in sorted(patterns, reverse=True):
            label = " ".join("yes" if k else " - " for k in key)
            print(f"    {label}   {patterns[key]:>7,}")
        drug_only_public = len(found["drug_claims"] - found["physician_claims"] - found["hospital_discharges"])
        no_drug = everyone - found["drug_claims"]
        print(f"  found without any drug claim: {len(no_drug):,}, "
              f"of whom {len(no_drug & ever_public):,} ever had a public drug plan")
        print(f"  found only through drug claims: {drug_only_public:,}")
    print()
```

```text
--- diabetes: 28,519 people found by at least one source
  drug_claims             18,206
  hospital_discharges      6,155
  physician_claims        27,648
  pattern (physician / hospital / drug):
    yes yes yes     4,140
    yes yes  -      1,643
    yes  -  yes    13,311
    yes  -   -      8,554
     -  yes yes       256
     -  yes  -        116
     -   -  yes       499
  found without any drug claim: 10,313, of whom 1,078 ever had a public drug plan
  found only through drug claims: 499

--- ckd: 12,570 people found by at least one source
  hospital_discharges      4,185
  physician_claims        11,690
```

What the patterns tell you:

- **Physician claims find almost everyone** (27,648 of 28,519 for diabetes). Hospital data alone find only 6,155.
- **8,554 people have only physician claims.** Some are real diabetes cases whose drugs are paid privately. Others are "rule-out" visits by people who do not have diabetes at all. One claim is weak evidence.
- **10,313 people found by the code list have no drug claim at all**, and only 1,078 of them ever had a public drug plan. Day 2's coverage gap again.
- **499 people appear only through drug claims.** An `A10` drug without a diabetes diagnosis can be metformin prescribed for another reason. This is why drug-only definitions need care.

On Day 5 you will use the standard Ontario approach for diabetes as a validated case definition. It asks for one hospitalization or two physician claims within two years, rather than "any code anywhere". The code list you built today is its input. (Day 5 also uses the hidden truth file to measure how accurate each definition is.)

> **Why it matters at work:** the case definition determines who is in your study, and HTA reviewers check it line by line. A published code list with sources makes it auditable.
>
> **Where you'll meet this:** the appendix of every ICES or RAMQ study · CDA-AMC reviews of RWE submissions · phenotype libraries · Module 3's target trial protocol

---

## 3.7 Save your work (15 min)

Add the tests for Days 1–3 (`tests/test_days_01_03.py`; known answers for cost sharing, suppression and code-list SQL), run them, and commit.

```python
"""Known-answer tests for Days 1-3."""

import pandas as pd
import pytest

from corridor.codes import people_sql
from corridor.costshare import Plan, load_plans, new_tracker, price_prescription, split_cost
from corridor.privacy import suppress


def test_renavex_price_ontario():
    assert price_prescription(3.85, 30, 0.08, 8.83) == (115.50, 9.24, 8.83, 133.57)


def test_odb_deductible_then_copay(con):
    plan = load_plans(con)["ODB-65"]
    t = new_tracker()
    assert split_cost(plan, 133.57, t, "2026-03") == (106.11, 27.46)   # $100 deductible + $6.11
    assert split_cost(plan, 133.57, t, "2026-04") == (6.11, 127.46)


def test_ramq_monthly_maximum(con):
    plan = load_plans(con)["RAMQ-PUB"]
    t = new_tracker()
    assert split_cost(plan, 500.00, t, "2026-03") == (96.25, 403.75)   # capped at the monthly maximum
    assert split_cost(plan, 50.00, t, "2026-03") == (0.00, 50.00)      # nothing more this month
    assert split_cost(plan, 50.00, t, "2026-04")[0] == pytest.approx(31.57)  # 22.90 + 0.32 * 27.10


def test_coinsurance_without_rules():
    assert split_cost(Plan("X", coinsurance=0.2), 100.0, new_tracker(), "2026-01") == (20.0, 80.0)


def test_rule_matches_claims(con):
    plans = load_plans(con)
    rows = con.sql("""SELECT person_id, plan_id, strftime(dispense_date, '%Y-%m'), total_cost, patient_paid
                      FROM drug_claims WHERE person_id IN
                          (SELECT DISTINCT person_id FROM drug_claims ORDER BY person_id LIMIT 2000)
                      ORDER BY person_id, rx_id""").fetchall()
    trackers = {}
    for person, plan_id, month, total, paid in rows:
        patient, _ = split_cost(plans[plan_id], total, trackers.setdefault((person, plan_id), new_tracker()), month)
        assert patient == pytest.approx(paid, abs=0.005)


def test_suppression_hides_small_and_one_more():
    t = pd.DataFrame({"a": [3, 10], "b": [20, 0], "c": [30, 40]}, index=["r1", "r2"])
    safe, hidden = suppress(t)
    assert hidden == 2                     # the 3, then the 20 so the row total can't reveal it
    assert safe.loc["r1", "a"] == "<6" and safe.loc["r1", "b"] == "<6"
    assert safe.loc["r2", "b"] == 0        # zeros are allowed


def test_code_list_sql(con):
    exact = people_sql({"source": "physician_claims", "code_system": "ICD-9", "code": "250", "match": "exact"})
    prefix = people_sql({"source": "hospital_discharges", "code_system": "ICD-10", "code": "E11", "match": "prefix"})
    assert "dx_code = '250'" in exact
    assert "mrdx LIKE 'E11%'" in prefix and "dx4 LIKE 'E11%'" in prefix
    assert con.sql(prefix).fetchall()


def test_dins_are_eight_character_text(con):
    assert con.sql("SELECT count(*) FROM drug_claims WHERE length(din) <> 8").fetchall()[0][0] == 0
```

```text
python -m pytest -q
git add .
git commit -m "Day 3: codes, hospital costing, first code list"
```

### Day 3 checklist

- [ ] I can read an ICD-10 code, an ICD-9 claim code, a CCI code, a fee code, a DIN and an ATC code, and say where each comes from
- [ ] I know the difference between the MRDx and other diagnoses, and I unpivot diagnosis columns
- [ ] I can cost a hospital stay as RIW × CPWC and explain why cost per day misleads
- [ ] I check every code pattern against the lookup, and read every code column as text
- [ ] My code list finds people in three sources, and I can explain why the sources disagree

## Bloc français (30 min)

**Thème : les codes et les coûts.**

> Chaque séjour hospitalier comporte un diagnostic principal et, souvent, des diagnostics secondaires. Les interventions sont codées selon la Classification canadienne des interventions en santé. Pour estimer le coût d'un séjour, on multiplie sa pondération par le coût d'un séjour standard. À la pharmacie, chaque produit est identifié par son DIN, tandis que la classification ATC regroupe les médicaments par classe thérapeutique. Dans les données de facturation des médecins, le code d'acte indique le service payé, et le code de diagnostic, la raison de la visite.

| Français | English |
|---|---|
| un séjour hospitalier | a hospital stay |
| le diagnostic principal | the main (most responsible) diagnosis |
| un diagnostic secondaire | a secondary diagnosis |
| une intervention | an intervention (procedure) |
| la durée de séjour | the length of stay |
| le coût d'un séjour standard | the cost of a standard hospital stay |
| la facturation à l'acte | fee-for-service billing |
| le code d'acte | the fee (billing) code |
| la classe thérapeutique | the therapeutic class |
| un inhibiteur du SGLT2 | an SGLT2 inhibitor |
| la liste de codes | the code list |
| repérer des patients | to identify patients |

**Exercices**

1. Translate: "The cost of a stay equals its weight times the cost of a standard stay."
2. Translate: « Une seule réclamation ne suffit pas pour repérer un patient diabétique. »
3. In three French sentences, explain the "leading zero" bug (3.5) to a colleague.

<details><summary>Réponses</summary>

1. *Le coût d'un séjour est égal à sa pondération multipliée par le coût d'un séjour standard.*
2. "A single claim is not enough to identify a patient with diabetes."
3. Example: *Le DIN est un code, pas un nombre. Si on le lit comme un nombre, le zéro initial disparaît et la jointure ne trouve aucune réclamation. Il faut toujours lire les colonnes de codes comme du texte.*

</details>
