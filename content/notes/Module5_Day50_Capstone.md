# DAY 50 — Mini-Capstone: Auditing a Published Canadian Evaluation

For nine days you have built economic evaluations. Today you review one that someone else built: CADTH's 2023 review of **finerenone (Kerendia)** for chronic kidney disease in type 2 diabetes, the real-world counterpart of the course's Renavex. It is an unusual review. CADTH found the sponsor's model so limited that it could not produce a base case, and it reported five exploratory reanalyses whose ICERs range from about $70,000 to about $3 million per QALY. You will:

- enter the evaluation into structured tables with a source for every fact;
- audit it element by element against the CDA-AMC reference case;
- check the published arithmetic for internal consistency;
- write a reviewer's report with one command, under release checks.

Because finerenone has no known truth, the truth check runs the same audit on the Renavex submission, where the generator knows the answer.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 50.1 The assignment |
| 0:20 – 1:00 | 50.2 Read the review into tables |
| 1:00 – 1:30 | 50.3 One function, every output |
| 1:30 – 1:45 | Break |
| 1:45 – 2:30 | 50.4 Read the audit report |
| 2:30 – 3:00 | 50.5 Check the published arithmetic |
| 3:00 – 3:15 | Break |
| 3:15 – 3:35 | 50.6 Release checks |
| 3:35 – 4:00 | 50.7 Truth check: the Renavex audit |
| 4:00 – 4:20 | 50.8 ICERs from rounded increments |
| 4:20 – 4:30 | 50.9 Check it in Python |
| 4:30 – 4:50 | 50.10 Part A in review |
| 4:50 – 5:00 | 50.11 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 50.1 The assignment (20 min)

> *From the manager of a provincial drug plan's pharmacoeconomics unit:* "We're preparing for a Renavex submission and want to know how CADTH handled the last drug in this space. Review the finerenone economic evaluation against the reference case, check the numbers, and tell me what we should expect reviewers to focus on. Keep a source for everything."

The deliverable is the review a junior analyst writes in their first month at CDA-AMC, INESSS, a provincial plan or a consultancy. It also makes a good writing sample: it shows you can read a real HTA report critically and check its numbers, and that you know the reference case well enough to find what is missing.

The source is CADTH's Reimbursement Review **SR0737**: the recommendation of March 2023 and the clinical and pharmacoeconomic review report of May 2023, both published in the *Canadian Journal of Health Technologies*. Read the pharmacoeconomic review yourself before or alongside the tables below. They are summaries, and the original is the authority.

---

## 50.2 Read the review into tables (40 min)

Three hand-entered files hold everything the audit uses, each row with its source:

```text
item,value,source
drug,finerenone (Kerendia) 10 mg and 20 mg tablets,CADTH Reimbursement Review SR0737 (May 2023)
sponsor,Bayer Inc.,SR0737
indication reviewed,adjunct to standard of care in adults with CKD and type 2 diabetes,SR0737 recommendation (March 2023)
reimbursement request,adjunct to standard of care including an ACE inhibitor or ARB and an SGLT2 inhibitor unless contraindicated or not tolerated,SR0737 pharmacoeconomic review
submitted price,$3.34 per tablet (once daily); about $1219 a year,SR0737 pharmacoeconomic review
type of analysis,cost-utility analysis with a Markov model,SR0737 pharmacoeconomic review
comparator,standard of care (ACE inhibitor or ARB plus SGLT2 inhibitor unless contraindicated or not tolerated),SR0737 pharmacoeconomic review
perspective,Canadian publicly funded health care payer,SR0737 pharmacoeconomic review
time horizon,lifetime (35.2 years),SR0737 pharmacoeconomic review
outcomes,QALYs and life-years,SR0737 pharmacoeconomic review
key clinical data,FIDELITY pooled analysis of FIDELIO-DKD and FIGARO-DKD,SR0737 pharmacoeconomic review
CADTH base case,none: key limitations could not be addressed given the model structure,SR0737 pharmacoeconomic review
recommendation,reimburse with conditions including a price reduction (at least 55% estimated),SR0737 recommendation (March 2023)
budget impact (CADTH),$148282507 over 3 years,SR0737 recommendation (March 2023)
```

