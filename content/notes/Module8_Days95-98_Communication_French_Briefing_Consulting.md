# DAY 95 — Explaining Results: Honest Charts and the Language of Uncertainty

An ICER of $10,420 per QALY means something to a health economist and very little to anyone else. A nephrologist wants to know how many of her patients avoid dialysis. A drug plan manager wants to know what it costs and how sure we are. An executive wants one sentence and a decision. Today you translate the same model results for each of them: into natural frequencies, calibrated words for probabilities, and charts that show what is true without exaggerating it.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 95.1 Three audiences, three questions |
| 0:30 – 1:10 | 95.2 Natural frequencies and absolute effects |
| 1:10 – 1:25 | Break |
| 1:25 – 1:55 | 95.3 Words for probabilities |
| 1:55 – 2:30 | 95.4 Honest charts |
| 2:30 – 2:45 | Break |
| 2:45 – 3:05 | 95.5 "Cuts kidney failure by 28%" |
| 3:05 – 3:25 | 95.6 The executive sentence |
| 3:25 – 3:45 | 95.7 Truth check |
| 3:45 – 4:30 | 95.8 Mini-project: one result, three audiences |
| 4:30 – 5:00 | 95.9 Python check, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 95.1 Three audiences, three questions (30 min)

| Audience | Their question | Lead with | Avoid |
|---|---|---|---|
| Clinician | What happens to my patients? | events per 100 patients over 10 years, number needed to treat | ICERs, QALYs, relative effects alone |
| Payer | Is it good value, and can we afford it? | cost per QALY against the comparator they use, probability, price, budget impact | model mechanics |
| Executive | What should we do, and what is the risk? | the decision in one sentence, the cost, the main uncertainty | anything that does not change the decision |

All three get the same numbers. What changes is which numbers come first, the units, and how much method is shown.

---

## 95.2 Natural frequencies and absolute effects (40 min)

Natural frequencies are counts of people: "out of 1,000 patients, 351 reach kidney failure by year 10". Most readers find them much easier to reason with than probabilities or hazard ratios. The model's trace already holds them: the share of the cohort that has had kidney failure, or has died, at each cycle.

```r
# Out of `per` people like the modelled cohort: kidney failure (ever) and deaths by year `years`, per option.
natural_frequencies <- function(P, years = c(10, 20), per = 1000, options = c(SGLT2, COMBO)) {
  out <- NULL
  for (o in options) {
    op <- P$options[P$options$option == o, ]
    m <- markov_model(P$p, data.frame(rx = op$renavex, age10 = P$cells$age10, egfr10 = P$cells$egfr10), 1 / 12, max(years),
                      op$kf_hr, op$death_hr, weights = P$cells$weight)
    r <- m[match(years, round(m$t, 6)), ]
    out <- rbind(out, data.frame(option = o, years = years, kidney_failure = per * r$KF_ever, deaths = per * r$Dead,
                                 alive_without_kf = per * r$CKD))
  }
  out
}
```

```r
# Day 95: the Renavex results translated for people. Natural frequencies, absolute and relative effects,
# the number needed to treat, and calibrated words for the probabilities.
source("r/communicate.R")
P <- read_params(); r <- read.csv("results/results.csv"); cc <- read.csv("results/ceac.csv"); ps <- read.csv("results/psa_summary.csv")
nf <- natural_frequencies(P, c(10, 20, 35))
w <- reshape(nf, idvar = "years", timevar = "option", direction = "wide")
names(w) <- c("years", "kf_sglt2", "deaths_sglt2", "alive_sglt2", "kf_combo", "deaths_combo", "alive_combo")
cat("Out of 1,000 people like those modelled (mean age 66, CKD stage 3-4, type 2 diabetes):\n")
cat(sprintf("  by year %2d: kidney failure %3.0f with the SGLT2 inhibitor alone, %3.0f with Renavex added (%2.0f fewer); deaths %3.0f vs %3.0f (%2.0f fewer)\n",
            w$years, w$kf_sglt2, w$kf_combo, w$kf_sglt2 - w$kf_combo, w$deaths_sglt2, w$deaths_combo, w$deaths_sglt2 - w$deaths_combo), sep = "")
ten <- w[w$years == 10, ]
arr <- (ten$kf_sglt2 - ten$kf_combo) / 1000
cat(sprintf("\nkidney failure by 10 years: absolute reduction %.1f percentage points, relative reduction %.0f%%, number needed to treat %.0f\n",
            100 * arr, 100 * arr / (ten$kf_sglt2 / 1000), 1 / arr))
cat(sprintf("hazard ratio for kidney failure (trial): %.2f, i.e. a %.0f%% lower rate at any moment\n",
            P$table$point[P$table$name == "kf_rx"], 100 * (1 - P$table$point[P$table$name == "kf_rx"])))
cat("\nprobability that Renavex added to the SGLT2 inhibitor is the best option:\n")
for (k in c(20000, 50000, 100000)) {
  p <- cc$probability[cc$k == k & cc$option == COMBO]
  cat(sprintf("  at $%s per QALY: %.3f -> %s\n", format(k, big.mark = ",", scientific = FALSE), p, likelihood_phrase(p)))
}
pc <- ps[ps$option == COMBO, ]
usd <- function(x) paste0(ifelse(x < 0, "-$", "$"), format(round(abs(x)), big.mark = ","))
cat(sprintf("\nincremental net benefit at $50,000: %s per patient (95%% interval %s to %s)\n", usd(pc$inmb_mean), usd(pc$inmb_low), usd(pc$inmb_high)))
cat(sprintf("QALYs gained per patient: %.2f, about %.0f months in full health, over the rest of life (discounted)\n",
            r$qaly[r$option == COMBO] - r$qaly[r$option == SGLT2], 12 * (r$qaly[r$option == COMBO] - r$qaly[r$option == SGLT2])))
write.csv(nf, "docs/m8_natural_frequencies.csv", row.names = FALSE)
```

```text
Out of 1,000 people like those modelled (mean age 66, CKD stage 3-4, type 2 diabetes):
  by year 10: kidney failure 351 with the SGLT2 inhibitor alone, 277 with Renavex added (73 fewer); deaths 389 vs 336 (53 fewer)
  by year 20: kidney failure 488 with the SGLT2 inhibitor alone, 410 with Renavex added (78 fewer); deaths 796 vs 738 (58 fewer)
  by year 35: kidney failure 523 with the SGLT2 inhibitor alone, 453 with Renavex added (70 fewer); deaths 991 vs 983 ( 8 fewer)

kidney failure by 10 years: absolute reduction 7.3 percentage points, relative reduction 21%, number needed to treat 14
hazard ratio for kidney failure (trial): 0.72, i.e. a 28% lower rate at any moment

probability that Renavex added to the SGLT2 inhibitor is the best option:
  at $20,000 per QALY: 0.531 -> about as likely as not
  at $50,000 per QALY: 0.926 -> very likely
  at $100,000 per QALY: 0.975 -> very likely

incremental net benefit at $50,000: $35,813 per patient (95% interval -$9,881 to $83,556)
QALYs gained per patient: 0.92, about 11 months in full health, over the rest of life (discounted)
```

Adding Renavex prevents about 73 kidney failures per 1,000 patients by year 10, an absolute reduction of 7.3 percentage points and a number needed to treat of 14. The QALY gain becomes something people can picture: about 11 months in full health per patient.

An icon array shows the same thing for 100 people:

```r
# Day 95: an icon array for clinicians and patients - 100 people, what happens to them by year 10.
source("r/communicate.R")
nf <- read.csv("docs/m8_natural_frequencies.csv"); nf <- nf[nf$years == 10, ]
kf_s <- round(nf$kidney_failure[nf$option == SGLT2] / 10); kf_c <- round(nf$kidney_failure[nf$option == COMBO] / 10)
cols <- c(rep("#e5484d", kf_c), rep("#f5a524", kf_s - kf_c), rep("grey80", 100 - kf_s))
png("figures/day95_icon_array.png", width = 1400, height = 760, res = 140)
par(mar = c(1, 1, 3, 26), xpd = TRUE)
xy <- expand.grid(x = 1:10, y = 10:1)
plot(xy$x, xy$y, pch = 19, cex = 3.2, col = cols, axes = FALSE, xlab = "", ylab = "", xlim = c(0.5, 10.5), ylim = c(0.5, 10.5), asp = 1)
mtext("100 people on an SGLT2 inhibitor: kidney failure by year 10", side = 3, line = 1, adj = 0, font = 2, cex = 1.2)
legend("right", inset = c(-0.95, 0), bty = "n", pch = 19, pt.cex = 2, cex = 0.95, y.intersp = 1.6, col = c("#e5484d", "#f5a524", "grey80"),
       legend = c(sprintf("kidney failure even with Renavex added (%d)", kf_c), sprintf("kidney failure avoided by adding Renavex (%d)", kf_s - kf_c),
                  sprintf("no kidney failure either way (%d)", 100 - kf_s)))
invisible(dev.off())
cat(sprintf("out of 100: %d have kidney failure even with Renavex, %d avoid it because of Renavex, %d would not have had it anyway\n",
            kf_c, kf_s - kf_c, 100 - kf_s))
cat(sprintf("so %d of the %d people who would have had kidney failure on the SGLT2 inhibitor alone avoid it by year 10\n", kf_s - kf_c, kf_s))
```

```text
out of 100: 28 have kidney failure even with Renavex, 7 avoid it because of Renavex, 65 would not have had it anyway
so 7 of the 35 people who would have had kidney failure on the SGLT2 inhibitor alone avoid it by year 10
```

![100 patients on an SGLT2 inhibitor: kidney failure by year 10](figures/day95_icon_array.png)

Most patients do not benefit: 65 would not have reached kidney failure anyway, and 28 reach it despite Renavex. That is true of most preventive drugs, and saying it plainly builds trust.

---

## 95.3 Words for probabilities (30 min)

"Likely" means anything from 55% to 90% depending on the reader. The Intergovernmental Panel on Climate Change (IPCC) fixed this with a calibrated scale, set out in its guidance note for the authors of its fifth assessment report and still used:

| Term | Probability |
|---|---|
| virtually certain | 99–100% |
| very likely | 90–100% |
| likely | 66–100% |
| about as likely as not | 33–66% |
| unlikely | 0–33% |
| very unlikely | 0–10% |
| exceptionally unlikely | 0–1% |

The scale is borrowed from climate science, but it fits the probability that an option is cost-effective well. `likelihood_phrase()` picks the most specific term. At $50,000 per QALY, a probability of 0.926 is "very likely"; at $20,000, 0.531 is "about as likely as not". Give the number in brackets the first time, so a reader can check the word: "very likely (93%)".

---

## 95.4 Honest charts (35 min)

```r
# Day 95: the same results drawn two ways. Left: charts that mislead (a truncated axis; a single number with
# no uncertainty). Right: honest versions (a zero baseline; the cloud of probabilistic results).
source("r/communicate.R")
r <- read.csv("results/results.csv"); ps <- read.csv("results/psa_draws.csv")
pick <- r[r$option %in% c(SGLT2, COMBO), ]
lab <- c("SGLT2 inhibitor", "Renavex added")
d <- merge(ps[ps$option == COMBO, c("draw", "cost", "qaly")], ps[ps$option == SGLT2, c("draw", "cost", "qaly")], by = "draw")
dq <- d$qaly.x - d$qaly.y; dc <- d$cost.x - d$cost.y
png("figures/day95_honest_charts.png", width = 1500, height = 1050, res = 140)
par(mfrow = c(2, 2), mar = c(4.2, 4.6, 3, 1))
b <- barplot(pick$qaly, names.arg = lab, ylim = c(8.8, 9.95), xpd = FALSE, col = c("grey70", "#f76b15"), border = NA,
             ylab = "QALYs per patient", main = "Misleading: axis starts at 8.8")
text(b, pick$qaly, sprintf("%.2f", pick$qaly), pos = 3, cex = 0.9)
b <- barplot(pick$qaly, names.arg = lab, ylim = c(0, 11), col = c("grey70", "#f76b15"), border = NA,
             ylab = "QALYs per patient", main = "Honest: axis starts at zero")
text(b, pick$qaly, sprintf("%.2f", pick$qaly), pos = 3, cex = 0.9)
plot(1, 1, type = "n", axes = FALSE, xlab = "", ylab = "", main = "Misleading: one number, no uncertainty")
text(1, 1.05, sprintf("$%s", format(round(pick$icer[pick$option == COMBO]), big.mark = ",")), cex = 4, col = "#f76b15")
text(1, 0.8, "per QALY gained", cex = 1.3)
plot(dq, dc / 1000, pch = 16, cex = 0.45, col = adjustcolor("#f76b15", 0.45), xlab = "QALYs gained per patient",
     ylab = "Extra cost per patient ($ thousand)", main = "Honest: 1,000 plausible results")
abline(h = 0, v = 0, col = "grey60"); abline(0, 50, lty = 2)
text(max(dq) * 0.62, 50 * max(dq) * 0.62 + 8, "$50,000 per QALY", srt = 0, cex = 0.8)
points(mean(dq), mean(dc) / 1000, pch = 4, cex = 1.6, lwd = 2.5)
invisible(dev.off())
cat(sprintf("misleading bar chart: the bars' visible heights differ %.1f-fold; the QALYs differ by %.0f%%\n",
            (pick$qaly[2] - 8.8) / (pick$qaly[1] - 8.8), 100 * (pick$qaly[2] / pick$qaly[1] - 1)))
cat(sprintf("probabilistic cloud: %.0f%% of draws gain QALYs, %.0f%% cost more, %.0f%% lie below the $50,000 line\n",
            100 * mean(dq > 0), 100 * mean(dc > 0), 100 * mean(50000 * dq - dc > 0)))
```

```text
misleading bar chart: the bars' visible heights differ 13.1-fold; the QALYs differ by 10%
probabilistic cloud: 96% of draws gain QALYs, 65% cost more, 94% lie below the $50,000 line
```

![The same results, misleading and honest](figures/day95_honest_charts.png)

Two common distortions:

- **A truncated axis.** Starting the bar chart at 8.8 QALYs makes a 10% difference look 13-fold. Bars encode length, so their axis starts at zero; if the difference is too small to see, show the difference itself.
- **A single number.** "$10,420 per QALY" in large type hides that the incremental cost is negative in a third of the simulations and that 6% of them lie above the $50,000 line. The cloud on the cost-effectiveness plane shows both the central result and its spread.

---

## 95.5 "Cuts kidney failure by 28%" (20 min)

**Bug of the day.** A slide reports one minus the hazard ratio as if it were the share of people spared kidney failure.

```r
# Day 95 bug of the day: a slide says "Renavex cuts kidney failure by 28%". The 28% is one minus the hazard
# ratio: a lower rate at any moment, relative, for people still at risk. It is not 28% fewer people with
# kidney failure, and it says nothing about how many people that is.
source("r/communicate.R")
P <- read_params(); hr <- P$table$point[P$table$name == "kf_rx"]
nf <- read.csv("docs/m8_natural_frequencies.csv")
cat(sprintf("the slide: \"Renavex cuts kidney failure by %.0f%%\" (1 - hazard ratio %.3f)\n", 100 * (1 - hr), hr))
for (y in c(10, 20, 35)) {
  s <- nf$kidney_failure[nf$option == SGLT2 & nf$years == y]; c <- nf$kidney_failure[nf$option == COMBO & nf$years == y]
  cat(sprintf("  by year %2d: %3.0f vs %3.0f per 1,000 -> %4.1f fewer per 100 people (absolute), %2.0f%% fewer people (relative)\n",
              y, s, c, (s - c) / 10, 100 * (1 - c / s)))
}
s10 <- nf$kidney_failure[nf$option == SGLT2 & nf$years == 10] / 10
cat(sprintf("a reader who applies \"%.0f%% fewer\" to the %.0f in 100 who reach kidney failure by year 10 expects %.1f fewer per 100; the model says %.1f\n",
            100 * (1 - hr), s10, (1 - hr) * s10, s10 - nf$kidney_failure[nf$option == COMBO & nf$years == 10] / 10))
```

