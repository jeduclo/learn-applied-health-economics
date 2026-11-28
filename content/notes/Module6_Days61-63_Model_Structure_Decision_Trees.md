# Module 6 — Decision-Analytic Modelling

Module 5 used a lifetime model of Renavex as a tool: a function that turned hazards, utilities and costs into QALYs and dollars. Module 6 opens the box. Health technology assessment in Canada rests on decision models: decision trees, cohort state-transition (Markov) models, partitioned survival models, and individual simulations. A modeller has to choose the right one, build it correctly, calibrate it, characterize its uncertainty and value the information that would reduce it. Consultancies deliver these models in Excel as well as R, and agencies rebuild them to check them.

- **Part A (Days 61–70)** builds models: choosing a structure, decision trees, Markov models from first principles, calibration, partitioned survival, and a deterministic Markov cost-utility analysis with an Excel replica.
- **Part B (Days 71–80)** handles uncertainty and validation: deterministic and probabilistic sensitivity analysis, microsimulation, discrete-event simulation, value of information, verification and validation, and the capstone.

The module stays R-first and keeps the course's habit: every model is checked against the generator's truth.

---

# DAY 61 — Choosing a Model Structure

Every economic evaluation of a drug starts with a decision about structure, and that decision constrains everything after it. Today you answer one question four ways: Renavex against standard care over 35 years, all built from the same trial. The question is answered by a state-transition model, a discrete-event simulation, two partitioned survival models and a decision tree. Two of them agree. The other three are wrong, for reasons that recur in real submissions.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 61.1 What a model is for |
| 0:30 – 1:00 | 61.2 The structures |
| 1:00 – 1:15 | Break |
| 1:15 – 1:45 | 61.3 State transition and discrete-event simulation |
| 1:45 – 2:20 | 61.4 Partitioned survival |
| 2:20 – 2:35 | Break |
| 2:35 – 3:00 | 61.5 A tree that ignores time |
| 3:00 – 3:25 | 61.6 Truth check |
| 3:25 – 3:45 | 61.7 The clock that restarts |
| 3:45 – 4:30 | 61.8 Mini-project: the structure-choice memo |
| 4:30 – 4:45 | 61.9 Check it in Python |
| 4:45 – 5:00 | 61.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 61.1 What a model is for (30 min)

A trial follows patients for a few years. A reimbursement decision needs their lifetime costs and outcomes, in the province's population, against every relevant comparator. A decision model bridges the gap: it combines evidence from several sources into a structure that represents the disease, and calculates expected costs and outcomes for each option.

The joint ISPOR-SMDM Modeling Good Research Practices Task Force published seven reports in 2012 covering:

- conceptualizing a model;
- state-transition models;
- discrete-event simulation;
- dynamic transmission models;
- parameter estimation and uncertainty;
- transparency and validation;
- an overview.

Its advice on structure is to start from the decision problem and its disease, agree on them with clinicians and decision makers, and choose the simplest structure that can represent what matters to the decision.

---

## 61.2 The structures (30 min)

| Structure | Unit | Time | Represents well | Struggles with |
|---|---|---|---|---|
| Decision tree | cohort | none (or a fixed horizon) | one-off decisions with quick outcomes: tests, acute treatment | recurring events, long horizons |
| Cohort state-transition (Markov) | cohort | discrete cycles | chronic disease with a few health states | history: needs extra (tunnel) states for each memory |
| Partitioned survival | cohort | continuous curves | oncology, where the trial reports two curves | the link between states; extrapolation |
| Individual simulation (microsimulation, DES) | person | cycles or events | history, heterogeneity, interaction, queues | Monte Carlo error, run time, data needs |

Renavex's disease is the Day 42 illness–death model. Patients start with CKD, may reach kidney failure, and die at a rate that rises with age and rises further after kidney failure.

---

## 61.3 State transition and discrete-event simulation (30 min)

The **state-transition model** is the Day 42 engine. On a monthly grid, the share of the cohort with CKD, with kidney failure, and dead is updated from the fitted hazards.

The **discrete-event simulation** draws each simulated patient's event times directly. It inverts the cumulative hazard: if E is an Exp(1) draw, the kidney-failure time solves H_KF(t) = E. Death after kidney failure continues the Gompertz clock from the time of failure, as the fitted model does.

```r
# ---------------------------------------------------------------- four structures (Day 61)
# Discrete-event simulation: draw each patient's event times from the fitted hazards by inverting the
# cumulative hazard. Kidney failure: Weibull PH; death before KF: Gompertz; death after KF: the same
# Gompertz hazard times hr_after_kf, continuing on the time since randomization ("clock forward").
# clock = "reset" restarts the Gompertz clock at kidney failure (Day 61's bug).
des_simulate <- function(p, X, reps = 20, seed = 61, horizon = HORIZON, clock = "forward") {
  set.seed(seed)
  X <- as.matrix(X[rep(seq_len(nrow(X)), reps), , drop = FALSE])
  n <- nrow(X)
  lk <- drop(X %*% p$kf_beta); ld <- drop(X %*% p$death_beta)
  t_kf <- (rexp(n) / (p$kf_scale * exp(lk)))^(1 / p$kf_shape)
  rd <- p$death_rate * exp(ld)
  t_d1 <- log(1 + rexp(n) * p$b / rd) / p$b
  kf <- t_kf < t_d1 & t_kf < horizon
  start <- if (clock == "forward") t_kf else 0
  t_d2 <- log(exp(p$b * start) + rexp(n) * p$b / (p$hr_after_kf * rd)) / p$b
  t_d2 <- if (clock == "forward") t_d2 else t_kf + t_d2
  t_death <- pmin(ifelse(kf, t_d2, t_d1), horizon)
  data.frame(kf = kf, t_kf = ifelse(kf, t_kf, NA), t_end = t_death)
}

des_outcomes <- function(sim, u) {
  no_kf <- ifelse(sim$kf, sim$t_kf, sim$t_end); with_kf <- ifelse(sim$kf, sim$t_end - sim$t_kf, 0)
  q <- u[["no_kf"]] * no_kf + u[["kf"]] * with_kf
  c(ly_no_kf = mean(no_kf), ly_kf = mean(with_kf), ly = mean(no_kf + with_kf), qaly = mean(q), qaly_se = sd(q) / sqrt(length(q)),
    p_kf = mean(sim$kf))
}
```

```r
# Day 61.3-61.6: one question - Renavex vs standard care over 35 years, undiscounted - answered by four
# model structures built from the same trial: a state-transition model (Day 42's engine), a discrete-event
# simulation, two partitioned survival models, and a decision tree that ignores time.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
row <- function(structure, s, r) data.frame(structure = structure, ly_standard = s[["ly"]], ly_renavex = r[["ly"]],
                                            ly_kf_standard = s[["ly_kf"]], qaly_standard = s[["qaly"]], qaly_renavex = r[["qaly"]])
eng <- evaluate_options(tr, p, rwe_options(), u, k, rate = 0)
res <- list(row("state-transition (monthly, Day 42)", eng[1, ], eng[2, ]))
sim <- lapply(0:1, function(rx) des_simulate(p, everyone(tr, p, rx), reps = 20))
des <- lapply(sim, des_outcomes, u = u)
res[[2]] <- row("discrete-event simulation (20 x 3,000 patients)", des[[1]], des[[2]])
for (d in c("weibull", "gompertz")) {
  f <- psm_fit(tr, dist = d)
  o <- lapply(0:1, function(rx) { X <- tr; X$rx <- rx; psm_outcomes(f, X, u = u) })
  res[[length(res) + 1]] <- row(c(weibull = "partitioned survival, Weibull curves", gompertz = "partitioned survival, Gompertz (external shape)")[[d]], o[[1]], o[[2]])
}
# time-blind tree: P(kidney failure ever) by arm; time in each branch taken from the standard-care arm
s0 <- sim[[1]]
dur <- c(before = mean(s0$t_kf[s0$kf]), after = mean(s0$t_end[s0$kf] - s0$t_kf[s0$kf]), no_kf = mean(s0$t_end[!s0$kf]))
tree <- lapply(des, function(d) {
  pk <- d[["p_kf"]]
  c(ly = pk * (dur[["before"]] + dur[["after"]]) + (1 - pk) * dur[["no_kf"]], ly_kf = pk * dur[["after"]],
    qaly = pk * (u[["no_kf"]] * dur[["before"]] + u[["kf"]] * dur[["after"]]) + (1 - pk) * u[["no_kf"]] * dur[["no_kf"]])
})
res[[length(res) + 1]] <- row("decision tree (kidney failure ever: yes / no)", tree[[1]], tree[[2]])
s <- do.call(rbind, res); s$qaly_gain <- s$qaly_renavex - s$qaly_standard
write.csv(s, "docs/m6_structures.csv", row.names = FALSE)
cat(sprintf("%-50s%9s%9s%11s%11s\n", "structure", "LY std", "LY Ren", "QALY std", "QALY gain"))
for (i in seq_len(nrow(s))) cat(sprintf("%-50s%9.2f%9.2f%11.2f%11.3f\n", s$structure[i], s$ly_standard[i], s$ly_renavex[i], s$qaly_standard[i], s$qaly_gain[i]))
cat(sprintf("P(kidney failure before death, 35 years): standard %.3f, Renavex %.3f\n", des[[1]][["p_kf"]], des[[2]][["p_kf"]]))
cat(sprintf("tree branch durations (standard care): %.2f y before KF + %.2f y after; %.2f y without KF\n", dur[["before"]], dur[["after"]], dur[["no_kf"]]))
```

```text
structure                                            LY std   LY Ren   QALY std  QALY gain
state-transition (monthly, Day 42)                    12.61    13.91       9.49      1.129
discrete-event simulation (20 x 3,000 patients)       12.58    13.87       9.46      1.126
partitioned survival, Weibull curves                  22.11    23.18      15.65      1.128
partitioned survival, Gompertz (external shape)       14.80    15.72      10.55      0.831
decision tree (kidney failure ever: yes / no)         12.58    12.35       9.46     -0.094
P(kidney failure before death, 35 years): standard 0.553, Renavex 0.486
tree branch durations (standard care): 7.77 y before KF + 6.34 y after; 10.68 y without KF
```

The two structures agree: a QALY gain of 1.129 against 1.126, and life-years within 0.05. They implement the same disease model, one by integrating it, the other by sampling it. The simulation's only extra error is Monte Carlo noise.

**Try it (15 min).** How many simulated copies of the trial does the DES need? Rerun it with eight seeds at 1, 5 and 20 copies.

<details><summary>Solution</summary>

```r
# Day 61 Try it: how many simulated copies of the trial does the DES need? Rerun the whole simulation with
# 8 different seeds at 1, 5 and 20 copies, and look at how much the QALY gain moves between runs (the
# Monte Carlo error). Both arms use the same seed (common random numbers).
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v)
gain <- function(reps, seed) {
  q <- sapply(0:1, function(rx) des_outcomes(des_simulate(p, everyone(tr, p, rx), reps = reps, seed = seed), u)[["qaly"]])
  q[2] - q[1]
}
for (reps in c(1, 5, 20)) {
  g <- sapply(1:8, function(s) gain(reps, 100 + s))
  cat(sprintf("%3d copies (%6s patients per arm): QALY gain %.3f on average, %.3f to %.3f across 8 runs (SD %.4f)\n", reps,
              format(3000 * reps, big.mark = ","), mean(g), min(g), max(g), sd(g)))
}
cat("state-transition model (no Monte Carlo error): 1.129\n")
```