```text
element,reference_case,submission,assessment,note,source
type of evaluation,cost-utility analysis,cost-utility analysis (Markov model),meets,,SR0737 pharmacoeconomic review
target population,the population of the decision problem; stratified results where subgroups differ,Health Canada indication; reimbursement request narrower (SGLT2 inhibitor in standard of care),deviates,CADTH could not run a reliable reanalysis in the requested population; all reanalyses use the indication population,SR0737 pharmacoeconomic review
comparators,current care in Canada,standard of care as in the trials,deviates,only 6.7% of trial patients took an SGLT2 inhibitor so trial standard of care does not reflect current care,SR0737 pharmacoeconomic review
perspective,publicly funded health care payer,publicly funded health care payer,meets,,SR0737 pharmacoeconomic review
time horizon,long enough to capture all relevant differences,lifetime (35.2 years),meets,,SR0737 pharmacoeconomic review
discounting,1.5% for costs and outcomes,not stated in the sections reviewed,not verified,check the full report before citing,SR0737 (sections reviewed)
model structure,reflects the natural history of the disease,allows large improvements in kidney function including from eGFR below 15 back to normal,issue,clinical experts considered such recovery highly unlikely; CKD is progressive,SR0737 pharmacoeconomic review
treatment effects,supported by the clinical evidence,reduced MI and stroke and a mortality benefit assumed,issue,trials showed fewer heart failure hospitalizations but little or no reduction in MI or stroke and no significant mortality reduction,SR0737 pharmacoeconomic review
dialysis effect,supported by the clinical evidence,slower progression to stage 5 plus a lower dialysis risk once in stage 5,issue,unclear how well the trials support the second effect,SR0737 pharmacoeconomic review
health state utilities,preferences of the general Canadian population; consistent with the literature,trial-derived utilities,issue,consistently higher than literature values for CKD with type 2 diabetes,SR0737 pharmacoeconomic review
health state costs,all relevant costs to the payer,CKD state costs exclude relevant health system costs,issue,overstates the savings from slowing CKD,SR0737 pharmacoeconomic review
uncertainty,probabilistic reference case,model structure did not allow a base case,deviates,CADTH presented exploratory deterministic-style reanalyses instead of a base case,SR0737 pharmacoeconomic review
```

```text
reanalysis,change,d_cost,d_qaly_reported,icer,price_reduction_50k
1,literature utilities; updated CKD state costs; dialysis prevention in stage 5 aligned with the trial,6406,0.09,70052,0.23
2,adds: no reduction in MI and stroke,6935,0.09,73484,0.29
3,adds: no benefit on cardiovascular death,3293,0.02,175549,0.31
4,adds: no reduction in dialysis for those who reach stage 5,7333,0.08,93752,0.44
5,adds: a lower dialysis reduction and no cardiovascular death benefit,4256,<0.01,2994490,0.55
```

Entering a report into tables forces three disciplines:

- **Paraphrase, don't copy.** Every note is in your own words. That keeps the audit readable and respects the source.
- **Mark what you could not verify.** The discount rate is not stated in the sections reviewed here. The checklist says "not verified" rather than assuming 1.5%.
- **Keep published values as published.** Reanalysis 5's QALY gain is printed as "<0.01", so it is stored as text, not as a number someone will divide by.

> **Why it matters at work:** reviewing someone else's model is half the job in HTA. Reviewers at CDA-AMC and INESSS, analysts at provincial plans and consultants preparing a submission all read published reviews to learn what reviewers will challenge. A structured, sourced audit is also how teams keep track of evidence across a portfolio of drugs.
>
> **Where you'll meet this:** CDA-AMC and INESSS reviews of earlier drugs in the same class; consultancy "lessons from previous reviews" decks; payer briefing notes before pCPA negotiations; journal-club critiques of published CEAs

---

## 50.3 One function, every output (30 min)

`r/audit.R` follows the capstone pattern: structured inputs, one build function, figures and a report filled from a template, and a manifest.