```text
the slide: "Renavex cuts kidney failure by 28%" (1 - hazard ratio 0.724)
  by year 10: 351 vs 277 per 1,000 ->  7.3 fewer per 100 people (absolute), 21% fewer people (relative)
  by year 20: 488 vs 410 per 1,000 ->  7.8 fewer per 100 people (absolute), 16% fewer people (relative)
  by year 35: 523 vs 453 per 1,000 ->  7.0 fewer per 100 people (absolute), 13% fewer people (relative)
a reader who applies "28% fewer" to the 35 in 100 who reach kidney failure by year 10 expects 9.7 fewer per 100; the model says 7.3
```

A hazard ratio of 0.72 is a 28% lower *rate*, at any moment, among people still at risk. The share of people spared kidney failure is smaller (21% at 10 years, 13% at 35) because death competes and the risk accumulates. Neither tells a clinician how many patients benefit. Always pair a relative effect with an absolute one over a stated time: 7 fewer per 100 by year 10.

---

## 95.6 The executive sentence (20 min)

**Try it (20 min).** Write the one sentence an executive needs, for a payer that uses $100,000 per QALY. Use calibrated words and take every number from the results files.

<details><summary>Solution</summary>

```r
# Day 95 exercise: write the one sentence an executive needs, for a payer that uses $100,000 per QALY,
# with calibrated words for the uncertainty and numbers that come from the results files.
source("r/communicate.R")
r <- read.csv("results/results.csv"); cc <- read.csv("results/ceac.csv"); th <- read.csv("results/thresholds.csv")
k <- 100000; p <- cc$probability[cc$k == k & cc$option == COMBO]
cat(sprintf(paste0("Adding Renavex to an SGLT2 inhibitor costs about $%s per QALY gained; at $%s per QALY it is %s ",
                   "(%.0f%% probability) to be the best use of the money, and it stays cost-effective up to an annual price of about $%s (list price $2,400).\n"),
            format(round(r$icer[r$option == COMBO], -2), big.mark = ","), format(k, big.mark = ",", scientific = FALSE), likelihood_phrase(p), 100 * p,
            format(round(th$price[th$wtp == k], -2), big.mark = ",")))
print(readability(paste("Adding Renavex to an SGLT2 inhibitor costs about $10,400 per QALY gained.",
                        "At $100,000 per QALY it is very likely to be the best use of the money.")), row.names = FALSE)
```

```text
Adding Renavex to an SGLT2 inhibitor costs about $10,400 per QALY gained; at $100,000 per QALY it is very likely (98% probability) to be the best use of the money, and it stays cost-effective up to an annual price of about $8,900 (list price $2,400).
 words sentences words_per_sentence longest_sentence    grade
    28         2                 14               16 8.834286
```

The sentence answers the question first, then gives the size of the effect, the uncertainty and the condition. Split into two sentences it reads at about grade 9. Rounding to the nearest $100 is deliberate: an executive does not need the last digits, and they suggest more precision than the model has.

</details>

---

## 95.7 Truth check (20 min)

```r
# Day 95 truth check: are the statements we would make to each audience true, using the generator's true
# parameters?
source("r/communicate.R")
P <- read_params(); tr <- trial_load(); ti <- true_inputs(tr)
T <- P; T$p <- ti$p; T$u <- ti$u; T$k <- ti$k
est <- natural_frequencies(P, 10); tru <- natural_frequencies(T, 10)
avoided <- function(nf) nf$kidney_failure[nf$option == SGLT2] - nf$kidney_failure[nf$option == COMBO]
cat(sprintf("kidney failures avoided per 1,000 by year 10: model %.0f, truth %.0f\n", avoided(est), avoided(tru)))
cat(sprintf("kidney failure by year 10 on the SGLT2 inhibitor alone: model %.0f, truth %.0f per 1,000\n",
            est$kidney_failure[est$option == SGLT2], tru$kidney_failure[tru$option == SGLT2]))
t <- cohort_model(ti$p, P$cells, P$options, ti$u, ti$k)
for (k in c(50000, 100000)) cat(sprintf("\"very likely the best option at $%s\": true best option is %s -> %s\n", format(k, big.mark = ",", scientific = FALSE),
                                       t$option[which.max(k * t$qaly - t$cost)], if (t$option[which.max(k * t$qaly - t$cost)] == COMBO) "statement true" else "statement false"))
cat(sprintf("\"about $10,400 per QALY\": true value $%s\n", format(round(decision(t)[["icer"]]), big.mark = ",")))
```

```text
kidney failures avoided per 1,000 by year 10: model 73, truth 89
kidney failure by year 10 on the SGLT2 inhibitor alone: model 351, truth 404 per 1,000
"very likely the best option at $50,000": true best option is Renavex + SGLT2 inhibitor (generic) -> statement true
"very likely the best option at $100,000": true best option is Renavex + SGLT2 inhibitor (generic) -> statement true
"about $10,400 per QALY": true value $8,186
```

The words are right: with the true parameters, the combination is the best option at both thresholds. The numbers are cautious: in truth it prevents 89 kidney failures per 1,000 by year 10, not 73, and the true ICER is lower. "These numbers could be somewhat higher or lower", in the clinician version below, is the honest summary.

---

## 95.8 Mini-project: one result, three audiences (45 min)

```r
# Day 95 mini-project: one result, three audiences. Writes docs/m8_three_audiences.md with each version's
# length and reading grade.
source("r/communicate.R")
r <- read.csv("results/results.csv"); cc <- read.csv("results/ceac.csv"); th <- read.csv("results/thresholds.csv")
nf <- read.csv("docs/m8_natural_frequencies.csv"); n10 <- nf[nf$years == 10, ]
ks <- n10$kidney_failure[n10$option == SGLT2]; kc <- n10$kidney_failure[n10$option == COMBO]
p50 <- cc$probability[cc$k == 50000 & cc$option == COMBO]
bi <- sum(read.csv("docs/m5_bia_results.csv")$budget_impact) / 1e6
dollars0 <- function(x, r = 0) paste0("$", format(round(x, r), big.mark = ",", scientific = FALSE))
txt <- list(
  Clinician = sprintf(paste("Think of 100 of your patients with diabetes and stage 3 or 4 kidney disease who already take an SGLT2 inhibitor.",
                            "Over ten years, about %d of them would reach kidney failure. With Renavex added, about %d would.",
                            "So roughly one in %d patients avoids kidney failure by year ten, and about %d in 100 more are alive.",
                            "The trial was not large, so these numbers could be somewhat higher or lower."),
                      round(ks / 10), round(kc / 10), round(1000 / (ks - kc)),
                      round((n10$deaths[n10$option == SGLT2] - n10$deaths[n10$option == COMBO]) / 10)),
  Payer = sprintf(paste("Added to a generic SGLT2 inhibitor, Renavex costs %s per QALY gained at the list price of $2,400 a year.",
                        "At %s per QALY it is %s to be the best option (%.0f%% of simulations).",
                        "It stays cost-effective up to a price of about %s a year.",
                        "Funding it would cost the Ontario and Quebec public plans about %s million over three years."),
                  dollars0(r$icer[r$option == COMBO]), dollars0(50000), likelihood_phrase(p50), 100 * p50, dollars0(th$price[th$wtp == 50000], -1), dollars0(bi)),
  Executive = sprintf(paste("Fund Renavex as an add-on to SGLT2 inhibitors.",
                            "It is good value at the list price, and the plans can expect to spend about %s million over three years.",
                            "The main risk is that the evidence is from one trial, so we should ask for a price review if new data disagree."),
                      dollars0(bi)))
rd <- do.call(rbind, lapply(txt, readability))
md <- c("# One result, three audiences", "", "Generated by `day95/mini_project_three_audiences.R` from `results/` and `docs/`. Course exercise: invented data.", "")
for (a in names(txt)) md <- c(md, paste("##", a), "", txt[[a]], "", sprintf("*%d words; reading grade %.1f*", rd[a, "words"], rd[a, "grade"]), "")
writeLines(md, "docs/m8_three_audiences.md")
cat(sprintf("%-10s %3d words, %d sentences, longest %2d words, grade %4.1f\n", names(txt), rd$words, rd$sentences, rd$longest_sentence, rd$grade), sep = "")
```

```markdown
# One result, three audiences

Generated by `day95/mini_project_three_audiences.R` from `results/` and `docs/`. Course exercise: invented data.

## Clinician

Think of 100 of your patients with diabetes and stage 3 or 4 kidney disease who already take an SGLT2 inhibitor. Over ten years, about 35 of them would reach kidney failure. With Renavex added, about 28 would. So roughly one in 14 patients avoids kidney failure by year ten, and about 5 in 100 more are alive. The trial was not large, so these numbers could be somewhat higher or lower.

*72 words; reading grade 8.2*

## Payer

Added to a generic SGLT2 inhibitor, Renavex costs $10,420 per QALY gained at the list price of $2,400 a year. At $50,000 per QALY it is very likely to be the best option (93% of simulations). It stays cost-effective up to a price of about $5,250 a year. Funding it would cost the Ontario and Quebec public plans about $141 million over three years.

*64 words; reading grade 9.3*

## Executive

Fund Renavex as an add-on to SGLT2 inhibitors. It is good value at the list price, and the plans can expect to spend about $141 million over three years. The main risk is that the evidence is from one trial, so we should ask for a price review if new data disagree.

*52 words; reading grade 7.3*
```

```text
Clinician   72 words, 5 sentences, longest 21 words, grade  8.2
Payer       64 words, 4 sentences, longest 20 words, grade  9.3
Executive   52 words, 3 sentences, longest 23 words, grade  7.3
```

`readability()` computes the Flesch–Kincaid grade level: 0.39 × (words per sentence) + 11.8 × (syllables per word) − 15.59. Federal guidance asks for plain language in all communications with the public. The 2022 accessibility strategy for the public service of Canada encourages departments to write for the widest audience at a maximum reading level of grade 8 (Secondary 2 in Quebec), with a plain-language summary for anything more specialized. A payer version at grade 9 is fine for its audience; a patient leaflet should go lower.

> **Why it matters at work:** analysts are hired to inform decisions. A correct result that a committee misreads, or that a clinician cannot relate to her patients, has failed. HEOR teams write value messages and payer summaries; agencies write plain-language summaries of every recommendation; consultancies present to executives who give each slide seconds. Translating one result faithfully for several audiences is a skill employers test in interviews.
>
> **Where you'll meet this:** IPCC guidance on consistent treatment of uncertainties (calibrated language); Canada.ca Content Style Guide and plain-language guidance; CDA-AMC plain-language summaries; patient decision aids (icon arrays).

---

## 95.9 Python check, save your work (30 min)

```python
"""Day 95 check in Python: the number needed to treat from the natural frequencies, and the Flesch-Kincaid
grade of the three audience versions, recomputed with an independent syllable counter."""
import re

import pandas as pd

nf = pd.read_csv("docs/m8_natural_frequencies.csv")
ten = nf[nf.years == 10].set_index("option")
d = ten.kidney_failure.iloc[0] - ten.kidney_failure.iloc[1]
print(f"kidney failure by year 10: {ten.kidney_failure.iloc[0]:.0f} vs {ten.kidney_failure.iloc[1]:.0f} per 1,000; NNT {1000 / d:.1f}")


def syllables(word):
    w = re.sub(r"e$", "", re.sub(r"[^a-z]", "", word.lower()))
    return max(1, len(re.findall(r"[aeiouy]+", w)))


def grade(text):
    text = re.sub(r"\$?[0-9][0-9,.]*%?", "number", text)
    sents = [s for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    words = [w for w in re.split(r"[^A-Za-z'-]+", text) if w]
    return 0.39 * len(words) / len(sents) + 11.8 * sum(map(syllables, words)) / len(words) - 15.59


md = open("docs/m8_three_audiences.md").read()
for name, body in re.findall(r"## (\w+)\n\n(.*?)\n\n\*", md, re.S):
    print(f"{name:10s} grade {grade(body):4.1f}")
```

```text
kidney failure by year 10: 351 vs 277 per 1,000; NNT 13.6
Clinician  grade  8.2
Payer      grade  9.3
Executive  grade  7.3
```

```text
python -m pytest -q
git add r/communicate.R day95 docs/m8_three_audiences.md docs/m8_natural_frequencies.csv
git commit -m "Day 95: natural frequencies, calibrated uncertainty language, honest charts, three audiences"
```

### Day 95 checklist

- [ ] I turn model traces into natural frequencies and absolute effects over a stated time
- [ ] I describe probabilities with a calibrated scale and give the number the first time
- [ ] I draw charts with honest axes and show uncertainty, not just a point estimate
- [ ] I never report a relative effect without an absolute one
- [ ] I write the same result for a clinician, a payer and an executive, and check its reading level

## Bloc français (30 min)

**Thème : expliquer l'incertitude.**

> Sur 100 patients qui prennent un inhibiteur du SGLT2, environ 35 atteindront l'insuffisance rénale terminale en dix ans. Avec Renavex en plus, ils seraient environ 28. Il est très probable (93 %) que l'association soit la meilleure option à un seuil de 50 000 $ par QALY.

| Français | English |
|---|---|
| la fréquence naturelle | natural frequency |
| la réduction absolue du risque | absolute risk reduction |
| la réduction relative du risque | relative risk reduction |
| le nombre de sujets à traiter | number needed to treat |
| le rapport des risques instantanés | hazard ratio |
| très probable | very likely |
| à peu près aussi probable qu'improbable | about as likely as not |
| le graphique trompeur | misleading chart |
| l'axe tronqué | truncated axis |
| le niveau de lisibilité | reading level |
| le langage clair | plain language |
| le public cible | target audience |

**Exercices**

1. Translate: "Out of 100 patients, 7 avoid kidney failure because of Renavex."
2. Translate: « Un rapport des risques de 0,72 ne signifie pas que 28 % des patients évitent l'insuffisance rénale. »
3. In three French sentences, explain the result to a family physician.

<details><summary>Réponses</summary>

1. *Sur 100 patients, 7 évitent l'insuffisance rénale terminale grâce à Renavex.*
2. "A hazard ratio of 0.72 does not mean that 28% of patients avoid kidney failure."
3. Example: *Chez vos patients diabétiques atteints d'insuffisance rénale chronique, ajouter Renavex à un inhibiteur du SGLT2 évite environ un cas d'insuffisance rénale terminale sur quatorze patients traités pendant dix ans. La plupart des patients n'en tirent pas de bénéfice direct. Les données viennent surtout d'un seul essai.*

</details>

---

# DAY 96 — Journée en français : présenter le modèle et rédiger un sommaire

Au Québec, l'INESSS publie ses avis en français, les comités délibèrent en français et beaucoup de postes en économie de la santé à Montréal et à Québec demandent de travailler en français. Aujourd'hui, tout se passe en français : les règles d'écriture des nombres, un sommaire produit par Quarto à partir du pipeline, une section d'avis rédigée à partir des résultats et une présentation orale de deux minutes. Le code et ses commentaires sont en français; les notes gardent quelques repères en anglais.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 96.1 Le vocabulaire du modèle |
| 0:30 – 1:05 | 96.2 Écrire les nombres en français |
| 1:05 – 1:20 | Pause |
| 1:20 – 2:00 | 96.3 Le sommaire produit par Quarto |
| 2:00 – 2:20 | 96.4 Des nombres à l'anglaise |
| 2:20 – 2:35 | Pause |
| 2:35 – 3:15 | 96.5 La section « Rapport entre le coût et l'efficacité » |
| 3:15 – 3:35 | 96.6 Vérification |
| 3:35 – 4:30 | 96.7 Mini-projet : la présentation orale |
| 4:30 – 5:00 | 96.8 Vérification en Python, sauvegarde |
| 5:00 – 5:30 | Bloc français |