```text
  1 copies ( 3,000 patients per arm): QALY gain 1.126 on average, 1.106 to 1.146 across 8 runs (SD 0.0153)
  5 copies (15,000 patients per arm): QALY gain 1.140 on average, 1.131 to 1.154 across 8 runs (SD 0.0072)
 20 copies (60,000 patients per arm): QALY gain 1.131 on average, 1.128 to 1.135 across 8 runs (SD 0.0027)
state-transition model (no Monte Carlo error): 1.129
```

The spread falls with the square root of the number of simulated patients. Twenty copies (60,000 per arm) pin the gain within ±0.003. Rerunning with different seeds is the honest way to measure Monte Carlo error. Day 75 returns to it, with patient-level uncertainty (first-order) separated from parameter uncertainty (second-order).

</details>

---

## 61.4 Partitioned survival (35 min)

A partitioned survival model (PSM) needs no transitions at all. Fit two survival curves to the trial, one for overall survival (OS) and one for kidney-failure-free survival (KFS). Then read the state shares straight off them: CKD = KFS, kidney failure = OS − KFS, dead = 1 − OS. That is how most oncology models in HTA are built, with progression-free survival in place of KFS.

```r
# Partitioned survival: two curves fitted separately to the trial, standardized over the patients:
# overall survival (death from any cause) and KF-free survival (KF or death). Time with KF = OS - KFS.
psm_fit <- function(tr, covariates = c("rx", "age10", "egfr10"), dist = "weibull", b = B_EXTERNAL) {
  rhs <- paste(covariates, collapse = " + ")
  d <- transform(tr, kf_or_death = kf | died_before_kf)
  one <- function(f) if (dist == "weibull") flexsurvreg(f, data = d, dist = "weibull") else
    flexsurvreg(f, data = d, dist = "gompertz", inits = c(b, 0.02, rep(0, length(covariates))), fixedpars = 1)   # shape fixed (Day 14)
  list(covariates = covariates, dist = dist,
       os = one(as.formula(paste("Surv(t_end, died) ~", rhs))), kfs = one(as.formula(paste("Surv(t_kf, kf_or_death) ~", rhs))))
}
psm_outcomes <- function(fit, X, horizon = HORIZON, dt = 1 / 12, u = NULL) {
  t <- seq(0, horizon, by = dt)
  curve <- function(m) {
    xb <- drop(as.matrix(X[fit$covariates]) %*% m$res[fit$covariates, "est"])
    if (fit$dist == "weibull") {                               # Weibull AFT: S(t) = exp(-(t / (scale e^xb))^shape)
      colMeans(exp(-outer(1 / (m$res["scale", "est"] * exp(xb)), t)^m$res["shape", "est"]))
    } else {                                                   # Gompertz PH: S(t) = exp(-rate e^xb (e^(shape t) - 1) / shape)
      sh <- m$res["shape", "est"]
      colMeans(exp(-outer(m$res["rate", "est"] * exp(xb) / sh, exp(sh * t) - 1)))
    }
  }
  os <- curve(fit$os); kfs <- pmin(curve(fit$kfs), os)                         # KF-free survival cannot exceed OS
  w <- rep(dt, length(t)); w[c(1, length(t))] <- dt / 2
  out <- c(ly_no_kf = sum(kfs * w), ly_kf = sum((os - kfs) * w))
  out[["ly"]] <- out[["ly_no_kf"]] + out[["ly_kf"]]
  if (!is.null(u)) out[["qaly"]] <- u[["no_kf"]] * out[["ly_no_kf"]] + u[["kf"]] * out[["ly_kf"]]
  out
}
```

From the table in 61.3:

- **PSM with Weibull curves** gives 22.1 life-years on standard care, against the state-transition model's 12.6, for 66-year-olds with CKD. Trial deaths are few, so the extrapolated OS curve is free to stay high for decades (Day 14's lesson). The QALY gain happens to match (1.128), but the levels are not credible.
- **PSM with Gompertz curves anchored to an external shape** gives 14.8 life-years and a gain of 0.831, a quarter below the state-transition model.

Both curves are fitted separately, so nothing in a PSM ties kidney failure to death. If Renavex delays kidney failure, a state-transition model passes that through to survival; a PSM does not, unless the OS curve happens to show it. NICE's Decision Support Unit reviewed PSMs in Technical Support Document 19 (Woods and colleagues, 2017). It found that a PSM lacks a structural link between intermediate endpoints and survival, and its extrapolations can differ markedly from a state-transition model's. Day 69 returns to this.

---

## 61.5 A tree that ignores time (25 min)

A decision tree with two branches, "kidney failure before death: yes / no", gets its branch probabilities from the simulation. Each branch's life-years are the average among standard-care patients on that branch, and Renavex changes only the probabilities.

The tree says Renavex *loses* 0.094 QALYs. The reason is in the branch durations: patients who never reach kidney failure live 10.7 years on average, while those who do live 7.8 + 6.3 = 14.1 years. Kidney failure happens to people who live long enough to get it. In the tree, preventing kidney failure moves people into a shorter-lived branch, as if the drug shortened their lives.

The real effect of Renavex is to *delay* kidney failure and death. A structure with no time axis cannot represent that, and branch payoffs conditioned on the future are biased by survival. Trees are for decisions whose consequences play out quickly (Days 62–63).

---

## 61.6 Truth check (25 min)

```r
# Day 61 truth check: the same four structures' QALY gain against the state-transition model run with the
# generator's true hazards and utilities (complete data), 35 years, undiscounted.
source("r/dm.R")
tr <- trial_load(); ti <- true_inputs(tr)
t <- evaluate_options(tr, ti$p, rwe_options(), ti$u, ti$k, rate = 0)
s <- read.csv("docs/m6_structures.csv")
cat(sprintf("truth: life-years %.2f vs %.2f, QALY gain %.3f\n\n", t$ly[1], t$ly[2], t$qaly[2] - t$qaly[1]))
for (i in seq_len(nrow(s))) cat(sprintf("%-50s QALY gain %.3f (%+.0f%% vs truth); life-years, standard care %.2f\n", s$structure[i], s$qaly_gain[i],
                                        100 * (s$qaly_gain[i] / (t$qaly[2] - t$qaly[1]) - 1), s$ly_standard[i]))
```

```text
truth: life-years 12.19 vs 13.53, QALY gain 1.164

state-transition (monthly, Day 42)                 QALY gain 1.129 (-3% vs truth); life-years, standard care 12.61
discrete-event simulation (20 x 3,000 patients)    QALY gain 1.126 (-3% vs truth); life-years, standard care 12.58
partitioned survival, Weibull curves               QALY gain 1.128 (-3% vs truth); life-years, standard care 22.11
partitioned survival, Gompertz (external shape)    QALY gain 0.831 (-29% vs truth); life-years, standard care 14.80
decision tree (kidney failure ever: yes / no)      QALY gain -0.094 (-108% vs truth); life-years, standard care 12.58
```

With the generator's true hazards and utilities, Renavex gains 1.164 QALYs. The state-transition model and the DES are 3% low, which is the estimation error in the fitted hazards (Day 42), not structural error. The anchored PSM is 29% low, and the tree has the wrong sign. The Weibull PSM's gain is close by coincidence, while its life-years are 81% too high. A model can be right for the wrong reasons, so check the levels as well as the increment.

---

## 61.7 The clock that restarts (20 min)

**Bug of the day.** In the simulation, death after kidney failure is drawn from the Gompertz hazard starting again at zero ("clock reset"), as if the patient's age went back to 66 at kidney failure.

```r
# Day 61.7 bug: in the simulation, the death hazard after kidney failure restarts its Gompertz clock at
# kidney failure ("clock reset") instead of continuing on time since randomization, as the fitted model does.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v)
for (clock in c("forward", "reset")) {
  o <- lapply(0:1, function(rx) des_outcomes(des_simulate(p, everyone(tr, p, rx), reps = 20, clock = clock), u))
  cat(sprintf("clock %-8s life-years after KF (standard) %.2f, total %.2f; QALY gain %.3f\n", clock, o[[1]][["ly_kf"]], o[[1]][["ly"]],
              o[[2]][["qaly"]] - o[[1]][["qaly"]]))
}
```

```text
clock forward  life-years after KF (standard) 3.50, total 12.58; QALY gain 1.126
clock reset    life-years after KF (standard) 5.13, total 14.21; QALY gain 1.108
```

Life after kidney failure lengthens from 3.5 to 5.1 years. "Clock forward" (time since randomization, which tracks age) and "clock reset" (time since the last event) are both legitimate multi-state models. A simulation must use the one that was *fitted*. The Day 42 model was fitted on time since randomization.

---

## 61.8 Mini-project: the structure-choice memo (45 min)

Write the memo that justifies the model structure for Renavex. It should list the features of the problem, what each structure can represent, the choice, and the cross-checks.

```r
# Day 61.8 mini-project: the structure-choice memo for the Renavex model (docs/m6_structure_choice.md):
# the problem's features, what each structure can represent, the choice and the cross-checks.
s <- read.csv("docs/m6_structures.csv")
md <- c("# Choosing the model structure for Renavex (course exercise)", "",
        "| Feature of the decision problem | Renavex | Tree | Cohort state-transition | Partitioned survival | Individual simulation (micro/DES) |",
        "|---|---|---|---|---|---|",
        "| Events recur or happen at any time over a lifetime | yes (kidney failure, death, over decades) | no | yes | yes | yes |",
        "| Risks change with time since start (Weibull, Gompertz) | yes | no | yes (time-dependent transitions) | yes | yes |",
        "| Risk depends on history (time on dialysis, past events) | mildly (death after KF continues the age clock) | no | needs tunnel states | no | yes |",
        "| Structural link between states (KF raises death) | yes | partly | yes | no: curves fitted separately | yes |",
        "| Patients compete for resources (dialysis chairs) | not for this question | no | no | no | DES (Day 76) |",
        "| Heterogeneity in age and eGFR | yes | by subgroup trees | standardize over patients | standardize over patients | yes |", "",
        "**Choice:** a cohort state-transition model (illness-death: CKD, kidney failure, death) with time-dependent transitions, standardized over the trial population, as in the ISPOR-SMDM guidance: the simplest structure that represents the disease's timing and the link from kidney failure to death.", "",
        "**Cross-checks:**",
        sprintf("- a discrete-event simulation of the same hazards agrees (QALY gain %.3f vs %.3f);", s$qaly_gain[2], s$qaly_gain[1]),
        sprintf("- partitioned survival models fitted to the trial's curves disagree (QALY gain %.3f and %.3f, life-years %.1f and %.1f vs %.1f): overall survival extrapolated without the KF-death link is not credible;",
                s$qaly_gain[3], s$qaly_gain[4], s$ly_standard[3], s$ly_standard[4], s$ly_standard[1]),
        sprintf("- a decision tree that ignores timing understates the gain (%.3f): Renavex delays kidney failure as well as preventing it.", s$qaly_gain[5]))
writeLines(md, "docs/m6_structure_choice.md")
cat(md, sep = "\n")
```

