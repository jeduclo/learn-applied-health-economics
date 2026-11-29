# DAY 89 — Distributional Cost-Effectiveness Analysis and Equity

A cost-effectiveness analysis adds up QALYs without asking whose they are. Payers in Canada are asked to care about who benefits and who bears the cost, and committees discuss equity at most meetings, but usually in words. Distributional cost-effectiveness analysis (DCEA) puts numbers on the question. It distributes a drug's health gains, and the health its cost displaces elsewhere, across groups. It then asks whether the result improves total health, reduces unfair inequality, or trades one against the other. Today you run a DCEA of Renavex by income fifth in Ontario and Quebec for its two contested uses.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 89.1 Equity in Canadian HTA |
| 0:30 – 1:05 | 89.2 The baseline distribution and inequality aversion |
| 1:05 – 1:20 | Break |
| 1:20 – 2:05 | 89.3 Distributing gains and opportunity costs |
| 2:05 – 2:30 | 89.4 The equity impact plane |
| 2:30 – 2:45 | Break |
| 2:45 – 3:10 | 89.5 Equity weights and the price |
| 3:10 – 3:25 | 89.6 Counting only the winners |
| 3:25 – 3:45 | 89.7 An access gap |
| 3:45 – 4:05 | 89.8 Truth check |
| 4:05 – 5:00 | 89.9 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 89.1 Equity in Canadian HTA (30 min)

The CDA-AMC economic guidelines (4th edition, 2017) do not weight QALYs for equity; equity is left to deliberation. INESSS's 2025 guidelines keep QALYs unweighted and consider equity qualitatively in deliberation (Day 47).

Equity issues come up often. An ISPOR Europe 2024 comparison of four HTA bodies found an equity issue identified in 12 of 13 CDA-AMC appraisals reviewed, but quantitative methods such as DCEA were not being used. NICE has begun to consider DCEA, for example in its appraisal of exagamglogene autotemcel for sickle cell disease and thalassaemia.

The method is set out in Asaria, Griffin and Cookson's tutorial (*Medical Decision Making*, 2016) and the 2020 Oxford University Press handbook from the same group. It has two stages:

1. **Model the social distribution of health** with and without the intervention.
2. **Evaluate those distributions** against the two goals of more total health and less unfair inequality.

---

## 89.2 The baseline distribution and inequality aversion (35 min)

A DCEA starts from how health is distributed today. Here that is quality-adjusted life expectancy (QALE) at birth by income fifth. The course values have an 8.5-year gap between the lowest- and highest-income fifths. Love-Koh estimated a gap of about 11 QALYs between the least and most healthy fifths in England.

Inequality is summarized by the Atkinson index. Its *equally distributed equivalent* (EDE) is the level of health which, if everyone had it, society would value as much as the actual unequal distribution:

$$\text{EDE} = \left(\frac{1}{N}\sum_i h_i^{\,1-\varepsilon}\right)^{1/(1-\varepsilon)}$$

The parameter ε is inequality aversion: 0 cares only about the total, and larger values care more about the worst-off. In an online survey of the English public, Robson and colleagues (*Health Economics*, 2017) found a median Atkinson ε of 10.95. At English levels of inequality, that implies weighting health gains to the poorest fifth six to seven times as highly as gains to the richest.

```r
# Atkinson equally distributed equivalent (EDE) health: the level of health which, if everyone had it, would
# be judged as good as the actual distribution, given inequality aversion eps (0 = the mean).
atkinson_ede <- function(h, w = rep(1, length(h)), eps) {
  w <- w / sum(w)
  if (eps == 0) sum(w * h) else if (eps == 1) exp(sum(w * log(h))) else sum(w * h^(1 - eps))^(1 / (1 - eps))
}
atkinson_index <- function(h, w = rep(1, length(h)), eps) 1 - atkinson_ede(h, w, eps) / sum(w * h / sum(w))

# Equity weights implied by the Atkinson social welfare function: the value of a QALY to group g relative to
# the population average, proportional to h_g^(-eps).
equity_weights <- function(h, w = rep(1, length(h)), eps) { x <- h^(-eps); x / sum(w / sum(w) * x) }
```

```r
# Day 89.2: the starting point of a DCEA - how health is distributed by income today, and who is eligible
# for Renavex.
source("r/equity.R")
eq <- read.csv("data/equity_inputs.csv")
cat("quality-adjusted life expectancy at birth by income fifth (course values):\n"); print(eq[1:4], row.names = FALSE)
cat(sprintf("\ngap, lowest vs highest fifth: %.1f QALYs; mean %.2f\n", eq$qale[5] - eq$qale[1], mean(eq$qale)))
e <- c(0, 1, 5, 10.95, 20)
print(data.frame(inequality_aversion = e, ede = round(sapply(e, function(x) atkinson_ede(eq$qale, eq$population, x)), 2),
                 atkinson_index = round(sapply(e, function(x) atkinson_index(eq$qale, eq$population, x)), 4),
                 weight_q1_vs_q5 = round(sapply(e, function(x) { w <- equity_weights(eq$qale, eq$population, x); w[1] / w[5] }), 2)), row.names = FALSE)
pe <- eligible_by_quintile()
el <- data.frame(q = 1:5, people = as.vector(table(pe$q)), share = round(as.vector(prop.table(table(pe$q))), 3),
                 mean_age = round(as.vector(tapply(pe$age, pe$q, mean)), 1), mean_egfr = round(as.vector(tapply(pe$egfr, pe$q, mean)), 1),
                 renavex_2026 = round(as.vector(tapply(pe$renavex_2026, pe$q, mean)), 3))
cat("\nthe real-world eligible cohort (Module 3: CKD 3a-4 with type 2 diabetes, 1 Jan 2026) by income fifth:\n"); print(el, row.names = FALSE)
```

```text
quality-adjusted life expectancy at birth by income fifth (course values):
 income_quintile qale population opportunity_cost_share
               1 62.0    5000000                   0.26
               2 65.0    5000000                   0.22
               3 67.0    5000000                   0.20
               4 69.0    5000000                   0.18
               5 70.5    5000000                   0.14

gap, lowest vs highest fifth: 8.5 QALYs; mean 66.70
 inequality_aversion   ede atkinson_index weight_q1_vs_q5
                0.00 66.70         0.0000            1.00
                1.00 66.63         0.0010            1.14
                5.00 66.35         0.0052            1.90
               10.95 65.94         0.0115            4.08
               20.00 65.32         0.0207           13.06

the real-world eligible cohort (Module 3: CKD 3a-4 with type 2 diabetes, 1 Jan 2026) by income fifth:
 q people share mean_age mean_egfr renavex_2026
 1   2339 0.239     71.8      43.9        0.219
 2   2119 0.216     71.7      43.7        0.219
 3   1979 0.202     72.2      43.6        0.217
 4   1757 0.179     72.2      43.6        0.238
 5   1611 0.164     73.2      44.0        0.191
```

With the course's smaller gap, ε = 10.95 weights a QALY to the lowest fifth 4.1 times one to the highest. The eligible population leans towards lower incomes: 24% of people with CKD and type 2 diabetes are in the lowest fifth and 16% in the highest. Their age and kidney function are similar across fifths, and so is their uptake of Renavex in its first year (19–24%).

---

## 89.3 Distributing gains and opportunity costs (45 min)

For each fifth, the gains come from:

- **patients treated:** the fifth's share of the 273,258 eligible people (Day 57) × the year-3 uptake (13.4%) × its relative uptake;
- **QALYs gained per patient:** the Module 6 model run on that fifth's mix of age and eGFR cells, with Day 88's reanalysis inputs.

The health displaced is the extra spending divided by $50,000 per QALY. It is shared across fifths by an assumed distribution: 26% to the lowest fifth, 14% to the highest, the pattern Love-Koh and colleagues estimated for England (*Medical Decision Making*, 2020). No Canadian estimate exists. Recent English small-area work by Anaya-Montes and colleagues found a "pro-middle" rather than pro-poor pattern, so this is the analysis's weakest assumption.

```r
# Per-patient incremental cost and QALYs of a pair of options for each fifth: the Module 6 model run on the
# trial's nine cells, weighted by that fifth's mix of cells.
quintile_increments <- function(inp, pe, pairs) {
  do.call(rbind, lapply(1:5, function(q) {
    w <- as.vector(table(pe$cell[pe$q == q])); w <- w / sum(w)
    r <- cohort_model(inp$p, inp$cells, inp$options, inp$u, inp$k, weights = w)
    do.call(rbind, lapply(names(pairs), function(n) { a <- r[r$option == pairs[[n]][1], ]; b <- r[r$option == pairs[[n]][2], ]
      data.frame(q = q, use = n, d_cost = a$cost - b$cost, d_qaly = a$qaly - b$qaly) }))
  }))
}

# The DCEA table: patients treated, health gained, health displaced (spending / k, shared by
# opportunity_cost_share), net health by fifth, and the inequality measures before and after.
DCEA <- list(eligible = 166191 + 107067, uptake = 0.134, k = 50000)    # Day 57 eligible population; year-3 uptake
dcea <- function(inc, pe, eq = read.csv("data/equity_inputs.csv"), cfg = DCEA, rel_uptake = NULL) {
  share <- as.vector(prop.table(table(pe$q)))
  if (is.null(rel_uptake)) rel_uptake <- as.vector(tapply(pe$renavex_2026, pe$q, mean)) / mean(pe$renavex_2026)
  treated <- cfg$eligible * share * cfg$uptake * rel_uptake
  out <- do.call(rbind, lapply(split(inc, inc$use), function(x) {
    x <- x[order(x$q), ]
    gain <- treated * x$d_qaly; spend <- treated * x$d_cost
    displaced <- sum(spend) / cfg$k * eq$opportunity_cost_share
    data.frame(use = x$use, q = x$q, treated = treated, d_qaly = x$d_qaly, d_cost = x$d_cost, gain = gain, displaced = displaced, net = gain - displaced)
  }))
  out
}
```

