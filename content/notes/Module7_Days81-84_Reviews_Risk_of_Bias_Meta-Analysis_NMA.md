# Module 7 — Evidence Synthesis and HTA Practice

Module 6 built the Renavex model on effects taken from one trial, plus a course value for the SGLT2 inhibitor. An HTA agency does not accept either without asking what the rest of the evidence says. Module 7 is about how that question is answered and how the answers are read:

- **Days 81–85** carry out a systematic review: the question, the searches, the screening, risk of bias, pairwise meta-analysis and network meta-analysis.
- **Days 86–89** cover population-adjusted indirect comparisons, surrogate endpoints, reading CDA-AMC and INESSS reviews, pCPA price negotiation and equity.
- **Day 90** is the capstone, a critique and reanalysis of the sponsor's Renavex submission.

The evidence base is new and entirely invented. It has 17 randomized trials of an SGLT2 inhibitor, Kelorin (an invented mineralocorticoid receptor antagonist), Renavex and Renavex added to an SGLT2 inhibitor. It also has the 1,830 bibliographic records the searches returned, two reviewers' screening decisions and their risk-of-bias assessments. Every trial, author, journal, registry number and DOI is invented; the DOIs use a test prefix that resolves nowhere. The generator knows each trial's true effect, which two trials are biased and which two were never published, so every result can again be checked against the truth.

---

# DAY 81 — Systematic Review Methods: PICO, Searches and PRISMA 2020

A systematic review answers a question with all the relevant evidence. It finds that evidence by a documented method that someone else could repeat, so it does not rest on the trials a sponsor or an expert happens to cite. Today you set the question, write the search strategy, and process what the searches returned: you remove duplicates, measure how well two reviewers agree, and count every step for the PRISMA 2020 flow diagram.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 81.1 The question |
| 0:30 – 1:05 | 81.2 The search strategy |
| 1:05 – 1:20 | Break |
| 1:20 – 1:55 | 81.3 Duplicates |
| 1:55 – 2:30 | 81.4 Two reviewers |
| 2:30 – 2:45 | Break |
| 2:45 – 3:10 | 81.5 Full texts, reports and studies |
| 3:10 – 3:35 | 81.6 The PRISMA 2020 flow diagram |
| 3:35 – 3:50 | 81.7 Screening the duplicates |
| 3:50 – 4:10 | 81.8 One reviewer or two |
| 4:10 – 4:30 | 81.9 Truth check |
| 4:30 – 5:00 | 81.10 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 81.1 The question (30 min)

The review question fixes everything downstream: what to search for, what to include, what to compare. HTA reviews write it as PICO. That stands for population, interventions, comparators and outcomes; CDA-AMC's methods guidance adds time frame and study design (PICOTS). The economic model needs the effect of Renavex, alone and with an SGLT2 inhibitor, on kidney failure in adults with type 2 diabetes and CKD. So the review asks for every randomized comparison among the treatments a payer could choose.

```r
# Day 81.1: the review question as PICO(TS), written out as the protocol's eligibility section.
pico <- data.frame(
  element = c("Population", "Interventions", "Comparators", "Outcome", "Time", "Study design"),
  include = c("Adults with type 2 diabetes and chronic kidney disease (eGFR 20-60, or albuminuria)",
              "Renavex; an SGLT2 inhibitor; Kelorin; Renavex added to an SGLT2 inhibitor",
              "Placebo or standard care, or any of the interventions",
              "Kidney failure (dialysis, transplant or sustained eGFR below 15): hazard ratio",
              "At least 12 months of follow-up",
              "Randomized controlled trials, published or registered, any language"),
  exclude = c("Type 1 diabetes; CKD without diabetes; heart failure without CKD",
              "Other glucose-lowering drugs (DPP-4 inhibitors, GLP-1 receptor agonists, insulin)",
              "-",
              "Albuminuria or eGFR change only; no kidney-failure events",
              "Follow-up under 12 months",
              "Non-randomized studies (assessed separately, Day 82); reviews; pooled post hoc analyses; animal studies"))
md <- c("# Protocol: the Renavex evidence review (course exercise)", "",
        "*Renavex, Kelorin and every trial in this review are invented.*", "",
        "**Question.** In adults with type 2 diabetes and chronic kidney disease, how do Renavex, SGLT2 inhibitors, Kelorin and Renavex added to an SGLT2 inhibitor compare in their effect on kidney failure?", "",
        "| Element | Include | Exclude |", "|---|---|---|",
        sprintf("| %s | %s | %s |", pico$element, pico$include, pico$exclude), "",
        "**Sources.** MEDLINE and Embase (Ovid), CENTRAL, a trial registry, reference lists of included studies.", "",
        "**Selection.** Two reviewers screen titles and abstracts independently; a third resolves conflicts. Full texts by one reviewer, checked by a second.", "",
        "**Risk of bias.** RoB 2 for the kidney-failure result of each trial (Day 82).", "",
        "**Synthesis.** Hazard ratios on the log scale; random-effects pairwise meta-analysis (REML, Hartung-Knapp-Sidik-Jonkman interval) and a network meta-analysis (Days 83-84).", "",
        "**Registration.** A real review would register this protocol (for example on PROSPERO) before screening starts.")
writeLines(md, "docs/m7_protocol.md")
cat(sprintf("%-14s %s\n", pico$element, pico$include), sep = "")
cat("\ndocs/m7_protocol.md written\n")
```

```text
Population     Adults with type 2 diabetes and chronic kidney disease (eGFR 20-60, or albuminuria)
Interventions  Renavex; an SGLT2 inhibitor; Kelorin; Renavex added to an SGLT2 inhibitor
Comparators    Placebo or standard care, or any of the interventions
Outcome        Kidney failure (dialysis, transplant or sustained eGFR below 15): hazard ratio
Time           At least 12 months of follow-up
Study design   Randomized controlled trials, published or registered, any language

docs/m7_protocol.md written
```

Two choices here matter later:

- **Comparators include "any of the interventions".** Trials of Kelorin and of the SGLT2 inhibitor against each other connect the network on Day 84.
- **Non-randomized studies are excluded from the effect estimate** but assessed separately on Day 82, because payers see them in submissions.

A real review registers its protocol before screening starts, so that changes made after seeing the data are visible.

---

## 81.2 The search strategy (35 min)

A search strategy has one block of terms for each concept of the question. Within a block the terms are combined with OR, so any synonym finds the record; the blocks are then combined with AND. Each block uses both the database's subject headings (MeSH in MEDLINE, Emtree in Embase) and free-text words, because indexing lags behind publication and is sometimes wrong.

```r
# Day 81.2: the MEDLINE (Ovid) search strategy, built from concept blocks: OR within a block, AND across
# blocks. Subject headings (/) and title/abstract words (.tw.); * truncates.
blocks <- list(
  "Type 2 diabetes" = c("exp Diabetes Mellitus, Type 2/", "(type 2 diabet* or type II diabet* or T2DM or NIDDM).tw."),
  "Chronic kidney disease" = c("exp Renal Insufficiency, Chronic/", "exp Diabetic Nephropathies/", "(chronic kidney disease or CKD or diabetic kidney disease or DKD or nephropath*).tw."),
  "Interventions" = c("exp Sodium-Glucose Transporter 2 Inhibitors/", "(SGLT2 or SGLT-2 or sodium glucose co?transporter 2 or gliflozin*).tw.",
                      "(renavex or kelorin).tw.", "Mineralocorticoid Receptor Antagonists/"),
  "Randomized trials (sensitivity-maximizing filter)" = c("randomized controlled trial.pt.", "controlled clinical trial.pt.", "randomi?ed.ab.", "placebo.ab.",
                      "drug therapy.fs.", "randomly.ab.", "trial.ab.", "groups.ab."))
lines <- character(0); heads <- integer(0)
for (b in names(blocks)) {
  start <- length(lines) + 1
  lines <- c(lines, blocks[[b]])
  lines <- c(lines, paste(start:(length(lines)), collapse = " or "))
  heads <- c(heads, length(lines))
}
lines <- c(lines, paste(heads, collapse = " and "), sprintf("%d not (exp animals/ not humans.sh.)", length(lines) + 1))
md <- c("# Search strategy: MEDLINE (Ovid), course exercise", "", "| # | Search line | Concept |", "|---:|---|---|",
        sprintf("| %d | %s | %s |", seq_along(lines), gsub("\\|", "\\\\|", lines),
                c(unlist(lapply(names(blocks), function(b) c(rep(b, length(blocks[[b]])), paste("All:", b)))), "Combine the four concepts", "Remove animal-only studies")),
        "", "No date or language limits. Translated to Embase (Emtree headings) and CENTRAL (no trial filter); registry searched for the drug names. To be peer reviewed with the PRESS 2015 checklist before translation.")
writeLines(md, "docs/m7_search_strategy.md")
cat(sprintf("%2d  %s\n", seq_along(lines), lines), sep = "")
cat("\ndocs/m7_search_strategy.md written\n")
```

```text
 1  exp Diabetes Mellitus, Type 2/
 2  (type 2 diabet* or type II diabet* or T2DM or NIDDM).tw.
 3  1 or 2
 4  exp Renal Insufficiency, Chronic/
 5  exp Diabetic Nephropathies/
 6  (chronic kidney disease or CKD or diabetic kidney disease or DKD or nephropath*).tw.
 7  4 or 5 or 6
 8  exp Sodium-Glucose Transporter 2 Inhibitors/
 9  (SGLT2 or SGLT-2 or sodium glucose co?transporter 2 or gliflozin*).tw.
10  (renavex or kelorin).tw.
11  Mineralocorticoid Receptor Antagonists/
12  8 or 9 or 10 or 11
13  randomized controlled trial.pt.
14  controlled clinical trial.pt.
15  randomi?ed.ab.
16  placebo.ab.
17  drug therapy.fs.
18  randomly.ab.
19  trial.ab.
20  groups.ab.
21  13 or 14 or 15 or 16 or 17 or 18 or 19 or 20
22  3 and 7 and 12 and 21
23  22 not (exp animals/ not humans.sh.)

docs/m7_search_strategy.md written
```

Lines 13–20 are the Cochrane sensitivity-maximizing filter for randomized trials in Ovid MEDLINE, with "randomi?ed" also catching the British spelling. A 2020 evaluation by Glanville and colleagues found that this filter retrieved about 96% of a gold-standard set of trial reports. Filters are not used in CENTRAL, which already holds only trials. CDA-AMC keeps a database of search filters, including an RCT filter derived from the same evaluation.

The course cannot run the search: the databases are not reachable from here, and the trials are invented. `search_records.csv` is what the searches exported. A real strategy is peer reviewed by a second information specialist before it is translated to the other databases. The standard checklist for that is PRESS 2015, developed by McGowan, Sampson and colleagues and published by CADTH (now CDA-AMC) with an explanation and elaboration document.

---

## 81.3 Duplicates (35 min)

The same report comes back from MEDLINE, Embase and CENTRAL, with small differences: the title's capitals, a trailing full stop, "&" for "and", and a DOI that CENTRAL sometimes leaves out. Duplicates must go before screening, or every count in the review is wrong (81.7).

```r
norm_title <- function(x) {
  x <- gsub("&", " and ", tolower(x), fixed = TRUE)
  x <- gsub("[^a-z0-9]+", " ", x)
  trimws(x)
}
norm_doi <- function(x) tolower(trimws(sub("^https?://(dx\\.)?doi\\.org/", "", x)))

# Duplicate groups: two records are duplicates if they share a DOI, or the same normalized title, year and
# first author. Groups are joined transitively (union-find); the kept record is the first by source
# (MEDLINE, Embase, CENTRAL, registry, other), then record id.
dedup <- function(rec, keys = c("doi", "title")) {
  rec <- rec[order(match(rec$source, SOURCES), rec$record_id), ]
  n <- nrow(rec); parent <- seq_len(n)
  root <- function(i) { while (parent[i] != i) i <- parent[i]; i }
  k_doi <- norm_doi(rec$doi)
  k_title <- paste(norm_title(rec$title), rec$year, tolower(rec$first_author), sep = "|")
  for (k in list(doi = k_doi, title = k_title)[keys]) {
    idx <- split(seq_len(n)[k != ""], k[k != ""])
    for (g in idx[lengths(idx) > 1]) {
      r <- vapply(g, root, 1L); parent[r] <- min(r)
    }
  }
  rec$group <- vapply(seq_len(n), root, 1L)
  rec$duplicate <- duplicated(rec$group)
  rec
}
```

```r
# Day 81.3: import the search results and remove duplicates.
source("r/synthesis.R")
rec <- read.csv("data/search_records.csv", colClasses = "character")
cat("records identified, by source:\n"); print(table(factor(rec$source, SOURCES)))
d <- dedup(rec)
by_doi <- dedup(rec, keys = "doi"); by_title <- dedup(rec, keys = "title")
cat(sprintf("\nduplicates found by DOI only: %d; by title, year and first author only: %d; by either: %d\n",
            sum(by_doi$duplicate), sum(by_title$duplicate), sum(d$duplicate)))
cat(sprintf("unique records: %d of %d\n", sum(!d$duplicate), nrow(d)))
cat("\nduplicates removed, by the source of the copy removed:\n"); print(table(factor(d$source[d$duplicate], SOURCES)))
g <- d[d$group %in% d$group[d$duplicate], ]
cat("\none duplicate group (the same report from three databases):\n")
ex <- g[g$group == names(which(table(g$group) == 3))[1], c("record_id", "source", "title", "doi")]
ex$title <- substr(ex$title, 1, 70); print(ex, row.names = FALSE)
write.csv(d[c("record_id", "source", "group", "duplicate")], "docs/m7_records_dedup.csv", row.names = FALSE)
cat("\ndocs/m7_records_dedup.csv written\n")
```

```text
records identified, by source:

 MEDLINE   Embase  CENTRAL registry    other 
     702      978      131       19        1 

duplicates found by DOI only: 713; by title, year and first author only: 768; by either: 770
unique records: 1061 of 1831

duplicates removed, by the source of the copy removed:

 MEDLINE   Embase  CENTRAL registry    other 
       2      639      129        0        0 

one duplicate group (the same report from three databases):
 record_id  source                                                                  title                   doi
    R00023 MEDLINE The SGLT2 inhibitor in diabetic nephropathy: a randomized multicentre  10.5555/epl.2021.1806
    R00970  Embase the sglt2 inhibitor in diabetic nephropathy: a randomized multicentre  10.5555/epl.2021.1806
    R01798 CENTRAL the sglt2 inhibitor in diabetic nephropathy: a randomized multicentre  10.5555/epl.2021.1806

docs/m7_records_dedup.csv written
```

DOI matching alone finds 713 duplicates; matching on the normalized title, year and first author finds 768; together, joined transitively, 770. The two rules catch different cases: CENTRAL copies without a DOI are only caught by title, and records whose titles differ are only caught by DOI. Reference managers and screening tools such as Covidence do the same thing, and they get it wrong in both directions. That is why the truth check (81.9) counts both kinds of error.

---

## 81.4 Two reviewers (35 min)

Two reviewers read each title and abstract independently and vote to include or exclude. Disagreements go to a third reviewer. The agreement statistic is Cohen's kappa: observed agreement corrected for the agreement two people would reach by chance with the same rates of inclusion.

$$\kappa = \frac{p_o - p_e}{1 - p_e}$$

```r
# Day 81.4-81.5: dual title/abstract screening, agreement, conflicts, then the full-text assessment.
source("r/synthesis.R")
rec <- read.csv("data/search_records.csv", colClasses = "character")
d <- read.csv("docs/m7_records_dedup.csv", colClasses = c(group = "integer", duplicate = "logical"))
ta <- read.csv("data/screening_ta.csv", colClasses = "character")
ft <- read.csv("data/screening_ft.csv", colClasses = "character")
u <- d$record_id[!d$duplicate]
t <- ta[match(u, ta$record_id), ]
cat(sprintf("title/abstract screening of %d unique records\n", nrow(t)))
print(table(reviewer_1 = t$reviewer_1, reviewer_2 = t$reviewer_2))
cat(sprintf("agreement %.1f%%; Cohen's kappa %.2f\n", 100 * mean(t$reviewer_1 == t$reviewer_2), kappa(t$reviewer_1, t$reviewer_2)))
conf <- t$reviewer_1 != t$reviewer_2
cat(sprintf("conflicts: %d, resolved by the third reviewer: %d include, %d exclude\n", sum(conf),
            sum(t$third_reviewer[conf] == "include"), sum(t$third_reviewer[conf] == "exclude")))
pass <- screen_ta(t)
cat(sprintf("records passed to full text: %d\n\n", sum(pass)))
f <- ft[match(u[pass], ft$record_id), ]
cat("full-text decisions:\n"); print(table(f$decision))
cat("\nreasons for exclusion at full text:\n"); print(sort(table(f$reason[f$decision == "exclude"]), decreasing = TRUE))
inc <- f[f$decision == "include", ]
inc$source <- rec$source[match(inc$record_id, rec$record_id)]
cat(sprintf("\nincluded: %d reports of %d studies\n", nrow(inc), length(unique(inc$study_id))))
tr <- read.csv("data/evidence_trials.csv")
per <- table(tr$acronym[match(inc$study_id, tr$study_id)])
cat("reports per study:\n"); print(per[order(-per, names(per))])
write.csv(inc[c("record_id", "source", "study_id")], "docs/m7_included_reports.csv", row.names = FALSE)
cat("docs/m7_included_reports.csv written\n")
```

```text
title/abstract screening of 1061 unique records
          reviewer_2
reviewer_1 exclude include
   exclude     931      41
   include      27      62
agreement 93.6%; Cohen's kappa 0.61
conflicts: 68, resolved by the third reviewer: 8 include, 60 exclude
records passed to full text: 70

full-text decisions:

awaiting classification                 exclude                 include           not retrieved 
                      5                      17                      46                       2 

reasons for exclusion at full text:

  wrong outcome (albuminuria or eGFR only)                             not randomized 
                                         4                                          3 
            wrong population (no diabetes) pooled analysis of trials already included 
                                         3                                          2 
                        wrong intervention                               animal study 
                                         2                                          1 
                       not a primary study                  wrong population (no CKD) 
                                         1                                          1 

included: 46 reports of 17 studies
reports per study:

    KELO-1     NEPHRA BRIDGE-DKD    CORAL-2     KELO-2    KS-HEAD      LUMEN    REN-301    REN-302   SAGE-CKD 
         4          4          3          3          3          3          3          3          3          3 
     TRIAD     KELO-3       ORCA    REN-303   SPRING-K     TIDE-K    PILOT-S 
         3          2          2          2          2          2          1 
docs/m7_included_reports.csv written
```

The reviewers agree on 93.6% of records, but most records are obvious exclusions, so chance agreement is high and kappa is a moderate 0.61. Of the 68 conflicts, the third reviewer included 8. Seventeen of the 70 full texts were excluded, each with a reason, and five are kept aside as studies awaiting classification. Two of those are registered trials that finished without posting results; three are still recruiting.

---

## 81.5 Full texts, reports and studies (25 min)

PRISMA 2020 separates *reports* from *studies*. A trial can be described by a journal article, a secondary analysis, a conference abstract and a registry entry. The review includes the *study* once and uses all its reports, because each may hold data the others lack. The 46 included reports describe 17 trials: KELO-1 and NEPHRA have four reports each, PILOT-S only one. The last column of `screening_ft.csv` links each report to its trial's registry number. In a real review that linking is manual work, done by comparing registry numbers, authors, sample sizes and dates.