```markdown
# Choosing the model structure for Renavex (course exercise)

| Feature of the decision problem | Renavex | Tree | Cohort state-transition | Partitioned survival | Individual simulation (micro/DES) |
|---|---|---|---|---|---|
| Events recur or happen at any time over a lifetime | yes (kidney failure, death, over decades) | no | yes | yes | yes |
| Risks change with time since start (Weibull, Gompertz) | yes | no | yes (time-dependent transitions) | yes | yes |
| Risk depends on history (time on dialysis, past events) | mildly (death after KF continues the age clock) | no | needs tunnel states | no | yes |
| Structural link between states (KF raises death) | yes | partly | yes | no: curves fitted separately | yes |
| Patients compete for resources (dialysis chairs) | not for this question | no | no | no | DES (Day 76) |
| Heterogeneity in age and eGFR | yes | by subgroup trees | standardize over patients | standardize over patients | yes |

**Choice:** a cohort state-transition model (illness-death: CKD, kidney failure, death) with time-dependent transitions, standardized over the trial population, as in the ISPOR-SMDM guidance: the simplest structure that represents the disease's timing and the link from kidney failure to death.

**Cross-checks:**
- a discrete-event simulation of the same hazards agrees (QALY gain 1.126 vs 1.129);
- partitioned survival models fitted to the trial's curves disagree (QALY gain 1.128 and 0.831, life-years 22.1 and 14.8 vs 12.6): overall survival extrapolated without the KF-death link is not credible;
- a decision tree that ignores timing understates the gain (-0.094): Renavex delays kidney failure as well as preventing it.
```

> **Why it matters at work:** CDA-AMC and INESSS reviewers start every model critique with the structure. In oncology, choosing a partitioned survival model over a state-transition model routinely moves the ICER by tens of thousands of dollars. Consultancies are expected to justify the structure in a short memo before building it, and to cross-check it with a second structure.
>
> **Where you'll meet this:** the ISPOR-SMDM Modeling Good Research Practices reports (2012); NICE DSU TSD 19; the model sections of CDA-AMC economic reviews

---

## 61.9 Check it in Python (15 min)

```python
"""Day 61: the structures table checked in pandas: QALY gains, and the decision tree's ordering."""

import pandas as pd

s = pd.read_csv("docs/m6_structures.csv")
s["gain"] = s.qaly_renavex - s.qaly_standard
print(s[["structure", "ly_standard", "gain"]].round(3).to_string(index=False))
ref = s.gain.iloc[0]
print(f"within 5% of the state-transition model: {', '.join(s.structure[(s.gain / ref - 1).abs() < 0.05])}")
```

```text
                                      structure  ly_standard   gain
             state-transition (monthly, Day 42)       12.614  1.129
discrete-event simulation (20 x 3,000 patients)       12.576  1.126
           partitioned survival, Weibull curves       22.108  1.128
partitioned survival, Gompertz (external shape)       14.804  0.831
  decision tree (kidney failure ever: yes / no)       12.576 -0.094
within 5% of the state-transition model: state-transition (monthly, Day 42), discrete-event simulation (20 x 3,000 patients), partitioned survival, Weibull curves
```

### 61.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 61: one question, four structures - state transition, DES, partitioned survival, a time-blind tree"
```

### Day 61 checklist

- [ ] I choose a model structure from the decision problem and the disease, and justify it
- [ ] I can say what trees, state-transition models, partitioned survival models and simulations represent well and badly
- [ ] I simulate event times by inverting cumulative hazards, with the clock the model was fitted on
- [ ] I check life-years by state, not just the increment, when comparing structures
- [ ] I measure Monte Carlo error by rerunning a simulation with different seeds

## Bloc français (30 min)

**Thème : le choix de la structure du modèle.**

> Nous avons comparé quatre structures pour la même question. Le modèle de transition d'états et la simulation à événements discrets donnent le même gain d'AVAQ. Le modèle de survie partitionnée surestime les années de vie, parce que la survie globale est extrapolée sans lien avec l'insuffisance rénale. L'arbre de décision, qui ignore le temps, se trompe de signe.

| Français | English |
|---|---|
| le modèle de décision | the decision model |
| l'arbre de décision | the decision tree |
| le modèle de transition d'états (de Markov) | the state-transition (Markov) model |
| la simulation à événements discrets | discrete-event simulation |
| la microsimulation | microsimulation |
| le modèle de survie partitionnée | the partitioned survival model |
| la survie globale | overall survival |
| la survie sans insuffisance rénale | kidney-failure-free survival |
| l'état de santé | the health state |
| le lien structurel | the structural link |
| l'erreur de Monte-Carlo | Monte Carlo error |
| la note justificative | the justification memo |

**Exercices**

1. Translate: "A partitioned survival model has no structural link between kidney failure and death."
2. Translate: « La simulation doit utiliser l'horloge sur laquelle le modèle a été ajusté. »
3. In three French sentences, justify the choice of a state-transition model for Renavex.

<details><summary>Réponses</summary>

1. *Un modèle de survie partitionnée n'a pas de lien structurel entre l'insuffisance rénale et le décès.*
2. "The simulation must use the clock on which the model was fitted."
3. Example: *L'insuffisance rénale survient à tout moment pendant des décennies, et le risque de décès augmente après elle. Un modèle de transition d'états à trois états (IRC, insuffisance rénale, décès) représente ce lien, avec des transitions qui varient dans le temps. Une simulation à événements discrets du même modèle donne le même résultat, ce qui sert de vérification.*

</details>

---

# DAY 62 — Decision Trees I: Structure, Expected Value and Rollback

A decision tree is the right structure when the consequences of a decision play out over a short, fixed period. Today you build one for the first year of Renavex, which matters because Renavex raises the risk of hyperkalemia (high blood potassium, course values). You build the tree as data, check it, roll it back to expected values, and list every path. You then add two more options and find the frontier. Along the way, you will see why the first year alone cannot decide anything about Renavex.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 62.1 Nodes, branches, payoffs |
| 0:25 – 1:05 | 62.2 Build the tree as data |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 62.3 Draw it and list the paths |
| 1:50 – 2:25 | 62.4 Roll it back |
| 2:25 – 2:40 | Break |
| 2:40 – 3:10 | 62.5 Four options and the frontier |
| 3:10 – 3:30 | 62.6 Joint is not conditional |
| 3:30 – 3:55 | 62.7 Truth check |
| 3:55 – 4:40 | 62.8 Mini-project: the tree report |
| 4:40 – 4:50 | 62.9 Check it in Python |
| 4:50 – 5:00 | 62.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 62.1 Nodes, branches, payoffs (25 min)

- **Decision node (square):** the choice. Its branches are the options.
- **Chance node (circle):** an uncertain event. Its branches are mutually exclusive, exhaustive outcomes with probabilities that sum to 1, each *conditional on the path so far*.
- **Terminal node (triangle):** the end of a path, with its payoff (costs and QALYs).

The expected value of a chance node is the probability-weighted average of its branches. A decision node takes the branch with the highest net monetary benefit at the chosen willingness to pay. Working from the leaves back to the root is called *rolling back* (or folding back) the tree.

---

## 62.2 Build the tree as data (40 min)

Store the tree as a table of nodes, each with its parent, type, conditional probability and the cost and QALYs incurred on reaching it. Then checking it, rolling it back and listing its paths are three short functions.

```r
# A tree is a data frame of nodes: id, parent (NA for the root), type (decision / chance / terminal),
# label, p (probability given the parent, for children of chance nodes), and the cost and QALYs incurred
# on reaching the node. Payoffs add up along each path.
tree_check <- function(t, tol = 1e-9) {
  bad <- c()
  for (id in t$id[t$type == "chance"]) {
    s <- sum(t$p[!is.na(t$parent) & t$parent == id])
    if (abs(s - 1) > tol) bad <- c(bad, sprintf("%s: children sum to %.6f", t$label[t$id == id], s))
  }
  if (length(bad)) stop("probabilities do not sum to 1 at ", paste(bad, collapse = "; "))
  invisible(TRUE)
}
```

The first-year tree for Renavex runs: decision > hyperkalemia (none, outpatient, hospital) > outcome (alive without kidney failure, kidney failure, death). Probabilities of kidney failure and death in the year come from the Day 42 model. Hyperkalemia, its management and costs are course values in `data/tree_inputs.csv`.

```r
# Risks within the first `t` years from the lifetime model: kidney failure, and death before kidney failure.
first_year_risks <- function(p, X, t = 1, kf_mult = 1, death_mult = 1, dt = 1 / 365) {
  g <- seq(0, t, by = dt); X <- as.matrix(X[p$covariates])
  Hk <- outer(p$kf_scale * kf_mult * exp(drop(X %*% p$kf_beta)), g^p$kf_shape)
  Hd <- outer(p$death_rate * death_mult * exp(drop(X %*% p$death_beta)) / p$b, exp(p$b * g) - 1)
  s0 <- exp(-Hk - Hd); avg <- (s0[, -1] + s0[, -length(g)]) / 2
  c(kf = mean(rowSums(diff_cols(Hk) * avg)), death = mean(rowSums(diff_cols(Hd) * avg)))
}
diff_cols <- function(H) H[, -1, drop = FALSE] - H[, -ncol(H), drop = FALSE]

# The one-year Renavex tree of Day 62: decision (options) > hyperkalemia (none / outpatient / hospital) >
# outcome (alive without KF / kidney failure / death). Events in the year happen at mid-year on average.
renavex_tree <- function(p, X, u, k, ti = read.csv("data/tree_inputs.csv"), options = NULL) {
  ti <- setNames(as.numeric(ti$value), ti$parameter)
  if (is.null(options)) options <- data.frame(option = c("standard care", "Renavex"), rx = c(0, 1), kf_mult = 1, death_mult = 1,
                                              drug = c(0, 2400), hyperk = c(ti[["hyperkalemia_standard"]], ti[["hyperkalemia_renavex"]]))
  nodes <- data.frame(id = "root", parent = NA, type = "decision", label = "decision", p = NA, cost = 0, qaly = 0)
  add <- function(id, parent, type, label, p, cost = 0, qaly = 0) nodes <<- rbind(nodes, data.frame(id = id, parent = parent, type = type,
                                                                                                    label = label, p = p, cost = cost, qaly = qaly))
  for (i in seq_len(nrow(options))) {
    o <- options[i, ]; oid <- paste0("o", i)
    XX <- X; if ("rx" %in% names(XX)) XX$rx <- o$rx
    r <- first_year_risks(p, XX, 1, o$kf_mult, o$death_mult)
    add(oid, "root", "chance", o$option, NA)
    hk <- c(none = 1 - o$hyperk, outpatient = o$hyperk * (1 - ti[["hyperkalemia_hospital_share"]]), hospital = o$hyperk * ti[["hyperkalemia_hospital_share"]])
    for (h in names(hk)) {
      hid <- paste0(oid, "_", h)
      hc <- c(none = 0, outpatient = ti[["cost_hyperkalemia_outpatient"]], hospital = ti[["cost_hyperkalemia_hospital"]])[[h]]
      hq <- c(none = 0, outpatient = -ti[["qaly_loss_hyperkalemia_outpatient"]], hospital = -ti[["qaly_loss_hyperkalemia_hospital"]])[[h]]
      add(hid, oid, "chance", paste("hyperkalemia:", h), hk[[h]], hc, hq)
      on_drug <- if (h == "none") 1 else 1 - ti[["stop_renavex_after_hyperkalemia"]] * 0.5     # stoppers save half a year
      out <- c(alive = 1 - r[["kf"]] - r[["death"]], kf = r[["kf"]], death = r[["death"]])
      years <- c(alive = 1, kf = 1, death = 0.5)                                                  # time alive in the year
      q <- c(alive = u[["no_kf"]], kf = 0.5 * u[["no_kf"]] + 0.5 * u[["kf"]], death = 0.5 * u[["no_kf"]])
      cst <- c(alive = k[["base"]], kf = k[["base"]] + 0.5 * k[["dialysis"]], death = 0.5 * k[["base"]])
      for (e in names(out)) add(paste0(hid, "_", e), hid, "terminal", c(alive = "alive, no KF", kf = "kidney failure", death = "death")[[e]],
                                out[[e]], cst[[e]] + o$drug * years[[e]] * on_drug, q[[e]])
    }
  }
  nodes
}
```

---

## 62.3 Draw it and list the paths (30 min)

```r
# Every path from a node to a leaf: its probability (the product along the path), total cost and QALYs.
pathways <- function(t, from) {
  out <- list()
  walk <- function(id, pr, cst, q, lab) {
    r <- t[t$id == id, ]; kids <- t$id[!is.na(t$parent) & t$parent == id]
    pr <- pr * ifelse(is.na(r$p), 1, r$p); cst <- cst + r$cost; q <- q + r$qaly; lab <- c(lab, r$label)
    if (!length(kids)) out[[length(out) + 1]] <<- data.frame(path = paste(lab[-1], collapse = " > "), p = pr, cost = cst, qaly = q)
    for (kk in kids) walk(kk, pr, cst, q, lab)
  }
  walk(from, 1, 0, 0, character())
  do.call(rbind, out)
}
```

```r
# Day 62.2-62.4: the first year of Renavex as a decision tree: decision > hyperkalemia > outcome. Probabilities
# of kidney failure and death in the year come from the Day 42 model (standardized over the trial patients);
# hyperkalemia, its costs and utility losses are course values (data/tree_inputs.csv). One year: no discounting.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
t <- renavex_tree(p, tr, u, k)
tree_check(t)
write.csv(t, "docs/m6_tree_nodes.csv", row.names = FALSE)
cat(sprintf("%d nodes: %d decision, %d chance, %d terminal; probabilities at every chance node sum to 1\n\n", nrow(t),
            sum(t$type == "decision"), sum(t$type == "chance"), sum(t$type == "terminal")))
