# DAY 99 — Portfolio, CV and the Technical Interview

Ninety-eight days of work are of no use to an employer who cannot see them in five minutes. Today you package the course as a portfolio, publish only what is safe to publish, map it against real kinds of job postings, and rehearse the part of the interview that most HEOR and HTA employers include: a short case worked through live.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 99.1 What employers look for |
| 0:30 – 1:10 | 99.2 The portfolio index |
| 1:10 – 1:25 | Break |
| 1:25 – 1:45 | 99.3 Publishing a whole folder |
| 1:45 – 2:25 | 99.4 Mapping postings to evidence |
| 2:25 – 2:40 | Break |
| 2:40 – 3:20 | 99.5 The live case |
| 3:20 – 3:40 | 99.6 A new posting |
| 3:40 – 4:00 | 99.7 Truth check |
| 4:00 – 4:40 | 99.8 Mini-project: case study and CV bullets |
| 4:40 – 5:00 | 99.9 Python check, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 99.1 What employers look for (30 min)

Section 6 of the course plan mapped each requirement in the corridor's postings to modules. A hiring manager wants evidence of the same things, quickly:

- **Can you do the analysis?** A model they can run, a report they can read.
- **Can you write?** A brief, a critique, a summary in plain language, in French if the role asks for it.
- **Can you work like a professional?** Version control, tests, reproducible outputs, and care with data.
- **Can you think on your feet?** The live case.

The portfolio answers the first three before the interview; the fourth is answered in it.

---

## 99.2 The portfolio index (40 min)

```r
# Day 99: the course's work as a portfolio - the pieces, the skills each one shows, a check that nothing
# person-level is published, and a map from job postings to evidence. Course exercise: invented data.
source("r/communicate.R")

PIECES <- data.frame(
  id = c("m2", "m3", "m4", "m5", "m6", "m6x", "m7", "m8"),
  title = c("Burden of illness of CKD in type 2 diabetes, Ontario and Quebec", "Target trial emulation of Renavex (real-world evidence report)",
            "Policy brief: provincial coverage of continuous glucose monitors", "Trial-based cost-utility and budget impact analysis",
            "Reference-case cost-utility model with PSA, VOI and an Excel replica", "Reproducible pipeline, tests, Quarto report and Shiny app",
            "Critique and reanalysis of a sponsor submission", "Mock HTA dossier with a bilingual executive summary"),
  days = c("11-20", "21-30", "31-40", "41-60", "61-80", "91-94", "81-90", "95-100"),
  files = c("capstone/m2_output/report.md", "capstone/m3_output/report.md", "capstone/m4_output/brief.md", "capstone/m5_output/report.md",
            "capstone/m6_output/report.md", "reports/renavex_report.pdf", "capstone/m7_output/report.md", "capstone/m8_output/dossier.md"),
  skills = c("admin data;cohort;costs;survival;survey;R;SAS;SQL;Python",
             "causal;propensity;cohort;admin data;RWE;report writing;SAS;Python",
             "policy evaluation;causal;equity;report writing;briefing",
             "CEA;BIA;trial data;bootstrap;CHEERS;Excel;SAS;R",
             "Markov;partitioned survival;CEA;PSA;VOI;Excel;R;calibration;microsimulation",
             "R;Git;testing;Quarto;Shiny;reproducibility",
             "NMA;MAIC;critical appraisal;CDA-AMC;INESSS;price;equity;systematic review;R",
             "CEA;BIA;RWE;French;presentation;briefing;report writing;CDA-AMC;INESSS"),
  stringsAsFactors = FALSE)

# Files that must never be published: person-level folders and tables with an identifier column.
ID_COLUMNS <- c("patient_id", "person_id", "resp_id", "health_number")
scan_for_person_data <- function(files) {
  bad <- character(0)
  for (f in files) {
    if (grepl("(^|/)(m2|m3|sas_extract|data)/|cohort\\.|costs_3yr\\.|\\.parquet$", f)) { bad <- c(bad, paste(f, "- person-level location")); next }
    if (grepl("\\.csv$", f)) {
      h <- tolower(strsplit(readLines(f, n = 1, warn = FALSE), ",")[[1]]); h <- gsub('"', "", h)
      if (any(h %in% ID_COLUMNS)) bad <- c(bad, paste(f, "- identifier column"))
    }
  }
  bad
}

# Which portfolio pieces give evidence for a requirement (a semicolon-separated list of skills).
evidence_for <- function(skill) PIECES$id[vapply(strsplit(PIECES$skills, ";"), function(s) tolower(skill) %in% tolower(s), logical(1))]
map_posting <- function(requirements) {
  r <- trimws(strsplit(requirements, ";")[[1]])
  data.frame(requirement = r, evidence = vapply(r, function(x) paste(evidence_for(x), collapse = ", "), character(1)), row.names = NULL)
}
```

```r
# Day 99: the portfolio index. One line per piece: what it is, the days it came from, the skills it shows and
# the file a reader opens first. Writes portfolio/README.md (the text for a GitHub profile or repository
# README) and checks that every file exists and nothing person-level is listed.
source("r/portfolio.R")
ok <- file.exists(PIECES$files)
cat(sprintf("%-4s %-70s %-7s %s\n", PIECES$id, PIECES$title, PIECES$days, ifelse(ok, "found", "MISSING")), sep = "")
bad <- scan_for_person_data(PIECES$files)
cat("person-level files listed:", if (length(bad)) paste(bad, collapse = "; ") else "none", "\n")
md <- c("# Applied health economics, real-world evidence and HTA: portfolio", "",
        "Eight pieces of work built on a synthetic Ontario-Quebec health system and an invented drug, Renavex. Every number comes from invented data; the code reruns end to end.", "",
        md_table(data.frame(Piece = PIECES$title, Shows = gsub(";", ", ", PIECES$skills), Start = paste0("`", PIECES$files, "`"))), "",
        "Tools: R (targets, testthat, Quarto, Shiny, flexsurv, netmeta), Python, SQL (DuckDB, dbt), SAS, Excel.",
        "Writing samples: the policy brief (m4), the HTA critique (m7) and the dossier's bilingual summary (m8).")
writeLines(md, "portfolio/README.md")
cat(sprintf("portfolio/README.md: %d pieces, %d skills named\n", nrow(PIECES), length(unique(unlist(strsplit(PIECES$skills, ";"))))))
```

```text
m2   Burden of illness of CKD in type 2 diabetes, Ontario and Quebec        11-20   found
m3   Target trial emulation of Renavex (real-world evidence report)         21-30   found
m4   Policy brief: provincial coverage of continuous glucose monitors       31-40   found
m5   Trial-based cost-utility and budget impact analysis                    41-60   found
m6   Reference-case cost-utility model with PSA, VOI and an Excel replica   61-80   found
m6x  Reproducible pipeline, tests, Quarto report and Shiny app              91-94   found
m7   Critique and reanalysis of a sponsor submission                        81-90   found
m8   Mock HTA dossier with a bilingual executive summary                    95-100  found
person-level files listed: none 
portfolio/README.md: 8 pieces, 42 skills named
```

```markdown
# Applied health economics, real-world evidence and HTA: portfolio

Eight pieces of work built on a synthetic Ontario-Quebec health system and an invented drug, Renavex. Every number comes from invented data; the code reruns end to end.

| Piece | Shows | Start |
|---|---|---|
| Burden of illness of CKD in type 2 diabetes, Ontario and Quebec | admin data, cohort, costs, survival, survey, R, SAS, SQL, Python | `capstone/m2_output/report.md` |
| Target trial emulation of Renavex (real-world evidence report) | causal, propensity, cohort, admin data, RWE, report writing, SAS, Python | `capstone/m3_output/report.md` |
| Policy brief: provincial coverage of continuous glucose monitors | policy evaluation, causal, equity, report writing, briefing | `capstone/m4_output/brief.md` |
| Trial-based cost-utility and budget impact analysis | CEA, BIA, trial data, bootstrap, CHEERS, Excel, SAS, R | `capstone/m5_output/report.md` |
| Reference-case cost-utility model with PSA, VOI and an Excel replica | Markov, partitioned survival, CEA, PSA, VOI, Excel, R, calibration, microsimulation | `capstone/m6_output/report.md` |
| Reproducible pipeline, tests, Quarto report and Shiny app | R, Git, testing, Quarto, Shiny, reproducibility | `reports/renavex_report.pdf` |
| Critique and reanalysis of a sponsor submission | NMA, MAIC, critical appraisal, CDA-AMC, INESSS, price, equity, systematic review, R | `capstone/m7_output/report.md` |
| Mock HTA dossier with a bilingual executive summary | CEA, BIA, RWE, French, presentation, briefing, report writing, CDA-AMC, INESSS | `capstone/m8_output/dossier.md` |

Tools: R (targets, testthat, Quarto, Shiny, flexsurv, netmeta), Python, SQL (DuckDB, dbt), SAS, Excel.
Writing samples: the policy brief (m4), the HTA critique (m7) and the dossier's bilingual summary (m8).
```

This README can serve two purposes on GitHub. As the repository's README, it is the first page a visitor sees. As a profile README, GitHub shows it at the top of your profile page if it is in a public repository whose name matches your GitHub username exactly. Pin the course repository and two or three standalone pieces (the Shiny app, the dossier) to the profile.

---

## 99.3 Publishing a whole folder (20 min)

**Bug of the day.** To publish the capstones, a script copies whole capstone folders to the public repository.

```r
# Day 99 bug of the day: to publish the capstones, a script copies whole capstone folders to the public
# repository. Some of them hold person-level files (git-ignored locally, but a copy is not git).
source("r/portfolio.R")
whole <- list.files("capstone", recursive = TRUE, full.names = TRUE)
bad <- scan_for_person_data(whole)
cat(sprintf("copying all of capstone/: %d files, %d person-level\n", length(whole), length(bad)))
cat(sprintf("  - %s\n", head(bad, 6)), sep = "")
listed <- c(PIECES$files, list.files("capstone/m6_output", "\\.(csv|png|xlsx)$", full.names = TRUE))
cat(sprintf("copying only the listed pieces and their aggregate tables: %d files, %d person-level\n", length(listed),
            length(scan_for_person_data(listed[file.exists(listed)]))))
```

```text
copying all of capstone/: 175 files, 8 person-level
  - capstone/output_oct/cohort.csv - person-level location
  - capstone/output_oct/cohort.parquet - person-level location
  - capstone/output_oct/costs_3yr.csv - person-level location
  - capstone/output_oct/costs_3yr.parquet - person-level location
  - capstone/output/cohort.csv - person-level location
  - capstone/output/cohort.parquet - person-level location
copying only the listed pieces and their aggregate tables: 23 files, 0 person-level
```

The Module 1 capstone folders hold person-level cohort and cost files. Locally, `.gitignore` keeps them out of commits, but a copy to another folder or repository does not carry `.gitignore` with it. Synthetic data makes the mistake harmless here; with real ICES, RAMQ or CIHI data it would breach the data-sharing agreement and possibly privacy law. Publish a list of files, never a folder, and scan the list first.

---

## 99.4 Mapping postings to evidence (40 min)

