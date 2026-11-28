# DAY 77 — Value of Information I: EVPI and Population EVPI

Day 73 showed that the combination is the best option at $50,000 per QALY in 93% of draws. A decision maker also needs to know how much that 7% matters, and whether it would be worth paying for research to remove it. The expected value of perfect information (EVPI) answers the first question in dollars: what a decision maker should be willing to pay to know everything, per patient and for the population the decision affects. It is the upper bound on the value of any research. CDA-AMC's guidelines include value-of-information analysis in the reference case when further research is an option (Day 47).

| Time | Block |
|---|---|
| 0:00 – 0:30 | 77.1 The value of knowing |
| 0:30 – 1:10 | 77.2 EVPI per person |
| 1:10 – 1:25 | Break |
| 1:25 – 1:55 | 77.3 EVPI across willingness to pay |
| 1:55 – 2:25 | 77.4 Population EVPI |
| 2:25 – 2:40 | Break |
| 2:40 – 3:00 | 77.5 Counting people twice |
| 3:00 – 3:25 | 77.6 How many draws |
| 3:25 – 3:50 | 77.7 Truth check |
| 3:50 – 4:30 | 77.8 Mini-project: the EVPI section |
| 4:30 – 5:00 | 77.9 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 77.1 The value of knowing (30 min)

Today the decision maker must choose one option for everyone, based on expected net benefit: max over options of E[NB]. With perfect information they would know the true parameter values and choose the best option *for those values*: E[max over options of NB]. The difference is the EVPI:

$$\text{EVPI} = \mathbb{E}_\theta\left[\max_j \text{NB}_j(\theta)\right] - \max_j \mathbb{E}_\theta\left[\text{NB}_j(\theta)\right]$$

It is also the expected opportunity loss of deciding now: how much net benefit, on average, the current choice gives up in the draws where it is wrong. EVPI is zero only if the same option is best in every draw.

---

## 77.2 EVPI per person (40 min)

The 1,000 Day 72 draws already contain everything needed.

```r
# Population affected by the decision (course values): the public-plan population eligible at listing in
# Ontario and Quebec (Day 57: 166,191 + 107,067), plus newly eligible patients each year, over the years the
# decision is expected to stand, discounted at the reference-case rate.
VOI <- list(prevalent = 166191 + 107067, incident_share = 0.10, years = 10, rate = 0.015,
            study_fixed = 5e6, study_per_event = 50000)

population_factor <- function(cfg = VOI, years = cfg$years) cfg$prevalent * (1 + sum(cfg$incident_share / (1 + cfg$rate)^(seq_len(years))))

# Net monetary benefit, draws x options, at willingness to pay k (from run_psa_m6 output).
nb_matrix <- function(ps, k) {
  w <- reshape(ps[c("draw", "option", "cost", "qaly")], idvar = "draw", timevar = "option", direction = "wide")
  opts <- unique(ps$option)
  sapply(opts, function(o) k * w[[paste0("qaly.", o)]] - w[[paste0("cost.", o)]])
}

# EVPI per person: expected NB with perfect information minus expected NB of the best option now.
evpi <- function(nb) mean(apply(nb, 1, max)) - max(colMeans(nb))
```

```r
# Day 77.2-77.3: the expected value of perfect information per person, from the Day 72 draws (1,000 x 5 options),
# across willingness to pay; and for the population the decision affects.
source("r/voi.R")
ps <- read.csv("docs/m6_psa_draws.csv")
ks <- seq(0, 150000, by = 2500)
pf <- population_factor()
ev <- data.frame(k = ks, evpi = sapply(ks, function(k) evpi(nb_matrix(ps, k))))
ev$population <- ev$evpi * pf
write.csv(ev, "docs/m6_evpi.csv", row.names = FALSE)
cat(sprintf("population affected (discounted, %d years): %s people\n\n", VOI$years, format(round(pf), big.mark = ",")))
for (k in c(0, 5000, 10000, 12500, 20000, 50000, 100000, 150000)) { e <- ev[ev$k == k, ]
  cat(sprintf("$%7s per QALY: EVPI $%7s per person; population $%6.1f million\n", dollars(k), dollars(e$evpi), e$population / 1e6)) }
nb <- nb_matrix(ps, 50000); best <- which.max(colMeans(nb))
loss <- apply(nb, 1, max) - nb[, best]
cat(sprintf("\nat $50,000: the current best option is %s; it is wrong in %.1f%% of draws; average loss when wrong $%s per person\n",
            colnames(nb)[best], 100 * mean(loss > 0), dollars(mean(loss[loss > 0]))))
```

```text
population affected (discounted, 10 years): 525,262 people

$      0 per QALY: EVPI $ 11,345 per person; population $5959.0 million
$  5,000 per QALY: EVPI $ 11,200 per person; population $5883.0 million
$ 10,000 per QALY: EVPI $ 11,663 per person; population $6126.2 million
$ 12,500 per QALY: EVPI $ 10,573 per person; population $5553.7 million
$ 20,000 per QALY: EVPI $  6,169 per person; population $3240.5 million
$ 50,000 per QALY: EVPI $    691 per person; population $ 363.0 million
$100,000 per QALY: EVPI $    407 per person; population $ 213.6 million
$150,000 per QALY: EVPI $    616 per person; population $ 323.5 million

at $50,000: the current best option is Renavex + SGLT2 inhibitor (generic); it is wrong in 7.4% of draws; average loss when wrong $9,340 per person
```

At $50,000 per QALY, the combination is wrong in 7.4% of draws, and when it is wrong it loses on average $9,340 per person. Hence an EVPI of $691 per person (about 0.074 × $9,340).

---

## 77.3 EVPI across willingness to pay (30 min)

```r
# Day 77.3: population EVPI by willingness to pay.
source("r/voi.R")
suppressPackageStartupMessages(library(ggplot2))
ev <- read.csv("docs/m6_evpi.csv")
g <- ggplot(ev, aes(k / 1000, population / 1e6)) + geom_line(colour = "#e5484d", linewidth = 1) +
  geom_vline(xintercept = c(12.5, 50), linetype = 2, colour = "#9aa6bf") +
  labs(x = "Willingness to pay ($ thousands per QALY)", y = "Population EVPI ($ millions)",
       title = "What perfect information would be worth: highest where the decision is closest") + theme_minimal(base_size = 12)
ggsave("figures/day77_evpi.png", g, width = 9, height = 4.8, dpi = 110)
cat("figures/day77_evpi.png written\n")
```

![Population EVPI by willingness to pay](figures/day77_evpi.png)

EVPI is largest at low willingness to pay ($10,000–$12,500), near the frontier's switch between the generic SGLT2 inhibitor and the combination (Day 73). There the choice turns on *costs*, and the incremental cost is very uncertain (95% interval −$46,000 to +$63,000). At $50,000 the QALY gain dominates and the decision is secure. The value of research is a property of the decision, not just of the evidence: the same uncertainty is worth $11,663 per person at $10,000 and $691 at $50,000.

---

## 77.4 Population EVPI (30 min)

Information is a public good: once learned, it informs the decision for everyone it affects. The population is a course assumption, set out below.

- **Prevalent patients:** the 273,258 people eligible at listing in the Ontario and Quebec public plans (Day 57).
- **New patients:** 10% of that number newly eligible each year.
- **Decision lifetime:** 10 years, discounted at 1.5%.

That totals 525,262 people.

```r
# Day 77.4: how the population EVPI depends on the population and the decision's lifetime.
source("r/voi.R")
ev <- read.csv("docs/m6_evpi.csv")
for (y in c(5, 10, 15)) { pf <- population_factor(years = y)
  cat(sprintf("decision stands %2d years: %s people; population EVPI $%.1f million at $50,000, $%.1f million at $12,500\n", y, format(round(pf), big.mark = ","),
              ev$evpi[ev$k == 50000] * pf / 1e6, ev$evpi[ev$k == 12500] * pf / 1e6)) }
cat(sprintf("prevalent alone (no new patients): $%.1f million at $50,000\n", ev$evpi[ev$k == 50000] * VOI$prevalent / 1e6))
```

```text
decision stands  5 years: 403,948 people; population EVPI $279.2 million at $50,000, $4271.1 million at $12,500
decision stands 10 years: 525,262 people; population EVPI $363.0 million at $50,000, $5553.7 million at $12,500
decision stands 15 years: 637,873 people; population EVPI $440.9 million at $50,000, $6744.4 million at $12,500
prevalent alone (no new patients): $188.9 million at $50,000
```

At $50,000, perfect information would be worth up to $363 million to the two provinces. The figure scales directly with the assumed population and decision lifetime ($279 million for 5 years, $441 million for 15), so state those assumptions with the result. The upper bound is large, but it is an upper bound. Day 78 asks what a real study would deliver.

---

## 77.5 Counting people twice (20 min)

**Bug of the day.** The per-person EVPI is multiplied by the whole eligible population in every year of the decision's lifetime.

```r
# Day 77.5 bug of the day: per-person EVPI multiplied by the whole eligible population in every year of the
# decision's lifetime - counting the same people ten times.
source("r/voi.R")
ev <- read.csv("docs/m6_evpi.csv"); e <- ev$evpi[ev$k == 50000]
right <- e * population_factor(); bug <- e * VOI$prevalent * sum(1 / (1 + VOI$rate)^(0:(VOI$years - 1)))
cat(sprintf("per-person EVPI at $50,000: $%s\n", dollars(e)))
cat(sprintf("right (prevalent once + new patients each year): $%.1f million\n", right / 1e6))
cat(sprintf("bug (everyone, every year): $%.1f million (x%.1f)\n", bug / 1e6, bug / right))
cat("A person's EVPI already covers their whole lifetime: count each person once, when the decision first affects them.\n")
```

```text
per-person EVPI at $50,000: $691
right (prevalent once + new patients each year): $363.0 million
bug (everyone, every year): $1767.9 million (x4.9)
A person's EVPI already covers their whole lifetime: count each person once, when the decision first affects them.
```

The bug gives $1.77 billion, 4.9 times the right value. A person's EVPI is the value over their whole lifetime (the model's 35-year horizon), so each person counts once, when the decision first affects them. Prevalent patients count at the start; new patients count in the year they become eligible.

---

## 77.6 How many draws (25 min)

**Try it (25 min).** How stable is EVPI with fewer draws? Estimate it from 200 random subsets each of 50, 100, 250 and 500 draws.

<details><summary>Solution</summary>

```r
# Day 77 Try it: how stable is EVPI with fewer draws? Estimate it from 200 random subsets each of 50, 100,
# 250 and 500 draws.
source("r/voi.R")
ps <- read.csv("docs/m6_psa_draws.csv"); nb <- nb_matrix(ps, 50000); full <- evpi(nb)
set.seed(77)
for (n in c(50, 100, 250, 500)) { e <- replicate(200, evpi(nb[sample(nrow(nb), n), ]))
  cat(sprintf("%4d draws: mean EVPI $%s (all 1,000: $%s); 90%% of estimates between $%s and $%s\n", n, dollars(mean(e)), dollars(full),
              dollars(quantile(e, .05)), dollars(quantile(e, .95)))) }
cat("On average the estimate is about right, but any single small sample can be far off: report EVPI with enough draws to make its Monte Carlo error small.\n")
```