for (o in c("o1", "o2")) {
  pw <- pathways(t, o)
  cat(sprintf("%s\n", t$label[t$id == o]))
  for (i in seq_len(nrow(pw))) cat(sprintf("  %-48s p %.4f  cost %8s  QALYs %.4f\n", pw$path[i], pw$p[i], dollars(pw$cost[i]), pw$qaly[i]))
  cat(sprintf("  %-48s   %.4f  cost %8s  QALYs %.4f\n\n", "expected value (sum of p x payoff)", sum(pw$p), dollars(sum(pw$p * pw$cost)), sum(pw$p * pw$qaly)))
}
for (kk in c(50000, 100000)) {
  r <- rollback(t, kk)
  e <- r[r$id %in% c("o1", "o2"), ]
  cat(sprintf("rollback at %s: standard %s / %.4f QALYs, Renavex %s / %.4f; ICER %s; choose: %s\n", dollars(kk), dollars(e$cost[1]), e$qaly[1],
              dollars(e$cost[2]), e$qaly[2], dollars((e$cost[2] - e$cost[1]) / (e$qaly[2] - e$qaly[1])), r$choice[r$id == "root"]))
}
write.csv(rollback(t, 50000), "docs/m6_tree_rollback.csv", row.names = FALSE)
```

```text
27 nodes: 1 decision, 8 chance, 18 terminal; probabilities at every chance node sum to 1

standard care
  hyperkalemia: none > alive, no KF                p 0.9086  cost    3,525  QALYs 0.8134
  hyperkalemia: none > kidney failure              p 0.0444  cost   35,129  QALYs 0.7036
  hyperkalemia: none > death                       p 0.0270  cost    1,763  QALYs 0.4067
  hyperkalemia: outpatient > alive, no KF          p 0.0139  cost    3,975  QALYs 0.8084
  hyperkalemia: outpatient > kidney failure        p 0.0007  cost   35,579  QALYs 0.6986
  hyperkalemia: outpatient > death                 p 0.0004  cost    2,213  QALYs 0.4017
  hyperkalemia: hospital > alive, no KF            p 0.0046  cost    9,725  QALYs 0.7934
  hyperkalemia: hospital > kidney failure          p 0.0002  cost   41,329  QALYs 0.6836
  hyperkalemia: hospital > death                   p 0.0001  cost    7,963  QALYs 0.3867
  expected value (sum of p x payoff)                 1.0000  cost    4,948  QALYs 0.7970

Renavex
  hyperkalemia: none > alive, no KF                p 0.9003  cost    5,925  QALYs 0.8134
  hyperkalemia: none > kidney failure              p 0.0317  cost   37,529  QALYs 0.7036
  hyperkalemia: none > death                       p 0.0230  cost    2,963  QALYs 0.4067
  hyperkalemia: outpatient > alive, no KF          p 0.0318  cost    5,775  QALYs 0.8084
  hyperkalemia: outpatient > kidney failure        p 0.0011  cost   37,379  QALYs 0.6986
  hyperkalemia: outpatient > death                 p 0.0008  cost    3,113  QALYs 0.4017
  hyperkalemia: hospital > alive, no KF            p 0.0106  cost   11,525  QALYs 0.7934
  hyperkalemia: hospital > kidney failure          p 0.0004  cost   43,129  QALYs 0.6836
  hyperkalemia: hospital > death                   p 0.0003  cost    8,863  QALYs 0.3867
  expected value (sum of p x payoff)                 1.0000  cost    6,960  QALYs 0.7995

rollback at 50,000: standard 4,948 / 0.7970 QALYs, Renavex 6,960 / 0.7995; ICER 805,949; choose: standard care
rollback at 100,000: standard 4,948 / 0.7970 QALYs, Renavex 6,960 / 0.7995; ICER 805,949; choose: standard care
```

```r
# Day 62.3: draw the two-option tree (one branch of each chance node expanded) as a figure.
source("r/dm.R")
suppressPackageStartupMessages(library(ggplot2))
t <- read.csv("docs/m6_tree_nodes.csv")
keep <- t$id == "root" | t$parent %in% c("root") | grepl("^o[12]_[a-z]+$", t$id) | grepl("^o[12]_none_", t$id)
t <- t[keep, ]
depth <- sapply(t$id, function(id) lengths(regmatches(id, gregexpr("_", id))) + (id != "root"))
t$x <- depth
t$y <- NA
leaves <- t$id[!t$id %in% t$parent[!is.na(t$parent)]]
t$y[match(leaves, t$id)] <- rev(seq_along(leaves))
for (d in sort(unique(t$x), decreasing = TRUE)) for (id in t$id[t$x == d & is.na(t$y)]) t$y[t$id == id] <- mean(t$y[t$parent %in% id])
edges <- merge(t[!is.na(t$parent), c("id", "parent", "x", "y", "p", "label")], t[, c("id", "x", "y")], by.x = "parent", by.y = "id", suffixes = c("", "_p"))
shape <- c(decision = 15, chance = 16, terminal = 17)
g <- ggplot() + geom_segment(data = edges, aes(x = x_p, y = y_p, xend = x, yend = y), colour = "grey55") +
  geom_point(data = t, aes(x, y, shape = type), size = 4, colour = "#e5484d") + scale_shape_manual(values = shape) +
  geom_text(data = edges, aes(x = (x + x_p) / 2, y = y, label = ifelse(is.na(p), label, sprintf("%s  (p = %.3f)", label, p))), vjust = -0.6, size = 3) +
  labs(shape = NULL, title = "First year of Renavex: decision > hyperkalemia > outcome (one branch expanded)") +
  theme_void(base_size = 12) + theme(legend.position = "bottom") + xlim(0, 3.6)
ggsave("figures/day62_tree.png", g, width = 10, height = 6.5, dpi = 110)
cat("figures/day62_tree.png written\n")
```

![The first-year tree, one branch of each hyperkalemia node expanded](figures/day62_tree.png)

Each path's probability is the product of the conditional probabilities along it. The paths of one option sum to exactly 1, which is the first check on any tree. The expected value is the sum of probability × payoff over the paths. Rolling back gives the same number without listing the paths.

---

## 62.4 Roll it back (35 min)

```r
# Roll back from the leaves: a chance node is worth the probability-weighted value of its children;
# a decision node takes the child with the highest net monetary benefit at willingness to pay k.
# Returns expected cost and QALYs of each node (below it) and the choice at each decision node.
rollback <- function(t, k = 50000) {
  val <- data.frame(id = t$id, cost = NA_real_, qaly = NA_real_, choice = NA_character_)
  ev <- function(id) {
    r <- t[t$id == id, ]; kids <- t$id[!is.na(t$parent) & t$parent == id]
    if (r$type == "terminal") { cst <- r$cost; q <- r$qaly }
    else {
      sub <- t(sapply(kids, ev))
      if (r$type == "chance") { pr <- t$p[match(kids, t$id)]; cst <- r$cost + sum(pr * sub[, 1]); q <- r$qaly + sum(pr * sub[, 2]) }
      else { best <- which.max(k * sub[, 2] - sub[, 1]); cst <- r$cost + sub[best, 1]; q <- r$qaly + sub[best, 2]
             val$choice[val$id == id] <<- t$label[t$id == kids[best]] }
    }
    val$cost[val$id == id] <<- cst; val$qaly[val$id == id] <<- q
    c(cst, q)
  }
  ev(t$id[is.na(t$parent)])
  val
}
```

In its first year, Renavex costs $2,012 more and gains 0.0025 QALYs: $805,949 per QALY. The rollback chooses standard care at $50,000 and at $100,000. Nothing is wrong with the tree. It answers a one-year question, and in one year Renavex's cost is fully counted while its benefit, delayed dialysis, has barely begun.

**Try it (15 min).** How high would Renavex's hyperkalemia risk have to be before its first-year QALY gain disappears?

<details><summary>Solution</summary>

```r
# Day 62 Try it: how high would Renavex's hyperkalemia risk have to be before Renavex's first-year QALY
# gain disappears? One-way analysis on data/tree_inputs.csv's hyperkalemia_renavex.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
ti0 <- read.csv("data/tree_inputs.csv")
gain <- function(h) { ti <- ti0; ti$value[ti$parameter == "hyperkalemia_renavex"] <- h
  r <- rollback(renavex_tree(p, tr, u, k, ti = ti)); r$qaly[r$id == "o2"] - r$qaly[r$id == "o1"] }
for (h in c(0.02, 0.045, 0.10, 0.20)) cat(sprintf("hyperkalemia on Renavex %.3f: first-year QALY gain %+.5f\n", h, gain(h)))
th <- uniroot(gain, c(0.02, 1))$root
cat(sprintf("gain is zero at %.3f a year (%.0f times the course value)\n", th, th / 0.045))
```

```text
hyperkalemia on Renavex 0.020: first-year QALY gain +0.00272
hyperkalemia on Renavex 0.045: first-year QALY gain +0.00250
hyperkalemia on Renavex 0.100: first-year QALY gain +0.00202
hyperkalemia on Renavex 0.200: first-year QALY gain +0.00114
gain is zero at 0.330 a year (7 times the course value)
```

The risk would have to be 33% a year, seven times the course value. Hyperkalemia matters for safety and monitoring, but it is not what decides cost-effectiveness here. A one-way analysis with a threshold is the quickest way to show a committee that a worrying input does not change the answer.

</details>

---

## 62.5 Four options and the frontier (30 min)

A decision node can have any number of branches. Add a generic SGLT2 inhibitor alone and the combination, then apply Day 44's frontier to the four expected values.

```r
# Day 62.5: a decision node with four options, rolled back, then the efficiency frontier of the four
# expected values (Day 44). SGLT2 inhibitor (generic): KF hazard x 0.85, death x 0.92, $450 a year,
# no extra hyperkalemia (course values, data/comparator_inputs.csv).
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
ti <- read.csv("data/tree_inputs.csv"); ti <- setNames(as.numeric(ti$value), ti$parameter)
opts <- data.frame(option = c("standard care", "SGLT2 inhibitor (generic)", "Renavex", "Renavex + SGLT2 inhibitor (generic)"),
                   rx = c(0, 0, 1, 1), kf_mult = c(1, 0.85, 1, 0.85), death_mult = c(1, 0.92, 1, 0.92), drug = c(0, 450, 2400, 2850),
                   hyperk = c(ti[["hyperkalemia_standard"]], ti[["hyperkalemia_standard"]], ti[["hyperkalemia_renavex"]], ti[["hyperkalemia_renavex"]]))