```r
# Day 50: auditing a published economic evaluation. Reads the structured audit tables in capstone/,
# checks the published arithmetic, and writes the audit report. Course exercise based on CADTH's public
# Reimbursement Review of finerenone (SR0737, 2023); read the original before relying on any of it.
source("r/econ.R")

AUDIT <- list(evaluation = "capstone/m5a_evaluation.csv", checklist = "capstone/m5a_reference_case_audit.csv",
              reanalyses = "capstone/m5a_reanalyses.csv", template = "capstone/m5a_template.md",
              annual_drug_cost = 1219, threshold = 50000, out_dir = "capstone/m5a_output")

# What the published numbers imply. Reported incremental QALYs are rounded to 2 decimals, so the exact
# value is recovered from the cost and the ICER. A price reduction p that brings the ICER to k satisfies
#   d_cost - p * D = k * d_qaly,  so  D = (d_cost - k * d_qaly) / p
# where D is the discounted lifetime drug spend per patient on finerenone (more drug years, larger D).
implied <- function(r, k = AUDIT$threshold, annual = AUDIT$annual_drug_cost) {
  r$d_qaly_implied <- r$d_cost / r$icer
  rounded <- suppressWarnings(as.numeric(r$d_qaly_reported))
  r$icer_from_rounded <- ifelse(is.na(rounded) | rounded == 0, NA, r$d_cost / rounded)
  r$drug_spend_implied <- (r$d_cost - k * r$d_qaly_implied) / r$price_reduction_50k
  r$drug_years_implied <- r$drug_spend_implied / annual
  r
}

fill <- function(template, values) {
  for (n in names(values)) template <- gsub(paste0("{", n, "}"), values[[n]], template, fixed = TRUE)
  template
}

md_table <- function(d) {
  c(paste0("| ", paste(names(d), collapse = " | "), " |"), paste0("|", paste(rep("---", ncol(d)), collapse = "|"), "|"),
    apply(d, 1, function(x) paste0("| ", paste(x, collapse = " | "), " |")))
}

build_audit <- function(cfg = AUDIT) {
  dir.create(cfg$out_dir, showWarnings = FALSE, recursive = TRUE)
  ev <- read.csv(cfg$evaluation)
  ck <- read.csv(cfg$checklist)
  ra <- implied(read.csv(cfg$reanalyses, colClasses = c(d_qaly_reported = "character")), cfg$threshold, cfg$annual_drug_cost)
  write.csv(transform(ra, d_qaly_implied = round(d_qaly_implied, 5), icer_from_rounded = round(icer_from_rounded),
                      drug_spend_implied = round(drug_spend_implied), drug_years_implied = round(drug_years_implied, 2)),
            file.path(cfg$out_dir, "reanalyses_checked.csv"), row.names = FALSE)
  write.csv(ck, file.path(cfg$out_dir, "reference_case_audit.csv"), row.names = FALSE)
  # figure: incremental cost vs (implied) incremental QALYs, with the $50,000 line
  suppressPackageStartupMessages(library(ggplot2))
  g <- ggplot(ra, aes(d_qaly_implied, d_cost)) + geom_abline(slope = cfg$threshold, intercept = 0, linetype = "dashed") +
    geom_point(size = 3, colour = "#e5484d") + geom_text(aes(label = paste0("R", reanalysis)), vjust = -1, size = 3.5) +
    annotate("text", x = 0.095, y = cfg$threshold * 0.095, label = "$50,000 per QALY", hjust = 1, vjust = 1.6, size = 3.3) +
    coord_cartesian(xlim = c(0, 0.1), ylim = c(0, 8000)) +
    labs(x = "Incremental QALYs (implied by the published ICER)", y = "Incremental cost ($)",
         title = "CADTH's five exploratory reanalyses of finerenone vs standard of care") + theme_minimal(base_size = 12)
  ggsave(file.path(cfg$out_dir, "reanalyses.png"), g, width = 8, height = 5, dpi = 110)
  counts <- table(factor(ck$assessment, levels = c("meets", "deviates", "issue", "not verified")))
  values <- list(
    evaluation_table = paste(md_table(ev[, c("item", "value")]), collapse = "\n"),
    checklist_table = paste(md_table(ck[, c("element", "submission", "assessment", "note")]), collapse = "\n"),
    reanalysis_table = paste(md_table(data.frame(Reanalysis = ra$reanalysis, Change = ra$change,
                                                 `Inc. cost` = paste0("$", dollars(ra$d_cost)), `Inc. QALYs (reported)` = ra$d_qaly_reported,
                                                 `ICER` = paste0("$", dollars(ra$icer)), `Price reduction for $50,000` = paste0(100 * ra$price_reduction_50k, "%"),
                                                 check.names = FALSE)), collapse = "\n"),
    arithmetic_table = paste(md_table(data.frame(Reanalysis = ra$reanalysis, `Inc. QALYs implied` = sprintf("%.4f", ra$d_qaly_implied),
                                                 `ICER from rounded QALYs` = ifelse(is.na(ra$icer_from_rounded), "-", paste0("$", dollars(ra$icer_from_rounded))),
                                                 `Implied drug spend per patient` = paste0("$", dollars(ra$drug_spend_implied)),
                                                 `Implied discounted years on drug` = sprintf("%.1f", ra$drug_years_implied), check.names = FALSE)), collapse = "\n"),
    n_meets = counts[["meets"]], n_deviates = counts[["deviates"]], n_issue = counts[["issue"]], n_unverified = counts[["not verified"]],
    n_elements = nrow(ck), icer_min = dollars(min(ra$icer)), icer_max = dollars(max(ra$icer)),
    spend_min = dollars(min(ra$drug_spend_implied)), spend_max = dollars(max(ra$drug_spend_implied)),
    years_min = sprintf("%.1f", min(ra$drug_years_implied)), years_max = sprintf("%.1f", max(ra$drug_years_implied)),
    reduction_max = paste0(100 * max(ra$price_reduction_50k), "%"))
  report <- fill(paste(readLines(cfg$template), collapse = "\n"), values)
  writeLines(report, file.path(cfg$out_dir, "audit_report.md"))
  files <- sort(list.files(cfg$out_dir, full.names = TRUE))
  files <- files[basename(files) != "MANIFEST.txt"]
  writeLines(sprintf("%s  %s", substr(unname(tools::md5sum(files)), 1, 16), basename(files)), file.path(cfg$out_dir, "MANIFEST.txt"))
  invisible(list(reanalyses = ra, checklist = ck, values = values, report = report))
}
```

```r
# Day 50: build the audit of CADTH's finerenone review from the structured tables in capstone/.
source("r/audit.R")
out <- build_audit()
invisible(file.copy("capstone/m5a_output/reanalyses.png", "figures/day50_reanalyses.png", overwrite = TRUE))
cat(sprintf("Reference-case elements assessed: %d (%s)\n", nrow(out$checklist),
            paste(sprintf("%s %d", names(table(out$checklist$assessment)), table(out$checklist$assessment)), collapse = ", ")))
ra <- out$reanalyses
cat(sprintf("\n%-4s%10s%10s%14s%22s%18s%14s\n", "R", "inc cost", "ICER", "QALY implied", "ICER from rounded", "drug spend", "drug years"))
for (i in seq_len(nrow(ra)))
  cat(sprintf("%-4d%10s%10s%14.4f%22s%18s%14.2f\n", ra$reanalysis[i], dollars(ra$d_cost[i]), dollars(ra$icer[i]), ra$d_qaly_implied[i],
              ifelse(is.na(ra$icer_from_rounded[i]), "-", dollars(ra$icer_from_rounded[i])), dollars(ra$drug_spend_implied[i]), ra$drug_years_implied[i]))
cat("\nFiles in capstone/m5a_output:\n")
cat(paste(" ", readLines("capstone/m5a_output/MANIFEST.txt")), sep = "\n")
```