> **Why it matters at work:** CDA-AMC's reviewers repeat or check the sponsor's systematic literature review, and they look first at the question, the search and the selection. A search that misses a trial, a population definition that quietly excludes a negative study, or a report counted as a separate trial (so its patients count twice) can change the answer. Consultancies running reviews for submissions are asked for PRISMA flow diagrams, search strategies for every database, and lists of excluded studies with reasons.
>
> **Where you'll meet this:** the CDA-AMC sponsor submission templates (the clinical evidence section and its systematic review appendix); the Cochrane Handbook (version 6.5), chapters 3–4 on the question and searching; PRISMA 2020 and its explanation and elaboration paper; PRESS 2015.

---

## 81.6 The PRISMA 2020 flow diagram (25 min)

PRISMA 2020, published by Page and colleagues in 2021, replaced the 2009 statement. It has a 27-item checklist, an abstract checklist and revised flow diagrams for new and updated reviews. The flow diagram has two columns. The left counts records from databases and registers. The right counts records found by other methods, here the reference lists of included studies.

```r
# Day 81.6: the PRISMA 2020 flow diagram (new review; databases and registers, and other methods).
source("r/synthesis.R")
suppressPackageStartupMessages(library(ggplot2))
rec <- read.csv("data/search_records.csv", colClasses = "character")
d <- read.csv("docs/m7_records_dedup.csv", colClasses = c(group = "integer", duplicate = "logical"))
rec <- merge(rec, d[c("record_id", "group", "duplicate")], by = "record_id")
pc <- prisma_counts(rec, read.csv("data/screening_ta.csv", colClasses = "character"),
                    read.csv("data/screening_ft.csv", colClasses = "character"))
idn <- pc$identified
ex <- pc$excluded_ft
lines <- c(sprintf("Records identified: MEDLINE %d, Embase %d, CENTRAL %d; trial registry %d", idn["MEDLINE"], idn["Embase"], idn["CENTRAL"], idn["registry"]),
           sprintf("Duplicate records removed before screening: %d", pc$duplicates),
           sprintf("Records screened: %d; excluded on title and abstract: %d", pc$screened, pc$excluded_ta),
           sprintf("Reports sought for retrieval: %d; not retrieved: %d", pc$sought, pc$not_retrieved),
           sprintf("Reports assessed for eligibility: %d", pc$assessed),
           sprintf("Reports excluded: %d (%s)", sum(ex), paste(sprintf("%s %d", names(ex), ex), collapse = "; ")),
           sprintf("Awaiting classification: %s", paste(sprintf("%s %d", names(pc$awaiting), pc$awaiting), collapse = "; ")),
           sprintf("Other methods (reference lists of included studies): %d identified, %d assessed", pc$other_identified, pc$other_assessed),
           sprintf("Studies included in review: %d (reports of included studies: %d)", pc$studies, pc$reports))
cat(lines, sep = "\n")
write.csv(data.frame(box = c("identified_medline", "identified_embase", "identified_central", "identified_registry", "duplicates", "screened", "excluded_ta",
                             "sought", "not_retrieved", "assessed", "excluded_ft", "awaiting", "other_identified", "studies", "reports"),
                     n = c(idn[1:4], pc$duplicates, pc$screened, pc$excluded_ta, pc$sought, pc$not_retrieved, pc$assessed, sum(ex), sum(pc$awaiting),
                           pc$other_identified, pc$studies, pc$reports)), "docs/m7_prisma_counts.csv", row.names = FALSE)
wrap <- function(x, w = 44) vapply(x, function(s) paste(unlist(lapply(strsplit(s, "\n")[[1]], strwrap, width = w)), collapse = "\n"), "")
bx <- data.frame(
  x = c(1, 1, 1, 1, 1, 2.45, 2.45, 2.45, 2.45, 3.85, 3.85),
  y = c(5, 4, 3, 2, 0.9, 5, 4, 3, 1.75, 3, 2),
  label = wrap(c(sprintf("Records identified from:\nMEDLINE (n = %d)\nEmbase (n = %d)\nCENTRAL (n = %d)\nTrial registry (n = %d)", idn["MEDLINE"], idn["Embase"], idn["CENTRAL"], idn["registry"]),
                 sprintf("Records screened\n(n = %d)", pc$screened),
                 sprintf("Reports sought for retrieval\n(n = %d)", pc$sought),
                 sprintf("Reports assessed for eligibility\n(n = %d)", pc$assessed),
                 sprintf("Studies included in review (n = %d)\nReports of included studies (n = %d)", pc$studies, pc$reports),
                 sprintf("Records removed before screening:\nduplicate records (n = %d)", pc$duplicates),
                 sprintf("Records excluded\n(n = %d)", pc$excluded_ta),
                 sprintf("Reports not retrieved (n = %d)\nStudies awaiting classification (n = %d)", pc$not_retrieved, sum(pc$awaiting)),
                 paste0(sprintf("Reports excluded (n = %d):", sum(ex)), paste0("\n", names(ex), " (n = ", ex, ")", collapse = "")),
                 sprintf("Records identified from reference lists\n(n = %d)", pc$other_identified),
                 sprintf("Reports assessed for eligibility\n(n = %d)", pc$other_assessed)), w = 60))
g <- ggplot(bx) + geom_label(aes(x, y, label = label), size = 3, label.padding = unit(0.35, "lines"), fill = "white", colour = "grey15", lineheight = 0.95) +
  annotate("segment", x = 1, xend = 1, y = c(4.55, 3.75, 2.75, 1.75), yend = c(4.25, 3.25, 2.25, 1.15), arrow = arrow(length = unit(0.15, "cm"))) +
  annotate("segment", x = c(1.62, 1.45, 1.55, 1.62), xend = c(1.85, 1.85, 1.85, 1.75), y = c(5, 4, 3, 2), yend = c(5, 4, 3, 2), arrow = arrow(length = unit(0.15, "cm"))) +
  annotate("segment", x = 3.85, xend = 3.85, y = 2.75, yend = 2.25, arrow = arrow(length = unit(0.15, "cm"))) +
  annotate("segment", x = 3.85, xend = 3.85, y = 1.75, yend = 0.9) +
  annotate("segment", x = 3.85, xend = 1.72, y = 0.9, yend = 0.9, arrow = arrow(length = unit(0.15, "cm"))) +
  annotate("text", x = c(1, 3.85), y = 5.75, label = c("Identification via databases and registers", "Identification via other methods"), fontface = "bold", colour = M7_COLOUR) +
  annotate("text", x = 0.32, y = c(5, 3.5, 0.9), label = c("Identification", "Screening", "Included"), angle = 90, colour = "grey40") +
  scale_x_continuous(limits = c(0.25, 4.6)) + scale_y_continuous(limits = c(0.45, 5.9)) + theme_void() +
  labs(title = "PRISMA 2020 flow diagram: the Renavex evidence review (invented records)")
ggsave("figures/day81_prisma.png", g, width = 11, height = 7.5, dpi = 110, bg = "white")
cat("figures/day81_prisma.png written\n")
```

```text
Records identified: MEDLINE 702, Embase 978, CENTRAL 131; trial registry 19
Duplicate records removed before screening: 770
Records screened: 1060; excluded on title and abstract: 991
Reports sought for retrieval: 69; not retrieved: 2
Reports assessed for eligibility: 67
Reports excluded: 17 (animal study 1; not a primary study 1; not randomized 3; pooled analysis of trials already included 2; wrong intervention 2; wrong outcome (albuminuria or eGFR only) 4; wrong population (no CKD) 1; wrong population (no diabetes) 3)
Awaiting classification: completed, no results available 2; ongoing 3
Other methods (reference lists of included studies): 1 identified, 1 assessed
Studies included in review: 17 (reports of included studies: 46)
figures/day81_prisma.png written
```

![PRISMA 2020 flow diagram](figures/day81_prisma.png)

Check that the boxes add up: 1,830 identified − 770 duplicates = 1,060 screened; 1,060 − 991 excluded = 69 sought; 69 − 2 not retrieved = 67 assessed; 67 − 17 excluded − 5 awaiting classification = 45 reports, plus one from the reference lists = 46 reports of 17 studies. LUMEN appears only through citation searching: its report was in a regional journal not indexed in MEDLINE or Embase. Without the reference-list check, the review would have missed a 600-patient trial.

---

## 81.7 Screening the duplicates (15 min)

**Bug of the day.** The screening counts are taken from the records as exported, before duplicates are removed.

```r
# Day 81.7 bug of the day: the screening counts are taken from the records as exported, before duplicates
# are removed.
source("r/synthesis.R")
rec <- read.csv("data/search_records.csv", colClasses = "character")
ta <- read.csv("data/screening_ta.csv", colClasses = "character")
ft <- read.csv("data/screening_ft.csv", colClasses = "character")
count <- function(ids) {
  t <- ta[match(ids, ta$record_id), ]; pass <- screen_ta(t)
  f <- ft[match(ids[pass], ft$record_id), ]
  c(screened = length(ids), excluded = sum(!pass), full_text = sum(pass), included_reports = sum(f$decision == "include"),
    studies = length(unique(f$study_id[f$decision == "include"])), kappa = round(kappa(t$reviewer_1, t$reviewer_2), 2))
}
d <- read.csv("docs/m7_records_dedup.csv", colClasses = c(duplicate = "logical"))
db <- rec$record_id[rec$source != "other"]
print(rbind(bug = count(db), right = count(intersect(d$record_id[!d$duplicate], db))))
cat("\nThe bug screens 1,830 records instead of 1,060: each duplicate is counted, screened and excluded again,\n",
    "and the 'reports' include up to three copies of one paper. The study count survives only because studies\n",
    "are counted by trial. Remove duplicates first; screen and count unique records.\n", sep = "")
```

```text
      screened excluded full_text included_reports studies kappa
bug       1830     1703       127               78      17  0.60
right     1060      991        69               45      17  0.61

The bug screens 1,830 records instead of 1,060: each duplicate is counted, screened and excluded again,
and the 'reports' include up to three copies of one paper. The study count survives only because studies
are counted by trial. Remove duplicates first; screen and count unique records.
```

The study count is still 17, so the error is easy to miss. But "1,830 records screened" and "78 reports included" describe work that was not done, and anyone who checks the flow diagram against the search export will see that it does not add up. In a real review, unremoved duplicates also double the screening time.

---

## 81.8 One reviewer or two (20 min)

**Try it (20 min).** Dual screening doubles the reading. What would each reviewer have found alone?

<details><summary>Solution</summary>

```r
# Day 81.8 Try it: what would one reviewer have found alone?
source("r/synthesis.R")
d <- read.csv("docs/m7_records_dedup.csv", colClasses = c(duplicate = "logical"))
ta <- read.csv("data/screening_ta.csv", colClasses = "character")
ft <- read.csv("data/screening_ft.csv", colClasses = "character")
inc <- read.csv("docs/m7_included_reports.csv", colClasses = "character")
tr <- read.csv("data/evidence_trials.csv")
t <- ta[match(d$record_id[!d$duplicate], ta$record_id), ]
for (r in c("reviewer_1", "reviewer_2")) {
  got <- inc[inc$record_id %in% t$record_id[t[[r]] == "include"], ]
  lost <- setdiff(unique(inc$study_id), got$study_id)
  cat(sprintf("%s alone: %d of %d included reports, %d of %d studies; records to read in full: %d (dual: %d). Studies lost: %s\n",
              r, nrow(got), nrow(inc), length(unique(got$study_id)), length(unique(inc$study_id)),
              sum(t[[r]] == "include"), sum(screen_ta(t)),
              if (length(lost)) paste(tr$acronym[match(lost, tr$study_id)], collapse = ", ") else "none"))
}
```

```text
reviewer_1 alone: 42 of 46 included reports, 16 of 17 studies; records to read in full: 89 (dual: 70). Studies lost: PILOT-S
reviewer_2 alone: 44 of 46 included reports, 17 of 17 studies; records to read in full: 103 (dual: 70). Studies lost: none
```

Reviewer 1 alone would have lost PILOT-S, a trial with a single report, and read 89 full texts instead of 70. Reviewer 2 alone would have found every trial but read 103 full texts. Large trials survive a single reviewer's misses because they have several reports; small trials with one report do not. Cochrane expects two reviewers for title and abstract screening, or at least for a check of the exclusions. HTA timelines tempt teams to skip that step.

</details>

---

## 81.9 Truth check (20 min)

The generator knows which records are copies of the same report and which reports are eligible.

```r
# Day 81.9 truth check: duplicates, and the eligible reports and studies the review found.
source("r/synthesis.R")
truth <- read.csv("data/truth/review_truth.csv", colClasses = "character")
d <- read.csv("docs/m7_records_dedup.csv", colClasses = c(duplicate = "logical"))
d$report <- truth$report_id[match(d$record_id, truth$record_id)]
merged <- tapply(d$report, d$group, function(x) length(unique(x)))
split_ <- tapply(d$group, d$report, function(x) length(unique(x)))
cat(sprintf("unique reports in truth: %d; unique records after deduplication: %d\n", length(unique(truth$report_id)), sum(!d$duplicate)))
cat(sprintf("groups that wrongly merge different reports: %d (%d reports lost from screening); reports left in more than one record: %d\n",
            sum(merged > 1), sum(merged[merged > 1] - 1), sum(split_ > 1)))
bad <- d[d$group %in% as.integer(names(merged)[merged > 1]), ]
el <- truth$eligible[match(bad$record_id, truth$record_id)] == "1"
cat(sprintf("of the wrongly merged reports, eligible ones: %d\n", sum(el)))
inc <- read.csv("docs/m7_included_reports.csv", colClasses = "character")
er <- unique(truth$report_id[truth$eligible == "1"])
got <- unique(truth$report_id[match(inc$record_id, truth$record_id)])
cat(sprintf("eligible reports: %d; included: %d; missed: %d\n", length(er), length(intersect(er, got)), length(setdiff(er, got))))
es <- unique(truth$study_id[truth$eligible == "1"])
cat(sprintf("eligible studies with results: %d; included: %d\n", length(es), length(intersect(es, inc$study_id))))
unpub <- read.csv("data/truth/evidence_truth.csv"); unpub <- unique(unpub$acronym[unpub$published == 0])
cat(sprintf("completed trials never published (in truth): %s - the registry search found both; they are 'awaiting classification'.\n", paste(unpub, collapse = ", ")))
```

```text
unique reports in truth: 1067; unique records after deduplication: 1061
groups that wrongly merge different reports: 6 (6 reports lost from screening); reports left in more than one record: 0
of the wrongly merged reports, eligible ones: 0
eligible reports: 46; included: 46; missed: 0
eligible studies with results: 17; included: 17
completed trials never published (in truth): MAPLE-S, QUILL - the registry search found both; they are 'awaiting classification'.
```

The rules over-merged: six groups joined two *different* reports, because invented reviews and editorials with template titles happened to share a title, year and first author (or, once, a DOI). None of the six was eligible, so nothing was lost here. A real workflow checks automatic duplicates before deleting them, starting with merges on title alone. No eligible report was missed. The registry search found both unpublished trials, MAPLE-S and QUILL. A review that searched only bibliographic databases would not know they exist (Day 83 looks at what their results would have changed).

---

## 81.10 Mini-project and Python check (30 min)

The study-selection paragraph and the table of included trials for the review report:

```r
# Day 81.10 mini-project: the methods and study-selection section of the review report.
source("r/synthesis.R")
pc <- read.csv("docs/m7_prisma_counts.csv"); n <- setNames(pc$n, pc$box)
inc <- read.csv("docs/m7_included_reports.csv", colClasses = "character")
tr <- read.csv("data/evidence_trials.csv")
per <- table(inc$study_id)
tr$reports <- as.integer(per[tr$study_id])
tr <- tr[order(tr$arms, tr$year), ]
md <- c("# Study selection (course exercise)", "", "*All trials and records are invented.*", "",
  sprintf("The searches found %s records (MEDLINE %d, Embase %d, CENTRAL %d, trial registry %d). After removing %d duplicates, two reviewers screened %s titles and abstracts independently (agreement 93.6%%, kappa 0.61); a third reviewer settled the conflicts. Of %d reports sought, %d could not be retrieved and %d were assessed in full: %d were excluded with reasons, and %d records describe studies awaiting classification (two completed trials with no results, three ongoing). Checking the reference lists of included studies found one more report. The review includes %d trials, described in %d reports.",
          format(sum(n[1:4]), big.mark = ","), n[1], n[2], n[3], n[4], n["duplicates"], format(n["screened"], big.mark = ","), n["sought"], n["not_retrieved"], n["assessed"],
          n["excluded_ft"], n["awaiting"], n["studies"], n["reports"]), "",
  "| Trial | Year | Comparison | Randomized | Mean eGFR | Follow-up (y) | Blinding | Reports |", "|---|---:|---|---:|---:|---:|---|---:|",
  sprintf("| %s | %d | %s | %s | %.0f | %.1f | %s | %d |", tr$acronym, tr$year, tr$arms, format(tr$n_randomized, big.mark = ","), tr$mean_egfr,
          tr$median_followup_years, tr$blinding, tr$reports), "",
  "Two registered trials (MAPLE-S, QUILL) completed without posting results; we asked their sponsors for data (course scenario). Their absence is a risk of bias due to missing evidence, considered at Day 83.")
writeLines(md, "docs/m7_review_methods.md")
cat(strwrap(md[5], 100), sep = "\n"); cat(sprintf("\ndocs/m7_review_methods.md written (%d trials)\n", nrow(tr)))
```

```markdown
# Study selection (course exercise)

*All trials and records are invented.*

The searches found 1,830 records (MEDLINE 702, Embase 978, CENTRAL 131, trial registry 19). After removing 770 duplicates, two reviewers screened 1,060 titles and abstracts independently (agreement 93.6%, kappa 0.61); a third reviewer settled the conflicts. Of 69 reports sought, 2 could not be retrieved and 67 were assessed in full: 17 were excluded with reasons, and 5 records describe studies awaiting classification (two completed trials with no results, three ongoing). Checking the reference lists of included studies found one more report. The review includes 17 trials, described in 46 reports.

| Trial | Year | Comparison | Randomized | Mean eGFR | Follow-up (y) | Blinding | Reports |
|---|---:|---|---:|---:|---:|---|---:|
| KS-HEAD | 2023 | SGLT2 inhibitor vs Kelorin |   800 | 41 | 2.0 | open-label | 3 |
| REN-303 | 2025 | SGLT2 inhibitor vs Renavex + SGLT2 inhibitor | 1,400 | 40 | 2.3 | double-blind | 2 |
| KELO-1 | 2020 | placebo vs Kelorin | 3,200 | 44 | 2.6 | double-blind | 4 |
| KELO-2 | 2021 | placebo vs Kelorin | 1,500 | 50 | 2.2 | double-blind | 3 |
| KELO-3 | 2022 | placebo vs Kelorin |   700 | 37 | 2.0 | double-blind | 2 |
| REN-301 | 2024 | placebo vs Renavex | 3,000 | 42 | 1.9 | double-blind | 3 |
| REN-302 | 2025 | placebo vs Renavex | 1,100 | 46 | 2.0 | double-blind | 3 |
| TIDE-K | 2018 | placebo vs SGLT2 inhibitor | 1,200 | 41 | 2.0 | double-blind | 2 |
| SAGE-CKD | 2019 | placebo vs SGLT2 inhibitor | 4,000 | 45 | 2.6 | double-blind | 3 |
| CORAL-2 | 2020 | placebo vs SGLT2 inhibitor | 2,600 | 38 | 2.4 | double-blind | 3 |
| ORCA | 2020 | placebo vs SGLT2 inhibitor |   400 | 47 | 1.8 | double-blind | 2 |
| NEPHRA | 2021 | placebo vs SGLT2 inhibitor | 1,800 | 52 | 2.2 | double-blind | 4 |
| LUMEN | 2021 | placebo vs SGLT2 inhibitor |   600 | 44 | 2.0 | double-blind | 3 |
| BRIDGE-DKD | 2022 | placebo vs SGLT2 inhibitor |   900 | 33 | 2.5 | double-blind | 3 |
| TRIAD | 2022 | placebo vs SGLT2 inhibitor vs Kelorin |   900 | 43 | 2.2 | double-blind | 3 |
| PILOT-S | 2017 | standard care vs SGLT2 inhibitor |   300 | 40 | 1.5 | open-label | 1 |
| SPRING-K | 2019 | standard care vs SGLT2 inhibitor |   250 | 36 | 1.5 | open-label | 2 |

Two registered trials (MAPLE-S, QUILL) completed without posting results; we asked their sponsors for data (course scenario). Their absence is a risk of bias due to missing evidence, considered at Day 83.
```