t <- renavex_tree(p, tr, u, k, options = opts)
tree_check(t)
r <- rollback(t, 50000)
e <- data.frame(option = opts$option, cost = r$cost[match(paste0("o", 1:4), r$id)], qaly = r$qaly[match(paste0("o", 1:4), r$id)])
f <- frontier(e)
print(transform(f, cost = round(cost), qaly = round(qaly, 4), icer = round(icer)), row.names = FALSE)
cat(sprintf("\nrollback at $50,000 chooses: %s\n", r$choice[r$id == "root"]))
write.csv(e, "docs/m6_tree_four_options.csv", row.names = FALSE)
```

```text
                              option cost   qaly               status   icer
                       standard care 4948 0.7970             frontier     NA
           SGLT2 inhibitor (generic) 5185 0.7986             frontier 151623
                             Renavex 6960 0.7995 extendedly dominated     NA
 Renavex + SGLT2 inhibitor (generic) 7252 0.8008             frontier 933829

rollback at $50,000 chooses: standard care
```

The frontier has the same shape as the lifetime model's (Day 44). The generic SGLT2 inhibitor is next after standard care, Renavex alone is extendedly dominated, and the combination comes last. Only the scale is wrong: $151,623 and $933,829 per QALY in one year, against $733 and $10,713 over a lifetime. The structure of the comparison carries over; the time horizon decides the answer.

---

## 62.6 Joint is not conditional (20 min)

**Bug of the day.** The outcome probabilities after "hyperkalemia: outpatient" are entered as joint probabilities, P(hyperkalemia and outcome), instead of conditional ones.

```r
# Day 62.6 bug: the outcome probabilities on the branches after "hyperkalemia: outpatient" are entered as
# joint probabilities (P(hyperkalemia and outcome)) instead of conditional ones, so they are multiplied by
# the hyperkalemia probability twice.
source("r/dm.R")
t <- read.csv("docs/m6_tree_nodes.csv")
bad <- t
hk <- bad$p[bad$id == "o2_outpatient"]
bad$p[bad$parent %in% "o2_outpatient"] <- bad$p[bad$parent %in% "o2_outpatient"] * hk
pw <- pathways(bad, "o2")
cat(sprintf("Renavex paths' probabilities now sum to %.4f\n", sum(pw$p)))
cat(sprintf("expected QALYs computed as sum(p x QALYs): %.4f (correct: %.4f)\n", sum(pw$p * pw$qaly), sum(pathways(t, "o2")$p * pathways(t, "o2")$qaly)))
r <- tryCatch(tree_check(bad), error = function(e) conditionMessage(e))
cat("tree_check():", r, "\n")
```

```text
Renavex paths' probabilities now sum to 0.9674
expected QALYs computed as sum(p x QALYs): 0.7736 (correct: 0.7995)
tree_check(): probabilities do not sum to 1 at hyperkalemia: outpatient: children sum to 0.033750 
```

The hyperkalemia probability is multiplied in twice, the paths no longer sum to 1, and the expected QALYs drop by 0.026. That is ten times Renavex's first-year gain. `tree_check()` catches it at once. Every chance node's branches must be conditional on reaching that node, and a tree should never be rolled back without checking that they sum to 1.

---

## 62.7 Truth check (25 min)

```r
# Day 62 truth check: the tree's first-year probabilities and expected values with the generator's true
# hazards and utilities, and the trial's observed one-year Kaplan-Meier risks.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v); ti <- true_inputs(tr)
for (rx in 0:1) {
  X <- tr; X$rx <- rx
  e <- first_year_risks(p, X); tt <- first_year_risks(ti$p, X)
  s <- tr$rx == rx
  km_kf <- 1 - summary(survfit(Surv(t_kf, kf) ~ 1, data = tr[s, ]), times = 1)$surv
  cat(sprintf("%-14s KF in year 1: model %.4f, truth %.4f, trial KM %.4f;  death before KF: model %.4f, truth %.4f\n",
              c("standard care", "Renavex")[rx + 1], e[["kf"]], tt[["kf"]], km_kf, e[["death"]], tt[["death"]]))
}
re <- rollback(renavex_tree(p, tr, u, k)); rt <- rollback(renavex_tree(ti$p, tr, ti$u, ti$k))
cat(sprintf("\nfirst-year increments, model: %s and %+.5f QALYs; truth: %s and %+.5f QALYs\n",
            dollars(re$cost[re$id == "o2"] - re$cost[re$id == "o1"]), re$qaly[re$id == "o2"] - re$qaly[re$id == "o1"],
            dollars(rt$cost[rt$id == "o2"] - rt$cost[rt$id == "o1"]), rt$qaly[rt$id == "o2"] - rt$qaly[rt$id == "o1"]))
```

```text
standard care  KF in year 1: model 0.0454, truth 0.0429, trial KM 0.0486;  death before KF: model 0.0275, truth 0.0262
Renavex        KF in year 1: model 0.0331, truth 0.0302, trial KM 0.0313;  death before KF: model 0.0241, truth 0.0234

first-year increments, model: 2,012 and +0.00250 QALYs; truth: 1,996 and +0.00265 QALYs
```

The model's first-year risks are within 0.003 of the truth and of the trial's own Kaplan–Meier estimates. The first-year increments match the truth's ($2,012 against $1,996; 0.0025 against 0.0027 QALYs). Over one year, there is little room for extrapolation error.

---

## 62.8 Mini-project: the tree report (45 min)

```r
# Day 62.7 mini-project: the first-year tree as a short report (docs/m6_tree.md): structure, inputs with
# sources, expected values, and what a one-year tree can and cannot tell the decision maker.
source("r/econ.R")
t <- read.csv("docs/m6_tree_nodes.csv"); r <- read.csv("docs/m6_tree_rollback.csv"); f4 <- read.csv("docs/m6_tree_four_options.csv")
ti <- read.csv("data/tree_inputs.csv")
d <- function(x) trimws(dollars(x))
md <- c("# The first year of Renavex as a decision tree (course exercise)", "",
        "Structure: decision (4 options) > hyperkalemia (none, outpatient, hospital) > outcome in the year (alive without kidney failure, kidney failure, death). Events happen at mid-year on average; one year, so no discounting.", "",
        "| Input | Value | Source |", "|---|---|---|",
        sprintf("| %s | %s | %s |", ti$parameter, ti$value, ti$source),
        sprintf("| Kidney failure in the year, standard / Renavex | %.4f / %.4f | Day 42 model, standardized over the trial |",
                sum(t$p[t$parent %in% c("o1_none") & t$label == "kidney failure"]), sum(t$p[t$parent %in% c("o2_none") & t$label == "kidney failure"])),
        sprintf("| Death before kidney failure in the year, standard / Renavex | %.4f / %.4f | Day 42 model |",
                sum(t$p[t$parent %in% c("o1_none") & t$label == "death"]), sum(t$p[t$parent %in% c("o2_none") & t$label == "death"])), "",
        "| Option | Expected cost | Expected QALYs |", "|---|---|---|",
        sprintf("| %s | %s | %.4f |", f4$option, d(f4$cost), f4$qaly), "",
        sprintf("Rolled back at $50,000 per QALY, the tree chooses %s. Renavex's first-year ICER against standard care is %s per QALY.",
                r$choice[r$id == "root"], d((r$cost[r$id == "o2"] - r$cost[r$id == "o1"]) / (r$qaly[r$id == "o2"] - r$qaly[r$id == "o1"]))), "",
        "A one-year tree shows the year's costs and harms clearly, including hyperkalemia, but it cannot show what Renavex is for: dialysis delayed by years. The decision needs the lifetime state-transition model (Days 64-66); the tree's hyperkalemia branch becomes an input to its first cycle.")
writeLines(md, "docs/m6_tree.md")
cat(md, sep = "\n")
```

```markdown
# The first year of Renavex as a decision tree (course exercise)

Structure: decision (4 options) > hyperkalemia (none, outpatient, hospital) > outcome in the year (alive without kidney failure, kidney failure, death). Events happen at mid-year on average; one year, so no discounting.

| Input | Value | Source |
|---|---|---|
| hyperkalemia_standard | 0.02 | course value: share with hyperkalemia (K > 6.0) in a year on standard care |
| hyperkalemia_renavex | 0.045 | course value: on Renavex |
| hyperkalemia_hospital_share | 0.25 | course value: share of hyperkalemia episodes needing a hospital stay |
| cost_hyperkalemia_outpatient | 450 | course value: ED visit, repeat labs, potassium binder |
| cost_hyperkalemia_hospital | 6200 | course value: one stay (RIW about 0.9 x cost of a standard stay) |
| qaly_loss_hyperkalemia_outpatient | 0.005 | course value |
| qaly_loss_hyperkalemia_hospital | 0.02 | course value |
| stop_renavex_after_hyperkalemia | 0.5 | course value: share who stop Renavex for the rest of the year |
| Kidney failure in the year, standard / Renavex | 0.0454 / 0.0331 | Day 42 model, standardized over the trial |
| Death before kidney failure in the year, standard / Renavex | 0.0275 / 0.0241 | Day 42 model |

| Option | Expected cost | Expected QALYs |
|---|---|---|
| standard care | 4,948 | 0.7970 |
| SGLT2 inhibitor (generic) | 5,185 | 0.7986 |
| Renavex | 6,960 | 0.7995 |
| Renavex + SGLT2 inhibitor (generic) | 7,252 | 0.8008 |

Rolled back at $50,000 per QALY, the tree chooses standard care. Renavex's first-year ICER against standard care is 805,949 per QALY.

A one-year tree shows the year's costs and harms clearly, including hyperkalemia, but it cannot show what Renavex is for: dialysis delayed by years. The decision needs the lifetime state-transition model (Days 64-66); the tree's hyperkalemia branch becomes an input to its first cycle.
```

> **Why it matters at work:** decision trees are the workhorse for diagnostics, vaccines, acute treatments and the first cycle of many larger models. Hospital HTA units and provincial programs use them for quick evaluations. Building a tree as data, so it can be checked, rolled back and drawn by code, is what separates a model that can be audited from a spreadsheet nobody can follow.
>
> **Where you'll meet this:** hospital-based HTA units (for example at the McGill University Health Centre); Ontario Health's evaluations of devices and tests; textbook chapters on decision analysis (Hunink and colleagues, *Decision Making in Health and Medicine*)

---

## 62.9 Check it in Python (10 min)

```python
"""Day 62: roll the tree back in Python from docs/m6_tree_nodes.csv and compare with R."""