```r
# Day 89.3-89.4: distributional cost-effectiveness analysis of Renavex (reanalysis step 2 of Day 88, list price),
# for its add-on use and for use in place of an SGLT2 inhibitor.
source("r/equity.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- with_nma_effects(model_inputs(tr, v), combo = FALSE)
pe <- eligible_by_quintile(); eq <- read.csv("data/equity_inputs.csv")
pairs <- list("add-on" = c(COMBO, SGLT2), "substitute" = c("Renavex", SGLT2))
inc <- quintile_increments(inp, pe, pairs)
d <- dcea(inc, pe)
show <- d; show[c("treated", "gain", "displaced", "net")] <- round(show[c("treated", "gain", "displaced", "net")]); show$d_qaly <- round(show$d_qaly, 3); show$d_cost <- round(show$d_cost)
print(show, row.names = FALSE)
cat("\n")
for (u in names(pairs)) {
  x <- d[d$use == u, ]; h0 <- eq$qale; h1 <- h0 + x$net / eq$population
  ede <- function(h, e) atkinson_ede(h, eq$population, e)
  cat(sprintf("%-10s net health %+.0f QALYs (gained %.0f, displaced %.0f); share of net to fifths 1-2 %.0f%%\n", u, sum(x$net), sum(x$gain), sum(x$displaced),
              100 * sum(x$net[1:2]) / sum(x$net)))
  cat(sprintf("           change in Atkinson index (eps 10.95) %+.2e; change in EDE health x population: %+.0f QALYs (mean %+.0f)\n",
              atkinson_index(h1, eq$population, 10.95) - atkinson_index(h0, eq$population, 10.95),
              (ede(h1, 10.95) - ede(h0, 10.95)) * sum(eq$population), (ede(h1, 0) - ede(h0, 0)) * sum(eq$population)))
}
write.csv(d, "docs/m7_dcea.csv", row.names = FALSE)
cat("docs/m7_dcea.csv written\n")
```

```text
        use q treated d_qaly d_cost gain displaced   net
     add-on 1    8807  0.830  12417 7312      2380  4932
     add-on 2    7983  0.826  12490 6597      2014  4583
     add-on 3    7365  0.825  12506 6073      1831  4242
     add-on 4    7176  0.823  12489 5904      1648  4256
     add-on 5    5287  0.814  12659 4302      1282  3020
 substitute 1    8807  0.265  18103 2334      3414 -1080
 substitute 2    7983  0.264  17975 2107      2889  -782
 substitute 3    7365  0.263  17931 1940      2627  -686
 substitute 4    7176  0.263  17883 1887      2364  -477
 substitute 5    5287  0.261  17653 1379      1839  -460

add-on     net health +21033 QALYs (gained 30187, displaced 9154); share of net to fifths 1-2 45%
           change in Atkinson index (eps 10.95) -1.10e-06; change in EDE health x population: +22632 QALYs (mean +21033)
substitute net health -3485 QALYs (gained 9648, displaced 13133); share of net to fifths 1-2 53%
           change in Atkinson index (eps 10.95) +4.05e-07; change in EDE health x population: -4120 QALYs (mean -3485)
docs/m7_dcea.csv written
```

The two uses go in opposite directions:

- **Add-on to an SGLT2 inhibitor:** it gains 30,187 QALYs and displaces 9,154, a net gain of 21,033. Every fifth gains, the lowest most (4,932 QALYs against 3,020), because more of them have the disease. Inequality falls slightly.
- **Instead of an SGLT2 inhibitor:** it gains 9,648 QALYs but displaces 13,133. Every fifth loses, the lowest most, because it bears the largest share of the opportunity cost. Inequality rises.

The changes in the Atkinson index look tiny (about 10⁻⁶), because one drug moves the QALE of 25 million people very little. Their sign, and the EDE change in population QALYs (+22,632 against +21,033 unweighted for the add-on), are what matter.

---

## 89.4 The equity impact plane (25 min)

```r
# Day 89.4: net health by income fifth, and the equity impact plane.
source("r/equity.R")
suppressPackageStartupMessages(library(ggplot2))
d <- read.csv("docs/m7_dcea.csv"); eq <- read.csv("data/equity_inputs.csv")
long <- rbind(data.frame(d[c("use", "q")], part = "health gained", qalys = d$gain), data.frame(d[c("use", "q")], part = "health displaced", qalys = -d$displaced))
g1 <- ggplot(long, aes(factor(q), qalys, fill = part)) + geom_col() + geom_point(data = d, aes(factor(q), net), inherit.aes = FALSE, size = 2.5) +
  facet_wrap(~use) + scale_fill_manual(values = c("health gained" = M7_COLOUR, "health displaced" = "grey65"), name = NULL) +
  labs(x = "Income fifth (1 = lowest)", y = "QALYs (dots: net)", title = "Who gains and who pays: Renavex by income fifth (course scenario)") +
  theme_minimal(base_size = 11) + theme(legend.position = "bottom")
ggsave("figures/day89_dcea.png", g1, width = 9, height = 4.6, dpi = 110, bg = "white")
pl <- do.call(rbind, lapply(split(d, d$use), function(x) { h0 <- eq$qale; h1 <- h0 + x$net / eq$population
  data.frame(use = x$use[1], total = sum(x$net), inequality = -(atkinson_index(h1, eq$population, 10.95) - atkinson_index(h0, eq$population, 10.95)) * 1e6) }))
g2 <- ggplot(pl, aes(total, inequality, label = use)) + geom_hline(yintercept = 0, colour = "grey60") + geom_vline(xintercept = 0, colour = "grey60") +
  geom_point(size = 3, colour = M7_COLOUR) + geom_text(nudge_y = 0.12, size = 3.5) +
  annotate("text", x = c(15000, 500), y = c(1.5, -1.3), label = c("more health, less inequality: win-win", "less health, more inequality: lose-lose"), hjust = c(0.5, 0), size = 3, colour = "grey40") +
  scale_y_continuous(limits = c(-1.5, 1.6)) +
  labs(x = "Net health, QALYs (population)", y = "Reduction in inequality (Atkinson, eps 10.95, x 1e6)", title = "Equity impact plane") + theme_minimal(base_size = 11)
ggsave("figures/day89_plane.png", g2, width = 7.5, height = 4.6, dpi = 110, bg = "white")
cat("figures/day89_dcea.png and figures/day89_plane.png written\n")
```

![Gains and displaced health by income fifth](figures/day89_dcea.png)

![Equity impact plane](figures/day89_plane.png)

The plane puts total net health on one axis and the reduction in inequality on the other. The add-on is a win-win (north-east); the substitute is a lose-lose (south-west). Trade-offs arise only in the other two quadrants: more health with more inequality, or less health with less. There the inequality aversion parameter decides, and a committee needs to see the trade-off explicitly.

---

## 89.5 Equity weights and the price (25 min)

```r
# Day 89.5: equity weights in the price. Weighting each fifth's net health by the Atkinson weights
# (eps = 10.95, the median elicited in England) - what price makes the substitute use break even?
source("r/equity.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- with_nma_effects(model_inputs(tr, v), combo = FALSE)
pe <- eligible_by_quintile(); eq <- read.csv("data/equity_inputs.csv")
pairs <- list("substitute" = c("Renavex", SGLT2))
nhb <- function(price, eps) { d <- dcea(quintile_increments(at_price(inp, price), pe, pairs), pe)
  w <- equity_weights(eq$qale, eq$population, eps); c(unweighted = sum(d$net), weighted = sum(w * d$net)) }
a <- nhb(0, 10.95); b <- nhb(LIST_PRICE, 10.95)
for (j in 1:2) cat(sprintf("%-10s net health at $0: %+.0f, at $2,400: %+.0f QALYs; break-even price $%s\n", names(a)[j], a[j], b[j],
                            format(round(a[j] / (a[j] - b[j]) * LIST_PRICE), big.mark = ",")))
w <- equity_weights(eq$qale, eq$population, 10.95)
cat(sprintf("weights by fifth (mean 1): %s\n", paste(sprintf("%.2f", w), collapse = ", ")))
```

```text
unweighted net health at $0: +15710, at $2,400: -3485 QALYs; break-even price $1,964
weighted   net health at $0: +17022, at $2,400: -4072 QALYs; break-even price $1,937
weights by fifth (mean 1): 1.94, 1.16, 0.83, 0.60, 0.47
```

Weighting each fifth's net health (weights 1.94 to 0.47) does not raise the price the substitute use could bear. It lowers it slightly, from $1,964 to $1,937. Renavex's patients are poorer than average, but the people who lose the displaced health are poorer still, under the assumed opportunity-cost distribution. Equity weighting favours a drug only if its benefits go to worse-off groups *more* than its costs do.

The break-even price here ($1,964) differs slightly from Day 88's $1,940. The DCEA uses the real-world eligible population, which is older than the trial's.

---

## 89.6 Counting only the winners (15 min)

**Bug of the day.** The equity analysis distributes the health gains and ignores the health displaced.

```r
# Day 89.6 bug of the day: the "equity analysis" counts who gains from Renavex and ignores who loses the health
# that its cost displaces.
source("r/equity.R")
d <- read.csv("docs/m7_dcea.csv"); eq <- read.csv("data/equity_inputs.csv")
for (u in unique(d$use)) { x <- d[d$use == u, ]
  ch <- function(net) atkinson_index(eq$qale + net / eq$population, eq$population, 10.95) - atkinson_index(eq$qale, eq$population, 10.95)
  cat(sprintf("%-10s bug (gains only): %+.0f QALYs, inequality %+.2e  |  right (net): %+.0f QALYs, inequality %+.2e\n", u, sum(x$gain), ch(x$gain), sum(x$net), ch(x$net))) }
cat("Counting gains only, both uses look like win-wins. The substitute use displaces more health than it gains, and the\n",
    "displaced health falls most on the lowest-income fifths: it is a lose-lose.\n", sep = "")
```