---

## 96.1 Le vocabulaire du modèle (30 min)

| Anglais | Français (usage québécois et INESSS) |
|---|---|
| cost-effectiveness analysis | analyse coût-efficacité |
| cost-utility analysis | analyse coût-utilité |
| incremental cost-effectiveness ratio (ICER) | ratio coût-efficacité différentiel (RCED) |
| incremental cost-utility ratio | ratio coût-utilité incrémental (RCUI) |
| quality-adjusted life-year (QALY) | année de vie ajustée en fonction de la qualité (QALY ou AVAQ) |
| willingness-to-pay threshold | seuil de disposition à payer |
| efficiency frontier | frontière d'efficience |
| extendedly dominated | dominé de façon étendue |
| probabilistic sensitivity analysis | analyse de sensibilité probabiliste |
| budget impact analysis | analyse d'impact budgétaire |
| list price | prix courant, prix de liste |
| health system perspective | perspective du système de santé et de services sociaux |

L'INESSS emploie surtout « RCUI » et « QALY ». Gardez une seule forme dans un même document et définissez-la au premier usage, comme en anglais (jour 97).

---

## 96.2 Écrire les nombres en français (35 min)

L'Office québécois de la langue française (OQLF) fixe les règles :

- le signe décimal est la virgule, et non le point;
- les milliers sont séparés par une espace (insécable);
- le symbole du dollar se place à droite du nombre, séparé par une espace insécable, selon un avis de normalisation de l'OQLF : 50 000 $, 25,50 $;
- le symbole % est aussi précédé d'une espace insécable : 93 %;
- l'OQLF ne met pas d'espace devant le point-virgule, le point d'exclamation et le point d'interrogation, contrairement à l'usage de France; le deux-points est précédé d'une espace.

L'espace insécable empêche un retour à la ligne entre « 10 420 » et « $ ».

```r
# Day 96: French (Quebec, OQLF) number formats ------------------------------------------------------------
NBSP <- " "
fr_num <- function(x, digits = 0) {
  s <- formatC(abs(x), format = "f", digits = digits, big.mark = NBSP, decimal.mark = ",")
  paste0(ifelse(x < 0, "−", ""), s)
}
fr_dollars <- function(x, digits = 0) paste0(fr_num(x, digits), NBSP, "$")
fr_pct <- function(x, digits = 0) paste0(fr_num(100 * x, digits), NBSP, "%")
fr_millions <- function(x, digits = 1) paste0(fr_num(x / 1e6, digits), NBSP, "M$")
# Read a number written the French way ("10 420 $", "1,5 %") - or, wrongly, the English way.
parse_fr_num <- function(s) {
  s <- gsub(paste0("[ ", NBSP, " $%]|M\\$"), "", s)
  as.numeric(sub(",", ".", gsub("−", "-", s), fixed = TRUE))
}
```

```r
# Journée en français, 96.2 : les mêmes nombres écrits à l'anglaise et à la française (règles de l'OQLF :
# virgule décimale, espace insécable entre les milliers, symbole $ et % après le nombre, séparé par une espace).
source("r/communicate.R")
r <- read.csv("results/results.csv"); th <- read.csv("results/thresholds.csv"); cc <- read.csv("results/ceac.csv")
pad <- function(x, n) paste0(x, strrep(" ", pmax(0, n - nchar(x))))   # sprintf pads by bytes, not letters
show <- function(label, en, fr) cat(pad(label, 34), pad(en, 16), gsub(NBSP, "\u00b7", fr), "\n", sep = "")
cat(pad("", 34), pad("anglais", 16), "français (\u00b7 = espace insécable)\n", sep = "")
show("RCUI de l'association", "$10,420", fr_dollars(r$icer[r$option == COMBO]))
show("prix seuil à 50 000 $", "$5,254", fr_dollars(th$price[th$wtp == 50000]))
show("QALY gagnés par patient", "0.916", fr_num(r$qaly[r$option == COMBO] - r$qaly[r$option == SGLT2], 3))
show("probabilité d'être la meilleure", "92.6%", fr_pct(cc$probability[cc$k == 50000 & cc$option == COMBO], 1))
show("taux d'actualisation", "1.5%", fr_pct(0.015, 1))
show("impact budgétaire sur 3 ans", "$140.8 million", fr_millions(sum(read.csv("docs/m5_bia_results.csv")$budget_impact)))
show("bénéfice net (négatif)", "-$9,881", fr_dollars(-9881))
cat("\nrelecture : parse_fr_num(\"10 420 $\") =", parse_fr_num(paste0("10", NBSP, "420", NBSP, "$")),
    "; parse_fr_num(\"92,6 %\") =", parse_fr_num(paste0("92,6", NBSP, "%")), "\n")
```

```text
                                  anglais         français (· = espace insécable)
RCUI de l'association             $10,420         10·420·$
prix seuil à 50 000 $             $5,254          5·254·$
QALY gagnés par patient           0.916           0,916
probabilité d'être la meilleure   92.6%           92,6·%
taux d'actualisation              1.5%            1,5·%
impact budgétaire sur 3 ans       $140.8 million  140,8·M$
bénéfice net (négatif)            -$9,881         −9·881·$

relecture : parse_fr_num("10 420 $") = 10420 ; parse_fr_num("92,6 %") = 92.6 
```

---

## 96.3 Le sommaire produit par Quarto (40 min)

Le sommaire suit la même méthode que le rapport du jour 93 : chaque nombre est lu dans les résultats du pipeline au moment du rendu. L'option `lang: fr` traduit la date et les éléments de Quarto. Le titre et le préfixe des renvois aux tableaux sont précisés dans l'en-tête, ce qui donne « Tableau 1 » et « le tableau 1 ». En Markdown, le symbole « $ » ouvre une formule mathématique : la fonction `fd()` l'échappe.

````markdown
---
title: "Renavex dans l'insuffisance rénale chronique associée au diabète de type 2"
subtitle: "Sommaire de l'évaluation économique (exercice du cours : données fictives)"
lang: fr
crossref:
  tbl-title: "Tableau"
  tbl-prefix: "tableau"
date: today
format:
  html:
    embed-resources: true
  docx: default
execute:
  echo: false
  warning: false
---

```{r}
#| label: setup
library(targets)
source("r/communicate.R")
r <- tar_read(results); s <- tar_read(settings); th <- tar_read(thresholds)
cc <- tar_read(ceac_table); pt <- tar_read(psa_table)
combo <- r[r$option == COMBO, ]; sglt2 <- r[r$option == SGLT2, ]
p50 <- cc$probability[cc$k == 50000 & cc$option == COMBO]
p100 <- cc$probability[cc$k == 100000 & cc$option == COMBO]
noms <- c("standard care" = "Soins usuels", "SGLT2 inhibitor (generic)" = "Inhibiteur du SGLT2 (générique)",
          "SGLT2 inhibitor (brand)" = "Inhibiteur du SGLT2 (marque)", "Renavex" = "Renavex",
          "Renavex + SGLT2 inhibitor (generic)" = "Renavex + inhibiteur du SGLT2 (générique)")
# en Markdown, « $ » ouvre une formule mathématique : on l'échappe
fd <- function(...) gsub("$", "\\$", fr_dollars(...), fixed = TRUE)
statut <- c(frontier = "frontière d'efficience", dominated = "dominé", "extendedly dominated" = "dominé de façon étendue")
```

## Sommaire

Ajouté à un inhibiteur du SGLT2 générique, Renavex coûte `r fd(combo$icer)` par année de vie ajustée en fonction de la qualité (QALY) gagnée, comparativement à l'inhibiteur seul (`r fd(pt$icer[pt$option == COMBO])` selon l'analyse probabiliste). Au seuil de `r fd(50000)` par QALY, la probabilité que cette association soit l'option la plus efficiente est de `r fr_pct(p50)`; elle est de `r fr_pct(p100)` au seuil de `r fd(100000)`. Utilisé seul, Renavex est dominé de façon étendue. L'association demeure efficiente à `r fd(50000)` par QALY jusqu'à un prix annuel de `r fd(th$price[th$wtp == 50000])`, alors que le prix courant est de `r fd(s$renavex_price)`.

## Méthode

Un modèle de Markov par cohorte (insuffisance rénale chronique, insuffisance rénale terminale, décès; cycles mensuels) compare cinq options sur `r s$horizon_years` ans, selon la perspective du payeur public. Les coûts et les QALY sont actualisés à `r fr_pct(s$discount_rate, 1)` par année. L'analyse probabiliste repose sur `r fr_num(s$psa_draws)` simulations.

## Résultats

```{r}
#| label: tbl-resultats
#| tbl-cap: "Coûts et QALY attendus par patient (actualisés), analyse déterministe."
d <- data.frame(Option = noms[r$option], `Coût` = fd(r$cost), QALY = fr_num(r$qaly, 3), Statut = statut[r$status],
                `RCUI (par QALY)` = ifelse(is.na(r$icer), "", fd(r$icer)), check.names = FALSE)
knitr::kable(d, align = "lrrlr", row.names = FALSE)
```

Le @tbl-resultats présente la frontière d'efficience : l'inhibiteur du SGLT2 générique, puis Renavex ajouté à celui-ci. Les soins usuels et l'inhibiteur de marque sont dominés.
````

```r
# Journée en français, 96.3 : le sommaire en français, rendu par Quarto à partir des résultats du pipeline
# (lang: fr donne « Tableau 1 », la date en français, etc.).
quarto::quarto_render("reports/sommaire_fr.qmd", quiet = TRUE)
h <- paste(readLines("reports/sommaire_fr.html", warn = FALSE, encoding = "UTF-8"), collapse = " ")
txt <- function(id) trimws(gsub("\\s+", " ", gsub("<[^>]+>", " ", sub("<h2[^>]*>.*?</h2>", "", regmatches(h, regexpr(sprintf('<section id="%s".*?</section>', id), h, perl = TRUE)), perl = TRUE))))
cat("fichiers :", paste(list.files("reports", "^sommaire_fr\\.(html|docx)$"), collapse = ", "), "\n\n")
cat(strwrap(gsub(" ", " ", txt("sommaire")), 100), sep = "\n")
cat("\nrenvoi dans le texte :", sub('.*">', "", regmatches(h, regexpr('quarto-xref">[^<]*', h))), "\n")
```

```text
fichiers : sommaire_fr.docx, sommaire_fr.html 

Ajouté à un inhibiteur du SGLT2 générique, Renavex coûte 10 420 $ par année de vie ajustée en
fonction de la qualité (QALY) gagnée, comparativement à l’inhibiteur seul (10 807 $ selon l’analyse
probabiliste). Au seuil de 50 000 $ par QALY, la probabilité que cette association soit l’option la
plus efficiente est de 93 %; elle est de 98 % au seuil de 100 000 $. Utilisé seul, Renavex est
dominé de façon étendue. L’association demeure efficiente à 50 000 $ par QALY jusqu’à un prix
annuel de 5 254 $, alors que le prix courant est de 2 400 $.

renvoi dans le texte : tableau 1 
```

---

## 96.4 Des nombres à l'anglaise (20 min)

**Bogue du jour.** Le sommaire a été traduit, mais pas ses nombres.

```r
# Journée en français, bogue du jour : un sommaire en français où les nombres ont gardé leur format anglais.
# Un lecteur francophone lit la virgule comme une virgule décimale.
source("r/communicate.R")
phrase <- "Renavex coûte $10,420 par QALY; le prix seuil est de $5,254 et l'impact budgétaire de $140.8 millions."
cat("phrase fautive :", phrase, "\n")
for (n in c("10,420", "5,254", "140.8")) cat(sprintf("  « %s » lu à la française : %s\n", n, format(parse_fr_num(n), nsmall = 0)))
cat(sprintf("phrase corrigée : Renavex coûte %s par QALY; le prix seuil est de %s et l'impact budgétaire de %s.\n",
            fr_dollars(10420), fr_dollars(5254), fr_millions(140.8e6)))
```

```text
phrase fautive : Renavex coûte $10,420 par QALY; le prix seuil est de $5,254 et l'impact budgétaire de $140.8 millions. 
  « 10,420 » lu à la française : 10.42
  « 5,254 » lu à la française : 5.254
  « 140.8 » lu à la française : 140.8
phrase corrigée : Renavex coûte 10 420 $ par QALY; le prix seuil est de 5 254 $ et l'impact budgétaire de 140,8 M$.
```

Pour un lecteur francophone, « 10,420 » se lit dix virgule quatre deux : le RCUI paraît mille fois plus petit. L'erreur est fréquente dans les traductions faites à la main. Elle disparaît quand les nombres sont mis en forme par le code, avec `fr_dollars()`, plutôt que copiés.

---

## 96.5 La section « Rapport entre le coût et l'efficacité » (40 min)

**À vous (40 min).** Rédigez, à partir des fichiers de résultats, la section « Rapport entre le coût et l'efficacité » d'un avis de type INESSS pour Renavex. Les avis de l'INESSS suivent les rubriques vues au jour 88 : valeur thérapeutique, justesse du prix, rapport entre le coût et l'efficacité, conséquences sur la santé de la population et sur le système.

<details><summary>Solution</summary>

```r
# Journée en français, exercice : rédiger la section « Rapport entre le coût et l'efficacité » d'un avis de
# type INESSS pour Renavex, avec des nombres tirés des résultats.
source("r/communicate.R")
r <- read.csv("results/results.csv"); th <- read.csv("results/thresholds.csv"); cc <- read.csv("results/ceac.csv")
ps <- read.csv("results/psa_summary.csv"); ev <- read.csv("results/evpi.csv")
c <- r[r$option == COMBO, ]; s <- r[r$option == SGLT2, ]
p <- function(k) cc$probability[cc$k == k & cc$option == COMBO]
txt <- c(
  "RAPPORT ENTRE LE COÛT ET L'EFFICACITÉ",
  "",
  sprintf(paste("L'analyse de l'INESSS (exercice du cours) compare cinq options sur un horizon de 35 ans, selon la perspective du système public.",
                "Ajouté à un inhibiteur du SGLT2 générique, Renavex procure %s QALY de plus par patient, pour un coût additionnel de %s.",
                "Le ratio coût-utilité incrémental (RCUI) est de %s par QALY gagné (%s selon l'analyse probabiliste)."),
          fr_num(c$qaly - s$qaly, 2), fr_dollars(c$cost - s$cost), fr_dollars(c$icer), fr_dollars(ps$icer[ps$option == COMBO])),
  "",
  sprintf(paste("La probabilité que cette association soit l'option la plus efficiente est de %s à un seuil de %s par QALY et de %s à %s par QALY.",
                "Renavex utilisé seul est dominé de façon étendue; utilisé à la place de l'inhibiteur du SGLT2, il ne serait efficient qu'avec une baisse de prix d'environ 19 %%."),
          fr_pct(p(50000)), fr_dollars(50000), fr_pct(p(100000)), fr_dollars(100000)),
  "",
  sprintf("L'association demeure efficiente jusqu'à un prix annuel de %s à %s par QALY et de %s à %s par QALY. La valeur attendue de l'information parfaite est de %s par patient.",
          fr_dollars(th$price[th$wtp == 50000]), fr_dollars(50000), fr_dollars(th$price[th$wtp == 100000]), fr_dollars(100000), fr_dollars(ev$per_person[ev$wtp == 50000])))
txt <- gsub(" %", paste0(NBSP, "%"), txt, fixed = TRUE)
cat(strwrap(txt, 100), sep = "\n")
```