The same deduplication and screening counts in pandas:

```python
"""Day 81: duplicates, screening agreement and the PRISMA counts, again in pandas."""

import re

import pandas as pd

rec = pd.read_csv("data/search_records.csv", dtype=str).fillna("")
order = {"MEDLINE": 0, "Embase": 1, "CENTRAL": 2, "registry": 3, "other": 4}
rec = rec.assign(o=rec.source.map(order)).sort_values(["o", "record_id"]).reset_index(drop=True)
title = rec.title.str.lower().str.replace("&", " and ", regex=False).map(lambda s: re.sub(r"[^a-z0-9]+", " ", s).strip())
keys = [rec.doi.str.lower().str.strip(), title + "|" + rec.year + "|" + rec.first_author.str.lower()]
parent = list(range(len(rec)))


def root(i):
    while parent[i] != i:
        i = parent[i]
    return i


for k in keys:
    for _, idx in rec[k != ""].groupby(k[k != ""]).groups.items():
        r = [root(i) for i in idx]
        for x in r:
            parent[x] = min(r)
rec["group"] = [root(i) for i in range(len(rec))]
uniq = rec[~rec.group.duplicated()]
print(f"records {len(rec)}, duplicates {len(rec) - len(uniq)}, unique {len(uniq)}")

ta = pd.read_csv("data/screening_ta.csv", dtype=str).fillna("").set_index("record_id").loc[uniq.record_id]
po = (ta.reviewer_1 == ta.reviewer_2).mean()
pe = sum((ta.reviewer_1 == v).mean() * (ta.reviewer_2 == v).mean() for v in ("include", "exclude"))
print(f"agreement {po:.3f}, kappa {(po - pe) / (1 - pe):.2f}")
passed = ((ta.reviewer_1 == "include") & (ta.reviewer_2 == "include")) | (ta.third_reviewer == "include")
ft = pd.read_csv("data/screening_ft.csv", dtype=str).fillna("").set_index("record_id").loc[ta.index[passed]]
inc = ft[ft.decision == "include"]
print(f"full text {passed.sum()}, included reports {len(inc)}, studies {inc.study_id.nunique()}")
```

```text
records 1831, duplicates 770, unique 1061
agreement 0.936, kappa 0.61
full text 70, included reports 46, studies 17
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 81: review protocol, search strategy, duplicates, dual screening, PRISMA 2020 flow"
```

### Day 81 checklist

- [ ] I turn a decision problem into a PICOTS question with inclusion and exclusion criteria
- [ ] I build a search strategy from concept blocks, with subject headings, free text and a validated study-design filter
- [ ] I remove duplicates by DOI and by normalized title, and check the merges
- [ ] I measure screening agreement with kappa and explain why it is lower than raw agreement
- [ ] I count reports and studies separately and draw a PRISMA 2020 flow diagram that adds up

## Bloc français (30 min)

**Thème : la revue systématique.**

> Les recherches ont repéré 1 830 notices. Après l'élimination de 770 doublons, deux évaluateurs ont examiné de façon indépendante les titres et les résumés de 1 060 notices ; un troisième a tranché les désaccords. La revue comprend 17 essais, décrits dans 46 rapports. Deux essais terminés n'ont jamais publié leurs résultats.

| Français | English |
|---|---|
| la revue systématique | systematic review |
| la question de recherche (PICO) | the research question |
| la stratégie de recherche documentaire | search strategy |
| la notice bibliographique | bibliographic record |
| le doublon | duplicate |
| la sélection des études | study selection |
| le titre et le résumé | title and abstract |
| le texte intégral | full text |
| le critère d'admissibilité | eligibility criterion |
| le diagramme de flux | flow diagram |
| le registre d'essais | trial registry |
| l'accord inter-évaluateurs | inter-rater agreement |

**Exercices**

1. Translate: "Duplicates are removed before screening."
2. Translate: « Un essai peut être décrit dans plusieurs rapports, mais il n'est compté qu'une fois. »
3. In three French sentences, explain why a review searches trial registries as well as bibliographic databases.

<details><summary>Réponses</summary>

1. *Les doublons sont éliminés avant la sélection.*
2. "A trial can be described in several reports, but it is counted only once."
3. Example: *Certains essais terminés ne publient jamais leurs résultats, souvent parce qu'ils sont décevants. Le registre permet de savoir qu'ils existent et de demander les données au promoteur. Sans cette recherche, la revue risque de surestimer l'effet du traitement.*

</details>

---

# DAY 82 — Risk of Bias: RoB 2 and ROBINS-I

A trial result can be wrong in two ways. It can be imprecise: the confidence interval shows that. It can be biased: a flaw in design, conduct or analysis pushes it systematically away from the truth, and no confidence interval shows that. Risk-of-bias tools ask structured questions about the ways that happens. Today you apply RoB 2 to the 17 trials and ROBINS-I to three cohort studies, compare the two reviewers, and ask whether the trials at higher risk tell a different story.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 82.1 Bias is about the result |
| 0:25 – 1:05 | 82.2 RoB 2: five domains and an algorithm |
| 1:05 – 1:20 | Break |
| 1:20 – 1:45 | 82.3 How far do reviewers agree? |
| 1:45 – 2:10 | 82.4 Traffic lights |
| 2:10 – 2:40 | 82.5 ROBINS-I for cohort studies |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 82.6 Does bias show in the results? |
| 3:20 – 3:35 | 82.7 Only "high" counts |
| 3:35 – 3:55 | 82.8 Each reviewer alone |
| 3:55 – 4:15 | 82.9 Truth check |
| 4:15 – 5:00 | 82.10 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 82.1 Bias is about the result (25 min)

RoB 2, published by Sterne and colleagues in the BMJ in 2019, assesses a *specific result* of a trial (here, the hazard ratio for kidney failure), not the trial as a whole. The same trial can be at low risk for an objective outcome such as dialysis and at high risk for a symptom score its open-label patients report. The assessor must also say which effect is of interest. The *effect of assignment* is the intention-to-treat effect a payer usually wants; the *effect of adhering* to the intervention is the other option. Every assessment in this course is of the effect of assignment.

---

## 82.2 RoB 2: five domains and an algorithm (40 min)

The five domains, each answered through signalling questions, are:

1. Bias arising from the randomization process.
2. Bias due to deviations from intended interventions.
3. Bias due to missing outcome data.
4. Bias in measurement of the outcome.
5. Bias in selection of the reported result.

Each domain is judged low risk, some concerns or high risk. The overall judgement follows from the domains: low only if every domain is low, high if any domain is high, otherwise some concerns. Reviewers may also call a result high when several domains have some concerns that together substantially lower confidence.

```r
ROB2_DOMAINS <- c("d1_randomization", "d2_deviations", "d3_missing_data", "d4_outcome_measurement", "d5_reported_result")
ROB2_LEVELS <- c("low", "some concerns", "high")

# RoB 2's overall judgement: high if any domain is high; some concerns if any domain has some concerns;
# otherwise low. The guidance also allows "high" when several domains have some concerns that together
# substantially lower confidence: a judgement, offered here as an option.
rob2_overall <- function(d, several_to_high = FALSE) {
  d <- as.matrix(d)
  n_some <- rowSums(d == "some concerns")
  ifelse(rowSums(d == "high") > 0 | (several_to_high & n_some >= 2), "high",
         ifelse(n_some > 0, "some concerns", "low"))
}
```

```r
# Day 82.2-82.3: RoB 2 for the kidney-failure result of each trial: the overall judgement by the
# algorithm, a check of what the reviewers entered, and agreement between reviewers.
source("r/synthesis.R")
rb <- read.csv("data/rob2_assessments.csv")
rb$overall_algorithm <- rob2_overall(rb[ROB2_DOMAINS])
bad <- rb[rb$overall_reported != rb$overall_algorithm, ]
cat(sprintf("assessments: %d (17 trials x reviewer 1, reviewer 2, consensus)\n", nrow(rb)))
cat(sprintf("overall judgements entered that do not follow from the domains: %d\n", nrow(bad)))
if (nrow(bad)) print(bad[c("acronym", "assessor", ROB2_DOMAINS, "overall_reported", "overall_algorithm")], row.names = FALSE)
r1 <- rb[rb$assessor == "reviewer_1", ]; r2 <- rb[rb$assessor == "reviewer_2", ]
cat("\nagreement between the two reviewers, by domain:\n")
ag <- t(sapply(c(ROB2_DOMAINS, "overall_algorithm"), function(dm) c(agreement = mean(r1[[dm]] == r2[[dm]]), kappa = kappa(r1[[dm]], r2[[dm]]))))
print(round(ag, 2))
cs <- rb[rb$assessor == "consensus", c("study_id", "acronym", ROB2_DOMAINS, "overall_algorithm")]
names(cs)[names(cs) == "overall_algorithm"] <- "overall"
cat("\nconsensus, overall:\n"); print(table(factor(cs$overall, ROB2_LEVELS)))
print(cs[cs$overall != "low", c("acronym", ROB2_DOMAINS, "overall")], row.names = FALSE)
write.csv(cs, "docs/m7_rob2.csv", row.names = FALSE)
cat("docs/m7_rob2.csv written\n")
```

```text
assessments: 51 (17 trials x reviewer 1, reviewer 2, consensus)
overall judgements entered that do not follow from the domains: 1
 acronym   assessor d1_randomization d2_deviations d3_missing_data d4_outcome_measurement d5_reported_result
    ORCA reviewer_2              low           low   some concerns                    low                low
 overall_reported overall_algorithm
              low     some concerns

agreement between the two reviewers, by domain:
                       agreement kappa
d1_randomization            0.76  0.48
d2_deviations               0.82  0.59
d3_missing_data             0.76  0.31
d4_outcome_measurement      0.82 -0.09
d5_reported_result          0.94  0.64
overall_algorithm           0.53  0.24

consensus, overall:

          low some concerns          high 
           12             3             2 
  acronym d1_randomization d2_deviations d3_missing_data d4_outcome_measurement d5_reported_result       overall
     ORCA              low           low   some concerns                    low                low some concerns
    LUMEN    some concerns           low             low                    low                low some concerns
  PILOT-S             high some concerns             low                    low                low          high
 SPRING-K    some concerns          high             low                    low      some concerns          high
  KS-HEAD              low some concerns             low                    low                low some concerns
docs/m7_rob2.csv written
```

Reviewer 2 entered "low" overall for ORCA after judging its missing data as "some concerns": a slip that the algorithm catches and that a hand-filled spreadsheet would not. Twelve trials are at low risk, three have some concerns and two are at high risk.

---

## 82.3 How far do reviewers agree? (25 min)

Agreement by domain runs from 76% to 94%, but kappa varies far more, and for outcome measurement it is negative (−0.09) despite 82% agreement. That is the kappa paradox: when almost every judgement is "low", chance agreement is close to 1, and a handful of disagreements drives kappa down. Report raw agreement with kappa, and do not read a low kappa on a lopsided domain as poor reviewing. On the overall judgement the two reviewers agree on only 9 of 17 trials (53%). One "some concerns" in any domain changes the overall judgement, which is why RoB 2 is done in pairs with a consensus.

---

## 82.4 Traffic lights (25 min)

```r
# Day 82.4: traffic-light plot (one row per trial) and the summary across trials.
source("r/synthesis.R")
suppressPackageStartupMessages(library(ggplot2))
cs <- read.csv("docs/m7_rob2.csv"); tr <- read.csv("data/evidence_trials.csv")
cs <- cs[order(match(cs$study_id, tr$study_id)), ]
lab <- c("D1", "D2", "D3", "D4", "D5", "Overall")
long <- data.frame(trial = rep(cs$acronym, 6), domain = rep(lab, each = nrow(cs)),
                   level = unlist(cs[c(ROB2_DOMAINS, "overall")]))
long$trial <- factor(long$trial, rev(cs$acronym)); long$domain <- factor(long$domain, lab)
long$level <- factor(long$level, ROB2_LEVELS)
g <- ggplot(long, aes(domain, trial, fill = level)) + geom_tile(colour = "white", linewidth = 1.2) +
  geom_text(aes(label = c("+", "-", "x")[as.integer(level)]), size = 4.5, colour = "grey10") +
  scale_fill_manual(values = rob_colours[ROB2_LEVELS], name = NULL, drop = FALSE) + scale_x_discrete(position = "top") +
  labs(x = NULL, y = NULL, title = "RoB 2, kidney-failure result: consensus judgements (invented trials)",
       caption = "D1 randomization; D2 deviations from intended interventions; D3 missing outcome data; D4 outcome measurement; D5 selection of the reported result") +
  theme_minimal(base_size = 11) + theme(panel.grid = element_blank(), legend.position = "bottom")
ggsave("figures/day82_rob2_traffic.png", g, width = 8.5, height = 7, dpi = 110, bg = "white")
sm <- as.data.frame(table(domain = long$domain, level = long$level))
sm$share <- sm$Freq / nrow(cs)
g2 <- ggplot(sm, aes(share, factor(domain, rev(lab)), fill = level)) + geom_col(width = 0.7) +
  scale_fill_manual(values = rob_colours[ROB2_LEVELS], name = NULL) + scale_x_continuous(labels = scales::percent) +
  labs(x = "Share of trials", y = NULL, title = "RoB 2 summary across the 17 trials (D1-D5 as in the traffic-light plot)") + theme_minimal(base_size = 11)
ggsave("figures/day82_rob2_summary.png", g2, width = 9, height = 3.6, dpi = 110, bg = "white")
cat("figures/day82_rob2_traffic.png and figures/day82_rob2_summary.png written\n")
```

![RoB 2 traffic-light plot](figures/day82_rob2_traffic.png)

![RoB 2 summary](figures/day82_rob2_summary.png)

The traffic-light plot is the standard figure in Cochrane reviews and HTA reports; robvis, an R package, draws it from a table like `docs/m7_rob2.csv`. The summary plot shows the share of trials at each level by domain. robvis can weight the summary by each trial's weight in the meta-analysis, so that a small trial at high risk does not look like a problem for the whole evidence base.

---

## 82.5 ROBINS-I for cohort studies (30 min)

Non-randomized studies need a different tool, because their main threat, confounding, does not arise in a randomized trial. ROBINS-I (2016) judges each result against a hypothetical target trial. Its domains are rated low, moderate, serious or critical, and the overall judgement is at least as severe as the worst domain. Version 2 was launched in November 2024 and revised in 2025. It adds algorithms that suggest judgements from the signalling questions, adds questions on immortal time bias, and its 2025 revision drops the domain on deviations from intended interventions, leaving six. The course data use those six domains.

```r
# Day 82.5: ROBINS-I V2 for three cohort studies of SGLT2 inhibitors, and their results next to the trials'.
source("r/synthesis.R")
ri <- read.csv("data/robins_i_assessments.csv")
ri$overall <- robins_overall(ri[ROBINS_DOMAINS])
print(ri[c("study", "design", ROBINS_DOMAINS[1:3], "overall")], row.names = FALSE)
cat("\nnotes:\n"); cat(sprintf("  %s: %s\n", ri$study, ri$notes), sep = "")
e <- evidence_effects(); s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
f <- ma_common(s$yi, s$vi)
cat(sprintf("\nkidney failure, SGLT2 inhibitor: cohort studies HR %s; the %d trials pooled (common effect, preview of Day 83) %s\n",
            paste(sprintf("%.2f", ri$hr), collapse = ", "), nrow(s), hr_text(f$mu, f$mu + c(-1.96, 1.96) * f$se)))
write.csv(ri[c("study", "comparison", "hr", "lower_95", "upper_95", ROBINS_DOMAINS, "overall")], "docs/m7_robins_i.csv", row.names = FALSE)
cat("docs/m7_robins_i.csv written\n")
```

```text
        study                             design d1_confounding d2_classification d3_selection  overall
   Abara 2021       cohort (US insurance claims)        serious               low          low  serious
 Lambert 2022         cohort (Nordic registries)       moderate               low     moderate moderate
   Ortiz 2023 cohort (provincial claims, Canada)        serious           serious     critical critical

notes:
  Abara 2021: adjusted for measured baseline confounders; no data on albuminuria
  Lambert 2022: active comparator, new users, propensity-score weighting
  Ortiz 2023: follow-up starts at diagnosis; users had to survive until their first prescription

kidney failure, SGLT2 inhibitor: cohort studies HR 0.70, 0.62, 0.48; the 10 trials pooled (common effect, preview of Day 83) 0.77 (0.69 to 0.86)
docs/m7_robins_i.csv written
```

All three cohort studies report a larger benefit than the trials. Ortiz 2023 starts follow-up at diagnosis and classifies people as users if they later fill a prescription: the immortal time bias of Day 23, which is enough on its own for a critical rating. HTA agencies read such studies as supporting evidence. CDA-AMC's guidance for reporting real-world evidence asks sponsors to describe exactly these design choices.

---

## 82.6 Does bias show in the results? (25 min)

```r
# Day 82.6: do trials at higher risk of bias show larger effects? SGLT2 inhibitor vs placebo or standard
# care, pooled separately by overall risk of bias (common effect; Day 83 does this properly).
source("r/synthesis.R")
e <- evidence_effects(); cs <- read.csv("docs/m7_rob2.csv")
s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
s$rob <- cs$overall[match(s$study_id, cs$study_id)]
print(data.frame(trial = s$acronym, hr = s$hr, ci = sprintf("%.2f-%.2f", s$lower_95, s$upper_95), n = s$n_randomized, rob = s$rob), row.names = FALSE)
grp <- ifelse(s$rob == "low", "low", "some concerns or high")
res <- lapply(split(s, grp), function(x) ma_common(x$yi, x$vi))
for (g in names(res)) cat(sprintf("%-22s %d trials: HR %s\n", g, sum(grp == g), hr_text(res[[g]]$mu, res[[g]]$mu + c(-1.96, 1.96) * res[[g]]$se)))
r <- res[[2]]$mu - res[[1]]$mu; se <- sqrt(res[[1]]$se^2 + res[[2]]$se^2)
cat(sprintf("ratio of hazard ratios (higher risk / low risk): %s\n", hr_text(r, r + c(-1.96, 1.96) * se)))
```

```text
      trial   hr        ci    n           rob
   SAGE-CKD 0.70 0.57-0.85 4000           low
    CORAL-2 0.81 0.65-1.01 2600           low
     NEPHRA 0.68 0.47-0.97 1800           low
     TIDE-K 0.93 0.66-1.32 1200           low
 BRIDGE-DKD 0.71 0.49-1.04  900           low
       ORCA 0.76 0.32-1.81  400 some concerns
      LUMEN 0.63 0.36-1.09  600 some concerns
    PILOT-S 1.69 0.49-5.77  300          high
   SPRING-K 0.76 0.33-1.73  250          high
      TRIAD 1.32 0.74-2.36  900           low
low                    6 trials: HR 0.77 (0.69 to 0.87)
some concerns or high  4 trials: HR 0.75 (0.51 to 1.10)
ratio of hazard ratios (higher risk / low risk): 0.97 (0.65 to 1.45)
```