```text
add-on     bug (gains only): +30187 QALYs, inequality -1.78e-06  |  right (net): +21033 QALYs, inequality -1.10e-06
substitute bug (gains only): +9648 QALYs, inequality -5.66e-07  |  right (net): -3485 QALYs, inequality +4.05e-07
Counting gains only, both uses look like win-wins. The substitute use displaces more health than it gains, and the
displaced health falls most on the lowest-income fifths: it is a lose-lose.
```

Without opportunity costs every funded drug looks like a win-win, because a drug's patients only ever gain. The substitute use is in fact a lose-lose. An equity claim in a submission that shows only who benefits is half an analysis.

---

## 89.7 An access gap (20 min)

**Try it (20 min).** Uptake barely differs by income in the data. Suppose the two lowest-income fifths started Renavex 40% less often, through fewer specialist visits or drug-plan barriers. What happens to the add-on use?

<details><summary>Solution</summary>

```r
# Day 89.7 Try it: in the data, uptake of Renavex barely differs by income. Suppose the two lowest-income fifths
# started it 40% less often (fewer specialist visits, drug-plan barriers). What happens to the add-on use's
# total health and its effect on inequality?
source("r/equity.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- with_nma_effects(model_inputs(tr, v), combo = FALSE)
pe <- eligible_by_quintile(); eq <- read.csv("data/equity_inputs.csv")
inc <- quintile_increments(inp, pe, list("add-on" = c(COMBO, SGLT2)))
obs <- as.vector(tapply(pe$renavex_2026, pe$q, mean)) / mean(pe$renavex_2026)
for (lab in c("observed uptake", "equal uptake", "lowest two fifths -40%")) {
  ru <- switch(lab, "observed uptake" = obs, "equal uptake" = rep(1, 5), obs * c(0.6, 0.6, 1, 1, 1))
  d <- dcea(inc, pe, rel_uptake = ru)
  ch <- atkinson_index(eq$qale + d$net / eq$population, eq$population, 10.95) - atkinson_index(eq$qale, eq$population, 10.95)
  cat(sprintf("%-24s treated %6.0f; net health %+6.0f QALYs; to fifths 1-2 %3.0f%%; change in Atkinson index %+.2e\n", lab, sum(d$treated), sum(d$net),
              100 * sum(d$net[1:2]) / sum(d$net), ch))
}
```

```text
observed uptake          treated  36617; net health +21033 QALYs; to fifths 1-2  45%; change in Atkinson index -1.10e-06
equal uptake             treated  36617; net health +21023 QALYs; to fifths 1-2  45%; change in Atkinson index -9.95e-07
lowest two fifths -40%   treated  29901; net health +17142 QALYs; to fifths 1-2  28%; change in Atkinson index +7.66e-07
```

Fewer people are treated (29,901 instead of 36,617) and total net health falls by about 3,900 QALYs. The lowest two fifths' share of the net gain drops from 45% to 28%, and the add-on now *increases* inequality. A drug that would reduce inequality can widen it through unequal access. In a recommendation, that is a reason to look at implementation (who can prescribe, prior-authorization burden), not at price.

</details>

---

## 89.8 Truth check (20 min)

```r
# Day 89.8 truth check: the DCEA with the course world's true parameters (Day 88's truth: true hazards, effects,
# utilities and costs; SGLT2 inhibitor HR 0.85).
source("r/equity.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
pe <- eligible_by_quintile(); eq <- read.csv("data/equity_inputs.csv")
pairs <- list("add-on" = c(COMBO, SGLT2), "substitute" = c("Renavex", SGLT2))
d_t <- dcea(quintile_increments(t, pe, pairs), pe); d_m <- read.csv("docs/m7_dcea.csv")
for (u in names(pairs)) cat(sprintf("%-10s net health: reanalysis %+.0f QALYs, truth %+.0f; share to fifths 1-2: %.0f%% vs %.0f%%\n", u,
                                     sum(d_m$net[d_m$use == u]), sum(d_t$net[d_t$use == u]),
                                     100 * sum(d_m$net[d_m$use == u & d_m$q <= 2]) / sum(d_m$net[d_m$use == u]),
                                     100 * sum(d_t$net[d_t$use == u & d_t$q <= 2]) / sum(d_t$net[d_t$use == u])))
cat("The distribution across fifths comes from who has the disease and who bears the opportunity cost (course\n",
    "assumptions); the size and sign of the net effect come from the model, and that is where the truth differs.\n", sep = "")
```

```text
add-on     net health: reanalysis +21033 QALYs, truth +24832; share to fifths 1-2: 45% vs 46%
substitute net health: reanalysis -3485 QALYs, truth +9691; share to fifths 1-2: 53% vs 45%
The distribution across fifths comes from who has the disease and who bears the opportunity cost (course
assumptions); the size and sign of the net effect come from the model, and that is where the truth differs.
```

With the true model parameters, the add-on gains more (24,832 QALYs net), with almost the same distribution (46% to the lowest two fifths). The substitute use is a net *gain* (+9,691), because the true effects favour Renavex more than the network's estimates did (Day 88). The DCEA's distribution comes from who has the disease and who bears the opportunity cost. Its size and sign come from the cost-effectiveness model, with all the model's uncertainty.

---

## 89.9 Mini-project and Python check (55 min)

```r
# Day 89.9 mini-project: the equity section of the Renavex reanalysis.
source("r/equity.R")
d <- read.csv("docs/m7_dcea.csv"); eq <- read.csv("data/equity_inputs.csv")
tab <- do.call(rbind, lapply(split(d, d$use), function(x) data.frame(use = x$use[1], q = x$q, gained = round(x$gain), displaced = round(x$displaced), net = round(x$net))))
md <- c("# Health equity: distributional cost-effectiveness analysis (course exercise)", "", "*Renavex, the data and the equity inputs are invented.*", "",
  "**Method.** We distributed the health gains of Renavex across income fifths using the real-world eligible population (more people with CKD and type 2 diabetes in lower-income fifths) and observed uptake, and the health displaced by its cost ($50,000 per QALY) using an assumed opportunity-cost distribution (26% to the lowest fifth, 14% to the highest, as estimated for England). Baseline quality-adjusted life expectancy runs from 62.0 to 70.5 years (course values). Inequality is measured by the Atkinson index; we report results for inequality aversion 10.95 (the median elicited in England) and show others.", "",
  "| Use | Income fifth | QALYs gained | QALYs displaced | Net |", "|---|---:|---:|---:|---:|", sprintf("| %s | %d | %s | %s | %s |", tab$use, tab$q,
    format(tab$gained, big.mark = ","), format(tab$displaced, big.mark = ","), format(tab$net, big.mark = ",")), "",
  sprintf("**Findings.** As an add-on to an SGLT2 inhibitor, Renavex improves total health (net %s QALYs) and slightly reduces inequality, a win-win: %.0f%% of the net gain goes to the two lowest-income fifths. Used in place of an SGLT2 inhibitor at the list price, it reduces total health (net %s QALYs) and increases inequality, because the health its cost displaces falls most on lower-income people. Equity weighting does not rescue the substitute use: its break-even price falls slightly, from $1,964 to $1,937.",
          format(round(sum(d$net[d$use == "add-on"])), big.mark = ","), 100 * sum(d$net[d$use == "add-on" & d$q <= 2]) / sum(d$net[d$use == "add-on"]),
          format(round(sum(d$net[d$use == "substitute"])), big.mark = ",")), "",
  "**Limits.** No Canadian estimate of the social distribution of health opportunity cost exists; the English pattern is an assumption, and recent English small-area work questions whether it is pro-poor. Uptake may differ by income once Renavex is listed; Day 89's exercise shows the sensitivity.")
writeLines(md, "docs/m7_equity.md"); cat(strwrap(md[length(md) - 2], 100), sep = "\n"); cat("docs/m7_equity.md written\n")
```

```markdown
# Health equity: distributional cost-effectiveness analysis (course exercise)

*Renavex, the data and the equity inputs are invented.*

**Method.** We distributed the health gains of Renavex across income fifths using the real-world eligible population (more people with CKD and type 2 diabetes in lower-income fifths) and observed uptake, and the health displaced by its cost ($50,000 per QALY) using an assumed opportunity-cost distribution (26% to the lowest fifth, 14% to the highest, as estimated for England). Baseline quality-adjusted life expectancy runs from 62.0 to 70.5 years (course values). Inequality is measured by the Atkinson index; we report results for inequality aversion 10.95 (the median elicited in England) and show others.

| Use | Income fifth | QALYs gained | QALYs displaced | Net |
|---|---:|---:|---:|---:|
| add-on | 1 | 7,312 | 2,380 |  4,932 |
| add-on | 2 | 6,597 | 2,014 |  4,583 |
| add-on | 3 | 6,073 | 1,831 |  4,242 |
| add-on | 4 | 5,904 | 1,648 |  4,256 |
| add-on | 5 | 4,302 | 1,282 |  3,020 |
| substitute | 1 | 2,334 | 3,414 | -1,080 |
| substitute | 2 | 2,107 | 2,889 |   -782 |
| substitute | 3 | 1,940 | 2,627 |   -686 |
| substitute | 4 | 1,887 | 2,364 |   -477 |
| substitute | 5 | 1,379 | 1,839 |   -460 |

**Findings.** As an add-on to an SGLT2 inhibitor, Renavex improves total health (net 21,033 QALYs) and slightly reduces inequality, a win-win: 45% of the net gain goes to the two lowest-income fifths. Used in place of an SGLT2 inhibitor at the list price, it reduces total health (net -3,485 QALYs) and increases inequality, because the health its cost displaces falls most on lower-income people. Equity weighting does not rescue the substitute use: its break-even price falls slightly, from $1,964 to $1,937.

**Limits.** No Canadian estimate of the social distribution of health opportunity cost exists; the English pattern is an assumption, and recent English small-area work questions whether it is pro-poor. Uptake may differ by income once Renavex is listed; Day 89's exercise shows the sensitivity.
```

