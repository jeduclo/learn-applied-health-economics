# DAY 74 — Microsimulation I: Patient-Level Histories

A cohort model moves fractions of a cohort between states. A microsimulation moves people, one at a time, each with their own random history. Today you build an individual-level version of the Renavex model, with the same transition probabilities and the same counting. You show that its average converges to the cohort model, measure how many simulated people that takes, and look at what only individuals can show: the spread of outcomes between people, and counts of events a service planner needs.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 74.1 Why simulate individuals |
| 0:25 – 1:05 | 74.2 The microsimulation |
| 1:05 – 1:20 | Break |
| 1:20 – 1:55 | 74.3 Verification against the cohort model |
| 1:55 – 2:25 | 74.4 Monte Carlo error |
| 2:25 – 2:40 | Break |
| 2:40 – 3:15 | 74.5 What only individuals show |
| 3:15 – 3:35 | 74.6 One random number for everybody |
| 3:35 – 3:55 | 74.7 Truth check |
| 3:55 – 4:35 | 74.8 Mini-project: the verification note |
| 4:35 – 5:00 | 74.9 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 74.1 Why simulate individuals (25 min)

A cohort model has no memory except what is built into its states (Day 66's tunnels). An individual carries their own history: when they reached kidney failure, how long they have been on dialysis, how many events they have had. Microsimulation is the natural structure when:

- transitions depend on history in ways that would need too many states;
- outcomes depend on individual characteristics non-linearly;
- the question is about distributions or counts rather than means.

Each simulated person's path is random. That randomness is **first-order uncertainty**: it says nothing about which treatment is better and must be averaged away. A 2006 review of NICE appraisals found that patient-level models were often chosen for reasons a cohort model could handle (history, sampling patient characteristics), and that only one in six ran a probabilistic analysis. Day 75 shows why that is hard.

---

## 74.2 The microsimulation (40 min)

Each simulated person starts in CKD. In each month one uniform random number decides their move, using exactly the cohort model's transition probabilities. Life-years are counted at cycle boundaries with the half-cycle correction. The mean over people therefore estimates exactly what the cohort model computes.

```r
# Individual-level state-transition microsimulation. Each simulated person (a row of X) walks through monthly
# cycles; each cycle one uniform draw decides their move, using the same transition probabilities as the
# cohort model (competing exits from CKD converted together). Life-years, QALYs and costs are counted at the
# cycle boundaries with the half-cycle correction, as in the cohort model, so the mean over many people
# estimates exactly what the cohort model computes.
#   o: one option (renavex, kf_hr, death_hr, annual_cost). seed: the same seed gives every person the same
#   uniforms under every option (common random numbers). shared = TRUE draws ONE uniform per cycle for
#   everybody (Day 74's bug).
microsim <- function(p, X, o, u, k, dt = 1 / 12, horizon = 35, rate = 0.015, seed = 1, shared = FALSE) {
  set.seed(seed)
  n <- nrow(X); X <- as.matrix(X[, c("rx", "age10", "egfr10")]); X[, "rx"] <- o$renavex
  N <- round(horizon / dt); w <- cycle_weights(N, dt, "trapezoid", rate); w0 <- cycle_weights(N, dt, "trapezoid", 0)
  rk <- p$kf_scale * o$kf_hr * exp(drop(X %*% p$kf_beta)); rd <- p$death_rate * o$death_hr * exp(drop(X %*% p$death_beta))
  state <- rep(0L, n)                                                # 0 CKD, 1 kidney failure, 2 dead
  ly0 <- ly1 <- ly_und <- ly1_und <- numeric(n); t_kf <- t_death <- rep(NA_real_, n)
  add <- function(j) {
    a0 <- state == 0L; a1 <- state == 1L
    ly0[a0] <<- ly0[a0] + w[j]; ly1[a1] <<- ly1[a1] + w[j]
    ly_und[a0 | a1] <<- ly_und[a0 | a1] + w0[j]; ly1_und[a1] <<- ly1_und[a1] + w0[j]
  }
  add(1)
  for (j in seq_len(N)) {
    t0 <- (j - 1) * dt; t1 <- j * dt
    dk <- rk * (t1^p$kf_shape - t0^p$kf_shape); dd <- rd / p$b * (exp(p$b * t1) - exp(p$b * t0))
    stay <- exp(-dk - dd); to_kf <- dk / (dk + dd) * (1 - stay); die_kf <- 1 - exp(-p$hr_after_kf * dd)
    r <- if (shared) rep(runif(1), n) else runif(n)
    c0 <- state == 0L; c1 <- state == 1L
    new_kf <- c0 & r < to_kf; new_d0 <- c0 & !new_kf & r < to_kf + (1 - stay - to_kf); new_d1 <- c1 & r < die_kf
    state[new_kf] <- 1L; state[new_d0 | new_d1] <- 2L
    t_kf[new_kf] <- t1; t_death[new_d0 | new_d1] <- t1
    add(j + 1)
  }
  qaly <- u[["no_kf"]] * ly0 + u[["kf"]] * ly1
  cost <- (k[["base"]] + o$annual_cost + o$renavex * k[["renavex"]]) * (ly0 + ly1) + k[["dialysis"]] * ly1
  data.frame(ly = ly0 + ly1, qaly = qaly, cost = cost, ly_undiscounted = ly_und, ly_kf_undiscounted = ly1_und, t_kf = t_kf, t_death = t_death)
}
```

Two design choices matter:

- **One random number per person per cycle.** Simulated people must be independent.
- **The same seed under every option.** These are common random numbers: the same person meets the same luck under every option, so differences between options are not drowned by chance.

---

## 74.3 Verification against the cohort model (35 min)

```r
# Day 74.2-74.4: the microsimulation against the cohort model. Same transition probabilities, same counting;
# the mean over simulated people should converge to the cohort model's per-patient results as people increase.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); o <- inp$options
co <- markov_options(tr, inp$p, o, inp$u, inp$k)                       # every patient, cohort (Day 66)
cat(sprintf("cohort model (every trial patient): generic SGLT2 inhibitor %.4f QALYs, $%s; combination %.4f QALYs, $%s; INMB $%s\n\n",
            co$qaly[2], dollars(co$cost[2]), co$qaly[5], dollars(co$cost[5]), dollars(50000 * (co$qaly[5] - co$qaly[2]) - (co$cost[5] - co$cost[2]))))
rows <- list()
for (copies in c(1, 5, 20)) {
  X <- sim_population(tr, copies)
  t0 <- Sys.time(); a <- microsim(inp$p, X, o[2, ], inp$u, inp$k, seed = 74); b <- microsim(inp$p, X, o[5, ], inp$u, inp$k, seed = 74)
  el <- as.numeric(Sys.time() - t0, units = "secs")
  d <- 50000 * (b$qaly - a$qaly) - (b$cost - a$cost)
  rows[[length(rows) + 1]] <- data.frame(people = nrow(X), qaly_sglt2 = mean(a$qaly), se_qaly = sd(a$qaly) / sqrt(nrow(X)), cost_sglt2 = mean(a$cost),
                                         se_cost = sd(a$cost) / sqrt(nrow(X)), inmb = mean(d), se_inmb = sd(d) / sqrt(nrow(X)), seconds = el)
}
r <- do.call(rbind, rows)
write.csv(r, "docs/m6_microsim_verification.csv", row.names = FALSE)
cat(sprintf("%8s%14s%10s%14s%10s%12s%10s\n", "people", "QALYs SGLT2", "MC SE", "cost SGLT2", "MC SE", "INMB", "MC SE"))
for (i in seq_len(nrow(r))) cat(sprintf("%8s%14.4f%10.4f%14s%10s%12s%10s\n", format(r$people[i], big.mark = ","), r$qaly_sglt2[i], r$se_qaly[i], dollars(r$cost_sglt2[i]),
                                        dollars(r$se_cost[i]), dollars(r$inmb[i]), dollars(r$se_inmb[i])))
cat(sprintf("\n60,000 people: QALYs within %.1f Monte Carlo SEs of the cohort model, cost within %.1f, INMB within %.1f\n",
            abs(r$qaly_sglt2[3] - co$qaly[2]) / r$se_qaly[3], abs(r$cost_sglt2[3] - co$cost[2]) / r$se_cost[3],
            abs(r$inmb[3] - (50000 * (co$qaly[5] - co$qaly[2]) - (co$cost[5] - co$cost[2]))) / r$se_inmb[3]))
```

```text
cohort model (every trial patient): generic SGLT2 inhibitor 8.8889 QALYs, $223,342; combination 9.7980 QALYs, $232,539; INMB $36,258

  people   QALYs SGLT2     MC SE    cost SGLT2     MC SE        INMB     MC SE
   3,000        8.9475    0.0933       220,461     5,070      39,063     3,224
  15,000        8.9319    0.0412       222,951     2,281      35,491     1,369
  60,000        8.8855    0.0206       222,959     1,149      36,186       695

60,000 people: QALYs within 0.2 Monte Carlo SEs of the cohort model, cost within 0.3, INMB within 0.1
```

With 60,000 simulated people, the mean QALYs, cost and incremental NMB are within 0.1–0.3 Monte Carlo standard errors of the cohort model. This is the microsimulation's first and most important check: with no feature that needs individuals, it must reproduce the cohort model.

---

## 74.4 Monte Carlo error (30 min)

The Monte Carlo standard error falls with the square root of the number of people. 3,000 people leave $3,224 of noise on an incremental NMB of $36,000; 60,000 leave $695. The run takes a few seconds per option because R updates all 60,000 people's states at once in each cycle (vectorized), instead of looping over people.

**Try it (15 min).** Compare the incremental NMB with common random numbers (same seed under both options) and with independent random numbers, over ten replications.

<details><summary>Solution</summary>

```r
# Day 74 Try it: the incremental NMB with common random numbers (same seed under both options) and with
# independent streams, ten replications of 15,000 people each.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); o <- inp$options; X <- sim_population(tr, 5)
res <- t(sapply(1:10, function(r) {
  a <- microsim(inp$p, X, o[2, ], inp$u, inp$k, seed = 100 + r)
  c(crn = mean(50000 * (microsim(inp$p, X, o[5, ], inp$u, inp$k, seed = 100 + r)$qaly - a$qaly) -
               (microsim(inp$p, X, o[5, ], inp$u, inp$k, seed = 100 + r)$cost - a$cost)),
    independent = { b <- microsim(inp$p, X, o[5, ], inp$u, inp$k, seed = 500 + r); mean(50000 * b$qaly - b$cost) - mean(50000 * a$qaly - a$cost) })
}))
cat(sprintf("common random numbers: mean INMB $%s, SD across replications $%s\n", dollars(mean(res[, "crn"])), dollars(sd(res[, "crn"]))))
cat(sprintf("independent streams:   mean INMB $%s, SD across replications $%s\n", dollars(mean(res[, "independent"])), dollars(sd(res[, "independent"]))))
cat(sprintf("variance ratio %.1f: independent streams need about that many times more people for the same precision\n", var(res[, "independent"]) / var(res[, "crn"])))
```

```text
common random numbers: mean INMB $35,914, SD across replications $1,095
independent streams:   mean INMB $33,728, SD across replications $2,653
variance ratio 5.9: independent streams need about that many times more people for the same precision
```

Common random numbers cut the variance of the difference by a factor of about 6. Independent streams would need six times as many simulated people for the same precision. The trick is free: just reset the seed before each option.

</details>

---

## 74.5 What only individuals show (35 min)

```r
# Day 74.5: what only individuals can show - the spread of outcomes between people, and event counts.
# 60,000 simulated people (the trial's patients x 20) under the generic SGLT2 inhibitor and the combination.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); o <- inp$options
X <- sim_population(tr, 20)
a <- microsim(inp$p, X, o[2, ], inp$u, inp$k, seed = 74); b <- microsim(inp$p, X, o[5, ], inp$u, inp$k, seed = 74)
q <- function(x) quantile(x, c(.1, .5, .9))
for (s in list(list("generic SGLT2 inhibitor", a), list("combination", b))) { d <- s[[2]]; kf <- !is.na(d$t_kf)
  cat(sprintf("%-24s reach KF %.3f | life-years (undiscounted) P10/50/90 %.1f / %.1f / %.1f | years with KF among those who reach it P10/50/90 %.1f / %.1f / %.1f | lifetime cost P10/50/90 $%s / $%s / $%s\n",
              s[[1]], mean(kf), q(d$ly_undiscounted)[1], q(d$ly_undiscounted)[2], q(d$ly_undiscounted)[3], q(d$ly_kf_undiscounted[kf])[1], q(d$ly_kf_undiscounted[kf])[2],
              q(d$ly_kf_undiscounted[kf])[3], dollars(q(d$cost)[1]), dollars(q(d$cost)[2]), dollars(q(d$cost)[3]))) }
inc <- do.call(rbind, lapply(1:10, function(y) data.frame(year = y, sglt2 = 1000 * mean(!is.na(a$t_kf) & a$t_kf > y - 1 & a$t_kf <= y),
                                                         combination = 1000 * mean(!is.na(b$t_kf) & b$t_kf > y - 1 & b$t_kf <= y))))
write.csv(inc, "docs/m6_kf_incidence.csv", row.names = FALSE)
cat("\nnew kidney failure (dialysis starts) per 1,000 people, by year:\n")
for (i in seq_len(nrow(inc))) cat(sprintf("  year %2d: %5.1f vs %5.1f (%+.0f%%)\n", inc$year[i], inc$sglt2[i], inc$combination[i], 100 * (inc$combination[i] / inc$sglt2[i] - 1)))
dur <- (a$t_death - a$t_kf)[!is.na(a$t_kf) & a$t_kf <= 10]; dur[is.na(dur)] <- 35 - a$t_kf[!is.na(a$t_kf) & a$t_kf <= 10][is.na(dur)]
write.csv(data.frame(per_mille = 1:999, years = quantile(dur, (1:999) / 1000, names = FALSE)), "docs/m6_dialysis_durations.csv", row.names = FALSE)
cat(sprintf("\ntime on dialysis (kidney failure within 10 years, generic SGLT2 inhibitor; %s people): mean %.2f, median %.2f, P90 %.2f years\n",
            format(length(dur), big.mark = ","), mean(dur), median(dur), quantile(dur, .9)))
cat(sprintf("simulated people with fewer QALYs under the combination than under the SGLT2 inhibitor (same random numbers): %.1f%%\n", 100 * mean(b$qaly < a$qaly)))
```

```text
generic SGLT2 inhibitor  reach KF 0.521 | life-years (undiscounted) P10/50/90 3.3 / 12.3 / 24.8 | years with KF among those who reach it P10/50/90 0.8 / 4.8 / 14.5 | lifetime cost P10/50/90 $15,282 / $86,939 / $637,491
combination              reach KF 0.455 | life-years (undiscounted) P10/50/90 3.7 / 13.7 / 27.0 | years with KF among those who reach it P10/50/90 0.8 / 4.9 / 15.0 | lifetime cost P10/50/90 $24,828 / $115,907 / $637,148

new kidney failure (dialysis starts) per 1,000 people, by year:
  year  1:  37.2 vs  27.0 (-27%)
  year  2:  43.6 vs  32.2 (-26%)
  year  3:  42.3 vs  32.2 (-24%)
  year  4:  39.2 vs  30.5 (-22%)
  year  5:  38.7 vs  29.9 (-23%)
  year  6:  36.1 vs  29.5 (-18%)
  year  7:  33.1 vs  27.5 (-17%)
  year  8:  30.0 vs  25.3 (-16%)
  year  9:  27.1 vs  24.4 (-10%)
  year 10:  24.3 vs  22.3 (-8%)

time on dialysis (kidney failure within 10 years, generic SGLT2 inhibitor; 21,103 people): mean 7.37, median 5.75, P90 16.08 years
simulated people with fewer QALYs under the combination than under the SGLT2 inhibitor (same random numbers): 13.6%
```

```r
# Day 74.5: forty simulated lives under the generic SGLT2 inhibitor - time in CKD, with kidney failure, dead.
source("r/microsim.R")
suppressPackageStartupMessages(library(ggplot2))
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
X <- tr[c("rx", "age10", "egfr10")][1:40, ]
a <- microsim(inp$p, X, inp$options[2, ], inp$u, inp$k, seed = 7)
end <- ifelse(is.na(a$t_death), 35, a$t_death); kf <- ifelse(is.na(a$t_kf), end, a$t_kf)
d <- data.frame(id = factor(1:40, levels = 40:1), kf = kf, end = end)
g <- ggplot(d) + geom_segment(aes(x = 0, xend = kf, y = id, yend = id, colour = "CKD"), linewidth = 2.2) +
  geom_segment(data = d[d$kf < d$end, ], aes(x = kf, xend = end, y = id, yend = id, colour = "kidney failure"), linewidth = 2.2) +
  scale_colour_manual(values = c(CKD = "#4f9cf9", `kidney failure` = "#f5a524")) +
  labs(x = "Years", y = "Simulated person", colour = NULL, title = "Forty simulated lives (generic SGLT2 inhibitor); each ends at death or 35 years") +
  theme_minimal(base_size = 11) + theme(axis.text.y = element_blank(), legend.position = "bottom")
ggsave("figures/day74_histories.png", g, width = 9, height = 6, dpi = 110)
cat("figures/day74_histories.png written\n")
```

![Forty simulated lives under the generic SGLT2 inhibitor](figures/day74_histories.png)

Means hide enormous spread:

- Life expectancy ranges from 3.3 years (10th percentile) to 24.8 (90th).
- Among those who reach kidney failure, years on dialysis range from 0.8 to 14.5.
- Lifetime cost ranges from $15,000 to $637,000.

The combination cuts new kidney failure by about a quarter in the first five years, with the effect fading later as delayed cases arrive.

Under common random numbers, 13.6% of simulated people have *fewer* QALYs with the combination. These are people who would have reached kidney failure anyway and spend extra years alive with it. This is not a harm of the drug, and it is not a decision quantity. An individual's "treatment effect" in a simulation depends on the random numbers, and the decision rests on the mean (Day 75).

The two counts here, dialysis starts by year and time on dialysis, are exactly what a renal program needs for capacity planning (Day 76).

---

## 74.6 One random number for everybody (20 min)

**Bug of the day.** `runif(1)` instead of `runif(n)`: one random number per cycle, shared by everybody.

```r
# Day 74.6 bug of the day: one random number per cycle for everybody (runif(1)) instead of one per person.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); o <- inp$options
co <- markov_options(tr, inp$p, o[2, ], inp$u, inp$k)
for (seed in 1:4) { a <- microsim(inp$p, sim_population(tr, 5), o[2, ], inp$u, inp$k, seed = seed, shared = TRUE)
  cat(sprintf("bug, seed %d: mean QALYs %.3f (cohort %.3f); share reaching KF %.3f; people alive at 20 years %.3f\n", seed, mean(a$qaly), co$qaly,
              mean(!is.na(a$t_kf)), mean(is.na(a$t_death) | a$t_death > 20))) }
a <- microsim(inp$p, sim_population(tr, 5), o[2, ], inp$u, inp$k, seed = 1)
cat(sprintf("right, seed 1: mean QALYs %.3f; share reaching KF %.3f; alive at 20 years %.3f\n", mean(a$qaly), mean(!is.na(a$t_kf)), mean(is.na(a$t_death) | a$t_death > 20)))
```

```text
bug, seed 1: mean QALYs 17.864 (cohort 8.889); share reaching KF 0.000; people alive at 20 years 0.773
bug, seed 2: mean QALYs 10.527 (cohort 8.889); share reaching KF 0.046; people alive at 20 years 0.379
bug, seed 3: mean QALYs 11.216 (cohort 8.889); share reaching KF 0.010; people alive at 20 years 0.547
bug, seed 4: mean QALYs 8.197 (cohort 8.889); share reaching KF 0.534; people alive at 20 years 0.431
right, seed 1: mean QALYs 8.869; share reaching KF 0.523; alive at 20 years 0.204
```

Everyone with the same covariates moves together. Since all patients share similar transition probabilities, the whole population either stays or leaves at once. With seed 1, nobody reaches kidney failure and mean QALYs are double the right value; with seed 4, results are below it. The "mean" is effectively a sample of one. The simplest check is to run several seeds: a correct microsimulation of 15,000 people gives nearly the same mean every time.

---

## 74.7 Truth check (20 min)

```r
# Day 74 truth check: the microsimulation with the generator's true hazards against the trial patients' own
# true event times (same patients, each simulated 20 times; the truth arm as randomized).
source("r/microsim.R")
tr <- trial_load(); ti <- true_inputs(tr); inp <- model_inputs(tr, trial_visits(tr))
truth <- read.csv("data/truth/trial_event_times.csv"); tt <- truth[match(tr$patient_id, truth$patient_id), ]
x <- tr$rx == 0; std <- data.frame(option = "standard care", renavex = 0, kf_hr = 1, death_hr = 1, annual_cost = 0)
for (nm in c("true hazards", "fitted hazards")) {
  p <- if (nm == "true hazards") ti$p else inp$p
  a <- microsim(p, sim_population(tr[x, ], 20), std, inp$u, inp$k, seed = 74)
  kf <- !is.na(a$t_kf)
  cat(sprintf("%-15s reach KF within 35 y %.3f; years with KF per person who reaches it %.2f; life-years %.2f\n", nm, mean(kf), mean(a$ly_kf_undiscounted[kf]), mean(a$ly_undiscounted)))
}
k <- tt$t_kidney_failure[x]; d <- pmin(tt$t_death[x], 35); has <- !is.na(k) & k < 35
cat(sprintf("%-15s reach KF within 35 y %.3f; years with KF per person who reaches it %.2f; life-years %.2f\n", "true times", mean(has), mean(d[has] - k[has]), mean(d)))
```

```text
true hazards    reach KF within 35 y 0.625; years with KF per person who reaches it 6.01; life-years 12.20
fitted hazards  reach KF within 35 y 0.558; years with KF per person who reaches it 6.23; life-years 12.65
true times      reach KF within 35 y 0.622; years with KF per person who reaches it 6.04; life-years 12.19
```

With the generator's true hazards, the microsimulation reproduces the trial patients' true lifetimes almost exactly:

| | Reach KF within 35 years | Years with KF among those who reach it | Life-years |
|---|---|---|---|
| Microsimulation, true hazards | 0.625 | 6.01 | 12.20 |
| True times | 0.622 | 6.04 | 12.19 |

With the fitted hazards, it carries the model's estimation error: too few reach kidney failure (0.558), and life is slightly too long. The structure is verified; the inputs are what limit it.

---

## 74.8 Mini-project: the verification note (40 min)

```r
# Day 74.7 mini-project: the microsimulation's verification note.
source("r/microsim.R")
r <- read.csv("docs/m6_microsim_verification.csv"); inc <- read.csv("docs/m6_kf_incidence.csv"); du <- read.csv("docs/m6_dialysis_durations.csv")
txt <- c("# Renavex microsimulation: verification and what it adds (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  "The microsimulation moves simulated people one month at a time with the cohort model's transition probabilities, one random number per person per month, and counts life-years, QALYs and costs the same way (half-cycle correction, 1.5%).", "",
  "## Convergence to the cohort model (generic SGLT2 inhibitor; combination vs SGLT2 at $50,000)", "",
  "| People | QALYs (MC SE) | Cost (MC SE) | Incremental NMB (MC SE) |", "|---:|---:|---:|---:|",
  sprintf("| %s | %.4f (%.4f) | $%s ($%s) | $%s ($%s) |", format(r$people, big.mark = ","), r$qaly_sglt2, r$se_qaly, dollars(r$cost_sglt2), dollars(r$se_cost), dollars(r$inmb), dollars(r$se_inmb)), "",
  "## What only the microsimulation gives", "",
  "| Year | New kidney failure per 1,000, SGLT2 | Combination |", "|---:|---:|---:|",
  sprintf("| %d | %.1f | %.1f |", inc$year, inc$sglt2, inc$combination), "",
  sprintf("Time on dialysis after kidney failure (within 10 years, SGLT2): median %.1f years, 90th percentile %.1f years. These feed the dialysis-unit simulation (Day 76).",
          du$years[500], du$years[900]), "",
  "Checks: one random number per person per cycle; the same seed under every option (common random numbers); mean results within Monte Carlo error of the cohort model.")
writeLines(txt, "docs/m6_microsim.md")
cat(sprintf("docs/m6_microsim.md written (%d lines)\n", length(txt)))
```

```markdown
# Renavex microsimulation: verification and what it adds (course scenario)

*Renavex, its trial and all course values are invented.*

The microsimulation moves simulated people one month at a time with the cohort model's transition probabilities, one random number per person per month, and counts life-years, QALYs and costs the same way (half-cycle correction, 1.5%).

## Convergence to the cohort model (generic SGLT2 inhibitor; combination vs SGLT2 at $50,000)

| People | QALYs (MC SE) | Cost (MC SE) | Incremental NMB (MC SE) |
|---:|---:|---:|---:|
|  3,000 | 8.9475 (0.0933) | $220,461 ($5,070) | $39,063 ($3,224) |
| 15,000 | 8.9319 (0.0412) | $222,951 ($2,281) | $35,491 ($1,369) |
| 60,000 | 8.8855 (0.0206) | $222,959 ($1,149) | $36,186 ($  695) |

## What only the microsimulation gives

| Year | New kidney failure per 1,000, SGLT2 | Combination |
|---:|---:|---:|
| 1 | 37.1 | 27.0 |
| 2 | 43.6 | 32.2 |
| 3 | 42.3 | 32.2 |
| 4 | 39.2 | 30.4 |
| 5 | 38.7 | 29.9 |
| 6 | 36.1 | 29.5 |
| 7 | 33.1 | 27.5 |
| 8 | 30.0 | 25.3 |
| 9 | 27.1 | 24.4 |
| 10 | 24.3 | 22.3 |

Time on dialysis after kidney failure (within 10 years, SGLT2): median 5.8 years, 90th percentile 16.1 years. These feed the dialysis-unit simulation (Day 76).

Checks: one random number per person per cycle; the same seed under every option (common random numbers); mean results within Monte Carlo error of the cohort model.
```

> **Why it matters at work:** patient-level simulations are common in diabetes, cardiovascular and oncology submissions (for example, the UKPDS Outcomes Model and similar diabetes simulators). Reviewers ask the same two questions every time: does it reproduce a cohort version when no individual feature is used, and how much Monte Carlo error is left in the results?
>
> **Where you'll meet this:** the ISPOR-SMDM reports on state-transition modelling and discrete-event simulation (2012); Krijkamp and colleagues' tutorial on microsimulation in R (*Medical Decision Making*, 2018); the patient-level models in CDA-AMC diabetes and cardiovascular reviews

---

## 74.9 Check it in Python, save your work (25 min)

An independent numpy microsimulation with its own random numbers:

```python
"""Day 74: an independent numpy microsimulation (its own random numbers) of standard-care patients, compared
with the cohort model's life-years for the same parameters."""

import numpy as np
import pandas as pd

par = pd.read_csv("docs/m5_lifetime_parameters.csv").set_index("parameter").value
tr = pd.read_csv("data/renavex_trial.csv")
X = pd.concat([tr] * 5)
age10, egfr10 = ((X.age - 66) / 10).to_numpy(), ((X.egfr - 40) / 10).to_numpy()
rk = par.kf_scale * np.exp(par.kf_age10 * age10 + par.kf_egfr10 * egfr10)
rd = par.death_rate * np.exp(par.death_age10 * age10 + par.death_egfr10 * egfr10)
rng = np.random.default_rng(74)
dt, N = 1 / 12, 420
state = np.zeros(len(X), int)
alive = [1.0]
ly = np.full(len(X), dt / 2)
for j in range(N):
    t0, t1 = j * dt, (j + 1) * dt
    dk = rk * (t1 ** par.kf_shape - t0 ** par.kf_shape)
    dd = rd / par.b * (np.exp(par.b * t1) - np.exp(par.b * t0))
    stay = np.exp(-dk - dd)
    to_kf = dk / (dk + dd) * (1 - stay)
    r = rng.random(len(X))
    c0, c1 = state == 0, state == 1
    new_kf, new_d0 = c0 & (r < to_kf), c0 & (r >= to_kf) & (r < 1 - stay)
    new_d1 = c1 & (r < 1 - np.exp(-par.hr_after_kf * dd))
    state[new_kf] = 1
    state[new_d0 | new_d1] = 2
    alive.append((state < 2).mean())
    ly += (state < 2) * (dt if j < N - 1 else dt / 2)
w = np.full(N + 1, dt)
w[[0, -1]] = dt / 2
mc = (w * np.array(alive)).sum()
print(f"numpy microsimulation, 15,000 people, standard care: undiscounted life-years {mc:.3f} (per-person mean {ly.mean():.3f}, MC SE {ly.std() / np.sqrt(len(ly)):.3f})")
print("cohort model (Day 66, every trial patient, standard care): 12.599")
```

```text
numpy microsimulation, 15,000 people, standard care: undiscounted life-years 12.629 (per-person mean 12.629, MC SE 0.064)
cohort model (Day 66, every trial patient, standard care): 12.599
```

The difference from the cohort model (0.03 years) is half a Monte Carlo standard error.

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 74: microsimulation of individual histories, verified against the cohort model"
```

### Day 74 checklist

- [ ] I build a microsimulation with the same transition probabilities and counting as the cohort model
- [ ] I verify that its mean converges to the cohort model within Monte Carlo error
- [ ] I draw one random number per person per cycle, and use common random numbers across options
- [ ] I report the Monte Carlo standard error of every microsimulation result
- [ ] I use individual-level output for distributions and event counts, not for decisions about individuals

## Bloc français (30 min)

**Thème : la microsimulation.**

> La microsimulation suit chaque patient simulé, un mois à la fois. Avec les mêmes probabilités de transition que le modèle de cohorte, sa moyenne converge vers le même résultat. Elle montre aussi ce qu'une moyenne cache : la durée de vie varie de 3 à 25 ans selon les patients. On utilise les mêmes nombres aléatoires pour chaque option, afin de réduire l'erreur de Monte-Carlo.

| Français | English |
|---|---|
| la microsimulation | microsimulation |
| le modèle au niveau du patient | the patient-level model |
| l'historique individuel | the individual history |
| le nombre aléatoire | the random number |
| les nombres aléatoires communs | common random numbers |
| l'incertitude de premier ordre | first-order uncertainty |
| l'erreur-type de Monte-Carlo | the Monte Carlo standard error |
| la convergence | convergence |
| le percentile | the percentile |
| le début de la dialyse | the start of dialysis |
| la vectorisation | vectorization |
| la note de vérification | the verification note |

**Exercices**

1. Translate: "Each simulated person needs their own random number in every cycle."
2. Translate: « Avec les mêmes nombres aléatoires, la variance de la différence est six fois plus petite. »
3. In three French sentences, explain why 13.6% of simulated people do worse with the combination, and why that does not matter for the decision.

<details><summary>Réponses</summary>

1. *Chaque personne simulée a besoin de son propre nombre aléatoire à chaque cycle.*
2. "With common random numbers, the variance of the difference is six times smaller."
3. Example: *Certaines personnes atteignent quand même l'insuffisance rénale et vivent plus longtemps avec elle. Leur résultat individuel dépend des nombres aléatoires tirés dans la simulation. La décision repose sur la moyenne, et non sur le résultat de chaque personne simulée.*

</details>

---

# DAY 75 — Microsimulation II: Heterogeneity, First- and Second-Order Uncertainty

Three kinds of variation are easy to confuse, and confusing them leads to wrong probabilities and wasted computing:

- **heterogeneity:** real differences between patients' expected outcomes;
- **first-order uncertainty:** chance differences between individual simulated histories;
- **second-order uncertainty:** not knowing the true parameter values.

Today you measure each. You report the combination's value by patient group, and split the variance of a microsimulation PSA into its first- and second-order parts with the ANOVA method of O'Hagan and colleagues. Then you decide how many simulated people each probabilistic draw really needs.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 75.1 Three kinds of variation |
| 0:25 – 1:05 | 75.2 Heterogeneity by cohort |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 75.3 Every patient's expected value |
| 1:50 – 2:40 | 75.4 First- and second-order together |
| 2:40 – 2:55 | Break |
| 2:55 – 3:20 | 75.5 How many people per draw |
| 3:20 – 3:40 | 75.6 Individuals are not draws |
| 3:40 – 4:00 | 75.7 Truth check |
| 4:00 – 4:40 | 75.8 Mini-project: the stratified analysis |
| 4:40 – 5:00 | 75.9 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 75.1 Three kinds of variation (25 min)

| Kind | Example | Changes the decision? | How to handle |
|---|---|---|---|
| Heterogeneity | a 55-year-old gains more than an 80-year-old | yes, if the decision can differ by group | stratified (subgroup) results |
| First-order | two identical simulated patients live different lengths | no | average it away; report Monte Carlo error |
| Second-order | the true Renavex hazard ratio is unknown | yes, through the probability of a wrong decision | probabilistic analysis |

The CDA-AMC guidelines ask for stratified analyses where patient characteristics change cost-effectiveness. Those are heterogeneity, not uncertainty.

---

## 75.2 Heterogeneity by cohort (40 min)

```r
# Day 75.2-75.3: heterogeneity - how the expected value of the combination differs between kinds of patient.
# Each of the nine cohorts on its own, then every trial patient's own expected incremental NMB.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); o <- inp$options[c(2, 5), ]
cl <- inp$cells
cells <- do.call(rbind, lapply(seq_len(nrow(cl)), function(i) {
  c1 <- cl[i, ]; c1$weight <- 1
  d <- decision(cohort_model(inp$p, c1, inp$options, inp$u, inp$k))
  data.frame(cell = cl$label[i], n = cl$n[i], age = 66 + 10 * cl$age10[i], egfr = 40 + 10 * cl$egfr10[i], d_cost = d[["d_cost"]], d_qaly = d[["d_qaly"]], icer = d[["icer"]], inmb = d[["inmb"]])
}))
write.csv(cells, "docs/m6_heterogeneity_cells.csv", row.names = FALSE)
cat(sprintf("%-30s%6s%10s%10s%12s%12s\n", "cohort", "n", "d QALY", "d cost", "ICER", "INMB 50k"))
for (i in seq_len(nrow(cells))) cat(sprintf("%-30s%6d%10.3f%10s%12s%12s\n", cells$cell[i], cells$n[i], cells$d_qaly[i], dollars(cells$d_cost[i]), dollars(cells$icer[i]), dollars(cells$inmb[i])))
X <- tr[c("rx", "age10", "egfr10")]
pt <- t(sapply(seq_len(nrow(X)), function(i) {
  r <- sapply(1:2, function(j) { x <- X[i, ]; x$rx <- o$renavex[j]
    markov_outcomes(markov_model(inp$p, x, kf_mult = o$kf_hr[j], death_mult = o$death_hr[j]), o[j, ], inp$u, inp$k, 0.015)[c("qaly", "cost")] })
  c(d_qaly = r[["qaly", 2]] - r[["qaly", 1]], d_cost = r[["cost", 2]] - r[["cost", 1]])
}))
inmb <- 50000 * pt[, "d_qaly"] - pt[, "d_cost"]
dec <- data.frame(decile = 1:10, inmb = as.numeric(tapply(inmb, cut(rank(inmb), 10, labels = FALSE), mean)))
write.csv(dec, "docs/m6_patient_inmb_deciles.csv", row.names = FALSE)
cat(sprintf("\nevery trial patient's expected incremental NMB: mean $%s (= the population result); deciles from $%s to $%s; negative for %.1f%% of patients\n",
            dollars(mean(inmb)), dollars(dec$inmb[1]), dollars(dec$inmb[10]), 100 * mean(inmb < 0)))
cat(sprintf("by baseline eGFR: under 35 $%s, 35-44 $%s, 45+ $%s; by age: under 60 $%s, 60-69 $%s, 70+ $%s\n",
            dollars(mean(inmb[tr$egfr < 35])), dollars(mean(inmb[tr$egfr >= 35 & tr$egfr < 45])), dollars(mean(inmb[tr$egfr >= 45])),
            dollars(mean(inmb[tr$age < 60])), dollars(mean(inmb[tr$age >= 60 & tr$age < 70])), dollars(mean(inmb[tr$age >= 70]))))
```

```text
cohort                             n    d QALY    d cost        ICER    INMB 50k
under 60, eGFR under 35          190     1.102     3,369       3,056      51,748
under 60, eGFR 35-44             213     1.127     1,366       1,213      54,961
under 60, eGFR 45+               336     1.082     1,921       1,776      52,163
60-69, eGFR under 35             362     0.923     9,982      10,814      36,172
60-69, eGFR 35-44                377     0.968    10,096      10,425      38,325
60-69, eGFR 45+                  519     0.977    12,359      12,649      36,495
70+, eGFR under 35               279     0.679    11,453      16,874      22,485
70+, eGFR 35-44                  308     0.715    12,603      17,626      23,149
70+, eGFR 45+                    416     0.766    14,767      19,272      23,544

every trial patient's expected incremental NMB: mean $36,258 (= the population result); deciles from $17,866 to $59,705; negative for 0.0% of patients
by baseline eGFR: under 35 $35,193, 35-44 $37,157, 45+ $36,319; by age: under 60 $52,649, 60-69 $36,881, 70+ $23,400
```

```r
# Day 75.3: incremental NMB by cohort.
source("r/microsim.R")
suppressPackageStartupMessages(library(ggplot2))
d <- read.csv("docs/m6_heterogeneity_cells.csv"); d$cell <- factor(d$cell, rev(d$cell))
g <- ggplot(d, aes(inmb / 1000, cell)) + geom_col(fill = "#4f9cf9") + geom_vline(xintercept = 0, colour = "#e5484d") +
  labs(x = "Incremental NMB at $50,000 per QALY ($ thousands): combination vs generic SGLT2 inhibitor", y = NULL,
       title = "Heterogeneity: the same decision is worth more for some patients than others") + theme_minimal(base_size = 12)
ggsave("figures/day75_heterogeneity.png", g, width = 9, height = 4.8, dpi = 110)
cat("figures/day75_heterogeneity.png written\n")
```

![Incremental NMB of the combination by cohort](figures/day75_heterogeneity.png)

The combination's expected net benefit is positive in every cohort, but it varies more than twofold:

- **By age:** $52,600 for patients under 60 and $23,400 for those 70 and over. Younger patients have more years over which delaying kidney failure pays off.
- **By eGFR band:** the differences are small. A low eGFR brings kidney failure closer (more benefit sooner), but also shortens the time before it happens anyway.

---

## 75.3 Every patient's expected value (30 min)

The same calculation for each of the 3,000 trial patients gives expected incremental NMBs from $17,900 (lowest decile) to $59,700 (highest), none negative. Their mean, $36,258, is the population result. This is heterogeneity proper: each number is an *expected* value for a kind of patient, with no simulation noise. If a payer could restrict the drug to some patients, these values would show where to draw the line. Here no group comes close to negative net benefit, so there is no case for restriction on cost-effectiveness grounds.

---

## 75.4 First- and second-order together (50 min)

A probabilistic analysis of a microsimulation is a nested simulation: for each parameter draw, simulate N people. The variance of the results across draws then has two parts:

$$\text{Var}(\hat{\text{INMB}}) = \text{Var}_{\text{parameters}} + \frac{\sigma^2_{\text{person}}}{N}$$

O'Hagan, Stevenson and Madan (*Health Economics*, 2007) showed how to separate them by ANOVA: run each draw twice with different seeds, estimate the noise from the within-draw differences, and subtract it. Here the cohort model gives each draw's exact expected value, so the decomposition can be checked.

```r
# Day 75.4-75.5: first-order (which simulated patient you happen to draw) and second-order (which parameter
# values are true) uncertainty together. For 100 PSA draws, the microsimulation is run twice per draw with
# different seeds at three sizes; the cohort model gives each draw's exact expected value. ANOVA (O'Hagan
# and colleagues): within-draw variance = Monte Carlo noise; total - noise / N = parameter variance.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
draws <- psa_draws(inp, 100, seed = 75)
one <- function(d, copies, seed) { X <- sim_population(tr, copies)
  a <- microsim(d$p, X, d$options[2, ], d$u, d$k, seed = seed); b <- microsim(d$p, X, d$options[5, ], d$u, d$k, seed = seed)
  mean(50000 * (b$qaly - a$qaly) - (b$cost - a$cost)) }
res <- parallel::mclapply(seq_along(draws), function(i) { d <- draws[[i]]
  co <- markov_options(tr, d$p, d$options[c(2, 5), ], d$u, d$k)
  c(draw = i, cohort = 50000 * (co$qaly[2] - co$qaly[1]) - (co$cost[2] - co$cost[1]),
    n1500_a = one(d, 0.5, 1000 + i), n1500_b = one(d, 0.5, 2000 + i), n3000_a = one(d, 1, 1000 + i), n3000_b = one(d, 1, 2000 + i),
    n15000_a = one(d, 5, 1000 + i), n15000_b = one(d, 5, 2000 + i)) }, mc.cores = 2)
r <- as.data.frame(do.call(rbind, res))
write.csv(r, "docs/m6_first_second_draws.csv", row.names = FALSE)
out <- do.call(rbind, lapply(c(1500, 3000, 15000), function(n) { a <- r[[paste0("n", n, "_a")]]; b <- r[[paste0("n", n, "_b")]]
  within <- mean((a - b)^2) / 2
  data.frame(people = n, sd_total = sd(a), sd_noise = sqrt(within), sd_parameter = sqrt(max(var(a) - within, 0)), p_positive = mean(a > 0)) }))
out <- rbind(out, data.frame(people = Inf, sd_total = sd(r$cohort), sd_noise = 0, sd_parameter = sd(r$cohort), p_positive = mean(r$cohort > 0)))
write.csv(out, "docs/m6_first_second.csv", row.names = FALSE)
cat(sprintf("%-26s%14s%16s%20s%12s\n", "people per draw", "SD of INMB", "SD of MC noise", "SD of parameters", "P(INMB>0)"))
for (i in seq_len(nrow(out))) cat(sprintf("%-26s%14s%16s%20s%12.2f\n", ifelse(is.finite(out$people[i]), format(out$people[i], big.mark = ","), "cohort model (exact)"),
                                          dollars(out$sd_total[i]), dollars(out$sd_noise[i]), dollars(out$sd_parameter[i]), out$p_positive[i]))
cat(sprintf("\nnoise variance x people, roughly constant (the variance of one person's incremental NMB): %s\n",
            paste(sprintf("$%s", dollars(sqrt(out$sd_noise[1:3]^2 * out$people[1:3]))), collapse = ", ")))
```

```text
people per draw               SD of INMB  SD of MC noise    SD of parameters   P(INMB>0)
1,500                             21,258           4,508              20,775        0.97
3,000                             21,118           3,534              20,820        0.98
15,000                            21,084           1,526              21,029        0.97
cohort model (exact)              20,878               0              20,878        0.97

noise variance x people, roughly constant (the variance of one person's incremental NMB): $174,598, $193,541, $186,879
```

The ANOVA estimate of the parameter SD is close to the cohort model's exact $20,878 at every N:

| People per draw | Parameter SD (ANOVA) | Noise SD |
|---|---|---|
| 1,500 | $20,775 | $4,508 |
| 3,000 | $20,820 | $3,534 |
| 15,000 | $21,029 | $1,526 |

The noise falls as 1/√N. The variance of a single person's incremental NMB is about $185,000², which matches Day 74's spread of individual outcomes. The 15,000-person draws correlate 0.997 with the exact values.

---

## 75.5 How many people per draw (25 min)

**Try it (25 min).** How many simulated people per draw keep Monte Carlo noise below 5% of the variance of the incremental NMB?

<details><summary>Solution</summary>

```r
# Day 75 Try it: how many simulated people per PSA draw keep Monte Carlo noise below 5% of the variance of
# the incremental NMB?
source("r/microsim.R")
o <- read.csv("docs/m6_first_second.csv")
s2_person <- mean(o$sd_noise[1:3]^2 * o$people[1:3]); s2_par <- o$sd_parameter[4]^2
n <- ceiling(s2_person / s2_par * 0.95 / 0.05)
cat(sprintf("variance of one person's incremental NMB $%s^2; parameter variance $%s^2\n", dollars(sqrt(s2_person)), dollars(sqrt(s2_par))))
cat(sprintf("people per draw for noise below 5%% of the total: %s (%.1f copies of the trial); x 1,000 draws x 2 options = %.0f million simulated lives\n",
            format(n, big.mark = ","), n / 3000, 2 * 1000 * n / 1e6))
cat("The cohort model gives each draw's expected value exactly: use it for the PSA, and the microsimulation for what only individuals can show.\n")
```

```text
variance of one person's incremental NMB $185,172^2; parameter variance $20,878^2
people per draw for noise below 5% of the total: 1,495 (0.5 copies of the trial); x 1,000 draws x 2 options = 3 million simulated lives
The cohort model gives each draw's expected value exactly: use it for the PSA, and the microsimulation for what only individuals can show.
```

About 1,500 people per draw. That is three million simulated lives for a 1,000-draw PSA of two options, a few minutes here. It is affordable only because of common random numbers: without them, the person-level variance of the *difference* would be several times larger (Day 74's exercise), and so would N. When a cohort model can give the same expected values, run the PSA on the cohort model.

</details>

---

## 75.6 Individuals are not draws (20 min)

**Bug of the day.** The "probability that the combination is cost-effective" is computed as the share of simulated individuals whose own incremental NMB is positive.

```r
# Day 75.6 bug of the day: "probability the combination is cost-effective" computed across simulated patients
# - the share of individuals whose own incremental NMB is positive - from one microsimulation run.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); o <- inp$options
X <- sim_population(tr, 20)
a <- microsim(inp$p, X, o[2, ], inp$u, inp$k, seed = 74); b <- microsim(inp$p, X, o[5, ], inp$u, inp$k, seed = 74)
ind <- 50000 * (b$qaly - a$qaly) - (b$cost - a$cost)
ps <- read.csv("docs/m6_psa_draws.csv"); di <- draw_inmb(ps)
cat(sprintf("share of 60,000 simulated people with a positive incremental NMB (bug): %.3f; their mean $%s, SD $%s\n", mean(ind > 0), dollars(mean(ind)), dollars(sd(ind))))
cat(sprintf("share with exactly zero (same history under both options): %.3f\n", mean(ind == 0)))
cat(sprintf("probability over parameter draws (Day 72, right): %.3f; SD of the mean across draws $%s\n", mean(di$inmb > 0), dollars(sd(di$inmb))))
```

```text
share of 60,000 simulated people with a positive incremental NMB (bug): 0.287; their mean $36,186, SD $170,327
share with exactly zero (same history under both options): 0.000
probability over parameter draws (Day 72, right): 0.940; SD of the mean across draws $22,867
```

Only 28.7% of simulated people have a positive individual INMB. Most people's histories differ only slightly between options, while a minority gain decades without kidney failure. The right probability, over parameter uncertainty, is 0.94. The bug treats first-order variation (SD $170,327 between individuals) as if it were uncertainty about the decision (SD $22,867 between parameter draws). An acceptability curve must come from the mean result of each parameter draw.

---

## 75.7 Truth check (20 min)

```r
# Day 75 truth check: the nine cohorts' incremental NMB with the true hazards, utilities and costs.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
c <- read.csv("docs/m6_heterogeneity_cells.csv"); cl <- inp$cells
tv <- sapply(seq_len(nrow(cl)), function(i) { c1 <- cl[i, ]; c1$weight <- 1
  decision(cohort_model(ti$p, c1, inp$options, ti$u[c("no_kf", "kf")], ti$k[c("base", "renavex", "dialysis")]))[["inmb"]] })
for (i in seq_len(nrow(c))) cat(sprintf("%-30s model $%8s   truth $%8s\n", c$cell[i], dollars(c$inmb[i]), dollars(tv[i])))
cat(sprintf("rank correlation model vs truth %.2f; same sign in %d of 9 cohorts\n", cor(c$inmb, tv, method = "spearman"), sum(sign(c$inmb) == sign(tv))))
```

```text
under 60, eGFR under 35        model $  51,748   truth $  50,957
under 60, eGFR 35-44           model $  54,961   truth $  61,877
under 60, eGFR 45+             model $  52,163   truth $  62,349
60-69, eGFR under 35           model $  36,172   truth $  41,329
60-69, eGFR 35-44              model $  38,325   truth $  44,741
60-69, eGFR 45+                model $  36,495   truth $  39,666
70+, eGFR under 35             model $  22,485   truth $  27,118
70+, eGFR 35-44                model $  23,149   truth $  25,677
70+, eGFR 45+                  model $  23,544   truth $  22,390
rank correlation model vs truth 0.90; same sign in 9 of 9 cohorts
```

With the true hazards, utilities and costs, the cohorts' net benefits rank almost the same way (rank correlation 0.90) and are positive in all nine. The model gets the shape of the heterogeneity right, with age dominating. Its levels are somewhat low for younger patients with higher eGFR ($52,163 against $62,349 for under-60s with eGFR 45+).

---

## 75.8 Mini-project: the stratified analysis (40 min)

```r
# Day 75.7 mini-project: a subgroup (stratified) analysis section, with the three kinds of variation named.
source("r/microsim.R")
c <- read.csv("docs/m6_heterogeneity_cells.csv"); o <- read.csv("docs/m6_first_second.csv")
txt <- c("# Heterogeneity and uncertainty (course scenario)", "", "*Renavex, its trial and all course values are invented.*", "",
  "| Kind of variation | What it is here | How it is reported |", "|---|---|---|",
  "| Heterogeneity | patients differ in age and eGFR, so the expected value of the combination differs | stratified results by age x eGFR (below) |",
  "| First-order (stochastic) | two identical patients have different histories by chance | not a decision quantity; Monte Carlo noise to be made small |",
  "| Second-order (parameter) | the true hazard ratios, utilities and costs are unknown | probabilistic analysis, acceptability curves (Days 72-73) |", "",
  "## Stratified results (combination vs generic SGLT2 inhibitor, 1.5%)", "",
  "| Cohort | Patients | Incremental QALYs | Incremental cost | ICER | INMB at $50,000 |", "|---|---:|---:|---:|---:|---:|",
  sprintf("| %s | %d | %.3f | $%s | $%s | $%s |", c$cell, c$n, c$d_qaly, dollars(c$d_cost), dollars(c$icer), dollars(c$inmb)), "",
  sprintf("The combination's expected net benefit is positive in every cohort, from $%s to $%s. Age matters most: younger patients have more years over which delaying kidney failure pays off. Differences by eGFR band are small.",
          dollars(min(c$inmb)), dollars(max(c$inmb))), "",
  sprintf("Microsimulation noise: with 3,000 simulated people per draw, Monte Carlo noise has an SD of $%s against a parameter SD of $%s.", dollars(o$sd_noise[2]), dollars(o$sd_parameter[4])))
writeLines(txt, "docs/m6_heterogeneity.md")
cat(sprintf("docs/m6_heterogeneity.md written (%d lines)\n", length(txt)))
```

```markdown
# Heterogeneity and uncertainty (course scenario)

*Renavex, its trial and all course values are invented.*

| Kind of variation | What it is here | How it is reported |
|---|---|---|
| Heterogeneity | patients differ in age and eGFR, so the expected value of the combination differs | stratified results by age x eGFR (below) |
| First-order (stochastic) | two identical patients have different histories by chance | not a decision quantity; Monte Carlo noise to be made small |
| Second-order (parameter) | the true hazard ratios, utilities and costs are unknown | probabilistic analysis, acceptability curves (Days 72-73) |

## Stratified results (combination vs generic SGLT2 inhibitor, 1.5%)

| Cohort | Patients | Incremental QALYs | Incremental cost | ICER | INMB at $50,000 |
|---|---:|---:|---:|---:|---:|
| under 60, eGFR under 35 | 190 | 1.102 | $ 3,369 | $ 3,056 | $51,748 |
| under 60, eGFR 35-44 | 213 | 1.127 | $ 1,366 | $ 1,213 | $54,961 |
| under 60, eGFR 45+ | 336 | 1.082 | $ 1,921 | $ 1,776 | $52,163 |
| 60-69, eGFR under 35 | 362 | 0.923 | $ 9,982 | $10,814 | $36,172 |
| 60-69, eGFR 35-44 | 377 | 0.968 | $10,096 | $10,425 | $38,325 |
| 60-69, eGFR 45+ | 519 | 0.977 | $12,359 | $12,649 | $36,495 |
| 70+, eGFR under 35 | 279 | 0.679 | $11,453 | $16,874 | $22,485 |
| 70+, eGFR 35-44 | 308 | 0.715 | $12,603 | $17,626 | $23,149 |
| 70+, eGFR 45+ | 416 | 0.766 | $14,767 | $19,272 | $23,544 |

The combination's expected net benefit is positive in every cohort, from $22,485 to $54,961. Age matters most: younger patients have more years over which delaying kidney failure pays off. Differences by eGFR band are small.

Microsimulation noise: with 3,000 simulated people per draw, Monte Carlo noise has an SD of $3,534 against a parameter SD of $20,878.
```

> **Why it matters at work:** CDA-AMC reimbursement recommendations often restrict a drug to a subgroup when cost-effectiveness differs (by age, disease stage, prior therapy). Stratified results are the evidence for such conditions. Confusing first-order variation with parameter uncertainty is a common error in reviews of patient-level models, and it inflates the apparent uncertainty.
>
> **Where you'll meet this:** O'Hagan, Stevenson and Madan, "Monte Carlo probabilistic sensitivity analysis for patient level simulation models" (*Health Economics* 2007); CDA-AMC Guidelines, 4th edition (stratified analyses); the subgroup conditions in CDA-AMC recommendations

---

## 75.9 Check it in Python, save your work (20 min)

```python
"""Day 75: the ANOVA decomposition recomputed from the saved per-draw results."""

import numpy as np
import pandas as pd

r = pd.read_csv("docs/m6_first_second_draws.csv")
for n in (1500, 3000, 15000):
    a, b = r[f"n{n}_a"], r[f"n{n}_b"]
    within = ((a - b) ** 2).mean() / 2
    print(f"{n:>6} people: SD total {a.std():8,.0f}; noise {np.sqrt(within):7,.0f}; parameters {np.sqrt(max(a.var() - within, 0)):8,.0f}")
print(f"cohort model: SD {r.cohort.std():8,.0f}; correlation of 15,000-person means with the cohort model {np.corrcoef(r.n15000_a, r.cohort)[0, 1]:.3f}")
```

```text
  1500 people: SD total   21,258; noise   4,508; parameters   20,775
  3000 people: SD total   21,118; noise   3,534; parameters   20,820
 15000 people: SD total   21,084; noise   1,526; parameters   21,029
cohort model: SD   20,878; correlation of 15,000-person means with the cohort model 0.997
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 75: heterogeneity by cohort and patient; first- vs second-order uncertainty by ANOVA"
```

### Day 75 checklist

- [ ] I distinguish heterogeneity, first-order and second-order uncertainty, and report each appropriately
- [ ] I report stratified results when cost-effectiveness differs by patient characteristics
- [ ] I separate Monte Carlo noise from parameter variance in a nested simulation by ANOVA
- [ ] I choose the number of simulated people per draw from the noise I can accept
- [ ] I never compute acceptability from individual simulated patients

## Bloc français (30 min)

**Thème : hétérogénéité et incertitude.**

> L'hétérogénéité décrit des différences réelles entre les patients : la combinaison rapporte plus aux patients de moins de 60 ans qu'à ceux de 70 ans et plus. L'incertitude de premier ordre est le hasard entre des patients simulés identiques ; elle ne change pas la décision. L'incertitude de second ordre porte sur les vraies valeurs des paramètres. L'analyse de variance permet de séparer les deux dernières.

| Français | English |
|---|---|
| l'hétérogénéité | heterogeneity |
| l'incertitude de second ordre | second-order uncertainty |
| la variabilité stochastique | stochastic variability |
| l'analyse stratifiée | stratified analysis |
| le sous-groupe | the subgroup |
| la simulation imbriquée | nested simulation |
| l'analyse de variance (ANOVA) | analysis of variance |
| la variance intra-tirage | within-draw variance |
| le bruit de Monte-Carlo | Monte Carlo noise |
| la restriction du remboursement | reimbursement restriction |
| le décile | the decile |
| la valeur espérée individuelle | the individual expected value |

**Exercices**

1. Translate: "First-order uncertainty does not change the decision."
2. Translate: « Il faut environ 1 500 patients simulés par tirage pour que le bruit reste sous 5 % de la variance. »
3. In three French sentences, explain why the share of individuals with a positive NMB is not a probability of cost-effectiveness.

<details><summary>Réponses</summary>

1. *L'incertitude de premier ordre ne change pas la décision.*
2. "About 1,500 simulated patients per draw are needed to keep the noise under 5% of the variance."
3. Example: *Chaque patient simulé a une histoire aléatoire, et la plupart changent peu d'une option à l'autre. La part de patients avec un bénéfice positif mesure cette variabilité, pas l'incertitude sur les paramètres. La probabilité d'être coût-efficace se calcule sur les moyennes de chaque tirage de paramètres.*

</details>

---

# DAY 76 — Discrete-Event Simulation: Dialysis Chair Capacity

A cost-effectiveness model assumes the health system can deliver whatever the model needs. A renal program knows that dialysis chairs are finite. Today you build a discrete-event simulation (DES) of a regional hemodialysis unit:

- patients arrive at kidney failure and keep a place until death;
- when the unit is full they wait, dialysing in hospital;
- arrival rates and times on dialysis come from Day 74's microsimulation.

You verify the queue against queueing theory. Then you ask the question a program manager would: how much does wider use of drugs that delay kidney failure postpone the need for more chairs?

| Time | Block |
|---|---|
| 0:00 – 0:25 | 76.1 Events, entities, resources |
| 0:25 – 1:00 | 76.2 Arrivals and time on dialysis |
| 1:00 – 1:15 | Break |
| 1:15 – 1:55 | 76.3 The queue, and a check against theory |
| 1:55 – 2:35 | 76.4 Five years of the unit |
| 2:35 – 2:50 | Break |
| 2:50 – 3:15 | 76.5 How many chairs |
| 3:15 – 3:35 | 76.6 The empty unit |
| 3:35 – 3:55 | 76.7 Truth check |
| 3:55 – 4:35 | 76.8 Mini-project: the capacity brief |
| 4:35 – 5:00 | 76.9 Check it in Python, save your work |
| 5:00 – 5:30 | Bloc français |

---

## 76.1 Events, entities, resources (25 min)

A DES represents a system as entities (patients) that compete for resources (dialysis places) and change state only at events (arrival, start, death). Between events nothing changes, so the simulation jumps from event to event. That is why it handles competition, waiting and capacity naturally; cohort and Markov models cannot.

Karnon and colleagues' ISPOR-SMDM report covers DES in health economics (2012). In R, the simmer package (Ucar, Smeets and Azcorra, *Journal of Statistical Software*, 2019) is a general process-based DES framework, and queuecomputer (Ebert) simulates queues efficiently. Neither is available in the course's build environment. A first-come-first-served queue with several servers needs only a short recursion, which you write yourself (students can compare it with simmer from CRAN).

---

## 76.2 Arrivals and time on dialysis (35 min)

The unit (`data/dialysis_unit_inputs.csv`, course values) has:

- 20 chairs, each serving 4 patients a week across two shifts, so 80 places;
- 74 patients on dialysis at the start;
- a catchment of 300 people with CKD and type 2 diabetes like the trial's.

New dialysis patients arrive at the kidney-failure rate from Day 74's microsimulation. Time on dialysis is drawn from the microsimulation's distribution.

```r
# Day 76.2: what the unit will face - new dialysis patients a year (from the microsimulation's kidney-failure
# incidence, years 1-5) and how long each stays (time on dialysis from the microsimulation), for each share
# of the catchment taking the combination instead of the generic SGLT2 inhibitor.
source("r/microsim.R")
ui <- setNames(as.numeric(read.csv("data/dialysis_unit_inputs.csv")$value), read.csv("data/dialysis_unit_inputs.csv")$parameter)
inc <- read.csv("docs/m6_kf_incidence.csv"); du <- read.csv("docs/m6_dialysis_durations.csv")$years
i0 <- mean(inc$sglt2[1:5]) / 1000; i1 <- mean(inc$combination[1:5]) / 1000
sc <- data.frame(uptake = c(0, 0.25, 0.5, 0.75))
sc$arrivals_per_year <- ui[["region_population"]] * ((1 - sc$uptake) * i0 + sc$uptake * i1)
write.csv(sc, "docs/m6_des_arrivals.csv", row.names = FALSE)
cat(sprintf("kidney failure a year, years 1-5: generic SGLT2 inhibitor %.4f, combination %.4f (%+.0f%%)\n", i0, i1, 100 * (i1 / i0 - 1)))
cat(sprintf("time on dialysis: mean %.2f years, median %.2f; places in the unit: %d chairs x %d = %d; on dialysis at the start: %d\n", mean(du), median(du),
            ui[["chairs"]], ui[["patients_per_chair"]], ui[["chairs"]] * ui[["patients_per_chair"]], ui[["prevalent_patients"]]))
for (i in seq_len(nrow(sc))) cat(sprintf("uptake %3.0f%%: %.1f new dialysis patients a year; long-run demand (Little's law: arrivals x mean time) %.0f places\n",
                                         100 * sc$uptake[i], sc$arrivals_per_year[i], sc$arrivals_per_year[i] * mean(du)))
```

```text
kidney failure a year, years 1-5: generic SGLT2 inhibitor 0.0402, combination 0.0304 (-25%)
time on dialysis: mean 7.36 years, median 5.75; places in the unit: 20 chairs x 4 = 80; on dialysis at the start: 74
uptake   0%: 12.1 new dialysis patients a year; long-run demand (Little's law: arrivals x mean time) 89 places
uptake  25%: 11.3 new dialysis patients a year; long-run demand (Little's law: arrivals x mean time) 83 places
uptake  50%: 10.6 new dialysis patients a year; long-run demand (Little's law: arrivals x mean time) 78 places
uptake  75%: 9.8 new dialysis patients a year; long-run demand (Little's law: arrivals x mean time) 72 places
```

Little's law (patients in the system = arrival rate × mean time in it) gives the long-run demand at once:

- with no uptake: 12.1 arrivals a year × 7.4 years = 89 places, against 80;
- with 75% uptake of the combination: arrivals fall by a quarter, to 72 places.

The unit starts at 74 and the time on dialysis is long, so it approaches that steady state slowly. Only a simulation shows the path.

---

## 76.3 The queue, and a check against theory (40 min)

Each arrival starts at the later of their arrival time and the time the earliest place becomes free. A patient who dies before a place frees up never takes one. Patients already on dialysis at the start occupy places with remaining times drawn from the steady state: a duration drawn with probability proportional to its length, times a uniform.

```r
# ---------------------------------------------------------------- discrete-event simulation (Day 76)
# A dialysis unit with `slots` patient places (chairs x patients per chair). Patients arrive at kidney failure
# and keep a place until death. If every place is taken they wait, in order of arrival, and dialyse in
# hospital meanwhile; a patient who dies while waiting never takes a place.
# Event-time recursion for a first-come-first-served queue with several servers: each arrival starts at the
# later of its arrival and the earliest time a place frees up. `busy` holds the times at which the places
# already occupied at time 0 become free (patients on dialysis when the simulation starts).
# With `service` instead of `leave`, each patient keeps the place for that long after starting and nobody
# leaves the queue (an ordinary G/G/c queue, used to check the code against queueing theory).
queue_fifo <- function(arrive, leave = NULL, slots, busy = numeric(0), service = NULL) {
  free <- c(busy, rep(0, slots - length(busy)))[seq_len(slots)]
  start <- wait <- numeric(length(arrive)); placed <- logical(length(arrive))
  if (is.null(leave)) leave <- rep(Inf, length(arrive))
  for (i in order(arrive)) {
    s <- which.min(free); st <- max(arrive[i], free[s])
    if (!is.null(service)) leave[i] <- st + service[i]
    if (leave[i] <= st) { wait[i] <- leave[i] - arrive[i]; start[i] <- NA; next }   # died while waiting
    start[i] <- st; wait[i] <- st - arrive[i]; placed[i] <- TRUE; free[s] <- leave[i]
  }
  data.frame(arrive = arrive, start = start, leave = leave, wait = wait, placed = placed)
}

# One run of the unit over `years`: Poisson arrivals at `rate` a year, time on dialysis drawn from `dur`
# (years); `prevalent` patients already in places at the start with residual times from the steady state
# (length-biased duration x uniform). Returns the queue and the occupancy by week.
dialysis_unit <- function(rate, dur, slots, prevalent, years = 5, seed = 1) {
  set.seed(seed)
  n <- rpois(1, rate * years)
  arrive <- sort(runif(n, 0, years)); leave <- arrive + sample(dur, n, replace = TRUE)
  lb <- sample(dur, prevalent, replace = TRUE, prob = dur); busy <- runif(prevalent) * lb
  q <- queue_fifo(arrive, leave, slots, busy = sort(busy)[seq_len(min(prevalent, slots))])
  if (prevalent > slots) stop("more prevalent patients than places")
  wk <- seq(0, years, by = 7 / 365.25)
  occ <- sapply(wk, function(t) sum(busy > t) + sum(q$placed & q$start <= t & q$leave > t))
  waiting <- sapply(wk, function(t) sum(q$arrive <= t & ifelse(q$placed, q$start, q$leave) > t))
  list(queue = q, occupancy = data.frame(t = wk, occupied = occ, waiting = waiting), prevalent = prevalent)
}
```

Before using the queue, test it where the answer is known. For an M/M/c queue (Poisson arrivals, exponential service, c servers), the Erlang C formula gives the long-run mean wait.

```r
# Day 76.3: verify the queue code against queueing theory. With exponential arrivals and service times and
# nobody leaving the queue (M/M/c), the long-run mean wait is given by the Erlang C formula.
source("r/microsim.R")
set.seed(76)
for (cs in list(c(lambda = 4, mu = 1, c = 5), c(lambda = 18, mu = 1, c = 20), c(lambda = 10, mu = 1 / 7, c = 80))) {
  n <- 500000; arrive <- cumsum(rexp(n, cs[["lambda"]])); service <- rexp(n, cs[["mu"]])
  q <- queue_fifo(arrive, slots = cs[["c"]], service = service)
  keep <- q$wait[seq(n / 10 + 1, n)]                                          # drop the warm-up
  bm <- tapply(keep, rep(1:20, each = length(keep) / 20), mean)               # batch means: waits in a queue are autocorrelated
  cat(sprintf("M/M/%d, utilisation %.2f: simulated mean wait %.4f (batch-means SE %.4f) vs Erlang C %.4f\n", cs[["c"]], cs[["lambda"]] / (cs[["c"]] * cs[["mu"]]),
              mean(keep), sd(bm) / sqrt(20), erlang_c_wait(cs[["lambda"]], cs[["mu"]], cs[["c"]])))
}
small <- data.frame(arrive = c(0.1, 0.2, 0.3, 0.35, 0.8, 1.0), leave = c(2, 0.9, 1.5, 0.5, 3, 2.5))
q <- queue_fifo(small$arrive, small$leave, slots = 2)
write.csv(cbind(small, start = q$start, wait = q$wait, placed = q$placed), "docs/m6_des_check.csv", row.names = FALSE)
print(cbind(small, start = q$start, wait = round(q$wait, 3), placed = q$placed))
```

```text
M/M/5, utilisation 0.80: simulated mean wait 0.5664 (batch-means SE 0.0102) vs Erlang C 0.5541
M/M/20, utilisation 0.90: simulated mean wait 0.2786 (batch-means SE 0.0158) vs Erlang C 0.2754
M/M/80, utilisation 0.88: simulated mean wait 0.1211 (batch-means SE 0.0091) vs Erlang C 0.1200
  arrive leave start wait placed
1   0.10   2.0   0.1 0.00   TRUE
2   0.20   0.9   0.2 0.00   TRUE
3   0.30   1.5   0.9 0.60   TRUE
4   0.35   0.5    NA 0.15  FALSE
5   0.80   3.0   1.5 0.70   TRUE
6   1.00   2.5   2.0 1.00   TRUE
```

In all three cases, including one with 80 servers like the unit, the simulated mean wait is within 1.2 standard errors of the formula. The standard errors come from batch means, because successive waits in a queue are correlated. The small example at the end is checked by hand in Python (76.9).

---

## 76.4 Five years of the unit (40 min)

```r
# Day 76.3-76.5: the discrete-event simulation - 500 runs of the unit over five years for each uptake share.
source("r/microsim.R")
ui <- setNames(as.numeric(read.csv("data/dialysis_unit_inputs.csv")$value), read.csv("data/dialysis_unit_inputs.csv")$parameter)
sc <- read.csv("docs/m6_des_arrivals.csv"); du <- read.csv("docs/m6_dialysis_durations.csv")$years
slots <- ui[["chairs"]] * ui[["patients_per_chair"]]
run <- function(rate, slots, prevalent, reps = 500, seed0 = 7600) parallel::mclapply(seq_len(reps), function(r)
  dialysis_unit(rate, du, slots, prevalent, years = ui[["horizon_years"]], seed = seed0 + r), mc.cores = 2)
summ <- function(runs) {
  w <- unlist(lapply(runs, function(x) x$queue$wait * 365.25)); n <- sapply(runs, function(x) nrow(x$queue))
  hw <- sapply(runs, function(x) sum(x$occupancy$waiting) )                 # patient-weeks of hospital dialysis
  c(arrivals = mean(n), mean_wait_days = mean(w), p_wait = mean(w > 0), p_over_target = mean(w > ui[["wait_target_days"]]),
    hospital_weeks = mean(hw), extra_cost = mean(hw) * ui[["hospital_extra_cost_per_week"]], p_any_over = mean(sapply(runs, function(x) any(x$queue$wait * 365.25 > ui[["wait_target_days"]]))),
    occupied_end = mean(sapply(runs, function(x) tail(x$occupancy$occupied, 1))))
}
res <- list(); occ <- list()
for (i in seq_len(nrow(sc))) {
  runs <- run(sc$arrivals_per_year[i], slots, ui[["prevalent_patients"]])
  res[[i]] <- data.frame(uptake = sc$uptake[i], arrivals_per_year = sc$arrivals_per_year[i], t(summ(runs)))
  m <- sapply(runs, function(x) x$occupancy$occupied + x$occupancy$waiting)
  occ[[i]] <- data.frame(uptake = sc$uptake[i], t = runs[[1]]$occupancy$t, median = apply(m, 1, median), p10 = apply(m, 1, quantile, .1), p90 = apply(m, 1, quantile, .9))
}
r <- do.call(rbind, res)
write.csv(r, "docs/m6_des_results.csv", row.names = FALSE); write.csv(do.call(rbind, occ), "docs/m6_des_occupancy.csv", row.names = FALSE)
cat(sprintf("%d places, %d patients at the start, 500 runs of 5 years each\n\n", slots, ui[["prevalent_patients"]]))
cat(sprintf("%8s%10s%12s%12s%14s%16s%16s%14s\n", "uptake", "new (5 y)", "mean wait", "any wait", "wait > 30 d", "hospital weeks", "extra cost", "occupied, y5"))
for (i in seq_len(nrow(r))) cat(sprintf("%7.0f%%%10.1f%10.1f d%12.3f%14.3f%16.0f%16s%14.1f\n", 100 * r$uptake[i], r$arrivals[i], r$mean_wait_days[i], r$p_wait[i],
                                        r$p_over_target[i], r$hospital_weeks[i], paste0("$", dollars(r$extra_cost[i])), r$occupied_end[i]))
cat("(waits and shares are per new patient; hospital weeks and extra cost are totals over 5 years, mean of 500 runs)\n")
```

```text
80 places, 74 patients at the start, 500 runs of 5 years each

  uptake new (5 y)   mean wait    any wait   wait > 30 d  hospital weeks      extra cost  occupied, y5
      0%      59.9      61.0 d       0.359         0.317             430        $516,154          77.3
     25%      56.2      43.2 d       0.287         0.249             294        $352,409          76.0
     50%      52.5      26.8 d       0.203         0.170             175        $209,582          74.4
     75%      48.9      14.7 d       0.132         0.107              92        $109,831          72.1
(waits and shares are per new patient; hospital weeks and extra cost are totals over 5 years, mean of 500 runs)
```

```r
# Day 76.4: patients needing the unit (in a place or waiting) over five years, by uptake.
source("r/microsim.R")
suppressPackageStartupMessages(library(ggplot2))
d <- read.csv("docs/m6_des_occupancy.csv"); d$uptake <- factor(paste0(100 * d$uptake, "% on the combination"))
ui <- setNames(as.numeric(read.csv("data/dialysis_unit_inputs.csv")$value), read.csv("data/dialysis_unit_inputs.csv")$parameter)
g <- ggplot(d, aes(t, median, colour = uptake, fill = uptake)) + geom_ribbon(aes(ymin = p10, ymax = p90), alpha = 0.12, colour = NA) + geom_line(linewidth = 0.9) +
  geom_hline(yintercept = ui[["chairs"]] * ui[["patients_per_chair"]], linetype = 2, colour = "#e5484d") +
  scale_colour_manual(values = c("#9aa6bf", "#4f9cf9", "#3ecf8e", "#f5a524")) + scale_fill_manual(values = c("#9aa6bf", "#4f9cf9", "#3ecf8e", "#f5a524")) +
  labs(x = "Years", y = "Patients needing a place (median, 10th-90th percentile)", colour = NULL, fill = NULL,
       title = "Dialysis demand against the unit's 80 places (dashed)") + theme_minimal(base_size = 12) + theme(legend.position = "bottom")
ggsave("figures/day76_occupancy.png", g, width = 9, height = 5, dpi = 110)
cat("figures/day76_occupancy.png written\n")
```

![Patients needing a dialysis place over five years, by uptake of the combination](figures/day76_occupancy.png)

With no uptake, demand in the median run reaches the 80 places after about three and a half years, and in busier runs (the upper band) much sooner. Over five years, 32% of new patients wait more than 30 days, at an extra cost of $516,000 for hospital dialysis. If half the catchment took the combination, that share would fall to 17% and the extra cost to $210,000; with three-quarters, to 11% and $110,000.

The drug does not remove the need for capacity. It delays the arrival of patients, and in a unit near its limit that delay is worth real money and real waits. A cost-effectiveness model that ignored the constraint would miss this. A model that assumed infinite capacity would also miss the hospital costs of waiting.

---

## 76.5 How many chairs (25 min)

**Try it (25 min).** Find the fewest chairs that keep the share of new patients waiting more than 30 days under 5%, for each uptake share.

<details><summary>Solution</summary>

```r
# Day 76 Try it: the fewest chairs that keep the share of new patients waiting more than 30 days under 5%,
# for each uptake share.
source("r/microsim.R")
ui <- setNames(as.numeric(read.csv("data/dialysis_unit_inputs.csv")$value), read.csv("data/dialysis_unit_inputs.csv")$parameter)
sc <- read.csv("docs/m6_des_arrivals.csv"); du <- read.csv("docs/m6_dialysis_durations.csv")$years
p_over <- function(rate, chairs) { runs <- parallel::mclapply(1:300, function(r) dialysis_unit(rate, du, chairs * ui[["patients_per_chair"]], ui[["prevalent_patients"]], seed = 7700 + r), mc.cores = 2)
  mean(unlist(lapply(runs, function(x) x$queue$wait * 365.25)) > ui[["wait_target_days"]]) }
for (i in seq_len(nrow(sc))) {
  ch <- 19; repeat { p <- p_over(sc$arrivals_per_year[i], ch); if (p < 0.05 || ch >= 30) break; ch <- ch + 1 }
  cat(sprintf("uptake %3.0f%%: %d chairs (share waiting > 30 days %.3f)\n", 100 * sc$uptake[i], ch, p))
}
```

```text
uptake   0%: 23 chairs (share waiting > 30 days 0.019)
uptake  25%: 22 chairs (share waiting > 30 days 0.032)
uptake  50%: 22 chairs (share waiting > 30 days 0.014)
uptake  75%: 21 chairs (share waiting > 30 days 0.030)
```

With no uptake the unit needs 23 chairs; with 75% uptake, 21. That is a difference of two chairs (eight patient places) over five years. The answers at 25% and 50% are both 22, because 300 runs per setting leave some Monte Carlo noise around a 5% target. Report the noise, or run more replications near the boundary.

</details>

---

## 76.6 The empty unit (20 min)

**Bug of the day.** The simulation starts with an empty unit.

```r
# Day 76.6 bug of the day: the simulation starts with an empty unit (no patients already on dialysis).
source("r/microsim.R")
ui <- setNames(as.numeric(read.csv("data/dialysis_unit_inputs.csv")$value), read.csv("data/dialysis_unit_inputs.csv")$parameter)
sc <- read.csv("docs/m6_des_arrivals.csv"); du <- read.csv("docs/m6_dialysis_durations.csv")$years; slots <- ui[["chairs"]] * ui[["patients_per_chair"]]
for (prev in c(ui[["prevalent_patients"]], 0)) {
  runs <- parallel::mclapply(1:500, function(r) dialysis_unit(sc$arrivals_per_year[1], du, slots, prev, seed = 7600 + r), mc.cores = 2)
  w <- unlist(lapply(runs, function(x) x$queue$wait * 365.25))
  cat(sprintf("%-28s mean wait %5.1f days; share waiting more than 30 days %.3f; occupied after 5 years %.1f\n",
              if (prev > 0) sprintf("%d patients at the start:", prev) else "empty at the start (bug):", mean(w), mean(w > 30),
              mean(sapply(runs, function(x) tail(x$occupancy$occupied, 1)))))
}
cat("A queue's history is its state: start it where the real system is (or run a warm-up and discard it).\n")
```

```text
74 patients at the start:    mean wait  61.0 days; share waiting more than 30 days 0.317; occupied after 5 years 77.3
empty at the start (bug):    mean wait   0.0 days; share waiting more than 30 days 0.000; occupied after 5 years 45.6
A queue's history is its state: start it where the real system is (or run a warm-up and discard it).
```

Starting empty, nobody ever waits and only 46 places are in use after five years. The real unit starts with 74 of 80 places taken. A queue's state at the start determines its first years. Either start where the real system is (as here, with residual times drawn from the steady state), or run a warm-up period long enough to reach steady state and discard it. With patients who stay seven years, a warm-up would have to be decades long.

---

## 76.7 Truth check (20 min)

```r
# Day 76 truth check: arrivals and time on dialysis from the generator's true hazards instead of the fitted
# ones, and what that does to the unit with no uptake and with 50% uptake.
source("r/microsim.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr); o <- inp$options
ui <- setNames(as.numeric(read.csv("data/dialysis_unit_inputs.csv")$value), read.csv("data/dialysis_unit_inputs.csv")$parameter)
X <- sim_population(tr, 20)
a <- microsim(ti$p, X, o[2, ], inp$u, inp$k, seed = 74); b <- microsim(ti$p, X, o[5, ], inp$u, inp$k, seed = 74)
i0 <- mean(!is.na(a$t_kf) & a$t_kf <= 5) / 5; i1 <- mean(!is.na(b$t_kf) & b$t_kf <= 5) / 5
dur <- (a$t_death - a$t_kf)[!is.na(a$t_kf) & a$t_kf <= 10]; dur[is.na(dur)] <- 35 - a$t_kf[!is.na(a$t_kf) & a$t_kf <= 10][is.na(dur)]
fit <- read.csv("docs/m6_des_results.csv"); du <- read.csv("docs/m6_dialysis_durations.csv")$years
cat(sprintf("true hazards: kidney failure a year %.4f vs %.4f (%+.0f%%); mean time on dialysis %.2f years (fitted %.2f)\n", i0, i1, 100 * (i1 / i0 - 1), mean(dur), mean(du)))
for (u in c(0, 0.5)) {
  rate <- ui[["region_population"]] * ((1 - u) * i0 + u * i1)
  runs <- parallel::mclapply(1:500, function(r) dialysis_unit(rate, dur, ui[["chairs"]] * ui[["patients_per_chair"]], ui[["prevalent_patients"]], seed = 7600 + r), mc.cores = 2)
  w <- unlist(lapply(runs, function(x) x$queue$wait * 365.25))
  f <- fit[fit$uptake == u, ]
  cat(sprintf("uptake %2.0f%%: truth %.1f arrivals a year, waiting > 30 days %.3f; fitted model %.1f, %.3f\n", 100 * u, rate, mean(w > 30), f$arrivals_per_year, f$p_over_target))
}
```

```text
true hazards: kidney failure a year 0.0448 vs 0.0331 (-26%); mean time on dialysis 7.07 years (fitted 7.36)
uptake  0%: truth 13.4 arrivals a year, waiting > 30 days 0.416; fitted model 12.1, 0.317
uptake 50%: truth 11.7 arrivals a year, waiting > 30 days 0.222; fitted model 10.6, 0.170
```

The true hazards give more kidney failure (13.4 arrivals a year against the fitted 12.1) and slightly shorter time on dialysis. In the true world the unit is under more pressure: 42% of new patients would wait more than 30 days with no uptake, against the model's 32%. The model's flatter kidney-failure curve (Day 65) is visible here as an optimistic capacity forecast. The relative effect of uptake is about the same in both (−26% against −25% arrivals). A planner should treat the absolute numbers as a lower bound.

---

## 76.8 Mini-project: the capacity brief (40 min)

```r
# Day 76.7 mini-project: a capacity-planning brief for the regional renal program.
source("r/microsim.R")
r <- read.csv("docs/m6_des_results.csv"); ui <- read.csv("data/dialysis_unit_inputs.csv")
txt <- c("# Dialysis capacity and Renavex uptake: a five-year simulation (course scenario)", "",
  "*The unit, its catchment, Renavex and all values are invented.*", "",
  sprintf("**Unit:** %s chairs x %s patients = %d places; %s patients on dialysis at the start; catchment of %s people with CKD and type 2 diabetes.",
          ui$value[ui$parameter == "chairs"], ui$value[ui$parameter == "patients_per_chair"], as.numeric(ui$value[ui$parameter == "chairs"]) * as.numeric(ui$value[ui$parameter == "patients_per_chair"]),
          ui$value[ui$parameter == "prevalent_patients"], ui$value[ui$parameter == "region_population"]), "",
  "**Method:** discrete-event simulation (500 runs of five years). New dialysis patients arrive at random at the rate the Renavex microsimulation predicts; each keeps a place until death, with time on dialysis drawn from the microsimulation; when the unit is full, patients wait in order of arrival and dialyse in hospital.", "",
  "| Share on the combination | New patients a year | Mean wait (days) | Waiting > 30 days | Hospital dialysis (patient-weeks, 5 y) | Extra cost (5 y) |", "|---:|---:|---:|---:|---:|---:|",
  sprintf("| %.0f%% | %.1f | %.1f | %.1f%% | %.0f | $%s |", 100 * r$uptake, r$arrivals_per_year, r$mean_wait_days, 100 * r$p_over_target, r$hospital_weeks, dollars(r$extra_cost)), "",
  "**Reading it:** the unit is close to full now. Without change, demand reaches the unit's places within about three and a half years in a typical run (sooner in busy ones), and waits grow from then on. Wider use of drugs that delay kidney failure lowers the number of new patients, which postpones (but does not remove) the need for more chairs.", "",
  "**Limits:** the catchment is held constant; transplants, home dialysis and transfers are ignored; patients waiting are assumed to survive as if on the unit.")
writeLines(txt, "docs/m6_dialysis_capacity.md")
cat(sprintf("docs/m6_dialysis_capacity.md written (%d lines)\n", length(txt)))
```

```markdown
# Dialysis capacity and Renavex uptake: a five-year simulation (course scenario)

*The unit, its catchment, Renavex and all values are invented.*

**Unit:** 20 chairs x 4 patients = 80 places; 74 patients on dialysis at the start; catchment of 300 people with CKD and type 2 diabetes.

**Method:** discrete-event simulation (500 runs of five years). New dialysis patients arrive at random at the rate the Renavex microsimulation predicts; each keeps a place until death, with time on dialysis drawn from the microsimulation; when the unit is full, patients wait in order of arrival and dialyse in hospital.

| Share on the combination | New patients a year | Mean wait (days) | Waiting > 30 days | Hospital dialysis (patient-weeks, 5 y) | Extra cost (5 y) |
|---:|---:|---:|---:|---:|---:|
| 0% | 12.1 | 61.0 | 31.7% | 430 | $516,154 |
| 25% | 11.3 | 43.2 | 24.9% | 294 | $352,409 |
| 50% | 10.6 | 26.8 | 17.0% | 175 | $209,582 |
| 75% | 9.8 | 14.7 | 10.7% | 92 | $109,831 |

**Reading it:** the unit is close to full now. Without change, demand reaches the unit's places within about three and a half years in a typical run (sooner in busy ones), and waits grow from then on. Wider use of drugs that delay kidney failure lowers the number of new patients, which postpones (but does not remove) the need for more chairs.

**Limits:** the catchment is held constant; transplants, home dialysis and transfers are ignored; patients waiting are assumed to survive as if on the unit.
```

> **Why it matters at work:** regional renal programs plan dialysis capacity years ahead, because units take years to build. DES is the standard tool for capacity questions in hospitals: emergency departments, operating rooms, clinic schedules. In Ontario, the Ontario Renal Network funds and plans dialysis through the regional renal programs. Health economists who can link a drug's effect on events to service demand are rare and valued.
>
> **Where you'll meet this:** Karnon and colleagues, the ISPOR-SMDM report on discrete-event simulation (2012); the simmer package (*Journal of Statistical Software*, 2019); capacity-planning reports of provincial renal programs

---

## 76.9 Check it in Python, save your work (25 min)

```python
"""Day 76: the Erlang C formula and the first-come-first-served recursion, recomputed in Python."""

import math

import pandas as pd


def erlang_c_wait(lam, mu, c):
    a = lam / mu
    top = a**c / math.factorial(c) / (1 - a / c)
    pw = top / (sum(a**k / math.factorial(k) for k in range(c)) + top)
    return pw / (c * mu - lam)


for lam, mu, c in ((4, 1, 5), (18, 1, 20), (10, 1 / 7, 80)):
    print(f"Erlang C M/M/{c}: mean wait {erlang_c_wait(lam, mu, c):.4f}")
d = pd.read_csv("docs/m6_des_check.csv")
free = [0.0, 0.0]
for _, r in d.sort_values("arrive").iterrows():
    s = min(range(2), key=lambda i: free[i])
    st = max(r.arrive, free[s])
    if r.leave <= st:
        out = f"died waiting after {r.leave - r.arrive:.3f}"
    else:
        free[s] = r.leave
        out = f"starts {st:.3f}, waits {st - r.arrive:.3f}"
    print(f"arrives {r.arrive:.2f}: {out}   (R: start {r.start}, wait {r.wait:.3f})")
```

```text
Erlang C M/M/5: mean wait 0.5541
Erlang C M/M/20: mean wait 0.2754
Erlang C M/M/80: mean wait 0.1200
arrives 0.10: starts 0.100, waits 0.000   (R: start 0.1, wait 0.000)
arrives 0.20: starts 0.200, waits 0.000   (R: start 0.2, wait 0.000)
arrives 0.30: starts 0.900, waits 0.600   (R: start 0.9, wait 0.600)
arrives 0.35: died waiting after 0.150   (R: start nan, wait 0.150)
arrives 0.80: starts 1.500, waits 0.700   (R: start 1.5, wait 0.700)
arrives 1.00: starts 2.000, waits 1.000   (R: start 2.0, wait 1.000)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 76: a discrete-event simulation of dialysis capacity, verified against Erlang C"
```

### Day 76 checklist

- [ ] I describe a system as entities, resources and events, and know when DES is the right structure
- [ ] I simulate a first-come-first-served queue with several servers, and verify it against Erlang C
- [ ] I start a simulation from the system's real state, or run and discard a warm-up
- [ ] I link a treatment's effect on events to demand for a constrained service
- [ ] I use Little's law to check a simulation's long-run demand

## Bloc français (30 min)

**Thème : la simulation à événements discrets.**

> La simulation représente une unité de dialyse de 80 places. Les patients arrivent au moment de l'insuffisance rénale et gardent leur place jusqu'au décès ; quand l'unité est pleine, ils attendent et reçoivent la dialyse à l'hôpital. Sans adoption de la combinaison, 32 % des nouveaux patients attendent plus de 30 jours. Avec 75 % d'adoption, cette part tombe à 11 %.

| Français | English |
|---|---|
| la simulation à événements discrets | discrete-event simulation |
| l'entité | the entity |
| la ressource | the resource |
| la file d'attente | the queue |
| premier arrivé, premier servi | first come, first served |
| le temps d'attente | the waiting time |
| le taux d'occupation | the occupancy rate |
| la loi de Little | Little's law |
| la formule d'Erlang C | the Erlang C formula |
| la période de réchauffement | the warm-up period |
| la planification des capacités | capacity planning |
| le fauteuil de dialyse | the dialysis chair |

**Exercices**

1. Translate: "Patients already on dialysis at the start must be in the simulation."
2. Translate: « Le médicament ne supprime pas le besoin de places ; il retarde l'arrivée des patients. »
3. In three French sentences, recommend a number of chairs to the regional renal program.

<details><summary>Réponses</summary>

1. *Les patients déjà en dialyse au départ doivent faire partie de la simulation.*
2. "The drug does not remove the need for places; it delays the arrival of patients."
3. Example: *Sans changement, l'unité aura besoin de 23 fauteuils pour que moins de 5 % des nouveaux patients attendent plus de 30 jours. Si la combinaison est largement adoptée, 21 fauteuils pourraient suffire pendant cinq ans. Le modèle sous-estime probablement la demande ; il faut donc prévoir une marge.*

</details>