Here it does not: trials with some concerns or at high risk give a pooled HR of 0.75, against 0.77 for trials at low risk, and the interval of the ratio (0.65 to 1.45) is wide. Two lessons follow. First, a risk-of-bias judgement is about the *risk*, not a detected bias: PILOT-S is at high risk and happens to show harm (HR 1.69), the opposite of what its flaw would do on average. Second, four small trials carry little weight, so even a real bias in them could hardly move the pooled result. Meta-epidemiological studies find that flaws such as inadequate allocation concealment exaggerate effects on average, across many meta-analyses. One review rarely has the power to show it.

---

## 82.7 Only "high" counts (15 min)

**Bug of the day.** The overall judgement checks only whether any domain is high.

```r
# Day 82.7 bug of the day: the overall judgement checks only for "high", so a trial with "some concerns"
# in a domain is reported as low risk of bias.
source("r/synthesis.R")
cs <- read.csv("docs/m7_rob2.csv")
bug <- ifelse(apply(cs[ROB2_DOMAINS] == "high", 1, any), "high", "low")
print(rbind(bug = table(factor(bug, ROB2_LEVELS)), right = table(factor(cs$overall, ROB2_LEVELS))))
cat("trials wrongly called low:", paste(cs$acronym[bug != cs$overall], collapse = ", "), "\n")
e <- evidence_effects(); s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
for (lab in c("bug", "right")) {
  ov <- if (lab == "bug") bug else cs$overall
  x <- s[ov[match(s$study_id, cs$study_id)] == "low", ]
  f <- ma_common(x$yi, x$vi)
  cat(sprintf("%-5s low-risk sensitivity analysis: %d trials, HR %s\n", lab, nrow(x), hr_text(f$mu, f$mu + c(-1.96, 1.96) * f$se)))
}
```

```text
      low some concerns high
bug    15             0    2
right  12             3    2
trials wrongly called low: ORCA, LUMEN, KS-HEAD 
bug   low-risk sensitivity analysis: 8 trials, HR 0.77 (0.68 to 0.86)
right low-risk sensitivity analysis: 6 trials, HR 0.77 (0.69 to 0.87)
```

Three trials with "some concerns" are reported as low risk. The pooled estimate barely moves this time, but the risk-of-bias table, the GRADE certainty rating built on it and the description of the evidence are all wrong. An appraiser who looks at the domain columns will notice.

---

## 82.8 Each reviewer alone (20 min)

**Try it (20 min).** Apply the algorithm to each reviewer's own domain judgements. How often would one reviewer's overall judgement differ from the consensus? And does counting several "some concerns" as high change anything?

<details><summary>Solution</summary>

```r
# Day 82.8 Try it: would either reviewer alone have reached the consensus overall judgements? And what if
# several domains with some concerns count as high?
source("r/synthesis.R")
rb <- read.csv("data/rob2_assessments.csv")
cs <- read.csv("docs/m7_rob2.csv")
for (a in c("reviewer_1", "reviewer_2")) {
  x <- rb[rb$assessor == a, ]; ov <- rob2_overall(x[ROB2_DOMAINS])
  diff <- x$acronym[ov != cs$overall[match(x$study_id, cs$study_id)]]
  cat(sprintf("%s: overall differs from consensus for %d of 17 trials (%s)\n", a, length(diff), paste(diff, collapse = ", ")))
}
sev <- rob2_overall(cs[ROB2_DOMAINS], several_to_high = TRUE)
cat(sprintf("several 'some concerns' counted as high: %d trials change (%s)\n", sum(sev != cs$overall),
            if (any(sev != cs$overall)) paste(cs$acronym[sev != cs$overall], collapse = ", ") else "none"))
```

```text
reviewer_1: overall differs from consensus for 5 of 17 trials (NEPHRA, BRIDGE-DKD, ORCA, KELO-1, REN-303)
reviewer_2: overall differs from consensus for 5 of 17 trials (SAGE-CKD, TIDE-K, KELO-1, KELO-2, REN-301)
several 'some concerns' counted as high: 0 trials change (none)
```

Either reviewer alone would get the overall judgement wrong for 5 of 17 trials, mostly by raising "some concerns" in one domain of a sound trial. The stricter rule changes nothing here: the only trial with two domains of concern, SPRING-K, is already high. Whatever rule you choose, state it in the protocol before assessing.

</details>

---

## 82.9 Truth check (20 min)

The generator added a bias to two trials: PILOT-S (randomization by alternation) and SPRING-K (switching in the open standard-care arm).

```r
# Day 82.9 truth check: which trials are really biased, and by how much were the cohort studies off?
source("r/synthesis.R")
tt <- read.csv("data/truth/evidence_truth.csv"); pp <- read.csv("data/truth/evidence_params.csv")
cs <- read.csv("docs/m7_rob2.csv")
b <- unique(tt[tt$published == 1, c("study_id", "acronym", "bias")])
b$rob <- cs$overall[match(b$study_id, cs$study_id)]
print(table(rob2_overall = factor(b$rob, ROB2_LEVELS), truly_biased = ifelse(b$bias != 0, "yes", "no")))
cat("biased trials:", paste(sprintf("%s (log HR %+.2f, HR x %.2f)", b$acronym[b$bias != 0], b$bias[b$bias != 0], exp(b$bias[b$bias != 0])), collapse = "; "), "\n")
d <- pp$value[pp$parameter == "log_hr_sglt2_vs_placebo"]
ri <- read.csv("docs/m7_robins_i.csv")
cat(sprintf("\ntrue SGLT2 HR %.2f; cohort studies %s: ratio to truth %s\n", exp(d), paste(sprintf("%.2f", ri$hr), collapse = ", "),
            paste(sprintf("%.2f (%s)", ri$hr / exp(d), ri$overall), collapse = ", ")))
```

```text
               truly_biased
rob2_overall    no yes
  low           12   0
  some concerns  3   0
  high           0   2
biased trials: PILOT-S (log HR -0.25, HR x 0.78); SPRING-K (log HR -0.20, HR x 0.82) 

true SGLT2 HR 0.85; cohort studies 0.70, 0.62, 0.48: ratio to truth 0.82 (serious), 0.73 (moderate), 0.56 (critical)
```

The consensus judged exactly those two trials to be at high risk, and the three trials with some concerns are unbiased in the course world. That is the best case. In real reviews the link between a judgement and an actual bias is much looser, which is why sensitivity analyses restricted to low-risk trials are reported rather than trusted blindly. The cohort studies were off by factors of 0.82, 0.73 and 0.56, and the study rated critical was furthest from the truth.

---

## 82.10 Mini-project and Python check (45 min)

```r
# Day 82.10 mini-project: the risk-of-bias section of the review report.
source("r/synthesis.R")
cs <- read.csv("docs/m7_rob2.csv"); ri <- read.csv("docs/m7_robins_i.csv")
sym <- c("low" = "Low", "some concerns" = "Some concerns", "high" = "**High**")
md <- c("# Risk of bias (course exercise)", "", "*All trials and studies are invented.*", "",
  sprintf("Two reviewers assessed the kidney-failure result of each trial with RoB 2 (effect of assignment to the intervention), independently, and agreed a consensus. Overall, %d trials were at low risk of bias, %d had some concerns and %d were at high risk. Both high-risk trials were small and open-label: PILOT-S (randomization by alternation, allocation not concealed) and SPRING-K (switching to the SGLT2 inhibitor in the standard-care arm, analysed per protocol). The result of LUMEN raises some concerns about randomization (method not reported), ORCA about missing outcome data (12%% lost to follow-up) and KS-HEAD about deviations (open label).",
          sum(cs$overall == "low"), sum(cs$overall == "some concerns"), sum(cs$overall == "high")), "",
  "| Trial | D1 | D2 | D3 | D4 | D5 | Overall |", "|---|---|---|---|---|---|---|",
  apply(cs, 1, function(r) sprintf("| %s | %s |", r[["acronym"]], paste(sym[r[c(ROB2_DOMAINS, "overall")]], collapse = " | "))), "",
  "D1 randomization process; D2 deviations from intended interventions; D3 missing outcome data; D4 measurement of the outcome; D5 selection of the reported result.", "",
  sprintf("Three cohort studies (ROBINS-I V2) were not pooled with the trials. Their overall risk of bias was %s; all reported larger effects (HR %s) than the trials.",
          paste(sprintf("%s (%s)", tolower(ri$overall), ri$study), collapse = ", "), paste(sprintf("%.2f", ri$hr), collapse = ", ")))
writeLines(md, "docs/m7_risk_of_bias.md")
cat(strwrap(md[5], 100), sep = "\n"); cat("\ndocs/m7_risk_of_bias.md written\n")
```

```markdown
# Risk of bias (course exercise)

*All trials and studies are invented.*

Two reviewers assessed the kidney-failure result of each trial with RoB 2 (effect of assignment to the intervention), independently, and agreed a consensus. Overall, 12 trials were at low risk of bias, 3 had some concerns and 2 were at high risk. Both high-risk trials were small and open-label: PILOT-S (randomization by alternation, allocation not concealed) and SPRING-K (switching to the SGLT2 inhibitor in the standard-care arm, analysed per protocol). The result of LUMEN raises some concerns about randomization (method not reported), ORCA about missing outcome data (12% lost to follow-up) and KS-HEAD about deviations (open label).

| Trial | D1 | D2 | D3 | D4 | D5 | Overall |
|---|---|---|---|---|---|---|
| SAGE-CKD | Low | Low | Low | Low | Low | Low |
| CORAL-2 | Low | Low | Low | Low | Low | Low |
| NEPHRA | Low | Low | Low | Low | Low | Low |
| TIDE-K | Low | Low | Low | Low | Low | Low |
| BRIDGE-DKD | Low | Low | Low | Low | Low | Low |
| ORCA | Low | Low | Some concerns | Low | Low | Some concerns |
| LUMEN | Some concerns | Low | Low | Low | Low | Some concerns |
| PILOT-S | **High** | Some concerns | Low | Low | Low | **High** |
| SPRING-K | Some concerns | **High** | Low | Low | Some concerns | **High** |
| KELO-1 | Low | Low | Low | Low | Low | Low |
| KELO-2 | Low | Low | Low | Low | Low | Low |
| KELO-3 | Low | Low | Low | Low | Low | Low |
| KS-HEAD | Low | Some concerns | Low | Low | Low | Some concerns |
| TRIAD | Low | Low | Low | Low | Low | Low |
| REN-301 | Low | Low | Low | Low | Low | Low |
| REN-302 | Low | Low | Low | Low | Low | Low |
| REN-303 | Low | Low | Low | Low | Low | Low |

D1 randomization process; D2 deviations from intended interventions; D3 missing outcome data; D4 measurement of the outcome; D5 selection of the reported result.

Three cohort studies (ROBINS-I V2) were not pooled with the trials. Their overall risk of bias was serious (Abara 2021), moderate (Lambert 2022), critical (Ortiz 2023); all reported larger effects (HR 0.70, 0.62, 0.48) than the trials.
```

> **Why it matters at work:** CDA-AMC reviewers assess risk of bias in the sponsor's pivotal trials and in the studies behind its indirect comparisons, and the results feed the GRADE certainty ratings in the clinical review. INESSS reports its own appraisal of quality in its evaluations. A submission that relies on open-label trials or real-world comparisons without saying how bias was assessed will be marked down.
>
> **Where you'll meet this:** Cochrane Handbook (version 6.5), chapters 8 (RoB 2) and 25 (ROBINS-I); Sterne and colleagues, RoB 2 (BMJ, 2019); the ROBINS-I V2 tool and guidance on riskofbias.info; CDA-AMC's guidance for reporting real-world evidence.

```python
"""Day 82: the RoB 2 overall algorithm and reviewer agreement, again in pandas."""

import pandas as pd

rb = pd.read_csv("data/rob2_assessments.csv")
dom = [c for c in rb.columns if c.startswith("d")]


def overall(row):
    v = set(row[dom])
    return "high" if "high" in v else "some concerns" if "some concerns" in v else "low"


rb["algo"] = rb.apply(overall, axis=1)
print("entered overall differs from the algorithm:", rb.loc[rb.algo != rb.overall_reported, ["acronym", "assessor"]].values.tolist())
r1 = rb[rb.assessor == "reviewer_1"].set_index("study_id")
r2 = rb[rb.assessor == "reviewer_2"].set_index("study_id")
for d in dom:
    po = (r1[d] == r2[d]).mean()
    pe = sum((r1[d] == v).mean() * (r2[d] == v).mean() for v in ("low", "some concerns", "high"))
    print(f"{d:24s} agreement {po:.2f}  kappa {(po - pe) / (1 - pe):.2f}")
print(rb[rb.assessor == "consensus"].algo.value_counts().to_dict())
```

```text
entered overall differs from the algorithm: [['ORCA', 'reviewer_2']]
d1_randomization         agreement 0.76  kappa 0.48
d2_deviations            agreement 0.82  kappa 0.59
d3_missing_data          agreement 0.76  kappa 0.31
d4_outcome_measurement   agreement 0.82  kappa -0.09
d5_reported_result       agreement 0.94  kappa 0.64
{'low': 12, 'some concerns': 3, 'high': 2}
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 82: RoB 2 with consensus and algorithm, reviewer agreement, traffic lights, ROBINS-I V2"
```

### Day 82 checklist

- [ ] I assess the risk of bias of a specific result, for a stated effect of interest
- [ ] I apply the RoB 2 algorithm from domain judgements to an overall judgement, and catch entries that break it
- [ ] I report agreement between reviewers with raw agreement and kappa, and explain the kappa paradox
- [ ] I use ROBINS-I for non-randomized studies and recognize immortal time bias as a critical flaw
- [ ] I check whether results differ by risk of bias, and know how little a small set of trials can show

## Bloc français (30 min)

**Thème : le risque de biais.**

> Deux évaluateurs ont jugé le risque de biais de chaque essai avec l'outil RoB 2, puis ont établi un consensus. Douze essais présentent un faible risque de biais, trois suscitent certaines préoccupations et deux présentent un risque élevé. Les études de cohorte ont été évaluées avec ROBINS-I ; l'une d'elles présente un risque critique en raison d'un biais de temps immortel.

| Français | English |
|---|---|
| le risque de biais | risk of bias |
| le domaine | domain |
| la question d'orientation | signalling question |
| le processus de randomisation | randomization process |
| l'écart par rapport à l'intervention prévue | deviation from intended intervention |
| les données manquantes | missing data |
| la mesure du critère de jugement | outcome measurement |
| la sélection du résultat rapporté | selection of the reported result |
| faible / certaines préoccupations / élevé | low / some concerns / high |
| le facteur de confusion | confounder |
| le biais de temps immortel | immortal time bias |
| le jugement global | overall judgement |

**Exercices**

1. Translate: "The risk of bias is judged for a specific result, not for the whole trial."
2. Translate: « Un faible accord kappa peut cacher un accord brut élevé. »
3. In three French sentences, explain why the cohort studies were not pooled with the trials.

<details><summary>Réponses</summary>

1. *Le risque de biais est évalué pour un résultat précis, et non pour l'essai dans son ensemble.*
2. "A low kappa can hide high raw agreement."
3. Example: *Les études de cohorte ne sont pas randomisées : les patients traités diffèrent des autres de façons qui influencent le risque. Leur risque de biais est sérieux ou critique. Elles surestiment l'effet du traitement par rapport aux essais.*

</details>

---

# DAY 83 — Pairwise Meta-Analysis and Heterogeneity

Ten trials compared the SGLT2 inhibitor with placebo or standard care. Meta-analysis combines them into one estimate, weighting each trial by its precision, and asks whether they estimate one common effect or effects that genuinely differ. Today you extract the effects, pool them by hand with the common-effect model and three random-effects variants, check every number against metafor, and examine heterogeneity, small-study effects and the influence of single trials.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 83.1 From a published HR to a log HR and its SE |
| 0:30 – 1:00 | 83.2 The common-effect model |
| 1:00 – 1:15 | Break |
| 1:15 – 1:55 | 83.3 Random effects: DL, REML, HKSJ |
| 1:55 – 2:20 | 83.4 Heterogeneity |
| 2:20 – 2:35 | Break |
| 2:35 – 2:55 | 83.5 The forest plot |
| 2:55 – 3:25 | 83.6 Small-study effects and sensitivity analyses |
| 3:25 – 3:40 | 83.7 Pooling on the wrong scale |
| 3:40 – 4:00 | 83.8 Few trials |
| 4:00 – 4:20 | 83.9 Truth check |
| 4:20 – 5:00 | 83.10 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 83.1 From a published HR to a log HR and its SE (30 min)

Trials publish a hazard ratio with a 95% confidence interval. Meta-analysis works with the log HR, which is approximately normal, and its standard error, which the interval gives back:

$$\text{SE} = \frac{\log(\text{upper}) - \log(\text{lower})}{2 \times 1.96}$$

```r
# Log ratio and its standard error from a reported ratio's confidence interval.
se_from_ci <- function(lower, upper, level = 0.95) (log(upper) - log(lower)) / (2 * qnorm(1 - (1 - level) / 2))
```

```r
# Day 83.1: from what trials report to what meta-analysis needs: log hazard ratios and standard errors
# recovered from the reported 95% confidence intervals, checked against the arm-level counts.
source("r/synthesis.R")
e <- evidence_effects()
a <- read.csv("data/evidence_arms.csv")
lr <- function(s, t) with(a[a$study_id == s & a$treatment == t, ], log(events / person_years))
e$yi_arms <- mapply(function(s, t, c) lr(s, t) - lr(s, c), e$study_id, e$treatment, e$comparator)
e$sei_arms <- mapply(function(s, t, c) sqrt(sum(1 / a$events[a$study_id == s & a$treatment %in% c(t, c)])), e$study_id, e$treatment, e$comparator)
show <- e[c("acronym", "treatment", "comparator", "hr", "lower_95", "upper_95", "yi", "sei", "yi_arms", "sei_arms")]
show[7:10] <- round(show[7:10], 3)
print(show, row.names = FALSE)
cat(sprintf("\nlargest difference, reported vs arm-level: log HR %.3f, SE %.3f (rounding of the published HR and CI to 2 decimals)\n",
            max(abs(e$yi - e$yi_arms)), max(abs(e$sei - e$sei_arms))))
write.csv(e, "docs/m7_effects.csv", row.names = FALSE)
cat("docs/m7_effects.csv written\n")
```

```text
    acronym                 treatment      comparator   hr lower_95 upper_95     yi   sei yi_arms sei_arms
   SAGE-CKD           SGLT2 inhibitor         placebo 0.70     0.57     0.85 -0.357 0.102  -0.362    0.104
    CORAL-2           SGLT2 inhibitor         placebo 0.81     0.65     1.01 -0.211 0.112  -0.213    0.114
     NEPHRA           SGLT2 inhibitor         placebo 0.68     0.47     0.97 -0.386 0.185  -0.385    0.184
     TIDE-K           SGLT2 inhibitor         placebo 0.93     0.66     1.32 -0.073 0.177  -0.071    0.177
 BRIDGE-DKD           SGLT2 inhibitor         placebo 0.71     0.49     1.04 -0.342 0.192  -0.338    0.193
       ORCA           SGLT2 inhibitor         placebo 0.76     0.32     1.81 -0.274 0.442  -0.270    0.441
      LUMEN           SGLT2 inhibitor         placebo 0.63     0.36     1.09 -0.462 0.283  -0.467    0.281
    PILOT-S           SGLT2 inhibitor   standard care 1.69     0.49     5.77  0.525 0.629   0.525    0.627
   SPRING-K           SGLT2 inhibitor   standard care 0.76     0.33     1.73 -0.274 0.423  -0.277    0.421
     KELO-1                   Kelorin         placebo 0.86     0.69     1.07 -0.151 0.112  -0.150    0.110
     KELO-2                   Kelorin         placebo 0.77     0.52     1.15 -0.261 0.202  -0.259    0.204
     KELO-3                   Kelorin         placebo 0.60     0.38     0.93 -0.511 0.228  -0.518    0.226
    KS-HEAD                   Kelorin SGLT2 inhibitor 0.63     0.37     1.06 -0.462 0.269  -0.460    0.267
      TRIAD           SGLT2 inhibitor         placebo 1.32     0.74     2.36  0.278 0.296   0.279    0.295
      TRIAD                   Kelorin         placebo 1.20     0.66     2.17  0.182 0.304   0.181    0.303
    REN-301                   Renavex         placebo 0.73     0.57     0.92 -0.315 0.122  -0.320    0.123
    REN-302                   Renavex         placebo 0.75     0.49     1.17 -0.288 0.222  -0.284    0.224
    REN-303 Renavex + SGLT2 inhibitor SGLT2 inhibitor 0.59     0.42     0.84 -0.528 0.177  -0.522    0.178

largest difference, reported vs arm-level: log HR 0.007, SE 0.002 (rounding of the published HR and CI to 2 decimals)
docs/m7_effects.csv written
```