> **Why it matters at work:** CDA-AMC and INESSS committees discuss equity, and patient groups raise it in their input, so submissions increasingly include equity sections. Funders such as CIHR ask for analyses of sex, gender and other dimensions of equity. A DCEA is a structured way to show which groups gain and which groups bear the opportunity cost, and to make the value judgements (the inequality aversion, the opportunity-cost distribution) explicit and testable.
>
> **Where you'll meet this:** Asaria, Griffin and Cookson's DCEA tutorial (*Medical Decision Making*, 2016); the Oxford handbook on distributional cost-effectiveness analysis (2020); Robson and colleagues on health inequality aversion (2017); Love-Koh and colleagues on the social distribution of health opportunity costs (2020).

The baseline measures again, in numpy:

```python
"""Day 89: Atkinson EDE, index and equity weights for the baseline distribution, in numpy."""

import numpy as np
import pandas as pd

eq = pd.read_csv("data/equity_inputs.csv")
h, w = eq.qale.values, eq.population.values / eq.population.sum()
for eps in (0, 1, 5, 10.95, 20):
    ede = np.exp((w * np.log(h)).sum()) if eps == 1 else ((w * h ** (1 - eps)).sum()) ** (1 / (1 - eps))
    wt = h ** (-eps) / (w * h ** (-eps)).sum()
    print(f"eps {eps:5.2f}: EDE {ede:.2f}, Atkinson {1 - ede / (w * h).sum():.4f}, weight Q1/Q5 {wt[0] / wt[-1]:.2f}")
```

```text
eps  0.00: EDE 66.70, Atkinson 0.0000, weight Q1/Q5 1.00
eps  1.00: EDE 66.63, Atkinson 0.0010, weight Q1/Q5 1.14
eps  5.00: EDE 66.35, Atkinson 0.0052, weight Q1/Q5 1.90
eps 10.95: EDE 65.94, Atkinson 0.0115, weight Q1/Q5 4.08
eps 20.00: EDE 65.32, Atkinson 0.0207, weight Q1/Q5 13.06
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 89: distributional CEA by income fifth - Atkinson EDE, opportunity costs, equity plane, equity weights"
```

### Day 89 checklist

- [ ] I describe a baseline health distribution and summarize inequality with the Atkinson index and EDE
- [ ] I distribute a drug's health gains and the health its cost displaces across social groups
- [ ] I place an intervention on the equity impact plane and name the trade-off, if there is one
- [ ] I compute equity weights from an inequality aversion parameter and show what they do to a price
- [ ] I state the value judgements and weak assumptions of a DCEA, especially the opportunity-cost distribution

## Bloc français (30 min)

**Thème : l'équité en santé.**

> En ajout à un inhibiteur du SGLT2, Renavex améliore la santé de la population et réduit légèrement les inégalités de santé : 45 % du gain net va aux deux quintiles de revenu les plus faibles. Utilisé à la place de l'inhibiteur du SGLT2, il réduit la santé totale et accroît les inégalités, parce que la santé déplacée par son coût touche surtout les personnes à faible revenu.

| Français | English |
|---|---|
| l'équité en santé | health equity |
| les inégalités sociales de santé | social inequalities in health |
| le quintile de revenu | income quintile |
| l'espérance de vie ajustée en fonction de la qualité | quality-adjusted life expectancy |
| l'analyse coût-efficacité distributionnelle | distributional cost-effectiveness analysis |
| le coût de renonciation en santé | health opportunity cost |
| l'aversion pour les inégalités | inequality aversion |
| l'indice d'Atkinson | Atkinson index |
| la pondération selon l'équité | equity weighting |
| le plan d'impact sur l'équité | equity impact plane |
| l'accès aux soins | access to care |
| le jugement de valeur | value judgement |

**Exercices**

1. Translate: "Equity weighting favours a drug only if its benefits go to worse-off groups more than its costs do."
2. Translate: « Un médicament qui réduirait les inégalités peut les accroître si l'accès est inégal. »
3. In three French sentences, explain why an equity analysis must include the health displaced by a drug's cost.

<details><summary>Réponses</summary>

1. *La pondération selon l'équité ne favorise un médicament que si ses bénéfices vont aux groupes défavorisés davantage que ses coûts.*
2. "A drug that would reduce inequalities can increase them if access is unequal."
3. Example: *Chaque dollar dépensé pour un médicament n'est plus disponible pour d'autres soins. La santé perdue ailleurs touche aussi des groupes précis, souvent les personnes à faible revenu. Sans ce coût, tout médicament semble réduire les inégalités.*

</details>

---

# DAY 90 — Module 7 Capstone: Critique and Reanalysis of the Renavex Submission

The sponsor says Renavex costs $11,032 per QALY. Today you are the reviewer. Your job is to appraise the submission against the reference case and CHEERS, review the clinical evidence, reanalyse the economics with the evidence synthesis of Days 81–88, and turn the results into price conditions, a budget impact, an equity statement and a mock recommendation. One command builds it all into a report that could sit beside a CDA-AMC review; six release checks guard it.

| Time | Block |
|---|---|
| 0:00 – 0:20 | 90.1 The brief |
| 0:20 – 1:00 | 90.2 Assembling the review |
| 1:00 – 1:30 | 90.3 What the reanalysis finds |
| 1:30 – 1:45 | Break |
| 1:45 – 2:10 | 90.4 Price, budget and equity |
| 2:10 – 2:35 | 90.5 Release checks |
| 2:35 – 2:50 | Break |
| 2:50 – 3:05 | 90.6 The sponsor's comparator |
| 3:05 – 3:25 | 90.7 The committee's base case |
| 3:25 – 3:45 | 90.8 Truth check |
| 3:45 – 4:05 | 90.9 SAS data checks |
| 4:05 – 4:40 | 90.10 The report |
| 4:40 – 5:00 | 90.11 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 90.1 The brief (20 min)

You are the course's equivalent of a CDA-AMC review team. You have:

- the sponsor's one-page summary (`sponsor_cea_summary.md`, Day 59) and choices (`sponsor_submission.csv`);
- the evidence base (Days 81–84);
- the Module 6 model;
- the budget impact (Module 5).

The deliverable is a review with an appraisal of the submission, the clinical evidence, a stepped and probabilistic reanalysis, a price-reduction table, the budget impact, an equity analysis and a mock recommendation with conditions. Everything is recomputed from the data in one run, except two earlier outputs: Day 58's budget impact and Day 59's CHEERS assessment.

---

## 90.2 Assembling the review (40 min)

| Piece | Source |
|---|---|
| Duplicates and PRISMA counts | `dedup()`, `prisma_counts()` (Day 81) |
| Risk of bias | `rob2_overall()` (Day 82) |
| Pairwise meta-analysis | `ma_random()` (Day 83) |
| Network meta-analysis | `netmeta_fit()`, `nma_gls()` (Day 84), `bayes_nma()` (Day 85) |
| Model and reanalysis steps | `model_inputs()`, `with_nma_effects()` (Modules 6, Day 88) |
| Probabilistic base case | `psa_draws()` with network posterior draws, `ceac()` |
| Prices | `at_price()`, threshold prices by linearity (Day 88) |
| Equity | `eligible_by_quintile()`, `dcea()` (Day 89) |