import pandas as pd

t = pd.read_csv("docs/m6_tree_nodes.csv")
kids = t.groupby("parent").id.apply(list).to_dict()
node = t.set_index("id")


def ev(i):
    r = node.loc[i]
    if r.type == "terminal":
        return r.cost, r.qaly
    vals = [(node.loc[c].p, *ev(c)) for c in kids[i]]
    return r.cost + sum(p * c for p, c, _ in vals), r.qaly + sum(p * q for p, _, q in vals)


r = pd.read_csv("docs/m6_tree_rollback.csv").set_index("id")
for o in ("o1", "o2"):
    c, q = ev(o)
    print(f"{node.loc[o].label:<14} cost {c:,.2f} (R {r.loc[o].cost:,.2f})  QALYs {q:.5f} (R {r.loc[o].qaly:.5f})")
```

```text
standard care  cost 4,947.98 (R 4,947.98)  QALYs 0.79701 (R 0.79701)
Renavex        cost 6,959.83 (R 6,959.83)  QALYs 0.79951 (R 0.79951)
```

### 62.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 62: the first year of Renavex as a decision tree - build, check, roll back, frontier"
```

### Day 62 checklist

- [ ] I build a tree as a table of nodes with conditional probabilities and incremental payoffs
- [ ] I check that every chance node's branches sum to 1 before rolling back
- [ ] I roll a tree back and list its paths, and the two give the same expected values
- [ ] I apply the efficiency frontier to a decision node with several options
- [ ] I can explain why a one-year tree cannot decide a drug whose benefit comes years later

## Bloc français (30 min)

**Thème : l'arbre de décision.**

> L'arbre de décision comprend un nœud de décision, des nœuds de chance et des nœuds terminaux. Les probabilités des branches d'un nœud de chance sont conditionnelles et leur somme doit être égale à 1. On calcule la valeur espérée en remontant l'arbre, des feuilles vers la racine.

| Français | English |
|---|---|
| le nœud de décision | the decision node |
| le nœud de chance (aléatoire) | the chance node |
| le nœud terminal | the terminal node |
| la branche | the branch |
| la probabilité conditionnelle | the conditional probability |
| la probabilité conjointe | the joint probability |
| la valeur espérée | the expected value |
| remonter l'arbre (le calcul à rebours) | rolling back |
| le chemin | the path |
| l'hyperkaliémie | hyperkalemia |
| l'analyse de seuil | threshold analysis |
| la frontière d'efficience | the efficiency frontier |

**Exercices**

1. Translate: "The branches of a chance node must sum to 1."
2. Translate: « Sur un an, Renavex coûte 2 012 $ de plus et procure 0,0025 AVAQ. »
3. In three French sentences, explain why the one-year tree chooses standard care.

<details><summary>Réponses</summary>

1. *La somme des probabilités des branches d'un nœud de chance doit être égale à 1.*
2. "Over one year, Renavex costs $2,012 more and provides 0.0025 QALYs."
3. Example: *Sur un an, le coût de Renavex est entièrement compté. Son bénéfice principal, retarder la dialyse, apparaît surtout après plusieurs années. L'arbre répond donc à une question d'un an, pas à la question de remboursement.*

</details>

---

# DAY 63 — Decision Trees II: Screening and Diagnostic Tests

Screening and testing are where decision trees are at home. A test leads to a result, the result leads to an action, and the consequences depend on whether the result was right. Today you estimate how well a urine albumin-to-creatinine ratio (UACR) detects severely increased albuminuria (A3) in people with diabetes and CKD, from a validation substudy with a reference standard. You then evaluate three strategies with a tree, choose the positivity threshold by net benefit, and see how prevalence changes the answer.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 63.1 Sensitivity, specificity, prevalence |
| 0:25 – 1:05 | 63.2 Accuracy from a validation substudy |
| 1:05 – 1:20 | Break |
| 1:20 – 2:00 | 63.3 The screening tree |
| 2:00 – 2:30 | 63.4 Strategies on the frontier |
| 2:30 – 2:45 | Break |
| 2:45 – 3:15 | 63.5 Choosing the threshold |
| 3:15 – 3:35 | 63.6 Forgetting the base rate |
| 3:35 – 3:55 | 63.7 Truth check |
| 3:55 – 4:40 | 63.8 Mini-project: the screening evaluation |
| 4:40 – 4:50 | 63.9 Check it in Python |
| 4:50 – 5:00 | 63.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 63.1 Sensitivity, specificity, prevalence (25 min)

Against a reference standard that says who truly has the condition:

- **Sensitivity:** P(test positive | condition).
- **Specificity:** P(test negative | no condition).
- **Prevalence:** P(condition) in the population tested.

What a clinician acts on is the result, and what a result means depends on all three, through Bayes' theorem:

$$\text{PPV} = \frac{\text{sens} \times \text{prev}}{\text{sens} \times \text{prev} + (1 - \text{spec})(1 - \text{prev})}$$

The same test has a high positive predictive value (PPV) in a nephrology clinic and a low one in a general population. Sensitivity and specificity belong to the test; predictive values belong to the test *in a population*.

---

## 63.2 Accuracy from a validation substudy (40 min)

The substudy (`data/uacr_validation_substudy.csv`) took 600 people at random from the CKD registry. Each had two random urine samples and a reference 24-hour urine albumin measurement. The positivity threshold is 30, the course's albuminuria cut-off. Wilson intervals behave better than the normal approximation near 0 and 1.

```r
# ---------------------------------------------------------------- screening and diagnostic tests (Day 63)
# Sensitivity and specificity of a positive/negative result against a reference standard, with Wilson
# 95% intervals.
wilson <- function(x, n, z = 1.96) {
  p <- x / n; c0 <- (p + z^2 / (2 * n)) / (1 + z^2 / n); h <- z * sqrt(p * (1 - p) / n + z^2 / (4 * n^2)) / (1 + z^2 / n)
  c(est = p, low = c0 - h, high = c0 + h)
}
accuracy <- function(pos, ref) {
  rbind(sensitivity = wilson(sum(pos & ref), sum(ref)), specificity = wilson(sum(!pos & !ref), sum(!ref)))
}
predictive_values <- function(sens, spec, prev) {
  c(ppv = sens * prev / (sens * prev + (1 - spec) * (1 - prev)), npv = spec * (1 - prev) / (spec * (1 - prev) + (1 - sens) * prev))
}
```

```r
# Day 63.2: how good is a urine albumin-to-creatinine ratio (UACR) at finding severely increased albuminuria
# (A3)? The validation substudy (600 people from the CKD registry, data/uacr_validation_substudy.csv) has two
# random UACRs and a reference 24-hour measurement for each person. Positive = UACR of 30 or more.
source("r/dm.R")
s <- read.csv("data/uacr_validation_substudy.csv")
ref <- s$reference_a3 == 1
single <- s$uacr_1 >= 30
confirm <- s$uacr_1 >= 30 & s$uacr_2 >= 30                   # second test only after a first positive
prev <- wilson(sum(ref), nrow(s))
cat(sprintf("prevalence of A3 in the substudy: %.3f (%.3f to %.3f), %d of %d\n\n", prev[["est"]], prev[["low"]], prev[["high"]], sum(ref), nrow(s)))
out <- list()
for (n in c("single UACR", "UACR confirmed by a second")) {
  pos <- if (n == "single UACR") single else confirm
  a <- accuracy(pos, ref); pv <- predictive_values(a["sensitivity", "est"], a["specificity", "est"], prev[["est"]])
  cat(sprintf("%-28s sensitivity %.3f (%.3f to %.3f)  specificity %.3f (%.3f to %.3f)  PPV %.3f  NPV %.3f\n", n,
              a[1, 1], a[1, 2], a[1, 3], a[2, 1], a[2, 2], a[2, 3], pv[["ppv"]], pv[["npv"]]))
  out[[n]] <- data.frame(strategy = n, sensitivity = a[1, 1], sens_low = a[1, 2], sens_high = a[1, 3], specificity = a[2, 1],
                         spec_low = a[2, 2], spec_high = a[2, 3], ppv = pv[["ppv"]], npv = pv[["npv"]],
                         tests_per_person = if (n == "single UACR") 1 else 1 + mean(single))
}
acc <- do.call(rbind, out); rownames(acc) <- NULL
write.csv(rbind(acc, data.frame(strategy = "prevalence", sensitivity = prev[["est"]], sens_low = prev[["low"]], sens_high = prev[["high"]],
                                specificity = NA, spec_low = NA, spec_high = NA, ppv = NA, npv = NA, tests_per_person = NA)),
          "docs/m6_test_accuracy.csv", row.names = FALSE)
cat(sprintf("\n2 x 2 table, single UACR:\n"))
print(table(test = ifelse(single, "positive", "negative"), reference = ifelse(ref, "A3", "not A3")))
```

```text
prevalence of A3 in the substudy: 0.190 (0.161 to 0.223), 114 of 600

single UACR                  sensitivity 0.912 (0.846 to 0.952)  specificity 0.949 (0.925 to 0.965)  PPV 0.806  NPV 0.979
UACR confirmed by a second   sensitivity 0.763 (0.677 to 0.832)  specificity 0.992 (0.979 to 0.997)  PPV 0.956  NPV 0.947

2 x 2 table, single UACR:
          reference
test        A3 not A3
  negative  10    461
  positive 104     25
```

A single UACR finds 91% of people with A3 and wrongly flags 5% of the rest. Because A3 is common here (19%), four positives in five are true (PPV 0.81). Requiring a second positive sample removes almost all false positives (specificity 0.99, PPV 0.96), but it misses a quarter of true cases (sensitivity 0.76).

---

## 63.3 The screening tree (40 min)

Each strategy is a tree: condition (A3 or not) > test result > action, with four kinds of path. True positives are treated earlier, which gains QALYs at a cost. False positives get unneeded follow-up and worry. False negatives and true negatives carry on as without screening. Every positive costs a follow-up visit, and every test costs $12. Payoffs are course values (`data/screening_inputs.csv`), expressed relative to no screening.

```r
# Expected costs and QALYs per person screened, relative to no screening, for a test strategy with
# sensitivity `sens` and specificity `spec`, in a population with prevalence `prev`. `tests_per_person` is
# the average number of tests (a confirming test is done only after a first positive).
screening_ev <- function(prev, sens, spec, si = NULL, tests_per_person = 1) {
  if (is.null(si)) { si <- read.csv("data/screening_inputs.csv"); si <- setNames(as.numeric(si$value), si$parameter) }
  tp <- prev * sens; fp <- (1 - prev) * (1 - spec); fn <- prev * (1 - sens)
  c(tp = tp, fp = fp, fn = fn,
    cost = si[["cost_uacr_test"]] * tests_per_person + (tp + fp) * si[["cost_positive_follow_up"]] + tp * si[["cost_true_positive"]] + fp * si[["cost_false_positive"]],
    qaly = tp * si[["qaly_gain_true_positive"]] - fp * si[["qaly_loss_false_positive"]])
}
```