```text
  50 draws: mean EVPI $687 (all 1,000: $691); 90% of estimates between $82 and $1,564
 100 draws: mean EVPI $700 (all 1,000: $691); 90% of estimates between $253 and $1,356
 250 draws: mean EVPI $673 (all 1,000: $691); 90% of estimates between $397 and $953
 500 draws: mean EVPI $696 (all 1,000: $691); 90% of estimates between $538 and $857
On average the estimate is about right, but any single small sample can be far off: report EVPI with enough draws to make its Monte Carlo error small.
```

With 50 draws, one analyst's EVPI could be anywhere from $82 to $1,564; with 500, from $538 to $857. EVPI depends on the tail of the distribution (the 7% of draws where the decision is wrong), so it needs more draws than an expected value does. With 1,000 draws, report it to two significant figures at most.

</details>

---

## 77.7 Truth check (25 min)

EVPI is an *expected* loss. In the course world the true net benefit of every option is known, so the *actual* loss of deciding today can be computed.

```r
# Day 77 truth check: EVPI is an expected loss. In the course world the true NMB of each option is known, so
# the actual loss of deciding on the current information can be computed at each willingness to pay.
source("r/voi.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
r <- run_inputs(t); ps <- read.csv("docs/m6_psa_draws.csv"); ev <- read.csv("docs/m6_evpi.csv")
for (k in c(2500, 10000, 12500, 50000, 100000)) {
  nb <- nb_matrix(ps, k); chosen <- colnames(nb)[which.max(colMeans(nb))]
  tnb <- k * r$qaly - r$cost
  cat(sprintf("$%7s: decision now %-36s truth best %-36s actual loss $%6s per person; EVPI $%s\n", dollars(k), chosen, r$option[which.max(tnb)],
              dollars(max(tnb) - tnb[r$option == chosen]), dollars(ev$evpi[ev$k == k])))
}
```

```text
$  2,500: decision now SGLT2 inhibitor (generic)            truth best standard care                        actual loss $ 1,231 per person; EVPI $11,198
$ 10,000: decision now SGLT2 inhibitor (generic)            truth best Renavex + SGLT2 inhibitor (generic)  actual loss $ 1,750 per person; EVPI $11,663
$ 12,500: decision now Renavex + SGLT2 inhibitor (generic)  truth best Renavex + SGLT2 inhibitor (generic)  actual loss $     0 per person; EVPI $10,573
$ 50,000: decision now Renavex + SGLT2 inhibitor (generic)  truth best Renavex + SGLT2 inhibitor (generic)  actual loss $     0 per person; EVPI $691
$100,000: decision now Renavex + SGLT2 inhibitor (generic)  truth best Renavex + SGLT2 inhibitor (generic)  actual loss $     0 per person; EVPI $407
```

From $12,500 per QALY upward, today's decision is right: the actual loss is zero, as it is in 93% of draws at $50,000. At $10,000 the analysis picks the generic SGLT2 inhibitor while the truth prefers the combination, and the actual loss is $1,750 per person. That is within what EVPI warned ($11,663 expected; much of it from draws far worse than the truth).

---

## 77.8 Mini-project: the EVPI section (40 min)

```r
# Day 77.6 mini-project: the EVPI paragraph and table of the report.
source("r/voi.R")
ev <- read.csv("docs/m6_evpi.csv"); pf <- population_factor()
s <- ev[ev$k %in% c(10000, 12500, 20000, 50000, 100000), ]
txt <- c("# Expected value of perfect information (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  sprintf("Population: %s people in Ontario and Quebec public plans (eligible at listing, plus 10%% newly eligible each year for %d years, discounted at 1.5%%).",
          format(round(pf), big.mark = ","), VOI$years), "",
  "| Willingness to pay | EVPI per person | Population EVPI |", "|---:|---:|---:|",
  sprintf("| $%s | $%s | $%.1f million |", dollars(s$k), dollars(s$evpi), s$population / 1e6), "",
  sprintf("At $50,000 per QALY, resolving all uncertainty would be worth up to $%.1f million to the two provinces. That is an upper bound on the value of any further research; Day 78 asks which uncertainties drive it and whether a feasible study would be worth its cost.",
          s$population[s$k == 50000] / 1e6))
writeLines(txt, "docs/m6_evpi.md")
cat(sprintf("docs/m6_evpi.md written (%d lines)\n", length(txt)))
```

```markdown
# Expected value of perfect information (course scenario)

*Renavex, its trial and all course values are invented.*

Population: 525,262 people in Ontario and Quebec public plans (eligible at listing, plus 10% newly eligible each year for 10 years, discounted at 1.5%).

| Willingness to pay | EVPI per person | Population EVPI |
|---:|---:|---:|
| $ 10,000 | $11,663 | $6126.2 million |
| $ 12,500 | $10,573 | $5553.7 million |
| $ 20,000 | $ 6,169 | $3240.5 million |
| $ 50,000 | $   691 | $363.0 million |
| $100,000 | $   407 | $213.6 million |

At $50,000 per QALY, resolving all uncertainty would be worth up to $363.0 million to the two provinces. That is an upper bound on the value of any further research; Day 78 asks which uncertainties drive it and whether a feasible study would be worth its cost.
```

> **Why it matters at work:** value of information is how HTA agencies and research funders decide whether a "recommend with further evidence" condition is worth imposing. In Canada the same question arises when payers consider listing a drug on condition of further evidence, and when research funders such as CIHR set priorities. EVPI is the first screen: if it is smaller than the cost of any study, further research is not worth doing for this decision.
>
> **Where you'll meet this:** CDA-AMC Guidelines, 4th edition (value-of-information analysis); Claxton and colleagues on value of information in HTA; the ISPOR Value of Information Emerging Good Practices Task Force reports (2020)

---

## 77.9 Check it in Python, save your work (30 min)

```python
"""Day 77: EVPI recomputed from the saved draws."""

import pandas as pd

ps = pd.read_csv("docs/m6_psa_draws.csv")
ev = pd.read_csv("docs/m6_evpi.csv").set_index("k")
w = ps.pivot(index="draw", columns="option", values=["cost", "qaly"])
for k in (12500, 50000, 100000):
    nb = k * w["qaly"] - w["cost"]
    e = nb.max(axis=1).mean() - nb.mean().max()
    print(f"${k:>7,}: EVPI {e:,.2f} (R {ev.evpi[k]:,.2f})")
```

```text
$ 12,500: EVPI 10,573.28 (R 10,573.28)
$ 50,000: EVPI 691.16 (R 691.16)
$100,000: EVPI 406.57 (R 406.57)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 77: EVPI per person and for the population, across willingness to pay"
```

### Day 77 checklist

- [ ] I compute EVPI as E[max NB] − max E[NB] from a probabilistic analysis
- [ ] I explain EVPI as the expected loss from deciding on current information
- [ ] I show how EVPI depends on the willingness to pay, and why it peaks near frontier switches
- [ ] I scale EVPI to the population the decision affects, counting each person once and stating the assumptions
- [ ] I check that enough draws were used to estimate EVPI stably

## Bloc français (30 min)

**Thème : la valeur de l'information parfaite.**

> La valeur attendue de l'information parfaite (VAIP) mesure ce que vaudrait l'élimination de toute incertitude. À 50 000 $ par AVAQ, elle est de 691 $ par personne, soit environ 363 millions de dollars pour l'Ontario et le Québec sur dix ans. Elle est beaucoup plus élevée à 12 500 $, où le choix entre les options est le plus serré. C'est une borne supérieure de la valeur de toute nouvelle recherche.

| Français | English |
|---|---|
| la valeur attendue de l'information parfaite (VAIP) | expected value of perfect information |
| la perte d'opportunité attendue | expected opportunity loss |
| la population concernée | the population affected |
| la durée de vie de la décision | the decision's lifetime |
| la borne supérieure | the upper bound |
| le bien public | public good |
| la décision actuelle | the current decision |
| la recherche supplémentaire | further research |
| le financement de la recherche | research funding |
| la condition de remboursement | reimbursement condition |
| l'incertitude décisionnelle | decision uncertainty |
| la priorisation de la recherche | research prioritization |

**Exercices**

1. Translate: "Each person counts once, when the decision first affects them."
2. Translate: « La VAIP est la plus élevée là où le choix entre les options est le plus serré. »
3. In three French sentences, explain what a population EVPI of $363 million means and does not mean.

<details><summary>Réponses</summary>

1. *Chaque personne est comptée une seule fois, au moment où la décision la touche pour la première fois.*
2. "EVPI is highest where the choice between options is closest."
3. Example: *C'est le montant maximal qu'il vaudrait la peine de payer pour éliminer toute l'incertitude pour l'Ontario et le Québec. Ce n'est pas la valeur d'une étude réelle, qui n'éliminerait qu'une partie de l'incertitude. Le chiffre dépend aussi de la taille de la population et de la durée de la décision, qui sont des hypothèses.*

</details>

---

# DAY 78 — Value of Information II: Partial EVPI, Sample Information and Research Priorities

EVPI says how much uncertainty matters in total. Research is about specific uncertainties: a new trial measures a treatment effect, a utility study measures utilities. Today you compute three things:

- the partial EVPI of groups of inputs, by the regression method that needs nothing but the existing PSA sample;
- the expected value of sample information (EVSI) of a feasible new trial of Renavex's effect on kidney failure;
- that trial's expected net benefit of sampling (ENBS) at each size.

The result is a research-prioritization brief.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 78.1 From EVPI to EVPPI |
| 0:25 – 1:10 | 78.2 EVPPI by regression |
| 1:10 – 1:25 | Break |
| 1:25 – 1:55 | 78.3 Which uncertainties matter |
| 1:55 – 2:35 | 78.4 Sample information |
| 2:35 – 2:50 | Break |
| 2:50 – 3:15 | 78.5 The best trial size |
| 3:15 – 3:35 | 78.6 Value from noise |
| 3:35 – 3:55 | 78.7 Truth check |
| 3:55 – 4:35 | 78.8 Mini-project: research priorities |
| 4:35 – 5:00 | 78.9 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 78.1 From EVPI to EVPPI (25 min)

The partial EVPI of a subset of inputs φ is the value of learning φ exactly while everything else stays uncertain:

$$\text{EVPPI}(\varphi) = \mathbb{E}_\varphi\left[\max_j \mathbb{E}\left[\text{NB}_j \mid \varphi\right]\right] - \max_j \mathbb{E}\left[\text{NB}_j\right]$$

The inner conditional expectation is the difficulty. Computed by brute force, it needs a nested simulation: for each value of φ, a full PSA over everything else.

---

## 78.2 EVPPI by regression (45 min)