```text
RAPPORT ENTRE LE COÛT ET L'EFFICACITÉ

L'analyse de l'INESSS (exercice du cours) compare cinq options sur un horizon de 35 ans, selon la
perspective du système public. Ajouté à un inhibiteur du SGLT2 générique, Renavex procure 0,92 QALY
de plus par patient, pour un coût additionnel de 9 543 $. Le ratio coût-utilité incrémental (RCUI)
est de 10 420 $ par QALY gagné (10 807 $ selon l'analyse probabiliste).

La probabilité que cette association soit l'option la plus efficiente est de 93 % à un seuil de
50 000 $ par QALY et de 98 % à 100 000 $ par QALY. Renavex utilisé seul est dominé de façon
étendue; utilisé à la place de l'inhibiteur du SGLT2, il ne serait efficient qu'avec une baisse de
prix d'environ 19 %.

L'association demeure efficiente jusqu'à un prix annuel de 5 254 $ à 50 000 $ par QALY et de
8 860 $ à 100 000 $ par QALY. La valeur attendue de l'information parfaite est de 691 $ par
patient.
```

Le texte donne d'abord le résultat principal, puis l'incertitude, puis les conditions. Le « 19 % » vient de l'analyse du jour 90 (utilisation en remplacement de l'inhibiteur).

</details>

---

## 96.6 Vérification (20 min)

Le script relit les nombres du sommaire rendu, tels qu'un lecteur les verrait, et les compare aux résultats; il compare ensuite les affirmations à la vérité du générateur.

```r
# Journée en français, vérification : relire les nombres du sommaire rendu (format français) et les comparer
# aux résultats du pipeline; puis comparer les affirmations du sommaire à la vérité du générateur.
source("r/communicate.R")
h <- gsub("&nbsp;", NBSP, paste(readLines("reports/sommaire_fr.html", warn = FALSE, encoding = "UTF-8"), collapse = " "))
s <- regmatches(h, regexpr('<section id="sommaire".*?</section>', h, perl = TRUE))
nb <- regmatches(s, gregexpr(paste0("[0-9][0-9", NBSP, ",]*", NBSP, "[$%]"), s))[[1]]
lus <- parse_fr_num(nb)
r <- read.csv("results/results.csv"); th <- read.csv("results/thresholds.csv"); ps <- read.csv("results/psa_summary.csv"); cc <- read.csv("results/ceac.csv")
attendus <- c(r$icer[r$option == COMBO], ps$icer[ps$option == COMBO], 50000, 100 * cc$probability[cc$k == 50000 & cc$option == COMBO],
              100 * cc$probability[cc$k == 1e5 & cc$option == COMBO], 1e5, 50000, th$price[th$wtp == 50000], 2400)
cat(sprintf("%-12s lu %10s   attendu %10s   %s\n", gsub(NBSP, " ", nb), format(lus, big.mark = " "), format(round(attendus), big.mark = " "),
            ifelse(abs(lus - round(attendus)) < 0.5, "ok", "ÉCART")), sep = "")
P <- read_params(); ti <- true_inputs(trial_load())
t <- cohort_model(ti$p, P$cells, P$options, ti$u, ti$k)
cat(sprintf("vérité : RCUI %s (sommaire : %s); prix seuil %s (sommaire : %s)\n", gsub(NBSP, " ", fr_dollars(decision(t)[["icer"]])),
            gsub(NBSP, " ", fr_dollars(r$icer[r$option == COMBO])), gsub(NBSP, " ", fr_dollars(threshold_price(t, LIST_PRICE, 50000))),
            gsub(NBSP, " ", fr_dollars(th$price[th$wtp == 50000]))))
```

```text
10 420 $     lu     10 420   attendu     10 420   ok
10 807 $     lu     10 807   attendu     10 807   ok
50 000 $     lu     50 000   attendu     50 000   ok
93 %         lu         93   attendu         93   ok
98 %         lu         98   attendu         98   ok
100 000 $    lu    100 000   attendu    100 000   ok
50 000 $     lu     50 000   attendu     50 000   ok
5 254 $      lu      5 254   attendu      5 254   ok
2 400 $      lu      2 400   attendu      2 400   ok
vérité : RCUI 8 186 $ (sommaire : 10 420 $); prix seuil 5 636 $ (sommaire : 5 254 $)
```

Les neuf nombres se relisent correctement. Comme les jours précédents, le modèle surestime le RCUI et sous-estime le prix seuil : la conclusion tient, les chiffres sont prudents.

---

## 96.7 Mini-projet : la présentation orale (55 min)

En entrevue, comme devant un comité, on vous demandera souvent : « Présentez-nous votre modèle en deux minutes. » Le script rédige le texte en six parties et estime sa durée à 140 mots par minute, un débit posé.

```r
# Journée en français, mini-projet : une présentation orale de deux minutes du modèle, en français. Le script
# compte les mots et estime la durée à 140 mots par minute. Écrit docs/m8_pitch_fr.md.
source("r/communicate.R")
r <- read.csv("results/results.csv"); th <- read.csv("results/thresholds.csv"); cc <- read.csv("results/ceac.csv")
nf <- read.csv("docs/m8_natural_frequencies.csv"); n10 <- nf[nf$years == 10, ]
evites <- round(n10$kidney_failure[n10$option == SGLT2] - n10$kidney_failure[n10$option == COMBO])
parties <- list(
  "Le contexte (20 s)" = paste("Au Québec et en Ontario, des centaines de milliers de personnes vivent avec le diabète de type 2 et une insuffisance rénale chronique.",
                               "Une partie d'entre elles évolueront vers la dialyse, qui coûte plus de 60 000 $ par année au système public et réduit beaucoup la qualité de vie."),
  "La question (10 s)" = "Renavex, un nouveau médicament, offre-t-il un bon rapport qualité-prix pour le régime public?",
  "Le modèle (25 s)" = paste("Nous avons construit un modèle de Markov qui suit une cohorte de patients pendant 35 ans.",
                             "Les patients passent de l'insuffisance rénale chronique à l'insuffisance rénale terminale, puis au décès.",
                             "Les effets du traitement viennent de l'essai clinique et d'une méta-analyse en réseau; les coûts sont ceux du payeur public, actualisés à 1,5 % par année."),
  "Les résultats (30 s)" = sprintf(paste("Ajouté à un inhibiteur du SGLT2, Renavex évite environ %d cas d'insuffisance rénale terminale sur mille patients en dix ans.",
                                         "Chaque patient gagne en moyenne près de onze mois de vie en parfaite santé.",
                                         "Le coût est de %s par année de vie ajustée en fonction de la qualité.",
                                         "À un seuil de %s, la probabilité que ce soit la meilleure option est de %s."),
                                   evites, fr_dollars(r$icer[r$option == COMBO]), fr_dollars(50000), fr_pct(cc$probability[cc$k == 50000 & cc$option == COMBO])),
  "Les incertitudes (20 s)" = paste("Les données viennent surtout d'un seul essai, de taille modeste.",
                                    "Le résultat dépend avant tout de l'effet de Renavex sur l'insuffisance rénale; il dépend beaucoup moins des coûts.",
                                    "Utilisé à la place de l'inhibiteur du SGLT2 plutôt qu'en ajout, Renavex ne serait efficient qu'avec une baisse de prix d'environ 19 %."),
  "La recommandation (15 s)" = sprintf(paste("Nous recommandons le remboursement de Renavex en ajout à un inhibiteur du SGLT2, ou seul lorsque celui-ci ne convient pas,",
                                             "à un prix ne dépassant pas %s par année. Merci; je répondrai avec plaisir à vos questions."),
                                       fr_dollars(round(th$price[th$wtp == 50000], -1))))
parties <- lapply(parties, function(t) gsub(" %", paste0(NBSP, "%"), gsub(" $", paste0(NBSP, "$"), t, fixed = TRUE), fixed = TRUE))
mots <- sapply(parties, function(t) length(strsplit(t, "\\s+")[[1]]))
md <- c("# Présentation orale de deux minutes (exercice du cours : données fictives)", "")
for (n in names(parties)) md <- c(md, paste("##", n), "", parties[[n]], "")
md <- c(md, sprintf("*%d mots, environ %.0f secondes à 140 mots par minute.*", sum(mots), 60 * sum(mots) / 140))
writeLines(md, "docs/m8_pitch_fr.md")
cat(sprintf("%-26s %3d mots  %3.0f s\n", names(parties), mots, 60 * mots / 140), sep = "")
cat(sprintf("total : %d mots, environ %.0f secondes\n", sum(mots), 60 * sum(mots) / 140))
```

```markdown
# Présentation orale de deux minutes (exercice du cours : données fictives)

## Le contexte (20 s)

Au Québec et en Ontario, des centaines de milliers de personnes vivent avec le diabète de type 2 et une insuffisance rénale chronique. Une partie d'entre elles évolueront vers la dialyse, qui coûte plus de 60 000 $ par année au système public et réduit beaucoup la qualité de vie.

## La question (10 s)

Renavex, un nouveau médicament, offre-t-il un bon rapport qualité-prix pour le régime public?

## Le modèle (25 s)

Nous avons construit un modèle de Markov qui suit une cohorte de patients pendant 35 ans. Les patients passent de l'insuffisance rénale chronique à l'insuffisance rénale terminale, puis au décès. Les effets du traitement viennent de l'essai clinique et d'une méta-analyse en réseau; les coûts sont ceux du payeur public, actualisés à 1,5 % par année.

## Les résultats (30 s)

Ajouté à un inhibiteur du SGLT2, Renavex évite environ 73 cas d'insuffisance rénale terminale sur mille patients en dix ans. Chaque patient gagne en moyenne près de onze mois de vie en parfaite santé. Le coût est de 10 420 $ par année de vie ajustée en fonction de la qualité. À un seuil de 50 000 $, la probabilité que ce soit la meilleure option est de 93 %.

## Les incertitudes (20 s)

Les données viennent surtout d'un seul essai, de taille modeste. Le résultat dépend avant tout de l'effet de Renavex sur l'insuffisance rénale; il dépend beaucoup moins des coûts. Utilisé à la place de l'inhibiteur du SGLT2 plutôt qu'en ajout, Renavex ne serait efficient qu'avec une baisse de prix d'environ 19 %.

## La recommandation (15 s)

Nous recommandons le remboursement de Renavex en ajout à un inhibiteur du SGLT2, ou seul lorsque celui-ci ne convient pas, à un prix ne dépassant pas 5 250 $ par année. Merci; je répondrai avec plaisir à vos questions.

*269 mots, environ 115 secondes à 140 mots par minute.*
```

```text
Le contexte (20 s)          49 mots   21 s
La question (10 s)          13 mots    6 s
Le modèle (25 s)           55 mots   24 s
Les résultats (30 s)       65 mots   28 s
Les incertitudes (20 s)     50 mots   21 s
La recommandation (15 s)    37 mots   16 s
total : 269 mots, environ 115 secondes
```

Enregistrez-vous (téléphone ou Teams), réécoutez-vous, puis recommencez sans lire. Visez les nombres clés par cœur : 73 cas évités sur 1 000, 10 420 $ par QALY, 93 %, 5 250 $.

> **Why it matters at work:** many Montreal and Quebec City roles at INESSS, in pharma market access and in consulting require French at work, and federal positions in Ottawa–Gatineau often require bilingualism. Being able to present a model and write a summary in correct French, with the right number formats, separates candidates who studied French from those who can work in it.
>
> **Where you'll meet this:** INESSS *avis* and their *extraits*; the OQLF's *Banque de dépannage linguistique* (Vitrine linguistique); the Translation Bureau's *TERMIUM Plus*; job interviews conducted partly in French.

---

## 96.8 Vérification en Python, sauvegarde (30 min)

```python
"""Journée en français, vérification en Python : ouvrir la version Word du sommaire, relire ses nombres écrits
à la française et les comparer aux fichiers de résultats."""
import re
import zipfile

import pandas as pd

xml = zipfile.ZipFile("reports/sommaire_fr.docx").read("word/document.xml").decode("utf-8")
paras = ["".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", p)) for p in re.findall(r"<w:p[ >].*?</w:p>", xml)]
sommaire = next(p for p in paras if p.startswith("Ajouté à un inhibiteur"))


def fr(s):
    return float(re.sub(r"[\s  $%]", "", s).replace(",", "."))


nombres = [fr(m) for m in re.findall(r"\d[\d ,]* [$%]", sommaire)]
r = pd.read_csv("results/results.csv")
icer = r.icer[r.option == "Renavex + SGLT2 inhibitor (generic)"].item()
print(f"nombres lus dans le .docx : {len(nombres)}; premier (RCUI) {nombres[0]:,.0f} contre {icer:,.0f} dans results.csv")
print("aucun nombre au format anglais (ex. 10,420 ou $5,254) :", not re.search(r"\$\d|\d,\d{3}\b", sommaire))
```

```text
nombres lus dans le .docx : 9; premier (RCUI) 10,420 contre 10,420 dans results.csv
aucun nombre au format anglais (ex. 10,420 ou $5,254) : True
```

```text
python -m pytest -q
git add reports/sommaire_fr.qmd day96 docs/m8_pitch_fr.md
git commit -m "Jour 96 : sommaire en français, règles de l'OQLF, présentation orale"
```

### Day 96 checklist

- [ ] I use the French terms of economic evaluation as INESSS uses them
- [ ] I write numbers, dollars and percentages by the OQLF rules, from code rather than by hand
- [ ] I render a French summary from the pipeline with Quarto, with French cross-references
- [ ] I draft a section of an INESSS-style avis from the results
- [ ] I present the model orally in French in two minutes

## Bloc français (30 min)

**Thème : pratique orale.**

Lisez votre présentation de deux minutes à voix haute, chronométrez-vous, puis répondez sans notes aux trois questions d'un membre du comité.

| Français | English |
|---|---|
| la présentation orale | oral presentation |
| chronométrer | to time |
| le débit | speaking rate |
| la question de suivi | follow-up question |
| reformuler | to rephrase |
| je n'ai pas cette donnée sous la main | I don't have that figure to hand |
| si je comprends bien votre question | if I understand your question |
| c'est une bonne question | that's a good question |
| l'hypothèse la plus influente | the most influential assumption |
| l'analyse de scénarios | scenario analysis |
| nous pourrions vérifier | we could check |
| en résumé | in summary |

**Exercices**

1. Answer in French: « Pourquoi ne pas comparer Renavex au placebo, comme le fabricant? »
2. Answer in French: « Quel paramètre influence le plus le résultat? »
3. Answer in French: « Que se passe-t-il si le prix baisse de 20 %? »

<details><summary>Réponses</summary>

1. *Parce que la plupart des patients prennent déjà un inhibiteur du SGLT2. La bonne question est donc ce que Renavex ajoute à ce traitement, et non ce qu'il apporte par rapport à l'absence de traitement.*
2. *L'effet de Renavex sur l'insuffisance rénale terminale. Selon l'intervalle de confiance du rapport des risques, le bénéfice net varie d'environ −8 600 $ à 76 500 $ par patient.*
3. *Ajouté à l'inhibiteur, Renavex devient encore plus efficient. Utilisé à sa place, il deviendrait juste efficient au seuil de 50 000 $ par QALY, puisqu'il faut une baisse d'environ 19 %.*

</details>

---

# DAY 97 — Policy Writing: Briefing Notes and Memos