```r
# Day 63.3-63.4: the screening decision as a tree, per person and per 100,000 screened: no screening, a
# single UACR, or a UACR confirmed by a second. Each person is A3 or not (prevalence), tests positive or not
# (sensitivity, specificity), and the four results lead to different costs and QALYs (data/screening_inputs.csv).
source("r/dm.R")
acc <- read.csv("docs/m6_test_accuracy.csv"); prev <- acc$sensitivity[acc$strategy == "prevalence"]
si <- read.csv("data/screening_inputs.csv"); si <- setNames(as.numeric(si$value), si$parameter); N <- si[["screened_population"]]
cat("Payoffs per person (relative to no screening):\n")
cat(sprintf("  true positive: %s and +%.3f QALYs; false positive: %s and -%.3f QALYs; every positive: %s follow-up; each test: %s\n\n",
            dollars(si[["cost_true_positive"]]), si[["qaly_gain_true_positive"]], dollars(si[["cost_false_positive"]]), si[["qaly_loss_false_positive"]],
            dollars(si[["cost_positive_follow_up"]]), dollars(si[["cost_uacr_test"]])))
res <- rbind(data.frame(strategy = "no screening", tp = 0, fp = 0, fn = prev, cost = 0, qaly = 0),
             do.call(rbind, lapply(1:2, function(i) data.frame(strategy = acc$strategy[i],
               t(screening_ev(prev, acc$sensitivity[i], acc$specificity[i], si, acc$tests_per_person[i]))))))
res$nmb_50k <- 50000 * res$qaly - res$cost
write.csv(res, "docs/m6_screening.csv", row.names = FALSE)
cat(sprintf("%-28s%10s%10s%10s%14s%10s%14s\n", "per 100,000 screened", "TP", "FP", "FN", "cost", "QALYs", "NMB @ $50k"))
for (i in seq_len(nrow(res))) cat(sprintf("%-28s%10s%10s%10s%14s%10.0f%14s\n", res$strategy[i], dollars(N * res$tp[i]), dollars(N * res$fp[i]),
                                          dollars(N * res$fn[i]), dollars(N * res$cost[i]), N * res$qaly[i], dollars(N * res$nmb_50k[i])))
f <- frontier(res[, c("strategy", "qaly", "cost")] |> setNames(c("option", "qaly", "cost")))
cat("\n"); print(transform(f, cost = round(N * cost), qaly = round(N * qaly), icer = round(icer)), row.names = FALSE)
```

```text
Payoffs per person (relative to no screening):
  true positive: 2,600 and +0.100 QALYs; false positive: 380 and -0.002 QALYs; every positive: 140 follow-up; each test: 12

per 100,000 screened                TP        FP        FN          cost     QALYs    NMB @ $50k
no screening                         0         0    19,000             0         0             0
single UACR                     17,333     4,167     1,667    50,860,000      1725    35,390,000
UACR confirmed by a second      14,500       667     4,500    41,534,667      1449    30,898,667

                     option qaly     cost   status  icer
               no screening    0        0 frontier    NA
 UACR confirmed by a second 1449 41534667 frontier 28671
                single UACR 1725 50860000 frontier 33747
```

---

## 63.4 Strategies on the frontier (30 min)

Per 100,000 people screened, the single UACR finds 17,333 of the 19,000 with A3, and the confirmed strategy 14,500. Both are on the frontier:

- **Confirmation first** costs $28,671 per QALY against no screening. It is the cheaper strategy with the fewest false positives (667 against 4,167).
- **A single UACR** costs $33,747 per QALY more than confirmation first. It finds 2,833 more cases.

At $50,000 per QALY the single UACR has the highest net benefit: $35.4 million per 100,000 screened.

This is the usual shape of a screening frontier: more sensitive strategies cost more for each extra case found. The incremental ICER between strategies is what decides, not each strategy's ICER against doing nothing.

**Try it (15 min).** The same tests in populations with 2%, 5%, 19% and 40% prevalence. Which strategy is best at $50,000?

<details><summary>Solution</summary>

```r
# Day 63 Try it: the same tests in populations with different prevalence of A3 (e.g. a primary care diabetes
# population vs a nephrology clinic). Which strategy has the highest net benefit at $50,000 per QALY?
source("r/dm.R")
acc <- read.csv("docs/m6_test_accuracy.csv")
for (prev in c(0.02, 0.05, 0.19, 0.40)) {
  e <- lapply(1:2, function(i) screening_ev(prev, acc$sensitivity[i], acc$specificity[i], tests_per_person = 1 + (i == 2) * ((1 - acc$specificity[1]) * (1 - prev) + acc$sensitivity[1] * prev)))
  nmb <- c(`no screening` = 0, `single UACR` = 50000 * e[[1]][["qaly"]] - e[[1]][["cost"]], `confirmed UACR` = 50000 * e[[2]][["qaly"]] - e[[2]][["cost"]])
  ppv <- predictive_values(acc$sensitivity[1], acc$specificity[1], prev)[["ppv"]]
  cat(sprintf("prevalence %.2f: PPV of a single UACR %.2f; NMB per person: single %s, confirmed %s; best: %s\n", prev, ppv,
              dollars(nmb[2]), dollars(nmb[3]), names(nmb)[which.max(nmb)]))
}
```

```text
prevalence 0.02: PPV of a single UACR 0.27; NMB per person: single -2, confirmed 17; best: confirmed UACR
prevalence 0.05: PPV of a single UACR 0.48; NMB per person: single 61, confirmed 68; best: confirmed UACR
prevalence 0.19: PPV of a single UACR 0.81; NMB per person: single 354, confirmed 309; best: single UACR
prevalence 0.40: PPV of a single UACR 0.92; NMB per person: single 794, confirmed 670; best: single UACR
```

At low prevalence, most positives are false (PPV 0.27 at 2%), so confirmation first wins. At 2% the single test even has negative net benefit. At 19% and above, the single test wins. The best screening strategy is a property of the test *and* the population: a policy for a nephrology clinic is not a policy for primary care.

</details>

---

## 63.5 Choosing the threshold (30 min)

The cut-off of 30 is itself a choice. Sweep it, draw the ROC curve, and pick the threshold that maximizes net benefit.

```r
# Day 63.5: the positivity threshold is a choice. Sweep it, draw the ROC curve, and pick the threshold that
# maximizes net benefit at $50,000 per QALY rather than the one that maximizes sensitivity + specificity.
source("r/dm.R")
suppressPackageStartupMessages(library(ggplot2))
s <- read.csv("data/uacr_validation_substudy.csv"); ref <- s$reference_a3 == 1
prev <- mean(ref)
cuts <- sort(unique(round(exp(seq(log(5), log(200), length.out = 60)))))
r <- do.call(rbind, lapply(cuts, function(cc) {
  a <- accuracy(s$uacr_1 >= cc, ref); e <- screening_ev(prev, a[1, 1], a[2, 1])
  data.frame(threshold = cc, sensitivity = a[1, 1], specificity = a[2, 1], youden = a[1, 1] + a[2, 1] - 1, nmb_50k = 50000 * e[["qaly"]] - e[["cost"]])
}))
best <- r[which.max(r$nmb_50k), ]; yb <- r[which.max(r$youden), ]
auc <- mean(outer(s$uacr_1[ref], s$uacr_1[!ref], ">") + 0.5 * outer(s$uacr_1[ref], s$uacr_1[!ref], "=="))
cat(sprintf("area under the ROC curve: %.3f\n", auc))
cat(sprintf("threshold maximizing sensitivity + specificity (Youden): %d (sens %.3f, spec %.3f)\n", yb$threshold, yb$sensitivity, yb$specificity))
cat(sprintf("threshold maximizing net benefit at $50,000: %d (sens %.3f, spec %.3f), NMB %s per person\n", best$threshold, best$sensitivity,
            best$specificity, dollars(best$nmb_50k)))
cat(sprintf("at the usual threshold 30: NMB %s per person\n", dollars(r$nmb_50k[which.min(abs(r$threshold - 30))])))
for (kk in c(20000, 100000)) {
  nmb <- sapply(cuts, function(cc) { a <- accuracy(s$uacr_1 >= cc, ref); e <- screening_ev(prev, a[1, 1], a[2, 1]); kk * e[["qaly"]] - e[["cost"]] })
  cat(sprintf("threshold maximizing net benefit at %s: %d\n", dollars(kk), cuts[which.max(nmb)]))
}
write.csv(r, "docs/m6_threshold.csv", row.names = FALSE)
g <- ggplot(r, aes(1 - specificity, sensitivity)) + geom_step(direction = "vh", colour = "#e5484d", linewidth = 1) +
  geom_abline(linetype = "dotted", colour = "grey60") +
  geom_point(data = rbind(transform(best, which = "best net benefit"), transform(yb, which = "Youden")), aes(colour = which), size = 3.5) +
  scale_colour_manual(values = c("best net benefit" = "#f5a524", Youden = "#4f9cf9")) + coord_equal() +
  labs(x = "1 - specificity", y = "sensitivity", colour = NULL, title = sprintf("Single UACR against the reference (AUC %.3f)", auc)) +
  theme_minimal(base_size = 12) + theme(legend.position = "bottom")
ggsave("figures/day63_roc.png", g, width = 6.5, height = 6.5, dpi = 110)
```

```text
area under the ROC curve: 0.978
threshold maximizing sensitivity + specificity (Youden): 31 (sens 0.904, spec 0.957)
threshold maximizing net benefit at $50,000: 31 (sens 0.904, spec 0.957), NMB 354 per person
at the usual threshold 30: NMB 345 per person
threshold maximizing net benefit at 20,000: 188
threshold maximizing net benefit at 100,000: 21
```

![ROC curve of a single UACR, with the Youden and net-benefit thresholds](figures/day63_roc.png)