Where arm-level counts are published, recompute the effect as a check on the extraction. Here the largest difference is 0.007 on the log scale, which is rounding to two decimals. A real extraction is done by two people independently, exactly because typing errors are common.

---

## 83.2 The common-effect model (30 min)

If all trials estimate the same true effect θ, the best estimate weights each trial by the inverse of its variance:

$$\hat\theta = \frac{\sum_i w_i y_i}{\sum_i w_i},\qquad w_i = \frac{1}{v_i},\qquad \text{SE}(\hat\theta) = \frac{1}{\sqrt{\sum_i w_i}}$$

Cochran's Q, the weighted sum of squared deviations from θ̂, tests whether the trials disagree more than chance allows. I² is the share of that variation beyond chance: (Q − df)/Q, floored at 0.

```r
# Common-effect (inverse-variance) meta-analysis of estimates y with variances v.
ma_common <- function(y, v) {
  w <- 1 / v; mu <- sum(w * y) / sum(w)
  q <- sum(w * (y - mu)^2); k <- length(y)
  list(mu = mu, se = sqrt(1 / sum(w)), Q = q, df = k - 1, p_Q = pchisq(q, k - 1, lower.tail = FALSE),
       I2 = max(0, (q - (k - 1)) / q), weights = w / sum(w))
}

tau2_dl <- function(y, v) {
  w <- 1 / v; f <- ma_common(y, v)
  max(0, (f$Q - f$df) / (sum(w) - sum(w^2) / sum(w)))
}
```

---

## 83.3 Random effects: DL, REML, HKSJ (40 min)

The random-effects model lets each trial have its own true effect, drawn from a distribution with mean μ and standard deviation τ; the weights become 1/(vᵢ + τ²).

- **DerSimonian–Laird (DL)** estimates τ² by the method of moments from Q. It is quick, but it underestimates τ² when there are few trials.
- **REML** estimates τ² by restricted maximum likelihood. Cochrane endorsed new random-effects recommendations in 2022, and RevMan now uses REML as its default.
- **Hartung–Knapp–Sidik–Jonkman (HKSJ)** rescales the standard error of μ by the observed spread of the trials and uses a t distribution with k − 1 degrees of freedom. RevMan now offers it, recommended when τ² > 0 and there are more than two studies. Partlett and Riley (2016) found it performs well over a wide range of scenarios, though its coverage is slightly too low when heterogeneity is low.

```r
# Restricted maximum likelihood: maximise the restricted log-likelihood over tau^2.
tau2_reml <- function(y, v) {
  rll <- function(t2) {
    w <- 1 / (v + t2); mu <- sum(w * y) / sum(w)
    -0.5 * (sum(log(v + t2)) + log(sum(w)) + sum(w * (y - mu)^2))
  }
  t <- optimize(rll, c(0, 10 * var(y) + 10 * max(v)), maximum = TRUE, tol = 1e-12)$maximum
  if (rll(0) >= rll(t)) 0 else t
}

# Random-effects meta-analysis: tau^2 by DL or REML; Wald (normal) or Hartung-Knapp-Sidik-Jonkman (t,
# k - 1 df) interval; prediction interval of Higgins, Thompson and Spiegelhalter (t, k - 2 df).
# hksj_floor = TRUE never lets the HKSJ standard error fall below the Wald one (the "ad hoc" modification).
ma_random <- function(y, v, method = "REML", hksj = FALSE, level = 0.95, hksj_floor = FALSE) {
  k <- length(y)
  t2 <- if (method == "DL") tau2_dl(y, v) else tau2_reml(y, v)
  w <- 1 / (v + t2); mu <- sum(w * y) / sum(w); se <- sqrt(1 / sum(w))
  a <- 1 - (1 - level) / 2
  if (hksj) {
    se <- sqrt(sum(w * (y - mu)^2) / ((k - 1) * sum(w)))
    if (hksj_floor) se <- max(se, sqrt(1 / sum(w)))
    ci <- mu + c(-1, 1) * qt(a, k - 1) * se
  } else ci <- mu + c(-1, 1) * qnorm(a) * se
  f <- ma_common(y, v)
  list(mu = mu, se = se, ci = ci, tau2 = t2, tau = sqrt(t2),
       pi = if (k > 2) mu + c(-1, 1) * qt(a, k - 2) * sqrt(t2 + 1 / sum(w)) else c(NA, NA),
       Q = f$Q, I2 = f$I2, weights = w / sum(w))
}
```

```r
# Day 83.2-83.4: SGLT2 inhibitor vs placebo or standard care - common effect, DerSimonian-Laird, REML,
# Hartung-Knapp-Sidik-Jonkman, prediction interval; by hand, then with metafor.
source("r/synthesis.R")
suppressPackageStartupMessages(library(metafor))
e <- read.csv("docs/m7_effects.csv")
s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
fe <- ma_common(s$yi, s$vi)
dl <- ma_random(s$yi, s$vi, "DL"); re <- ma_random(s$yi, s$vi, "REML"); hk <- ma_random(s$yi, s$vi, "REML", hksj = TRUE)
m_fe <- rma(yi, vi, data = s, method = "EE"); m_dl <- rma(yi, vi, data = s, method = "DL")
m_re <- rma(yi, vi, data = s, method = "REML"); m_hk <- rma(yi, vi, data = s, method = "REML", test = "knha")
tab <- data.frame(model = c("common effect", "random, DerSimonian-Laird", "random, REML", "random, REML + HKSJ"),
  hr = exp(c(fe$mu, dl$mu, re$mu, hk$mu)),
  lower = exp(c(fe$mu - 1.96 * fe$se, dl$ci[1], re$ci[1], hk$ci[1])), upper = exp(c(fe$mu + 1.96 * fe$se, dl$ci[2], re$ci[2], hk$ci[2])),
  tau = c(0, dl$tau, re$tau, hk$tau),
  metafor_hr = exp(sapply(list(m_fe, m_dl, m_re, m_hk), function(m) m$b[1])),
  metafor_lower = exp(sapply(list(m_fe, m_dl, m_re, m_hk), function(m) m$ci.lb)),
  metafor_upper = exp(sapply(list(m_fe, m_dl, m_re, m_hk), function(m) m$ci.ub)))
print(format(tab, digits = 3), row.names = FALSE)
cat(sprintf("\nlargest difference from metafor (log scale): %.1e\n", max(abs(log(tab$hr / tab$metafor_hr)), abs(log(tab$lower / tab$metafor_lower)))))
cat(sprintf("\nheterogeneity: Q = %.2f on %d df (p = %.2f); I2 = %.0f%%; tau (REML) = %.3f, 95%% CI %.3f to %.3f (Q-profile)\n",
            fe$Q, fe$df, fe$p_Q, 100 * fe$I2, re$tau, sqrt(confint(m_re)$random["tau^2", "ci.lb"]), sqrt(confint(m_re)$random["tau^2", "ci.ub"])))
cat(sprintf("prediction interval for the HR in a new trial (REML, t on %d df): %.2f to %.2f\n", nrow(s) - 2, exp(re$pi[1]), exp(re$pi[2])))
cat(sprintf("metafor's predict() for the same model (normal quantile): %.2f to %.2f\n", exp(predict(m_re)$pi.lb), exp(predict(m_re)$pi.ub)))
write.csv(tab, "docs/m7_pairwise.csv", row.names = FALSE)
cat("docs/m7_pairwise.csv written\n")
```

```text
                     model    hr lower upper tau metafor_hr metafor_lower metafor_upper
             common effect 0.771 0.689 0.864   0      0.771         0.689         0.864
 random, DerSimonian-Laird 0.771 0.689 0.864   0      0.771         0.689         0.864
              random, REML 0.771 0.689 0.864   0      0.771         0.689         0.864
       random, REML + HKSJ 0.771 0.681 0.874   0      0.771         0.681         0.874

largest difference from metafor (log scale): 2.1e-06

heterogeneity: Q = 8.23 on 9 df (p = 0.51); I2 = 0%; tau (REML) = 0.000, 95% CI 0.000 to 0.399 (Q-profile)
prediction interval for the HR in a new trial (REML, t on 8 df): 0.68 to 0.88
metafor's predict() for the same model (normal quantile): 0.69 to 0.86
docs/m7_pairwise.csv written
```

All four models give HR 0.77, because τ is estimated at 0 and the random-effects weights equal the common-effect ones. Only HKSJ widens the interval (0.68 to 0.87), because it uses t on 9 degrees of freedom. The hand calculations match metafor to 2 × 10⁻⁶: that remainder is the REML optimizer's tolerance.

---

## 83.4 Heterogeneity (25 min)

Q = 8.2 on 9 degrees of freedom, I² = 0% and τ = 0: no sign that the trials disagree. But the 95% confidence interval for τ runs from 0 to 0.40. A τ of 0.40 would mean that the true HR in individual trials ranged over a factor of about 4.8 (from e^(−1.96 × 0.40) to e^(1.96 × 0.40) around the mean). Ten trials, most of them small, cannot rule that out. "No heterogeneity was detected" is not "the effect is the same everywhere".

The prediction interval answers a payer's question directly: what HR might the drug show in a new population like these? It is μ ± t(k−2) × √(τ² + SE²), here 0.68 to 0.88. metafor's `predict()` uses the normal quantile by default and gives a slightly narrower 0.69 to 0.86; state which one you report. With τ estimated at 0, the prediction interval is close to the confidence interval, and it would be much wider if τ were as large as the data allow.

---

## 83.5 The forest plot (20 min)

```r
# Day 83.5: forest plot - each trial's HR and 95% CI, its weight, the pooled REML estimate (HKSJ interval)
# and the prediction interval.
source("r/synthesis.R")
suppressPackageStartupMessages(library(ggplot2))
e <- read.csv("docs/m7_effects.csv"); cs <- read.csv("docs/m7_rob2.csv")
s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
hk <- ma_random(s$yi, s$vi, "REML", hksj = TRUE)
s$w <- hk$weights; s$rob <- factor(cs$overall[match(s$study_id, cs$study_id)], ROB2_LEVELS)
s <- s[order(s$year), ]
s$label <- sprintf("%s (%d)", s$acronym, s$year)
s$pos <- rev(seq_len(nrow(s))) + 2
txt <- sprintf("%.2f (%.2f-%.2f)   %4.1f%%", s$hr, s$lower_95, s$upper_95, 100 * s$w)
dia <- data.frame(x = exp(c(hk$ci[1], hk$mu, hk$ci[2], hk$mu)), y = c(1, 1.35, 1, 0.65))
g <- ggplot(s) + geom_vline(xintercept = 1, colour = "grey60") +
  geom_segment(aes(x = lower_95, xend = upper_95, y = pos, yend = pos), colour = "grey30") +
  geom_point(aes(hr, pos, size = w, colour = rob), shape = 15) +
  geom_polygon(data = dia, aes(x, y), fill = M7_COLOUR) +
  annotate("segment", x = exp(hk$pi[1]), xend = exp(hk$pi[2]), y = 0.2, yend = 0.2, colour = M7_COLOUR, linewidth = 1.2) +
  geom_text(aes(0.025, pos, label = label), hjust = 0, size = 3.4) + geom_text(aes(3.2, pos, label = txt), hjust = 0, size = 3.2, family = "mono") +
  annotate("text", x = 0.025, y = c(1, 0.2), label = c("Random effects (REML, HKSJ)", "Prediction interval"), hjust = 0, size = 3.4, fontface = "bold") +
  annotate("text", x = 3.2, y = 1, label = sprintf("%.2f (%.2f-%.2f)", exp(hk$mu), exp(hk$ci[1]), exp(hk$ci[2])), hjust = 0, size = 3.2, family = "mono", fontface = "bold") +
  annotate("text", x = 3.2, y = max(s$pos) + 1, label = "HR (95% CI)    weight", hjust = 0, size = 3.2, family = "mono") +
  scale_x_log10(breaks = c(0.125, 0.25, 0.5, 1, 2), labels = c("0.125", "0.25", "0.5", "1", "2"), limits = c(0.025, 14)) + scale_size_area(max_size = 6, guide = "none") +
  scale_colour_manual(values = rob_colours[ROB2_LEVELS], name = "Risk of bias") +
  labs(x = "Hazard ratio, kidney failure (log scale; < 1 favours the SGLT2 inhibitor)", y = NULL,
       title = sprintf("SGLT2 inhibitor vs placebo or standard care: %d invented trials", nrow(s)),
       subtitle = sprintf("tau = %.2f, I2 = %.0f%%", hk$tau, 100 * hk$I2)) +
  theme_minimal(base_size = 11) + theme(axis.text.y = element_blank(), panel.grid = element_blank(), legend.position = "bottom")
ggsave("figures/day83_forest.png", g, width = 10, height = 5.8, dpi = 110, bg = "white")
cat("figures/day83_forest.png written\n")
```

![Forest plot: SGLT2 inhibitor vs placebo](figures/day83_forest.png)

SAGE-CKD and CORAL-2 carry 58% of the weight between them. The two high-risk trials, the red squares, carry 2.7%: PILOT-S's interval runs from 0.49 to 5.77. Ordering by year shows the evidence building up; ordering by weight or by risk of bias are common alternatives.

---

## 83.6 Small-study effects and sensitivity analyses (30 min)

If small trials with unfavourable results go unpublished, the published small trials lean towards benefit, and the funnel plot (effect against standard error) is lopsided. Egger's test regresses the standardized effect on precision; an intercept far from zero signals asymmetry.

```r
# Day 83.6: small-study effects and sensitivity analyses - funnel plot, Egger's test, trim and fill,
# risk-of-bias subgroups, leave-one-out.
source("r/synthesis.R")
suppressPackageStartupMessages({library(metafor); library(ggplot2)})
e <- read.csv("docs/m7_effects.csv"); cs <- read.csv("docs/m7_rob2.csv")
s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
s$rob <- cs$overall[match(s$study_id, cs$study_id)]
m <- rma(yi, vi, data = s, method = "REML", test = "knha")
eg <- egger(s$yi, s$sei); rt <- regtest(rma(yi, vi, data = s, method = "EE"), model = "lm")
cat(sprintf("Egger's test (by hand): intercept %.2f (SE %.2f), p = %.2f; metafor regtest: p = %.2f\n", eg["intercept"], eg["se"], eg["p"], rt$pval))
tf <- trimfill(rma(yi, vi, data = s, method = "REML"))
cat(sprintf("trim and fill: %d trial(s) imputed on the %s side; HR %.2f (REML, before %.2f)\n", tf$k0, ifelse(tf$side == "left", "left (favourable)", "right (unfavourable)"), exp(tf$b[1]), exp(m$b[1])))
sub <- rma(yi, vi, mods = ~ I(rob != "low"), data = s, method = "REML", test = "knha")
cat(sprintf("\nsubgroup by risk of bias (meta-regression, HKSJ): ratio of HRs, some concerns or high vs low = %.2f (95%% CI %.2f to %.2f), p = %.2f\n",
            exp(sub$b[2]), exp(sub$ci.lb[2]), exp(sub$ci.ub[2]), sub$pval[2]))
lo <- ma_random(s$yi[s$rob == "low"], s$vi[s$rob == "low"], "REML", hksj = TRUE)
cat(sprintf("sensitivity, low risk of bias only (%d trials): HR %s\n", sum(s$rob == "low"), hr_text(lo$mu, lo$ci)))
l1 <- leave1out(m)
cat(sprintf("leave-one-out: HR from %.2f (without %s) to %.2f (without %s)\n", exp(min(l1$estimate)), s$acronym[which.min(l1$estimate)],
            exp(max(l1$estimate)), s$acronym[which.max(l1$estimate)]))
se_grid <- seq(0, max(s$sei) * 1.1, length.out = 50); mu0 <- m$b[1]
g <- ggplot(s, aes(yi, sei)) +
  geom_line(data = data.frame(x = c(mu0 - 1.96 * se_grid, rev(mu0 + 1.96 * se_grid)), y = c(se_grid, rev(se_grid))), aes(x, y), colour = "grey60", linetype = 2) +
  geom_vline(xintercept = mu0, colour = M7_COLOUR) + geom_point(aes(colour = factor(rob, ROB2_LEVELS)), size = 3) +
  geom_text(aes(label = acronym), nudge_y = -0.025, size = 3) +
  scale_y_reverse() + scale_colour_manual(values = rob_colours[ROB2_LEVELS], name = "Risk of bias") +
  labs(x = "log hazard ratio", y = "Standard error", title = "Funnel plot: SGLT2 inhibitor trials (invented)",
       subtitle = sprintf("Egger's test p = %.2f; with 10 trials the test has little power", eg["p"])) + theme_minimal(base_size = 11)
ggsave("figures/day83_funnel.png", g, width = 8, height = 5.5, dpi = 110, bg = "white")
cat("figures/day83_funnel.png written\n")
```

```text
Egger's test (by hand): intercept 0.74 (SE 0.61), p = 0.26; metafor regtest: p = 0.26
trim and fill: 0 trial(s) imputed on the left (favourable) side; HR 0.77 (REML, before 0.77)

subgroup by risk of bias (meta-regression, HKSJ): ratio of HRs, some concerns or high vs low = 0.97 (95% CI 0.60 to 1.57), p = 0.89
sensitivity, low risk of bias only (6 trials): HR 0.77 (0.65 to 0.92)
leave-one-out: HR from 0.75 (without TIDE-K) to 0.81 (without SAGE-CKD)
figures/day83_funnel.png written
```

![Funnel plot](figures/day83_funnel.png)

Nothing stands out here:

- Egger's p is 0.26, and trim and fill imputes no missing trials.
- The risk-of-bias subgroups do not differ (ratio of HRs 0.97).
- The low-risk trials alone give the same HR, 0.77.
- No single trial moves the estimate outside 0.75 to 0.81.

With 10 trials, Egger's test has little power, and the Cochrane Handbook advises against funnel-plot tests with fewer than ten studies. The registry, not the funnel plot, is the better evidence on missing trials: two completed SGLT2 trials have no results (83.9).

---

## 83.7 Pooling on the wrong scale (15 min)

**Bug of the day.** The hazard ratios are pooled as they are, with standard errors taken from the width of the confidence interval on the HR scale.