In government, decisions are made on paper. A deputy minister reads dozens of briefing notes a week, often in the minutes between meetings, and the note that gets the right decision is the one that states the question, the options and a recommendation on two pages. Today you write the Renavex funding note for an Assistant Deputy Minister in the standard format, a meeting note for the Deputy Minister, and a Question Period note for the Minister. You also write a checker that catches what a director's office sends back: missing sections, length, jargon and acronyms.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 97.1 How briefing notes work |
| 0:30 – 1:15 | 97.2 The note for decision |
| 1:15 – 1:30 | Break |
| 1:30 – 2:00 | 97.3 Checking a note |
| 2:00 – 2:20 | 97.4 The analyst's first draft |
| 2:20 – 2:35 | Break |
| 2:35 – 3:15 | 97.5 A meeting note |
| 3:15 – 3:35 | 97.6 Truth check |
| 3:35 – 4:20 | 97.7 Mini-project: a Question Period note |
| 4:20 – 5:00 | 97.8 Python check, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 97.1 How briefing notes work (30 min)

Briefing notes are the main written tool of the Government of Canada and the provinces. They go up the chain (analyst, manager, director, director general or ADM, deputy minister, minister), and each level may edit them. The titles of notes received by ministers and deputy heads are published proactively under the *Access to Information Act*.

There are three common types:

- **for decision**, which asks the reader to choose and ends with a recommendation and a signature line;
- **for information**, which keeps the reader up to date and has no recommendation;
- **meeting or event notes**, which prepare the reader for a conversation and include key messages.

Formats vary by department, but the sections are much the same. Practical guides such as Fonberg's for the Defence and Security Foresight Group (2020) and Queen's University's GovTalk series describe the usual ones: purpose, background, current status, considerations, options and recommendation. Three rules matter most:

1. **The purpose comes first.** It says what decision is needed, in one or two lines.
2. **Options are real.** If there are none, say so.
3. **The recommendation belongs to the signer, not the writer.** A director recommends to an ADM.

---

## 97.2 The note for decision (45 min)

The note is a template filled from the pipeline's results and earlier outputs, so that every number traces to a file. Ontario's budget impact is the Day 58 analysis; the substitution price is from Day 90.

```markdown
# BRIEFING NOTE FOR DECISION

**To:** Assistant Deputy Minister, Drug Programs (course scenario)
**From:** Director, Drug Program Policy (course scenario)
**Subject:** Public funding of Renavex for chronic kidney disease in type 2 diabetes
**Date:** {date}

## PURPOSE

To seek your decision on whether, and on what terms, the Ontario Drug Benefit (ODB) program should fund Renavex.

## BACKGROUND

- Chronic kidney disease (CKD) is common in people with type 2 diabetes. Some of them progress to kidney failure and need dialysis, which costs the health system about {dialysis} a year per patient.
- Renavex is a new drug that slows CKD. Its list price is {price} a year. Most patients already take a generic sodium-glucose cotransporter-2 (SGLT2) inhibitor, which costs about $450 a year.
- About {eligible} people in the ODB program could be eligible.
- In this course scenario, Canada's Drug Agency (CDA-AMC) has recommended funding Renavex with conditions, and the pan-Canadian Pharmaceutical Alliance is negotiating its price.

## CURRENT STATUS

- The manufacturer reports a cost of $11,032 per quality-adjusted life-year (QALY) gained, compared with no treatment. That is not the comparison that matters, because most patients already take an SGLT2 inhibitor.
- Our analysis compares Renavex with current care. Added to an SGLT2 inhibitor, Renavex costs {icer} per QALY gained.

## CONSIDERATIONS

- **Health benefit.** Out of 1,000 patients treated for 10 years, adding Renavex would prevent about {kf_avoided} cases of kidney failure and {deaths_avoided} deaths.
- **Value for money.** At $50,000 per QALY, a value often used in Canada, Renavex as an add-on is {phrase} to be good value ({p50} of simulations). It stays good value up to a price of about {threshold} a year.
- **Used instead of an SGLT2 inhibitor,** Renavex would be good value only if its price fell by about 19%, to {sub_price}.
- **Budget.** Over three years, funding Renavex would cost the ODB program about {bi_list} million at the list price. Year by year, that is {bi_y1}, {bi_y2} and {bi_y3} million. At {sub_price}, the cost would be {bi_sub} million.
- **Equity.** People with lower incomes are more likely to have CKD. In our analysis, 45% of the net health gain goes to the two lowest income groups.
- **Uncertainty.** The evidence comes mainly from one trial. The true benefit may be larger or smaller.

## OPTIONS

1. **Fund Renavex as an add-on to an SGLT2 inhibitor, or alone when an SGLT2 inhibitor is not suitable.** Cost: at most about {bi_list} million over three years at the list price (the budget impact analysis did not separate the uses). Good value for these patients.
2. **Fund Renavex for all patients, including in place of an SGLT2 inhibitor,** only if the price falls to {sub_price} or less. Cost: about {bi_sub} million over three years.
3. **Do not fund Renavex.** No new cost, but patients would lose a treatment that prevents kidney failure and is good value as an add-on.

## RECOMMENDATION

It is recommended that you approve Option 1. Funding would be limited to add-on use and to patients who cannot take an SGLT2 inhibitor, with a review in three years.

## NEXT STEPS

- If you approve, staff will draft the funding criteria and inform the price negotiation.
- Staff will report back on use and spending after the first year.

**Decision:** Approved / Not approved ____________

*Course exercise: Renavex, the scenario and all numbers are invented.*
```

```r
# Day 97: the briefing note for decision, filled from the pipeline's results and earlier days' outputs, then
# rendered to Word (the format the note travels in). Writes docs/m8_briefing_note.md and .docx.
source("r/communicate.R")
r <- read.csv("results/results.csv"); th <- read.csv("results/thresholds.csv"); cc <- read.csv("results/ceac.csv")
nf <- read.csv("docs/m8_natural_frequencies.csv"); n10 <- nf[nf$years == 10, ]
bia <- read.csv("docs/m5_bia_results.csv"); on <- bia[bia$province == "ON", ]
sub_price <- read.csv("capstone/m7_output/threshold_prices.csv")$threshold_price[2]
usd <- function(x, r = 0) paste0("$", format(round(x, r), big.mark = ",", nsmall = max(0, r), scientific = FALSE, trim = TRUE))
mill <- function(x) paste0("$", formatC(x / 1e6, format = "f", digits = 1))
p50 <- cc$probability[cc$k == 50000 & cc$option == COMBO]
values <- list(date = "November 29, 2026", dialysis = "$60,000", price = usd(LIST_PRICE),
               eligible = format(round(on$eligible[on$year == 1], -3), big.mark = ","), icer = usd(r$icer[r$option == COMBO]),
               kf_avoided = round(n10$kidney_failure[n10$option == SGLT2] - n10$kidney_failure[n10$option == COMBO]),
               deaths_avoided = round(n10$deaths[n10$option == SGLT2] - n10$deaths[n10$option == COMBO]),
               phrase = likelihood_phrase(p50), p50 = paste0(round(100 * p50), "%"), threshold = usd(th$price[th$wtp == 50000], -1),
               sub_price = usd(sub_price, -1), bi_list = mill(sum(on$budget_impact)), bi_y1 = mill(on$budget_impact[1]),
               bi_y2 = mill(on$budget_impact[2]), bi_y3 = mill(on$budget_impact[3]), bi_sub = mill(sum(on$budget_impact) * sub_price / LIST_PRICE))
md <- paste(readLines("reports/briefing_note_template.md"), collapse = "\n")
for (n in names(values)) md <- gsub(paste0("{", n, "}"), values[[n]], md, fixed = TRUE)
stopifnot(!grepl("\\{[a-z_0-9]+\\}", md))                                  # every placeholder filled
writeLines(md, "docs/m8_briefing_note.md")
quarto::quarto_render("docs/m8_briefing_note.md", output_format = "docx", quiet = TRUE)
cat("docs/m8_briefing_note.md and .docx written\n")
cat(sprintf("  %-15s %s\n", names(values), unlist(values)), sep = "")
```

```text
docs/m8_briefing_note.md and .docx written
  date            November 29, 2026
  dialysis        $60,000
  price           $2,400
  eligible        168,000
  icer            $10,420
  kf_avoided      73
  deaths_avoided  53
  phrase          very likely
  p50             93%
  threshold       $5,250
  sub_price       $1,940
  bi_list         $89.7
  bi_y1           $7.8
  bi_y2           $30.3
  bi_y3           $51.6
  bi_sub          $72.5
```

The filled note, `docs/m8_briefing_note.md`, is also rendered to Word, the format notes travel in:

```markdown
# BRIEFING NOTE FOR DECISION

**To:** Assistant Deputy Minister, Drug Programs (course scenario)
**From:** Director, Drug Program Policy (course scenario)
**Subject:** Public funding of Renavex for chronic kidney disease in type 2 diabetes
**Date:** November 29, 2026

## PURPOSE

To seek your decision on whether, and on what terms, the Ontario Drug Benefit (ODB) program should fund Renavex.

## BACKGROUND

- Chronic kidney disease (CKD) is common in people with type 2 diabetes. Some of them progress to kidney failure and need dialysis, which costs the health system about $60,000 a year per patient.
- Renavex is a new drug that slows CKD. Its list price is $2,400 a year. Most patients already take a generic sodium-glucose cotransporter-2 (SGLT2) inhibitor, which costs about $450 a year.
- About 168,000 people in the ODB program could be eligible.
- In this course scenario, Canada's Drug Agency (CDA-AMC) has recommended funding Renavex with conditions, and the pan-Canadian Pharmaceutical Alliance is negotiating its price.

## CURRENT STATUS

- The manufacturer reports a cost of $11,032 per quality-adjusted life-year (QALY) gained, compared with no treatment. That is not the comparison that matters, because most patients already take an SGLT2 inhibitor.
- Our analysis compares Renavex with current care. Added to an SGLT2 inhibitor, Renavex costs $10,420 per QALY gained.

## CONSIDERATIONS

- **Health benefit.** Out of 1,000 patients treated for 10 years, adding Renavex would prevent about 73 cases of kidney failure and 53 deaths.
- **Value for money.** At $50,000 per QALY, a value often used in Canada, Renavex as an add-on is very likely to be good value (93% of simulations). It stays good value up to a price of about $5,250 a year.
- **Used instead of an SGLT2 inhibitor,** Renavex would be good value only if its price fell by about 19%, to $1,940.
- **Budget.** Over three years, funding Renavex would cost the ODB program about $89.7 million at the list price. Year by year, that is $7.8, $30.3 and $51.6 million. At $1,940, the cost would be $72.5 million.
- **Equity.** People with lower incomes are more likely to have CKD. In our analysis, 45% of the net health gain goes to the two lowest income groups.
- **Uncertainty.** The evidence comes mainly from one trial. The true benefit may be larger or smaller.

## OPTIONS

1. **Fund Renavex as an add-on to an SGLT2 inhibitor, or alone when an SGLT2 inhibitor is not suitable.** Cost: at most about $89.7 million over three years at the list price (the budget impact analysis did not separate the uses). Good value for these patients.
2. **Fund Renavex for all patients, including in place of an SGLT2 inhibitor,** only if the price falls to $1,940 or less. Cost: about $72.5 million over three years.
3. **Do not fund Renavex.** No new cost, but patients would lose a treatment that prevents kidney failure and is good value as an add-on.

## RECOMMENDATION

It is recommended that you approve Option 1. Funding would be limited to add-on use and to patients who cannot take an SGLT2 inhibitor, with a review in three years.

## NEXT STEPS

- If you approve, staff will draft the funding criteria and inform the price negotiation.
- Staff will report back on use and spending after the first year.

**Decision:** Approved / Not approved ____________

*Course exercise: Renavex, the scenario and all numbers are invented.*
```

Notice what is not in it: no model structure, no hazard ratios, no probabilistic method. The ADM needs to know that the analysis was done properly, which the note conveys by stating who reviewed what. The technical report (Day 93) is the appendix if anyone asks.

---

## 97.3 Checking a note (30 min)

```r
# Day 97: documents with required sections ---------------------------------------------------------------
sections_of <- function(md) sub("^#+\\s*", "", grep("^#{2,3} ", strsplit(md, "\n")[[1]], value = TRUE))
check_document <- function(md, required, max_words, max_grade = Inf, allow = character(0)) {
  body <- paste(grep("^(#|\\||>|\\*\\*[A-Za-z]+:\\*\\*)", strsplit(md, "\n")[[1]], value = TRUE, invert = TRUE), collapse = " ")   # skip headings, tables, To/From lines
  r <- readability(body)
  s <- toupper(sections_of(md))
  pos <- match(toupper(required), s)
  data.frame(check = c("required sections present", "sections in the expected order", sprintf("at most %d words", max_words),
                       sprintf("reading grade at most %s", max_grade), "every acronym spelled out at first use"),
             value = c(sprintf("%d of %d", sum(!is.na(pos)), length(required)), if (anyNA(pos)) "-" else if (!is.unsorted(pos)) "yes" else "no",
                       r$words, sprintf("%.1f", r$grade), { u <- undefined_acronyms(body, allow); if (length(u)) paste(u, collapse = ", ") else "yes" }),
             pass = c(!anyNA(pos), !anyNA(pos) && !is.unsorted(pos), r$words <= max_words, r$grade <= max_grade, length(undefined_acronyms(body, allow)) == 0))
}
```

```r
# Day 97: check the briefing note the way a director's office would before it goes up: the standard sections
# in order, two pages at most (about 700 words), plain language, and no unexplained acronyms.
source("r/communicate.R")
md <- paste(readLines("docs/m8_briefing_note.md"), collapse = "\n")
req <- c("PURPOSE", "BACKGROUND", "CURRENT STATUS", "CONSIDERATIONS", "OPTIONS", "RECOMMENDATION", "NEXT STEPS")
ch <- check_document(md, req, max_words = 700, max_grade = 12)
cat(sprintf("%-42s %-14s %s\n", ch$check, ch$value, ifelse(ch$pass, "pass", "FAIL")), sep = "")
body <- paste(grep("^(#|\\||\\*\\*[A-Za-z]+:\\*\\*)", strsplit(md, "\n")[[1]], value = TRUE, invert = TRUE), collapse = " ")
s <- unlist(strsplit(gsub("\\*\\*", "", body), "(?<=[.!?])\\s+", perl = TRUE))
long <- s[lengths(strsplit(s, "\\s+")) > 25]
cat(sprintf("sentences over 25 words: %d\n", length(long)))
if (length(long)) cat(sprintf("  - %s\n", long), sep = "")
cat("acronyms used:", paste(sort(unique(regmatches(body, gregexpr("\\b[A-Z][A-Z0-9]{1,}(-[A-Z]{2,})*\\b", body))[[1]])), collapse = ", "), "\n")
```

```text
required sections present                  7 of 7         pass
sections in the expected order             yes            pass
at most 700 words                          508            pass
reading grade at most 12                   9.7            pass
every acronym spelled out at first use     yes            pass
sentences over 25 words: 0
acronyms used: CDA-AMC, CKD, ODB, QALY, SGLT2 
```

The note has 497 words, about a page and a half, at grade 9.6. Every acronym is spelled out at first use. An earlier version had a 30-word sentence listing the yearly budget figures; it was split in two. Health economics notes rarely reach grade 8, because words like "quality-adjusted" and "inhibitor" have many syllables. Grade 10 to 12 is realistic for a senior official, but sentences over 25 words are always worth splitting.

---

## 97.4 The analyst's first draft (20 min)

**Bug of the day.** Every number in this draft is correct.