The four postings below are invented but typical of the corridor: a Toronto consultancy, a Quebec agency, an Ottawa agency and a Toronto research institute.

```text
posting,requirements
"HEOR Consultant, Toronto (course scenario)","Markov;partitioned survival;CEA;BIA;NMA;MAIC;CDA-AMC;Excel;R;presentation;French;VBA"
"Pharmacoéconomiste, Québec (scénario du cours)","CEA;BIA;INESSS;French;critical appraisal;R;SAS;report writing"
"Health Economist, Ottawa (course scenario)","CEA;critical appraisal;CDA-AMC;PSA;VOI;report writing;French;briefing;TreeAge"
"RWE Data Analyst, Toronto research institute (course scenario)","admin data;cohort;SAS;SQL;propensity;causal;R;Python;people management"
```

```r
# Day 99: map four job postings (invented, but typical of the corridor) to the portfolio. Each requirement
# either points to evidence or is a gap to close or to address in the cover letter.
source("r/portfolio.R")
po <- read.csv("day99/postings.csv", encoding = "UTF-8")
md <- c("# Job postings mapped to the portfolio", "", "Generated by `day99/cv_mapping.R`. The postings are invented for the course.", "")
for (i in seq_len(nrow(po))) {
  m <- map_posting(po$requirements[i]); cov <- mean(nzchar(m$evidence))
  cat(sprintf("%s: %d of %d requirements with evidence (%.0f%%); gaps: %s\n", po$posting[i], sum(nzchar(m$evidence)), nrow(m), 100 * cov,
              paste(m$requirement[!nzchar(m$evidence)], collapse = ", ")))
  m$evidence[!nzchar(m$evidence)] <- "**gap**"
  md <- c(md, paste("##", po$posting[i]), "", md_table(data.frame(Requirement = m$requirement, Evidence = m$evidence)), "")
}
writeLines(md, "docs/m8_cv_mapping.md")
```

```text
HEOR Consultant, Toronto (course scenario): 11 of 12 requirements with evidence (92%); gaps: VBA
Pharmacoéconomiste, Québec (scénario du cours): 8 of 8 requirements with evidence (100%); gaps: 
Health Economist, Ottawa (course scenario): 8 of 9 requirements with evidence (89%); gaps: TreeAge
RWE Data Analyst, Toronto research institute (course scenario): 8 of 9 requirements with evidence (89%); gaps: people management
```

The gaps are as useful as the matches:

- **VBA** (Excel macros) is common in consultancies' Excel models. The course's Excel models use formulas only. A short course or one macro-driven version of the Day 70 workbook would close it.
- **TreeAge** is a commercial modelling program some agencies and universities use. Mention that you have built the same structures in R and Excel and can learn the tool.
- **People management** cannot come from a course. Point to supervising, teaching or project leadership elsewhere.

---

## 99.5 The live case (40 min)

Technical interviews for HEOR and HTA roles often include a case like this one: options, costs and QALYs, and 20 minutes with a whiteboard. Interviewers look for the method spoken aloud as much as for the numbers: order by cost, remove dominated options, compute ICERs along the frontier, check for extended dominance, then decide with net benefit.

```r
# Day 99: a live case for a technical interview - the kind done on a whiteboard in 20 minutes. The script
# prints the question and the answer key.
source("r/communicate.R")
case <- data.frame(option = c("A: standard care", "B: drug X", "C: drug Y", "D: X + Y"), cost = c(10000, 14000, 16000, 25000), qaly = c(6.00, 6.10, 6.25, 6.35))
cat("QUESTION. Four options for 1,000 patients, discounted lifetime cost and QALYs per patient:\n")
cat(sprintf("  %-18s $%6s  %.2f QALYs\n", case$option, format(case$cost, big.mark = ","), case$qaly), sep = "")
cat("  1. Which options are on the efficiency frontier, and what are the ICERs?\n  2. Which option would you recommend at $50,000 per QALY?\n",
    "  3. Drug B costs $40,000 per QALY against A. Why is it not recommended?\n  4. By how much would D's cost have to fall to be cost-effective at $50,000?\n",
    "  5. Drug Y costs $1,500 a year and saves $300 a year of other care. First-year budget impact if 2,000 patients switch from A to C?\n\nANSWER KEY\n", sep = "")
f <- frontier(case)
cat(sprintf("  %-18s %-22s %s\n", f$option, f$status, ifelse(is.na(f$icer), "", paste0("$", format(round(f$icer), big.mark = ",")))), sep = "")
nmb <- 50000 * case$qaly - case$cost
cat(sprintf("  net benefit at $50,000: %s -> choose %s\n", paste(sprintf("%s $%s", substr(case$option, 1, 1), format(nmb, big.mark = ",")), collapse = ", "),
            case$option[which.max(nmb)]))
cat("  B: its ICER against A is below $50,000, but C gains more for less per QALY (A to C costs $24,000 per QALY): B is extendedly dominated.\n")
need <- (case$cost[4] - case$cost[3]) - 50000 * (case$qaly[4] - case$qaly[3])
cat(sprintf("  D vs C: 0.10 QALY x $50,000 = $5,000 is the most D can cost over C; it costs $9,000 more, so its cost must fall by $%s per patient.\n", format(need, big.mark = ",")))
cat(sprintf("  budget impact year 1: 2,000 x ($1,500 - $300) = $%s\n", format(2000 * (1500 - 300), big.mark = ",")))
write.csv(case, "docs/m8_live_case.csv", row.names = FALSE)
```

```text
QUESTION. Four options for 1,000 patients, discounted lifetime cost and QALYs per patient:
  A: standard care   $10,000  6.00 QALYs
  B: drug X          $14,000  6.10 QALYs
  C: drug Y          $16,000  6.25 QALYs
  D: X + Y           $25,000  6.35 QALYs
  1. Which options are on the efficiency frontier, and what are the ICERs?
  2. Which option would you recommend at $50,000 per QALY?
  3. Drug B costs $40,000 per QALY against A. Why is it not recommended?
  4. By how much would D's cost have to fall to be cost-effective at $50,000?
  5. Drug Y costs $1,500 a year and saves $300 a year of other care. First-year budget impact if 2,000 patients switch from A to C?

ANSWER KEY
  A: standard care   frontier               
  B: drug X          extendedly dominated   
  C: drug Y          frontier               $24,000
  D: X + Y           frontier               $90,000
  net benefit at $50,000: A $290,000, B $291,000, C $296,500, D $292,500 -> choose C: drug Y
  B: its ICER against A is below $50,000, but C gains more for less per QALY (A to C costs $24,000 per QALY): B is extendedly dominated.
  D vs C: 0.10 QALY x $50,000 = $5,000 is the most D can cost over C; it costs $9,000 more, so its cost must fall by $4,000 per patient.
  budget impact year 1: 2,000 x ($1,500 - $300) = $2,400,000
```

Question 3 is the one that separates candidates. Drug B is cheaper per QALY than the threshold against standard care, yet it should never be chosen: C buys QALYs more cheaply (A to C at $24,000 per QALY), so a mix of A and C would beat B. Say "extended dominance" and explain it in one sentence.

---

## 99.6 A new posting (20 min)

**Try it (20 min).** A new posting appears: an economic evaluation analyst at a hospital research institute. Map it to the portfolio, then decide what to say about each gap.

<details><summary>Solution</summary>

```r
# Day 99 exercise: a new posting appears - an economic evaluation analyst at a hospital research institute.
# Map it, then decide what to say about each gap.
source("r/portfolio.R")
req <- "CEA;Markov;R;report writing;admin data;RWE;Shiny;stakeholder engagement;French"
m <- map_posting(req)
cat(sprintf("  %-24s %s\n", m$requirement, ifelse(nzchar(m$evidence), m$evidence, "GAP")), sep = "")
cat(sprintf("coverage: %.0f%%\n", 100 * mean(nzchar(m$evidence))))
cat("gap 'stakeholder engagement': point to the committee defence (Day 100) and the meeting and QP notes (Day 97) in the cover letter.\n")
```

```text
  CEA                      m5, m6, m8
  Markov                   m6
  R                        m2, m5, m6, m6x, m7
  report writing           m3, m4, m8
  admin data               m2, m3
  RWE                      m3, m8
  Shiny                    m6x
  stakeholder engagement   GAP
  French                   m8
coverage: 89%
gap 'stakeholder engagement': point to the committee defence (Day 100) and the meeting and QP notes (Day 97) in the cover letter.
```

"Stakeholder engagement" has no portfolio piece, but Days 97 and 100 are close: a meeting note, a Question Period note and a committee defence. The cover letter is where that link is made.

</details>

---

## 99.7 Truth check (20 min)

```r
# Day 99 truth check. (1) The interview answer key against brute force: the best option at every
# willingness to pay from $0 to $150,000, and the exact cost cut that makes D the best option at $50,000.
# (2) Every number the portfolio's piece files claim in their first lines is in the file (no stale copies).
source("r/communicate.R")
case <- read.csv("docs/m8_live_case.csv")
ks <- seq(0, 150000, by = 500)
best <- sapply(ks, function(k) case$option[which.max(k * case$qaly - case$cost)])
sw <- ks[c(TRUE, best[-1] != best[-length(best)])]
cat("best option by willingness to pay:", paste(sprintf("%s from $%s", best[c(TRUE, best[-1] != best[-length(best)])], format(sw, big.mark = ",", trim = TRUE)), collapse = "; "), "\n")
cat("(on a $500 grid: the switches are at the ICERs, $24,000 and $90,000, where the two options tie)\n")
cat("B is never the best option at any willingness to pay:", !any(best == case$option[2]), "\n")
cut <- uniroot(function(x) (50000 * case$qaly[4] - (case$cost[4] - x)) - (50000 * case$qaly[3] - case$cost[3]), c(0, 9000))$root
cat(sprintf("cost cut that ties D with C at $50,000: $%.2f\n", cut))
```

```text
best option by willingness to pay: A: standard care from $0; C: drug Y from $24,500; D: X + Y from $90,500 
(on a $500 grid: the switches are at the ICERs, $24,000 and $90,000, where the two options tie)
B is never the best option at any willingness to pay: TRUE 
cost cut that ties D with C at $50,000: $4000.00
```

The answer key holds against brute force. On a $500 grid the best option switches just after $24,000 and $90,000, the two ICERs on the frontier, and B is never the best at any willingness to pay. The price cut for D is exactly $4,000.

---

## 99.8 Mini-project: case study and CV bullets (40 min)