```r
# Day 83.7 bug of the day: hazard ratios pooled on their own scale, with standard errors taken from the
# width of the confidence interval on that scale.
source("r/synthesis.R")
e <- read.csv("docs/m7_effects.csv")
s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
se_bug <- (s$upper_95 - s$lower_95) / 3.92
b <- ma_common(s$hr, se_bug^2); r <- ma_common(s$yi, s$vi)
cat(sprintf("bug:   pooled HR %.3f (%.3f to %.3f)\n", b$mu, b$mu - 1.96 * b$se, b$mu + 1.96 * b$se))
cat(sprintf("right: pooled HR %s\n", hr_text(r$mu, r$mu + c(-1.96, 1.96) * r$se, 3)))
for (t in c(s$acronym[which.min(s$hr)], "TRIAD", "PILOT-S"))
  cat(sprintf("weight of %s (HR %.2f): bug %.1f%%, right %.1f%%\n", t, s$hr[s$acronym == t], 100 * b$weights[s$acronym == t], 100 * r$weights[s$acronym == t]))
cat("On the HR scale the CI is not symmetric and its width grows with the HR, so trials with large HRs\n",
    "get too little weight and trials with small HRs too much. Ratios are pooled as logs.\n", sep = "")
```

```text
bug:   pooled HR 0.746 (0.659 to 0.832)
right: pooled HR 0.771 (0.689 to 0.864)
weight of LUMEN (HR 0.63): bug 5.6%, right 4.2%
weight of TRIAD (HR 1.32): bug 1.1%, right 3.8%
weight of PILOT-S (HR 1.69): bug 0.1%, right 0.8%
On the HR scale the CI is not symmetric and its width grows with the HR, so trials with large HRs
get too little weight and trials with small HRs too much. Ratios are pooled as logs.
```

The bug moves the pooled HR from 0.77 to 0.75 and shifts weight towards trials showing benefit. On the HR scale the interval is skewed and its width grows with the HR, so a trial showing harm looks less precise than it is. Ratios (HR, OR, RR) are always pooled as logs and transformed back at the end.

---

## 83.8 Few trials (20 min)