```r
# Day 97 bug of the day: the analyst's first draft of the Considerations section. Every number is right; the
# Assistant Deputy Minister cannot use any of it.
source("r/communicate.R")
draft <- paste("The ICER for the combo vs SoC-SGLT2i is $10,420/QALY (det.) and $10,807 (PSA, n=1,000); P(CE) at WTP 50k is 0.926 per the CEAC,",
               "INMB $35,813 (95% CrI -9,881 to 83,556), EVPI $691 pp. NMA-based HRs were used; the MAIC and STC sensitivity analyses",
               "were not material. BIA (ODB, 3y, undiscounted) is $89.7M with the TPP at $5,254 under the reference case.")
fixed <- paste("Added to an SGLT2 inhibitor, Renavex costs $10,420 per quality-adjusted life-year (QALY) gained.",
               "At $50,000 per QALY, it is very likely to be good value (93% of simulations).",
               "It would cost the Ontario Drug Benefit program about $89.7 million over three years.",
               "It stays good value up to a price of about $5,250 a year.")
for (v in list(list("draft", draft), list("rewritten", fixed))) {
  r <- readability(v[[2]]); u <- undefined_acronyms(v[[2]])
  cat(sprintf("%-9s %3d words, %4.1f words per sentence, grade %4.1f; acronyms not spelled out: %s\n", v[[1]], r$words,
              r$words_per_sentence, r$grade, if (length(u)) paste(u, collapse = ", ") else "none"))
}
```

```text
draft      64 words, 21.3 words per sentence, grade 11.7; acronyms not spelled out: ICER, QALY, PSA, WTP, CEAC, INMB, EVPI, NMA, HR, MAIC, STC, BIA, ODB, TPP
rewritten  55 words, 13.8 words per sentence, grade  9.5; acronyms not spelled out: SGLT2
```

The draft uses 14 acronyms the reader would have to look up, or more likely skip. "P(CE) at WTP 50k is 0.926 per the CEAC" is a sentence for the model's reviewers, not for the person deciding. The rewrite keeps four numbers and says what they mean.

---

## 97.5 A meeting note (40 min)

**Try it (40 min).** The Deputy Minister meets the manufacturer next week. Write a one-page meeting note "for information": purpose, background, three key messages, participants. Keep anything that would weaken the province's negotiating position out of the key messages.

<details><summary>Solution</summary>

```r
# Day 97 exercise: the Deputy Minister meets the manufacturer next week. Write a meeting note "for
# information": purpose, background, key messages (three, short), participants - one page, about 300 words.
source("r/communicate.R")
r <- read.csv("results/results.csv"); th <- read.csv("results/thresholds.csv")
sub_price <- read.csv("capstone/m7_output/threshold_prices.csv")$threshold_price[2]
md <- c("# MEETING NOTE (FOR INFORMATION)", "",
        "**Meeting:** Deputy Minister with the manufacturer of Renavex (course scenario), December 4, 2026", "",
        "## PURPOSE", "", "To prepare you for your meeting with the company that makes Renavex. Renavex is a new drug for kidney disease in people with type 2 diabetes.", "",
        "## BACKGROUND", "",
        "- The company wants the province to pay for Renavex. The provinces negotiate its price together.",
        sprintf("- Most patients already take a cheap drug called an SGLT2 inhibitor. Our analysis finds Renavex good value when added to it, at %s per year of healthy life gained.",
                paste0("$", format(round(r$icer[r$option == COMBO]), big.mark = ","))),
        sprintf("- Used instead of that drug, Renavex would be good value only at about $%s a year. That is 19%% below its list price.", format(round(sub_price, -1), big.mark = ",")), "",
        "## KEY MESSAGES", "",
        "1. We recognize that Renavex can prevent kidney failure for some patients.",
        "2. The province wants to pay a price that matches what a drug is worth to patients.",
        "3. We encourage the company to reach a price agreement with the provinces.", "",
        "## PARTICIPANTS", "", "- Company: Vice-President, Market Access; Director, Health Economics (course scenario)",
        "- Ministry: Deputy Minister; Assistant Deputy Minister, Drug Programs", "",
        "*Do not discuss the price the province would accept: the negotiation is confidential.*")
md <- paste(md, collapse = "\n")
writeLines(md, "docs/m8_meeting_note.md")
ch <- check_document(md, c("PURPOSE", "BACKGROUND", "KEY MESSAGES", "PARTICIPANTS"), max_words = 300, max_grade = 12,
                     allow = "SGLT2")   # explained in words ("a cheap drug called an SGLT2 inhibitor"), not in brackets
cat(sprintf("%-42s %-10s %s\n", ch$check, ch$value, ifelse(ch$pass, "pass", "FAIL")), sep = "")
km <- regmatches(md, gregexpr("(?m)^[0-9]\\. .*$", md, perl = TRUE))[[1]]
cat(sprintf("key message %d: %2d words\n", seq_along(km), lengths(strsplit(km, "\\s+")) - 1), sep = "")
```

```text
required sections present                  4 of 4     pass
sections in the expected order             yes        pass
at most 300 words                          170        pass
reading grade at most 12                   9.5        pass
every acronym spelled out at first use     yes        pass
key message 1: 11 words
key message 2: 16 words
key message 3: 12 words
```

Key messages are what the Deputy Minister can say aloud, so they are short and contain no confidential numbers. The note's background does tell the Deputy Minister the value-based price ($1,940 for substitution). The last line explains why that price must not be said in the meeting. The first draft of this note scored grade 14; replacing "sodium-glucose cotransporter-2 (SGLT2) inhibitor" with "a cheap drug called an SGLT2 inhibitor" did most of the work.

</details>

---

## 97.6 Truth check (20 min)

```r
# Day 97 truth check: the briefing note's factual claims against the generator's truth.
source("r/communicate.R")
P <- read_params(); ti <- true_inputs(trial_load())
T <- P; T$p <- ti$p; T$u <- ti$u; T$k <- ti$k
nf <- natural_frequencies(T, 10); est <- read.csv("docs/m8_natural_frequencies.csv"); est <- est[est$years == 10, ]
t <- cohort_model(ti$p, P$cells, P$options, ti$u, ti$k)
d <- function(x, col) round(x[[col]][x$option == SGLT2] - x[[col]][x$option == COMBO])
claims <- data.frame(
  claim = c("kidney failures prevented per 1,000 in 10 years", "deaths prevented per 1,000 in 10 years", "cost per QALY gained (add-on)",
            "good value at $50,000 per QALY (add-on)", "price at which the add-on stops being good value"),
  note = c(d(est, "kidney_failure"), d(est, "deaths"), "$10,420", "yes (very likely)", "$5,250"),
  truth = c(d(nf, "kidney_failure"), d(nf, "deaths"), paste0("$", format(round(decision(t)[["icer"]]), big.mark = ",")),
            if (t$option[which.max(50000 * t$qaly - t$cost)] == COMBO) "yes" else "no",
            paste0("$", format(round(threshold_price(t, LIST_PRICE, 50000), -1), big.mark = ","))))
cat(sprintf("%-50s %-20s %s\n", claims$claim, claims$note, claims$truth), sep = "")
cat("the note's recommendation (fund the add-on) is the same with the true values; its numbers understate the benefit.\n")
```

```text
kidney failures prevented per 1,000 in 10 years    73                   89
deaths prevented per 1,000 in 10 years             53                   57
cost per QALY gained (add-on)                      $10,420              $8,186
good value at $50,000 per QALY (add-on)            yes (very likely)    yes
price at which the add-on stops being good value   $5,250               $5,640
the note's recommendation (fund the add-on) is the same with the true values; its numbers understate the benefit.
```

The recommendation survives the truth; every number in the note is conservative. That is the right direction to be wrong in for a decision note, but the note should not claim more precision than it has. "About 73" and "very likely" are honest; "73.4" would not be.

---

## 97.7 Mini-project: a Question Period note (45 min)

If the opposition asks about Renavex in the legislature, the Minister answers from a Question Period (QP) note. It has three key messages that can be read aloud in under 30 seconds, a line "if pressed", and a few supporting facts. Nothing in it can be confidential or contradict what the province will later decide.

```r
# Day 97 mini-project: a Question Period note - what the Minister says if asked about Renavex in the
# legislature. Three key messages of 25 words or fewer, a few supporting facts, nothing confidential.
# Writes docs/m8_qp_note.md.
source("r/communicate.R")
bia <- read.csv("docs/m5_bia_results.csv")
nf <- read.csv("docs/m8_natural_frequencies.csv"); n10 <- nf[nf$years == 10, ]
km <- c("Our government wants patients with kidney disease to have access to effective new treatments.",
        "Renavex has been reviewed by Canada's national drug agency, and we are working with other provinces to get a fair price.",
        "We will make a decision as soon as negotiations are complete, so that patients can benefit as early as possible.")
facts <- c(sprintf("About %s Ontarians with type 2 diabetes and kidney disease are covered by the Ontario Drug Benefit program.",
                   format(round(bia$eligible[bia$province == "ON" & bia$year == 1], -4), big.mark = ",")),
           sprintf("In the analysis, adding Renavex to current treatment prevents about %d cases of kidney failure for every 1,000 patients over 10 years.",
                   round(n10$kidney_failure[n10$option == SGLT2] - n10$kidney_failure[n10$option == COMBO])),
           "Price negotiations are confidential.")
md <- c("# QUESTION PERIOD NOTE: Renavex (course scenario)", "", "## KEY MESSAGES", "", paste0("- ", km), "", "## IF PRESSED", "",
        "- Funding decisions follow the advice of experts and a fair price agreement for taxpayers.", "", "## SUPPORTING FACTS", "", paste0("- ", facts), "",
        "*Course exercise: invented scenario and numbers.*")
writeLines(md, "docs/m8_qp_note.md")
n <- lengths(strsplit(km, "\\s+"))
cat(sprintf("key message %d: %2d words %s\n", seq_along(km), n, ifelse(n <= 25, "", "(too long)")), sep = "")
r <- readability(paste(km, collapse = " "))
cat(sprintf("key messages: reading grade %.1f; whole note %d words\n", r$grade, readability(paste(md[!grepl("^#", md)], collapse = " "))$words))
```

```markdown
# QUESTION PERIOD NOTE: Renavex (course scenario)

## KEY MESSAGES

- Our government wants patients with kidney disease to have access to effective new treatments.
- Renavex has been reviewed by Canada's national drug agency, and we are working with other provinces to get a fair price.
- We will make a decision as soon as negotiations are complete, so that patients can benefit as early as possible.

## IF PRESSED

- Funding decisions follow the advice of experts and a fair price agreement for taxpayers.

## SUPPORTING FACTS

- About 170,000 Ontarians with type 2 diabetes and kidney disease are covered by the Ontario Drug Benefit program.
- In the analysis, adding Renavex to current treatment prevents about 73 cases of kidney failure for every 1,000 patients over 10 years.
- Price negotiations are confidential.

*Course exercise: invented scenario and numbers.*
```

```text
key message 1: 14 words 
key message 2: 21 words 
key message 3: 20 words 
key messages: reading grade 10.7; whole note 126 words
```

> **Why it matters at work:** policy analysts in Health Canada, the Public Health Agency of Canada, CDA-AMC, provincial ministries and Ontario Health write briefing notes every week. The analysis behind them is often a health economic evaluation. An analyst who can turn a model into a two-page note with real options and a defensible recommendation is rare and valued. Writing tests in federal and provincial hiring processes are often a briefing note.
>
> **Where you'll meet this:** departmental briefing note templates; Fonberg, *Practical Guide to Writing Briefing Notes in the Government of Canada* (2020); Queen's University GovTalk; the Canada School of Public Service writing courses; Open Government's published briefing note titles.

---

## 97.8 Python check, save your work (40 min)

```python
"""Day 97 check in Python: the briefing note's sections, length and acronyms, counted independently."""
import re

md = open("docs/m8_briefing_note.md").read()
sections = re.findall(r"^## (.+)$", md, re.M)
print("sections:", " > ".join(sections))
body = " ".join(line for line in md.splitlines() if not line.startswith(("#", "|")) and not re.match(r"\*\*\w+:\*\*", line))
words = re.findall(r"[A-Za-z0-9$][A-Za-z0-9$,.%'-]*", body)
print(f"words: {len(words)} (two pages is about 700)")
acronyms = sorted(set(re.findall(r"\b[A-Z][A-Z0-9]{1,}(?:-[A-Z]{2,})*\b", body)))
undefined = [a for a in acronyms if not re.search(r"\(" + re.escape(a) + r"\)", body[: re.search(r"\b" + re.escape(a) + r"\b", body).end() + 1])]
print("acronyms:", ", ".join(acronyms), "| not spelled out at first use:", ", ".join(undefined) or "none")
```

```text
sections: PURPOSE > BACKGROUND > CURRENT STATUS > CONSIDERATIONS > OPTIONS > RECOMMENDATION > NEXT STEPS
words: 494 (two pages is about 700)
acronyms: CDA-AMC, CKD, ODB, QALY, SGLT2 | not spelled out at first use: none
```

```text
python -m pytest -q
git add reports/briefing_note_template.md day97 docs/m8_briefing_note.* docs/m8_meeting_note.md docs/m8_qp_note.md
git commit -m "Day 97: briefing note for decision, meeting note and QP note, with a document checker"
```

### Day 97 checklist

- [ ] I write a briefing note for decision with purpose, background, current status, considerations, real options and a recommendation
- [ ] I fill a note from the results so that every number traces to a file
- [ ] I check a note for structure, length, reading level and undefined acronyms
- [ ] I write key messages that can be said aloud and protect a negotiation
- [ ] I write a Question Period note with key messages, an "if pressed" line and supporting facts

## Bloc français (30 min)

**Thème : la note d'information.**

> Objet : obtenir votre décision sur le remboursement de Renavex. Nous recommandons de rembourser Renavex en ajout à un inhibiteur du SGLT2, ou seul lorsque celui-ci ne convient pas, et de revoir cette décision dans trois ans. Le coût pour le régime public serait d'environ 90 millions de dollars sur trois ans.

| Français | English |
|---|---|
| la note d'information, la note de breffage | briefing note |
| pour décision | for decision |
| pour information | for information |
| l'objet | purpose (subject) |
| le contexte | background |
| la situation actuelle | current status |
| les considérations | considerations |
| les options | options |
| la recommandation | recommendation |
| les prochaines étapes | next steps |
| le sous-ministre adjoint | assistant deputy minister |
| les messages clés | key messages |

**Exercices**

1. Translate: "It is recommended that you approve Option 1."
2. Translate: « Cette note vise à obtenir votre décision sur le remboursement de Renavex. »
3. Write the three key messages of the Question Period note in French.

<details><summary>Réponses</summary>

1. *Il est recommandé que vous approuviez l'option 1.*
2. "This note seeks your decision on the public funding of Renavex."
3. Example: *Notre gouvernement veut que les patients atteints d'une maladie rénale aient accès à de nouveaux traitements efficaces. Renavex a été évalué par l'agence canadienne des médicaments, et nous travaillons avec les autres provinces pour obtenir un juste prix. Nous prendrons une décision dès la fin des négociations, afin que les patients en profitent le plus tôt possible.*

</details>

---

# DAY 98 — Consulting Deliverables: Storyline, Slides, Proposal and Effort

HEOR consultancies sell analysis by the project. A good analyst there does three things besides the analysis. They tell a story a client can retell to their own executives. They put it on slides whose titles carry the message. And they help estimate and price the next project so that it is neither lost to a cheaper bid nor delivered at a loss. Today you build the Renavex findings deck from one Quarto source, estimate a new project with three-point estimates and simulation, and write the proposal.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 98.1 Answer first: the storyline |
| 0:30 – 1:15 | 98.2 The deck |
| 1:15 – 1:30 | Break |
| 1:30 – 2:10 | 98.3 Estimating effort |
| 2:10 – 2:30 | 98.4 The sum of the most likely values |
| 2:30 – 2:45 | Break |
| 2:45 – 3:15 | 98.5 Fitting the budget |
| 3:15 – 3:40 | 98.6 Truth check |
| 3:40 – 4:30 | 98.7 Mini-project: the proposal |
| 4:30 – 5:00 | 98.8 Python check, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 98.1 Answer first: the storyline (30 min)