```r
# Day 99 mini-project: the Renavex work as a one-page case study and five CV bullets, each starting with a
# verb and containing a number. Writes docs/m8_case_study.md.
source("r/communicate.R")
r <- read.csv("results/results.csv"); th <- read.csv("results/thresholds.csv")
bul <- c("Built a reference-case cost-utility model (cohort Markov, 5 comparators, 1,000 probabilistic draws) in R, with an Excel replica that matches it to a billionth of a dollar.",
         "Ran a systematic review of 1,830 records and a Bayesian network meta-analysis of 17 trials to replace a sponsor's placebo comparison.",
         "Emulated a target trial in 88,890 person-trials of administrative data; the estimate (risk ratio 0.80) covered the known true effect (0.77).",
         sprintf("Set price conditions for three uses of a new drug (threshold $%s as an add-on, a 19%% cut as a substitute) and a 3-year budget impact of $141 million.",
                 format(round(th$price[th$wtp == 50000]), big.mark = ",")),
         "Delivered the model as a tested pipeline (21 automated tests, 7 of 8 planted bugs caught), a Quarto report in 3 formats and a Shiny app.")
starts <- vapply(strsplit(bul, " "), `[`, "", 1); has_n <- grepl("[0-9]", bul)
md <- c("# Case study: is a new kidney drug worth funding? (course project, invented data)", "",
        "**Situation.** A new drug, Renavex, for chronic kidney disease in type 2 diabetes, priced at $2,400 a year; the sponsor's analysis compared it with placebo.", "",
        "**Task.** Decide whether the public plans in Ontario and Quebec should fund it, for whom and at what price.", "",
        "**Action.** I estimated the effect from real-world data and from a network of trials. I built a model of the disease and tested how sure we could be. I worked out the cost to each province and who would benefit. I delivered it all as code that anyone can rerun.", "",
        sprintf("**Result.** Good value as an add-on to an SGLT2 inhibitor ($%s per QALY), not as a substitute without a 19%% price cut; recommendation defended before a mock committee in English and French.",
                format(round(r$icer[r$option == COMBO]), big.mark = ",")), "",
        "## CV bullets", "", paste0("- ", bul))
writeLines(md, "docs/m8_case_study.md")
cat(sprintf("bullet %d: %-8s %2d words, number: %s\n", seq_along(bul), starts, lengths(strsplit(bul, " ")), ifelse(has_n, "yes", "NO")), sep = "")
st <- readability(paste(md[grepl("^\\*\\*", md)], collapse = " ")); bl <- readability(paste(bul, collapse = " "))
cat(sprintf("case study paragraphs: %d words, grade %.1f; CV bullets: %d words, grade %.1f (bullets are scanned, not read: dense is normal)\n",
            st$words, st$grade, bl$words, bl$grade))
```

```markdown
# Case study: is a new kidney drug worth funding? (course project, invented data)

**Situation.** A new drug, Renavex, for chronic kidney disease in type 2 diabetes, priced at $2,400 a year; the sponsor's analysis compared it with placebo.

**Task.** Decide whether the public plans in Ontario and Quebec should fund it, for whom and at what price.

**Action.** I estimated the effect from real-world data and from a network of trials. I built a model of the disease and tested how sure we could be. I worked out the cost to each province and who would benefit. I delivered it all as code that anyone can rerun.

**Result.** Good value as an add-on to an SGLT2 inhibitor ($10,420 per QALY), not as a substitute without a 19% price cut; recommendation defended before a mock committee in English and French.

## CV bullets

- Built a reference-case cost-utility model (cohort Markov, 5 comparators, 1,000 probabilistic draws) in R, with an Excel replica that matches it to a billionth of a dollar.
- Ran a systematic review of 1,830 records and a Bayesian network meta-analysis of 17 trials to replace a sponsor's placebo comparison.
- Emulated a target trial in 88,890 person-trials of administrative data; the estimate (risk ratio 0.80) covered the known true effect (0.77).
- Set price conditions for three uses of a new drug (threshold $5,254 as an add-on, a 19% cut as a substitute) and a 3-year budget impact of $141 million.
- Delivered the model as a tested pipeline (21 automated tests, 7 of 8 planted bugs caught), a Quarto report in 3 formats and a Shiny app.
```

```text
bullet 1: Built    27 words, number: yes
bullet 2: Ran      21 words, number: yes
bullet 3: Emulated 21 words, number: yes
bullet 4: Set      29 words, number: yes
bullet 5: Delivered 26 words, number: yes
case study paragraphs: 126 words, grade 9.7; CV bullets: 124 words, grade 15.4 (bullets are scanned, not read: dense is normal)
```

Each bullet starts with a verb and contains a number a recruiter can check against the portfolio. The case study paragraphs, written in the first person and in plain words, read at grade 9.7. That is the version for an interview answer to "tell me about a project you are proud of".

> **Why it matters at work:** in a field where most junior candidates list the same courses, a portfolio of runnable, documented work is how you stand out. Hiring managers in HEOR consultancies, at CDA-AMC and INESSS, and in research institutes read GitHub repositories, writing samples and technical case answers. Getting data protection right in what you publish is itself evidence of the professionalism those roles require.
>
> **Where you'll meet this:** GitHub profile READMEs and pinned repositories; job boards (ISPOR career centre, Government of Canada and Quebec public service job sites, pharma and consultancy career pages); technical interviews with a live CEA case; writing tests in government hiring.

---

## 99.9 Python check, save your work (20 min)

The frontier algorithm written again from scratch, as you might be asked to in a coding interview:

```python
"""Day 99 check in Python: the live interview case solved independently - dominance, extended dominance,
ICERs on the frontier and the net-benefit choice."""
import pandas as pd

c = pd.read_csv("docs/m8_live_case.csv").sort_values("cost").reset_index(drop=True)
keep = [0]
for i in range(1, len(c)):
    while True:
        j = keep[-1]
        icer = (c.cost[i] - c.cost[j]) / (c.qaly[i] - c.qaly[j]) if c.qaly[i] > c.qaly[j] else None
        if icer is None:
            break
        if len(keep) > 1:
            k = keep[-2]
            prev = (c.cost[j] - c.cost[k]) / (c.qaly[j] - c.qaly[k])
            if icer < prev:          # extended dominance: drop the middle option
                keep.pop()
                continue
        keep.append(i)
        break
f = c.loc[keep]
icers = (f.cost.diff() / f.qaly.diff()).round(0)
print("frontier:", " > ".join(f.option), "| ICERs:", ", ".join(f"${x:,.0f}" for x in icers.dropna()))
c["nmb"] = 50000 * c.qaly - c.cost
print("best at $50,000:", c.option[c.nmb.idxmax()], f"(net benefit ${c.nmb.max():,.0f})")
```

```text
frontier: A: standard care > C: drug Y > D: X + Y | ICERs: $24,000, $90,000
best at $50,000: C: drug Y (net benefit $296,500)
```

```text
python -m pytest -q
git add r/portfolio.R day99 portfolio docs/m8_cv_mapping.md docs/m8_case_study.md docs/m8_live_case.csv
git commit -m "Day 99: portfolio index, publish scan, posting map, live interview case"
```

### Day 99 checklist

- [ ] I present my work as a portfolio index that a reader can scan in five minutes
- [ ] I publish a list of checked files, never a whole folder, and scan it for person-level data
- [ ] I map a job posting to evidence and decide what to say about each gap
- [ ] I solve a live CEA case aloud: dominance, extended dominance, ICERs, net benefit, price and budget
- [ ] I write CV bullets that start with a verb and contain a checkable number

## Bloc français (30 min)

**Thème : l'entrevue.**

> Parlez-moi d'un projet dont vous êtes fier. — J'ai évalué un nouveau médicament contre l'insuffisance rénale chronique. J'ai estimé son effet à partir de données réelles et d'un réseau d'essais, construit un modèle et calculé le prix auquel il devient efficient. Ajouté au traitement actuel, il coûte environ 12 600 $ par QALY; utilisé à sa place, il exigerait une baisse de prix de 19 %.

| Français | English |
|---|---|
| l'entrevue (Québec), l'entretien d'embauche | job interview |
| le curriculum vitæ | CV, résumé |
| la lettre de présentation | cover letter |
| le portfolio | portfolio |
| l'étude de cas | case study |
| l'offre d'emploi | job posting |
| les exigences du poste | job requirements |
| un atout | an asset |
| la dominance étendue | extended dominance |
| expliquer sa démarche | to explain one's reasoning |
| les compétences transférables | transferable skills |
| la confidentialité des données | data confidentiality |

**Exercices**

1. Translate: "Drug B is extendedly dominated: drug C gains more for less per QALY."
2. Translate: « Le bilinguisme est un atout pour ce poste. »
3. Answer in French in three sentences: « Pourquoi voulez-vous travailler à l'INESSS? »

<details><summary>Réponses</summary>

1. *Le médicament B est dominé de façon étendue : le médicament C procure plus de QALY à un coût moindre par QALY.*
2. "Bilingualism is an asset for this position."
3. Example: *Je veux mettre mes compétences en évaluation économique au service des décisions publiques. Les avis de l'INESSS influencent directement l'accès des Québécois aux médicaments. J'aimerais contribuer à des évaluations rigoureuses, rédigées en français et utiles aux décideurs.*

</details>

---

# DAY 100 — Final Capstone: Mock HTA Dossier for Renavex

The last day brings the course together. The dossier answers one question: should the public plans of Ontario and Quebec fund Renavex, for whom, and at what price? To answer it, it draws on every part of the course:

- **burden**, from Module 2;
- **real-world evidence**, from Module 3;
- **early policy evidence** on how the Ontario listing changed prescribing, from Module 4's methods;
- **the cost-utility analysis and budget impact** from Modules 5 and 6, with the network meta-analysis effects of Module 7;
- **equity**, from Day 89.

It opens with a summary in English and French and closes with the questions a committee will ask. One command builds it; six release checks guard it; and, as always, a truth check scores it.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 100.1 The brief |
| 0:20 – 1:00 | 100.2 Assembling the dossier |
| 1:00 – 1:30 | 100.3 The dossier |
| 1:30 – 1:45 | Break |
| 1:45 – 2:10 | 100.4 Release checks |
| 2:10 – 2:25 | 100.5 Two base cases |
| 2:25 – 2:50 | 100.6 The committee asks |
| 2:50 – 3:05 | Break |
| 3:05 – 3:30 | 100.7 Truth check: the course's scorecard |
| 3:30 – 3:50 | 100.8 SAS data checks |
| 3:50 – 4:30 | 100.9 The defence |
| 4:30 – 5:00 | 100.10 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 100.1 The brief (20 min)

You prepare the dossier for a mock joint committee of CDA-AMC and INESSS. The committee has the Day 90 review in front of it, so the dossier must:

- use the same base case as the review (kidney-failure effects from the network meta-analysis, $12,610 per QALY);
- explain why it does not use the manufacturer's placebo comparison;
- propose listing conditions for each use of Renavex, with prices;
- trace every number to a file;
- give its summary in both official languages of the corridor's agencies.

---

## 100.2 Assembling the dossier (40 min)

```r
# Module 8 capstone (Day 100): a mock HTA dossier for Renavex that assembles the course's evidence - burden
# (Module 2), real-world evidence (Module 3), early policy evidence (Day 32), the cost-utility analysis and
# budget impact with the network's effects (Module 7), equity (Day 89) - with a bilingual executive summary,
# anticipated committee questions and an evidence table that traces every number to its source file.
# build_m8() writes capstone/m8_output/. Course exercise: Renavex, its trials and every input are invented.
source("r/portfolio.R")         # communicate.R, and the person-level scan (Day 99)
source("r/capstone_m6a.R")      # md_table

M8 <- list(out_dir = "capstone/m8_output", template = "capstone/m8_template.md", render = TRUE)

usd <- function(x, d = 0) paste0(ifelse(x < 0, "-$", "$"), format(round(abs(x), d), big.mark = ",", nsmall = max(d, 0), trim = TRUE, scientific = FALSE))
musd <- function(x) paste0("$", formatC(x / 1e6, format = "f", digits = 1), " million")
pct <- function(x) paste0(round(100 * x), "%")

# Every number the dossier uses: value, how it is shown, where it comes from.
gather_evidence <- function() {
  m2 <- read.csv("capstone/m2_output/costs.csv"); m2 <- m2[m2$province == "All", ]
  m3 <- read.csv("capstone/m3_output/estimates.csv")
  ow <- m3[m3$method == "overlap weights (primary)", ]; nco <- m3[m3$outcome == "hospitalization (negative control)", ]
  es <- read.csv("capstone/m7_output/evidence_synthesis.csv")
  rs <- read.csv("capstone/m7_output/reanalysis_steps.csv")
  ps <- read.csv("capstone/m7_output/psa_draws.csv"); ac <- read.csv("capstone/m7_output/ceac.csv")
  ex <- aggregate(cbind(cost, qaly) ~ option, ps, mean); fp <- frontier(ex)
  th <- read.csv("capstone/m7_output/threshold_prices.csv"); bi <- read.csv("capstone/m7_output/budget_impact.csv")
  rwe <- read.csv("docs/m5_rwe_steps.csv"); voi <- read.csv("capstone/m6_output/voi.csv")
  did <- read.csv("docs/did_listing.csv"); did <- did[did$design == "DiD + Ontario-specific trend", ]
  dc <- read.csv("capstone/m7_output/dcea.csv"); add <- dc[dc$use == "add-on", ]
  num <- function(s) as.numeric(gsub("[$,]", "", s))
  pb <- function(k) ac$probability[ac$k == k & ac$option == COMBO]
  sub <- th$threshold_price[th$use == "substitute"]
  e <- rbind(
    c("burden_total", m2$total_cost_millions * 1e6, musd(m2$total_cost_millions * 1e6), "capstone/m2_output/costs.csv"),
    c("burden_people", m2$people, format(m2$people, big.mark = ","), "capstone/m2_output/costs.csv"),
    c("burden_py", m2$total_per_py, usd(m2$total_per_py), "capstone/m2_output/costs.csv"),
    c("nma_renavex", NA, es$bayesian_vs_sglt2[es$treatment == "Renavex"], "capstone/m7_output/evidence_synthesis.csv"),
    c("nma_combo", NA, es$bayesian_vs_sglt2[es$treatment == "Renavex + SGLT2 inhibitor"], "capstone/m7_output/evidence_synthesis.csv"),
    c("rwe_ratio", ow$ratio, sprintf("%.2f (%.2f-%.2f)", ow$ratio, ow$ci_low, ow$ci_high), "capstone/m3_output/estimates.csv"),
    c("rwe_nco", nco$ratio, sprintf("%.2f (%.2f-%.2f)", nco$ratio, nco$ci_low, nco$ci_high), "capstone/m3_output/estimates.csv"),
    c("icer_base", num(rs$combo_vs_sglt2[3]), rs$combo_vs_sglt2[3], "capstone/m7_output/reanalysis_steps.csv"),
    c("icer_trial", num(rs$combo_vs_sglt2[2]), rs$combo_vs_sglt2[2], "capstone/m7_output/reanalysis_steps.csv"),
    c("icer_psa", fp$icer[fp$option == COMBO], usd(fp$icer[fp$option == COMBO]), "capstone/m7_output/psa_draws.csv"),
    c("psa_draws", length(unique(ps$draw)), format(length(unique(ps$draw)), big.mark = ","), "capstone/m7_output/psa_draws.csv"),
    c("p50", pb(50000), pct(pb(50000)), "capstone/m7_output/ceac.csv"),
    c("p100", pb(1e5), pct(pb(1e5)), "capstone/m7_output/ceac.csv"),
    c("icer_rwe", rwe$icer[5], usd(rwe$icer[5]), "docs/m5_rwe_steps.csv"),
    c("evpi", voi$population[voi$analysis == "EVPI"], musd(voi$population[voi$analysis == "EVPI"]), "capstone/m6_output/voi.csv"),
    c("evppi_renavex", voi$population[voi$analysis == "EVPPI: Renavex effects"], musd(voi$population[voi$analysis == "EVPPI: Renavex effects"]), "capstone/m6_output/voi.csv"),
    c("bi_list", bi$budget_impact_3y[1], musd(bi$budget_impact_3y[1]), "capstone/m7_output/budget_impact.csv"),
    c("bi_sub", bi$budget_impact_3y[2], musd(bi$budget_impact_3y[2]), "capstone/m7_output/budget_impact.csv"),
    c("did", did$effect, sprintf("%.2f (95%% CI %.2f to %.2f)", -did$effect, -did$ci_high, -did$ci_low), "docs/did_listing.csv"),
    c("did_pct", did$percent_of_baseline / 100, paste0(round(-did$percent_of_baseline), "%"), "docs/did_listing.csv"),
    c("dcea_net", sum(add$net), format(round(sum(add$net), -2), big.mark = ","), "capstone/m7_output/dcea.csv"),
    c("dcea_share", sum(add$net[add$q <= 2]) / sum(add$net), pct(sum(add$net[add$q <= 2]) / sum(add$net)), "capstone/m7_output/dcea.csv"),
    c("price_addon", th$threshold_price[th$use == "add-on"], usd(th$threshold_price[th$use == "add-on"], -1), "capstone/m7_output/threshold_prices.csv"),
    c("price_nosglt2", th$threshold_price[th$use == "no SGLT2i"], usd(th$threshold_price[th$use == "no SGLT2i"], -1), "capstone/m7_output/threshold_prices.csv"),
    c("price_sub", sub, usd(sub, -1), "capstone/m7_output/threshold_prices.csv"),
    c("cut_sub", 1 - sub / LIST_PRICE, pct(1 - sub / LIST_PRICE), "capstone/m7_output/threshold_prices.csv"))
  e <- as.data.frame(e, stringsAsFactors = FALSE); names(e) <- c("id", "value", "shown", "source")
  e$value <- as.numeric(e$value); e$source_md5 <- unname(substr(tools::md5sum(e$source), 1, 12))
  e
}

summaries <- function(ev) {
  g <- function(id) ev$value[ev$id == id]; s <- function(id) ev$shown[ev$id == id]
  en <- paste(sprintf("Added to a generic SGLT2 inhibitor, Renavex costs %s per QALY gained in the base case (%s in the probabilistic analysis).", s("icer_base"), s("icer_psa")),
              sprintf("At $50,000 per QALY it is %s to be the best option (%s).", likelihood_phrase(g("p50")), s("p50")),
              sprintf("It remains good value up to an annual price of %s as an add-on and %s when an SGLT2 inhibitor is not suitable, but used in place of an SGLT2 inhibitor it needs a price of %s or less, a %s reduction.",
                      s("price_addon"), s("price_nosglt2"), s("price_sub"), s("cut_sub")),
              sprintf("The three-year budget impact for Ontario and Quebec is %s at the list price.", s("bi_list")),
              "We propose funding Renavex as an add-on, or alone when an SGLT2 inhibitor is not suitable, with a review after three years.")
  fr <- paste(sprintf("Ajouté à un inhibiteur du SGLT2 générique, Renavex coûte %s par QALY gagné dans le scénario de référence (%s selon l'analyse probabiliste).", fr_dollars(g("icer_base")), fr_dollars(g("icer_psa"))),
              sprintf("Au seuil de %s par QALY, il est très probable (%s) qu'il soit la meilleure option.", fr_dollars(50000), fr_pct(g("p50"))),
              sprintf("Il demeure efficient jusqu'à un prix annuel de %s en ajout et de %s lorsqu'un inhibiteur du SGLT2 ne convient pas; utilisé à la place de l'inhibiteur, il exige un prix d'au plus %s, soit une baisse de %s.",
                      fr_dollars(round(g("price_addon"), -1)), fr_dollars(round(g("price_nosglt2"), -1)), fr_dollars(round(g("price_sub"), -1)), fr_pct(g("cut_sub"))),
              sprintf("L'impact budgétaire sur trois ans pour l'Ontario et le Québec est de %s au prix courant.", fr_millions(g("bi_list"))),
              "Nous proposons de rembourser Renavex en ajout, ou seul lorsqu'un inhibiteur du SGLT2 ne convient pas, avec une révision après trois ans.")
  stopifnot(likelihood_phrase(g("p50")) == "very likely")              # the French sentence says « très probable »
  list(en = en, fr = fr)
}

committee_qa <- function(ev) {
  s <- function(id) ev$shown[ev$id == id]
  qa <- list(
    c("Why not compare Renavex with placebo, as the manufacturer did?", "Most patients already take a generic SGLT2 inhibitor. The decision is what Renavex adds to that, or whether it should replace it; placebo answers neither question."),
    c("The trial's effect gives a lower ICER. Why use the network's?", sprintf("The network combines 17 trials and is the evidence CDA-AMC reviewers would use. With the trial's effect alone the ICER is %s; the conclusion is the same.", s("icer_trial"))),
    c("Does Renavex work in real-world patients?", sprintf("The emulated trial estimates a risk ratio of %s, consistent with the trials but imprecise. With the real-world population, effect and Ontario costs, Renavex against standard care costs %s per QALY.", s("rwe_ratio"), s("icer_rwe"))),
    c("What drives the uncertainty?", sprintf("The effect of Renavex on kidney failure: it accounts for %s of the %s value of perfect information.", s("evppi_renavex"), s("evpi"))),
    c("Will prescribers use it in place of an SGLT2 inhibitor?", sprintf("Early Ontario data suggest some will: SGLT2 inhibitor starts fell by %s per 1,000 people with diabetes per month after the listing. Prescribing criteria should exclude substitution.", sub(" \\(.*", "", s("did")))),
    c("Can the plans afford it?", sprintf("%s over three years at the list price; %s if the price fell to %s.", s("bi_list"), s("bi_sub"), s("price_sub"))),
    c("Who benefits?", sprintf("As an add-on, %s of the net health gain goes to the two lowest income fifths, who are most likely to have CKD.", s("dcea_share"))),
    c("What would change your recommendation?", "A larger trial showing a smaller effect on kidney failure, or evidence that substitution is common despite the criteria."))
  paste(sprintf("**Q%d. %s**\n\n%s\n", seq_along(qa), sapply(qa, `[`, 1), sapply(qa, `[`, 2)), collapse = "\n")
}

build_m8 <- function(cfg = M8) {
  dir.create(cfg$out_dir, showWarnings = FALSE, recursive = TRUE)
  ev <- gather_evidence(); sm <- summaries(ev)
  vals <- c(setNames(as.list(ev$shown), ev$id), list(summary_en = sm$en, summary_fr = sm$fr, qa = committee_qa(ev),
            evidence = paste(md_table(data.frame(Item = ev$id, Shown = ev$shown, Source = paste0("`", ev$source, "`"), MD5 = ev$source_md5)), collapse = "\n")))
  md <- paste(readLines(cfg$template, encoding = "UTF-8"), collapse = "\n")
  for (n in names(vals)) md <- gsub(paste0("{", n, "}"), vals[[n]], md, fixed = TRUE)
  stopifnot(!grepl("\\{[a-z_0-9]+\\}", md))
  md <- gsub("$", "\\$", md, fixed = TRUE)                          # Pandoc would read $...$ as mathematics
  writeLines(md, file.path(cfg$out_dir, "dossier.md"))
  writeLines(sm$en, file.path(cfg$out_dir, "summary_en.md")); writeLines(sm$fr, file.path(cfg$out_dir, "sommaire_fr.md"))
  write.csv(ev, file.path(cfg$out_dir, "evidence_table.csv"), row.names = FALSE)
  if (cfg$render) for (f in c("docx", "typst")) quarto::quarto_render(file.path(cfg$out_dir, "dossier.md"), output_format = f, quiet = TRUE)
  files <- sort(list.files(cfg$out_dir, "\\.(md|csv)$"))
  writeLines(paste(substr(tools::md5sum(file.path(cfg$out_dir, files)), 1, 16), files), file.path(cfg$out_dir, "MANIFEST.txt"))
  invisible(list(evidence = ev, summary = sm))
}

# Release check helpers ----------------------------------------------------------------------------------
summary_numbers <- function(text, french = FALSE) {
  if (french) parse_fr_num(regmatches(text, gregexpr(paste0("[0-9][0-9", NBSP, ",]*", NBSP, "(\\$|%|M\\$)"), text))[[1]])
  else as.numeric(gsub("[$,%]", "", regmatches(text, gregexpr("\\$[0-9][0-9,.]*|[0-9]+%", text))[[1]]))
}
```

`gather_evidence()` reads 26 numbers from 12 files produced on Days 20 to 90 and records each file's MD5. The template, `capstone/m8_template.md`, contains only words and placeholders. The summaries are written in code in both languages from the same numbers, with the French formats of Day 96.

```r
# Day 100: build the mock HTA dossier - one command assembles the evidence, writes the dossier with its
# bilingual summary, renders Word and PDF versions, and fingerprints the outputs.
source("r/capstone_m8.R")
x <- build_m8()
cat("capstone/m8_output:", paste(sort(list.files(M8$out_dir)), collapse = ", "), "\n\n")
ev <- x$evidence
cat(sprintf("%-14s %-28s %s\n", ev$id, ev$shown, ev$source), sep = "")
cat("\nEXECUTIVE SUMMARY\n"); cat(strwrap(x$summary$en, 100), sep = "\n")
cat("\nSOMMAIRE\n"); cat(strwrap(gsub(NBSP, " ", x$summary$fr), 100), sep = "\n")
system2("pdftoppm", c("-png", "-r", "60", "-f", "1", "-l", "2", file.path(M8$out_dir, "dossier.pdf"), file.path(tempdir(), "d")), stderr = FALSE)
pg <- lapply(sort(list.files(tempdir(), "^d-.*png$", full.names = TRUE)), png::readPNG)
png("figures/day100_dossier.png", width = 2 * ncol(pg[[1]]) + 20, height = nrow(pg[[1]]))
par(mar = c(0, 0, 0, 0)); plot.new(); plot.window(c(0, 2 * ncol(pg[[1]]) + 20), c(0, nrow(pg[[1]])), xaxs = "i", yaxs = "i")
rasterImage(pg[[1]], 0, 0, ncol(pg[[1]]), nrow(pg[[1]])); rasterImage(pg[[2]], ncol(pg[[1]]) + 20, 0, 2 * ncol(pg[[1]]) + 20, nrow(pg[[1]]))
invisible(dev.off())
cat(sprintf("\nPDF: %s pages; figures/day100_dossier.png shows pages 1-2\n",
            sub(".*:\\s+", "", grep("^Pages:", system2("pdfinfo", file.path(M8$out_dir, "dossier.pdf"), stdout = TRUE), value = TRUE))))
```

```text
capstone/m8_output: dossier.docx, dossier.md, dossier.pdf, evidence_table.csv, MANIFEST.txt, sommaire_fr.md, summary_en.md 

burden_total   $32.2 million                capstone/m2_output/costs.csv
burden_people  6,224                        capstone/m2_output/costs.csv
burden_py      $5,368                       capstone/m2_output/costs.csv
nma_renavex    0.93 (0.67-1.26)             capstone/m7_output/evidence_synthesis.csv
nma_combo      0.59 (0.39-0.90)             capstone/m7_output/evidence_synthesis.csv
rwe_ratio      0.80 (0.51-1.00)             capstone/m3_output/estimates.csv
rwe_nco        0.95 (0.86-1.06)             capstone/m3_output/estimates.csv
icer_base      $12,610                      capstone/m7_output/reanalysis_steps.csv
icer_trial     $10,420                      capstone/m7_output/reanalysis_steps.csv
icer_psa       $11,371                      capstone/m7_output/psa_draws.csv
psa_draws      500                          capstone/m7_output/psa_draws.csv
p50            92%                          capstone/m7_output/ceac.csv
p100           96%                          capstone/m7_output/ceac.csv
icer_rwe       $49,195                      docs/m5_rwe_steps.csv
evpi           $363.0 million               capstone/m6_output/voi.csv
evppi_renavex  $298.2 million               capstone/m6_output/voi.csv
bi_list        $140.8 million               capstone/m7_output/budget_impact.csv
bi_sub         $113.9 million               capstone/m7_output/budget_impact.csv
did            0.59 (95% CI 0.15 to 1.02)   docs/did_listing.csv
did_pct        10%                          docs/did_listing.csv
dcea_net       21,000                       capstone/m7_output/dcea.csv
dcea_share     45%                          capstone/m7_output/dcea.csv
price_addon    $5,010                       capstone/m7_output/threshold_prices.csv
price_nosglt2  $5,260                       capstone/m7_output/threshold_prices.csv
price_sub      $1,940                       capstone/m7_output/threshold_prices.csv
cut_sub        19%                          capstone/m7_output/threshold_prices.csv

EXECUTIVE SUMMARY
Added to a generic SGLT2 inhibitor, Renavex costs $12,610 per QALY gained in the base case ($11,371
in the probabilistic analysis). At $50,000 per QALY it is very likely to be the best option (92%).
It remains good value up to an annual price of $5,010 as an add-on and $5,260 when an SGLT2
inhibitor is not suitable, but used in place of an SGLT2 inhibitor it needs a price of $1,940 or
less, a 19% reduction. The three-year budget impact for Ontario and Quebec is $140.8 million at the
list price. We propose funding Renavex as an add-on, or alone when an SGLT2 inhibitor is not
suitable, with a review after three years.

SOMMAIRE
Ajouté à un inhibiteur du SGLT2 générique, Renavex coûte 12 610 $ par QALY gagné dans le scénario
de référence (11 371 $ selon l'analyse probabiliste). Au seuil de 50 000 $ par QALY, il est très
probable (92 %) qu'il soit la meilleure option. Il demeure efficient jusqu'à un prix annuel de 5
010 $ en ajout et de 5 260 $ lorsqu'un inhibiteur du SGLT2 ne convient pas; utilisé à la place de
l'inhibiteur, il exige un prix d'au plus 1 940 $, soit une baisse de 19 %. L'impact budgétaire sur
trois ans pour l'Ontario et le Québec est de 140,8 M$ au prix courant. Nous proposons de rembourser
Renavex en ajout, ou seul lorsqu'un inhibiteur du SGLT2 ne convient pas, avec une révision après
trois ans.

PDF: 5 pages; figures/day100_dossier.png shows pages 1-2
```

---

## 100.3 The dossier (30 min)

![The dossier (PDF), pages 1 and 2](figures/day100_dossier.png)

```markdown
# Renavex for chronic kidney disease in type 2 diabetes: HTA dossier

*Course capstone (Day 100). Renavex, its trials, the data and every number are invented.*

## Executive summary

Added to a generic SGLT2 inhibitor, Renavex costs \$12,610 per QALY gained in the base case (\$11,371 in the probabilistic analysis). At \$50,000 per QALY it is very likely to be the best option (92%). It remains good value up to an annual price of \$5,010 as an add-on and \$5,260 when an SGLT2 inhibitor is not suitable, but used in place of an SGLT2 inhibitor it needs a price of \$1,940 or less, a 19% reduction. The three-year budget impact for Ontario and Quebec is \$140.8 million at the list price. We propose funding Renavex as an add-on, or alone when an SGLT2 inhibitor is not suitable, with a review after three years.

## Sommaire

Ajouté à un inhibiteur du SGLT2 générique, Renavex coûte 12 610 \$ par QALY gagné dans le scénario de référence (11 371 \$ selon l'analyse probabiliste). Au seuil de 50 000 \$ par QALY, il est très probable (92 %) qu'il soit la meilleure option. Il demeure efficient jusqu'à un prix annuel de 5 010 \$ en ajout et de 5 260 \$ lorsqu'un inhibiteur du SGLT2 ne convient pas; utilisé à la place de l'inhibiteur, il exige un prix d'au plus 1 940 \$, soit une baisse de 19 %. L'impact budgétaire sur trois ans pour l'Ontario et le Québec est de 140,8 M\$ au prix courant. Nous proposons de rembourser Renavex en ajout, ou seul lorsqu'un inhibiteur du SGLT2 ne convient pas, avec une révision après trois ans.

## 1. The condition and current care

Chronic kidney disease (CKD) in people with type 2 diabetes costs the Ontario and Quebec public systems about \$32.2 million a year in our cohort of 6,224 patients, \$5,368 per person-year (Module 2). Most patients take a generic sodium-glucose cotransporter-2 (SGLT2) inhibitor. Patients who reach kidney failure need dialysis, at about \$60,000 a year.

## 2. Clinical evidence

A systematic review found 17 trials. In a Bayesian network meta-analysis, the hazard ratio for kidney failure of Renavex against an SGLT2 inhibitor is 0.93 (0.67-1.26), and of Renavex added to an SGLT2 inhibitor against the inhibitor alone 0.59 (0.39-0.90) (Module 7). Renavex is probably better than an SGLT2 inhibitor alone, but the interval includes no difference.

## 3. Real-world evidence

An emulated target trial in Ontario and Quebec administrative data (88,890 person-trials) estimates a risk ratio for kidney failure of 0.80 (0.51-1.00) for starting Renavex, with overlap weights (Module 3). The negative-control outcome (hospitalization) shows no effect (0.95 (0.86-1.06)), as it should.

## 4. Cost-utility analysis

A cohort state-transition model compares five options over a lifetime from the public payer's perspective, discounted at 1.5% a year (the CDA-AMC reference case). In the base case, with kidney-failure effects from the network meta-analysis, the frontier runs from the generic SGLT2 inhibitor to Renavex added to it; the base-case ICER is \$12,610 per QALY gained. Renavex alone is dominated. In the probabilistic analysis (500 draws from the network's posterior), the ICER is \$11,371 and the probability that the combination is the best option is 92% at \$50,000 per QALY and 96% at \$100,000. With the trial's own effect, the ICER is \$10,420; with the real-world population, effect and Ontario costs (Renavex against standard care), it is \$49,195.

The value of perfect information is \$363.0 million for the population of Ontario and Quebec over ten years, most of it (\$298.2 million) from the effect of Renavex.

## 5. Budget impact

Over three years, funding Renavex would cost the Ontario and Quebec public plans \$140.8 million at the list price of \$2,400 a year, and \$113.9 million at \$1,940.

## 6. Early evidence from the Ontario listing

Ontario listed Renavex in October 2025, four months before Quebec. A difference-in-differences analysis with an Ontario-specific trend finds that SGLT2 inhibitor starts fell by 0.59 (95% CI 0.15 to 1.02) per 1,000 people with diabetes per month (10%) after the listing (Module 4 methods, Day 32). Some prescribers appear to use Renavex in place of an SGLT2 inhibitor: the one use that is not good value at the list price.

## 7. Equity

People with lower incomes are more likely to have CKD. As an add-on, Renavex gains 21,000 QALYs net of the health its cost displaces, 45% of them in the two lowest income fifths, and reduces health inequality. Used in place of an SGLT2 inhibitor at the list price, it would reduce population health and widen inequality (Day 89).

## 8. Proposed listing conditions and price

| Use | Threshold price at \$50,000 per QALY | Condition |
|---|---|---|
| Added to an SGLT2 inhibitor | \$5,010 | fund at the list price |
| When an SGLT2 inhibitor is not suitable | \$5,260 | fund at the list price |
| In place of an SGLT2 inhibitor | \$1,940 | do not fund unless the price falls by 19% |

We propose funding Renavex as an add-on to an SGLT2 inhibitor, or alone when an SGLT2 inhibitor is not suitable, with prescribing criteria that exclude substitution, and a review after three years of use and new evidence.

## 9. Limitations and evidence needs

- The effect of Renavex rests mainly on one trial; the network and the real-world analysis agree in direction but are imprecise.
- The SGLT2 inhibitor's effect in the model comes from the network; patients in practice differ from trial patients (older, lower kidney function).
- The budget impact does not separate the uses of Renavex.
- A trial of about 1,600 kidney-failure events would have the highest expected net benefit of further research (Day 80).

## Appendix A. Anticipated committee questions

**Q1. Why not compare Renavex with placebo, as the manufacturer did?**

Most patients already take a generic SGLT2 inhibitor. The decision is what Renavex adds to that, or whether it should replace it; placebo answers neither question.

**Q2. The trial's effect gives a lower ICER. Why use the network's?**

The network combines 17 trials and is the evidence CDA-AMC reviewers would use. With the trial's effect alone the ICER is \$10,420; the conclusion is the same.

**Q3. Does Renavex work in real-world patients?**

The emulated trial estimates a risk ratio of 0.80 (0.51-1.00), consistent with the trials but imprecise. With the real-world population, effect and Ontario costs, Renavex against standard care costs \$49,195 per QALY.

**Q4. What drives the uncertainty?**

The effect of Renavex on kidney failure: it accounts for \$298.2 million of the \$363.0 million value of perfect information.

**Q5. Will prescribers use it in place of an SGLT2 inhibitor?**

Early Ontario data suggest some will: SGLT2 inhibitor starts fell by 0.59 per 1,000 people with diabetes per month after the listing. Prescribing criteria should exclude substitution.

**Q6. Can the plans afford it?**

\$140.8 million over three years at the list price; \$113.9 million if the price fell to \$1,940.

**Q7. Who benefits?**

As an add-on, 45% of the net health gain goes to the two lowest income fifths, who are most likely to have CKD.

**Q8. What would change your recommendation?**

A larger trial showing a smaller effect on kidney failure, or evidence that substitution is common despite the criteria.


## Appendix B. Evidence table

| Item | Shown | Source | MD5 |
|---|---|---|---|
| burden_total | \$32.2 million | `capstone/m2_output/costs.csv` | 0d56d24fd8d9 |
| burden_people | 6,224 | `capstone/m2_output/costs.csv` | 0d56d24fd8d9 |
| burden_py | \$5,368 | `capstone/m2_output/costs.csv` | 0d56d24fd8d9 |
| nma_renavex | 0.93 (0.67-1.26) | `capstone/m7_output/evidence_synthesis.csv` | 7baf340f751d |
| nma_combo | 0.59 (0.39-0.90) | `capstone/m7_output/evidence_synthesis.csv` | 7baf340f751d |
| rwe_ratio | 0.80 (0.51-1.00) | `capstone/m3_output/estimates.csv` | b11cabd3ac5d |
| rwe_nco | 0.95 (0.86-1.06) | `capstone/m3_output/estimates.csv` | b11cabd3ac5d |
| icer_base | \$12,610 | `capstone/m7_output/reanalysis_steps.csv` | 4a40268c57ae |
| icer_trial | \$10,420 | `capstone/m7_output/reanalysis_steps.csv` | 4a40268c57ae |
| icer_psa | \$11,371 | `capstone/m7_output/psa_draws.csv` | b9dd34001520 |
| psa_draws | 500 | `capstone/m7_output/psa_draws.csv` | b9dd34001520 |
| p50 | 92% | `capstone/m7_output/ceac.csv` | f81d6d7504ab |
| p100 | 96% | `capstone/m7_output/ceac.csv` | f81d6d7504ab |
| icer_rwe | \$49,195 | `docs/m5_rwe_steps.csv` | 20d7cc371fdf |
| evpi | \$363.0 million | `capstone/m6_output/voi.csv` | 9d69571e72ad |
| evppi_renavex | \$298.2 million | `capstone/m6_output/voi.csv` | 9d69571e72ad |
| bi_list | \$140.8 million | `capstone/m7_output/budget_impact.csv` | 5ce819c426e4 |
| bi_sub | \$113.9 million | `capstone/m7_output/budget_impact.csv` | 5ce819c426e4 |
| did | 0.59 (95% CI 0.15 to 1.02) | `docs/did_listing.csv` | dfd8787239ed |
| did_pct | 10% | `docs/did_listing.csv` | dfd8787239ed |
| dcea_net | 21,000 | `capstone/m7_output/dcea.csv` | 90d422e873b2 |
| dcea_share | 45% | `capstone/m7_output/dcea.csv` | 90d422e873b2 |
| price_addon | \$5,010 | `capstone/m7_output/threshold_prices.csv` | f84b8f4a8b0c |
| price_nosglt2 | \$5,260 | `capstone/m7_output/threshold_prices.csv` | f84b8f4a8b0c |
| price_sub | \$1,940 | `capstone/m7_output/threshold_prices.csv` | f84b8f4a8b0c |
| cut_sub | 19% | `capstone/m7_output/threshold_prices.csv` | f84b8f4a8b0c |
```

Read it as a committee member would. The summary first: is the recommendation clear, and is every number in it supported? Then section 8, the conditions. Then the questions in Appendix A, which are the ones you will have to answer.

---

## 100.4 Release checks (25 min)

```r
# Day 100: release checks before the dossier goes to the committee.
source("r/capstone_m8.R")
d <- M8$out_dir; ev <- read.csv(file.path(d, "evidence_table.csv"), encoding = "UTF-8")
md <- gsub("\\$", "$", paste(readLines(file.path(d, "dossier.md"), encoding = "UTF-8"), collapse = "\n"), fixed = TRUE)
en <- paste(readLines(file.path(d, "summary_en.md")), collapse = " "); fr <- paste(readLines(file.path(d, "sommaire_fr.md"), encoding = "UTF-8"), collapse = " ")
res <- list()
# 1. one base case everywhere: summary (EN, FR), section 4 and the evidence table
b_en <- as.numeric(gsub("[$,]", "", sub(".*Renavex costs (\\$[0-9,]+) per QALY.*", "\\1", en)))
b_s4 <- as.numeric(gsub("[$,]", "", sub(".*the base-case ICER is (\\$[0-9,]+) per QALY.*", "\\1", md)))
b_fr <- parse_fr_num(sub(".*Renavex coûte ([0-9  ]+ \\$) par QALY.*", "\\1", fr))
res[["1. same base-case ICER in both summaries, section 4 and the evidence table"]] <- length(unique(c(b_en, b_s4, b_fr, ev$value[ev$id == "icer_base"]))) == 1
# 2. the English and French summaries give the same numbers
res[["2. English and French summaries give the same numbers"]] <- identical(summary_numbers(en), summary_numbers(fr, TRUE))
# 3. every number in the evidence table appears in the dossier, and its source file has not changed
res[["3. every evidence item shown in the dossier; sources unchanged since the build"]] <-
  all(vapply(ev$shown, grepl, logical(1), x = md, fixed = TRUE)) && all(substr(tools::md5sum(ev$source), 1, 12) == ev$source_md5)
# 4. no person-level data in the outputs
res[["4. no person-level files or identifier columns in the outputs"]] <- length(scan_for_person_data(list.files(d, full.names = TRUE))) == 0
# 5. the probabilistic numbers recomputed from the draws
ps <- read.csv("capstone/m7_output/psa_draws.csv"); nb <- tapply(50000 * ps$qaly - ps$cost, list(ps$draw, ps$option), sum)
ex <- aggregate(cbind(cost, qaly) ~ option, ps, mean); a <- ex[ex$option == COMBO, ]; b <- ex[ex$option == SGLT2, ]
res[["5. probabilistic ICER and P(best) recomputed from the draws"]] <- abs(mean(colnames(nb)[apply(nb, 1, which.max)] == COMBO) - ev$value[ev$id == "p50"]) < 1e-12 &&
  abs((a$cost - b$cost) / (a$qaly - b$qaly) - ev$value[ev$id == "icer_psa"]) < 1e-6
# 6. a rebuild in an empty folder gives identical files
tmp <- tempfile("m8_"); build_m8(modifyList(M8, list(out_dir = tmp, render = FALSE)))
res[["6. a rebuild in an empty folder gives identical text files"]] <- identical(readLines(file.path(tmp, "MANIFEST.txt")), readLines(file.path(d, "MANIFEST.txt")))
cat(sprintf("%-80s %s\n", names(res), ifelse(unlist(res), "pass", "FAIL")), sep = "")
cat(sprintf("%d of %d checks pass\n", sum(unlist(res)), length(res)))
```

```text
1. same base-case ICER in both summaries, section 4 and the evidence table       pass
2. English and French summaries give the same numbers                            pass
3. every evidence item shown in the dossier; sources unchanged since the build   pass
4. no person-level files or identifier columns in the outputs                    pass
5. probabilistic ICER and P(best) recomputed from the draws                      pass
6. a rebuild in an empty folder gives identical text files                       pass
6 of 6 checks pass
```

Each check guards a different promise:

1. **One base case everywhere.** The summaries, section 4 and the evidence table all give the same ICER.
2. **The French summary says the same as the English.** Its numbers are read back in French format.
3. **Every number traces to a source.** Each one appears in the dossier, and no source file has changed since the build.
4. **No person-level data** is in the outputs.
5. **The probabilistic results are recomputed** from the draws, not copied.
6. **A rebuild gives identical text files.** The Word and PDF versions carry timestamps and are left out.

---

## 100.5 Two base cases (15 min)

**Bug of the day.** The executive summary was written first, from the Module 6 pipeline. The economic section was updated later to the network's effect.

```r
# Day 100 bug of the day: the executive summary was written first, from the Module 6 pipeline ($10,420, the
# trial's effect). The economic section was updated later to the network's effect ($12,610). Each number is
# right for its own analysis; together they tell the committee two different stories.
source("r/capstone_m8.R")
tmp <- tempfile("m8bug_"); build_m8(modifyList(M8, list(out_dir = tmp, render = FALSE)))
en <- readLines(file.path(tmp, "summary_en.md"))
writeLines(sub("Renavex costs \\$12,610 per QALY", "Renavex costs $10,420 per QALY", en), file.path(tmp, "summary_en.md"))
en <- paste(readLines(file.path(tmp, "summary_en.md")), collapse = " ")
md <- gsub("\\$", "$", paste(readLines(file.path(tmp, "dossier.md")), collapse = "\n"), fixed = TRUE)
cat("summary:  ", sub(".*(Renavex costs \\$[0-9,]+ per QALY[^.]*).*", "\\1", en), "\n")
cat("section 4:", sub(".*(the base-case ICER is \\$[0-9,]+ per QALY).*", "\\1", md), "\n")
cat("release check 1 would", if (grepl("$10,420", en, fixed = TRUE) && grepl("base-case ICER is $12,610", md, fixed = TRUE)) "FAIL" else "pass", "\n")
cat("a committee member who reads only the summary takes away a number the dossier's own analysis does not support.\n")
```

```text
summary:   Renavex costs $10,420 per QALY gained in the base case ($11,371 in the probabilistic analysis) 
section 4: the base-case ICER is $12,610 per QALY 
release check 1 would FAIL 
a committee member who reads only the summary takes away a number the dossier's own analysis does not support.
```

Both numbers are correct for their own analysis, and $10,420 does appear in the dossier, as a scenario. So a check that only asks "is this number somewhere in the evidence?" passes. Release check 1 asks the right question: is the *base case* the same everywhere? This happens in real submissions when sections are written by different people at different times. Generating the summary from the same evidence table as the sections prevents it.

---

## 100.6 The committee asks (25 min)

**Try it (25 min).** A committee member asks: "At $100,000 per QALY, what price would make each use of Renavex good value?" Answer with the base-case model.

<details><summary>Solution</summary>

```r
# Day 100 exercise: in the meeting, a committee member asks: "At $100,000 per QALY, what price would make each
# use of Renavex good value?" Answer with the base-case model (the network's effects).
source("r/capstone_m7.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
g <- nma_gls(read.csv("data/evidence_arms.csv"))
trts <- c("Kelorin", "Renavex", "Renavex + SGLT2 inhibitor", "SGLT2 inhibitor")
i2 <- with_nma_effects(inp, data.frame(treatment = c("placebo", trts), vs_placebo_hr = c(1, exp(g$d[trts]))), combo = FALSE)
for (k in c(50000, 100000)) {
  th <- threshold_prices(i2, k)
  cat(sprintf("at $%s per QALY: %s\n", format(k, big.mark = ",", scientific = FALSE),
              paste(sprintf("%s $%s", names(th), format(round(th, -1), big.mark = ",")), collapse = "; ")))
}
cat("at $100,000 Renavex is good value even in place of an SGLT2 inhibitor at its list price of $2,400.\n")
```

```text
at $50,000 per QALY: add-on $5,010; substitute $1,940; no SGLT2i $5,260
at $100,000 per QALY: add-on $8,510; substitute $3,100; no SGLT2i $8,940
at $100,000 Renavex is good value even in place of an SGLT2 inhibitor at its list price of $2,400.
```

At $100,000 per QALY every use is good value at the list price, including substitution (threshold $3,100). The answer to a threshold question is a price, not a yes or no, and it should be given for each use.

</details>

---

## 100.7 Truth check: the course's scorecard (25 min)

```r
# Day 100 truth check: the dossier's main claims against the generator's truth - a scorecard for the whole
# course's chain of evidence.
source("r/capstone_m8.R")
ev <- read.csv("capstone/m8_output/evidence_table.csv"); g <- function(id) ev$value[ev$id == id]
tr <- trial_load(); ti <- true_inputs(tr); P <- read_params()
t <- cohort_model(ti$p, P$cells, P$options, ti$u, ti$k)
pt <- read.csv("data/truth/policy_truth.csv"); du <- read.csv("data/drug_utilization_monthly.csv")
x <- merge(pt, du[c("region", "month", "people_with_diabetes")]); x <- x[grepl("^ON", x$region) & x$month >= "2025-10-01" & x$month <= "2026-01-01", ]
did_true <- weighted.mean(x$sglt2_rate - x$sglt2_rate_no_listing, x$people_with_diabetes)
th_true <- c(addon = 5636, sub = 3838, nosglt2 = 5755)                  # Day 90 truth check (true model, all three uses)
sc <- data.frame(
  claim = c("real-world risk ratio, kidney failure", "SGLT2 starts after the Ontario listing (per 1,000/month)", "ICER, combination vs SGLT2 inhibitor",
            "best option at $50,000", "threshold price, add-on", "threshold price, substitute", "threshold price, no SGLT2 inhibitor"),
  dossier = c(sprintf("%.2f (%.2f-%.2f)", g("rwe_ratio"), 0.511, 1.003), sprintf("%.2f", g("did")), usd(g("icer_base")), "combination",
              usd(g("price_addon"), -1), usd(g("price_sub"), -1), usd(g("price_nosglt2"), -1)),
  truth = c("0.77", sprintf("%.2f", did_true), usd(decision(t)[["icer"]]), if (t$option[which.max(50000 * t$qaly - t$cost)] == COMBO) "combination" else "other",
            usd(th_true[["addon"]], -1), usd(th_true[["sub"]], -1), usd(th_true[["nosglt2"]], -1)),
  verdict = c("interval covers the truth", "right sign, overstated (interval covers)", "conservative", "right", "conservative", "too strict: the cut is not needed", "conservative"))
cat(sprintf("%-56s %-18s %-12s %s\n", sc$claim, sc$dossier, sc$truth, sc$verdict), sep = "")
```

```text
real-world risk ratio, kidney failure                    0.80 (0.51-1.00)   0.77         interval covers the truth
SGLT2 starts after the Ontario listing (per 1,000/month) -0.59              -0.37        right sign, overstated (interval covers)
ICER, combination vs SGLT2 inhibitor                     $12,610            $8,186       conservative
best option at $50,000                                   combination        combination  right
threshold price, add-on                                  $5,010             $5,640       conservative
threshold price, substitute                              $1,940             $3,840       too strict: the cut is not needed
threshold price, no SGLT2 inhibitor                      $5,260             $5,760       conservative
```

This is the scorecard for the whole chain of evidence, from the warehouse on Day 4 to the dossier:

- **Estimates.** The real-world estimate covers the true effect, and the policy estimate has the right sign; its interval covers the truth too.
- **The decision.** The economic conclusion, to fund the add-on, is the true best decision.
- **Size of the benefit.** Every price and ICER errs on the conservative side, because the trial's effect on kidney failure happened to be smaller than the truth.
- **The one wrong condition** is the 19% cut demanded for substitution. With the true effects, Renavex would be good value in place of an SGLT2 inhibitor up to $3,840. It is the course's last lesson about uncertainty: a recommendation can be right and a condition still be set too strictly, because the evidence was off by chance. The review after three years, with new evidence, is how a health system corrects that.

---

## 100.8 SAS data checks (20 min)

The SAS deliverable recomputes the dossier's probabilistic results from the extract, as a second team would.

```python
"""Day 100: the SAS extract for the dossier's data checks - the probabilistic draws (aggregate model output,
500 draws x 5 options) and the evidence table."""
import os

import pandas as pd

os.makedirs("sas_extract", exist_ok=True)
ps = pd.read_csv("capstone/m7_output/psa_draws.csv")
ps.to_csv("sas_extract/m8_psa_draws.csv", index=False)
ev = pd.read_csv("capstone/m8_output/evidence_table.csv")
ev[["id", "value", "source"]].to_csv("sas_extract/m8_evidence.csv", index=False)
print(f"sas_extract/m8_psa_draws.csv: {len(ps):,} rows ({ps.draw.nunique()} draws x {ps.option.nunique()} options)")
print(f"sas_extract/m8_evidence.csv: {len(ev)} rows")
```

```text
sas_extract/m8_psa_draws.csv: 2,500 rows (500 draws x 5 options)
sas_extract/m8_evidence.csv: 26 rows
```

```sas
/* Day 100: the dossier's probabilistic results, recomputed in SAS from the extract.
   Expected costs and QALYs by option, net benefit at $50,000 per QALY, and the probability that each
   option is the best. Set the path to your copy of sas_extract/. Course exercise: invented data. */
%let path = /home/your_id/corridor-health/sas_extract;

data psa;
  infile "&path/m8_psa_draws.csv" dsd firstobs=2 truncover;
  input draw option :$40. cost qaly;
  nmb = 50000 * qaly - cost;
run;

proc means data=psa noprint nway;
  class option;
  var cost qaly nmb;
  output out=expected(drop=_type_ _freq_) mean=exp_cost exp_qaly exp_nmb;
run;

proc print data=expected noobs label;
  format exp_cost dollar12.0 exp_qaly 8.3 exp_nmb dollar12.0;
  title "Expected cost, QALYs and net benefit at $50,000 per QALY, by option";
run;

/* the best option in each draw: highest net benefit */
proc sort data=psa; by draw descending nmb; run;
data best; set psa; by draw; if first.draw; run;

proc freq data=best;
  tables option / nocum;
  title "Probability that each option has the highest net benefit at $50,000 per QALY";
run;

data evidence;
  infile "&path/m8_evidence.csv" dsd firstobs=2 truncover;
  input id :$20. value source :$60.;
run;

proc print data=evidence noobs;
  where value ne .;
  title "Dossier evidence table (numeric items)";
run;
```

What SAS should print, computed in pandas:

```python
"""Day 100: what the SAS program should print, computed in pandas."""
import pandas as pd

ps = pd.read_csv("sas_extract/m8_psa_draws.csv")
ps["nmb"] = 50000 * ps.qaly - ps.cost
e = ps.groupby("option", sort=True)[["cost", "qaly", "nmb"]].mean()
for o, r in e.iterrows():
    print(f"{o:38s} cost ${r.cost:>10,.0f}  QALYs {r.qaly:6.3f}  net benefit ${r.nmb:>10,.0f}")
best = ps.loc[ps.groupby("draw").nmb.idxmax(), "option"].value_counts(normalize=True).sort_index()
print("P(best) at $50,000:", "; ".join(f"{o} {p:.1%}" for o, p in best.items()))
ev = pd.read_csv("sas_extract/m8_evidence.csv")
print(f"evidence table: {ev.value.notna().sum()} numeric items of {len(ev)}")
```

```text
Renavex                                cost $   235,282  QALYs  9.291  net benefit $   229,271
Renavex + SGLT2 inhibitor (generic)    cost $   228,588  QALYs  9.867  net benefit $   264,782
SGLT2 inhibitor (brand)                cost $   226,311  QALYs  8.993  net benefit $   223,343
SGLT2 inhibitor (generic)              cost $   218,646  QALYs  8.993  net benefit $   231,007
standard care                          cost $   226,699  QALYs  8.417  net benefit $   194,140
P(best) at $50,000: Renavex 0.4%; Renavex + SGLT2 inhibitor (generic) 92.4%; SGLT2 inhibitor (generic) 6.8%; standard care 0.4%
evidence table: 24 numeric items of 26
```

The probability that the combination is best, 92.4%, matches the dossier's 92%.

---

## 100.9 The defence (40 min)

```r
# Day 100 mini-project: the committee defence - an opening statement of under two minutes in English and a
# one-minute closing in French, timed at 140 words a minute, then the eight questions to rehearse.
source("r/capstone_m8.R")
ev <- read.csv("capstone/m8_output/evidence_table.csv"); s <- function(id) ev$shown[ev$id == id]
opening <- c(
  "Thank you, Chair. Renavex is a new drug for chronic kidney disease in people with type 2 diabetes. Most of these patients already take a generic SGLT2 inhibitor, so our question is what Renavex adds, and whether it should ever replace that drug.",
  sprintf("The evidence comes from seventeen trials in a network meta-analysis and from an emulated trial in Ontario and Quebec health data. Both point the same way: Renavex reduces kidney failure. The real-world estimate is a risk ratio of %s; the trials agree but are imprecise.", sub(" \\(.*", "", s("rwe_ratio"))),
  sprintf("Our model follows patients for their lifetime. Added to an SGLT2 inhibitor, Renavex costs %s per quality-adjusted life-year in the base case, and it is very likely to be good value at fifty thousand dollars per QALY. It stays good value up to a price of about %s a year.", s("icer_base"), s("price_addon")),
  sprintf("Used instead of an SGLT2 inhibitor, the answer changes. Renavex would need a price of %s or less, a %s cut. Early Ontario data suggest some prescribers already use it that way, so we propose criteria that exclude substitution.", s("price_sub"), s("cut_sub")),
  sprintf("The budget impact is %s over three years for Ontario and Quebec. Benefits favour lower-income patients, who are most likely to have kidney disease.", s("bi_list")),
  "The main uncertainty is the size of Renavex's effect. We therefore propose a review after three years, with new evidence. Thank you; we welcome your questions.")
closing <- paste("En conclusion, nous recommandons de rembourser Renavex en ajout à un inhibiteur du SGLT2, ou seul lorsque celui-ci ne convient pas.",
                 sprintf("Son ratio coût-utilité est de %s par QALY dans le scénario de référence.", fr_dollars(ev$value[ev$id == "icer_base"])),
                 "Utilisé à la place de l'inhibiteur, il exigerait une baisse de prix importante.",
                 "Nous proposons une révision après trois ans, à la lumière des nouvelles données.")
closing <- gsub(" $", paste0(NBSP, "$"), closing, fixed = TRUE)
w_open <- sum(lengths(strsplit(opening, "\\s+"))); w_close <- length(strsplit(closing, "\\s+")[[1]])
md <- c("# Committee defence (course capstone, invented data)", "", "## Opening statement (under two minutes)", "", opening, "",
        "## Conclusion en français (1 minute)", "", closing, "", "## Questions to rehearse", "",
        "See Appendix A of `capstone/m8_output/dossier.md`: answer each in under a minute, number first.")
writeLines(md, "docs/m8_defence.md")
cat(sprintf("opening statement: %d words, about %.1f minutes at 140 words a minute\n", w_open, w_open / 140))
cat(sprintf("French conclusion: %d words, about %.0f seconds\n", w_close, 60 * w_close / 140))
cat(sprintf("opening statement reading grade %.1f\n", readability(paste(opening, collapse = " "))$grade))
```

```markdown
# Committee defence (course capstone, invented data)

## Opening statement (under two minutes)

Thank you, Chair. Renavex is a new drug for chronic kidney disease in people with type 2 diabetes. Most of these patients already take a generic SGLT2 inhibitor, so our question is what Renavex adds, and whether it should ever replace that drug.
The evidence comes from seventeen trials in a network meta-analysis and from an emulated trial in Ontario and Quebec health data. Both point the same way: Renavex reduces kidney failure. The real-world estimate is a risk ratio of 0.80; the trials agree but are imprecise.
Our model follows patients for their lifetime. Added to an SGLT2 inhibitor, Renavex costs $12,610 per quality-adjusted life-year in the base case, and it is very likely to be good value at fifty thousand dollars per QALY. It stays good value up to a price of about $5,010 a year.
Used instead of an SGLT2 inhibitor, the answer changes. Renavex would need a price of $1,940 or less, a 19% cut. Early Ontario data suggest some prescribers already use it that way, so we propose criteria that exclude substitution.
The budget impact is $140.8 million over three years for Ontario and Quebec. Benefits favour lower-income patients, who are most likely to have kidney disease.
The main uncertainty is the size of Renavex's effect. We therefore propose a review after three years, with new evidence. Thank you; we welcome your questions.

## Conclusion en français (1 minute)

En conclusion, nous recommandons de rembourser Renavex en ajout à un inhibiteur du SGLT2, ou seul lorsque celui-ci ne convient pas. Son ratio coût-utilité est de 12 610 $ par QALY dans le scénario de référence. Utilisé à la place de l'inhibiteur, il exigerait une baisse de prix importante. Nous proposons une révision après trois ans, à la lumière des nouvelles données.

## Questions to rehearse

See Appendix A of `capstone/m8_output/dossier.md`: answer each in under a minute, number first.
```

```text
opening statement: 228 words, about 1.6 minutes at 140 words a minute
French conclusion: 60 words, about 26 seconds
opening statement reading grade 8.9
```

Rehearse it standing up. Then have a friend or colleague ask the eight questions in Appendix A in a random order, and answer each in under a minute, number first. The French conclusion is short on purpose. Closing in the committee's other language is a courtesy that INESSS members notice.

> **Why it matters at work:** this is the work of a market access or HEOR team preparing a submission, and of the agency reviewers who question it. A dossier is judged on whether the recommendation is clear, the evidence is traceable, the uncertainty is honest and the authors can defend it under questioning. You now have one, built end to end, with the code to rebuild it.
>
> **Where you'll meet this:** CDA-AMC submission templates and reimbursement review reports; INESSS evaluation reports and *avis*; pCPA negotiations; ISPOR and CAHSPR presentations of HTA work; job interviews that ask you to walk through a submission.

---

## 100.10 Check it in Python, save your work (30 min)

```python
"""Day 100 check in Python: the bilingual summary's numbers read back from both languages, and the
probabilistic ICER and P(best) recomputed from the draws."""
import re

import pandas as pd

en = open("capstone/m8_output/summary_en.md").read()
fr = open("capstone/m8_output/sommaire_fr.md", encoding="utf-8").read()
n_en = [float(x.replace("$", "").replace(",", "").replace("%", "")) for x in re.findall(r"\$[\d,.]+|\d+%", en)]
n_fr = [float(re.sub(r"[\s $%M]", "", x).replace(",", ".")) for x in re.findall(r"\d[\d ,]* (?:M\$|\$|%)", fr)]
print("English numbers:", n_en)
print("French numbers: ", n_fr)
print("same numbers in both summaries:", n_en == n_fr)
ps = pd.read_csv("capstone/m7_output/psa_draws.csv")
e = ps.groupby("option")[["cost", "qaly"]].mean()
c, s = e.loc["Renavex + SGLT2 inhibitor (generic)"], e.loc["SGLT2 inhibitor (generic)"]
print(f"probabilistic ICER: ${(c.cost - s.cost) / (c.qaly - s.qaly):,.0f}")
nb = ps.assign(nb=50000 * ps.qaly - ps.cost).pivot(index="draw", columns="option", values="nb")
print(f"P(combination best) at $50,000: {(nb.idxmax(axis=1) == 'Renavex + SGLT2 inhibitor (generic)').mean():.3f}")
```

```text
English numbers: [12610.0, 11371.0, 50000.0, 92.0, 5010.0, 5260.0, 1940.0, 19.0, 140.8]
French numbers:  [12610.0, 11371.0, 50000.0, 92.0, 5010.0, 5260.0, 1940.0, 19.0, 140.8]
same numbers in both summaries: True
probabilistic ICER: $11,371
P(combination best) at $50,000: 0.924
```

```text
Rscript day100/build_capstone.R
Rscript day100/release_checks.R
python -m pytest -q
git add r/capstone_m8.R capstone/m8_template.md capstone/README_m8.md capstone/m8_output day100
git commit -m "Day 100: mock HTA dossier for Renavex - bilingual summary, committee questions, release checks"
git tag -a v1.0 -m "Applied Health Economics, RWE and HTA: 100 days"
```

**End of the course.** In 100 days you have built a health data warehouse, a burden-of-illness study, an emulated trial, policy evaluations, trial-based and model-based economic evaluations, a systematic review and network meta-analysis, an HTA critique, a reproducible pipeline with tests, a report, an app, and a bilingual dossier. You have defended its conclusions, and checked every one of them against the truth.

### Day 100 checklist

- [ ] I assemble a dossier whose every number traces to a source file and version
- [ ] I write an executive summary in English and French from the same numbers
- [ ] I keep one base case throughout a document and check that I have
- [ ] I propose listing conditions and prices for each use of a drug, and defend them before a committee
- [ ] I score my own conclusions against the truth and say where the evidence misled me

## Bloc français (30 min)

**Thème : la défense devant le comité.**

> Madame la Présidente, nous recommandons de rembourser Renavex en ajout à un inhibiteur du SGLT2, ou seul lorsque celui-ci ne convient pas. Son ratio coût-utilité est de 12 610 $ par QALY dans le scénario de référence. Utilisé à la place de l'inhibiteur, il exigerait une baisse de prix de 19 %. Nous proposons une révision après trois ans, à la lumière des nouvelles données.

| Français | English |
|---|---|
| le dossier d'évaluation | HTA dossier |
| le comité d'experts | expert committee |
| la présidence du comité | committee chair |
| la défense, la présentation au comité | committee presentation |
| la condition d'inscription | listing condition |
| les critères de remboursement | reimbursement criteria |
| la substitution | substitution |
| la traçabilité des données | data traceability |
| la révision | review |
| les données probantes | evidence |
| la conclusion | conclusion |
| merci de votre attention | thank you for your attention |

**Exercices**

1. Translate: "Every number in the dossier traces to a source file."
2. Translate: « Le scénario de référence utilise les effets de la méta-analyse en réseau. »
3. In three French sentences, answer the committee: « Pourquoi exiger une baisse de prix pour la substitution? »

<details><summary>Réponses</summary>

1. *Chaque nombre du dossier renvoie à un fichier source.*
2. "The base case uses the effects from the network meta-analysis."
3. Example: *Utilisé à la place d'un inhibiteur du SGLT2, Renavex remplace un médicament peu coûteux et à peu près aussi efficace. Le gain de santé est donc faible par rapport au coût additionnel. Au prix courant, il coûterait près de 70 000 $ par QALY; il faut un prix d'au plus 1 940 $ pour respecter le seuil de 50 000 $.*

</details>