The UACR separates A3 very well here (area under the curve 0.978). At $50,000 per QALY, the net-benefit threshold (31) coincides with the one that maximizes sensitivity + specificity (Youden's index). That is a coincidence of these payoffs, not a rule:

- **At $100,000** the best threshold falls to 21, because missing a case costs more.
- **At $20,000** it rises to 188. That flags almost no one, which is the tree's way of saying that screening does not pay at that price of a QALY.

Youden's index weights a missed case and a false alarm equally. Net benefit weights them by their consequences.

---

## 63.6 Forgetting the base rate (20 min)

**Bug of the day.** The analyst computes true positives as sensitivity × people screened.

```r
# Day 63.6 bug: the number of true positives is computed as sensitivity x people screened, forgetting that
# only the 19% with A3 can be true positives (and false positives as (1 - specificity) x everyone).
source("r/dm.R")
acc <- read.csv("docs/m6_test_accuracy.csv"); prev <- acc$sensitivity[acc$strategy == "prevalence"]
si <- read.csv("data/screening_inputs.csv"); si <- setNames(as.numeric(si$value), si$parameter); N <- si[["screened_population"]]
se <- acc$sensitivity[1]; sp <- acc$specificity[1]
cat(sprintf("true positives per 100,000: correct %s (prevalence x sensitivity); buggy %s (sensitivity only)\n", dollars(N * prev * se), dollars(N * se)))
ok <- screening_ev(prev, se, sp, si); bad <- screening_ev(1, se, sp, si)
bad[["fp"]] <- 1 - sp
cat(sprintf("QALYs gained per 100,000: correct %.0f, buggy %.0f; ICER vs no screening: correct %s, buggy %s\n", N * ok[["qaly"]],
            N * (bad[["tp"]] * si[["qaly_gain_true_positive"]] - bad[["fp"]] * si[["qaly_loss_false_positive"]]), dollars(ok[["cost"]] / ok[["qaly"]]),
            dollars((si[["cost_uacr_test"]] + (bad[["tp"]] + bad[["fp"]]) * si[["cost_positive_follow_up"]] + bad[["tp"]] * si[["cost_true_positive"]] + bad[["fp"]] * si[["cost_false_positive"]]) /
                    (bad[["tp"]] * si[["qaly_gain_true_positive"]] - bad[["fp"]] * si[["qaly_loss_false_positive"]]))))
```

```text
true positives per 100,000: correct 17,333 (prevalence x sensitivity); buggy 91,228 (sensitivity only)
QALYs gained per 100,000: correct 1725, buggy 9113; ICER vs no screening: correct 29,484, buggy 27,856
```

The bug finds 91,228 "true positives" in 100,000 people of whom only 19,000 have A3, and claims 9,113 QALYs instead of 1,725. Here the ICER barely moves, because costs and QALYs scale together. That is exactly why the error survives a quick look at the ICER while the budget and the case counts are five times too large. Always compute the 2 × 2 table of expected counts (TP, FP, FN, TN) and check that it adds up to the population.

---

## 63.7 Truth check (20 min)

The generator draws UACR from a known distribution, so the true sensitivity and specificity at any threshold are known exactly.

```r
# Day 63 truth check: the generator draws UACR as lognormal(log 60, 0.6) with A3 and lognormal(log 12, 0.6)
# without, independently for each sample. So the true sensitivity and specificity at threshold c are known
# exactly, and the true prevalence is the CKD registry's share with A3 (data/truth/rwe_truth.csv).
source("r/dm.R")
acc <- read.csv("docs/m6_test_accuracy.csv")
se <- 1 - pnorm((log(30) - log(60)) / 0.6); sp <- pnorm((log(30) - log(12)) / 0.6)
prev <- mean(read.csv("data/truth/rwe_truth.csv")$uacr_a3)
cat(sprintf("%-30s%12s%12s\n", "", "substudy", "truth"))
cat(sprintf("%-30s%12.3f%12.3f\n", "prevalence of A3", acc$sensitivity[3], prev))
cat(sprintf("%-30s%12.3f%12.3f\n", "sensitivity, single", acc$sensitivity[1], se))
cat(sprintf("%-30s%12.3f%12.3f\n", "specificity, single", acc$specificity[1], sp))
cat(sprintf("%-30s%12.3f%12.3f\n", "sensitivity, confirmed", acc$sensitivity[2], se^2))
cat(sprintf("%-30s%12.3f%12.3f\n", "specificity, confirmed", acc$specificity[2], 1 - (1 - sp)^2))
cov <- acc$sens_low[1] <= se & se <= acc$sens_high[1] & acc$spec_low[1] <= sp & sp <= acc$spec_high[1]
cat(sprintf("\nsingle-test intervals cover the truth: %s\n", cov))
e <- screening_ev(prev, se, sp); r <- read.csv("docs/m6_screening.csv")
cat(sprintf("single UACR, net benefit at $50,000 per person: substudy %s, truth %s\n", dollars(r$nmb_50k[2]), dollars(50000 * e[["qaly"]] - e[["cost"]])))
```

```text
                                  substudy       truth
prevalence of A3                     0.190       0.224
sensitivity, single                  0.912       0.876
specificity, single                  0.949       0.937
sensitivity, confirmed               0.763       0.767
specificity, confirmed               0.992       0.996

single-test intervals cover the truth: TRUE
single UACR, net benefit at $50,000 per person: substudy 354, truth 401
```

The substudy's single-test intervals cover the true sensitivity (0.876) and specificity (0.937). The substudy's prevalence (0.190, interval 0.161 to 0.223) just misses the registry's true 0.224: a 95% interval misses one time in twenty, and this is one of them. With the true values, a single UACR's net benefit is $401 per person rather than $354, and the conclusion is unchanged. The confirmed strategy's true sensitivity is exactly the square of the single test's, because the two samples are independent given A3.

---

## 63.8 Mini-project: the screening evaluation (45 min)

```r
# Day 63.7 mini-project: a one-page screening evaluation (docs/m6_screening.md): accuracy from the
# validation substudy, the decision tree's results per 100,000, and the recommendation with its conditions.
source("r/econ.R")
acc <- read.csv("docs/m6_test_accuracy.csv"); res <- read.csv("docs/m6_screening.csv"); th <- read.csv("docs/m6_threshold.csv")
d <- function(x) trimws(dollars(x)); N <- 100000
md <- c("# Screening people with diabetes and CKD for severely increased albuminuria (course exercise)", "",
        sprintf("Validation substudy: 600 people from the CKD registry, two random UACRs and a reference 24-hour measurement each; A3 prevalence %.1f%% (%.1f%% to %.1f%%).",
                100 * acc$sensitivity[3], 100 * acc$sens_low[3], 100 * acc$sens_high[3]), "",
        "| Strategy (positive = UACR 30 or more) | Sensitivity (95% CI) | Specificity (95% CI) | PPV | NPV |", "|---|---|---|---|---|",
        sprintf("| %s | %.3f (%.3f-%.3f) | %.3f (%.3f-%.3f) | %.3f | %.3f |", acc$strategy[1:2], acc$sensitivity[1:2], acc$sens_low[1:2], acc$sens_high[1:2],
                acc$specificity[1:2], acc$spec_low[1:2], acc$spec_high[1:2], acc$ppv[1:2], acc$npv[1:2]), "",
        "| Per 100,000 screened | True positives | False positives | Missed (FN) | Cost | QALYs | Net benefit at $50,000 |", "|---|---|---|---|---|---|---|",
        sprintf("| %s | %s | %s | %s | $%s | %.0f | $%s |", res$strategy, d(N * res$tp), d(N * res$fp), d(N * res$fn), d(N * res$cost), N * res$qaly, d(N * res$nmb_50k)), "",
        sprintf("Recommendation (course exercise): a single UACR, positive at 30, then confirmation in follow-up. It has the highest net benefit at $50,000 per QALY (ICER against confirmation-first %s per QALY). The UACR is an excellent test here (area under the ROC curve near 0.98), so the threshold that maximizes net benefit is close to the usual 30; at $20,000 per QALY screening does not pay, and in low-prevalence populations confirmation-first becomes the better strategy.",
                d((res$cost[2] - res$cost[3]) / (res$qaly[2] - res$qaly[3]))))
writeLines(md, "docs/m6_screening.md")
cat(md, sep = "\n")
```

```markdown
# Screening people with diabetes and CKD for severely increased albuminuria (course exercise)

Validation substudy: 600 people from the CKD registry, two random UACRs and a reference 24-hour measurement each; A3 prevalence 19.0% (16.1% to 22.3%).

| Strategy (positive = UACR 30 or more) | Sensitivity (95% CI) | Specificity (95% CI) | PPV | NPV |
|---|---|---|---|---|
| single UACR | 0.912 (0.846-0.952) | 0.949 (0.925-0.965) | 0.806 | 0.979 |
| UACR confirmed by a second | 0.763 (0.677-0.832) | 0.992 (0.979-0.997) | 0.956 | 0.947 |

| Per 100,000 screened | True positives | False positives | Missed (FN) | Cost | QALYs | Net benefit at $50,000 |
|---|---|---|---|---|---|---|
| no screening | 0 | 0 | 19,000 | $0 | 0 | $0 |
| single UACR | 17,333 | 4,167 | 1,667 | $50,860,000 | 1725 | $35,390,000 |
| UACR confirmed by a second | 14,500 | 667 | 4,500 | $41,534,667 | 1449 | $30,898,667 |

Recommendation (course exercise): a single UACR, positive at 30, then confirmation in follow-up. It has the highest net benefit at $50,000 per QALY (ICER against confirmation-first 33,747 per QALY). The UACR is an excellent test here (area under the ROC curve near 0.98), so the threshold that maximizes net benefit is close to the usual 30; at $20,000 per QALY screening does not pay, and in low-prevalence populations confirmation-first becomes the better strategy.
```

> **Why it matters at work:** screening programs (cancer, diabetes complications, newborn screening) and diagnostic tests are evaluated with exactly this structure. In Canada, the Canadian Task Force on Preventive Health Care, provincial screening programs, Ontario Health's evaluations of tests, and INESSS's assessments of laboratory tests all need the 2 × 2 table, predictive values in the target population, and the consequences of each result.
>
> **Where you'll meet this:** Ontario Health health technology assessments of tests; INESSS evaluations of laboratory tests; recommendations of the Canadian Task Force on Preventive Health Care

---

## 63.9 Check it in Python (10 min)

```python
"""Day 63: sensitivity, specificity and predictive values from the substudy, in pandas."""

import pandas as pd

s = pd.read_csv("data/uacr_validation_substudy.csv")
ref = s.reference_a3 == 1
for name, pos in (("single UACR", s.uacr_1 >= 30), ("confirmed", (s.uacr_1 >= 30) & (s.uacr_2 >= 30))):
    se, sp, prev = (pos & ref).sum() / ref.sum(), (~pos & ~ref).sum() / (~ref).sum(), ref.mean()
    ppv = se * prev / (se * prev + (1 - sp) * (1 - prev))
    print(f"{name:<12} sensitivity {se:.3f}  specificity {sp:.3f}  PPV {ppv:.3f}")
```

```text
single UACR  sensitivity 0.912  specificity 0.949  PPV 0.806
confirmed    sensitivity 0.763  specificity 0.992  PPV 0.956
```

### 63.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 63: test accuracy from a validation substudy, a screening tree, thresholds and prevalence"
```

### Day 63 checklist

- [ ] I estimate sensitivity and specificity against a reference standard, with Wilson intervals
- [ ] I compute predictive values for the target population's prevalence
- [ ] I evaluate screening strategies with a tree of TP, FP, FN and TN, and compare them on the frontier
- [ ] I choose a positivity threshold by net benefit, and know when it differs from Youden's index
- [ ] I check the 2 × 2 table of expected counts against the population size

## Bloc français (30 min)

**Thème : le dépistage et les tests diagnostiques.**

> Un seul dosage du RAC urinaire détecte 91 % des personnes atteintes d'albuminurie sévère, avec une spécificité de 95 %. Dans une population où la prévalence est de 19 %, la valeur prédictive positive est de 0,81. Le choix de la stratégie dépend du test, mais aussi de la population dépistée.

| Français | English |
|---|---|
| le dépistage | screening |
| la sensibilité | sensitivity |
| la spécificité | specificity |
| la prévalence | prevalence |
| la valeur prédictive positive (VPP) | positive predictive value |
| le vrai positif, le faux positif | true positive, false positive |
| le faux négatif | false negative |
| la norme de référence (l'étalon) | the reference standard |
| le seuil de positivité | the positivity threshold |
| la courbe ROC | the ROC curve |
| le rapport albumine-créatinine (RAC) | the albumin-to-creatinine ratio |
| l'indice de Youden | Youden's index |

**Exercices**

1. Translate: "Predictive values depend on the prevalence in the population tested."
2. Translate: « À faible prévalence, la plupart des résultats positifs sont de faux positifs. »
3. In three French sentences, recommend a screening strategy to a provincial program.

<details><summary>Réponses</summary>

1. *Les valeurs prédictives dépendent de la prévalence dans la population testée.*
2. "At low prevalence, most positive results are false positives."
3. Example: *Chez les personnes diabétiques atteintes d'IRC, où la prévalence de l'albuminurie sévère est d'environ 19 %, un seul dosage du RAC au seuil de 30 offre le meilleur bénéfice net à 50 000 $ par AVAQ. Dans une population à faible prévalence, il faut confirmer un résultat positif par un second dosage avant de traiter. Le seuil devrait être revu si la valeur accordée à une AVAQ change.*

</details>