Barbara Minto's *Pyramid Principle*, developed while she was at McKinsey, is taught in most consultancies. Its rule is to start with the answer and then group the supporting arguments beneath it. Academic writing does the opposite: methods, results, then conclusions. The opening often follows *situation, complication, question, answer* (SCQA):

| | Renavex |
|---|---|
| Situation | Most patients with CKD and type 2 diabetes already take a cheap SGLT2 inhibitor. |
| Complication | Renavex costs $2,400 a year and the plans must decide whether to add it. |
| Question | Should the plans fund Renavex, for whom, and at what price? |
| Answer | Fund it as an add-on, at a price at or below its value, with a review in three years. |

The slides then carry the answer's supporting points, one per slide. Each slide title is an **action title**: a full sentence that states the slide's message. Someone who reads only the titles should get the whole story. A **topic title** ("Results", "Budget impact") makes the reader work out the message.

---

## 98.2 The deck (45 min)

One Quarto source renders an HTML presentation (revealjs) and a PowerPoint file. Clients usually want PowerPoint, so they can paste slides into their own decks. Titles, numbers and charts all come from the pipeline's results.

````markdown
---
title: "Renavex: value, price and budget"
subtitle: "Findings for the drug plans (course exercise: invented data)"
format:
  revealjs:
    embed-resources: true
    slide-number: true
  pptx: default
execute:
  echo: false
  warning: false
---

```{r}
#| label: setup
library(targets)
source("r/communicate.R")
r <- tar_read(results); th <- tar_read(thresholds); cc <- tar_read(ceac_table); ev <- tar_read(evpi_table)
nf <- read.csv("docs/m8_natural_frequencies.csv"); n10 <- nf[nf$years == 10, ]
bia <- read.csv("docs/m5_bia_results.csv")
sub_price <- read.csv("capstone/m7_output/threshold_prices.csv")$threshold_price[2]
usd <- function(x, d = 0) paste0("\\$", format(round(x, d), big.mark = ",", trim = TRUE, scientific = FALSE))
avoided <- round((n10$kidney_failure[n10$option == SGLT2] - n10$kidney_failure[n10$option == COMBO]) / 10)
p50 <- cc$probability[cc$k == 50000 & cc$option == COMBO]
pop_evpi <- ev$per_person[ev$wtp == 50000] * population_factor()   # Day 77: prevalent and new patients over 10 years, discounted
```

## Adding Renavex to an SGLT2 inhibitor prevents `r avoided` kidney failures per 100 patients over 10 years

```{r}
#| fig-width: 8
#| fig-height: 4
y <- n10$kidney_failure / 10
par(mar = c(4, 12, 1, 4))
b <- barplot(rev(y), horiz = TRUE, names.arg = rev(c("SGLT2 inhibitor alone", "Renavex added")), las = 1, col = c("#f76b15", "grey70"),
             border = NA, xlim = c(0, 45), xlab = "Kidney failure by year 10, per 100 patients")
text(rev(y), b, round(rev(y)), pos = 4)
```

## At `r usd(r$icer[r$option == COMBO])` per QALY, the add-on is `r likelihood_phrase(p50)` to be good value at \$50,000

```{r}
#| fig-width: 8
#| fig-height: 4
a <- cc[cc$option %in% c(COMBO, SGLT2), ]
par(mar = c(4, 4.5, 1, 1))
plot(NA, xlim = c(0, 150), ylim = c(0, 1), xlab = "Willingness to pay ($ thousand per QALY)", ylab = "Probability best")
lines(a$k[a$option == COMBO] / 1000, a$probability[a$option == COMBO], col = "#f76b15", lwd = 3)
lines(a$k[a$option == SGLT2] / 1000, a$probability[a$option == SGLT2], col = "grey50", lwd = 3)
abline(v = 50, lty = 2); legend("right", c("Renavex added", "SGLT2 inhibitor alone"), col = c("#f76b15", "grey50"), lwd = 3, bty = "n")
```

## Used instead of an SGLT2 inhibitor, Renavex would need a 19% price cut to be good value

- As an add-on, Renavex is good value up to `r usd(th$price[th$wtp == 50000], -1)` a year, more than twice its list price of \$2,400.
- In place of an SGLT2 inhibitor, it is good value only up to `r usd(sub_price, -1)` a year.
- Funding criteria should limit use to add-on therapy and to patients who cannot take an SGLT2 inhibitor.

## Ontario and Quebec would spend about `r usd(sum(bia$budget_impact) / 1e6)` million over three years

```{r}
#| fig-width: 8
#| fig-height: 4
m <- matrix(bia$budget_impact / 1e6, nrow = 2, byrow = TRUE, dimnames = list(c("Ontario", "Quebec"), paste("Year", 1:3)))
par(mar = c(3, 4.5, 1, 1))
b <- barplot(m, col = c("#f76b15", "#22b8cf"), border = NA, ylab = "$ million", ylim = c(0, 95), legend.text = TRUE, args.legend = list(x = "topleft", bty = "n"))
text(b, colSums(m), sprintf("$%.0f M", colSums(m)), pos = 3)
```

## The decision rests on one main trial, and better evidence would be worth up to `r usd(pop_evpi / 1e6)` million

- The result depends most on Renavex's effect on kidney failure.
- A larger trial could change the decision in about 7% of plausible scenarios.
- A price review after three years would protect the plans if new evidence disagrees.

## We recommend funding Renavex as an add-on, with a price review in three years

1. Fund Renavex as an add-on to an SGLT2 inhibitor, and alone when an SGLT2 inhibitor is not suitable.
2. Seek a price at or below the value-based threshold through the pan-Canadian negotiation.
3. Review use, spending and new evidence after three years.
````

```r
# Day 98: the findings as a slide deck, rendered from one source to an HTML presentation (revealjs) and to
# PowerPoint, with every slide title stating its message. LibreOffice turns the .pptx into a picture.
source("r/communicate.R")
quarto::quarto_render("reports/renavex_deck.qmd", quiet = TRUE)
quarto::quarto_render("reports/renavex_deck.qmd", output_format = "pptx", quiet = TRUE)
cat("files:", paste(list.files("reports", "^renavex_deck\\.(html|pptx)$"), collapse = ", "), "\n")
cat("slides in the PowerPoint file:", sum(grepl("^ppt/slides/slide[0-9]+\\.xml$", unzip("reports/renavex_deck.pptx", list = TRUE)$Name)), "\n")
q <- readLines("reports/renavex_deck.qmd")
titles <- sub("^## ", "", grep("^## ", q, value = TRUE))
h <- paste(readLines("reports/renavex_deck.html", warn = FALSE), collapse = " ")
shown <- gsub("\\s+", " ", gsub("<[^>]+>", "", regmatches(h, gregexpr("<h2[^>]*>.*?</h2>", h, perl = TRUE))[[1]]))
shown <- gsub("&#36;|\\\\\\$", "$", shown)
cat("\nslide titles as rendered (the storyline):\n")
cat(sprintf("  %d. %s\n", seq_along(shown), shown), sep = "")
cat(sprintf("\naction titles: %d of %d\n", sum(sapply(shown, action_title)), length(shown)))
tmp <- tempfile(); dir.create(tmp)
system2("soffice", c("--headless", "--convert-to", "pdf", "--outdir", tmp, "reports/renavex_deck.pptx"), stdout = FALSE, stderr = FALSE)
system2("pdftoppm", c("-png", "-r", "45", "-f", "2", "-l", "5", file.path(tmp, "renavex_deck.pdf"), file.path(tmp, "s")), stderr = FALSE)
pg <- lapply(sort(list.files(tmp, "^s-.*png$", full.names = TRUE)), png::readPNG)
w <- ncol(pg[[1]]); hh <- nrow(pg[[1]])
png("figures/day98_deck.png", width = 2 * w + 20, height = 2 * hh + 20)
par(mar = c(0, 0, 0, 0)); plot.new(); plot.window(c(0, 2 * w + 20), c(0, 2 * hh + 20), xaxs = "i", yaxs = "i")
for (i in seq_along(pg)) { cx <- ((i - 1) %% 2) * (w + 20); cy <- if (i <= 2) hh + 20 else 0; rasterImage(pg[[i]], cx, cy, cx + w, cy + hh) }
invisible(dev.off())
cat("figures/day98_deck.png: slides 2 to 5 of the PowerPoint version\n")
```

```text
files: renavex_deck.html, renavex_deck.pptx 
slides in the PowerPoint file: 7 

slide titles as rendered (the storyline):
  1. Adding Renavex to an SGLT2 inhibitor prevents 7 kidney failures per 100 patients over 10 years
  2. At $10,420 per QALY, the add-on is very likely to be good value at $50,000
  3. Used instead of an SGLT2 inhibitor, Renavex would need a 19% price cut to be good value
  4. Ontario and Quebec would spend about $141 million over three years
  5. The decision rests on one main trial, and better evidence would be worth up to $363 million
  6. We recommend funding Renavex as an add-on, with a price review in three years

action titles: 6 of 6
figures/day98_deck.png: slides 2 to 5 of the PowerPoint version
```

![Slides 2 to 5 of the PowerPoint version](figures/day98_deck.png)

Read the six titles alone: they are the executive summary. `action_title()` is a crude check (a verb from a list, 6 to 20 words), but it catches topic titles, and every one of them fails it.

---

## 98.3 Estimating effort (40 min)

A proposal needs an estimate of effort, and a single number per task hides the risk. Three-point estimation asks for an optimistic (O), most likely (M) and pessimistic (P) value per task. PERT summarizes them as a mean of (O + 4M + P)/6 and a standard deviation of (P − O)/6, from a beta distribution. Because project tasks overrun more often than they finish early, P is further from M than O is.

The project is the one this course has just done: a CDA-AMC-ready cost-utility model and budget impact analysis.

```text
task,optimistic,most_likely,pessimistic,course_days
"Kick-off, scoping and analysis plan",2,3,6,1
"Systematic literature review",10,15,25,2
"Evidence synthesis (meta-analysis, network meta-analysis)",6,10,20,4
"Model structure and conceptualization",3,5,10,1
"Model build, survival extrapolation and calibration",10,15,30,8
"Excel version for CDA-AMC",4,6,12,1
"Uncertainty: one-way, probabilistic, scenarios, value of information",5,8,15,5
"Budget impact (Ontario and Quebec)",3,5,10,2
"Verification and quality control",3,5,10,2
"Report, CHEERS checklist and dossier sections",6,10,18,3
"Client meetings and project management",5,8,12,0
```

```r
# Beta-PERT: mean (O + 4M + P)/6, standard deviation (P - O)/6; draws from the matching beta distribution.
pert_mean <- function(o, m, p) (o + 4 * m + p) / 6
pert_sd <- function(o, m, p) (p - o) / 6
rpert <- function(n, o, m, p) {
  a <- 1 + 4 * (m - o) / (p - o); b <- 1 + 4 * (p - m) / (p - o)
  o + (p - o) * rbeta(n, a, b)
}
simulate_effort <- function(tasks, n = 10000, seed = 98) {
  set.seed(seed)
  sapply(seq_len(nrow(tasks)), function(i) rpert(n, tasks$optimistic[i], tasks$most_likely[i], tasks$pessimistic[i]))
}
```

```r
# Day 98: the effort estimate for a proposal - build a CDA-AMC-ready cost-utility model and budget impact
# analysis. Three-point estimates per task (person-days), beta-PERT, 10,000 simulated projects.
source("r/communicate.R")
tk <- read.csv("day98/project_tasks.csv")
tk$pert_mean <- pert_mean(tk$optimistic, tk$most_likely, tk$pessimistic); tk$pert_sd <- pert_sd(tk$optimistic, tk$most_likely, tk$pessimistic)
sim <- simulate_effort(tk); total <- rowSums(sim)
cat(sprintf("%-70s %4s %4s %4s %6s %5s\n", "task (person-days)", "O", "M", "P", "mean", "sd"))
cat(sprintf("%-70s %4.0f %4.0f %4.0f %6.1f %5.1f\n", tk$task, tk$optimistic, tk$most_likely, tk$pessimistic, tk$pert_mean, tk$pert_sd), sep = "")
q <- round(quantile(total, c(0.1, 0.5, 0.8, 0.9)), 1)
cat(sprintf("\nsum of most likely values: %.0f days; sum of PERT means: %.1f days\n", sum(tk$most_likely), sum(tk$pert_mean)))
cat(sprintf("simulated total: P10 %.0f, P50 %.0f, P80 %.0f, P90 %.0f days\n", q[1], q[2], q[3], q[4]))
RATE <- 1500                                                     # course value: blended day rate, $
cat(sprintf("fee at the P80 effort and $%s a day: $%s\n", format(RATE, big.mark = ","), format(round(RATE * q[3], -3), big.mark = ",")))
write.csv(data.frame(quantile = names(q), days = round(q, 1)), "docs/m8_effort_quantiles.csv", row.names = FALSE)
png("figures/day98_effort.png", width = 1300, height = 650, res = 130)
par(mar = c(4.2, 4.2, 1, 1))
hist(total, breaks = 60, col = "grey80", border = "white", main = "", xlab = "Total effort (person-days)", ylab = "Simulated projects")
abline(v = c(sum(tk$most_likely), q[2], q[3]), col = c("#e5484d", "grey30", "#f76b15"), lwd = 2.5, lty = c(2, 1, 1))
legend("topright", c(sprintf("sum of most likely values (%.0f)", sum(tk$most_likely)), sprintf("median (%.0f)", q[2]), sprintf("80th percentile (%.0f)", q[3])),
       col = c("#e5484d", "grey30", "#f76b15"), lwd = 2.5, lty = c(2, 1, 1), bty = "n")
invisible(dev.off())
```

```text
task (person-days)                                                        O    M    P   mean    sd
Kick-off, scoping and analysis plan                                       2    3    6    3.3   0.7
Systematic literature review                                             10   15   25   15.8   2.5
Evidence synthesis (meta-analysis, network meta-analysis)                 6   10   20   11.0   2.3
Model structure and conceptualization                                     3    5   10    5.5   1.2
Model build, survival extrapolation and calibration                      10   15   30   16.7   3.3
Excel version for CDA-AMC                                                 4    6   12    6.7   1.3
Uncertainty: one-way, probabilistic, scenarios, value of information      5    8   15    8.7   1.7
Budget impact (Ontario and Quebec)                                        3    5   10    5.5   1.2
Verification and quality control                                          3    5   10    5.5   1.2
Report, CHEERS checklist and dossier sections                             6   10   18   10.7   2.0
Client meetings and project management                                    5    8   12    8.2   1.2

sum of most likely values: 90 days; sum of PERT means: 97.5 days
simulated total: P10 89, P50 97, P80 103, P90 106 days
fee at the P80 effort and $1,500 a day: $154,000
```

![Simulated total effort](figures/day98_effort.png)

---

## 98.4 The sum of the most likely values (20 min)

**Bug of the day.** The proposal quotes 90 days, the sum of each task's most likely effort.

```r
# Day 98 bug of the day: the proposal quotes the sum of each task's most likely effort. Every task is more
# likely to overrun than to finish early (the pessimistic tail is longer), so the sum is an optimistic total.
source("r/communicate.R")
tk <- read.csv("day98/project_tasks.csv"); total <- rowSums(simulate_effort(tk))
quote <- sum(tk$most_likely)
cat(sprintf("quoted effort: %.0f days; probability the project fits in it: %.0f%%\n", quote, 100 * mean(total <= quote)))
cat(sprintf("average overrun when it does not fit: %.1f days ($%s at $1,500 a day)\n", mean(total[total > quote] - quote),
            format(round(1500 * mean(total[total > quote] - quote), -2), big.mark = ",")))
p90 <- sum(sapply(seq_len(nrow(tk)), function(i) quantile(rpert(1e5, tk$optimistic[i], tk$most_likely[i], tk$pessimistic[i]), 0.9)))
cat(sprintf("the opposite mistake, adding each task's 90th percentile: %.0f days, which %.1f%% of simulated projects exceed\n", p90, 100 * mean(total > p90)))
```