Strong, Oakley and Brennan (*Medical Decision Making*, 2014) noticed that E[NB | φ] is a regression of NB on φ. A flexible regression (a generalized additive model, GAM) fitted to the existing PSA sample estimates it, with no further model runs. For each option, regress its net benefit minus the current best option's on φ. Then take the fitted values and apply the EVPPI formula.

```r
# The inputs behind each draw, as one row per draw (for partial EVPI).
draw_table <- function(draws) do.call(rbind, lapply(draws, function(d) data.frame(
  renavex_kf_hr = exp(d$p$kf_beta[["rx"]]), renavex_death_hr = exp(d$p$death_beta[["rx"]]), kf_shape = d$p$kf_shape, kf_scale = d$p$kf_scale,
  kf_age10 = d$p$kf_beta[["age10"]], kf_egfr10 = d$p$kf_beta[["egfr10"]], death_rate = d$p$death_rate, death_age10 = d$p$death_beta[["age10"]],
  death_egfr10 = d$p$death_beta[["egfr10"]], hr_after_kf = d$p$hr_after_kf, u_ckd = d$u[["no_kf"]], u_kf = d$u[["kf"]],
  c_base = d$k[["base"]], c_renavex = d$k[["renavex"]], c_dialysis = d$k[["dialysis"]],
  sglt2_kf_hr = d$options$kf_hr[d$options$option == "SGLT2 inhibitor (generic)"], sglt2_death_hr = d$options$death_hr[d$options$option == "SGLT2 inhibitor (generic)"])))

# Partial EVPI by nonparametric regression (Strong, Oakley and Brennan): for each option, regress its NB
# minus the current best option's NB on the parameters of interest with a GAM; the fitted values are the
# expected incremental NB given those parameters. EVPPI = E[max fitted] - max E[fitted].
evppi <- function(nb, phi, k_basis = NULL) {
  ref <- which.max(colMeans(nb)); phi <- as.data.frame(phi)
  rhs <- paste(sprintf("s(%s%s)", names(phi), if (is.null(k_basis)) "" else paste0(", k = ", k_basis)), collapse = " + ")
  G <- sapply(seq_len(ncol(nb)), function(j) {
    if (j == ref) return(rep(0, nrow(nb)))
    d <- nb[, j] - nb[, ref]
    if (var(d) < 1e-9) return(rep(mean(d), nrow(nb)))
    fitted(mgcv::gam(as.formula(paste("y ~", rhs)), data = cbind(y = d, phi), method = "REML"))
  })
  max(0, mean(apply(G, 1, max)) - max(colMeans(G)))
}
```

```r
# Day 78.2-78.3: partial EVPI by regression for groups of inputs, from the Day 72 draws. The draws are rebuilt
# with the same seed, so each row of inputs matches its row of results.
source("r/voi.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
draws <- psa_draws(inp, 1000, seed = 2026); ps <- read.csv("docs/m6_psa_draws.csv")
chk <- run_psa_m6(draws[1:3]); stopifnot(max(abs(chk$cost - ps$cost[ps$draw <= 3])) < 1e-6)
P <- draw_table(draws)
write.csv(P, "docs/m6_psa_inputs_draws.csv", row.names = FALSE)
groups <- list("Renavex effects (kidney failure and death)" = c("renavex_kf_hr", "renavex_death_hr"), "Renavex effect on kidney failure" = "renavex_kf_hr",
               "Renavex effect on death" = "renavex_death_hr", "Renavex extra annual cost" = "c_renavex", "SGLT2 inhibitor effects" = c("sglt2_kf_hr", "sglt2_death_hr"),
               "Utilities" = c("u_ckd", "u_kf"), "Costs of care (base, dialysis)" = c("c_base", "c_dialysis"), "Death after kidney failure (HR)" = "hr_after_kf",
               "Baseline hazards (shape, scale, rate)" = c("kf_shape", "kf_scale", "death_rate"))
pf <- population_factor()
res <- do.call(rbind, lapply(c(12500, 20000, 50000), function(k) { nb <- nb_matrix(ps, k)
  data.frame(k = k, group = c("All inputs (EVPI)", names(groups)), evppi = c(evpi(nb), sapply(groups, function(g) evppi(nb, P[g])))) }))
res$population <- res$evppi * pf
write.csv(res, "docs/m6_evppi.csv", row.names = FALSE)
for (k in c(12500, 50000)) { r <- res[res$k == k, ]
  cat(sprintf("\n$%s per QALY\n", dollars(k)))
  for (i in seq_len(nrow(r))) cat(sprintf("  %-44s per person $%7s   population $%7.1f million\n", r$group[i], dollars(r$evppi[i]), r$population[i] / 1e6)) }
```

```text

$12,500 per QALY
  All inputs (EVPI)                            per person $ 10,573   population $ 5553.7 million
  Renavex effects (kidney failure and death)   per person $  8,655   population $ 4546.2 million
  Renavex effect on kidney failure             per person $  5,817   population $ 3055.4 million
  Renavex effect on death                      per person $  6,238   population $ 3276.7 million
  Renavex extra annual cost                    per person $    854   population $  448.5 million
  SGLT2 inhibitor effects                      per person $  1,968   population $ 1033.9 million
  Utilities                                    per person $      2   population $    1.1 million
  Costs of care (base, dialysis)               per person $    514   population $  270.1 million
  Death after kidney failure (HR)              per person $    419   population $  220.2 million
  Baseline hazards (shape, scale, rate)        per person $  5,703   population $ 2995.3 million

$50,000 per QALY
  All inputs (EVPI)                            per person $    691   population $  363.0 million
  Renavex effects (kidney failure and death)   per person $    568   population $  298.2 million
  Renavex effect on kidney failure             per person $    565   population $  296.9 million
  Renavex effect on death                      per person $      0   population $    0.0 million
  Renavex extra annual cost                    per person $      0   population $    0.0 million
  SGLT2 inhibitor effects                      per person $     94   population $   49.2 million
  Utilities                                    per person $      0   population $    0.0 million
  Costs of care (base, dialysis)               per person $      0   population $    0.0 million
  Death after kidney failure (HR)              per person $      0   population $    0.0 million
  Baseline hazards (shape, scale, rate)        per person $     22   population $   11.6 million
```

---

## 78.3 Which uncertainties matter (30 min)

```r
# Day 78.3: population EVPPI by group of inputs, at $50,000 per QALY.
source("r/voi.R")
suppressPackageStartupMessages(library(ggplot2))
r <- read.csv("docs/m6_evppi.csv"); r <- r[r$k == 50000, ]; r$group <- factor(r$group, rev(r$group))
g <- ggplot(r, aes(population / 1e6, group, fill = group == "All inputs (EVPI)")) + geom_col() +
  scale_fill_manual(values = c(`TRUE` = "#9aa6bf", `FALSE` = "#4f9cf9"), guide = "none") +
  labs(x = "Population value of perfect information ($ millions), $50,000 per QALY", y = NULL, title = "Which uncertainty is worth resolving?") + theme_minimal(base_size = 12)
ggsave("figures/day78_evppi.png", g, width = 9.5, height = 4.8, dpi = 110)
cat("figures/day78_evppi.png written\n")
```

![Population EVPPI by group of inputs at $50,000 per QALY](figures/day78_evppi.png)

**At $50,000 per QALY**, almost all the value of information ($297 of $363 million) is in one input, Renavex's effect on kidney failure. Utilities, the costs of care, the hazard ratio after kidney failure and Renavex's own price are each worth nothing to learn. They are uncertain, but no plausible value changes the decision. The tornado (Day 71) suggested the same ranking. EVPPI adds what the tornado cannot: how much learning each input is worth, allowing for its full distribution and everything else's uncertainty.

**At $12,500**, value is spread more widely, because the decision turns on costs as well as effects. Partial EVPIs are not additive:

- Renavex's effects on kidney failure and on death are worth $3.1 billion and $3.3 billion separately, but $4.5 billion together;
- learning either one resolves much of the same decision uncertainty.

**Try it (15 min).** Compute the partial EVPI of Renavex's two effects across willingness to pay. Where is it worth most?

<details><summary>Solution</summary>

```r
# Day 78 Try it: the partial EVPI of Renavex's effects across willingness to pay. Where is it worth most?
source("r/voi.R")
ps <- read.csv("docs/m6_psa_draws.csv"); P <- read.csv("docs/m6_psa_inputs_draws.csv"); pf <- population_factor()
for (k in c(5000, 10000, 12500, 15000, 20000, 30000, 50000, 100000)) { nb <- nb_matrix(ps, k)
  e <- evppi(nb, P[c("renavex_kf_hr", "renavex_death_hr")])
  cat(sprintf("$%7s: Renavex effects $%6s per person ($%7.1f million); EVPI $%s\n", dollars(k), dollars(e), e * pf / 1e6, dollars(evpi(nb)))) }
```

```text
$  5,000: Renavex effects $ 7,988 per person ($ 4195.8 million); EVPI $11,200
$ 10,000: Renavex effects $ 9,357 per person ($ 4915.1 million); EVPI $11,663
$ 12,500: Renavex effects $ 8,655 per person ($ 4546.2 million); EVPI $10,573
$ 15,000: Renavex effects $ 7,340 per person ($ 3855.5 million); EVPI $8,929
$ 20,000: Renavex effects $ 5,123 per person ($ 2690.8 million); EVPI $6,169
$ 30,000: Renavex effects $ 2,219 per person ($ 1165.6 million); EVPI $2,711
$ 50,000: Renavex effects $   568 per person ($  298.2 million); EVPI $691
$100,000: Renavex effects $   368 per person ($  193.2 million); EVPI $407
```

The value of learning Renavex's effects follows the EVPI curve, peaking at $10,000 per QALY ($4.9 billion) and falling to $298 million at $50,000. Most of the EVPI at every willingness to pay is in these two inputs, so a research program would start there.

</details>

---

## 78.4 Sample information (40 min)

Perfect information is not on offer; a trial is. A new trial of Renavex against placebo with d kidney-failure events would estimate the log hazard ratio with variance of about 4/d. The EVSI regression method (Strong and colleagues, *Medical Decision Making*, 2015) works like EVPPI:

1. For each PSA draw, simulate the trial's estimate (the draw's true log HR plus sampling error).
2. Regress net benefit on that simulated estimate.

The fitted values are what a decision maker would expect after seeing such a trial.