```text
Reference-case elements assessed: 12 (deviates 3, issue 5, meets 3, not verified 1)

R     inc cost      ICER  QALY implied     ICER from rounded        drug spend    drug years
1        6,406    70,052        0.0914                71,178             7,973          6.54
2        6,935    73,484        0.0944                77,056             7,642          6.27
3        3,293   175,549        0.0188               164,650             7,597          6.23
4        7,333    93,752        0.0782                91,662             7,778          6.38
5        4,256 2,994,490        0.0014                     -             7,609          6.24

Files in capstone/m5a_output:
  7bbc138942125cb6  audit_report.md
  6b265d56a3dbfd6e  reanalyses.png
  4d8ad64f7f628772  reanalyses_checked.csv
  43435554c658df0e  reference_case_audit.csv
```

---

## 50.4 Read the audit report (45 min)

```markdown
# Reference-case audit: finerenone (Kerendia) for CKD in type 2 diabetes

*A course exercise in reviewing a published Canadian economic evaluation. It summarizes and checks CADTH's public Reimbursement Review SR0737 (recommendation March 2023, review report May 2023). It is not a CDA-AMC document. Read the original before relying on any statement here.*

## 1. The evaluation

| item | value |
|---|---|
| drug | finerenone (Kerendia) 10 mg and 20 mg tablets |
| sponsor | Bayer Inc. |
| indication reviewed | adjunct to standard of care in adults with CKD and type 2 diabetes |
| reimbursement request | adjunct to standard of care including an ACE inhibitor or ARB and an SGLT2 inhibitor unless contraindicated or not tolerated |
| submitted price | $3.34 per tablet (once daily); about $1219 a year |
| type of analysis | cost-utility analysis with a Markov model |
| comparator | standard of care (ACE inhibitor or ARB plus SGLT2 inhibitor unless contraindicated or not tolerated) |
| perspective | Canadian publicly funded health care payer |
| time horizon | lifetime (35.2 years) |
| outcomes | QALYs and life-years |
| key clinical data | FIDELITY pooled analysis of FIDELIO-DKD and FIGARO-DKD |
| CADTH base case | none: key limitations could not be addressed given the model structure |
| recommendation | reimburse with conditions including a price reduction (at least 55% estimated) |
| budget impact (CADTH) | $148282507 over 3 years |

## 2. Against the CDA-AMC reference case

Of 12 elements, 3 meet the reference case, 3 deviate from it, 5 raise validity issues, and 1 could not be verified from the sections reviewed.

| element | submission | assessment | note |
|---|---|---|---|
| type of evaluation | cost-utility analysis (Markov model) | meets |  |
| target population | Health Canada indication; reimbursement request narrower (SGLT2 inhibitor in standard of care) | deviates | CADTH could not run a reliable reanalysis in the requested population; all reanalyses use the indication population |
| comparators | standard of care as in the trials | deviates | only 6.7% of trial patients took an SGLT2 inhibitor so trial standard of care does not reflect current care |
| perspective | publicly funded health care payer | meets |  |
| time horizon | lifetime (35.2 years) | meets |  |
| discounting | not stated in the sections reviewed | not verified | check the full report before citing |
| model structure | allows large improvements in kidney function including from eGFR below 15 back to normal | issue | clinical experts considered such recovery highly unlikely; CKD is progressive |
| treatment effects | reduced MI and stroke and a mortality benefit assumed | issue | trials showed fewer heart failure hospitalizations but little or no reduction in MI or stroke and no significant mortality reduction |
| dialysis effect | slower progression to stage 5 plus a lower dialysis risk once in stage 5 | issue | unclear how well the trials support the second effect |
| health state utilities | trial-derived utilities | issue | consistently higher than literature values for CKD with type 2 diabetes |
| health state costs | CKD state costs exclude relevant health system costs | issue | overstates the savings from slowing CKD |
| uncertainty | model structure did not allow a base case | deviates | CADTH presented exploratory deterministic-style reanalyses instead of a base case |

## 3. What CADTH did instead of a base case

CADTH could not produce a base case: the limitations could not be corrected within the submitted model's structure. It reported five exploratory reanalyses at the submitted price, in the Health Canada indication population.

| Reanalysis | Change | Inc. cost | Inc. QALYs (reported) | ICER | Price reduction for $50,000 |
|---|---|---|---|---|---|
| 1 | literature utilities; updated CKD state costs; dialysis prevention in stage 5 aligned with the trial | $6,406 | 0.09 | $   70,052 | 23% |
| 2 | adds: no reduction in MI and stroke | $6,935 | 0.09 | $   73,484 | 29% |
| 3 | adds: no benefit on cardiovascular death | $3,293 | 0.02 | $  175,549 | 31% |
| 4 | adds: no reduction in dialysis for those who reach stage 5 | $7,333 | 0.08 | $   93,752 | 44% |
| 5 | adds: a lower dialysis reduction and no cardiovascular death benefit | $4,256 | <0.01 | $2,994,490 | 55% |

The ICERs range from $70,052 to $2,994,490 per QALY. Every reanalysis needs a price reduction to reach $50,000 per QALY, up to 55%. Because the remaining limitations favour finerenone, CADTH considered even these ICERs likely to be underestimates.

![CADTH's five exploratory reanalyses](reanalyses.png)

## 4. Checking the published arithmetic

Incremental QALYs are published rounded to two decimals, so ratios recomputed from the table can mislead. The exact QALY gain follows from the cost and the ICER. Each price reduction then implies the discounted drug spend per patient that it removes.

| Reanalysis | Inc. QALYs implied | ICER from rounded QALYs | Implied drug spend per patient | Implied discounted years on drug |
|---|---|---|---|---|
| 1 | 0.0914 | $ 71,178 | $7,973 | 6.5 |
| 2 | 0.0944 | $ 77,056 | $7,642 | 6.3 |
| 3 | 0.0188 | $164,650 | $7,597 | 6.2 |
| 4 | 0.0782 | $ 91,662 | $7,778 | 6.4 |
| 5 | 0.0014 | - | $7,609 | 6.2 |

The five reanalyses imply a discounted drug spend of $7,597 to $7,973 per patient (6.2 to 6.5 discounted years at the submitted price). The narrow range shows that the published ICERs, increments and price reductions are consistent with one another, given that the percentages are rounded. A reviewer can also see that patients take finerenone for only a fraction of the 35.2-year horizon: discontinuation and death end treatment early, and discounting shrinks later years.

## 5. Reviewer's conclusions

1. **Comparator and population.** The trials' standard of care rarely included an SGLT2 inhibitor, which is now current care. The evidence for finerenone added to an SGLT2 inhibitor, the population the sponsor asked for, is thin. Day 48's Renavex analysis shows how much an assumption about combining such drugs can move an ICER.
2. **Structural validity.** A model that lets CKD reverse to normal kidney function cannot be fixed by changing inputs. That is why no base case was possible.
3. **Effects beyond the evidence.** Benefits the trials did not show (MI, stroke, mortality) drive much of the sponsor's value. Removing the cardiovascular death benefit (reanalyses 3 and 5) shrinks the QALY gain the most.
4. **Price.** At least a 55% price reduction, and possibly more, would be needed for finerenone to be likely cost-effective at $50,000 per QALY.

## Sources

CADTH Reimbursement Review: Finerenone (Kerendia), SR0737. Recommendation, March 2023; clinical and pharmacoeconomic review report, May 2023. Canadian Journal of Health Technologies 3(3) and 3(5).
```