The one new piece is `nma_psa_draws()`. It takes Module 6's probabilistic inputs and replaces, draw by draw, Renavex's and the SGLT2 inhibitor's kidney-failure effects with *joint* draws from the Bayesian network's posterior (Day 85's advice).

```r
# Module 7 capstone (Day 90): a critical appraisal and reanalysis of the sponsor's Renavex submission, in the
# shape of a CDA-AMC review - the submission against the reference case and CHEERS, the clinical evidence
# (systematic review, risk of bias, meta-analysis, network meta-analysis), the reanalysis (stepped, then
# probabilistic with the network's posterior), prices, budget impact and equity, and a mock recommendation.
# build_m7() writes capstone/m7_output/. Course exercise: Renavex, its trials and every input are invented.
source("r/equity.R")
source("r/capstone_m6a.R")      # md_table, fill, money

M7 <- list(out_dir = "capstone/m7_output", template = "capstone/m7_template.md", draws = 500, seed = 2026, wtp = 50000,
           ks = seq(0, 150000, by = 2500), sponsor_icer = 11032)

pairs_m7 <- list("add-on" = c(COMBO, SGLT2), "substitute" = c("Renavex", SGLT2), "no SGLT2i" = c("Renavex", "standard care"))

# Increments of each use at a price; threshold prices from linearity in price.
use_increments <- function(inp, price) { r <- run_inputs(at_price(inp, price)); t(sapply(pairs_m7, function(p) {
  a <- r[r$option == p[1], ]; b <- r[r$option == p[2], ]; c(d_cost = a$cost - b$cost, d_qaly = a$qaly - b$qaly) })) }
threshold_prices <- function(inp, k = 50000) { m0 <- use_increments(inp, 0); m1 <- use_increments(inp, LIST_PRICE)
  (k * m1[, "d_qaly"] - m0[, "d_cost"]) / ((m1[, "d_cost"] - m0[, "d_cost"]) / LIST_PRICE) }

# PSA draws of the Module 6 model with the kidney-failure effects of Renavex and the SGLT2 inhibitor replaced,
# draw by draw, by joint draws from the Bayesian network's posterior (joint = FALSE draws them independently).
nma_psa_draws <- function(inp, post, n, seed, joint = TRUE) {
  dr <- psa_draws(inp, n, seed = seed)
  set.seed(seed + 1); i <- sample(nrow(post), n); j <- if (joint) i else sample(nrow(post), n)
  s <- inp$options$kf_hr != 1
  lapply(seq_len(n), function(k) { d <- dr[[k]]
    d$p$kf_beta[["rx"]] <- post$Renavex[i[k]]; d$options$kf_hr[s] <- exp(post$`SGLT2 inhibitor`[j[k]]); d })
}

build_m7 <- function(cfg = M7) {
  dir.create(cfg$out_dir, showWarnings = FALSE, recursive = TRUE)
  out <- function(x, f) write.csv(x, file.path(cfg$out_dir, f), row.names = FALSE)
  # 1. the submission: sponsor's choices against the reference case; CHEERS appraisal (Day 59)
  sub <- read.csv("data/sponsor_submission.csv")
  ref <- c(comparators = "all relevant options, incl. SGLT2 inhibitors", time_horizon_years = "lifetime (35 years)", discount_rate = "0.015",
           perspective = "publicly funded health care payer", analysis = "probabilistic", population = "the reimbursement population")
  sub$reference_case <- ref[sub$item]; sub$meets <- sub$sponsor_choice == sub$reference_case | sub$item == "discount_rate"
  out(sub, "submission_vs_reference_case.csv")
  ch <- read.csv("day59/assessment_sponsor.csv"); chs <- table(factor(ch$status, c("reported", "partial", "not reported")))
  # 2. the clinical evidence
  rec <- read.csv("data/search_records.csv", colClasses = "character")
  d <- dedup(rec); rec <- merge(rec, d[c("record_id", "group", "duplicate")], by = "record_id")
  pc <- prisma_counts(rec, read.csv("data/screening_ta.csv", colClasses = "character"), read.csv("data/screening_ft.csv", colClasses = "character"))
  rb <- read.csv("data/rob2_assessments.csv"); rb <- rb[rb$assessor == "consensus", ]; rb$overall <- rob2_overall(rb[ROB2_DOMAINS])
  e <- evidence_effects(); s <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care"), ]
  pw <- ma_random(s$yi, s$vi, "REML", hksj = TRUE, hksj_floor = TRUE)
  nm <- netmeta_fit(); g <- nma_gls(read.csv("data/evidence_arms.csv"))
  dat <- nma_data(); bn <- bayes_nma(dat, iter = 5000, warmup = 1000, chains = 4, seed = cfg$seed)
  post <- as.data.frame(pooled(bn), check.names = FALSE)
  rh <- max(sapply(seq_len(ncol(post)), function(j) rhat(bn$chains, j)))
  trts <- c("Kelorin", "Renavex", "Renavex + SGLT2 inhibitor", "SGLT2 inhibitor")
  q <- function(x) sprintf("%.2f (%.2f-%.2f)", exp(median(x)), exp(quantile(x, .025)), exp(quantile(x, .975)))
  ev <- data.frame(treatment = trts, frequentist_vs_placebo = sprintf("%.2f (%.2f-%.2f)", exp(nm$TE.random[trts, "placebo"]), exp(nm$lower.random[trts, "placebo"]), exp(nm$upper.random[trts, "placebo"])),
                   bayesian_vs_placebo = sapply(trts, function(t) q(post[[t]])), bayesian_vs_sglt2 = sapply(trts, function(t) if (t == "SGLT2 inhibitor") "reference" else q(post[[t]] - post$`SGLT2 inhibitor`)))
  out(ev, "evidence_synthesis.csv")
  # 3-4. the reanalysis: stepped (deterministic), then probabilistic with the network's posterior
  tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
  nma <- data.frame(treatment = c("placebo", trts), vs_placebo_hr = c(1, exp(g$d[trts])))
  i2 <- with_nma_effects(inp, nma, combo = FALSE); i3 <- with_nma_effects(inp, nma, combo = TRUE)
  stepres <- function(lab, i) { f <- frontier(run_inputs(i)); fr <- f[f$status == "frontier", ]
    data.frame(step = lab, frontier = paste(sub(" \\(generic\\)", "", fr$option), collapse = " > "),
               combo_vs_sglt2 = if (nrow(fr) > 1) money(fr$icer[nrow(fr)]) else "dominant", renavex_alone = f$status[f$option == "Renavex"]) }
  steps <- rbind(data.frame(step = "0. Sponsor: vs placebo, 10 years, societal, deterministic", frontier = "-", combo_vs_sglt2 = "-", renavex_alone = money(cfg$sponsor_icer)),
                 stepres("1. Reference case: all comparators, payer, lifetime (Module 6)", inp),
                 stepres("2. + kidney-failure effects from the network (base case)", i2),
                 stepres("3. + the combination's own effect (scenario)", i3))
  out(steps, "reanalysis_steps.csv")
  dr <- nma_psa_draws(i2, post, cfg$draws, cfg$seed)
  ps <- run_psa_m6(dr, cols = c("option", "cost", "qaly")); out(ps, "psa_draws.csv")
  ex <- expected(ps); fp <- frontier(ex); di <- draw_inmb(ps, cfg$wtp)
  ac <- ceac(ps, cfg$ks); out(ac, "ceac.csv")
  pb <- function(k, o = COMBO) ac$probability[ac$k == k & ac$option == o]
  # 5. prices and budget impact
  thr <- threshold_prices(i2); inc <- use_increments(i2, LIST_PRICE)
  red <- c(0, 0.1, 0.2, 0.3, 0.5)
  ptab <- do.call(rbind, lapply(red, function(x) { m <- use_increments(i2, LIST_PRICE * (1 - x))
    data.frame(reduction = sprintf("%.0f%%", 100 * x), price = money(LIST_PRICE * (1 - x)),
               t(sapply(seq_len(nrow(m)), function(r) if (m[r, 1] < 0 && m[r, 2] > 0) "dominant" else money(m[r, 1] / m[r, 2]))) |> `colnames<-`(rownames(m)), check.names = FALSE) }))
  out(ptab, "price_table.csv"); out(data.frame(use = names(thr), threshold_price = unname(thr), d_qaly = inc[, "d_qaly"], d_cost = inc[, "d_cost"]), "threshold_prices.csv")
  bia <- read.csv("docs/m5_bia_results.csv"); bi <- function(p) sum(bia$budget_impact) * p / LIST_PRICE
  btab <- data.frame(price = c(LIST_PRICE, thr[["substitute"]]), budget_impact_3y = c(bi(LIST_PRICE), bi(thr[["substitute"]])))
  out(btab, "budget_impact.csv")
  # 6. equity
  pe <- eligible_by_quintile(); dc <- dcea(quintile_increments(i2, pe, pairs_m7[1:2]), pe); out(dc, "dcea.csv")
  eq <- read.csv("data/equity_inputs.csv")
  dineq <- function(u) { x <- dc[dc$use == u, ]; atkinson_index(eq$qale + x$net / eq$population, eq$population, 10.95) - atkinson_index(eq$qale, eq$population, 10.95) }
  # figures
  suppressPackageStartupMessages(library(ggplot2))
  g1 <- ggplot(ac, aes(k / 1000, probability, colour = option)) + geom_line(linewidth = 0.8) +
    scale_colour_manual(values = c("#9aa6bf", "#3ecf8e", "#22b8cf", "#f5a524", M7_COLOUR)) +
    labs(x = "Willingness to pay ($ thousands per QALY)", y = "Probability of highest net benefit", colour = NULL,
         title = "Acceptability curves, reanalysis base case (network effects, joint posterior draws)") + theme_minimal(base_size = 11) + theme(legend.position = "bottom")
  ggsave(file.path(cfg$out_dir, "ceac.png"), g1, width = 9, height = 5, dpi = 110)
  pr <- seq(0, 6000, 100); ic <- t(sapply(pr, function(p) { m <- use_increments(i2, p); cfg$wtp * m[, 2] - m[, 1] }))
  pl <- data.frame(price = rep(pr, 3), use = rep(colnames(ic), each = length(pr)), inmb = as.vector(ic))
  g2 <- ggplot(pl, aes(price, inmb / 1000, colour = use)) + geom_hline(yintercept = 0, colour = "grey60") + geom_vline(xintercept = LIST_PRICE, linetype = 2, colour = "grey50") +
    geom_line(linewidth = 1) + scale_colour_manual(values = c("add-on" = M7_COLOUR, "substitute" = "#f76b15", "no SGLT2i" = "#4f9cf9"), name = NULL) +
    labs(x = "Annual price of Renavex ($; dashed: list price)", y = "Incremental net monetary benefit at $50,000 ($ thousands)", title = "Where each use of Renavex stops being cost-effective") +
    theme_minimal(base_size = 11) + theme(legend.position = "bottom")
  ggsave(file.path(cfg$out_dir, "price.png"), g2, width = 9, height = 5, dpi = 110)
  # report
  rtab <- data.frame(Option = fp$option, `Expected cost` = money(fp$cost), `Expected QALYs` = sprintf("%.3f", fp$qaly), Status = fp$status,
                     `Sequential ICER` = ifelse(is.na(fp$icer), "", money(fp$icer)), check.names = FALSE)
  subtab <- data.frame(Item = sub$item, Sponsor = sub$sponsor_choice, `Reference case` = sub$reference_case, Meets = ifelse(sub$meets, "yes", "no"), check.names = FALSE)
  vals <- list(
    sponsor_icer = money(cfg$sponsor_icer), cheers_rep = chs[["reported"]], cheers_part = chs[["partial"]], cheers_not = chs[["not reported"]],
    n_records = format(sum(pc$identified), big.mark = ","), n_dup = format(pc$duplicates, big.mark = ","), n_studies = pc$studies, n_reports = pc$reports,
    n_low = sum(rb$overall == "low"), n_some = sum(rb$overall == "some concerns"), n_high = sum(rb$overall == "high"),
    sglt2_pw = hr_text(pw$mu, pw$ci), tau_med = sprintf("%.2f", median(post$tau)), rhat = sprintf("%.3f", rh),
    ren_vs_sglt2 = q(post$Renavex - post$`SGLT2 inhibitor`), combo_vs_sglt2 = q(post$`Renavex + SGLT2 inhibitor` - post$`SGLT2 inhibitor`),
    p_ren_better = sprintf("%.2f", mean(post$Renavex < post$`SGLT2 inhibitor`)),
    det_icer = money(as.numeric(gsub("[$,]", "", steps$combo_vs_sglt2[3]))), prob_icer = money(fp$icer[fp$option == COMBO]),
    frontier = paste(fp$option[fp$status == "frontier"], collapse = " > "), p50 = sprintf("%.2f", pb(50000)), p100 = sprintf("%.2f", pb(100000)),
    inmb = money(mean(di$inmb)), inmb_lo = money(quantile(di$inmb, .025)), inmb_hi = money(quantile(di$inmb, .975)),
    sub_icer = money(inc["substitute", "d_cost"] / inc["substitute", "d_qaly"]), thr_addon = money(thr[["add-on"]]), thr_sub = money(thr[["substitute"]]),
    thr_nosglt2 = money(thr[["no SGLT2i"]]), sub_cut = sprintf("%.0f%%", 100 * (1 - thr[["substitute"]] / LIST_PRICE)),
    bi_list = mill(bi(LIST_PRICE)), bi_sub = mill(bi(thr[["substitute"]])),
    net_addon = format(round(sum(dc$net[dc$use == "add-on"])), big.mark = ","), net_sub = format(round(sum(dc$net[dc$use == "substitute"])), big.mark = ","),
    low_share = sprintf("%.0f%%", 100 * sum(dc$net[dc$use == "add-on" & dc$q <= 2]) / sum(dc$net[dc$use == "add-on"])),
    ineq_addon = ifelse(dineq("add-on") < 0, "reduces", "increases"), ineq_sub = ifelse(dineq("substitute") < 0, "reduces", "increases"),
    n_draws = cfg$draws, sub_table = paste(md_table(subtab), collapse = "\n"), evidence_table = paste(md_table(ev), collapse = "\n"),
    steps_table = paste(md_table(steps), collapse = "\n"), results_table = paste(md_table(rtab), collapse = "\n"), price_table = paste(md_table(ptab), collapse = "\n"))
  rep <- fill(paste(readLines(cfg$template), collapse = "\n"), vals)
  writeLines(rep, file.path(cfg$out_dir, "report.md"))
  files <- sort(setdiff(list.files(cfg$out_dir), "MANIFEST.txt"))
  writeLines(sprintf("%s  %s", substr(unname(tools::md5sum(file.path(cfg$out_dir, files))), 1, 16), files), file.path(cfg$out_dir, "MANIFEST.txt"))
  invisible(list(report = rep, values = vals, prisma = pc, nm = nm, gls = g, rhat = rh, post = post, steps = steps, ps = ps, ex = ex, ac = ac,
                 thr = thr, i2 = i2, inc = inc, dcea = dc, bia = btab, inp = inp, tr = tr, pe = pe))
}

mill <- function(x) sprintf("$%.1f million", x / 1e6)
expected <- function(ps) { m <- aggregate(cbind(cost, qaly) ~ option, ps, mean); m[match(unique(ps$option), m$option), ] }
```

---

## 90.3 What the reanalysis finds (30 min)

```r
# Day 90: build the Module 7 capstone - the critique and reanalysis of the Renavex submission (about 30 s).
source("r/capstone_m7.R")
o <- build_m7()
cat(sprintf("records %s, duplicates %s, trials %d (%d reports); RoB 2: %d low, %d some concerns, %d high\n", o$values$n_records, o$values$n_dup,
            o$prisma$studies, o$prisma$reports, as.integer(o$values$n_low), as.integer(o$values$n_some), as.integer(o$values$n_high)))
cat(sprintf("Bayesian NMA: largest R-hat %s; Renavex vs SGLT2 inhibitor %s (P better %s); combination vs SGLT2 inhibitor %s\n",
            o$values$rhat, o$values$ren_vs_sglt2, o$values$p_ren_better, o$values$combo_vs_sglt2))
cat("\nstepped reanalysis:\n"); cat(sprintf("  %s\n     frontier: %s; combination vs SGLT2: %s; Renavex alone: %s\n", o$steps$step, o$steps$frontier, o$steps$combo_vs_sglt2, o$steps$renavex_alone), sep = "")
cat(sprintf("\nprobabilistic base case (%d draws): combination vs SGLT2 inhibitor %s per QALY; P(best) %s at $50,000, %s at $100,000; INMB %s (%s to %s)\n",
            M7$draws, o$values$prob_icer, o$values$p50, o$values$p100, o$values$inmb, o$values$inmb_lo, o$values$inmb_hi))
cat(sprintf("threshold prices at $50,000: add-on %s, substitute %s (%s cut), no SGLT2i %s; budget impact 3 y: %s at list, %s at %s\n",
            o$values$thr_addon, o$values$thr_sub, o$values$sub_cut, o$values$thr_nosglt2, o$values$bi_list, o$values$bi_sub, o$values$thr_sub))
cat(sprintf("equity: add-on net %s QALYs (%s to fifths 1-2, %s inequality); substitute net %s QALYs (%s inequality)\n",
            o$values$net_addon, o$values$low_share, o$values$ineq_addon, o$values$net_sub, o$values$ineq_sub))
for (f in c("ceac.png", "price.png")) file.copy(file.path(M7$out_dir, f), file.path("figures", paste0("day90_", f)), overwrite = TRUE)
cat(sprintf("\n%s: %s\n", M7$out_dir, paste(list.files(M7$out_dir), collapse = ", ")))
```

```text
records 1,831, duplicates 770, trials 17 (46 reports); RoB 2: 12 low, 3 some concerns, 2 high
Bayesian NMA: largest R-hat 1.002; Renavex vs SGLT2 inhibitor 0.93 (0.67-1.26) (P better 0.70); combination vs SGLT2 inhibitor 0.59 (0.39-0.90)

stepped reanalysis:
  0. Sponsor: vs placebo, 10 years, societal, deterministic
     frontier: -; combination vs SGLT2: -; Renavex alone: $11,032
  1. Reference case: all comparators, payer, lifetime (Module 6)
     frontier: SGLT2 inhibitor > Renavex + SGLT2 inhibitor; combination vs SGLT2: $10,420; Renavex alone: extendedly dominated
  2. + kidney-failure effects from the network (base case)
     frontier: SGLT2 inhibitor > Renavex + SGLT2 inhibitor; combination vs SGLT2: $12,610; Renavex alone: dominated
  3. + the combination's own effect (scenario)
     frontier: Renavex + SGLT2 inhibitor; combination vs SGLT2: dominant; Renavex alone: dominated

probabilistic base case (500 draws): combination vs SGLT2 inhibitor $11,371 per QALY; P(best) 0.92 at $50,000, 0.96 at $100,000; INMB $33,775 (-$13,840 to $84,254)
threshold prices at $50,000: add-on $5,015, substitute $1,940 (19% cut), no SGLT2i $5,260; budget impact 3 y: $140.8 million at list, $113.9 million at $1,940
equity: add-on net 21,033 QALYs (45% to fifths 1-2, reduces inequality); substitute net -3,485 QALYs (increases inequality)

capstone/m7_output: MANIFEST.txt, budget_impact.csv, ceac.csv, ceac.png, dcea.csv, evidence_synthesis.csv, price.png, price_table.csv, psa_draws.csv, reanalysis_steps.csv, report.md, submission_vs_reference_case.csv, threshold_prices.csv
```

The steps tell the story:

1. **The reference case.** The sponsor's Renavex-vs-placebo ICER ($11,032) answers a question nobody asked. With every relevant option, the frontier runs from the generic SGLT2 inhibitor to Renavex added to it, and Renavex alone drops off.
2. **The network's effects** raise the add-on's ICER to $12,610: the SGLT2 inhibitor is better than the course value assumed, so adding Renavex gains less.
3. **The combination's own effect** (scenario) makes it dominant, but it rests on one trial.

The probabilistic base case gives $11,371 per QALY. The combination is the best option in 92% of draws at $50,000 and 96% at $100,000. Its probabilistic ICER is lower than the deterministic one because model outputs are not linear in their inputs (Day 72).

---

## 90.4 Price, budget and equity (25 min)

From the report (`capstone/m7_output/report.md`), sections 5 and 6:

- Renavex is cost-effective at its list price as an add-on (threshold $5,015) and for patients who cannot take an SGLT2 inhibitor ($5,260).
- In place of an SGLT2 inhibitor it costs $69,883 per QALY and needs a 19% price cut (to $1,940).
- At $1,940 the 3-year budget impact in Ontario and Quebec falls from $140.8 million to $113.9 million.
- The add-on use is a win-win for health and equity; substitution at the list price is a lose-lose.

![Net benefit by price for each use](figures/day90_price.png)

![Acceptability curves](figures/day90_ceac.png)

---

## 90.5 Release checks (25 min)

```r
# Day 90: release checks for the Module 7 capstone.
source("r/capstone_m7.R")
o <- build_m7(); rep <- o$report; v <- o$values
checks <- list()
checks[["1. report filled; summary numbers match the result tables"]] <- !grepl("\\{[a-z_0-9]+\\}", rep) &&
  all(sapply(c(v$sponsor_icer, v$det_icer, v$prob_icer, v$p50, v$thr_sub, v$sub_cut, v$bi_list), function(x) grepl(x, rep, fixed = TRUE)))
pc <- o$prisma
checks[["2. PRISMA boxes add up; 17 trials"]] <- sum(pc$identified[1:4]) - pc$duplicates == pc$screened && pc$screened - pc$excluded_ta == pc$sought &&
  pc$sought - pc$not_retrieved == pc$assessed && pc$studies == 17
d <- max(abs(o$gls$d - o$nm$TE.common[names(o$gls$d), "placebo"]))
checks[["3. NMA: GLS = netmeta (common effect); Bayesian chains converged (R-hat < 1.01)"]] <- d < 1e-10 && o$rhat < 1.01
ic <- sapply(names(o$thr), function(u) { m <- use_increments(o$i2, o$thr[[u]]); m[u, "d_cost"] / m[u, "d_qaly"] })
cat(sprintf("ICER at each threshold price: %s\n", paste(sprintf("%s %.2f", names(ic), ic), collapse = "; ")))
checks[["4. each use costs exactly $50,000 per QALY at its threshold price"]] <- all(abs(ic - 50000) < 0.01)
dc <- o$dcea
checks[["5. DCEA: net = gained - displaced; total net = treated x (dQALY - dCost / $50,000)"]] <-
  max(abs(dc$net - (dc$gain - dc$displaced))) < 1e-6 && all(sapply(split(dc, dc$use), function(x) abs(sum(x$net) - sum(x$treated * (x$d_qaly - x$d_cost / 50000))) < 1e-6))
tmp <- tempfile(); cfg <- M7; cfg$out_dir <- tmp; invisible(build_m7(cfg))
checks[["6. a rebuild in a new folder gives identical files"]] <- identical(readLines(file.path(M7$out_dir, "MANIFEST.txt")), readLines(file.path(tmp, "MANIFEST.txt")))
for (n in names(checks)) cat(sprintf("%-82s %s\n", n, ifelse(checks[[n]], "PASS", "FAIL")))
if (!all(unlist(checks))) quit(status = 1)
```

```text
ICER at each threshold price: add-on 50000.00; substitute 50000.00; no SGLT2i 50000.00
1. report filled; summary numbers match the result tables                          PASS
2. PRISMA boxes add up; 17 trials                                                  PASS
3. NMA: GLS = netmeta (common effect); Bayesian chains converged (R-hat < 1.01)    PASS
4. each use costs exactly $50,000 per QALY at its threshold price                  PASS
5. DCEA: net = gained - displaced; total net = treated x (dQALY - dCost / $50,000) PASS
6. a rebuild in a new folder gives identical files                                 PASS
```

Each check protects a different part of the review:

1. The report says what the tables say.
2. The PRISMA arithmetic adds up.
3. The network gives the same answer by two methods, and the Bayesian chains converged.
4. Every threshold price, put back into the model, gives exactly $50,000 per QALY.
5. The DCEA's columns add up to the cost-effectiveness result.
6. A rebuild in an empty folder reproduces every file byte for byte.

---

## 90.6 The sponsor's comparator (15 min)

**Bug of the day.** The reanalysis is right, but the price condition is set from Renavex's ICER against standard care, the sponsor's comparator.

```r
# Day 90 bug of the day: the reanalysis is right, but the price condition is set from Renavex's ICER against
# standard care - the sponsor's comparator - for every use.
source("r/capstone_m7.R")
tr <- trial_load(); v <- trial_visits(tr); i2 <- with_nma_effects(model_inputs(tr, v), read.csv("docs/m7_nma.csv"), combo = FALSE)
m <- use_increments(i2, LIST_PRICE); thr <- threshold_prices(i2)
cat(sprintf("bug: Renavex vs standard care %s per QALY -> 'cost-effective at list price; up to %s a year'\n", money(m["no SGLT2i", 1] / m["no SGLT2i", 2]), money(thr[["no SGLT2i"]])))
cat(sprintf("right: for patients who can take an SGLT2 inhibitor, Renavex alone must be compared with it: %s per QALY; cost-effective only up to %s\n",
            money(m["substitute", 1] / m["substitute", 2]), money(thr[["substitute"]])))
cat("Standard care alone is dominated by the generic SGLT2 inhibitor; a price or condition set against it lets Renavex\n",
    "replace a cheaper, about equally effective drug. The comparator is the option patients would otherwise get.\n", sep = "")
```

```text
bug: Renavex vs standard care $11,158 per QALY -> 'cost-effective at list price; up to $5,260 a year'
right: for patients who can take an SGLT2 inhibitor, Renavex alone must be compared with it: $69,883 per QALY; cost-effective only up to $1,940
Standard care alone is dominated by the generic SGLT2 inhibitor; a price or condition set against it lets Renavex
replace a cheaper, about equally effective drug. The comparator is the option patients would otherwise get.
```

Against standard care, Renavex alone looks cost-effective up to $5,260 a year. But standard care is dominated by the generic SGLT2 inhibitor. For anyone who can take that inhibitor, Renavex replaces a cheap, about equally effective drug, and it is worth only $1,940. The comparator is what patients would otherwise receive; the sponsor's question is not the payer's.

---

## 90.7 The committee's base case (20 min)

**Try it (20 min).** The committee prefers the combination's own trial effect (step 3) as the base case. What happens to the add-on and to the substitute use?

<details><summary>Solution</summary>

```r
# Day 90 Try it: the committee prefers the combination's own trial effect (reanalysis step 3) as the base case.
# What happens to the add-on's ICER and threshold price, and to the substitute use?
source("r/capstone_m7.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); nma <- read.csv("docs/m7_nma.csv")
for (lab in c("step 2 (product of effects)", "step 3 (combination's own effect)")) {
  i <- with_nma_effects(inp, nma, combo = grepl("3", lab)); m <- use_increments(i, LIST_PRICE); t <- threshold_prices(i)
  cat(sprintf("%-34s add-on: dQALY %.3f, dCost %s, threshold %s | substitute threshold %s\n", lab, m["add-on", 2], money(m["add-on", 1]), money(t[["add-on"]]), money(t[["substitute"]])))
}
```

```text
step 2 (product of effects)        add-on: dQALY 0.894, dCost $11,273, threshold $5,015 | substitute threshold $1,940
step 3 (combination's own effect)  add-on: dQALY 1.163, dCost -$9,354, threshold $7,585 | substitute threshold $1,940
```

The add-on now saves $9,354 per patient and gains 1.163 QALYs. Its threshold price rises to $7,585, so it would be cost-effective at three times the list price. The substitute use does not change ($1,940), because it does not involve the combination. A base-case choice that hinges on one trial moves the price that could be justified by half, and the recommendation should say which choice was made and why.

</details>

---

## 90.8 Truth check (20 min)

```r
# Day 90 truth check: the capstone's decisions against the course world's truth.
source("r/capstone_m7.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
th <- read.csv(file.path(M7$out_dir, "threshold_prices.csv")); tt <- threshold_prices(t); f <- frontier(run_inputs(t))
cat(sprintf("true frontier at the list price: %s\n", paste(f$option[f$status == "frontier"], collapse = " > ")))
for (u in th$use) cat(sprintf("%-11s threshold price: capstone %s, truth %s -> condition at list price: capstone %s, truth %s\n", u, money(th$threshold_price[th$use == u]), money(tt[[u]]),
                              ifelse(th$threshold_price[th$use == u] >= LIST_PRICE, "none", "price cut"), ifelse(tt[[u]] >= LIST_PRICE, "none", "price cut")))
cat("The recommendation for the add-on and for patients who cannot take an SGLT2 inhibitor matches the truth. The price\n",
    "condition on substitute use does not: the network's estimates, off by chance in a few trials, ask for a cut the\n",
    "true effects do not justify. A committee sees only the estimates, which is why it should see their uncertainty too.\n", sep = "")
```

```text
true frontier at the list price: standard care > SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic)
add-on      threshold price: capstone $5,015, truth $5,636 -> condition at list price: capstone none, truth none
substitute  threshold price: capstone $1,940, truth $3,838 -> condition at list price: capstone price cut, truth none
no SGLT2i   threshold price: capstone $5,260, truth $5,755 -> condition at list price: capstone none, truth none
The recommendation for the add-on and for patients who cannot take an SGLT2 inhibitor matches the truth. The price
condition on substitute use does not: the network's estimates, off by chance in a few trials, ask for a cut the
true effects do not justify. A committee sees only the estimates, which is why it should see their uncertainty too.
```

The recommendation for the add-on and for patients who cannot take an SGLT2 inhibitor matches the truth: no price reduction needed. The substitution condition does not. With the true effects, Renavex alone would be cost-effective up to $3,838, so the 19% cut the review asks for is not justified. The review did nothing wrong; the evidence was off by chance in a few trials (Days 83–86). That is the course's last lesson on uncertainty. A price condition set at a point estimate inherits all the error of the evidence. The probabilistic results, the network's credible intervals and the value of further research are how a committee sees that.

---

## 90.9 SAS data checks (20 min)

The SAS deliverable for this capstone is a set of data checks on the evidence base. Reviewers run checks like these on a sponsor's extraction before trusting any synthesis.

```python
"""Day 90: the evidence base for SAS data checks (published, aggregate trial data; no patients)."""

import os

import pandas as pd

os.makedirs("sas_extract", exist_ok=True)
a = pd.read_csv("data/evidence_arms.csv")
a[["study_id", "acronym", "treatment", "n", "events", "person_years"]].to_csv("sas_extract/m7_evidence_arms.csv", index=False)
h = pd.read_csv("data/evidence_hr.csv")
h[["study_id", "acronym", "treatment", "comparator", "hr", "lower_95", "upper_95"]].to_csv("sas_extract/m7_evidence_hr.csv", index=False)
print(f"sas_extract/m7_evidence_arms.csv: {len(a)} arms; sas_extract/m7_evidence_hr.csv: {len(h)} contrasts")
```

```text
sas_extract/m7_evidence_arms.csv: 35 arms; sas_extract/m7_evidence_hr.csv: 18 contrasts
```

```sas
/* Day 90: data checks on the evidence base in SAS. Upload sas_extract/m7_evidence_arms.csv and
   sas_extract/m7_evidence_hr.csv to your corridor folder.
   1. Arm-level checks: events between 0 and n; person-years positive and below n x 5 years.
   2. Contrast-level checks: the HR inside its CI; the CI symmetric on the log scale (within rounding).
   3. The reported HR against the rate ratio recomputed from the arms (within rounding).
   4. Arms and patients by treatment. */
%let path = /home/u00000000/corridor;

data work.arms;
  infile "&path/m7_evidence_arms.csv" dsd firstobs=2 truncover;
  length study_id $14 acronym $12 treatment $30;
  input study_id $ acronym $ treatment $ n events person_years;
  rate = events / person_years;
  flag_events = (events < 0 or events > n);
  flag_py = (person_years <= 0 or person_years > n * 5);
run;

proc print data=work.arms noobs;
  where flag_events or flag_py;
  title "Arms failing a check (none expected)";
run;

data work.hr;
  infile "&path/m7_evidence_hr.csv" dsd firstobs=2 truncover;
  length study_id $14 acronym $12 treatment $30 comparator $30;
  input study_id $ acronym $ treatment $ comparator $ hr lower_95 upper_95;
  inside = (lower_95 <= hr <= upper_95);
  asym = abs((log(upper_95) - log(hr)) - (log(hr) - log(lower_95)));
run;

proc sql;
  create table work.check as
  select h.acronym, h.treatment, h.comparator, h.hr, t.rate / c.rate as rate_ratio format=6.3,
         abs(h.hr - calculated rate_ratio) as diff format=6.4, h.inside, h.asym format=6.4
  from work.hr as h
  inner join work.arms as t on h.study_id = t.study_id and h.treatment = t.treatment
  inner join work.arms as c on h.study_id = c.study_id and h.comparator = c.treatment;
  title "Reported HR vs rate ratio from the arms";
  select * from work.check;
  title "Summary of the checks";
  select count(*) as contrasts, sum(inside) as hr_inside_ci, max(diff) as max_diff format=6.4, max(asym) as max_log_asymmetry format=6.4 from work.check;
quit;

proc means data=work.arms sum n maxdec=0;
  class treatment;
  var n events;
  title "Arms, patients and events by treatment";
run;
```

What SAS should print, computed in pandas:

```python
"""Day 90: what the SAS data checks should print, computed in pandas."""

import numpy as np
import pandas as pd

a = pd.read_csv("sas_extract/m7_evidence_arms.csv")
h = pd.read_csv("sas_extract/m7_evidence_hr.csv")
bad = a[(a.events < 0) | (a.events > a.n) | (a.person_years <= 0) | (a.person_years > a.n * 5)]
print(f"arms failing a check: {len(bad)}")
a["rate"] = a.events / a.person_years
m = h.merge(a[["study_id", "treatment", "rate"]], on=["study_id", "treatment"]).merge(
    a[["study_id", "treatment", "rate"]].rename(columns={"treatment": "comparator", "rate": "rate_c"}), on=["study_id", "comparator"])
m["rate_ratio"] = m.rate / m.rate_c
m["diff"] = (m.hr - m.rate_ratio).abs()
m["inside"] = (m.lower_95 <= m.hr) & (m.hr <= m.upper_95)
m["asym"] = ((np.log(m.upper_95) - np.log(m.hr)) - (np.log(m.hr) - np.log(m.lower_95))).abs()
print(f"contrasts {len(m)}, HR inside CI {m.inside.sum()}, max |HR - rate ratio| {m['diff'].max():.4f}, max log asymmetry {m.asym.max():.4f}")
print(a.groupby("treatment")[["n", "events"]].agg(["sum", "count"]).to_string())
```

```text
arms failing a check: 0
contrasts 18, HR inside CI 18, max |HR - rate ratio| 0.0044, max log asymmetry 0.0190
                               n       events      
                             sum count    sum count
treatment                                          
Kelorin                     3400     5    277     5
Renavex                     2065     2    151     2
Renavex + SGLT2 inhibitor    700     1     51     1
SGLT2 inhibitor             7425    12    653    12
placebo                    10785    13   1144    13
standard care                275     2     17     2
```

All 35 arms pass, all 18 HRs lie inside their CIs, and every reported HR is within 0.0044 of the rate ratio recomputed from the arms (rounding to two decimals). A transcription error in a sponsor's evidence table would show up here as a failed check or a large difference.

---

## 90.10 The report (35 min)

`capstone/m7_output/report.md` follows the order of a CDA-AMC review: summary, the submission, the clinical evidence, issues with the economic evaluation, the reanalysis, price and budget, equity, other evidence, a mock recommendation and the reanalysis's own limitations. Read it as a committee member would: the summary first, then the stepped table, then the conditions. Then check that every number you quote can be traced to a table in the folder. `capstone/README_m7.md` lists the files.

> **Why it matters at work:** this is the work of a CDA-AMC or INESSS reviewer, and of the consultants who prepare sponsors for it. It means reading a submission critically, synthesizing the evidence independently, re-running the model one change at a time, and translating the results into conditions and a price. For a portfolio, it pairs with the Module 6 capstone. Day 80 showed you can build a model; Day 90 shows you can challenge one.
>
> **Where you'll meet this:** CDA-AMC Reimbursement Recommendations and pharmacoeconomic review reports; INESSS *avis au ministre*; CDA-AMC's Quantitative Methods Manual and economic guidelines; CHEERS 2022.

---

## 90.11 Check it in Python, save your work (20 min)

```python
"""Day 90: two capstone results re-derived from its output files in pandas."""

import pandas as pd

t = pd.read_csv("capstone/m7_output/threshold_prices.csv")
for _, r in t.iterrows():
    slope = (50000 * r.d_qaly - r.d_cost) / (r.threshold_price - 2400)
    print(f"{r.use:11s} ICER at list ${r.d_cost / r.d_qaly:,.0f}; at the threshold price "
          f"${(r.d_cost + slope * (r.threshold_price - 2400)) / r.d_qaly:,.0f} per QALY")
d = pd.read_csv("capstone/m7_output/dcea.csv")
print(d.groupby("use")[["gain", "displaced", "net"]].sum().round(0).to_string())
```

```text
add-on      ICER at list $12,610; at the threshold price $50,000 per QALY
substitute  ICER at list $69,883; at the threshold price $50,000 per QALY
no SGLT2i   ICER at list $11,158; at the threshold price $50,000 per QALY
               gain  displaced      net
use                                    
add-on      30187.0     9154.0  21033.0
substitute   9648.0    13133.0  -3485.0
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 90: Module 7 capstone - critique and reanalysis of the Renavex submission, prices, equity, SAS data checks"
```

### Day 90 checklist

- [ ] I appraise a sponsor's submission against the reference case and CHEERS 2022, and list its issues
- [ ] I build the clinical evidence for a review from a systematic review, risk of bias and network meta-analysis
- [ ] I reanalyse a submission one change at a time, then probabilistically with joint posterior draws
- [ ] I set price conditions for each way a drug could be used, against the right comparator
- [ ] I write a reproducible review with release checks, an equity section and a mock recommendation

## Bloc français (30 min)

**Thème : le rapport de réévaluation.**

> Le promoteur compare Renavex au placebo, sur dix ans et selon une perspective sociétale. Notre réanalyse compare toutes les options pertinentes, sur toute la vie, selon la perspective du payeur public, avec les effets issus de la méta-analyse en réseau. En ajout à un inhibiteur du SGLT2, Renavex coûte environ 11 400 $ par QALY gagné ; utilisé à la place de l'inhibiteur du SGLT2, il exigerait une baisse de prix de 19 %.

| Français | English |
|---|---|
| la présentation du promoteur | the sponsor's submission |
| l'évaluation critique | critical appraisal |
| la réanalyse par étapes | stepped reanalysis |
| le scénario de référence | base case |
| l'analyse de scénarios | scenario analysis |
| le comparateur pertinent | relevant comparator |
| la frontière d'efficience | efficiency frontier |
| le prix seuil | threshold price |
| la condition de remboursement | reimbursement condition |
| le comité d'experts | expert committee |
| la limite de l'analyse | limitation of the analysis |
| la reproductibilité | reproducibility |

**Exercices**

1. Translate: "The sponsor's question is not the payer's."
2. Translate: « Une condition de prix fondée sur une estimation ponctuelle hérite de toute l'erreur des données probantes. »
3. In three French sentences, summarize the mock recommendation for Renavex.

<details><summary>Réponses</summary>

1. *La question du promoteur n'est pas celle du payeur.*
2. "A price condition based on a point estimate inherits all the error of the evidence."
3. Example: *Nous recommandons de rembourser Renavex avec conditions. Il devrait être utilisé en ajout à un inhibiteur du SGLT2, ou seul lorsque celui-ci ne peut pas être utilisé. Il ne devrait pas remplacer un inhibiteur du SGLT2 sans une baisse de prix d'au moins 19 %.*

</details>