**Try it (20 min).** Pool Kelorin vs placebo (four trials) and Renavex vs placebo (two). Compare the Wald interval, HKSJ, and HKSJ with its standard error never allowed below the Wald one (metafor's `test = "adhoc"`).

<details><summary>Solution</summary>

```r
# Day 83.8 Try it: Kelorin vs placebo (4 trials) and Renavex vs placebo (2 trials) - Wald, HKSJ and the
# HKSJ interval that is never narrower than Wald.
source("r/synthesis.R")
suppressPackageStartupMessages(library(metafor))
e <- read.csv("docs/m7_effects.csv")
for (trt in c("Kelorin", "Renavex")) {
  s <- e[e$treatment == trt & e$comparator == "placebo", ]
  re <- ma_random(s$yi, s$vi, "REML"); hk <- ma_random(s$yi, s$vi, "REML", hksj = TRUE)
  hf <- ma_random(s$yi, s$vi, "REML", hksj = TRUE, hksj_floor = TRUE)
  ad <- rma(yi, vi, data = s, method = "REML", test = "adhoc")
  cat(sprintf("%s vs placebo, %d trials (%s), tau %.2f\n  Wald %s | HKSJ %s | HKSJ, floor at Wald %s (metafor test = \"adhoc\": %.2f to %.2f)\n",
              trt, nrow(s), paste(s$acronym, collapse = ", "), re$tau, hr_text(re$mu, re$ci), hr_text(hk$mu, hk$ci), hr_text(hf$mu, hf$ci),
              exp(ad$ci.lb), exp(ad$ci.ub)))
}
```

```text
Kelorin vs placebo, 4 trials (KELO-1, KELO-2, KELO-3, TRIAD), tau 0.00
  Wald 0.82 (0.69 to 0.97) | HKSJ 0.82 (0.61 to 1.12) | HKSJ, floor at Wald 0.82 (0.61 to 1.12) (metafor test = "adhoc": 0.61 to 1.12)
Renavex vs placebo, 2 trials (REN-301, REN-302), tau 0.00
  Wald 0.73 (0.60 to 0.91) | HKSJ 0.73 (0.64 to 0.85) | HKSJ, floor at Wald 0.73 (0.19 to 2.86) (metafor test = "adhoc": 0.19 to 2.86)
```

For Kelorin, HKSJ widens the interval to 0.61–1.12, because TRIAD (HR 1.20) disagrees with the KELO trials. For Renavex the two trials agree almost exactly (0.73 and 0.75), so the observed spread is *smaller* than chance would give, and plain HKSJ gives an interval narrower than the Wald one. With the floor, t on 1 degree of freedom (97.5th percentile 12.7) gives 0.19 to 2.86. Two trials cannot estimate τ; report the common-effect result with that caveat. The method choice matters most exactly where the evidence is thinnest, so pre-specify it.

</details>

---

## 83.9 Truth check (20 min)

```r
# Day 83.9 truth check: the pooled SGLT2 effect against the truth, and what the unpublished trials and the
# biased trials did to it.
source("r/synthesis.R")
e <- read.csv("docs/m7_effects.csv"); cs <- read.csv("docs/m7_rob2.csv")
tt <- read.csv("data/truth/evidence_truth.csv"); pp <- read.csv("data/truth/evidence_params.csv")
s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), c("acronym", "study_id", "yi", "vi")]
u <- tt[tt$published == 0, ]
un <- do.call(rbind, lapply(split(u, u$acronym), function(x) data.frame(acronym = x$acronym[1], study_id = x$study_id[1],
  yi = log(x$events[2] / x$person_years[2]) - log(x$events[1] / x$person_years[1]), vi = sum(1 / x$events))))
fit <- function(d) { r <- ma_random(d$yi, d$vi, "REML", hksj = TRUE); sprintf("%s, tau %.2f", hr_text(r$mu, r$ci), r$tau) }
low <- s$study_id %in% cs$study_id[cs$overall == "low"]
biased <- s$acronym %in% c("PILOT-S", "SPRING-K")
cat(sprintf("truth: HR %.2f, tau %.2f\n\n", exp(pp$value[pp$parameter == "log_hr_sglt2_vs_placebo"]), pp$value[pp$parameter == "tau"]))
cat(sprintf("%-46s %s\n", c("published trials (the review)", "low risk of bias only", "published + the 2 unpublished trials",
                            "published + unpublished, high-risk removed"),
            c(fit(s), fit(s[low, ]), fit(rbind(s, un)), fit(rbind(s[!biased, ], un)))), sep = "")
cat(sprintf("\nunpublished trials (truth): %s\n", paste(sprintf("%s HR %.2f", un$acronym, exp(un$yi)), collapse = "; ")))
for (trt in c("Kelorin", "Renavex")) {
  x <- e[e$treatment == trt & e$comparator == "placebo", ]; r <- ma_random(x$yi, x$vi, "REML")
  cat(sprintf("%s vs placebo: estimate %.2f, truth %.2f\n", trt, exp(r$mu), exp(pp$value[pp$parameter == paste0("log_hr_", tolower(trt), "_vs_placebo")])))
}
```

```text
truth: HR 0.85, tau 0.10

published trials (the review)                  0.77 (0.68 to 0.87), tau 0.00
low risk of bias only                          0.77 (0.65 to 0.92), tau 0.00
published + the 2 unpublished trials           0.78 (0.69 to 0.87), tau 0.00
published + unpublished, high-risk removed     0.77 (0.68 to 0.87), tau 0.00

unpublished trials (truth): MAPLE-S HR 1.11; QUILL HR 1.31
Kelorin vs placebo: estimate 0.82, truth 0.80
Renavex vs placebo: estimate 0.73, truth 0.70
```

The true SGLT2 HR is 0.85; the review estimates 0.77 (0.68 to 0.87), so the truth sits just inside the interval. Most of the gap is chance in the two largest trials (SAGE-CKD 0.70), not bias: removing the biased trials or adding the unpublished ones (HRs 1.11 and 1.31) moves the estimate by 0.01 at most. The true τ of 0.10 was estimated as 0, which is common with ten trials. Kelorin (0.82 vs 0.80) and Renavex (0.73 vs 0.70) are close. Module 6 used 0.85 for the SGLT2 inhibitor; a meta-analysis would have handed it 0.77.

---

## 83.10 Mini-project and Python check (40 min)

```r
# Day 83.10 mini-project: the pairwise meta-analysis section of the review report.
source("r/synthesis.R")
e <- read.csv("docs/m7_effects.csv"); cs <- read.csv("docs/m7_rob2.csv")
one <- function(trt, comp = c("placebo", "standard care")) {
  s <- e[e$treatment == trt & e$comparator %in% comp, ]
  fe <- ma_common(s$yi, s$vi); hf <- ma_random(s$yi, s$vi, "REML", hksj = TRUE, hksj_floor = TRUE)
  lo <- s$study_id %in% cs$study_id[cs$overall == "low"]
  lr <- if (sum(lo) >= 2 && sum(lo) < nrow(s)) ma_random(s$yi[lo], s$vi[lo], "REML", hksj = TRUE, hksj_floor = TRUE) else NULL
  data.frame(comparison = paste(trt, "vs placebo"), trials = nrow(s), common = hr_text(fe$mu, fe$mu + c(-1.96, 1.96) * fe$se),
             random = hr_text(hf$mu, hf$ci), tau = sprintf("%.2f", hf$tau), I2 = sprintf("%.0f%%", 100 * fe$I2),
             pi = if (nrow(s) > 2) sprintf("%.2f to %.2f", exp(hf$pi[1]), exp(hf$pi[2])) else "-",
             low_rob = if (is.null(lr)) "-" else sprintf("%s (%d trials)", hr_text(lr$mu, lr$ci), sum(lo)))
}
tab <- rbind(one("SGLT2 inhibitor"), one("Kelorin"), one("Renavex"))
md <- c("# Pairwise meta-analysis: kidney failure (course exercise)", "", "*All trials are invented.*", "",
  "Hazard ratios were pooled on the log scale. The main analysis is a random-effects model (REML estimate of tau) with a Hartung-Knapp-Sidik-Jonkman interval, never narrower than the Wald interval; the common-effect result is shown alongside. Placebo and standard care count as one comparator (two small open-label trials used standard care).", "",
  "| Comparison | Trials | Common effect HR (95% CI) | Random effects HR (95% CI) | tau | I2 | 95% prediction interval | Low risk of bias only |",
  "|---|---:|---|---|---:|---:|---|---|",
  apply(tab, 1, function(r) paste0("| ", paste(r, collapse = " | "), " |")), "",
  "No heterogeneity beyond chance was detected for any comparison, but with 2-10 trials the data cannot rule out moderate heterogeneity (for the SGLT2 inhibitor, the 95% CI for tau reaches 0.40). Egger's test did not suggest small-study effects (p = 0.26; 10 trials). Two registered SGLT2 trials (MAPLE-S, QUILL) have no results: missing evidence that could bias the pooled estimate towards benefit.")
writeLines(md, "docs/m7_pairwise_ma.md")
print(tab, row.names = FALSE); cat("docs/m7_pairwise_ma.md written\n")
```

```markdown
# Pairwise meta-analysis: kidney failure (course exercise)

*All trials are invented.*

Hazard ratios were pooled on the log scale. The main analysis is a random-effects model (REML estimate of tau) with a Hartung-Knapp-Sidik-Jonkman interval, never narrower than the Wald interval; the common-effect result is shown alongside. Placebo and standard care count as one comparator (two small open-label trials used standard care).

| Comparison | Trials | Common effect HR (95% CI) | Random effects HR (95% CI) | tau | I2 | 95% prediction interval | Low risk of bias only |
|---|---:|---|---|---:|---:|---|---|
| SGLT2 inhibitor vs placebo | 10 | 0.77 (0.69 to 0.86) | 0.77 (0.68 to 0.88) | 0.00 | 0% | 0.68 to 0.88 | 0.77 (0.65 to 0.92) (6 trials) |
| Kelorin vs placebo |  4 | 0.82 (0.69 to 0.97) | 0.82 (0.61 to 1.12) | 0.00 | 19% | 0.57 to 1.19 | - |
| Renavex vs placebo |  2 | 0.73 (0.60 to 0.91) | 0.73 (0.19 to 2.86) | 0.00 | 0% | - | - |

No heterogeneity beyond chance was detected for any comparison, but with 2-10 trials the data cannot rule out moderate heterogeneity (for the SGLT2 inhibitor, the 95% CI for tau reaches 0.40). Egger's test did not suggest small-study effects (p = 0.26; 10 trials). Two registered SGLT2 trials (MAPLE-S, QUILL) have no results: missing evidence that could bias the pooled estimate towards benefit.
```

> **Why it matters at work:** a pooled effect from a meta-analysis is the usual source for the treatment effect in an economic model. The choices behind it change the model's input: common or random effects, the estimator of τ, the interval method, which trials to include. CDA-AMC's reviewers re-run sponsors' meta-analyses and report when a different, defensible choice changes the conclusion. Pharmaceutical companies and consultancies in Toronto and Montreal hire for exactly this work.
>
> **Where you'll meet this:** Cochrane Handbook (version 6.5), chapter 10, and Cochrane's guidance on the new random-effects methods in RevMan; metafor (Viechtbauer) and meta (Schwarzer); CDA-AMC's Quantitative Methods Manual for appraising clinical evidence.

```python
"""Day 83: common-effect, DerSimonian-Laird and HKSJ meta-analysis of the SGLT2 trials, in numpy."""

import numpy as np
import pandas as pd
from scipy import stats

e = pd.read_csv("data/evidence_hr.csv")
s = e[(e.treatment == "SGLT2 inhibitor") & e.comparator.isin(["placebo", "standard care"])]
y = np.log(s.hr.values)
v = ((np.log(s.upper_95) - np.log(s.lower_95)) / (2 * stats.norm.ppf(0.975))).values ** 2
w = 1 / v
mu = (w * y).sum() / w.sum()
q = (w * (y - mu) ** 2).sum()
k = len(y)
t2 = max(0.0, (q - (k - 1)) / (w.sum() - (w**2).sum() / w.sum()))
wr = 1 / (v + t2)
mr = (wr * y).sum() / wr.sum()
se_hk = np.sqrt((wr * (y - mr) ** 2).sum() / ((k - 1) * wr.sum()))
ci = np.exp(mr + np.array([-1, 1]) * stats.t.ppf(0.975, k - 1) * se_hk)
print(f"common effect HR {np.exp(mu):.3f}; Q {q:.2f}; I2 {max(0, (q - k + 1) / q):.0%}; DL tau {np.sqrt(t2):.3f}")
print(f"DL + HKSJ: HR {np.exp(mr):.3f} ({ci[0]:.3f} to {ci[1]:.3f})")
```

```text
common effect HR 0.771; Q 8.23; I2 0%; DL tau 0.000
DL + HKSJ: HR 0.771 (0.681 to 0.874)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 83: pairwise meta-analysis by hand and with metafor; heterogeneity, small-study effects, HKSJ"
```

### Day 83 checklist

- [ ] I recover a log hazard ratio and its standard error from a published HR and confidence interval
- [ ] I compute common-effect and random-effects (DL, REML) meta-analyses by hand and match metafor
- [ ] I choose and justify an interval method (Wald, HKSJ, HKSJ with a floor), especially with few trials
- [ ] I report heterogeneity with Q, I², τ and its confidence interval, and a prediction interval
- [ ] I examine small-study effects and run sensitivity analyses by risk of bias and leaving one trial out

## Bloc français (30 min)

**Thème : la méta-analyse.**

> La méta-analyse des dix essais donne un rapport des risques instantanés de 0,77 (IC à 95 % : 0,68 à 0,87) pour l'inhibiteur du SGLT2 par rapport au placebo. Aucune hétérogénéité n'a été détectée, mais l'intervalle de confiance de tau va jusqu'à 0,40. Le test d'Egger ne suggère pas d'effet des petites études.

| Français | English |
|---|---|
| la méta-analyse | meta-analysis |
| le rapport des risques instantanés | hazard ratio |
| la pondération par l'inverse de la variance | inverse-variance weighting |
| le modèle à effet commun | common-effect model |
| le modèle à effets aléatoires | random-effects model |
| l'hétérogénéité | heterogeneity |
| la variance inter-études (tau carré) | between-study variance |
| l'intervalle de prédiction | prediction interval |
| le graphique en forêt | forest plot |
| le graphique en entonnoir | funnel plot |
| le biais de publication | publication bias |
| l'analyse de sensibilité | sensitivity analysis |

**Exercices**

1. Translate: "Ratios are pooled on the log scale."
2. Translate: « L'absence d'hétérogénéité détectée ne prouve pas que l'effet est le même partout. »
3. In three French sentences, explain what a prediction interval tells a payer that a confidence interval does not.

<details><summary>Réponses</summary>

1. *Les rapports sont combinés sur l'échelle logarithmique.*
2. "Detecting no heterogeneity does not prove that the effect is the same everywhere."
3. Example: *L'intervalle de confiance décrit l'incertitude sur l'effet moyen. L'intervalle de prédiction indique l'effet auquel on peut s'attendre dans une nouvelle population semblable à celles des essais. Il tient compte des différences réelles entre les études.*

</details>

---

# DAY 84 — Network Meta-Analysis I: Frequentist (netmeta)

No trial compares Renavex with the SGLT2 inhibitor, yet that is the comparison the payer needs: the SGLT2 inhibitor is standard care for these patients. Both drugs were compared with placebo, and that common comparator links them. Network meta-analysis uses every trial in a connected network at once, so that each comparison draws on all the direct and indirect evidence. Today you make the simplest indirect comparison by hand, check the assumptions it rests on, fit the network with netmeta, reproduce it by generalized least squares, and hand the economic model its inputs.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 84.1 Why not compare the arms directly? |
| 0:25 – 0:55 | 84.2 Bucher's indirect comparison |
| 0:55 – 1:20 | 84.3 Transitivity |
| 1:20 – 1:35 | Break |
| 1:35 – 1:55 | 84.4 The network |
| 1:55 – 2:40 | 84.5 netmeta, and the same model by hand |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 84.6 Ranking |
| 3:20 – 3:35 | 84.7 The naive comparison |
| 3:35 – 3:55 | 84.8 Is Renavex's effect the same on an SGLT2 inhibitor? |
| 3:55 – 4:15 | 84.9 Truth check |
| 4:15 – 5:00 | 84.10 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 84.1 Why not compare the arms directly? (25 min)

The simplest idea is to take the Renavex arms of the Renavex trials and the SGLT2 arms of the SGLT2 trials and compare their event rates. That throws away randomization: the trials enrolled different patients at different times, and any difference in their baseline risk would be credited to the drugs (84.7). The fix is to compare *relative* effects, each protected by its own trial's randomization. This is called *anchoring* on the common comparator.

---

## 84.2 Bucher's indirect comparison (30 min)

If A and B were each compared with C, the indirect estimate of A vs B on the log scale is the difference of the two direct estimates, and their variances add (Bucher and colleagues, 1997):

$$\hat d_{AB} = \hat d_{AC} - \hat d_{BC},\qquad \text{SE}(\hat d_{AB}) = \sqrt{\text{SE}_{AC}^2 + \text{SE}_{BC}^2}$$

```r
# Day 84.2: Renavex vs the SGLT2 inhibitor - no trial compares them, but both were compared with placebo.
# Bucher's adjusted indirect comparison keeps each trial's randomization.
source("r/synthesis.R")
e <- read.csv("docs/m7_effects.csv")
pool <- function(trt) { s <- e[e$treatment == trt & e$comparator %in% c("placebo", "standard care"), ]; f <- ma_common(s$yi, s$vi); c(f$mu, f$se, nrow(s)) }
r <- pool("Renavex"); s <- pool("SGLT2 inhibitor")
cat(sprintf("Renavex vs placebo (%d trials): HR %s\n", r[3], hr_text(r[1], r[1] + c(-1.96, 1.96) * r[2])))
cat(sprintf("SGLT2 inhibitor vs placebo (%d trials): HR %s\n", s[3], hr_text(s[1], s[1] + c(-1.96, 1.96) * s[2])))
b <- bucher(r[1], r[2], s[1], s[2])
cat(sprintf("\nindirect, Renavex vs SGLT2 inhibitor: log HR %.3f - (%.3f) = %.3f; SE sqrt(%.3f^2 + %.3f^2) = %.3f\n", r[1], s[1], b["d"], r[2], s[2], b["se"]))
cat(sprintf("HR %s\n", hr_text(b["d"], b[c("lower", "upper")])))
cat(sprintf("The indirect estimate is less precise than either direct one: a trial of Renavex vs the SGLT2 inhibitor with the same\nprecision would need about %.0f kidney-failure events (4 / SE^2).\n", 4 / b["se"]^2))
```

```text
Renavex vs placebo (2 trials): HR 0.73 (0.60 to 0.91)
SGLT2 inhibitor vs placebo (10 trials): HR 0.77 (0.69 to 0.86)

indirect, Renavex vs SGLT2 inhibitor: log HR -0.308 - (-0.260) = -0.049; SE sqrt(0.107^2 + 0.058^2) = 0.122
HR 0.95 (0.75 to 1.21)
The indirect estimate is less precise than either direct one: a trial of Renavex vs the SGLT2 inhibitor with the same
precision would need about 271 kidney-failure events (4 / SE^2).
```

Renavex vs the SGLT2 inhibitor: HR 0.95 (0.75 to 1.21). The point estimate slightly favours Renavex, but the interval is wide, because the uncertainty of both direct comparisons carries through. A head-to-head trial would need about 270 kidney-failure events to be as precise.

---

## 84.3 Transitivity (25 min)

The indirect comparison is valid only if the trials behind each direct comparison are similar in everything that modifies the treatment effect. Then the Renavex trials' patients could, in principle, have been randomized to the SGLT2 inhibitor instead. This is transitivity. Its statistical consequence, that direct and indirect estimates of the same comparison agree, is called consistency (Day 85).

```r
# Day 84.3: transitivity - are the trials behind each comparison alike in what could modify the effect?
source("r/synthesis.R")
tr <- read.csv("data/evidence_trials.csv"); a <- read.csv("data/evidence_arms.csv")
pl <- a[a$treatment %in% c("placebo", "standard care", "SGLT2 inhibitor") & !duplicated(a$study_id), ]
tr$control_rate <- 100 * (pl$events / pl$person_years)[match(tr$study_id, pl$study_id)]
tr$comparison <- gsub("SGLT2 inhibitor", "SGLT2i", sub("standard care", "placebo", tr$arms))
agg <- do.call(rbind, lapply(split(tr, tr$comparison), function(x) data.frame(
  comparison = x$comparison[1], trials = nrow(x), patients = sum(x$n_randomized),
  mean_egfr = weighted.mean(x$mean_egfr, x$n_randomized), mean_age = weighted.mean(x$mean_age, x$n_randomized),
  followup = weighted.mean(x$median_followup_years, x$n_randomized), control_rate = weighted.mean(x$control_rate, x$n_randomized),
  open_label = sum(x$blinding == "open-label"), years = paste(range(x$year), collapse = "-"))))
print(format(agg, digits = 3), row.names = FALSE)
cat("\ncontrol-arm kidney-failure rate (per 100 person-years) is the first-arm rate: placebo or standard care, or the SGLT2 inhibitor in KS-HEAD and REN-303.\n")
```

```text
                   comparison trials patients mean_egfr mean_age followup control_rate open_label     years
            SGLT2i vs Kelorin      1      800      41.0     65.0     2.00         4.89          1 2023-2023
   SGLT2i vs Renavex + SGLT2i      1     1400      40.0     65.0     2.30         5.78          0 2025-2025
           placebo vs Kelorin      3     5400      44.8     64.9     2.41         4.90          0 2020-2022
           placebo vs Renavex      2     4100      43.4     65.0     1.93         5.04          0 2024-2025
            placebo vs SGLT2i      9    12050      42.9     64.5     2.32         5.22          2 2017-2022
 placebo vs SGLT2i vs Kelorin      1      900      43.0     64.0     2.20         3.33          0 2022-2022

control-arm kidney-failure rate (per 100 person-years) is the first-arm rate: placebo or standard care, or the SGLT2 inhibitor in KS-HEAD and REN-303.
```

The comparisons look alike in mean eGFR (40–45), age (64–65) and follow-up (about 2 years). The control-arm event rates are similar too (4.9–5.2 per 100 person-years), except that TRIAD's placebo arm had fewer events and REN-303's patients had more, even on the SGLT2 inhibitor. Baseline risk is not an effect modifier when effects are relative and constant, but it often stands in for one. Two other features are design choices to state:

- Placebo and standard care are treated as one node. That assumes the two open-label trials' standard care equals placebo plus usual care.
- REN-303 tested Renavex in patients already on an SGLT2 inhibitor, so it is a different node.

---

## 84.4 The network (20 min)

```r
# Day 84.4: the network - nodes sized by patients randomized, edges by number of trials.
source("r/synthesis.R")
suppressPackageStartupMessages(library(ggplot2))
a <- read.csv("data/evidence_arms.csv"); a$node <- NODE(a$treatment)
nodes <- aggregate(n ~ node, a, sum)
pos <- rbind("placebo" = c(0, 0), "SGLT2 inhibitor" = c(1.2, 0.9), "Kelorin" = c(1.2, -0.9), "Renavex" = c(-1.2, -0.7),
             "Renavex + SGLT2 inhibitor" = c(2.5, 0.9))
nodes$x <- pos[nodes$node, 1]; nodes$y <- pos[nodes$node, 2]
ed <- do.call(rbind, lapply(split(a, a$study_id), function(s) { p <- t(combn(s$node, 2)); data.frame(from = p[, 1], to = p[, 2]) }))
ed$key <- apply(ed, 1, function(r) paste(sort(r), collapse = "|"))
ed <- as.data.frame(table(ed$key)); names(ed) <- c("key", "trials")
ed[c("from", "to")] <- do.call(rbind, strsplit(as.character(ed$key), "|", fixed = TRUE))
xy <- function(n, c) nodes[[c]][match(n, nodes$node)]
ed$x <- xy(ed$from, "x"); ed$y <- xy(ed$from, "y"); ed$xend <- xy(ed$to, "x"); ed$yend <- xy(ed$to, "y")
g <- ggplot() + geom_segment(data = ed, aes(x, y, xend = xend, yend = yend, linewidth = trials), colour = "grey55") +
  geom_label(data = ed, aes((x + xend) / 2, (y + yend) / 2, label = trials), size = 3.2) +
  geom_point(data = nodes, aes(x, y, size = n), colour = M7_COLOUR) +
  geom_text(data = nodes, aes(x, y - 0.2, label = sprintf("%s\n(%s patients)", node, format(n, big.mark = ",", trim = TRUE))), size = 3.4, lineheight = 0.9) +
  scale_linewidth(range = c(0.6, 4), guide = "none") + scale_size_area(max_size = 16, guide = "none") +
  coord_equal(xlim = c(-1.7, 3.1), ylim = c(-1.3, 1.25)) + theme_void() +
  labs(title = "The evidence network: kidney failure (17 invented trials)", subtitle = "Edge labels: number of trials making each comparison (TRIAD has three arms)")
ggsave("figures/day84_network.png", g, width = 9, height = 5.8, dpi = 110, bg = "white")
cat("figures/day84_network.png written\n")
```

![The evidence network](figures/day84_network.png)

Five treatments, 17 trials. The triangle of placebo, SGLT2 inhibitor and Kelorin is a closed loop: the SGLT2-vs-Kelorin comparison has direct evidence (KS-HEAD and TRIAD) and indirect evidence through placebo. Renavex and the combination each hang off the network by a single edge. Their comparisons with everything else are purely indirect.

---

## 84.5 netmeta, and the same model by hand (45 min)

netmeta (Rücker, Schwarzer and colleagues) fits the frequentist network meta-analysis. It takes pairwise contrasts, and it handles a three-arm trial such as TRIAD by allowing for the correlation of its contrasts (they share the placebo arm). Here the contrasts are log rate ratios built from events and person-years. Under the constant hazards of the course trials, these are the hazard ratios the trials report.

```r
# The course's NMA through netmeta, from arm-level events and person-years (rate ratios on the log scale).
netmeta_fit <- function(arms = read.csv("data/evidence_arms.csv"), ref = "placebo", exclude = character(0)) {
  suppressPackageStartupMessages(library(netmeta))
  arms <- arms[!arms$acronym %in% exclude, ]
  arms$node <- NODE(arms$treatment)
  p <- suppressWarnings(pairwise(treat = node, event = events, time = person_years, studlab = acronym, data = arms, sm = "IRR"))
  netmeta(p, reference.group = ref, common = TRUE, random = TRUE, method.tau = "DL")
}
```

By hand, the common-effect model is generalized least squares. Each treatment has one *basic parameter*, its log HR against placebo. Every contrast in every trial is a difference of basic parameters, and the covariance matrix holds each contrast's variance (1/events in each arm) and, within a multi-arm trial, the shared arm's variance.

```r
# Common-effect NMA by generalized least squares on arm-level events and person-years. Within a study,
# each arm's log rate has variance 1/events; contrasts against the study's first arm share that arm's
# variance, which gives the covariance of a multi-arm trial's contrasts. Basic parameters: each treatment
# against the reference.
nma_gls <- function(arms, ref = "placebo") {
  arms$node <- NODE(arms$treatment)
  trts <- c(ref, setdiff(sort(unique(arms$node)), ref))
  y <- c(); X <- NULL; V <- list()
  for (s in unique(arms$study_id)) {
    a <- arms[arms$study_id == s, ]
    lr <- log(a$events / a$person_years); vv <- 1 / a$events
    y <- c(y, lr[-1] - lr[1])
    for (j in 2:nrow(a)) {
      x <- setNames(numeric(length(trts) - 1), trts[-1])
      if (a$node[j] != ref) x[a$node[j]] <- 1
      if (a$node[1] != ref) x[a$node[1]] <- x[a$node[1]] - 1
      X <- rbind(X, x)
    }
    V[[s]] <- diag(vv[-1], nrow(a) - 1) + vv[1]
  }
  Vm <- as.matrix(Matrix::bdiag(V)); W <- solve(Vm)
  cov_d <- solve(t(X) %*% W %*% X)
  d <- drop(cov_d %*% t(X) %*% W %*% y)
  r <- y - drop(X %*% d)
  list(d = d, se = sqrt(diag(cov_d)), cov = cov_d, Q = drop(t(r) %*% W %*% r), df = length(y) - length(d), trts = trts)
}

# All pairwise contrasts (row vs column, log scale) from basic parameters d and their covariance.
league <- function(d, cov, trts) {
  full <- c(0, d); names(full) <- trts
  C <- matrix(0, length(trts), length(trts), dimnames = list(trts, trts)); S <- C
  cv <- rbind(0, cbind(0, cov))
  for (i in seq_along(trts)) for (j in seq_along(trts)) {
    C[i, j] <- full[i] - full[j]
    S[i, j] <- sqrt(max(0, cv[i, i] + cv[j, j] - 2 * cv[i, j]))
  }
  list(est = C, se = S)
}
```

```r
# Day 84.4-84.6: the network meta-analysis - netmeta (common and random effects) from arm-level events and
# person-years, and the common-effect model again by generalized least squares, by hand.
source("r/synthesis.R")
a <- read.csv("data/evidence_arms.csv")
nm <- netmeta_fit(a)
cat(sprintf("%d trials, %d treatments, %d pairwise comparisons (%d designs); tau (DL) = %.3f; I2 = %.0f%%\n",
            nm$k, nm$n, nm$m, length(unique(nm$designs)), nm$tau, 100 * nm$I2))
cat(sprintf("heterogeneity / inconsistency: Q = %.2f on %d df (p = %.2f)\n\n", nm$Q, nm$df.Q, nm$pval.Q))
g <- nma_gls(a)
trts <- g$trts[-1]
cmp <- data.frame(treatment = trts, gls_hr = round(exp(g$d), 4), netmeta_hr = round(exp(nm$TE.common[trts, "placebo"]), 4),
                  gls_se = round(g$se, 4), netmeta_se = round(nm$seTE.common[trts, "placebo"], 4),
                  random_effects = sprintf("%.3f (%.3f-%.3f)", exp(nm$TE.random[trts, "placebo"]), exp(nm$lower.random[trts, "placebo"]),
                                           exp(nm$upper.random[trts, "placebo"])))
cat("each treatment vs placebo (common effect: GLS by hand and netmeta; then netmeta random effects):\n"); print(cmp, row.names = FALSE)
cat(sprintf("\nlargest difference, GLS by hand vs netmeta (common effect): log HR %.1e, SE %.1e; Q by hand %.2f\n",
            max(abs(g$d - nm$TE.common[trts, "placebo"])), max(abs(g$se - nm$seTE.common[trts, "placebo"])), g$Q))
L <- nm$TE.random[g$trts, g$trts]; lo <- nm$lower.random[g$trts, g$trts]; up <- nm$upper.random[g$trts, g$trts]
league_tab <- matrix(sprintf("%.2f (%.2f-%.2f)", exp(L), exp(lo), exp(up)), nrow(L), dimnames = dimnames(L))
diag(league_tab) <- g$trts
cat("\nleague table, random effects (row vs column, HR < 1 favours the row):\n")
short <- c("placebo" = "Placebo", "SGLT2 inhibitor" = "SGLT2i", "Kelorin" = "Kelorin", "Renavex" = "Renavex", "Renavex + SGLT2 inhibitor" = "Ren+SGLT2i")
lt <- league_tab; dimnames(lt) <- list(short[rownames(lt)], short[colnames(lt)]); diag(lt) <- short[g$trts]
print(noquote(lt))
write.csv(data.frame(treatment = rownames(L), L, check.names = FALSE), "docs/m7_nma_league_log.csv", row.names = FALSE)
out <- data.frame(treatment = g$trts, vs_placebo_hr = exp(nm$TE.random[g$trts, "placebo"]), vs_placebo_lower = exp(nm$lower.random[g$trts, "placebo"]),
                  vs_placebo_upper = exp(nm$upper.random[g$trts, "placebo"]), vs_sglt2_hr = exp(nm$TE.random[g$trts, "SGLT2 inhibitor"]),
                  vs_sglt2_lower = exp(nm$lower.random[g$trts, "SGLT2 inhibitor"]), vs_sglt2_upper = exp(nm$upper.random[g$trts, "SGLT2 inhibitor"]),
                  vs_sglt2_log = nm$TE.random[g$trts, "SGLT2 inhibitor"], vs_sglt2_se = nm$seTE.random[g$trts, "SGLT2 inhibitor"])
write.csv(out, "docs/m7_nma.csv", row.names = FALSE)
cat("docs/m7_nma.csv and docs/m7_nma_league_log.csv written\n")
```

```text
17 trials, 5 treatments, 19 pairwise comparisons (6 designs); tau (DL) = 0.000; I2 = 0%
heterogeneity / inconsistency: Q = 13.87 on 14 df (p = 0.46)

each treatment vs placebo (common effect: GLS by hand and netmeta; then netmeta random effects):
                 treatment gls_hr netmeta_hr gls_se netmeta_se      random_effects
                   Kelorin 0.7717     0.7717 0.0803     0.0803 0.772 (0.659-0.903)
                   Renavex 0.7323     0.7323 0.1080     0.1080 0.732 (0.593-0.905)
 Renavex + SGLT2 inhibitor 0.4648     0.4648 0.1867     0.1867 0.465 (0.322-0.670)
           SGLT2 inhibitor 0.7835     0.7835 0.0566     0.0566 0.783 (0.701-0.875)

largest difference, GLS by hand vs netmeta (common effect): log HR 1.3e-14, SE 1.3e-15; Q by hand 13.87

league table, random effects (row vs column, HR < 1 favours the row):
           Placebo          Kelorin          Renavex          Ren+SGLT2i       SGLT2i          
Placebo    Placebo          1.30 (1.11-1.52) 1.37 (1.10-1.69) 2.15 (1.49-3.10) 1.28 (1.14-1.43)
Kelorin    0.77 (0.66-0.90) Kelorin          1.05 (0.81-1.37) 1.66 (1.12-2.46) 0.98 (0.82-1.18)
Renavex    0.73 (0.59-0.91) 0.95 (0.73-1.24) Renavex          1.58 (1.03-2.40) 0.93 (0.74-1.19)
Ren+SGLT2i 0.46 (0.32-0.67) 0.60 (0.41-0.89) 0.63 (0.42-0.97) Ren+SGLT2i       0.59 (0.42-0.84)
SGLT2i     0.78 (0.70-0.88) 1.02 (0.85-1.22) 1.07 (0.84-1.36) 1.69 (1.19-2.39) SGLT2i          
docs/m7_nma.csv and docs/m7_nma_league_log.csv written
```

The hand-coded GLS matches netmeta to 10⁻¹⁴. τ is estimated at 0, so the random-effects results equal the common-effect ones. Q = 13.9 on 14 degrees of freedom mixes heterogeneity within comparisons and inconsistency around the loop; Day 85 separates the two.

Read the league table row against column: Renavex vs the SGLT2 inhibitor is 0.93 (0.74 to 1.19), the combination vs the SGLT2 inhibitor 0.59 (0.42 to 0.84). The network's Renavex-vs-SGLT2 estimate differs slightly from Bucher's 0.95, because the network also uses KS-HEAD and TRIAD to estimate the SGLT2 inhibitor's effect.

---

## 84.6 Ranking (25 min)

```r
# Day 84.7: ranking - P-scores by hand and with netmeta, and a forest plot of every option against the
# SGLT2 inhibitor (the Module 6 model's comparator).
source("r/synthesis.R")
suppressPackageStartupMessages(library(ggplot2))
nm <- netmeta_fit()
tr <- rownames(nm$TE.random)
lg <- list(est = nm$TE.random, se = nm$seTE.random)
ps <- p_scores(lg)
nr <- netrank(nm, small.values = "desirable")
res <- data.frame(treatment = tr, p_score_by_hand = round(ps[tr], 3), p_score_netmeta = round(nr$ranking.random[tr], 3))
print(res[order(-res$p_score_by_hand), ], row.names = FALSE)
cat("\nA P-score is the average certainty that a treatment beats another; it ignores how large the differences are.\n")
o <- read.csv("docs/m7_nma.csv"); o <- o[o$treatment != "SGLT2 inhibitor", ]
o$treatment <- factor(o$treatment, o$treatment[order(-o$vs_sglt2_hr)])
g <- ggplot(o, aes(vs_sglt2_hr, treatment)) + geom_vline(xintercept = 1, colour = "grey60") +
  geom_errorbar(aes(xmin = vs_sglt2_lower, xmax = vs_sglt2_upper), width = 0.15, orientation = "y") + geom_point(size = 3, colour = M7_COLOUR) +
  geom_text(aes(label = sprintf("%.2f (%.2f-%.2f)", vs_sglt2_hr, vs_sglt2_lower, vs_sglt2_upper)), nudge_y = 0.3, size = 3.3) +
  scale_x_log10(breaks = c(0.4, 0.6, 0.8, 1, 1.25, 1.6)) +
  labs(x = "Hazard ratio vs SGLT2 inhibitor (log scale; random effects)", y = NULL,
       title = "Network estimates against the SGLT2 inhibitor (invented trials)") + theme_minimal(base_size = 11)
ggsave("figures/day84_nma_forest.png", g, width = 8, height = 4, dpi = 110, bg = "white")
cat("figures/day84_nma_forest.png written\n")
```

```text
                 treatment p_score_by_hand p_score_netmeta
 Renavex + SGLT2 inhibitor           0.994           0.994
                   Renavex           0.594           0.594
                   Kelorin           0.480           0.480
           SGLT2 inhibitor           0.432           0.432
                   placebo           0.001           0.001

A P-score is the average certainty that a treatment beats another; it ignores how large the differences are.
figures/day84_nma_forest.png written
```

![Network estimates against the SGLT2 inhibitor](figures/day84_nma_forest.png)

A P-score, from Rücker and Schwarzer (2015), is the frequentist analogue of the Bayesian SUCRA. For each treatment, it averages over the others the certainty that this treatment is better. The values are close to SUCRA's, and the authors note that neither offers a major advantage over simply reading the confidence intervals. The combination ranks first with near certainty. Renavex (0.59), Kelorin (0.48) and the SGLT2 inhibitor (0.43) are close: their intervals overlap almost completely, and the ranking hides that. Report the estimates; mention ranks only with them.

---

## 84.7 The naive comparison (15 min)

**Bug of the day.** Each treatment's arms are added up across trials and compared as if they came from one trial.

```r
# Day 84.8 bug of the day: a naive comparison - each treatment's arms added up across trials and compared
# as if they came from one trial.
source("r/synthesis.R")
a <- read.csv("data/evidence_arms.csv"); a$node <- NODE(a$treatment)
rate <- tapply(a$events, a$node, sum) / tapply(a$person_years, a$node, sum)
nm <- read.csv("docs/m7_nma.csv")
tab <- data.frame(treatment = nm$treatment, rate_per_100py = round(100 * rate[nm$treatment], 2),
                  naive_vs_placebo = round(rate[nm$treatment] / rate[["placebo"]], 2), network_vs_placebo = round(nm$vs_placebo_hr, 2),
                  naive_vs_sglt2 = round(rate[nm$treatment] / rate[["SGLT2 inhibitor"]], 2), network_vs_sglt2 = round(nm$vs_sglt2_hr, 2))
print(tab, row.names = FALSE)
s303 <- a[a$acronym == "REN-303" & a$treatment == "SGLT2 inhibitor", ]
cat(sprintf("\nThe combination was tested in one trial (REN-303) whose patients were at higher risk: %.2f events per 100 person-years\n",
            100 * s303$events / s303$person_years),
    "even on the SGLT2 inhibitor alone. Added to the other arms, those patients make the combination look much weaker\n",
    "than the randomized comparison inside REN-303 says (naive 0.68 vs network 0.46 against placebo). A naive comparison\n",
    "breaks randomization: differences between the trials' patients are credited to the drugs.\n", sep = "")
```

```text
                 treatment rate_per_100py naive_vs_placebo network_vs_placebo naive_vs_sglt2 network_vs_sglt2
                   placebo           5.04             1.00               1.00           1.21             1.28
                   Kelorin           3.79             0.75               0.77           0.91             0.98
                   Renavex           3.70             0.73               0.73           0.89             0.93
 Renavex + SGLT2 inhibitor           3.43             0.68               0.46           0.82             0.59
           SGLT2 inhibitor           4.17             0.83               0.78           1.00             1.00

The combination was tested in one trial (REN-303) whose patients were at higher risk: 5.78 events per 100 person-years
even on the SGLT2 inhibitor alone. Added to the other arms, those patients make the combination look much weaker
than the randomized comparison inside REN-303 says (naive 0.68 vs network 0.46 against placebo). A naive comparison
breaks randomization: differences between the trials' patients are credited to the drugs.
```

For Renavex and Kelorin the naive comparison happens to land near the network estimate, because their trials enrolled similar patients. For the combination it is badly wrong: 0.68 against placebo instead of 0.46. A method that gives the right answer only when the trials happen to be alike is not a method. Naive comparisons still turn up in submissions, and reviewers treat them as unreliable.

---

## 84.8 Is Renavex's effect the same on an SGLT2 inhibitor? (20 min)

**Try it (20 min).** Module 6 assumed that the combination's hazard ratio is the product of the two drugs' (no interaction on the log scale). REN-303 tests Renavex on top of an SGLT2 inhibitor. Compare its HR with Renavex vs placebo, and compare the network's combination estimate with the product of the separate estimates.

<details><summary>Solution</summary>

```r
# Day 84.9 Try it: is Renavex's effect the same with and without an SGLT2 inhibitor? Module 6 assumed the
# combination's hazard ratio is the product of the two drugs' hazard ratios.
source("r/synthesis.R")
e <- read.csv("docs/m7_effects.csv"); nm <- read.csv("docs/m7_nma.csv")
d303 <- e[e$acronym == "REN-303", ]
rp <- e[e$treatment == "Renavex" & e$comparator == "placebo", ]; f <- ma_common(rp$yi, rp$vi)
diff <- d303$yi - f$mu; se <- sqrt(d303$vi + f$se^2)
cat(sprintf("Renavex added to an SGLT2 inhibitor (REN-303): HR %.2f; Renavex vs placebo (REN-301, REN-302): HR %.2f\n", exp(d303$yi), exp(f$mu)))
cat(sprintf("ratio of hazard ratios %s, p = %.2f\n", hr_text(diff, diff + c(-1.96, 1.96) * se), 2 * pnorm(-abs(diff / se))))
hr <- function(t) nm$vs_placebo_hr[nm$treatment == t]
cat(sprintf("combination vs placebo: network %.2f; product of the two drugs' network HRs %.2f x %.2f = %.2f\n",
            hr("Renavex + SGLT2 inhibitor"), hr("Renavex"), hr("SGLT2 inhibitor"), hr("Renavex") * hr("SGLT2 inhibitor")))
```

```text
Renavex added to an SGLT2 inhibitor (REN-303): HR 0.59; Renavex vs placebo (REN-301, REN-302): HR 0.73
ratio of hazard ratios 0.80 (0.54 to 1.20), p = 0.29
combination vs placebo: network 0.46; product of the two drugs' network HRs 0.73 x 0.78 = 0.57
```

Renavex looks stronger on an SGLT2 inhibitor (0.59 vs 0.73), but the ratio of HRs, 0.80 (0.54 to 1.20), is compatible with no interaction. The network's combination estimate (0.46 vs placebo) rests on one trial and is more favourable than the product of the separate effects (0.57). An economic model must choose. It can use the combination's own estimate, which is less biased if an interaction is real but rests on one trial of 1,400 patients. Or it can use the product, which is more precise but assumes no interaction. A scenario analysis with each is the honest answer.

</details>

---

## 84.9 Truth check (20 min)

In the course world the combination's true HR is the product of the two true effects: 0.70 × 0.85 = 0.595 against placebo.

```r
# Day 84.10 truth check: the network's estimates against the course world's true hazard ratios.
source("r/synthesis.R")
pp <- read.csv("data/truth/evidence_params.csv"); v <- setNames(pp$value, pp$parameter)
true_p <- c("SGLT2 inhibitor" = v[["log_hr_sglt2_vs_placebo"]], "Kelorin" = v[["log_hr_kelorin_vs_placebo"]], "Renavex" = v[["log_hr_renavex_vs_placebo"]])
true_p["Renavex + SGLT2 inhibitor"] <- true_p[["Renavex"]] + true_p[["SGLT2 inhibitor"]]
nm <- read.csv("docs/m7_nma.csv"); nm <- nm[nm$treatment != "placebo", ]
nm$true_vs_placebo <- exp(true_p[nm$treatment]); nm$true_vs_sglt2 <- exp(true_p[nm$treatment] - true_p[["SGLT2 inhibitor"]])
nm$covered <- with(nm, true_vs_placebo >= vs_placebo_lower & true_vs_placebo <= vs_placebo_upper)
print(data.frame(treatment = nm$treatment, nma_vs_placebo = sprintf("%.2f (%.2f-%.2f)", nm$vs_placebo_hr, nm$vs_placebo_lower, nm$vs_placebo_upper),
                 truth = round(nm$true_vs_placebo, 2), in_ci = nm$covered,
                 nma_vs_sglt2 = sprintf("%.2f (%.2f-%.2f)", nm$vs_sglt2_hr, nm$vs_sglt2_lower, nm$vs_sglt2_upper), truth_vs_sglt2 = round(nm$true_vs_sglt2, 2)), row.names = FALSE)
cat(sprintf("\nModule 6 used an SGLT2 inhibitor HR of 0.85 for kidney failure (a course value), which is the truth; the network estimates %.2f.\n",
            nm$vs_placebo_hr[nm$treatment == "SGLT2 inhibitor"]))
```

```text
                 treatment   nma_vs_placebo truth in_ci     nma_vs_sglt2 truth_vs_sglt2
                   Kelorin 0.77 (0.66-0.90)  0.80  TRUE 0.98 (0.82-1.18)           0.94
                   Renavex 0.73 (0.59-0.91)  0.70  TRUE 0.93 (0.74-1.19)           0.82
 Renavex + SGLT2 inhibitor 0.46 (0.32-0.67)  0.59  TRUE 0.59 (0.42-0.84)           0.70
           SGLT2 inhibitor 0.78 (0.70-0.88)  0.85  TRUE 1.00 (1.00-1.00)           1.00

Module 6 used an SGLT2 inhibitor HR of 0.85 for kidney failure (a course value), which is the truth; the network estimates 0.78.
```

Every interval contains the truth. The point estimates are pulled by chance in the trials that carry each comparison:

- **The SGLT2 inhibitor:** 0.78 against a true 0.85, as on Day 83.
- **The combination:** REN-303 drew 0.59 against a true 0.70, so the network makes the combination look better than it is.
- **Renavex vs the SGLT2 inhibitor:** 0.93 against a true 0.82. Underestimating the SGLT2 inhibitor's HR makes Renavex look relatively *worse*.

An economic model that fed in these estimates would get Renavex alone wrong in one direction and the combination wrong in the other. Only the uncertainty, carried through PSA, protects against that.

---

## 84.10 Mini-project and Python check (45 min)

```r
# Day 84.11 mini-project: the network meta-analysis section, and what it hands to the economic model.
source("r/synthesis.R")
nm <- read.csv("docs/m7_nma.csv"); n <- nm[nm$treatment != "SGLT2 inhibitor", ]
f <- function(h, l, u) sprintf("%.2f (%.2f to %.2f)", h, l, u)
md <- c("# Network meta-analysis: kidney failure (course exercise)", "", "*All trials are invented.*", "",
  "Seventeen trials formed a connected network of five treatments (placebo or standard care, an SGLT2 inhibitor, Kelorin, Renavex, Renavex added to an SGLT2 inhibitor), with one closed loop (placebo, SGLT2 inhibitor, Kelorin). We fitted a frequentist network meta-analysis (netmeta; rate ratios from events and person-years, read as hazard ratios under constant hazards) with common and random effects; the between-trial standard deviation was estimated at 0, so both give the same results. Trials were similar in kidney function (mean eGFR 40-45), age (64-65) and follow-up (about 2 years), which supports transitivity; REN-303 enrolled patients at higher risk.", "",
  "| Treatment | HR vs placebo (95% CI) | HR vs SGLT2 inhibitor (95% CI) |", "|---|---|---|",
  sprintf("| %s | %s | %s |", nm$treatment, ifelse(nm$treatment == "placebo", "reference", f(nm$vs_placebo_hr, nm$vs_placebo_lower, nm$vs_placebo_upper)),
          ifelse(nm$treatment == "SGLT2 inhibitor", "reference", f(nm$vs_sglt2_hr, nm$vs_sglt2_lower, nm$vs_sglt2_upper))), "",
  sprintf("**For the economic model.** Renavex alone vs the SGLT2 inhibitor: HR %s, an indirect comparison only. Renavex added to an SGLT2 inhibitor vs the SGLT2 inhibitor: HR %s, from one trial (REN-303). Use the log HR and its standard error (%.3f, SE %.3f) as the PSA distribution for the combination's effect, in place of the product of separate effects assumed in Module 6. Ranking by P-score is not reported as a result: it adds nothing to the intervals above.",
          f(nm$vs_sglt2_hr[nm$treatment == "Renavex"], nm$vs_sglt2_lower[nm$treatment == "Renavex"], nm$vs_sglt2_upper[nm$treatment == "Renavex"]),
          f(nm$vs_sglt2_hr[nm$treatment == "Renavex + SGLT2 inhibitor"], nm$vs_sglt2_lower[nm$treatment == "Renavex + SGLT2 inhibitor"], nm$vs_sglt2_upper[nm$treatment == "Renavex + SGLT2 inhibitor"]),
          nm$vs_sglt2_log[nm$treatment == "Renavex + SGLT2 inhibitor"], nm$vs_sglt2_se[nm$treatment == "Renavex + SGLT2 inhibitor"]), "",
  "Day 85 checks the loop for inconsistency and refits the network in a Bayesian framework.")
writeLines(md, "docs/m7_nma.md")
cat(md[7:12], sep = "\n"); cat("docs/m7_nma.md written\n")
```

```markdown
# Network meta-analysis: kidney failure (course exercise)

*All trials are invented.*

Seventeen trials formed a connected network of five treatments (placebo or standard care, an SGLT2 inhibitor, Kelorin, Renavex, Renavex added to an SGLT2 inhibitor), with one closed loop (placebo, SGLT2 inhibitor, Kelorin). We fitted a frequentist network meta-analysis (netmeta; rate ratios from events and person-years, read as hazard ratios under constant hazards) with common and random effects; the between-trial standard deviation was estimated at 0, so both give the same results. Trials were similar in kidney function (mean eGFR 40-45), age (64-65) and follow-up (about 2 years), which supports transitivity; REN-303 enrolled patients at higher risk.

| Treatment | HR vs placebo (95% CI) | HR vs SGLT2 inhibitor (95% CI) |
|---|---|---|
| placebo | reference | 1.28 (1.14 to 1.43) |
| Kelorin | 0.77 (0.66 to 0.90) | 0.98 (0.82 to 1.18) |
| Renavex | 0.73 (0.59 to 0.91) | 0.93 (0.74 to 1.19) |
| Renavex + SGLT2 inhibitor | 0.46 (0.32 to 0.67) | 0.59 (0.42 to 0.84) |
| SGLT2 inhibitor | 0.78 (0.70 to 0.88) | reference |

**For the economic model.** Renavex alone vs the SGLT2 inhibitor: HR 0.93 (0.74 to 1.19), an indirect comparison only. Renavex added to an SGLT2 inhibitor vs the SGLT2 inhibitor: HR 0.59 (0.42 to 0.84), from one trial (REN-303). Use the log HR and its standard error (-0.522, SE 0.178) as the PSA distribution for the combination's effect, in place of the product of separate effects assumed in Module 6. Ranking by P-score is not reported as a result: it adds nothing to the intervals above.

Day 85 checks the loop for inconsistency and refits the network in a Bayesian framework.
```

> **Why it matters at work:** most drugs reach CDA-AMC and INESSS without a head-to-head trial against the Canadian comparator, so indirect comparisons are routine in submissions. CDA-AMC's submission templates ask sponsors to summarize every indirect comparison, or to explain why none was feasible. A poster at ISPOR 2025 reviewed oncology submissions to CDA-AMC from 2020 to 2024. It found network meta-analysis used in about a third of indirect comparisons, while naive and Bucher comparisons fell from about a quarter in 2020 to none in 2024. Reviewers check transitivity first, then the network's geometry, then the model.
>
> **Where you'll meet this:** Cochrane Handbook (version 6.5), chapter 11; NICE DSU Technical Support Documents 1–7 on evidence synthesis; CDA-AMC's Quantitative Methods Manual (indirect treatment comparisons); netmeta's documentation and Rücker and Schwarzer on P-scores.

The same GLS network in numpy:

```python
"""Day 84: the common-effect network meta-analysis by generalized least squares, in numpy."""

import numpy as np
import pandas as pd

a = pd.read_csv("data/evidence_arms.csv")
a["node"] = a.treatment.replace({"standard care": "placebo"})
trts = ["Kelorin", "Renavex", "Renavex + SGLT2 inhibitor", "SGLT2 inhibitor"]
y, X, blocks = [], [], []
for _, s in a.groupby("study_id", sort=False):
    lr = np.log(s.events / s.person_years).values
    v = 1 / s.events.values
    base = s.node.iloc[0]
    for t, r in zip(s.node.iloc[1:], lr[1:]):
        y.append(r - lr[0])
        x = np.zeros(len(trts))
        if t != "placebo":
            x[trts.index(t)] += 1
        if base != "placebo":
            x[trts.index(base)] -= 1
        X.append(x)
    blocks.append(np.diag(v[1:]) + v[0])
V = np.zeros((len(y), len(y)))
i = 0
for b in blocks:
    V[i : i + len(b), i : i + len(b)] = b
    i += len(b)
X, y, W = np.array(X), np.array(y), np.linalg.inv(V)
cov = np.linalg.inv(X.T @ W @ X)
d = cov @ X.T @ W @ y
for t, est, se in zip(trts, d, np.sqrt(np.diag(cov))):
    print(f"{t:27s} HR vs placebo {np.exp(est):.3f} (SE of log {se:.4f})")
r = d[1] - d[3]
print(f"Renavex vs SGLT2 inhibitor  HR {np.exp(r):.3f} (SE {np.sqrt(cov[1, 1] + cov[3, 3] - 2 * cov[1, 3]):.4f})")
```

```text
Kelorin                     HR vs placebo 0.772 (SE of log 0.0803)
Renavex                     HR vs placebo 0.732 (SE of log 0.1080)
Renavex + SGLT2 inhibitor   HR vs placebo 0.465 (SE of log 0.1867)
SGLT2 inhibitor             HR vs placebo 0.783 (SE of log 0.0566)
Renavex vs SGLT2 inhibitor  HR 0.935 (SE 0.1219)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 84: Bucher, transitivity, network meta-analysis with netmeta and by GLS, P-scores, league table"
```

### Day 84 checklist

- [ ] I explain why arms from different trials cannot be compared directly, and anchor on a common comparator
- [ ] I compute a Bucher indirect comparison and its standard error by hand
- [ ] I check transitivity by comparing effect modifiers across the comparisons in a network
- [ ] I fit a frequentist NMA with netmeta, read a league table, and reproduce the common-effect model by GLS
- [ ] I report network estimates with their intervals and treat rankings with caution

## Bloc français (30 min)

**Thème : la méta-analyse en réseau.**

> Aucun essai ne compare directement Renavex à l'inhibiteur du SGLT2. Une méta-analyse en réseau de 17 essais donne un rapport des risques instantanés de 0,93 (IC à 95 % : 0,74 à 1,19) pour Renavex par rapport à l'inhibiteur du SGLT2 : une comparaison indirecte, ancrée sur le placebo. L'association des deux médicaments a été évaluée dans un seul essai.

| Français | English |
|---|---|
| la méta-analyse en réseau | network meta-analysis |
| la comparaison indirecte | indirect comparison |
| le comparateur commun | common comparator |
| la comparaison ancrée | anchored comparison |
| la comparaison naïve | naive comparison |
| la transitivité | transitivity |
| la cohérence | consistency |
| le modificateur d'effet | effect modifier |
| la boucle fermée | closed loop |
| le tableau de comparaisons croisées | league table |
| le classement des traitements | treatment ranking |
| l'essai à trois bras | three-arm trial |

**Exercices**

1. Translate: "The indirect comparison keeps each trial's randomization."
2. Translate: « Le classement des traitements cache le chevauchement des intervalles de confiance. »
3. In three French sentences, explain to a payer why the comparison of Renavex with the SGLT2 inhibitor is uncertain.

<details><summary>Réponses</summary>

1. *La comparaison indirecte conserve la randomisation de chaque essai.*
2. "Ranking treatments hides the overlap of their confidence intervals."
3. Example: *Aucun essai n'a comparé directement les deux médicaments. L'estimation passe par le placebo et additionne l'incertitude de deux séries d'essais. L'intervalle de confiance va d'un avantage net pour Renavex à un léger désavantage.*

</details>