![CADTH's five exploratory reanalyses on the cost-effectiveness plane](figures/day50_reanalyses.png)

Read it as the plan manager would. Three points matter most for a Renavex submission.

- **The comparator problem is the same.** Finerenone's trials rarely included an SGLT2 inhibitor. Renavex's trial did not record SGLT2 use, and the reimbursement request will name SGLT2 inhibitors as background therapy. Reviewers will ask how Renavex works *on top of* an SGLT2 inhibitor. Day 48 showed that the answer can triple the ICER.
- **Structure beats parameters.** CADTH could correct utilities and costs, but not a model in which kidney disease reverses. Renavex's illness-death model cannot reverse, but reviewers will check how progression is modelled. Module 6 builds the multi-state CKD model that a submission would need.
- **Effects beyond the trial.** Much of finerenone's modelled value came from benefits the trials did not show. A submission that claims mortality or cardiovascular benefits must point to evidence for each.

The reanalyses on the plane show the pattern. Removing the cardiovascular death benefit (reanalyses 3 and 5) moves the points almost onto the cost axis: they still cost money but gain almost nothing.

---

## 50.5 Check the published arithmetic (30 min)

A reviewer checks the numbers, including a published report's own. Two checks come from the formulas of Days 43 and 45.

**The exact QALY gain.** Published increments are rounded, so recover the exact gain from the cost and the ICER:

$$\Delta E = \frac{\Delta C}{\text{ICER}}$$

**The drug spend a price reduction implies.** Cutting the price by a share p removes p × D from the incremental cost, where D is the discounted drug spend per patient. If p brings the ICER to $50,000:

$$\Delta C - p \cdot D = 50{,}000 \cdot \Delta E \quad\Longrightarrow\quad D = \frac{\Delta C - 50{,}000\,\Delta E}{p}$$

The reanalyses change effects, utilities and costs, but not how long patients take the drug, except through survival. So D should be about the same in all five. If it were not, a number in the table would be wrong.

```text
reanalysis 1: QALYs 0.0914, implied drug spend 7,973, discounted years on drug 6.54
reanalysis 2: QALYs 0.0944, implied drug spend 7,642, discounted years on drug 6.27
reanalysis 3: QALYs 0.0188, implied drug spend 7,597, discounted years on drug 6.23
reanalysis 4: QALYs 0.0782, implied drug spend 7,778, discounted years on drug 6.38
reanalysis 5: QALYs 0.0014, implied drug spend 7,609, discounted years on drug 6.24
spread of implied drug spend: 7,597 to 7,973 (4.9%)
```

The implied drug spend lies between $7,597 and $7,973 per patient, within 5%, which is about what rounding the price reductions to whole percentages allows. The published table is internally consistent.

There is a second finding. $7,700 at $1,219 a year is about 6.3 *discounted* years on the drug, within a 35.2-year horizon. Treatment stops long before the horizon ends, through discontinuation and death. A reviewer who sees a model keep everyone on treatment for life (as the Renavex model does, Day 48's scenario) now knows to ask about discontinuation.

**Try it (15 min).** What price reduction would each reanalysis need to reach $100,000 per QALY? Use the implied drug spend.

<details><summary>Solution</summary>

```r
# Day 50 exercise: what price reduction would each reanalysis need to reach $100,000 per QALY? Use the
# drug spend implied by the published $50,000 reductions.
source("r/audit.R")
ra <- implied(read.csv(AUDIT$reanalyses, colClasses = c(d_qaly_reported = "character")))
for (i in seq_len(nrow(ra))) {
  p100 <- max(0, (ra$d_cost[i] - 100000 * ra$d_qaly_implied[i]) / ra$drug_spend_implied[i])
  cat(sprintf("reanalysis %d: at $50,000 %2.0f%% (published); at $100,000 %2.0f%%\n", ra$reanalysis[i],
              100 * ra$price_reduction_50k[i], 100 * p100))
}
```

```text
reanalysis 1: at $50,000 23% (published); at $100,000  0%
reanalysis 2: at $50,000 29% (published); at $100,000  0%
reanalysis 3: at $50,000 31% (published); at $100,000 19%
reanalysis 4: at $50,000 44% (published); at $100,000  0%
reanalysis 5: at $50,000 55% (published); at $100,000 54%
```

At $100,000 per QALY, reanalyses 1, 2 and 4 need no reduction. Reanalysis 3 needs 19%, and reanalysis 5 still needs 54%, because its QALY gain is almost zero and only cost reductions can help. When the benefit is nearly nothing, the threshold barely matters and the price decides.

</details>

---

## 50.6 Release checks (20 min)

```r
# Day 50: release checks for the audit report.
source("r/audit.R")
out <- build_audit()
rep <- out$report
ck <- out$checklist
ra <- out$reanalyses
checks <- list()
required <- c("type of evaluation", "target population", "comparators", "perspective", "time horizon", "discounting",
              "uncertainty", "health state utilities", "health state costs", "model structure", "treatment effects")
checks[["1. every reference-case element is assessed"]] <- all(required %in% ck$element) &&
  all(ck$assessment %in% c("meets", "deviates", "issue", "not verified"))
checks[["2. every assessment and fact has a source"]] <- all(nzchar(ck$source)) && all(nzchar(read.csv(AUDIT$evaluation)$source))
checks[["3. report filled, numbers match the tables"]] <- !grepl("\\{[a-z_]+\\}", rep) &&
  grepl(dollars(max(ra$icer)), rep, fixed = TRUE) && grepl(dollars(min(ra$icer)), rep, fixed = TRUE) &&
  grepl(paste0(100 * max(ra$price_reduction_50k), "%"), rep, fixed = TRUE)
spend <- ra$drug_spend_implied
checks[["4. published numbers internally consistent (implied drug spend within 5% of its mean)"]] <- all(abs(spend / mean(spend) - 1) < 0.05)
checks[["5. course label, not-a-CDA-AMC-document notice and sources present"]] <- grepl("course exercise", rep, ignore.case = TRUE) &&
  grepl("It is not a CDA-AMC document", rep, fixed = TRUE) && grepl("## Sources", rep, fixed = TRUE)
tmp <- tempfile()
cfg <- AUDIT; cfg$out_dir <- tmp
invisible(build_audit(cfg))
m1 <- sub("  .*", "", readLines(file.path(AUDIT$out_dir, "MANIFEST.txt")))
m2 <- sub("  .*", "", readLines(file.path(tmp, "MANIFEST.txt")))
checks[["6. a rebuild in a new folder gives identical files"]] <- identical(m1, m2)
for (n in names(checks)) cat(sprintf("%-82s %s\n", n, ifelse(checks[[n]], "PASS", "FAIL")))
if (!all(unlist(checks))) quit(status = 1)
```

```text
1. every reference-case element is assessed                                        PASS
2. every assessment and fact has a source                                          PASS
3. report filled, numbers match the tables                                         PASS
4. published numbers internally consistent (implied drug spend within 5% of its mean) PASS
5. course label, not-a-CDA-AMC-document notice and sources present                 PASS
6. a rebuild in a new folder gives identical files                                 PASS
```

The checks fit an audit rather than an analysis:

1. Every reference-case element is assessed.
2. Every fact has a source.
3. The report's numbers match the tables.
4. The published values are internally consistent.
5. The report is clearly labelled as a course exercise, not a CDA-AMC document.
6. A rebuild gives identical files.

Check 4 turns 50.5 into a guard: if someone mistypes a value from the report, the implied drug spend moves and the check fails.

---

## 50.7 Truth check: the Renavex audit (25 min)

Finerenone's true cost-effectiveness is unknown. Renavex's is known, so run Day 47's stepped audit against the truth for each specification.

```r
# Day 50 truth check. Finerenone has no known truth, but the same audit applied to the Renavex course
# submission (Day 47) does. For each step of the reanalysis, compare the model's answer with the truth
# for the same specification: are the sponsor's errors estimation errors or choices?
source("r/econ.R")
tr <- trial_load()
v <- trial_visits(tr)
p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
ti <- true_inputs(tr)
all <- read_options()
two <- all[all$option %in% c("standard care", "Renavex"), ]
answer <- function(options, horizon, perspective, pp, uu, kk) {
  f <- frontier(evaluate_options(tr, pp, options, uu, kk, horizon = horizon, extra = perspective_extra(perspective)))
  if (nrow(f) == 2) {
    d <- f[f$option == "Renavex", c("cost", "qaly")] - f[f$option == "standard care", c("cost", "qaly")]
    return(if (d$cost < 0 && d$qaly > 0) "dominant" else dollars(d$cost / d$qaly))
  }
  b <- f[f$option == "Renavex + SGLT2 inhibitor (generic)", ]
  sprintf("combination %s", dollars(b$icer))
}
steps <- list(list("0. sponsor's base case", two, 10, "societal"), list("1. + lifetime horizon", two, 35, "societal"),
              list("2. + payer perspective", two, 35, "payer"), list("3. + all relevant comparators", all, 35, "payer"))
cat(sprintf("%-34s%24s%24s\n", "specification", "model", "truth"))
for (s in steps) cat(sprintf("%-34s%24s%24s\n", s[[1]], answer(s[[2]], s[[3]], s[[4]], p, u, k), answer(s[[2]], s[[3]], s[[4]], ti$p, ti$u, ti$k)))
cat("\nAt every step the model and the truth give the same kind of answer: the sponsor's 'dominant' was not an\n")
cat("estimation error but a consequence of its choices. The audit changes the question, not the estimate.\n")
```

```text
specification                                        model                   truth
0. sponsor's base case                            dominant                dominant
1. + lifetime horizon                             dominant                dominant
2. + payer perspective                               9,107                   7,588
3. + all relevant comparators            combination 9,940       combination 7,781

At every step the model and the truth give the same kind of answer: the sponsor's 'dominant' was not an
estimation error but a consequence of its choices. The audit changes the question, not the estimate.
```

The model and the truth agree on the *kind* of answer at every step. Under the sponsor's specification even the truth says "dominant". The sponsor's conclusion was not a statistical error: it followed from a 10-year horizon, a societal perspective and the wrong comparator. Estimation error exists (the reference-case ICER is $9,940 against a true $7,781), but it is small next to the effect of the choices. That is the general lesson of a reference-case audit: most of what a reviewer changes are choices, not estimates.

---

## 50.8 ICERs from rounded increments (20 min)

**Bug of the day.** A critique recomputes each reanalysis's ICER from the published table by dividing the incremental cost by the incremental QALYs as printed.

```r
# Day 50 bug: recomputing ICERs from a published table's rounded increments.
source("r/audit.R")
ra <- implied(read.csv(AUDIT$reanalyses, colClasses = c(d_qaly_reported = "character")))
cat(sprintf("%-4s%12s%14s%22s%10s\n", "R", "published", "QALYs shown", "cost / QALYs shown", "error"))
for (i in seq_len(nrow(ra))) {
  shown <- suppressWarnings(as.numeric(ra$d_qaly_reported[i]))
  naive <- if (is.na(shown)) 4256 / 0.01 else ra$d_cost[i] / shown
  cat(sprintf("%-4d%12s%14s%22s%9.0f%%\n", ra$reanalysis[i], dollars(ra$icer[i]), ra$d_qaly_reported[i],
              dollars(naive), 100 * (naive / ra$icer[i] - 1)))
}
cat("\n(For reanalysis 5 the table shows '<0.01'; dividing by 0.01 gives a number that is off by a factor of 7.)\n")
cat("A QALY gain of 0.02 printed with two decimals can be anything from 0.015 to 0.025: a 25% error band.\n")
cat("Recover the exact gain from the published ICER and cost, or ask for unrounded results.\n")
```

```text
R      published   QALYs shown    cost / QALYs shown     error
1         70,052          0.09                71,178        2%
2         73,484          0.09                77,056        5%
3        175,549          0.02               164,650       -6%
4         93,752          0.08                91,662       -2%
5      2,994,490         <0.01               425,600      -86%

(For reanalysis 5 the table shows '<0.01'; dividing by 0.01 gives a number that is off by a factor of 7.)
A QALY gain of 0.02 printed with two decimals can be anything from 0.015 to 0.025: a 25% error band.
Recover the exact gain from the published ICER and cost, or ask for unrounded results.
```

When the QALY gain is printed with two decimals, recomputed ICERs are off by 2–6%. For reanalysis 5, dividing by the printed "<0.01" gives $425,600 instead of about $3 million. A critique built on that would accuse the report of an error it did not make. Recover exact values from the published ratio, and say which values are rounded.

---

## 50.9 Check it in Python (10 min)

```python
"""Day 50: the audit arithmetic recomputed in Python from the published values (capstone/m5a_reanalyses.csv)."""

import pandas as pd

r = pd.read_csv("capstone/m5a_reanalyses.csv", dtype={"d_qaly_reported": str})
r["d_qaly_implied"] = r.d_cost / r.icer
r["drug_spend"] = (r.d_cost - 50_000 * r.d_qaly_implied) / r.price_reduction_50k
for _, x in r.iterrows():
    print(f"reanalysis {x.reanalysis}: QALYs {x.d_qaly_implied:.4f}, implied drug spend {x.drug_spend:,.0f}, "
          f"discounted years on drug {x.drug_spend / 1219:.2f}")
print(f"spread of implied drug spend: {r.drug_spend.min():,.0f} to {r.drug_spend.max():,.0f} "
      f"({100 * (r.drug_spend.max() / r.drug_spend.min() - 1):.1f}%)")
```

The output is in 50.5. The Python and R values agree to the dollar.

---

## 50.10 Part A in review (20 min)

| Day | Concept | What went wrong without care |
|---|---|---|
| 41 | Opportunity cost, five kinds of evaluation | The system's average cost per QALY used as the threshold |
| 42 | Life-years, QALYs, DALYs | The "average patient" understated life expectancy |
| 43 | ICER, CE plane | Averaged ICERs; negative ICERs read without their quadrant |
| 44 | Efficiency frontier | Every option compared with standard care: the wrong option chosen |
| 45 | Net benefit, Canadian thresholds | Every option with positive net benefit "recommended" |
| 46 | Discounting, horizon | Months used as years in the discount factor |
| 47 | Reference case I | Lost earnings counted for retirees |
| 48 | Reference case II, PSA | Independent draws per option |
| 49 | INESSS | Drugs priced at ingredient cost |
| 50 | Auditing a published evaluation | ICERs recomputed from rounded increments |

Part B (Days 51–60) goes deeper into each input that Part A took from the trial:

- costing from Canadian sources (Days 51–52);
- trial-based evaluation with missing data done properly (Days 53–55);
- RWE-based inputs (Day 56);
- budget impact, which every CDA-AMC recommendation reports beside the ICER (Days 57–58).

The Module 5 capstone (Day 60) combines them into a trial-based cost-utility analysis and a budget impact analysis for both provinces.

### 50.11 Save your work

```text
Rscript day50/release_checks.R
python -m pytest -q
git add .
git commit -m "Day 50: Part A mini-capstone - reference-case audit of CADTH's finerenone review"
```

### Day 50 checklist

- [ ] enter every fact from a published report into a table, with its source
- [ ] assess each reference-case element as meets, deviates, raises an issue, or not verified
- [ ] check published numbers for internal consistency instead of recomputing from rounded values
- [ ] say which of a sponsor's departures are choices and which are estimates
- [ ] label a review as my own, point to the original, and pass release checks

## Bloc français (30 min)

**Thème : lire un rapport d'examen.**

> L'ACMTS n'a pas pu produire d'analyse de référence pour la finérénone, car la structure du modèle du promoteur ne permettait pas de corriger ses principales limites. Elle a plutôt présenté cinq réanalyses exploratoires. Dans toutes ces réanalyses, une réduction de prix est nécessaire pour atteindre un ratio de 50 000 $ par AVAQ. Le comité a recommandé le remboursement à condition, notamment, que le prix soit réduit.

| Français | English |
|---|---|
| le rapport d'examen | the review report |
| la réanalyse exploratoire | the exploratory reanalysis |
| la limite (du modèle) | the (model) limitation |
| la validité structurelle | structural validity |
| la norme de soins | the standard of care |
| le traitement d'appoint | add-on (adjunct) therapy |
| la cohérence interne | internal consistency |
| arrondi | rounded |
| l'abandon du traitement | treatment discontinuation |
| rembourser sous conditions | to reimburse with conditions |
| la recommandation finale | the final recommendation |
| la source | the source |

**Exercices**

1. Translate: "The published numbers are internally consistent."
2. Translate: « Le modèle permettait une amélioration de la fonction rénale jugée très peu probable. »
3. In three French sentences, tell the plan manager what reviewers are likely to focus on in a Renavex submission.

<details><summary>Réponses</summary>

1. *Les chiffres publiés sont cohérents entre eux.*
2. "The model allowed an improvement in kidney function judged highly unlikely."
3. Example: *Les évaluateurs examineront d'abord le comparateur, car les inhibiteurs du SGLT2 font maintenant partie de la norme de soins. Ils vérifieront que le modèle respecte la nature progressive de la maladie rénale. Enfin, ils exigeront des données probantes pour chaque bénéfice attribué au médicament, notamment sur la mortalité.*

</details>