```text
quoted effort: 90 days; probability the project fits in it: 13%
average overrun when it does not fit: 9.0 days ($13,600 at $1,500 a day)
the opposite mistake, adding each task's 90th percentile: 126 days, which 0.0% of simulated projects exceed
```

Each task's most likely value is below its mean, because the distributions are skewed to the right. So the sum of the modes is below the sum of the means, and a project quoted at 90 days fits only 13% of the time. The opposite mistake, adding each task's 90th percentile, quotes 126 days, which no simulated project needs: the tasks do not all go badly at once. Price at a percentile of the *total*, here the 80th (103 days).

---

## 98.5 Fitting the budget (30 min)

**Try it (30 min).** The client's budget is $135,000 and the firm quotes at the 80th percentile. Which scope changes bring the fee under budget?

<details><summary>Solution</summary>

```r
# Day 98 exercise: the client's budget is $135,000 and the firm quotes at the 80th percentile. Which scope
# changes bring the P80 fee under budget?
source("r/communicate.R")
tk <- read.csv("day98/project_tasks.csv"); RATE <- 1500; budget <- 135000
p80 <- function(t) round(unname(quantile(rowSums(simulate_effort(t)), 0.8)), 1)
show <- function(label, t) cat(sprintf("%-62s P80 %5.1f days  fee $%s  %s\n", label, p80(t), format(round(RATE * p80(t), -3), big.mark = ","),
                                       if (RATE * p80(t) <= budget) "under budget" else ""))
show("full scope", tk)
a <- tk; a[2, 2:4] <- c(4, 6, 10)
show("update the client's existing review instead of a new one", a)
b <- a; b[7, 2:4] <- c(3, 5, 9)
show("... and leave value of information out", b)
c <- b; c[6, 2:4] <- c(2, 3, 6)
show("... and build the Excel version from the R model's tables", c)
```

```text
full scope                                                     P80 103.0 days  fee $154,000  
update the client's existing review instead of a new one       P80  93.1 days  fee $140,000  
... and leave value of information out                         P80  89.8 days  fee $135,000  under budget
... and build the Excel version from the R model's tables      P80  86.3 days  fee $129,000  under budget
```

Updating the client's existing literature review saves about 10 days and is the biggest cut. Leaving out value of information brings the fee to $135,000. Both should be written into the proposal's scope: what is cut is a decision for the client, not something to absorb quietly.

</details>

---

## 98.6 Truth check (25 min)

```r
# Day 98 truth check, in two parts. (1) The quick formula - PERT means and variances added up, with a normal
# distribution - against the simulated total. (2) The estimate's mix of effort against the days this course
# actually spent on the same pieces (a reference class of one: course days are teaching days, so compare
# shares, not totals).
source("r/communicate.R")
tk <- read.csv("day98/project_tasks.csv"); total <- rowSums(simulate_effort(tk))
m <- sum(pert_mean(tk$optimistic, tk$most_likely, tk$pessimistic)); s <- sqrt(sum(pert_sd(tk$optimistic, tk$most_likely, tk$pessimistic)^2))
cat(sprintf("P80: normal formula %.1f days, simulation %.1f; P95: %.1f vs %.1f\n", m + qnorm(0.8) * s, quantile(total, 0.8), m + qnorm(0.95) * s, quantile(total, 0.95)))
k <- tk$course_days > 0
sh <- data.frame(task = tk$task[k], estimate = tk$most_likely[k] / sum(tk$most_likely[k]), course = tk$course_days[k] / sum(tk$course_days[k]))
cat("\nshare of effort (excluding project management): estimate vs this course\n")
cat(sprintf("  %-70s %4.0f%% %4.0f%%\n", sh$task, 100 * sh$estimate, 100 * sh$course), sep = "")
cat(sprintf("largest gaps: %s\n", paste(sprintf("%s (%+.0f points)", sh$task[order(-abs(sh$course - sh$estimate))[1:2]],
                                             100 * (sh$course - sh$estimate)[order(-abs(sh$course - sh$estimate))[1:2]]), collapse = "; ")))
```

```text
P80: normal formula 102.6 days, simulation 103.0; P95: 107.5 vs 108.8

share of effort (excluding project management): estimate vs this course
  Kick-off, scoping and analysis plan                                       4%    3%
  Systematic literature review                                             18%    7%
  Evidence synthesis (meta-analysis, network meta-analysis)                12%   14%
  Model structure and conceptualization                                     6%    3%
  Model build, survival extrapolation and calibration                      18%   28%
  Excel version for CDA-AMC                                                 7%    3%
  Uncertainty: one-way, probabilistic, scenarios, value of information     10%   17%
  Budget impact (Ontario and Quebec)                                        6%    7%
  Verification and quality control                                          6%    7%
  Report, CHEERS checklist and dossier sections                            12%   10%
largest gaps: Systematic literature review (-11 points); Model build, survival extrapolation and calibration (+9 points)
```

Two checks:

- **The quick formula.** Adding PERT means and variances and assuming a normal total is close at the 80th percentile, but underestimates the 95th (107.5 against 108.8 days), because the total keeps some of the tasks' right skew.
- **This course as a reference class.** Course days are teaching days, so only the *shares* compare. The course spent proportionally much less on the literature review, because its review was simulated, and much more on building and calibrating the model than the estimate allows. Past projects are the best check on an estimate; keep a record of yours.

---

## 98.7 Mini-project: the proposal (50 min)

```r
# Day 98 mini-project: a two-page proposal - situation, complication, question and answer first; then scope,
# deliverables, timeline, team, effort and fee, assumptions and risks. Writes docs/m8_proposal.md.
source("r/communicate.R")
tk <- read.csv("day98/project_tasks.csv"); q <- read.csv("docs/m8_effort_quantiles.csv"); RATE <- 1500
p50 <- q$days[q$quantile == "50%"]; p80 <- q$days[q$quantile == "80%"]
weeks <- ceiling(p80 / (2 * 4.5))                                    # two analysts, about 4.5 project days a week each
md <- c("# Proposal: cost-effectiveness and budget impact analysis for Renavex (course scenario)", "",
        "## Summary", "",
        paste("Renavex has completed its main trial and the company plans submissions to Canada's Drug Agency (CDA-AMC) and the Institut national d'excellence en santé et en services sociaux (INESSS).",
              "Both agencies expect a cost-utility analysis against current care, a budget impact analysis for each province and an Excel model they can run.",
              sprintf("We propose to deliver all three in %d weeks, for a fixed fee of $%s.", weeks, format(round(RATE * p80, -3), big.mark = ","))), "",
        "## Scope", "",
        "- In scope: literature review and network meta-analysis; a cohort state-transition model in R with an Excel version; one-way, probabilistic and scenario analyses; budget impact for Ontario and Quebec; a technical report following the Consolidated Health Economic Evaluation Reporting Standards (CHEERS) 2022.",
        "- Out of scope: new data collection, other provinces, French translation of the full report (summary only), and price negotiation support.", "",
        "## Deliverables", "",
        "1. Analysis plan (week 2).", "2. Evidence synthesis report (week 7).", "3. R model, Excel model and verification log (week 10).",
        sprintf("4. Technical report, budget impact workbooks and a French summary (week %d).", weeks), "",
        "## Effort and fee", "",
        md_table(data.frame(Task = tk$task, `Most likely (days)` = tk$most_likely, `Range (days)` = paste(tk$optimistic, "to", tk$pessimistic), check.names = FALSE)), "",
        sprintf("Simulated total effort: median %.0f days, 80th percentile %.0f days. The fee is set at the 80th percentile: %.0f days at a blended rate of $%s a day, $%s.",
                p50, p80, p80, format(RATE, big.mark = ","), format(round(RATE * p80, -3), big.mark = ",")), "",
        "## Assumptions and risks", "",
        "- The company provides trial data within two weeks of the start. A delay moves every later date.",
        "- The review finds no more than 20 eligible trials. More trials add about one day each to synthesis.",
        "- If CDA-AMC asks for a different model structure, rework is quoted separately.", "",
        "*Course exercise: the scenario, the company and the fee are invented; the day rate is a course value.*")
writeLines(md, "docs/m8_proposal.md")
ch <- check_document(paste(md, collapse = "\n"), c("Summary", "Scope", "Deliverables", "Effort and fee", "Assumptions and risks"), max_words = 800, max_grade = 14)
cat(sprintf("%-42s %-10s %s\n", ch$check, ch$value, ifelse(ch$pass, "pass", "FAIL")), sep = "")
cat(sprintf("timeline: %d weeks for two analysts; fee $%s\n", weeks, format(round(RATE * p80, -3), big.mark = ",")))
```

```markdown
# Proposal: cost-effectiveness and budget impact analysis for Renavex (course scenario)

## Summary

Renavex has completed its main trial and the company plans submissions to Canada's Drug Agency (CDA-AMC) and the Institut national d'excellence en santé et en services sociaux (INESSS). Both agencies expect a cost-utility analysis against current care, a budget impact analysis for each province and an Excel model they can run. We propose to deliver all three in 12 weeks, for a fixed fee of $154,000.

## Scope

- In scope: literature review and network meta-analysis; a cohort state-transition model in R with an Excel version; one-way, probabilistic and scenario analyses; budget impact for Ontario and Quebec; a technical report following the Consolidated Health Economic Evaluation Reporting Standards (CHEERS) 2022.
- Out of scope: new data collection, other provinces, French translation of the full report (summary only), and price negotiation support.

## Deliverables

1. Analysis plan (week 2).
2. Evidence synthesis report (week 7).
3. R model, Excel model and verification log (week 10).
4. Technical report, budget impact workbooks and a French summary (week 12).

## Effort and fee

| Task | Most likely (days) | Range (days) |
|---|---|---|
| Kick-off, scoping and analysis plan |  3 | 2 to 6 |
| Systematic literature review | 15 | 10 to 25 |
| Evidence synthesis (meta-analysis, network meta-analysis) | 10 | 6 to 20 |
| Model structure and conceptualization |  5 | 3 to 10 |
| Model build, survival extrapolation and calibration | 15 | 10 to 30 |
| Excel version for CDA-AMC |  6 | 4 to 12 |
| Uncertainty: one-way, probabilistic, scenarios, value of information |  8 | 5 to 15 |
| Budget impact (Ontario and Quebec) |  5 | 3 to 10 |
| Verification and quality control |  5 | 3 to 10 |
| Report, CHEERS checklist and dossier sections | 10 | 6 to 18 |
| Client meetings and project management |  8 | 5 to 12 |

Simulated total effort: median 97 days, 80th percentile 103 days. The fee is set at the 80th percentile: 103 days at a blended rate of $1,500 a day, $154,000.

## Assumptions and risks

- The company provides trial data within two weeks of the start. A delay moves every later date.
- The review finds no more than 20 eligible trials. More trials add about one day each to synthesis.
- If CDA-AMC asks for a different model structure, rework is quoted separately.

*Course exercise: the scenario, the company and the fee are invented; the day rate is a course value.*
```

```text
required sections present                  5 of 5     pass
sections in the expected order             yes        pass
at most 800 words                          259        pass
reading grade at most 14                   12.6       pass
every acronym spelled out at first use     yes        pass
timeline: 12 weeks for two analysts; fee $154,000
```

The proposal opens with the answer: what will be delivered, when and for how much. It states what is out of scope. Its assumptions are the conditions under which the fee holds; each one says what happens if it fails.

> **Why it matters at work:** in consulting, analysts move from doing the work to scoping and selling it within a few years. Proposals, timelines and budgets are part of the job, and the most common commercial failure is an optimistic estimate. Clients judge a firm by its slides: a deck whose titles tell the story gets forwarded to their executives, one with topic titles does not.
>
> **Where you'll meet this:** Minto, *The Pyramid Principle*; the PMI's *PMBOK Guide* on three-point estimating; requests for proposals from pharmaceutical companies and public agencies; the Quarto documentation on presentations.

---

## 98.8 Python check, save your work (30 min)

```python
"""Day 98 check in Python: the beta-PERT simulation of total effort, independently in numpy (different random
numbers, so the quantiles agree to within simulation error)."""
import numpy as np
import pandas as pd

tk = pd.read_csv("day98/project_tasks.csv")
rng = np.random.default_rng(98)
o, m, p = tk.optimistic.to_numpy(), tk.most_likely.to_numpy(), tk.pessimistic.to_numpy()
a, b = 1 + 4 * (m - o) / (p - o), 1 + 4 * (p - m) / (p - o)
total = (o + (p - o) * rng.beta(a, b, size=(100_000, len(tk)))).sum(axis=1)
r = pd.read_csv("docs/m8_effort_quantiles.csv")
for q in (0.5, 0.8, 0.9):
    print(f"P{int(100 * q)}: numpy {np.quantile(total, q):5.1f} days, R {r.days[r["quantile"] == f"{int(100 * q)}%"].item():5.1f}")
print(f"probability of fitting in the sum of most likely values ({m.sum():.0f} days): {np.mean(total <= m.sum()):.3f}")
```

```text
P50: numpy  97.3 days, R  97.3
P80: numpy 103.1 days, R 103.0
P90: numpy 106.2 days, R 106.1
probability of fitting in the sum of most likely values (90 days): 0.130
```

```text
python -m pytest -q
git add reports/renavex_deck.qmd day98 docs/m8_proposal.md docs/m8_effort_quantiles.csv
git commit -m "Day 98: findings deck with action titles, PERT effort estimate and proposal"
```

### Day 98 checklist

- [ ] I structure findings answer first, with a situation, complication, question and answer
- [ ] I build a deck from one source in HTML and PowerPoint, with action titles that tell the story
- [ ] I estimate effort with three-point estimates and simulate the total
- [ ] I price at a percentile of the total, not the sum of most likely values or of each task's worst case
- [ ] I write a proposal with scope, deliverables, timeline, fee, assumptions and risks

## Bloc français (30 min)

**Thème : la proposition de services.**

> Nous proposons de réaliser l'analyse coût-utilité et l'analyse d'impact budgétaire de Renavex en douze semaines, pour des honoraires forfaitaires de 154 000 $. Les honoraires reposent sur le 80e centile de l'effort estimé. La mise à jour de la revue systématique existante du client réduirait le coût d'environ 14 000 $.

| Français | English |
|---|---|
| la proposition de services | proposal |
| l'appel d'offres | request for proposals |
| la portée du mandat | scope |
| hors de la portée | out of scope |
| le livrable | deliverable |
| l'échéancier | timeline |
| les honoraires forfaitaires | fixed fee |
| le taux journalier | day rate |
| l'estimation à trois points | three-point estimate |
| le dépassement | overrun |
| les hypothèses de travail | assumptions |
| le titre d'action | action title |

**Exercices**

1. Translate: "Each slide title states the slide's message."
2. Translate: « Le devis repose sur le 80e centile de l'effort total, et non sur la somme des valeurs les plus probables. »
3. In three French sentences, present the scope of the proposal to a client.

<details><summary>Réponses</summary>

1. *Le titre de chaque diapositive énonce le message de la diapositive.*
2. "The quote is based on the 80th percentile of total effort, not on the sum of the most likely values."
3. Example: *Le mandat comprend la revue de la littérature, la méta-analyse en réseau, le modèle en R et sa version Excel, ainsi que l'analyse d'impact budgétaire pour l'Ontario et le Québec. Il ne comprend ni la collecte de nouvelles données ni le soutien à la négociation du prix. Les livrables seront remis en quatre étapes sur douze semaines.*

</details>