```r
# Day 78.4-78.5: the expected value of sample information of a new trial of Renavex's effect on kidney failure,
# by number of kidney-failure events, and the expected net benefit of sampling (population EVSI - study cost;
# course costs: $5 million plus $50,000 per event).
source("r/voi.R")
ps <- read.csv("docs/m6_psa_draws.csv"); P <- read.csv("docs/m6_psa_inputs_draws.csv"); pf <- population_factor()
ev <- c(25, 50, 100, 200, 400, 800, 1600, 3200)
rows <- do.call(rbind, lapply(c(20000, 50000), function(k) { nb <- nb_matrix(ps, k)
  cap <- evppi(nb, P["renavex_kf_hr"])
  do.call(rbind, lapply(ev, function(d) { e <- evsi_kf_trial(nb, log(P$renavex_kf_hr), d)
    data.frame(k = k, events = d, evsi = e, evppi = cap, population_evsi = e * pf, cost = VOI$study_fixed + VOI$study_per_event * d) })) }))
rows$enbs <- rows$population_evsi - rows$cost
write.csv(rows, "docs/m6_evsi.csv", row.names = FALSE)
for (k in c(20000, 50000)) { r <- rows[rows$k == k, ]
  cat(sprintf("\n$%s per QALY (partial EVPI of the kidney-failure effect: $%s per person, $%.0f million population)\n", dollars(k), dollars(r$evppi[1]), r$evppi[1] * pf / 1e6))
  cat(sprintf("%8s%14s%18s%14s%14s\n", "events", "EVSI/person", "population EVSI", "study cost", "ENBS"))
  for (i in seq_len(nrow(r))) cat(sprintf("%8d%14s%15.1f M%11.1f M%11.1f M\n", r$events[i], dollars(r$evsi[i]), r$population_evsi[i] / 1e6, r$cost[i] / 1e6, r$enbs[i] / 1e6))
  b <- r[which.max(r$enbs), ]
  cat(sprintf("best size: %d events (ENBS $%.1f million)\n", b$events, b$enbs / 1e6)) }
```

```text

$20,000 per QALY (partial EVPI of the kidney-failure effect: $3,530 per person, $1854 million population)
  events   EVSI/person   population EVSI    study cost          ENBS
      25            96           50.4 M        6.2 M       44.1 M
      50           327          171.5 M        7.5 M      164.0 M
     100           748          392.9 M       10.0 M      382.9 M
     200         1,382          725.9 M       15.0 M      710.9 M
     400         2,090         1098.0 M       25.0 M     1073.0 M
     800         2,663         1398.6 M       45.0 M     1353.6 M
    1600         3,044         1598.9 M       85.0 M     1513.9 M
    3200         3,257         1711.0 M      165.0 M     1546.0 M
best size: 3200 events (ENBS $1546.0 million)

$50,000 per QALY (partial EVPI of the kidney-failure effect: $565 per person, $297 million population)
  events   EVSI/person   population EVSI    study cost          ENBS
      25             0            0.0 M        6.2 M       -6.2 M
      50             0            0.0 M        7.5 M       -7.5 M
     100            30           15.8 M       10.0 M        5.8 M
     200            70           36.7 M       15.0 M       21.7 M
     400           158           83.1 M       25.0 M       58.1 M
     800           282          148.3 M       45.0 M      103.3 M
    1600           383          200.9 M       85.0 M      115.9 M
    3200           458          240.4 M      165.0 M       75.4 M
best size: 1600 events (ENBS $115.9 million)
```

EVSI rises with trial size toward the partial EVPI ($565 per person at $50,000), with diminishing returns. A trial with 25–50 events would almost never change the decision, so it is worth nothing; 1,600 events capture two-thirds of the partial EVPI.

---

## 78.5 The best trial size (25 min)

```r
# Day 78.5: population EVSI, study cost and expected net benefit of sampling by trial size, $50,000 per QALY.
source("r/voi.R")
suppressPackageStartupMessages(library(ggplot2))
r <- read.csv("docs/m6_evsi.csv"); r <- r[r$k == 50000, ]
d <- rbind(data.frame(events = r$events, what = "population EVSI", value = r$population_evsi), data.frame(events = r$events, what = "study cost", value = r$cost),
           data.frame(events = r$events, what = "ENBS", value = r$enbs))
g <- ggplot(d, aes(events, value / 1e6, colour = what)) + geom_line(linewidth = 1) + geom_point() + scale_x_log10() +
  scale_colour_manual(values = c(`population EVSI` = "#4f9cf9", `study cost` = "#9aa6bf", ENBS = "#e5484d")) +
  labs(x = "Kidney-failure events in the new trial (log scale)", y = "$ millions", colour = NULL,
       title = "A new trial of Renavex's effect on kidney failure, at $50,000 per QALY") + theme_minimal(base_size = 12) + theme(legend.position = "bottom")
ggsave("figures/day78_enbs.png", g, width = 9, height = 4.8, dpi = 110)
cat("figures/day78_enbs.png written\n")
```

![Population EVSI, study cost and ENBS by trial size](figures/day78_enbs.png)

The expected net benefit of sampling is the population EVSI minus the study's cost (course values: $5 million plus $50,000 per kidney-failure event). At $50,000 per QALY it peaks at about 1,600 events ($116 million), and the study is worth doing from about 100 events up. At $20,000 the value is more than ten times larger and keeps rising across the range tested, so a larger study would be worth even more.

Three cautions before anyone funds this trial:

- **Adoption:** the value is realized only if decisions change with the result.
- **Time:** a trial of 1,600 events takes years, during which patients are treated under current information.
- **Bias:** EVSI assumes the new trial measures the same effect without bias.

---

## 78.6 Value from noise (20 min)

**Bug of the day.** Partial EVPI estimated with a regression flexible enough to follow every wiggle in the PSA sample. Test it on an input that cannot matter: a column of random numbers. Do it at $12,500 per QALY, where the decision is close.

```r
# Day 78.6 bug of the day: partial EVPI estimated with a regression that follows every wiggle. Test it on an
# input that cannot matter: a column of pure noise. At $12,500 per QALY, where the decision is closest.
source("r/voi.R")
ps <- read.csv("docs/m6_psa_draws.csv"); nb <- nb_matrix(ps, 12500)                      # where the decision is close
set.seed(78); noise <- data.frame(noise = runif(nrow(nb)))
ref <- which.max(colMeans(nb))
wiggly <- function(span) { G <- sapply(seq_len(ncol(nb)), function(j) if (j == ref) rep(0, nrow(nb)) else {
  d <- nb[, j] - nb[, ref]; if (var(d) < 1e-9) rep(mean(d), nrow(nb)) else fitted(loess(d ~ noise, data = noise, span = span, degree = 2)) })
  max(0, mean(apply(G, 1, max)) - max(colMeans(G))) }
cat(sprintf("EVPI (all inputs): $%s per person\n", dollars(evpi(nb))))
cat(sprintf("partial EVPI of pure noise, GAM with smoothing chosen by REML (right): $%s\n", dollars(evppi(nb, noise))))
for (s in c(0.5, 0.1, 0.02)) cat(sprintf("partial EVPI of pure noise, loess with span %.2f (bug as the span shrinks): $%s\n", s, dollars(wiggly(s))))
```

```text
EVPI (all inputs): $10,573 per person
partial EVPI of pure noise, GAM with smoothing chosen by REML (right): $0
partial EVPI of pure noise, loess with span 0.50 (bug as the span shrinks): $146
partial EVPI of pure noise, loess with span 0.10 (bug as the span shrinks): $897
partial EVPI of pure noise, loess with span 0.02 (bug as the span shrinks): $2,757
```

The GAM, with its smoothness chosen by REML, correctly finds no value in noise. A loess with a small span finds $2,757 per person, about a quarter of the EVPI. That is pure overfitting: each fitted value is close to its own draw's net benefit, so max-of-fitted behaves like max-of-draws. A regression-based EVPPI should always be tested on an input known to be irrelevant.

---

## 78.7 Truth check (20 min)

Suppose the true Renavex effects (HR 0.698 for kidney failure, 0.887 for death) were learned. What would the regression predict the decision would be?

```r
# Day 78 truth check: suppose the true Renavex effects (HR 0.698 for kidney failure, 0.887 for death) were
# learned. What does the regression predict the decision would be, and is it the truly best option?
source("r/voi.R")
ps <- read.csv("docs/m6_psa_draws.csv"); P <- read.csv("docs/m6_psa_inputs_draws.csv"); ti <- true_inputs(trial_load())
true_phi <- data.frame(renavex_kf_hr = exp(ti$p$kf_beta[["rx"]]), renavex_death_hr = exp(ti$p$death_beta[["rx"]]))
for (k in c(10000, 12500, 50000)) {
  nb <- nb_matrix(ps, k); ref <- which.max(colMeans(nb))
  pred <- sapply(seq_len(ncol(nb)), function(j) if (j == ref) 0 else {
    f <- mgcv::gam(y ~ s(renavex_kf_hr) + s(renavex_death_hr), data = cbind(y = nb[, j] - nb[, ref], P), method = "REML"); predict(f, true_phi) })
  cat(sprintf("$%7s: decision now %-36s with the true Renavex effects known: %s\n", dollars(k), colnames(nb)[ref], colnames(nb)[which.max(pred)]))
}
cat("(truth best at $10,000 and above: the combination; Day 77)\n")
```

```text
$ 10,000: decision now SGLT2 inhibitor (generic)            with the true Renavex effects known: Renavex + SGLT2 inhibitor (generic)
$ 12,500: decision now Renavex + SGLT2 inhibitor (generic)  with the true Renavex effects known: Renavex + SGLT2 inhibitor (generic)
$ 50,000: decision now Renavex + SGLT2 inhibitor (generic)  with the true Renavex effects known: Renavex + SGLT2 inhibitor (generic)
(truth best at $10,000 and above: the combination; Day 77)
```

At $10,000 per QALY, learning the true effects switches the decision from the generic SGLT2 inhibitor to the combination, which is the truly best option (Day 77's truth check). At $12,500 and $50,000 the decision is already right and stays so. Information has value exactly when it would change what we do, which is what the EVPPI calculation formalizes.

---

## 78.8 Mini-project: research priorities (40 min)

```r
# Day 78.7 mini-project: a research-prioritization brief - which uncertainties are worth resolving, and with
# what kind of study.
source("r/voi.R")
r <- read.csv("docs/m6_evppi.csv"); s <- read.csv("docs/m6_evsi.csv"); r50 <- r[r$k == 50000, ]; r12 <- r[r$k == 12500, ]
b <- s[s$k == 50000, ][which.max(s$enbs[s$k == 50000]), ]
txt <- c("# Research priorities for Renavex (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  "Partial expected value of perfect information, Ontario and Quebec public plans (10-year decision, 1.5%):", "",
  "| Uncertainty | Population value at $50,000 per QALY | at $12,500 per QALY |", "|---|---:|---:|",
  sprintf("| %s | $%.1f million | $%.1f million |", r50$group, r50$population / 1e6, r12$population[match(r50$group, r12$group)] / 1e6), "",
  sprintf("At $50,000 per QALY the decision (the combination) is fairly secure: perfect information on everything is worth $%.0f million, almost all of it from Renavex's effect on kidney failure. A new trial with %d kidney-failure events has an expected net benefit of $%.0f million after its cost of $%.0f million.",
          r50$population[1] / 1e6, b$events, b$enbs / 1e6, b$cost / 1e6),
  "", "Near $12,500 per QALY, where the decision between the generic SGLT2 inhibitor and the combination is closest, the value of information is many times larger; there it is spread across Renavex's effects, its price and the costs of care.",
  "", "Caveats: the population and decision lifetime are course assumptions; EVSI assumes the new trial measures the same effect without bias; the value is realized only if decisions change in response to the results.")
writeLines(txt, "docs/m6_research_priorities.md")
cat(sprintf("docs/m6_research_priorities.md written (%d lines)\n", length(txt)))
```

```markdown
# Research priorities for Renavex (course scenario)

*Renavex, its trial and all course values are invented.*

Partial expected value of perfect information, Ontario and Quebec public plans (10-year decision, 1.5%):

| Uncertainty | Population value at $50,000 per QALY | at $12,500 per QALY |
|---|---:|---:|
| All inputs (EVPI) | $363.0 million | $5553.7 million |
| Renavex effects (kidney failure and death) | $298.2 million | $4546.2 million |
| Renavex effect on kidney failure | $296.9 million | $3055.4 million |
| Renavex effect on death | $0.0 million | $3276.7 million |
| Renavex extra annual cost | $0.0 million | $448.5 million |
| SGLT2 inhibitor effects | $49.2 million | $1033.9 million |
| Utilities | $0.0 million | $1.1 million |
| Costs of care (base, dialysis) | $0.0 million | $270.1 million |
| Death after kidney failure (HR) | $0.0 million | $220.2 million |
| Baseline hazards (shape, scale, rate) | $11.6 million | $2995.3 million |

At $50,000 per QALY the decision (the combination) is fairly secure: perfect information on everything is worth $363 million, almost all of it from Renavex's effect on kidney failure. A new trial with 1600 kidney-failure events has an expected net benefit of $116 million after its cost of $85 million.

Near $12,500 per QALY, where the decision between the generic SGLT2 inhibitor and the combination is closest, the value of information is many times larger; there it is spread across Renavex's effects, its price and the costs of care.

Caveats: the population and decision lifetime are course assumptions; EVSI assumes the new trial measures the same effect without bias; the value is realized only if decisions change in response to the results.
```

> **Why it matters at work:** research funders and HTA agencies increasingly use EVPPI and EVSI to decide what evidence to require or fund. Examples include research funders in the UK and coverage-with-evidence arrangements. The regression methods make this feasible from a model's existing PSA, which is why reviewers now expect it.
>
> **Where you'll meet this:** Strong, Oakley and Brennan on regression-based partial EVPI (*Medical Decision Making* 2014); Strong and colleagues on EVSI (*Medical Decision Making* 2015); the ISPOR Value of Information Task Force reports (2020); the voi and BCEA R packages

---

## 78.9 Check it in Python, save your work (25 min)

A different estimator: bin the draws by Renavex's kidney-failure HR (50 equal-sized bins) and average net benefit within each bin.

```python
"""Day 78: partial EVPI of Renavex's effect on kidney failure by a simple binning estimator (50 bins of equal
size), compared with R's GAM estimate."""

import numpy as np
import pandas as pd

ps = pd.read_csv("docs/m6_psa_draws.csv")
P = pd.read_csv("docs/m6_psa_inputs_draws.csv")
r = pd.read_csv("docs/m6_evppi.csv")
w = ps.pivot(index="draw", columns="option", values=["cost", "qaly"])
for k in (12500, 50000):
    nb = (k * w["qaly"] - w["cost"]).to_numpy()
    bins = pd.qcut(P.renavex_kf_hr, 50, labels=False).to_numpy()
    cond = np.array([nb[bins == b].mean(axis=0) for b in range(50)])
    e = cond.max(axis=1).mean() - nb.mean(axis=0).max()
    gam = r[(r.k == k) & (r.group == "Renavex effect on kidney failure")].evppi.iloc[0]
    print(f"${k:>7,}: binning {e:,.0f} vs GAM {gam:,.0f} per person")
```

```text
$ 12,500: binning 5,896 vs GAM 5,817 per person
$ 50,000: binning 556 vs GAM 565 per person
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 78: partial EVPI by GAM regression, EVSI of a new trial, expected net benefit of sampling"
```

### Day 78 checklist

- [ ] I estimate partial EVPI by regressing incremental net benefit on the inputs of interest
- [ ] I know partial EVPIs are not additive, and compute them for meaningful groups
- [ ] I estimate the EVSI of a proposed study and the expected net benefit of sampling across study sizes
- [ ] I test a regression-based VOI method on an irrelevant input to catch overfitting
- [ ] I state what VOI assumes: adoption, timing and an unbiased new study

## Bloc français (30 min)

**Thème : la valeur de l'information partielle et de l'échantillon.**

> À 50 000 $ par AVAQ, presque toute la valeur de l'information se trouve dans un seul paramètre : l'effet de Renavex sur l'insuffisance rénale. Un nouvel essai comptant environ 1 600 événements aurait un bénéfice net attendu de 116 millions de dollars, après son coût. Les utilités et les coûts des soins ne valent rien à étudier pour cette décision.

| Français | English |
|---|---|
| la valeur attendue de l'information parfaite partielle (VAIPP) | partial EVPI |
| la valeur attendue de l'information de l'échantillon (VAIE) | expected value of sample information |
| le bénéfice net attendu de l'échantillonnage | expected net benefit of sampling |
| le modèle additif généralisé | the generalized additive model |
| la régression non paramétrique | nonparametric regression |
| le surajustement | overfitting |
| la taille optimale de l'étude | the optimal study size |
| le coût de l'étude | the study cost |
| les rendements décroissants | diminishing returns |
| l'essai à venir | the future trial |
| la priorité de recherche | the research priority |
| non additif | non-additive |

**Exercices**

1. Translate: "Information has value only when it could change the decision."
2. Translate: « Une régression trop souple trouve de la valeur dans du bruit. »
3. In three French sentences, recommend a research priority for Renavex to a funder.

<details><summary>Réponses</summary>

1. *L'information n'a de valeur que si elle peut changer la décision.*
2. "An overly flexible regression finds value in noise."
3. Example: *La principale incertitude est l'effet de Renavex sur l'insuffisance rénale. Un essai d'environ 1 600 événements aurait un bénéfice net attendu de 116 millions de dollars à 50 000 $ par AVAQ. Les études sur les utilités ou les coûts des soins ne changeraient pas la décision et ne sont pas prioritaires.*

</details>

---

# DAY 79 — Validation and Verification

A model can be wrong in two ways. **Verification** asks whether it calculates what it was meant to calculate: did we build the model right? **Validation** asks whether what it calculates describes reality: did we build the right model? Module 6 has checked both throughout. Today you organize the evidence the way reviewers expect:

- a battery of black-box tests under the five domains of the TECH-VER checklist;
- a validation summary under the four parts AdViSHE covers;
- the reproduction of a published model from its methods alone.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 79.1 Verification and validation |
| 0:25 – 1:10 | 79.2 Black-box tests |
| 1:10 – 1:25 | Break |
| 1:25 – 1:45 | 79.3 What the tests found |
| 1:45 – 2:30 | 79.4 Reproducing a published model |
| 2:30 – 2:45 | Break |
| 2:45 – 3:05 | 79.5 Conventions decide the last digits |
| 3:05 – 3:30 | 79.6 Validation status |
| 3:30 – 3:50 | 79.7 A check that cannot fail |
| 3:50 – 4:10 | 79.8 Truth check |
| 4:10 – 4:45 | 79.9 Mini-project: the V&V section |
| 4:45 – 5:00 | 79.10 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 79.1 Verification and validation (25 min)

Two published tools structure the work:

- **TECH-VER** (Büyükkaramikli and colleagues, *PharmacoEconomics* 2019) is a verification checklist in five domains: input calculations; event-state (patient flow) calculations; result calculations; uncertainty analysis calculations; and other overall checks such as validity or the interface.
- **AdViSHE** (Vemer and colleagues, *PharmacoEconomics* 2016) is a validation-assessment tool in which modellers report their validation efforts systematically. It has 13 items covering the conceptual model, the input data, the implemented software and the model outcomes.

Both assume a reviewer can open the model and its documentation, which is why CDA-AMC asks for unlocked, executable models (Day 70).

---

## 79.2 Black-box tests (45 min)

A black-box test changes the inputs in a way whose consequence is known in advance, then checks the answer. Examples:

- with no death hazard, nobody dies;
- with utilities of 1, QALYs equal life-years;
- a drug with no effect and no cost equals standard care.

Such tests need no knowledge of the code, which is why reviewers use them.

```r
# ---------------------------------------------------------------- black-box tests (TECH-VER domains)
# Each test changes the inputs in a way whose consequence is known in advance, and checks the model's
# answer. Returns one row per test.
techver_tests <- function(inp, tr) {
  out <- list()
  add <- function(domain, test, expected, ok, detail) out[[length(out) + 1]] <<- data.frame(domain = domain, test = test, expected = expected, pass = ok, detail = detail)
  base <- run_inputs(inp)
  # 1 input calculations
  P <- read.csv("docs/m6_psa_inputs_draws.csv")
  z <- abs(mean(P$u_kf) - inp$u[["kf"]]) / (sd(P$u_kf) / sqrt(nrow(P)))
  add("1 inputs", "PSA draws reproduce the point estimate (utility after KF)", "mean of draws within 3 MC SE of the point", z < 3, sprintf("%.2f MC SE", z))
  b <- beta_par(0.6, 0.05); g <- gamma_par(63000, 1600)
  add("1 inputs", "method of moments returns the target mean and SE", "beta(0.6, 0.05), gamma(63,000, 1,600)",
      abs(b[["a"]] / sum(b) - 0.6) < 1e-12 && abs(sqrt(g[["shape"]]) / g[["rate"]] - 1600) < 1e-9, "exact")
  # 2 event-state (patient flow) calculations
  m <- markov_model(inp$p, data.frame(rx = 0, age10 = inp$cells$age10, egfr10 = inp$cells$egfr10), weights = inp$cells$weight)
  add("2 patient flow", "every trace row sums to 1", "max |sum - 1| < 1e-12", max(abs(m$CKD + m$KF_first + m$KF_later + m$Dead - 1)) < 1e-12,
      sprintf("%.1e", max(abs(m$CKD + m$KF_first + m$KF_later + m$Dead - 1))))
  q <- inp; q$p$death_rate <- 1e-12
  m0 <- markov_model(q$p, data.frame(rx = 0, age10 = 0, egfr10 = 0), horizon = 10)
  add("2 patient flow", "no death hazard: nobody dies", "dead share 0 after 10 years", tail(m0$Dead, 1) < 1e-9, sprintf("%.1e", tail(m0$Dead, 1)))
  q <- inp; q$p$kf_scale <- 1e-15
  m1 <- markov_model(q$p, data.frame(rx = 0, age10 = 0, egfr10 = 0))
  add("2 patient flow", "no kidney-failure hazard: KF state stays empty", "KF share 0 throughout", max(m1$KF_later) < 1e-9, sprintf("%.1e", max(m1$KF_later)))
  q <- set_input(set_input(inp, "kf_rx", 1, tr), "death_rx", 1, tr); q$k[["renavex"]] <- 0; r <- run_inputs(q)
  add("2 patient flow", "Renavex with no effect and no cost equals standard care", "identical QALYs and costs",
      abs(r$qaly[4] - r$qaly[1]) < 1e-12 && abs(r$cost[4] - r$cost[1]) < 1e-6, sprintf("%.1e QALYs", abs(r$qaly[4] - r$qaly[1])))
  sm <- stratified_model(inp$p, inp$cells, inp$options, inp$u, inp$k)$results
  add("2 patient flow", "weighted cohorts in one call = cohorts run one at a time (Day 70)", "costs equal to $0.000001", max(abs(sm$cost - base$cost)) < 1e-6,
      sprintf("$%.1e", max(abs(sm$cost - base$cost))))
  # 3 result calculations
  q <- inp; q$u[] <- 1; r <- run_inputs(q)
  add("3 results", "utilities of 1: QALYs equal life-years", "QALY = LY for every option", max(abs(r$qaly - r$ly)) < 1e-12, sprintf("%.1e", max(abs(r$qaly - r$ly))))
  q <- inp; q$k[["base"]] <- 0; q$k[["dialysis"]] <- 0; q$options$annual_cost <- 0; r <- run_inputs(q)
  add("3 results", "only Renavex's cost: cost = Renavex cost x life-years", "for Renavex; 0 for standard care",
      abs(r$cost[4] - inp$k[["renavex"]] * r$ly[4]) < 1e-6 && r$cost[1] == 0, sprintf("$%.1e", abs(r$cost[4] - inp$k[["renavex"]] * r$ly[4])))
  r0 <- run_inputs(inp, rate = 0); w <- cycle_weights(420, 1 / 12)
  add("3 results", "no discounting: life-years = trapezoid area of the trace", "equal to 1e-9", abs(r0$ly[1] - sum(w * (1 - m$Dead))) < 1e-9, sprintf("%.1e", abs(r0$ly[1] - sum(w * (1 - m$Dead)))))
  hi <- run_inputs(set_input(inp, "c_renavex", 3000, tr))
  add("3 results", "a higher Renavex cost raises Renavex options' costs only", "Renavex options up, others unchanged",
      all(hi$cost[c(4, 5)] > base$cost[c(4, 5)]) && max(abs(hi$cost[1:3] - base$cost[1:3])) < 1e-9, "monotone")
  st <- run_inputs(set_input(inp, "kf_rx", 0.6, tr))
  add("3 results", "a stronger Renavex effect adds QALYs to Renavex options", "QALYs up", all(st$qaly[c(4, 5)] > base$qaly[c(4, 5)]), "monotone")
  # 4 uncertainty analysis calculations
  ac <- read.csv("docs/m6_ceac.csv")
  add("4 uncertainty", "acceptability curves add to 1 at every willingness to pay", "sum = 1", max(abs(tapply(ac$probability, ac$k, sum) - 1)) < 1e-12, "61 values")
  ev <- read.csv("docs/m6_evppi.csv")
  add("4 uncertainty", "0 <= partial EVPI <= EVPI for every group", "inequality holds", all(sapply(split(ev, ev$k), function(e) all(e$evppi >= 0 & e$evppi <= e$evppi[1] + 1e-6))), "3 values of k")
  d1 <- run_psa_m6(psa_draws(inp, 3, seed = 9), cores = 1); d2 <- run_psa_m6(psa_draws(inp, 3, seed = 9), cores = 1)
  add("4 uncertainty", "the same seed reproduces the PSA exactly", "identical results", identical(d1, d2), "3 draws")
  # 5 overall checks
  mv <- read.csv("docs/m6_microsim_verification.csv"); mo <- markov_options(tr, inp$p, inp$options[2, ], inp$u, inp$k)
  add("5 overall", "microsimulation mean = cohort model (Day 74)", "within 3 MC SE", abs(mv$qaly_sglt2[3] - mo$qaly) < 3 * mv$se_qaly[3], sprintf("%.1f MC SE", abs(mv$qaly_sglt2[3] - mo$qaly) / mv$se_qaly[3]))
  cr <- read.csv("capstone/m6a_output/markov_results.csv")
  add("5 overall", "R model = Day 70 capstone results (Excel matched to the cent there)", "costs equal to $0.01", max(abs(cr$cost - base$cost)) < 0.01, sprintf("$%.1e", max(abs(cr$cost - base$cost))))
  do.call(rbind, out)
}
```

```r
# Day 79.2-79.3: black-box verification tests of the Renavex model, organised by the five TECH-VER domains.
source("r/validation.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
tv <- techver_tests(inp, tr)
write.csv(tv, "docs/m6_techver.csv", row.names = FALSE)
for (i in seq_len(nrow(tv))) cat(sprintf("%-15s %-70s %-5s %s\n", tv$domain[i], tv$test[i], ifelse(tv$pass[i], "PASS", "FAIL"), tv$detail[i]))
cat(sprintf("\n%d of %d tests pass\n", sum(tv$pass), nrow(tv)))
```

```text
1 inputs        PSA draws reproduce the point estimate (utility after KF)              PASS  0.67 MC SE
1 inputs        method of moments returns the target mean and SE                       PASS  exact
2 patient flow  every trace row sums to 1                                              PASS  2.2e-16
2 patient flow  no death hazard: nobody dies                                           PASS  2.5e-11
2 patient flow  no kidney-failure hazard: KF state stays empty                         PASS  6.5e-15
2 patient flow  Renavex with no effect and no cost equals standard care                PASS  0.0e+00 QALYs
2 patient flow  weighted cohorts in one call = cohorts run one at a time (Day 70)      PASS  $2.9e-11
3 results       utilities of 1: QALYs equal life-years                                 PASS  0.0e+00
3 results       only Renavex's cost: cost = Renavex cost x life-years                  PASS  $0.0e+00
3 results       no discounting: life-years = trapezoid area of the trace               PASS  0.0e+00
3 results       a higher Renavex cost raises Renavex options' costs only               PASS  monotone
3 results       a stronger Renavex effect adds QALYs to Renavex options                PASS  monotone
4 uncertainty   acceptability curves add to 1 at every willingness to pay              PASS  61 values
4 uncertainty   0 <= partial EVPI <= EVPI for every group                              PASS  3 values of k
4 uncertainty   the same seed reproduces the PSA exactly                               PASS  3 draws
5 overall       microsimulation mean = cohort model (Day 74)                           PASS  0.2 MC SE
5 overall       R model = Day 70 capstone results (Excel matched to the cent there)    PASS  $4.7e-10

17 of 17 tests pass
```

---

## 79.3 What the tests found (20 min)

All 17 pass. That is the expected outcome for a model whose pieces were tested as they were built (Days 61–78). The battery is cheap to rerun, so it belongs in the build: any later change that breaks patient flow, counting or the PSA shows up at once.

Some tests check the code against known answers. Others (the last two) compare with stored results from earlier days: the microsimulation and the Day 70 capstone, whose Excel replica matched R to the cent. Those comparisons must be rerun whenever an input changes; 79.8 shows why.

---

## 79.4 Reproducing a published model (45 min)

Reproduction is the strongest test of a model's documentation: can someone else rebuild it from what was published? The classic teaching case is Chancellor and colleagues' HIV model (1997): zidovudine alone against zidovudine plus lamivudine. It is set out in Briggs, Claxton and Sculpher's textbook as Exercise 2.5, with a published ICER of £6,276 per life-year gained.

- **States:** four (CD4 200–500; CD4 under 200; AIDS; death).
- **Transitions:** annual cycles over 20 years, with transition probabilities from cohort counts.
- **Treatment:** a relative risk of 0.509 on every progression while on lamivudine, which is given for two years.
- **Costs:** 1995 pounds, discounted at 6%; life-years undiscounted.

```r
# ---------------------------------------------------------------- reproducing a published model
# Chancellor and colleagues' HIV model (zidovudine monotherapy vs zidovudine + lamivudine), as set out in
# Briggs, Claxton and Sculpher's Exercise 2.5 (inputs as given in the rdecision package's vignette).
# States A (CD4 200-500), B (CD4 < 200), C (AIDS), D (death); annual cycles, 20 years; lamivudine for the
# first two years; transition counts from the Chelsea and Westminster cohort; relative risk 0.509 on every
# progression; costs in 1995 pounds discounted at 6%, life-years undiscounted.
# counting: "end" counts the cohort after each cycle's transitions (the textbook's convention), "start"
# before them, "trapezoid" averages the two (half-cycle correction).
HIV <- list(counts = matrix(c(1251, 350, 116, 17, 0, 731, 512, 15, 0, 0, 1312, 437, 0, 0, 0, 1), 4, byrow = TRUE),
            direct = c(1701, 1774, 6948), community = c(1055, 1278, 2059), azt = 2278, lam = 2087, rr = 0.509,
            years_combo = 2, cycles = 20, cost_rate = 0.06)

hiv_model <- function(combo, cfg = HIV, counting = "end", lam = cfg$lam, years_combo = cfg$years_combo) {
  P <- cfg$counts / rowSums(cfg$counts)
  comb <- P * cfg$rr; diag(comb) <- 0; diag(comb) <- 1 - rowSums(comb); comb[4, ] <- c(0, 0, 0, 1)
  m <- c(1, 0, 0, 0); ly <- cost <- 0
  for (t in seq_len(cfg$cycles)) {
    on <- combo && t <= years_combo
    before <- m; m <- drop(m %*% (if (on) comb else P))
    s <- switch(counting, end = m, start = before, trapezoid = (before + m) / 2)
    disc <- (1 + cfg$cost_rate)^-(if (counting == "start") t - 1 else t)
    ly <- ly + sum(s[1:3])
    cost <- cost + sum(s[1:3] * (cfg$direct + cfg$community + cfg$azt + if (on) lam else 0)) * disc
  }
  c(ly = ly, cost = cost)
}
```

```r
# Day 79.4-79.5: reproduce a published model - Chancellor's HIV model as in Briggs, Claxton and Sculpher
# (Exercise 2.5): published ICER 6,276 pounds per life-year gained.
source("r/validation.R")
rows <- list()
for (cn in c("end", "start", "trapezoid")) for (lam in c(2086, 2087)) {
  a <- hiv_model(FALSE, counting = cn, lam = lam); b <- hiv_model(TRUE, counting = cn, lam = lam)
  rows[[length(rows) + 1]] <- data.frame(counting = cn, lamivudine_cost = lam, ly_mono = a[["ly"]], ly_comb = b[["ly"]], cost_mono = a[["cost"]], cost_comb = b[["cost"]],
                                         icer = (b[["cost"]] - a[["cost"]]) / (b[["ly"]] - a[["ly"]]))
}
r <- do.call(rbind, rows); r$diff_from_published <- r$icer - 6276
write.csv(r, "docs/m6_hiv_reproduction.csv", row.names = FALSE)
P <- HIV$counts / rowSums(HIV$counts)
cat("monotherapy transition matrix (rows from, columns to):\n"); print(round(P, 3))
cat(sprintf("\n%-10s%8s%10s%10s%12s%12s%10s%12s\n", "counting", "lam", "LY mono", "LY comb", "cost mono", "cost comb", "ICER", "vs 6,276"))
for (i in seq_len(nrow(r))) cat(sprintf("%-10s%8d%10.3f%10.3f%12s%12s%10s%+12.0f\n", r$counting[i], r$lamivudine_cost[i], r$ly_mono[i], r$ly_comb[i],
                                        dollars(r$cost_mono[i]), dollars(r$cost_comb[i]), dollars(r$icer[i]), r$diff_from_published[i]))
cat("(rdecision's reproduction, end-of-cycle counting: 7.991 / 8.94 life-years, 44,663 / 50,607 pounds, ICER 6,264)\n")
```

```text
monotherapy transition matrix (rows from, columns to):
      [,1]  [,2]  [,3]  [,4]
[1,] 0.721 0.202 0.067 0.010
[2,] 0.000 0.581 0.407 0.012
[3,] 0.000 0.000 0.750 0.250
[4,] 0.000 0.000 0.000 1.000

counting       lam   LY mono   LY comb   cost mono   cost comb      ICER    vs 6,276
end           2086     7.991     8.937      44,663      50,601     6,275          -1
end           2087     7.991     8.937      44,663      50,603     6,277          +1
start         2086     8.959     9.896      49,592      55,755     6,579        +303
start         2087     8.959     9.896      49,592      55,757     6,581        +305
trapezoid     2086     8.475     9.417      45,724      51,600     6,241         -35
trapezoid     2087     8.475     9.417      45,724      51,602     6,243         -33
(rdecision's reproduction, end-of-cycle counting: 7.991 / 8.94 life-years, 44,663 / 50,607 pounds, ICER 6,264)
```

With end-of-cycle counting and a lamivudine cost of £2,087, the reproduction gives 7.991 and 8.937 life-years, £44,663 and £50,603, and an ICER of £6,277, one pound from the published £6,276. The R package rdecision's independent reproduction reports £6,264.

---

## 79.5 Conventions decide the last digits (20 min)

The same model with different conventions gives a different ICER:

| Convention | ICER |
|---|---|
| End-of-cycle counting (the published convention) | £6,275–£6,277 |
| Start-of-cycle counting | £6,581 |
| Half-cycle correction | £6,243 |

The lamivudine price (£2,086 in one source, £2,087 in another) moves it by £2. None of these is a bug; each is a convention the methods section must state. A reproduction that does not match is usually a convention, not an error, but you only know after finding which.

**Try it (15 min).** Misread the methods: give lamivudine (and its effect) for all 20 years instead of 2, or for 5.

<details><summary>Solution</summary>

```r
# Day 79 Try it: misread the methods - lamivudine given for all 20 years instead of 2, or the relative risk
# applied for all 20 years. How far does the ICER move from the published 6,276?
source("r/validation.R")
a <- hiv_model(FALSE)
for (s in list(list("as published (2 years)", 2), list("lamivudine and its effect for 20 years", 20), list("for 5 years", 5))) {
  b <- hiv_model(TRUE, years_combo = s[[2]])
  cat(sprintf("%-40s LY gain %.3f; cost increase %s; ICER %s pounds per LY\n", s[[1]], b[["ly"]] - a[["ly"]], dollars(b[["cost"]] - a[["cost"]]),
              dollars((b[["cost"]] - a[["cost"]]) / (b[["ly"]] - a[["ly"]]))))
}
cat("Reproducing a model is mostly reading its methods correctly: the code is the easy part.\n")
```

```text
as published (2 years)                   LY gain 0.946; cost increase 5,939; ICER 6,277 pounds per LY
lamivudine and its effect for 20 years   LY gain 5.887; cost increase 35,187; ICER 5,977 pounds per LY
for 5 years                              LY gain 2.304; cost increase 14,357; ICER 6,232 pounds per LY
Reproducing a model is mostly reading its methods correctly: the code is the easy part.
```

Twenty years of lamivudine gives 5.9 life-years gained instead of 0.9, at £35,000 instead of £6,000. The ICER (£5,977) happens to stay close, which is exactly why matching only the ICER is a weak test. Compare life-years and costs by arm, and the trace if it was published.

</details>

---

## 79.6 Validation status (25 min)

```r
# Day 79.6: the validation status of the Renavex model, organised by the four parts AdViSHE covers -
# conceptual model, input data, implemented software, model outcomes - with the evidence from this module.
source("r/validation.R")
tv <- read.csv("docs/m6_techver.csv"); cal <- read.csv("docs/m6_calibration.csv"); s <- read.csv("docs/m6_psm_vs_stm.csv")
v <- data.frame(part = c("Conceptual model", "Conceptual model", "Input data", "Input data", "Implemented software", "Implemented software", "Implemented software",
                         "Model outcomes", "Model outcomes", "Model outcomes"),
  check = c("structure chosen and justified against alternatives", "face validity of the structure with clinical experts",
            "inputs estimated from the trial with stated methods and uncertainty", "inputs compared with external sources",
            "black-box tests (TECH-VER domains)", "independent implementations agree", "code tested automatically",
            "cross-validation against another model structure", "external validation against data not used to build the model", "predictive validation"),
  evidence = c("Day 61 structure memo; Day 69 PSM vs state-transition memo", "not done (course: no clinicians); planned for the dossier (Day 100)",
               "Days 42-49 fits; Day 71 input table with sources and clustered SEs", "Day 71: trial utilities above the truth's - would need published values",
               sprintf("%d of %d tests pass (Day 79)", sum(tv$pass), nrow(tv)), "R = Excel to the cent (Day 70); R = Python (every day); microsimulation = cohort (Day 74); engine = Markov (Day 66)",
               "r/tests/test_econ.R and pytest run with every build",
               sprintf("partitioned survival models give QALY gains %.2f-%.2f vs %.2f (Day 69)", min(s$qaly_gain[1:2]), max(s$qaly_gain[1:2]), s$qaly_gain[3]),
               sprintf("registry targets: trial-fitted model outside %d of 8 intervals; calibrated inside all (Day 67)", sum(cal$trial_model < cal$low | cal$trial_model > cal$high)),
               "not possible yet: Renavex has no long-term outcome data"),
  status = c("done", "not done", "done", "partly", "done", "done", "done", "done", "done (with a finding)", "not possible"))
write.csv(v, "docs/m6_validation_status.csv", row.names = FALSE)
for (i in seq_len(nrow(v))) cat(sprintf("%-22s %-60s %s\n", v$part[i], v$check[i], v$status[i]))
```

```text
Conceptual model       structure chosen and justified against alternatives          done
Conceptual model       face validity of the structure with clinical experts         not done
Input data             inputs estimated from the trial with stated methods and uncertainty done
Input data             inputs compared with external sources                        partly
Implemented software   black-box tests (TECH-VER domains)                           done
Implemented software   independent implementations agree                            done
Implemented software   code tested automatically                                    done
Model outcomes         cross-validation against another model structure             done
Model outcomes         external validation against data not used to build the model done (with a finding)
Model outcomes         predictive validation                                        not possible
```

Two gaps are honest:

- **Face validity with clinical experts** was not done. The course has no clinicians; the Day 100 dossier will name it.
- **Predictive validation** is impossible until long-term Renavex data exist.

The external validation against registry data was done, and it found something: the trial-fitted model lies outside seven of eight targets (Day 67). A validation that never finds anything is probably not testing much.

---

## 79.7 A check that cannot fail (20 min)

**Bug of the day.** In the HIV model, the probability of moving from A to B is mistyped as 0.302 instead of 0.202. The trace check passes anyway, because the dead share is computed as 1 minus the living.

```r
# Day 79.7 bug of the day: a check that cannot fail. The dead share is computed as 1 - CKD - KF, so "the trace
# sums to 1" is true whatever the model does. Here one transition probability is mistyped (A -> B 0.302, not 0.202).
source("r/validation.R")
P <- HIV$counts / rowSums(HIV$counts); dimnames(P) <- list(LETTERS[1:4], LETTERS[1:4])
broken <- P; broken[1, 2] <- 0.302                                    # typo: row A now sums to 1.1
trace <- function(P, dead_as_remainder) { m <- matrix(0, 21, 4); m[1, ] <- c(1, 0, 0, 0)
  for (t in 1:20) { m[t + 1, ] <- m[t, ] %*% P; if (dead_as_remainder) m[t + 1, 4] <- 1 - sum(m[t + 1, 1:3]) }; m }
for (s in list(list("dead = 1 - alive (tautology)", TRUE), list("dead accumulated from transitions", FALSE))) {
  m <- trace(broken, s[[2]])
  cat(sprintf("%-38s max |row sum - 1| = %.3f  -> check %s; life-years %.2f (right model %.2f)\n", s[[1]], max(abs(rowSums(m) - 1)),
              ifelse(max(abs(rowSums(m) - 1)) < 1e-9, "PASSES", "FAILS"), sum(m[2:21, 1:3]), sum(trace(P, FALSE)[2:21, 1:3])))
}
cat(sprintf("the matrix check catches it directly: %s\n", tryCatch({ markov_check(broken); "passes" }, error = function(e) conditionMessage(e))))
```

```text
dead = 1 - alive (tautology)           max |row sum - 1| = 0.000  -> check PASSES; life-years 10.20 (right model 7.99)
dead accumulated from transitions      max |row sum - 1| = 0.359  -> check FAILS; life-years 10.20 (right model 7.99)
the matrix check catches it directly: rows that do not sum to 1: A
```

The typo creates people out of nothing: row A sums to 1.1. Life-years rise from 7.99 to 10.20. Yet "every row of the trace sums to 1" passes, because the dead column absorbs the error by construction. Accumulate deaths from the transitions instead, and the same check fails at once (largest error 0.36). Checking the transition matrix itself (`markov_check`) catches it directly. A test is only worth running if it *could* fail. Ask of every check: what error would make this fail?

---

## 79.8 Truth check (20 min)

The course world allows the final external validation, every headline result against the truth:

```r
# Day 79 truth check: the final external validation the course world allows - every headline result of
# Module 6 against the generator's truth.
source("r/validation.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
m <- run_inputs(inp); r <- run_inputs(t); m0 <- run_inputs(inp, rate = 0); r0 <- run_inputs(t, rate = 0)
fm <- frontier(m); fr <- frontier(r)
cat(sprintf("%-50s%22s%22s\n", "result", "model", "truth"))
row <- function(a, b, c) cat(sprintf("%-50s%22s%22s\n", a, b, c))
row("life-years, standard care (undiscounted)", sprintf("%.2f", m0$ly[1]), sprintf("%.2f", r0$ly[1]))
row("QALY gain, Renavex vs standard care (undiscounted)", sprintf("%.3f", m0$qaly[4] - m0$qaly[1]), sprintf("%.3f", r0$qaly[4] - r0$qaly[1]))
sh <- c("standard care" = "Std", "SGLT2 inhibitor (generic)" = "SGLT2", "SGLT2 inhibitor (brand)" = "Brand", "Renavex" = "Ren", "Renavex + SGLT2 inhibitor (generic)" = "Combo")
row("frontier", paste(sh[fm$option[fm$status == "frontier"]], collapse = " > "), paste(sh[fr$option[fr$status == "frontier"]], collapse = " > "))
row("combination: sequential ICER", paste0("$", dollars(tail(fm$icer[fm$status == "frontier"], 1))), paste0("$", dollars(tail(fr$icer[fr$status == "frontier"], 1))))
row("best option at $50,000", sh[m$option[which.max(50000 * m$qaly - m$cost)]], sh[r$option[which.max(50000 * r$qaly - r$cost)]])
tv <- techver_tests(t, tr)
cat(sprintf("\nthe same black-box tests run on the true-parameter model: %d of %d pass; the others compare with stored base-case results:\n", sum(tv$pass), nrow(tv)))
for (x in tv$test[!tv$pass]) cat("  ", x, "\n")
cat("Tests with known answers hold whatever the parameters (they check the code); comparisons with stored results must be rerun when inputs change.\n")
```

```text
result                                                             model                 truth
life-years, standard care (undiscounted)                           12.54                 12.12
QALY gain, Renavex vs standard care (undiscounted)                 1.138                 1.175
frontier                                                   SGLT2 > Combo   Std > SGLT2 > Combo
combination: sequential ICER                                     $10,420                $8,186
best option at $50,000                                             Combo                 Combo

the same black-box tests run on the true-parameter model: 14 of 17 pass; the others compare with stored base-case results:
   PSA draws reproduce the point estimate (utility after KF) 
   microsimulation mean = cohort model (Day 74) 
   R model = Day 70 capstone results (Excel matched to the cent there) 
Tests with known answers hold whatever the parameters (they check the code); comparisons with stored results must be rerun when inputs change.
```

The model gets the decision right: the combination is best at $50,000, and the frontier includes the same two options. Its life-years and QALY gain are within 4%. Two things differ:

- the true model keeps standard care on the frontier (the generic SGLT2 inhibitor costs a little more in truth);
- the combination's ICER is $10,420 against a true $8,186.

On the true parameters, 14 of the 17 black-box tests still pass. The three that fail compare with stored base-case results: a reminder to rerun them, not a fault in the code.

---

## 79.9 Mini-project: the V&V section (35 min)

```r
# Day 79.8 mini-project: the verification and validation section of the report.
source("r/validation.R")
tv <- read.csv("docs/m6_techver.csv"); vs <- read.csv("docs/m6_validation_status.csv"); hr <- read.csv("docs/m6_hiv_reproduction.csv")
e <- hr[hr$counting == "end" & hr$lamivudine_cost == 2087, ]
txt <- c("# Verification and validation of the Renavex model (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  "## Verification (TECH-VER domains)", "", "| Domain | Test | Result |", "|---|---|---|",
  sprintf("| %s | %s | %s (%s) |", tv$domain, tv$test, ifelse(tv$pass, "pass", "FAIL"), tv$detail), "",
  "## Validation status (by the parts AdViSHE covers)", "", "| Part | Check | Evidence | Status |", "|---|---|---|---|",
  sprintf("| %s | %s | %s | %s |", vs$part, vs$check, vs$evidence, vs$status), "",
  "## Reproducing a published model", "",
  sprintf("The same code base reproduces Chancellor's HIV model (Briggs, Claxton and Sculpher, Exercise 2.5): ICER %s pounds per life-year against the published 6,276 (difference %+.0f), with end-of-cycle counting as in the original.",
          dollars(e$icer), e$diff_from_published))
writeLines(txt, "docs/m6_validation.md")
cat(sprintf("docs/m6_validation.md written (%d lines)\n", length(txt)))
```

```markdown
# Verification and validation of the Renavex model (course scenario)

*Renavex, its trial and all course values are invented.*

## Verification (TECH-VER domains)

| Domain | Test | Result |
|---|---|---|
| 1 inputs | PSA draws reproduce the point estimate (utility after KF) | pass (0.67 MC SE) |
| 1 inputs | method of moments returns the target mean and SE | pass (exact) |
| 2 patient flow | every trace row sums to 1 | pass (2.2e-16) |
| 2 patient flow | no death hazard: nobody dies | pass (2.5e-11) |
| 2 patient flow | no kidney-failure hazard: KF state stays empty | pass (6.5e-15) |
| 2 patient flow | Renavex with no effect and no cost equals standard care | pass (0.0e+00 QALYs) |
| 2 patient flow | weighted cohorts in one call = cohorts run one at a time (Day 70) | pass ($2.9e-11) |
| 3 results | utilities of 1: QALYs equal life-years | pass (0.0e+00) |
| 3 results | only Renavex's cost: cost = Renavex cost x life-years | pass ($0.0e+00) |
| 3 results | no discounting: life-years = trapezoid area of the trace | pass (0.0e+00) |
| 3 results | a higher Renavex cost raises Renavex options' costs only | pass (monotone) |
| 3 results | a stronger Renavex effect adds QALYs to Renavex options | pass (monotone) |
| 4 uncertainty | acceptability curves add to 1 at every willingness to pay | pass (61 values) |
| 4 uncertainty | 0 <= partial EVPI <= EVPI for every group | pass (3 values of k) |
| 4 uncertainty | the same seed reproduces the PSA exactly | pass (3 draws) |
| 5 overall | microsimulation mean = cohort model (Day 74) | pass (0.2 MC SE) |
| 5 overall | R model = Day 70 capstone results (Excel matched to the cent there) | pass ($4.7e-10) |

## Validation status (by the parts AdViSHE covers)

| Part | Check | Evidence | Status |
|---|---|---|---|
| Conceptual model | structure chosen and justified against alternatives | Day 61 structure memo; Day 69 PSM vs state-transition memo | done |
| Conceptual model | face validity of the structure with clinical experts | not done (course: no clinicians); planned for the dossier (Day 100) | not done |
| Input data | inputs estimated from the trial with stated methods and uncertainty | Days 42-49 fits; Day 71 input table with sources and clustered SEs | done |
| Input data | inputs compared with external sources | Day 71: trial utilities above the truth's - would need published values | partly |
| Implemented software | black-box tests (TECH-VER domains) | 17 of 17 tests pass (Day 79) | done |
| Implemented software | independent implementations agree | R = Excel to the cent (Day 70); R = Python (every day); microsimulation = cohort (Day 74); engine = Markov (Day 66) | done |
| Implemented software | code tested automatically | r/tests/test_econ.R and pytest run with every build | done |
| Model outcomes | cross-validation against another model structure | partitioned survival models give QALY gains 0.68-0.88 vs 1.13 (Day 69) | done |
| Model outcomes | external validation against data not used to build the model | registry targets: trial-fitted model outside 7 of 8 intervals; calibrated inside all (Day 67) | done (with a finding) |
| Model outcomes | predictive validation | not possible yet: Renavex has no long-term outcome data | not possible |

## Reproducing a published model

The same code base reproduces Chancellor's HIV model (Briggs, Claxton and Sculpher, Exercise 2.5): ICER 6,277 pounds per life-year against the published 6,276 (difference +1), with end-of-cycle counting as in the original.
```

> **Why it matters at work:** CDA-AMC and INESSS reviewers often report errors they had to correct in submitted models. A model submitted with its verification tests and validation evidence is reviewed faster and trusted more. Some consultancies now deliver TECH-VER-style test logs with their models, and reproducing a published model is a standard interview task for modelling roles.
>
> **Where you'll meet this:** Büyükkaramikli and colleagues, TECH-VER (*PharmacoEconomics* 2019); Vemer and colleagues, AdViSHE (*PharmacoEconomics* 2016); Eddy and colleagues, the ISPOR-SMDM report on model transparency and validation (2012)

---

## 79.10 Check it in Python, save your work (15 min)

```python
"""Day 79: the HIV model reproduced independently in numpy."""

import numpy as np

counts = np.array([[1251, 350, 116, 17], [0, 731, 512, 15], [0, 0, 1312, 437], [0, 0, 0, 1]], float)
P = counts / counts.sum(axis=1, keepdims=True)
C = P * 0.509
np.fill_diagonal(C, 0)
np.fill_diagonal(C, 1 - C.sum(axis=1))
C[3] = [0, 0, 0, 1]
state_cost = np.array([1701 + 1055, 1774 + 1278, 6948 + 2059])


def run(combo):
    m, ly, cost = np.array([1.0, 0, 0, 0]), 0.0, 0.0
    for t in range(1, 21):
        on = combo and t <= 2
        m = m @ (C if on else P)
        ly += m[:3].sum()
        cost += (m[:3] * (state_cost + 2278 + (2087 if on else 0))).sum() / 1.06**t
    return ly, cost


(l0, c0), (l1, c1) = run(False), run(True)
print(f"monotherapy {l0:.3f} LY, {c0:,.0f}; combination {l1:.3f} LY, {c1:,.0f}; ICER {(c1 - c0) / (l1 - l0):,.0f} (published 6,276)")
```

```text
monotherapy 7.991 LY, 44,663; combination 8.937 LY, 50,603; ICER 6,277 (published 6,276)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 79: TECH-VER black-box tests, validation status, reproduction of the Chancellor HIV model"
```

### Day 79 checklist

- [ ] I distinguish verification (built right) from validation (right model)
- [ ] I write black-box tests with known answers, organized by the TECH-VER domains, and run them with every build
- [ ] I report validation status by part: conceptual model, inputs, software, outcomes
- [ ] I reproduce a published model from its methods and explain any remaining difference by its conventions
- [ ] I make sure every check could fail, and ask what error would make it fail

## Bloc français (30 min)

**Thème : vérification et validation.**

> La vérification répond à la question : le modèle calcule-t-il ce qu'il doit calculer ? La validation répond à une autre question : le modèle décrit-il la réalité ? Les 17 tests en boîte noire du modèle Renavex réussissent tous. Nous avons aussi reproduit un modèle publié sur le VIH, à une livre près du résultat publié.

| Français | English |
|---|---|
| la vérification | verification |
| la validation | validation |
| le test en boîte noire | black-box test |
| la validité apparente | face validity |
| la validation croisée | cross-validation |
| la validation externe | external validation |
| la validation prédictive | predictive validation |
| la reproduction d'un modèle publié | reproducing a published model |
| la convention de calcul | the calculation convention |
| la vérification tautologique | the tautological check |
| le journal des tests | the test log |
| le modèle conceptuel | the conceptual model |

**Exercices**

1. Translate: "A test is only worth running if it could fail."
2. Translate: « Le modèle reproduit le RCED publié à une livre près. »
3. In three French sentences, describe the validation status of the Renavex model.

<details><summary>Réponses</summary>

1. *Un test ne vaut la peine d'être fait que s'il peut échouer.*
2. "The model reproduces the published ICER to within one pound."
3. Example: *La structure, les données d'entrée et le logiciel ont été vérifiés et validés, et le modèle a été comparé à une autre structure et à des données de registre. La validité apparente auprès de cliniciens reste à faire. La validation prédictive n'est pas possible tant qu'il n'existe pas de données à long terme sur Renavex.*

</details>
