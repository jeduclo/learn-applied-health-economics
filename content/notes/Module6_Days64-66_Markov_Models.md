# DAY 64 — Markov Models I: States, Transition Matrices and the Cohort Trace

The cohort state-transition (Markov) model is the most common structure in Canadian drug submissions. Day 61 chose it for Renavex. Over three days you build it from first principles: today a three-state model with constant annual transition probabilities, tomorrow transitions that change over time, and on Day 66 the full model, which must reproduce the lifetime engine of Days 42–49 to the cent. Today's model is deliberately too simple. Its answer is wrong in an instructive way, and the truth check shows exactly where.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 64.1 States, cycles, the Markov property |
| 0:25 – 1:05 | 64.2 Rates from the trial |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 64.3 The transition matrix |
| 1:50 – 2:30 | 64.4 The cohort trace |
| 2:30 – 2:45 | Break |
| 2:45 – 3:15 | 64.5 Life-years, QALYs, costs |
| 3:15 – 3:35 | 64.6 The matrix the wrong way round |
| 3:35 – 3:55 | 64.7 Truth check |
| 3:55 – 4:40 | 64.8 Mini-project: the model specification |
| 4:40 – 4:50 | 64.9 Check it in Python |
| 4:50 – 5:00 | 64.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 64.1 States, cycles, the Markov property (25 min)

A cohort Markov model divides the disease into **health states** that are mutually exclusive and exhaustive: at any time, each member of the cohort is in exactly one. Time moves in **cycles** of fixed length. In each cycle, a fixed share of each state moves to each other state, and those shares are the **transition probabilities**.

The defining assumption is the **Markov property**: where the cohort goes next depends only on the state it is in now, not on how it got there or how long it has been there. Day 66 shows the two standard ways around it: transitions that depend on the model's clock, and tunnel states that remember time in a state.

For Renavex the states are the illness–death model of Day 42:

| State | Meaning | Can move to |
|---|---|---|
| CKD | alive with chronic kidney disease, no kidney failure | CKD, KF, Dead |
| KF | alive after kidney failure (on dialysis) | KF, Dead |
| Dead | absorbing | Dead |

Nobody moves back from KF to CKD. CADTH's reviewers found that error in the finerenone model on Day 50: it let patients recover from eGFR below 15 to normal.

---

## 64.2 Rates from the trial (40 min)

The simplest transition probabilities come from crude event rates: events divided by person-years at risk, in each arm.

```r
# Events and person-years by arm in the trial: crude constant rates per year.
trial_rates <- function(tr) {
  r <- sapply(c(placebo = 0, renavex = 1), function(rx) {
    d <- tr[tr$rx == rx, ]
    py0 <- sum(d$t_kf); py1 <- sum((d$t_end - d$t_kf)[d$kf == 1])
    c(kf = sum(d$kf) / py0, death_ckd = sum(d$died_before_kf) / py0, death_kf = sum(d$died[d$kf == 1]) / py1,
      kf_events = sum(d$kf), py_ckd = py0, py_kf = py1)
  })
  t(r)
}

# One cycle of length dt from constant rates. Two ways out of CKD compete: the chance of leaving is
# 1 - exp(-(r_kf + r_death) dt), shared in proportion to the rates.
constant_matrix <- function(r, dt = 1) {
  s <- c("CKD", "KF", "Dead")
  out <- r[["kf"]] + r[["death_ckd"]]
  leave <- 1 - exp(-out * dt)
  P <- matrix(0, 3, 3, dimnames = list(s, s))
  P["CKD", ] <- c(1 - leave, leave * r[["kf"]] / out, leave * r[["death_ckd"]] / out)
  P["KF", ] <- c(0, exp(-r[["death_kf"]] * dt), 1 - exp(-r[["death_kf"]] * dt))
  P["Dead", "Dead"] <- 1
  markov_check(P)
  P
}
```

```r
# Day 64.2-64.3: a three-state Markov model with constant annual transition probabilities from the trial's
# crude event rates (events / person-years, by arm), one transition matrix per arm.
source("r/dm.R")
tr <- trial_load()
r <- trial_rates(tr)
cat("Trial events and person-years (crude constant rates per year)\n")
cat(sprintf("%-9s%8s%10s%10s%12s%10s\n", "arm", "KF", "py CKD", "py KF", "rate KF", "death CKD"))
for (a in rownames(r)) cat(sprintf("%-9s%8d%10.1f%10.1f%12.4f%10.4f   death after KF %.4f\n", a, r[a, "kf_events"], r[a, "py_ckd"],
                                   r[a, "py_kf"], r[a, "kf"], r[a, "death_ckd"], r[a, "death_kf"]))
P <- lapply(rownames(r), function(a) constant_matrix(r[a, ], dt = 1))
names(P) <- c("standard care", "Renavex")
for (a in names(P)) {
  cat(sprintf("\nAnnual transition matrix, %s (rows = from, columns = to)\n", a))
  print(round(P[[a]], 4))
  cat(sprintf("row sums: %s\n", paste(format(rowSums(P[[a]]), nsmall = 4), collapse = "  ")))
}
out <- do.call(rbind, lapply(names(P), function(a) data.frame(option = a, from = rownames(P[[a]]), P[[a]], check.names = FALSE)))
write.csv(out, "docs/m6_markov_matrices.csv", row.names = FALSE)
write.csv(data.frame(arm = rownames(r), r), "docs/m6_markov_rates.csv", row.names = FALSE)
```

```text
Trial events and person-years (crude constant rates per year)
arm            KF    py CKD     py KF     rate KF death CKD
placebo       152    2918.7     156.2      0.0521    0.0302   death after KF 0.0832
renavex       116    3067.0     109.1      0.0378    0.0261   death after KF 0.1008

Annual transition matrix, standard care (rows = from, columns = to)
        CKD     KF   Dead
CKD  0.9211 0.0500 0.0289
KF   0.0000 0.9202 0.0798
Dead 0.0000 0.0000 1.0000
row sums: 1.0000  1.0000  1.0000

Annual transition matrix, Renavex (rows = from, columns = to)
        CKD     KF   Dead
CKD  0.9381 0.0366 0.0253
KF   0.0000 0.9041 0.0959
Dead 0.0000 0.0000 1.0000
row sums: 1.0000  1.0000  1.0000
```

CKD has two exits that compete. The chance of leaving CKD in a year is 1 − exp(−(r_KF + r_death)), and it is shared between the exits in proportion to their rates. Day 65 explains why they must be converted together.

Notice the last column. After kidney failure, Renavex patients die at 0.1008 per year against 0.0832 on standard care. The Renavex figure comes from 109 person-years and the standard-care figure from 156. Nothing in the trial suggests Renavex harms dialysis patients; this is chance.

---

## 64.3 The transition matrix (30 min)

Each row is the state the cohort comes *from*, and each column the state it goes *to*. Every entry is a probability, so no entry is negative and every row sums to 1. Check both every time.

```r
# ---------------------------------------------------------------- Markov models I: states, matrices, traces (Day 64)
# A transition matrix has one row per state the cohort comes FROM and one column per state it goes TO.
# Every entry is a probability for one cycle, and every row sums to 1.
markov_check <- function(P, tol = 1e-9) {
  if (any(P < -tol)) stop("negative transition probabilities in row(s): ", paste(rownames(P)[apply(P < -tol, 1, any)], collapse = ", "))
  bad <- abs(rowSums(P) - 1) > tol
  if (any(bad)) stop("rows that do not sum to 1: ", paste(rownames(P)[bad], collapse = ", "))
  invisible(TRUE)
}

# The cohort trace: the share of the cohort in each state at the start of each cycle.
# m[t + 1, ] = m[t, ] %*% P, with P one matrix (time-homogeneous) or a list with one matrix per cycle.
markov_trace <- function(P, start, cycles) {
  m <- matrix(0, cycles + 1, length(start), dimnames = list(NULL, names(start)))
  m[1, ] <- start
  for (t in seq_len(cycles)) m[t + 1, ] <- m[t, ] %*% (if (is.list(P)) P[[t]] else P)
  m
}
```

---

## 64.4 The cohort trace (40 min)

Start the cohort in CKD and multiply by the matrix once per cycle: m(t + 1) = m(t) P. The **cohort trace** is the table of state shares, one row per cycle. It is the single most useful output of a Markov model, for checking it and for explaining it.

```r
# Day 64.4-64.5: the cohort trace (35 annual cycles), then life-years, QALYs and costs. Each cycle counts the
# cohort as it stands at the start of the cycle (Day 65 corrects this).
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); u <- state_utilities(v); k <- state_costs(v)
M <- read.csv("docs/m6_markov_matrices.csv", check.names = FALSE)
start <- c(CKD = 1, KF = 0, Dead = 0)
res <- list(); traces <- list()
o <- rwe_options()
for (i in 1:2) {
  P <- as.matrix(M[M$option == o$option[i], c("CKD", "KF", "Dead")]); rownames(P) <- colnames(P)
  m <- markov_trace(P, start, 35)
  stopifnot(all(abs(rowSums(m) - 1) < 1e-12))
  traces[[i]] <- data.frame(option = o$option[i], year = 0:35, m)
  for (rate in c(0, 0.015)) {
    w <- cycle_weights(35, 1, "start", rate)
    ly0 <- sum(w * m[, "CKD"]); ly1 <- sum(w * m[, "KF"])
    res[[length(res) + 1]] <- data.frame(option = o$option[i], rate = rate, ly_no_kf = ly0, ly_kf = ly1, ly = ly0 + ly1,
                                         qaly = u[["no_kf"]] * ly0 + u[["kf"]] * ly1,
                                         cost = (k[["base"]] + o$renavex[i] * k[["renavex"]]) * (ly0 + ly1) + k[["dialysis"]] * ly1)
  }
}
tt <- do.call(rbind, traces)
write.csv(tt, "docs/m6_markov_trace_constant.csv", row.names = FALSE)
cat("Cohort trace (share of the cohort at the start of each year)\n")
cat(sprintf("%6s%10s%8s%8s%8s%10s%8s%8s\n", "year", "std CKD", "KF", "Dead", "", "Ren CKD", "KF", "Dead"))
for (y in c(0, 1, 2, 5, 10, 20, 35)) {
  a <- tt[tt$year == y, ]
  cat(sprintf("%6d%10.3f%8.3f%8.3f%8s%10.3f%8.3f%8.3f\n", y, a$CKD[1], a$KF[1], a$Dead[1], "", a$CKD[2], a$KF[2], a$Dead[2]))
}
s <- do.call(rbind, res)
write.csv(s, "docs/m6_markov_constant.csv", row.names = FALSE)
eng <- evaluate_options(tr, fit_lifetime(tr), o, u, k, rate = 0)
cat("\n")
for (rate in c(0, 0.015)) {
  a <- s[s$rate == rate, ]
  cat(sprintf("discount %.1f%%: life-years %.2f vs %.2f (after KF %.2f vs %.2f); QALYs %.3f vs %.3f; cost $%s vs $%s; ICER $%s per QALY\n",
              100 * rate, a$ly[1], a$ly[2], a$ly_kf[1], a$ly_kf[2], a$qaly[1], a$qaly[2], dollars(a$cost[1]), dollars(a$cost[2]),
              dollars((a$cost[2] - a$cost[1]) / (a$qaly[2] - a$qaly[1]))))
}
cat(sprintf("Day 42 engine (time-varying hazards, covariates), undiscounted: life-years %.2f vs %.2f; QALY gain %.3f; ICER $%s\n",
            eng$ly[1], eng$ly[2], eng$qaly[2] - eng$qaly[1], dollars((eng$cost[2] - eng$cost[1]) / (eng$qaly[2] - eng$qaly[1]))))
```

```text
Cohort trace (share of the cohort at the start of each year)
  year   std CKD      KF    Dead           Ren CKD      KF    Dead
     0     1.000   0.000   0.000             1.000   0.000   0.000
     1     0.921   0.050   0.029             0.938   0.037   0.025
     2     0.848   0.092   0.060             0.880   0.067   0.052
     5     0.663   0.180   0.158             0.726   0.132   0.142
    10     0.439   0.237   0.323             0.528   0.176   0.297
    20     0.193   0.208   0.599             0.279   0.157   0.565
    35     0.056   0.105   0.839             0.107   0.083   0.810

discount 0.0%: life-years 18.13 vs 19.07 (after KF 6.17 vs 4.64); QALYs 13.388 vs 14.491; cost $453,895 vs $398,694; ICER $-50,028 per QALY
discount 1.5%: life-years 15.28 vs 15.99 (after KF 4.84 vs 3.63); QALYs 11.367 vs 12.209; cost $359,647 vs $317,739; ICER $-49,786 per QALY
Day 42 engine (time-varying hazards, covariates), undiscounted: life-years 12.61 vs 13.91; QALY gain 1.129; ICER $10,163
```

```r
# Day 64.4: the cohort trace of the constant-rate model, both arms.
source("r/dm.R")
suppressPackageStartupMessages(library(ggplot2))
tt <- read.csv("docs/m6_markov_trace_constant.csv")
long <- do.call(rbind, lapply(c("CKD", "KF", "Dead"), function(s) data.frame(option = tt$option, year = tt$year, state = s, share = tt[[s]])))
long$state <- factor(long$state, c("CKD", "KF", "Dead"), c("CKD (no kidney failure)", "Kidney failure", "Dead"))
g <- ggplot(long, aes(year, share, colour = state, linetype = option)) + geom_line(linewidth = 0.9) +
  scale_colour_manual(values = c("#4f9cf9", "#f5a524", "#9aa6bf")) +
  labs(x = "Years since start", y = "Share of the cohort", colour = NULL, linetype = NULL,
       title = "Cohort trace, constant annual transition probabilities") + theme_minimal(base_size = 12) +
  theme(legend.position = "bottom", legend.box = "vertical")
ggsave("figures/day64_trace.png", g, width = 9, height = 5.5, dpi = 110)
cat("figures/day64_trace.png written\n")
```

![Cohort trace of the constant-rate model, both arms](figures/day64_trace.png)

---

## 64.5 Life-years, QALYs, costs (30 min)

Each row of the trace, times the cycle length, is time spent in each state. Utilities and annual costs attach to states, so QALYs and costs are weighted sums of the trace.

Two things are wrong with this model's answer:

- **Life expectancy is 18.1 years** on standard care, against the engine's 12.6. Constant rates mean the cohort never ages: a 90-year-old dies at the same rate as a 66-year-old.
- **Renavex is dominant**: cheaper and more effective. Standard care patients spend 6.17 years on dialysis against 4.64 on Renavex, and every dialysis year costs about $63,000. Of those 1.53 fewer dialysis years, 0.64 come from the post-KF death rates of 64.2: with standard care's rate in both arms, Renavex patients would spend 5.28 years on dialysis. Arm-specific crude rates carried a chance difference from 109 person-years into every one of 35 cycles. The engine instead estimates one post-KF hazard ratio from both arms together.

**Try it (15 min).** Start 20% of the cohort on dialysis (a prevalent cohort) instead of everyone in CKD.

<details><summary>Solution</summary>

```r
# Day 64 Try it: a prevalent cohort - 20% already on dialysis at the start - instead of everyone in CKD.
source("r/dm.R")
M <- read.csv("docs/m6_markov_matrices.csv", check.names = FALSE)
tr <- trial_load(); v <- trial_visits(tr); u <- state_utilities(v); k <- state_costs(v)
o <- rwe_options()
for (f in c(0, 0.2)) {
  r <- sapply(1:2, function(i) {
    P <- as.matrix(M[M$option == o$option[i], c("CKD", "KF", "Dead")]); rownames(P) <- colnames(P)
    m <- markov_trace(P, c(CKD = 1 - f, KF = f, Dead = 0), 35)
    w <- cycle_weights(35, 1, "start", 0.015)
    ly0 <- sum(w * m[, "CKD"]); ly1 <- sum(w * m[, "KF"])
    c(ly = ly0 + ly1, qaly = u[["no_kf"]] * ly0 + u[["kf"]] * ly1,
      cost = (k[["base"]] + o$renavex[i] * k[["renavex"]]) * (ly0 + ly1) + k[["dialysis"]] * ly1)
  })
  cat(sprintf("start %3.0f%% on dialysis: life-years %.2f / %.2f, QALY gain %.3f, extra cost $%s, ICER $%s per QALY (1.5%%)\n",
              100 * f, r["ly", 1], r["ly", 2], r["qaly", 2] - r["qaly", 1], dollars(r["cost", 2] - r["cost", 1]),
              dollars((r["cost", 2] - r["cost", 1]) / (r["qaly", 2] - r["qaly", 1]))))
}
cat("Renavex is still given to the patients who start on dialysis, though it cannot help them: the model\n")
cat("charges the drug for every year alive. Starting states belong to the decision problem, not the model.\n")
```

```text
start   0% on dialysis: life-years 15.28 / 15.99, QALY gain 0.842, extra cost $-41,908, ICER $-49,786 per QALY (1.5%)
start  20% on dialysis: life-years 14.30 / 14.59, QALY gain 0.511, extra cost $-48,138, ICER $-94,123 per QALY (1.5%)
Renavex is still given to the patients who start on dialysis, though it cannot help them: the model
charges the drug for every year alive. Starting states belong to the decision problem, not the model.
```

The QALY gain falls from 0.84 to 0.51, because the patients already on dialysis cannot benefit. Yet the model still charges Renavex for every year they are alive. The starting distribution is part of the decision problem (who would be prescribed the drug?), and it changes the answer as much as any parameter.

</details>

---

## 64.6 The matrix the wrong way round (20 min)

**Bug of the day.** The trace is computed as P m instead of m P, which is the same as using the transposed matrix: columns are read as "from" states.

```r
# Day 64.6 bug of the day: the trace multiplied the wrong way round, P %*% m instead of m %*% P
# (equivalently m %*% t(P)): columns are read as "from" states.
source("r/dm.R")
M <- read.csv("docs/m6_markov_matrices.csv", check.names = FALSE)
P <- as.matrix(M[M$option == "standard care", c("CKD", "KF", "Dead")]); rownames(P) <- colnames(P)
start <- c(CKD = 1, KF = 0, Dead = 0)
good <- markov_trace(P, start, 35)
bad <- markov_trace(t(P), start, 35)
cat("  year   right: CKD    KF  Dead   sum    transposed: CKD    KF  Dead   sum\n")
for (y in c(1, 2, 5, 10, 35)) cat(sprintf("%6d%13.3f%6.3f%6.3f%6.3f%19.3f%6.3f%6.3f%6.3f\n", y, good[y + 1, 1], good[y + 1, 2], good[y + 1, 3],
                                         sum(good[y + 1, ]), bad[y + 1, 1], bad[y + 1, 2], bad[y + 1, 3], sum(bad[y + 1, ])))
w <- cycle_weights(35, 1, "start")
cat(sprintf("life-years: right %.2f, transposed %.2f\n", sum(w * (good[, 1] + good[, 2])), sum(w * (bad[, 1] + bad[, 2]))))
ok <- tryCatch(markov_check(t(P)), error = function(e) conditionMessage(e))
cat("markov_check(t(P)):", ok, "\n")
cat(sprintf("trace check: largest |row sum - 1| right %.1e, transposed %.3f\n", max(abs(rowSums(good) - 1)), max(abs(rowSums(bad) - 1))))
```

```text
  year   right: CKD    KF  Dead   sum    transposed: CKD    KF  Dead   sum
     1        0.921 0.050 0.029 1.000              0.921 0.000 0.000 0.921
     2        0.848 0.092 0.060 1.000              0.848 0.000 0.000 0.848
     5        0.663 0.180 0.158 1.000              0.663 0.000 0.000 0.663
    10        0.439 0.237 0.323 1.000              0.439 0.000 0.000 0.439
    35        0.056 0.105 0.839 1.000              0.056 0.000 0.000 0.056
life-years: right 18.13, transposed 11.96
markov_check(t(P)): rows that do not sum to 1: CKD, KF, Dead 
trace check: largest |row sum - 1| right 4.2e-15, transposed 0.944
```

Nobody ever reaches kidney failure or death, and the cohort itself shrinks: after 35 years only 5.6% of it is anywhere. The life-years (11.96) look more plausible than the right answer's 18.13, which is why the bug survives a glance at the results. Two checks catch it at once: the rows of the matrix must sum to 1, and so must every row of the trace.

---

## 64.7 Truth check (20 min)

Are the rates really constant? The generator's true event times follow every trial patient for life, so you can estimate annual rates year by year.

```r
# Day 64 truth check: are the transition rates constant? Annual rates by year since randomization from the
# generator's true event times (every trial patient followed for life, no censoring), standard-care arm.
source("r/dm.R")
tr <- trial_load()
truth <- read.csv("data/truth/trial_event_times.csv")
tt <- truth[match(tr$patient_id, truth$patient_id), ]
d <- data.frame(rx = tr$rx, kf = !is.na(tt$t_kidney_failure), t_kf = ifelse(is.na(tt$t_kidney_failure), tt$t_death, tt$t_kidney_failure), t_death = tt$t_death)
cat(sprintf("%-10s%12s%16s%16s\n", "years", "KF rate", "death in CKD", "death after KF"))
for (yr in list(c(0, 1), c(1, 2), c(2, 3), c(5, 6), c(10, 11), c(15, 16), c(20, 21))) {
  x <- d[d$rx == 0, ]
  a <- yr[1]; b <- yr[2]
  py0 <- sum(pmax(0, pmin(x$t_kf, b) - a))
  e_kf <- sum(x$kf & x$t_kf >= a & x$t_kf < b)
  e_d0 <- sum(!x$kf & x$t_death >= a & x$t_death < b)
  py1 <- sum(pmax(0, pmin(x$t_death, b) - pmax(x$t_kf, a))[x$kf])
  e_d1 <- sum(x$kf & x$t_death >= a & x$t_death < b)
  cat(sprintf("%-10s%12.4f%16.4f%16.4f\n", sprintf("%d-%d", a, b), e_kf / py0, e_d0 / py0, e_d1 / py1))
}
r <- read.csv("docs/m6_markov_rates.csv")
cat(sprintf("\ntrial crude rates (standard care, about 2 years of follow-up): KF %.4f, death in CKD %.4f, death after KF %.4f\n", r$kf[1], r$death_ckd[1], r$death_kf[1]))
s <- read.csv("docs/m6_markov_constant.csv")
ti <- true_inputs(tr)
t <- evaluate_options(tr, ti$p, rwe_options(), ti$u, ti$k, rate = 0)
a <- s[s$rate == 0, ]
cat(sprintf("life-years, undiscounted: constant-rate Markov %.2f / %.2f; truth %.2f / %.2f (%+.0f%%)\n", a$ly[1], a$ly[2], t$ly[1], t$ly[2], 100 * (a$ly[1] / t$ly[1] - 1)))
```

```text
years          KF rate    death in CKD  death after KF
0-1             0.0511          0.0308          0.1183
1-2             0.0579          0.0312          0.0590
2-3             0.0627          0.0318          0.1654
5-6             0.0882          0.0418          0.1317
10-11           0.0965          0.0636          0.1276
15-16           0.0616          0.0474          0.1502
20-21           0.1178          0.0857          0.1937

trial crude rates (standard care, about 2 years of follow-up): KF 0.0521, death in CKD 0.0302, death after KF 0.0832
life-years, undiscounted: constant-rate Markov 18.13 / 19.07; truth 12.19 / 13.53 (+49%)
```

The trial's two years of follow-up measured the first-year rates well: KF 0.052 against a true 0.051 in year 1. But the rates climb as the cohort ages. By year 10 the KF rate is 0.097 and the death rate in CKD is 0.064, and by year 20 the death rate is 0.086. A constant-rate model overstates life expectancy by 49%. The trial cannot show this rise directly; Day 42's model gets it from the Weibull and Gompertz shapes, the second anchored to an external age gradient (Day 14).

---

## 64.8 Mini-project: the model specification (45 min)

Before any model is built in full, write down its states, transitions, matrices and checks. Reviewers read this first, and Day 70's Excel replica will be built from it.

```r
# Day 64.7 mini-project: the model specification - states, allowed transitions, matrices, the trace and its checks.
source("r/dm.R")
r <- read.csv("docs/m6_markov_rates.csv")
M <- read.csv("docs/m6_markov_matrices.csv", check.names = FALSE)
s <- read.csv("docs/m6_markov_constant.csv")
tt <- read.csv("docs/m6_markov_trace_constant.csv")
mat <- function(o) {
  m <- M[M$option == o, ]
  c("| from \\ to | CKD | KF | Dead |", "|---|---:|---:|---:|",
    sprintf("| %s | %.4f | %.4f | %.4f |", m$from, m$CKD, m$KF, m$Dead))
}
a <- s[s$rate == 0.015, ]
txt <- c("# Renavex cohort Markov model: specification (draft, constant rates)", "",
  "*Course scenario: Renavex and its trial are invented.*", "",
  "## States", "",
  "| State | Meaning | Can move to |", "|---|---|---|",
  "| CKD | alive, chronic kidney disease without kidney failure | CKD, KF, Dead |",
  "| KF | alive after kidney failure (dialysis) | KF, Dead |",
  "| Dead | absorbing | Dead |", "",
  "Cycle: one year. Horizon: 35 cycles. Start: the whole cohort in CKD.", "",
  "## Transition probabilities", "",
  sprintf("From the trial's crude rates (events / person-years): KF %.4f vs %.4f per year, death in CKD %.4f vs %.4f, death after KF %.4f vs %.4f (standard care vs Renavex). CKD has two competing exits, converted together: P(leave) = 1 - exp(-(r_KF + r_death)), shared in proportion to the rates.",
          r$kf[1], r$kf[2], r$death_ckd[1], r$death_ckd[2], r$death_kf[1], r$death_kf[2]), "",
  "Standard care:", "", mat("standard care"), "", "Renavex:", "", mat("Renavex"), "",
  "## Results (1.5% discounting, cohort counted at the start of each cycle)", "",
  "| Option | Life-years | After KF | QALYs | Cost |", "|---|---:|---:|---:|---:|",
  sprintf("| %s | %.2f | %.2f | %.3f | $%s |", a$option, a$ly, a$ly_kf, a$qaly, dollars(a$cost)), "",
  sprintf("ICER: $%s per QALY.", dollars((a$cost[2] - a$cost[1]) / (a$qaly[2] - a$qaly[1]))), "",
  "## Checks", "",
  "- every row of each matrix sums to 1 and no entry is negative (`markov_check`)",
  sprintf("- every row of the trace sums to 1 (largest error %.0e)", max(abs(rowSums(tt[, c("CKD", "KF", "Dead")]) - 1))),
  "- the Dead column never decreases, and nobody returns to CKD from KF",
  "", "## Known limitations (to fix on Days 65-66)", "",
  "- constant rates: death rates do not rise as the cohort ages, so life expectancy is far too long",
  "- one average cohort: covariates (age, eGFR) are ignored",
  "- annual cycle without a within-cycle correction")
writeLines(txt, "docs/m6_markov_spec.md")
cat(sprintf("docs/m6_markov_spec.md written (%d lines)\n", length(txt)))
```

```markdown
# Renavex cohort Markov model: specification (draft, constant rates)

*Course scenario: Renavex and its trial are invented.*

## States

| State | Meaning | Can move to |
|---|---|---|
| CKD | alive, chronic kidney disease without kidney failure | CKD, KF, Dead |
| KF | alive after kidney failure (dialysis) | KF, Dead |
| Dead | absorbing | Dead |

Cycle: one year. Horizon: 35 cycles. Start: the whole cohort in CKD.

## Transition probabilities

From the trial's crude rates (events / person-years): KF 0.0521 vs 0.0378 per year, death in CKD 0.0302 vs 0.0261, death after KF 0.0832 vs 0.1008 (standard care vs Renavex). CKD has two competing exits, converted together: P(leave) = 1 - exp(-(r_KF + r_death)), shared in proportion to the rates.

Standard care:

| from \ to | CKD | KF | Dead |
|---|---:|---:|---:|
| CKD | 0.9211 | 0.0500 | 0.0289 |
| KF | 0.0000 | 0.9202 | 0.0798 |
| Dead | 0.0000 | 0.0000 | 1.0000 |

Renavex:

| from \ to | CKD | KF | Dead |
|---|---:|---:|---:|
| CKD | 0.9381 | 0.0366 | 0.0253 |
| KF | 0.0000 | 0.9041 | 0.0959 |
| Dead | 0.0000 | 0.0000 | 1.0000 |

## Results (1.5% discounting, cohort counted at the start of each cycle)

| Option | Life-years | After KF | QALYs | Cost |
|---|---:|---:|---:|---:|
| standard care | 15.28 | 4.84 | 11.367 | $359,647 |
| Renavex | 15.99 | 3.63 | 12.209 | $317,739 |

ICER: $-49,786 per QALY.

## Checks

- every row of each matrix sums to 1 and no entry is negative (`markov_check`)
- every row of the trace sums to 1 (largest error 5e-15)
- the Dead column never decreases, and nobody returns to CKD from KF

## Known limitations (to fix on Days 65-66)

- constant rates: death rates do not rise as the cohort ages, so life expectancy is far too long
- one average cohort: covariates (age, eGFR) are ignored
- annual cycle without a within-cycle correction
```

> **Why it matters at work:** CDA-AMC and INESSS economic reviews start with the model diagram, the states and the transition probabilities, and they ask for the cohort trace. In a consultancy, the first deliverable for a new model is usually this specification, agreed with the client and clinical experts before anyone builds anything.
>
> **Where you'll meet this:** Siebert and colleagues' ISPOR-SMDM report on state-transition modeling (2012); the model-structure sections of CDA-AMC pharmacoeconomic reviews; Briggs, Claxton and Sculpher, *Decision Modelling for Health Economic Evaluation*

---

## 64.9 Check it in Python (10 min)

```python
"""Day 64: the constant-rate trace in numpy, from the matrices R saved."""

import numpy as np
import pandas as pd

M = pd.read_csv("docs/m6_markov_matrices.csv")
s = pd.read_csv("docs/m6_markov_constant.csv")
for opt in ("standard care", "Renavex"):
    P = M[M.option == opt][["CKD", "KF", "Dead"]].to_numpy()
    assert np.allclose(P.sum(axis=1), 1) and (P >= 0).all()
    m = np.zeros((36, 3))
    m[0] = [1, 0, 0]
    for t in range(35):
        m[t + 1] = m[t] @ P
    ly = m[:35, :2].sum()
    r = s[(s.option == opt) & (s.rate == 0)].iloc[0]
    print(f"{opt:<14} life-years {ly:.4f} (R {r.ly:.4f}); after KF {m[:35, 1].sum():.4f} (R {r.ly_kf:.4f})")
```

```text
standard care  life-years 18.1255 (R 18.1255); after KF 6.1701 (R 6.1701)
Renavex        life-years 19.0696 (R 19.0696); after KF 4.6418 (R 4.6418)
```

### 64.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 64: a three-state Markov model - matrices, the cohort trace, and why constant rates fail"
```

### Day 64 checklist

- [ ] I define mutually exclusive, exhaustive health states and the transitions allowed between them
- [ ] I build a transition matrix with rows as "from" states, and check that rows sum to 1 with no negatives
- [ ] I compute and plot a cohort trace, and check that every row of it sums to 1
- [ ] I turn a trace into life-years, QALYs and costs
- [ ] I can explain why constant rates and arm-specific crude rates mislead over 35 years

## Bloc français (30 min)

**Thème : le modèle de Markov.**

> Le modèle comprend trois états de santé : l'insuffisance rénale chronique, l'insuffisance rénale terminale et le décès. À chaque cycle d'un an, une part de la cohorte passe d'un état à un autre selon les probabilités de transition. La trace de la cohorte montre la répartition entre les états à chaque cycle. Avec des taux constants, le modèle surestime l'espérance de vie de près de 50 %.

| Français | English |
|---|---|
| le modèle de Markov | the Markov model |
| l'état de santé | the health state |
| l'état absorbant | the absorbing state |
| le cycle | the cycle |
| la probabilité de transition | the transition probability |
| la matrice de transition | the transition matrix |
| la trace de la cohorte | the cohort trace |
| la propriété de Markov (l'absence de mémoire) | the Markov property |
| la répartition initiale | the starting distribution |
| le taux constant | the constant rate |
| la personne-année | the person-year |
| la vérification | the check |

**Exercices**

1. Translate: "Every row of the transition matrix must sum to 1."
2. Translate: « La trace de la cohorte montre la part de la cohorte dans chaque état à chaque cycle. »
3. In three French sentences, explain why the constant-rate model overstates life expectancy.

<details><summary>Réponses</summary>

1. *La somme de chaque ligne de la matrice de transition doit être égale à 1.*
2. "The cohort trace shows the share of the cohort in each state at each cycle."
3. Example: *Avec des taux constants, le risque de décès ne change pas avec l'âge. Une personne de 90 ans meurt donc au même rythme qu'une personne de 66 ans. Le modèle surestime ainsi l'espérance de vie d'environ 49 %.*

</details>

---

# DAY 65 — Markov Models II: Rates, Probabilities and Corrections

A Markov model runs on probabilities per cycle, but evidence arrives as rates, hazards, survival curves and probabilities over other periods. Today you convert between them correctly, and build transition probabilities that change every cycle from the fitted survival curves of Day 42. Then you choose a cycle length and see how the way you count the cohort within a cycle moves the answer. By the end, the model has every patient's covariates and time-dependent transitions; tomorrow it has to match the engine exactly.

| Time | Block |
|---|---|
| 0:00 – 0:30 | 65.1 Rates and probabilities |
| 0:30 – 1:00 | 65.2 Competing exits |
| 1:00 – 1:15 | Break |
| 1:15 – 1:55 | 65.3 Transition probabilities from survival curves |
| 1:55 – 2:30 | 65.4 Counting within a cycle |
| 2:30 – 2:45 | Break |
| 2:45 – 3:10 | 65.5 Cycle length |
| 3:10 – 3:30 | 65.6 Rate times cycle length |
| 3:30 – 3:50 | 65.7 Truth check |
| 3:50 – 4:35 | 65.8 Mini-project: the transition-probability table |
| 4:35 – 4:50 | 65.9 Check it in Python |
| 4:50 – 5:00 | 65.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 65.1 Rates and probabilities (30 min)

A **rate** is events per unit of person-time: instantaneous, unbounded, and additive across causes. A **probability** is the chance that an event happens within a stated period: between 0 and 1, and meaningless without that period. With a constant rate r over a period t:

$$p = 1 - e^{-rt} \qquad r = -\frac{\ln(1 - p)}{t}$$

To change a probability's period, convert to a rate, then back. Never divide or multiply the probability itself. Fleurence and Hollenbeak's guide to rates and probabilities in economic models (*PharmacoEconomics*, 2007) is the standard reference.

```r
# ---------------------------------------------------------------- Markov models II: rates, probabilities, corrections (Day 65)
rate_to_prob <- function(r, t = 1) 1 - exp(-r * t)
prob_to_rate <- function(p, t = 1) -log(1 - p) / t
# A probability over t1 years rescaled to t2 years, through the rate.
rescale_prob <- function(p, t1, t2) rate_to_prob(prob_to_rate(p, t1), t2)
```

---

## 65.2 Competing exits (30 min)

From CKD, kidney failure and death compete. Converting each rate on its own, 1 − exp(−r_KF) and 1 − exp(−r_death), treats each exit as if the other did not exist. Their sum overstates the chance of leaving. Convert them together: the chance of leaving is 1 − exp(−(r_KF + r_death)), shared in proportion to the rates.

```r
# Day 65.1-65.2: rates and probabilities. One rate, several cycle lengths; then two competing exits.
source("r/dm.R")
r <- read.csv("docs/m6_markov_rates.csv")
rk <- r$kf[1]; rd <- r$death_ckd[1]
cat(sprintf("standard care, kidney failure rate %.4f per person-year\n", rk))
rows <- data.frame(quantity = c("probability in 1 year", "probability in 1 month", "1-year probability / 12 (naive)",
                                "probability in 5 years", "5 x 1-year probability (naive)", "rate back from the 1-year probability"),
                   value = c(rate_to_prob(rk), rate_to_prob(rk, 1 / 12), rate_to_prob(rk) / 12, rate_to_prob(rk, 5),
                             5 * rate_to_prob(rk), prob_to_rate(rate_to_prob(rk))))
for (i in seq_len(nrow(rows))) cat(sprintf("  %-40s %.5f\n", rows$quantity[i], rows$value[i]))
cat(sprintf("  1-year probability rescaled to a month: %.5f (equals the 1-month probability)\n", rescale_prob(rate_to_prob(rk), 1, 1 / 12)))
# competing exits from CKD, annual cycle, at the trial's rates and at the fitted hazards 25 years on
comp <- function(lab, rk, rd) {
  joint_leave <- 1 - exp(-(rk + rd))
  j <- c(kf = joint_leave * rk / (rk + rd), dead = joint_leave * rd / (rk + rd))
  s <- c(kf = rate_to_prob(rk), dead = rate_to_prob(rd))
  cat(sprintf("%-38s rates %.4f / %.4f | together: KF %.4f, death %.4f, stay %.4f | separately: KF %.4f, death %.4f, stay %.4f\n",
              lab, rk, rd, j[["kf"]], j[["dead"]], 1 - sum(j), s[["kf"]], s[["dead"]], 1 - sum(s)))
  data.frame(case = lab, rate_kf = rk, rate_death = rd, p_kf = j[["kf"]], p_death = j[["dead"]], p_kf_separate = s[["kf"]], p_death_separate = s[["dead"]])
}
p <- fit_lifetime(trial_load())
hz <- function(t) c(kf = p$kf_scale * p$kf_shape * t^(p$kf_shape - 1), death = p$death_rate * exp(p$b * t))   # covariates at reference (66 y, eGFR 40)
cat("\nCompeting exits from CKD over one year\n")
out <- rbind(comp("trial crude rates", rk, rd), comp("fitted, 66-year-old, year 1", hz(0.5)[["kf"]], hz(0.5)[["death"]]),
             comp("fitted, same patient, year 25 (age 90)", hz(24.5)[["kf"]], hz(24.5)[["death"]]),
             comp("after KF, year 25 (hazard x hr)", 0, p$hr_after_kf * hz(24.5)[["death"]]))
write.csv(rbind(cbind(rows, case = "conversion"), NULL), "docs/m6_conversions.csv", row.names = FALSE)
write.csv(out, "docs/m6_competing_exits.csv", row.names = FALSE)
```

```text
standard care, kidney failure rate 0.0521 per person-year
  probability in 1 year                    0.05075
  probability in 1 month                   0.00433
  1-year probability / 12 (naive)          0.00423
  probability in 5 years                   0.22925
  5 x 1-year probability (naive)           0.25373
  rate back from the 1-year probability    0.05208
  1-year probability rescaled to a month: 0.00433 (equals the 1-month probability)

Competing exits from CKD over one year
trial crude rates                      rates 0.0521 / 0.0302 | together: KF 0.0500, death 0.0289, stay 0.9211 | separately: KF 0.0507, death 0.0297, stay 0.9196
fitted, 66-year-old, year 1            rates 0.0503 / 0.0238 | together: KF 0.0485, death 0.0230, stay 0.9286 | separately: KF 0.0490, death 0.0236, stay 0.9274
fitted, same patient, year 25 (age 90) rates 0.0849 / 0.2287 | together: KF 0.0728, death 0.1963, stay 0.7308 | separately: KF 0.0814, death 0.2045, stay 0.7142
after KF, year 25 (hazard x hr)        rates 0.0000 / 0.6512 | together: KF 0.0000, death 0.4786, stay 0.5214 | separately: KF 0.0000, death 0.4786, stay 0.5214
```

At the trial's rates the difference is small: the chance of staying in CKD for a year is 0.9211 against 0.9196. At age 90 the death rate is 0.23 a year, and converting the exits separately overstates kidney failure by 12% (0.0814 against 0.0728). The error grows exactly where a lifetime model spends its last decades.

---

## 65.3 Transition probabilities from survival curves (40 min)

Day 64's rates were constant. The fitted Weibull and Gompertz curves are not. The probability of an event in a cycle from t − u to t, given none before, comes from the survival curve:

$$p(t) = 1 - \frac{S(t)}{S(t-u)} = 1 - e^{-[H(t) - H(t-u)]}$$

H is the cumulative hazard. Each cycle has its own transition matrix, and each patient has their own, because age and eGFR enter the hazards. `markov_model()` runs the cohort Markov model for all 3,000 trial patients at once, then averages the traces. That is standardization (Day 42), not an "average patient", which Day 42's bug showed is different.

```r
# The Day 42 model as a cohort Markov model, run for every patient (rows of X) at once and averaged.
# Each cycle's transition probabilities come from the fitted cumulative hazards over that cycle:
#   stay in CKD = exp(-(dHk + dHd)); KF and death share the rest in proportion to dHk and dHd ("exact"),
#   or KF = dHk x (probability of being in CKD), as the Day 42 engine counts it ("engine").
#   KF -> death = 1 - exp(-hr dHd).
# Day 66 adds: a tunnel of `tunnel` cycles after KF (death hazard x tunnel_death there), and a background
# mortality floor: bg = list(age, sex, life_table) so that no death hazard is below the general population's
# at the patient's current age (ageing = FALSE looks it up at the age at the start: Day 66's bug).
markov_model <- function(p, X, dt = 1 / 12, horizon = HORIZON, kf_mult = 1, death_mult = 1, method = "exact",
                         tunnel = 0, tunnel_death = 1, bg = NULL, ageing = TRUE) {
  cycles <- round(horizon / dt)
  X <- as.matrix(X); n <- nrow(X)
  rk <- p$kf_scale * kf_mult * exp(drop(X %*% p$kf_beta))
  rd <- p$death_rate * death_mult * exp(drop(X %*% p$death_beta))
  Hk <- function(t) rk * t^p$kf_shape
  Hd <- function(t) rd / p$b * (exp(p$b * t) - 1)
  if (!is.null(bg)) {
    lt <- bg$life_table
    mu <- -log(1 - pmin(lt$qx, 0.999999))                     # annual hazard by single year of age
    key <- paste(lt$sex, lt$age)
    bg_rate <- function(t) mu[match(paste(bg$sex, pmin(floor(bg$age + if (ageing) t else 0), 110)), key)]
  }
  ckd <- rep(1, n); kf <- matrix(0, n, max(tunnel, 0) + 1); dead <- rep(0, n)   # kf[, 1..tunnel] = tunnel, last = later
  tr <- matrix(0, cycles + 1, 4, dimnames = list(NULL, c("CKD", "KF_first", "KF_later", "Dead")))
  floor_binds <- 0
  record <- function(j) tr[j, ] <<- c(mean(ckd), if (tunnel) mean(rowSums(kf[, 1:tunnel, drop = FALSE])) else 0,
                                      mean(kf[, ncol(kf)]), mean(dead))
  record(1)
  for (j in seq_len(cycles)) {
    t0 <- (j - 1) * dt; t1 <- j * dt
    dk <- Hk(t1) - Hk(t0); dd <- Hd(t1) - Hd(t0); dd_kf <- p$hr_after_kf * dd
    if (!is.null(bg)) {
      db <- bg_rate(t0) * dt
      floor_binds <- floor_binds + sum(ckd[db > dd])
      dd <- pmax(dd, db); dd_kf <- pmax(dd_kf, db)
    }
    stay <- exp(-dk - dd)
    to_kf <- if (method == "exact") dk / (dk + dd) * (1 - stay) else dk
    to_dead <- 1 - stay - to_kf
    survive_kf <- exp(-dd_kf)
    new_kf <- ckd * to_kf
    if (tunnel) {
      surv_t <- exp(-tunnel_death * dd_kf)
      moved <- kf[, 1:tunnel, drop = FALSE] * surv_t                    # tunnel states, one cycle each
      later <- kf[, ncol(kf)] * survive_kf + moved[, tunnel]
      dead <- dead + ckd * to_dead + rowSums(kf[, 1:tunnel, drop = FALSE]) - rowSums(moved) + kf[, ncol(kf)] * (1 - survive_kf)
      kf <- cbind(new_kf, moved[, -tunnel, drop = FALSE], later)
    } else {
      dead <- dead + ckd * to_dead + kf[, 1] * (1 - survive_kf)
      kf[, 1] <- kf[, 1] * survive_kf + new_kf
    }
    ckd <- ckd * stay
    record(j + 1)
  }
  out <- data.frame(t = (0:cycles) * dt, tr)
  attr(out, "floor_share") <- floor_binds * dt / max(1e-12, sum(head(out$CKD, -1)) * n * dt)
  out
}
```

---

## 65.4 Counting within a cycle (35 min)

A trace gives the state shares at the *boundaries* of cycles. Time in a state is the area under its curve, and there are three common ways to approximate it:

- **Start:** count the cohort as it stands at the start of each cycle. This overstates time alive, because people who die during a cycle are counted for the whole of it.
- **End:** count it at the end. This understates time alive.
- **Half-cycle correction:** take the average of start and end, which is the trapezoid rule. Elbasha and Chhatwal (*Medical Decision Making*, 2016) show that the standard half-cycle correction, the trapezoid rule and the life-table method give the same result.

```r
# Weights that turn a trace (cycles + 1 rows, cycle length dt) into time in each state.
#   start:      count the cohort at the start of each cycle (rows 1..cycles)
#   end:        count it at the end (rows 2..cycles + 1)
#   trapezoid:  the average of the two = the half-cycle correction = the life-table method
# Discounting is applied at the time of each row.
cycle_weights <- function(cycles, dt, method = "trapezoid", rate = 0) {
  w <- switch(method,
              start = c(rep(1, cycles), 0),
              end = c(0, rep(1, cycles)),
              trapezoid = c(0.5, rep(1, cycles - 1), 0.5),
              stop("unknown method"))
  w * dt * (1 + rate)^(-(0:cycles) * dt)
}
```

```r
# Day 65.4: why annual cycles need a correction - the share alive, counted at the start or the end of each
# year, against the weekly curve.
source("r/dm.R")
suppressPackageStartupMessages(library(ggplot2))
d <- read.csv("docs/m6_cycle_traces.csv")
y <- d[d$cycle == "year" & d$t < 12, ]; w <- d[d$cycle == "week" & d$t <= 12, ]
st <- data.frame(xmin = y$t, xmax = y$t + 1, start = y$alive, end = c(y$alive[-1], d$alive[d$cycle == "year" & d$t == 12]))
g <- ggplot() +
  geom_rect(data = st, aes(xmin = xmin, xmax = xmax, ymin = 0, ymax = start), fill = "#4f9cf9", alpha = 0.18, colour = "#4f9cf9") +
  geom_rect(data = st, aes(xmin = xmin, xmax = xmax, ymin = 0, ymax = end), fill = "#f5a524", alpha = 0.25, colour = NA) +
  geom_line(data = w, aes(t, alive), linewidth = 1, colour = "#e5484d") +
  coord_cartesian(ylim = c(0.4, 1)) +
  labs(x = "Years", y = "Share alive (standard care)",
       title = "Counting at the start (blue) overstates, at the end (orange) understates; the curve lies between") +
  theme_minimal(base_size = 12)
ggsave("figures/day65_cycles.png", g, width = 9, height = 5, dpi = 110)
cat("figures/day65_cycles.png written\n")
```

![Annual cycles counted at the start and at the end, against the weekly curve](figures/day65_cycles.png)

---

## 65.5 Cycle length (25 min)

Run the same time-dependent model with yearly, quarterly, monthly and weekly cycles, each counted three ways. Weekly cycles with the half-cycle correction are the reference.

```r
# Day 65.3-65.5: the time-dependent model (transition probabilities from the fitted survival curves, every
# patient's covariates) at four cycle lengths, counted three ways. Weekly cycles with the half-cycle
# correction are the reference.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
o <- rwe_options()
lens <- c(year = 1, quarter = 1 / 4, month = 1 / 12, week = 1 / 52)
res <- list(); keep <- list()
for (L in names(lens)) {
  m <- lapply(1:2, function(i) markov_model(p, everyone(tr, p, o$renavex[i]), dt = lens[[L]]))
  if (L %in% c("year", "week")) keep[[L]] <- data.frame(cycle = L, t = m[[1]]$t, alive = 1 - m[[1]]$Dead)
  for (corr in c("start", "end", "trapezoid")) {
    a <- do.call(rbind, lapply(1:2, function(i) markov_outcomes(m[[i]], o[i, ], u, k, rate = 0, method = corr)))
    b <- do.call(rbind, lapply(1:2, function(i) markov_outcomes(m[[i]], o[i, ], u, k, rate = 0.015, method = corr)))
    res[[length(res) + 1]] <- data.frame(cycle = L, correction = corr, ly_standard = a$ly[1], ly_renavex = a$ly[2],
                                         qaly_gain = a$qaly[2] - a$qaly[1], d_cost_disc = b$cost[2] - b$cost[1],
                                         d_qaly_disc = b$qaly[2] - b$qaly[1], icer_disc = (b$cost[2] - b$cost[1]) / (b$qaly[2] - b$qaly[1]))
  }
}
s <- do.call(rbind, res)
eng <- evaluate_options(tr, p, o, u, k, rate = 0.015); eng0 <- evaluate_options(tr, p, o, u, k, rate = 0)
s <- rbind(s, data.frame(cycle = "Day 42 engine (month)", correction = "trapezoid", ly_standard = eng0$ly[1], ly_renavex = eng0$ly[2],
                         qaly_gain = eng0$qaly[2] - eng0$qaly[1], d_cost_disc = eng$cost[2] - eng$cost[1], d_qaly_disc = eng$qaly[2] - eng$qaly[1],
                         icer_disc = (eng$cost[2] - eng$cost[1]) / (eng$qaly[2] - eng$qaly[1])))
ref <- s[s$cycle == "week" & s$correction == "trapezoid", ]
s$ly_error <- s$ly_standard - ref$ly_standard
write.csv(s, "docs/m6_cycle_corrections.csv", row.names = FALSE)
write.csv(do.call(rbind, keep), "docs/m6_cycle_traces.csv", row.names = FALSE)
cat(sprintf("%-22s%-11s%10s%10s%10s%12s%12s\n", "cycle", "counted", "LY std", "LY Ren", "QALY gain", "LY error", "ICER 1.5%"))
for (i in seq_len(nrow(s))) cat(sprintf("%-22s%-11s%10.3f%10.3f%10.4f%+12.3f%12s\n", s$cycle[i], s$correction[i], s$ly_standard[i], s$ly_renavex[i],
                                        s$qaly_gain[i], s$ly_error[i], dollars(s$icer_disc[i])))
```

```text
cycle                 counted        LY std    LY Ren QALY gain    LY error   ICER 1.5%
year                  start          13.264    14.539    1.1139      +0.676       9,235
year                  end            12.273    13.555    1.1195      -0.315       7,063
year                  trapezoid      12.768    14.047    1.1167      +0.180       8,147
quarter               start          12.752    14.050    1.1280      +0.164       9,375
quarter               end            12.504    13.804    1.1294      -0.084       8,837
quarter               trapezoid      12.628    13.927    1.1287      +0.040       9,106
month                 start          12.641    13.943    1.1309      +0.052       9,401
month                 end            12.558    13.861    1.1314      -0.030       9,222
month                 trapezoid      12.599    13.902    1.1312      +0.011       9,312
week                  start          12.598    13.902    1.1320      +0.010       9,411
week                  end            12.579    13.883    1.1321      -0.010       9,370
week                  trapezoid      12.588    13.892    1.1321      +0.000       9,390
Day 42 engine (month) trapezoid      12.614    13.912    1.1289      +0.025       9,107
```

- **Annual cycles counted at the start** add 0.68 life-years. With the half-cycle correction the error falls to 0.18 years but does not disappear: the transition probabilities themselves are coarse when hazards rise within a year. The ICER is 13% below the reference ($8,147 against $9,390).
- **Monthly cycles with the half-cycle correction** are within 0.011 years of weekly ones. The correction matters less as cycles shorten, but it is never wrong to apply it.
- **The Day 42 engine** (monthly) gives 12.614 against 12.599 for the monthly Markov model, and an ICER of $9,107 against $9,312. The engine counts a kidney failure in month j as ΔH_KF × (share in CKD at the start of the month). That ignores deaths within the month and adds slightly too many people to dialysis. Day 66 shows that this is the whole difference.

**Try it (15 min).** A cohort study (course value) reports a 20% risk of kidney failure over 5 years. What monthly probability goes into the model?

<details><summary>Solution</summary>

```r
# Day 65 Try it: a cohort study (course value) reports a 20% risk of kidney failure over 5 years.
# What monthly transition probability goes in a monthly model?
source("r/dm.R")
p5 <- 0.20
r <- prob_to_rate(p5, 5)
right <- rescale_prob(p5, 5, 1 / 12); naive <- p5 / 60
cat(sprintf("rate %.5f per year; monthly probability %.6f (naive 20%%/60 = %.6f)\n", r, right, naive))
for (m in c(rate = right, naive = naive)) cat(sprintf("  5-year risk rebuilt from the monthly probability: %.4f\n", 1 - (1 - m)^60))
cat(sprintf("over 35 years without competing death: %.3f vs %.3f\n", 1 - (1 - right)^420, 1 - (1 - naive)^420))
cat("The rescaling assumes a constant rate within the 5 years; a 5-year risk from a cohort with deaths is\n")
cat("also a competing-risk quantity (Day 15), not 1 - S from a net survival curve.\n")
```

```text
rate 0.04463 per year; monthly probability 0.003712 (naive 20%/60 = 0.003333)
  5-year risk rebuilt from the monthly probability: 0.2000
  5-year risk rebuilt from the monthly probability: 0.1815
over 35 years without competing death: 0.790 vs 0.754
The rescaling assumes a constant rate within the 5 years; a 5-year risk from a cohort with deaths is
also a competing-risk quantity (Day 15), not 1 - S from a net survival curve.
```

Dividing by 60 gives 0.00333 a month, which rebuilds to an 18.2% five-year risk, not 20%. The rate route gives 0.00371. One caution: the 5-year risk from a cohort in which people also die is a cumulative incidence (Day 15), not one minus a net survival probability. Converting it as if it were understates the underlying rate.

</details>

---

## 65.6 Rate times cycle length (20 min)

**Bug of the day.** Annual transition probabilities are set to the cumulative hazard over the cycle (rate × cycle length) instead of 1 − exp(−cumulative hazard).

```r
# Day 65.6 bug of the day: annual transition probabilities taken as rate x cycle length (the cumulative
# hazard over the cycle) instead of 1 - exp(-cumulative hazard).
source("r/dm.R")
tr <- trial_load(); p <- fit_lifetime(tr)
X <- as.matrix(everyone(tr, p, 0)); n <- nrow(X)
rk <- p$kf_scale * exp(drop(X %*% p$kf_beta)); rd <- p$death_rate * exp(drop(X %*% p$death_beta))
Hk <- function(t) rk * t^p$kf_shape; Hd <- function(t) rd / p$b * (exp(p$b * t) - 1)
ckd <- rep(1, n); kf <- rep(0, n); alive <- 0; first_bad <- NA; bad_rows <- 0; mass_bad <- 0
for (j in 1:35) {
  dk <- Hk(j) - Hk(j - 1); dd <- Hd(j) - Hd(j - 1)
  p_kf <- dk; p_d <- dd; p_kf_d <- p$hr_after_kf * dd           # the bug
  bad <- (1 - p_kf - p_d < 0) | (p_kf_d > 1)
  if (any(bad) && is.na(first_bad)) first_bad <- j
  bad_rows <- bad_rows + sum(bad); mass_bad <- mass_bad + sum((ckd + kf)[bad])
  alive <- alive + mean(ckd + kf)
  new_kf <- ckd * p_kf
  kf <- kf * (1 - pmin(p_kf_d, 1)) + new_kf
  ckd <- ckd * pmax(1 - p_kf - p_d, 0)
}
good <- markov_model(p, X, dt = 1)
cat(sprintf("patient-years with an impossible row (a probability above 1 or a negative 'stay'): %d of %d; first in year %d\n",
            bad_rows, n * 35, first_bad))
cat(sprintf("share of the cohort's alive time spent in such rows: %.2f%%\n", 100 * mass_bad / n / alive))
cat(sprintf("life-years (counted at the start of each year), standard care: bug (rows clipped to [0, 1]) %.3f vs right %.3f\n",
            alive, sum(cycle_weights(35, 1, "start") * (1 - good$Dead))))
cat(sprintf("year 1, average patient: KF probability %.4f (bug) vs %.4f; death after KF %.4f vs %.4f\n",
            mean(Hk(1)), mean(1 - exp(-Hk(1))), mean(p$hr_after_kf * Hd(1)), mean(1 - exp(-p$hr_after_kf * Hd(1)))))
```

```text
patient-years with an impossible row (a probability above 1 or a negative 'stay'): 19162 of 105000; first in year 11
share of the cohort's alive time spent in such rows: 0.04%
life-years (counted at the start of each year), standard care: bug (rows clipped to [0, 1]) 12.767 vs right 13.264
year 1, average patient: KF probability 0.0473 (bug) vs 0.0461; death after KF 0.0821 vs 0.0770
```

The bug produces impossible rows (a probability above 1, or a negative chance of staying) in 19,162 patient-years, from year 11 on. These rows hold only 0.04% of the cohort's time alive, because few people are left by then. But the damage is everywhere: every exit is overstated a little in every cycle, and life expectancy falls by half a year. `markov_check()` on each cycle's matrix catches the impossible rows. Only the conversion formula catches the rest.

---

## 65.7 Truth check (20 min)

Run the monthly model for the standard-care arm's own 1,485 patients, and compare its trace with their true event times.

```r
# Day 65 truth check: the monthly time-dependent trace for the standard-care arm's own patients against the
# generator's true event times for the same patients (followed for life, no censoring).
source("r/dm.R")
tr <- trial_load(); p <- fit_lifetime(tr)
truth <- read.csv("data/truth/trial_event_times.csv")
tt <- truth[match(tr$patient_id, truth$patient_id), ]
x <- tr$rx == 0
m <- markov_model(p, everyone(tr[x, ], p, 0), dt = 1 / 12)
mt <- markov_model(true_parameters(), everyone(tr[x, ], true_parameters(), 0), dt = 1 / 12)
kf <- tt$t_kidney_failure[x]; d <- tt$t_death[x]
cat(sprintf("%6s%30s%30s%30s\n", "year", "model: CKD / KF / dead", "true params: CKD / KF / dead", "true times: CKD / KF / dead"))
for (y in c(1, 2, 3, 5, 10, 20, 30)) {
  a <- m[which.min(abs(m$t - y)), ]; b <- mt[which.min(abs(mt$t - y)), ]
  ckd <- mean(d > y & (is.na(kf) | kf > y)); kfs <- mean(d > y & !is.na(kf) & kf <= y)
  cat(sprintf("%6d       %.3f %.3f %.3f            %.3f %.3f %.3f            %.3f %.3f %.3f\n", y, a$CKD, a$KF_later, a$Dead,
              b$CKD, b$KF_later, b$Dead, ckd, kfs, 1 - ckd - kfs))
}
cat(sprintf("life-years (35 y): model %.2f, true parameters %.2f, true times %.2f (standard-care arm, %d patients)\n",
            markov_outcomes(m, rwe_options()[1, ], c(no_kf = 1, kf = 1), c(base = 0, renavex = 0, dialysis = 0))$ly,
            markov_outcomes(mt, rwe_options()[1, ], c(no_kf = 1, kf = 1), c(base = 0, renavex = 0, dialysis = 0))$ly,
            mean(pmin(d, 35)), sum(x)))
```

```text
  year        model: CKD / KF / dead  true params: CKD / KF / dead   true times: CKD / KF / dead
     1       0.927 0.044 0.029            0.931 0.041 0.028            0.921 0.046 0.032
     2       0.850 0.087 0.062            0.851 0.089 0.060            0.842 0.094 0.064
     3       0.776 0.125 0.099            0.771 0.133 0.096            0.766 0.126 0.108
     5       0.637 0.180 0.183            0.619 0.199 0.182            0.635 0.183 0.182
    10       0.368 0.209 0.423            0.329 0.235 0.435            0.333 0.232 0.435
    20       0.096 0.086 0.818            0.070 0.087 0.843            0.069 0.085 0.846
    30       0.016 0.012 0.971            0.010 0.011 0.980            0.008 0.016 0.976
life-years (35 y): model 12.64, true parameters 12.21, true times 12.19 (standard-care arm, 1485 patients)
```

Over the first five years, the fitted trace is within 0.02 of the truth in every state. Later it keeps too many people in CKD (0.368 at year 10 against 0.333). The fitted kidney-failure curve is flatter than the truth's (shape 1.13 against 1.25), and two years of follow-up cannot tell them apart. With the true parameters, the same Markov machinery reproduces the true times almost exactly (12.21 against 12.19 life-years). So the structure is right, and the remaining error is estimation.

---

## 65.8 Mini-project: the transition-probability table (45 min)

Reviewers expect a table of transition probabilities by model year, so they can judge whether the extrapolation is plausible without running the model.

```r
# Day 65.7 mini-project: the transition-probability table reviewers ask for - annual probabilities by
# model year for three example patients (eGFR 40), standard care and Renavex.
source("r/dm.R")
tr <- trial_load(); p <- fit_lifetime(tr)
pts <- data.frame(label = c("55-year-old", "66-year-old", "75-year-old"), age = c(55, 66, 75))
rows <- list()
for (i in seq_len(nrow(pts))) for (rx in 0:1) {
  x <- c(rx = rx, age10 = (pts$age[i] - 66) / 10, egfr10 = 0)
  rk <- p$kf_scale * exp(sum(x * p$kf_beta)); rd <- p$death_rate * exp(sum(x * p$death_beta))
  for (y in c(1, 5, 10, 20, 30)) {
    dk <- rk * (y^p$kf_shape - (y - 1)^p$kf_shape); dd <- rd / p$b * (exp(p$b * y) - exp(p$b * (y - 1)))
    leave <- 1 - exp(-dk - dd)
    rows[[length(rows) + 1]] <- data.frame(patient = pts$label[i], arm = c("standard care", "Renavex")[rx + 1], year = y,
                                           ckd_to_kf = leave * dk / (dk + dd), ckd_to_dead = leave * dd / (dk + dd),
                                           kf_to_dead = 1 - exp(-p$hr_after_kf * dd))
  }
}
d <- do.call(rbind, rows)
write.csv(d, "docs/m6_transitions.csv", row.names = FALSE)
txt <- c("# Annual transition probabilities by model year (course scenario)", "",
         "From the fitted Weibull (kidney failure) and anchored Gompertz (death) curves of Day 42, eGFR 40, as P = 1 - S(t)/S(t-1) with competing exits from CKD converted together. The model itself uses monthly cycles.", "",
         "| Patient | Arm | Year | CKD to KF | CKD to death | KF to death |", "|---|---|---:|---:|---:|---:|",
         sprintf("| %s | %s | %d | %.4f | %.4f | %.4f |", d$patient, d$arm, d$year, d$ckd_to_kf, d$ckd_to_dead, d$kf_to_dead))
writeLines(txt, "docs/m6_transitions.md")
x <- d[d$patient == "66-year-old" & d$arm == "standard care", ]
cat("66-year-old, standard care:\n")
for (i in seq_len(nrow(x))) cat(sprintf("  year %2d: CKD->KF %.4f, CKD->death %.4f, KF->death %.4f\n", x$year[i], x$ckd_to_kf[i], x$ckd_to_dead[i], x$kf_to_dead[i]))
cat(sprintf("docs/m6_transitions.md written (%d rows)\n", nrow(d)))
```

```markdown
# Annual transition probabilities by model year (course scenario)

From the fitted Weibull (kidney failure) and anchored Gompertz (death) curves of Day 42, eGFR 40, as P = 1 - S(t)/S(t-1) with competing exits from CKD converted together. The model itself uses monthly cycles.

| Patient | Arm | Year | CKD to KF | CKD to death | KF to death |
|---|---|---:|---:|---:|---:|
| 55-year-old | standard care | 1 | 0.0450 | 0.0096 | 0.0278 |
| 55-year-old | standard care | 5 | 0.0618 | 0.0139 | 0.0402 |
| 55-year-old | standard care | 10 | 0.0678 | 0.0220 | 0.0636 |
| 55-year-old | standard care | 20 | 0.0731 | 0.0553 | 0.1551 |
| 55-year-old | standard care | 30 | 0.0738 | 0.1354 | 0.3511 |
| 55-year-old | Renavex | 1 | 0.0328 | 0.0084 | 0.0242 |
| 55-year-old | Renavex | 5 | 0.0452 | 0.0122 | 0.0350 |
| 55-year-old | Renavex | 10 | 0.0497 | 0.0193 | 0.0555 |
| 55-year-old | Renavex | 20 | 0.0537 | 0.0487 | 0.1362 |
| 55-year-old | Renavex | 30 | 0.0545 | 0.1200 | 0.3131 |
| 66-year-old | standard care | 1 | 0.0469 | 0.0230 | 0.0657 |
| 66-year-old | standard care | 5 | 0.0642 | 0.0331 | 0.0943 |
| 66-year-old | standard care | 10 | 0.0700 | 0.0522 | 0.1466 |
| 66-year-old | standard care | 20 | 0.0737 | 0.1279 | 0.3342 |
| 66-year-old | standard care | 30 | 0.0699 | 0.2946 | 0.6477 |
| 66-year-old | Renavex | 1 | 0.0343 | 0.0202 | 0.0573 |
| 66-year-old | Renavex | 5 | 0.0470 | 0.0290 | 0.0824 |
| 66-year-old | Renavex | 10 | 0.0514 | 0.0460 | 0.1287 |
| 66-year-old | Renavex | 20 | 0.0544 | 0.1134 | 0.2977 |
| 66-year-old | Renavex | 30 | 0.0524 | 0.2647 | 0.5960 |
| 75-year-old | standard care | 1 | 0.0482 | 0.0467 | 0.1303 |
| 75-year-old | standard care | 5 | 0.0656 | 0.0667 | 0.1842 |
| 75-year-old | standard care | 10 | 0.0708 | 0.1042 | 0.2782 |
| 75-year-old | standard care | 20 | 0.0713 | 0.2444 | 0.5667 |
| 75-year-old | standard care | 30 | 0.0612 | 0.5088 | 0.8829 |
| 75-year-old | Renavex | 1 | 0.0353 | 0.0410 | 0.1142 |
| 75-year-old | Renavex | 5 | 0.0482 | 0.0587 | 0.1621 |
| 75-year-old | Renavex | 10 | 0.0522 | 0.0921 | 0.2466 |
| 75-year-old | Renavex | 20 | 0.0532 | 0.2186 | 0.5163 |
| 75-year-old | Renavex | 30 | 0.0468 | 0.4665 | 0.8448 |
```

> **Why it matters at work:** "where did this transition probability come from, and how was it converted?" is among the most common questions in an agency's critique of a model. A table of probabilities by year, with the conversion stated, answers it in advance. Getting cycle length and the within-cycle correction wrong can move an ICER by 10% or more, as 65.5 showed.
>
> **Where you'll meet this:** Fleurence and Hollenbeak, "Rates and probabilities in economic modelling" (*PharmacoEconomics* 2007); Elbasha and Chhatwal on within-cycle corrections (*Medical Decision Making* and *PharmacoEconomics*, 2016); the appendices of CDA-AMC pharmacoeconomic reviews

---

## 65.9 Check it in Python (15 min)

```python
"""Day 65: conversions, and the Day 64 constant-rate trace counted at the start vs with the half-cycle correction."""

import math

import numpy as np
import pandas as pd

r = pd.read_csv("docs/m6_markov_rates.csv").iloc[0]
print(f"KF rate {r.kf:.4f}: 1-year probability {1 - math.exp(-r.kf):.5f}, 1-month {1 - math.exp(-r.kf / 12):.5f}")
M = pd.read_csv("docs/m6_markov_matrices.csv")
P = M[M.option == "standard care"][["CKD", "KF", "Dead"]].to_numpy()
m = np.zeros((36, 3))
m[0, 0] = 1
for t in range(35):
    m[t + 1] = m[t] @ P
alive = m[:, :2].sum(axis=1)
w = np.ones(36)
w[[0, -1]] = 0.5
print(f"constant-rate model, life-years: counted at the start {alive[:35].sum():.3f}, at the end {alive[1:].sum():.3f}, "
      f"half-cycle corrected {(w * alive).sum():.3f} (= start - 0.5 + half the survivors at 35 y: {alive[:35].sum() - 0.5 + alive[35] / 2:.3f})")
c = pd.read_csv("docs/m6_cycle_corrections.csv")
print(c[c.correction == "trapezoid"][["cycle", "ly_standard", "icer_disc"]].round(3).to_string(index=False))
```

```text
KF rate 0.0521: 1-year probability 0.05075, 1-month 0.00433
constant-rate model, life-years: counted at the start 18.125, at the end 17.287, half-cycle corrected 17.706 (= start - 0.5 + half the survivors at 35 y: 17.706)
                cycle  ly_standard  icer_disc
                 year       12.768   8146.676
              quarter       12.628   9105.953
                month       12.599   9311.817
                 week       12.588   9390.257
Day 42 engine (month)       12.614   9107.255
```

### 65.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 65: rates vs probabilities, competing exits, transitions from survival curves, cycle length and the half-cycle correction"
```

### Day 65 checklist

- [ ] I convert between rates and probabilities, and rescale a probability to another period through the rate
- [ ] I convert competing exits together, not one at a time
- [ ] I derive time-dependent transition probabilities from survival curves, as 1 − S(t)/S(t − u)
- [ ] I apply the half-cycle correction and know it equals the trapezoid and life-table methods
- [ ] I choose a cycle length by checking that a shorter one no longer changes the answer

## Bloc français (30 min)

**Thème : taux et probabilités.**

> Un taux s'exprime en événements par personne-année ; une probabilité n'a de sens que pour une période donnée. Pour passer d'une période à une autre, on convertit la probabilité en taux, puis le taux en probabilité. Avec des cycles annuels, la correction de demi-cycle réduit l'erreur, mais des cycles mensuels donnent un résultat plus exact.

| Français | English |
|---|---|
| le taux | the rate |
| la probabilité | the probability |
| le risque instantané (la fonction de risque) | the hazard |
| le risque cumulé | the cumulative hazard |
| la courbe de survie | the survival curve |
| les risques concurrents | competing risks |
| la durée du cycle | the cycle length |
| la correction de demi-cycle | the half-cycle correction |
| la méthode des trapèzes | the trapezoidal rule |
| la méthode de la table de mortalité | the life-table method |
| la probabilité qui dépend du temps | the time-dependent probability |
| la normalisation (standardisation) | standardization |

**Exercices**

1. Translate: "Never divide a five-year probability by 60 to get a monthly probability."
2. Translate: « La correction de demi-cycle donne le même résultat que la méthode des trapèzes. »
3. In three French sentences, explain why kidney failure and death must be converted together.

<details><summary>Réponses</summary>

1. *Il ne faut jamais diviser une probabilité sur cinq ans par 60 pour obtenir une probabilité mensuelle.*
2. "The half-cycle correction gives the same result as the trapezoidal rule."
3. Example: *L'insuffisance rénale et le décès sont des risques concurrents : une personne décédée ne peut plus atteindre l'insuffisance rénale. Si l'on convertit chaque taux séparément, la somme des probabilités de sortie est trop élevée. À 90 ans, l'erreur sur l'insuffisance rénale atteint 12 %.*

</details>

---

# DAY 66 — Markov Models III: Time Dependence, Tunnel States and Background Mortality

Today the Markov model becomes the Renavex model. First it must reproduce the Days 42–49 engine for all five options of the reference case, to the cent, which proves the two implement the same thing. Then you change one thing at a time. You convert competing exits exactly, add tunnel states for the first year on dialysis, and set a background-mortality floor from a life table. Each change is verified before it is used, and the resulting model is the one Day 70 will rebuild in Excel.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 66.1 Two kinds of time |
| 0:25 – 1:05 | 66.2 Matching the engine |
| 1:05 – 1:20 | Break |
| 1:20 – 2:00 | 66.3 Tunnel states |
| 2:00 – 2:35 | 66.4 Background mortality |
| 2:35 – 2:50 | Break |
| 2:50 – 3:10 | 66.5 The final trace |
| 3:10 – 3:30 | 66.6 The cohort that never ages |
| 3:30 – 3:55 | 66.7 Truth check |
| 3:55 – 4:40 | 66.8 Mini-project: the technical summary |
| 4:40 – 4:50 | 66.9 Check it in Python |
| 4:50 – 5:00 | 66.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 66.1 Two kinds of time (25 min)

A transition probability can depend on time in two ways:

- **Time since the model started (or age).** The Renavex hazards rise with time since randomization and with age at entry. A cohort model handles this with a different matrix in each cycle (Day 65). No extra states are needed, because every member of the cohort shares the same clock.
- **Time since entering a state.** For example, the first months on dialysis carry costs and risks that later months do not. The cohort in "KF" mixes people who arrived last month and ten years ago, so the Markov property cannot tell them apart. The fix is **tunnel states**: KF month 1, KF month 2, …, KF month 12, each passed through in one cycle, then "KF later". The model remembers time in state by making it part of the state.

Siebert and colleagues' ISPOR-SMDM report on state-transition models describes both (2012). The DARTH group's tutorials in *Medical Decision Making* (2023) implement time-dependent cohort models in R.

---

## 66.2 Matching the engine (40 min)

The engine of Days 42–49 (`occupancy_matrix()`) and `markov_model()` are separate code. With `method = "engine"`, the Markov model counts kidney failure the way the engine does (ΔH_KF × share in CKD). Run all five options of the Day 46 reference case through both.

```r
# Day 66.2: the Day 42-49 lifetime model rebuilt as an explicit monthly cohort Markov model, for all five
# options of the reference case (Day 46: 1.5%, 35 years, payer). First with the engine's own way of
# counting kidney failure (must match to rounding), then with competing exits converted exactly.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
o <- read_options()
eng <- evaluate_options(tr, p, o, u, k, rate = 0.015)
m_eng <- markov_options(tr, p, o, u, k, method = "engine")
m_ex <- markov_options(tr, p, o, u, k, method = "exact")
cat(sprintf("Markov ('engine' counting) vs evaluate_options, five options at 1.5%%: largest difference $%.2e in cost, %.2e QALYs\n",
            max(abs(m_eng$cost - eng$cost)), max(abs(m_eng$qaly - eng$qaly))))
f_eng <- frontier(eng); f_ex <- frontier(m_ex)
cat(sprintf("\n%-38s%12s%9s%22s%12s%9s%22s\n", "option", "engine cost", "QALYs", "status", "Markov cost", "QALYs", "status"))
for (i in seq_len(nrow(o))) {
  a <- f_eng[f_eng$option == o$option[i], ]; b <- f_ex[f_ex$option == o$option[i], ]
  cat(sprintf("%-38s%12s%9.3f%22s%12s%9.3f%22s\n", o$option[i], dollars(a$cost), a$qaly, a$status, dollars(b$cost), b$qaly, b$status))
}
for (f in list(engine = f_eng, markov = f_ex)) {
  x <- f[!is.na(f$icer), ]
  cat(sprintf("frontier: %s\n", paste(sprintf("%s ($%s per QALY)", x$option, dollars(x$icer)), collapse = "; ")))
}
m0 <- markov_options(tr, p, rwe_options(), u, k, rate = 0)
write.csv(data.frame(model = rep(c("engine", "markov_engine_counting", "markov_exact"), each = nrow(o)),
                     rbind(eng[, c("option", "ly_no_kf", "ly_kf", "ly", "qaly", "cost")], m_eng[, c("option", "ly_no_kf", "ly_kf", "ly", "qaly", "cost")],
                           m_ex[, c("option", "ly_no_kf", "ly_kf", "ly", "qaly", "cost")])), "docs/m6_markov_match.csv", row.names = FALSE)
write.csv(f_ex, "docs/m6_markov_frontier.csv", row.names = FALSE)
write.csv(m0, "docs/m6_markov_undiscounted.csv", row.names = FALSE)
cat(sprintf("undiscounted, exact: life-years %.3f / %.3f, QALY gain Renavex vs standard %.4f\n", m0$ly[1], m0$ly[2], m0$qaly[2] - m0$qaly[1]))
```

```text
Markov ('engine' counting) vs evaluate_options, five options at 1.5%: largest difference $0.00e+00 in cost, 0.00e+00 QALYs

option                                 engine cost    QALYs                status Markov cost    QALYs                status
standard care                              224,824    8.406             dominated     224,018    8.398             dominated
SGLT2 inhibitor (generic)                  224,038    8.895              frontier     223,342    8.889              frontier
SGLT2 inhibitor (brand)                    231,640    8.895             dominated     230,936    8.889             dominated
Renavex                                    233,014    9.305  extendedly dominated     232,410    9.300  extendedly dominated
Renavex + SGLT2 inhibitor (generic)        233,058    9.802              frontier     232,539    9.798              frontier
frontier: Renavex + SGLT2 inhibitor (generic) ($9,940 per QALY)
frontier: Renavex + SGLT2 inhibitor (generic) ($10,117 per QALY)
undiscounted, exact: life-years 12.599 / 13.902, QALY gain Renavex vs standard 1.1312
```

The two agree exactly: zero difference in cost and QALYs for all five options. This is the strongest verification available: two implementations, written differently, that agree to rounding.

Switching to exact competing exits changes every option by less than $810 and 0.008 QALYs. The frontier keeps its shape: the generic SGLT2 inhibitor dominates standard care, Renavex alone is extendedly dominated, and the combination costs $10,117 per QALY against $9,940 in the engine (+1.8%). From here on, the Markov model uses exact exits.

---

## 66.3 Tunnel states (40 min)

Three course values in `data/markov_inputs.csv` apply to the first year on dialysis:

- start-up costs of $9,000 a year (vascular access, training, hospital care at the start);
- an extra utility loss of 0.03;
- a mortality scenario: the death rate ×1.5 in the first year.

```r
# Day 66.3: tunnel states for the first year after kidney failure (12 monthly tunnel states, then "KF later").
# Course values (data/markov_inputs.csv): start-up dialysis costs, a utility loss, and a mortality scenario.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
o <- read_options()
mi_in <- setNames(read.csv("data/markov_inputs.csv")$value, read.csv("data/markov_inputs.csv")$parameter)
n_t <- mi_in[["tunnel_months"]]
sc <- list(
  list("no tunnel", 0, 1, c(extra_cost = 0, utility_loss = 0)),
  list("tunnel, nothing different (verification)", n_t, 1, c(extra_cost = 0, utility_loss = 0)),
  list("+ start-up cost $9,000 / year", n_t, 1, c(extra_cost = mi_in[["dialysis_first_year_extra_cost"]], utility_loss = 0)),
  list("+ utility loss 0.03", n_t, 1, c(extra_cost = mi_in[["dialysis_first_year_extra_cost"]], utility_loss = mi_in[["dialysis_first_year_utility_loss"]])),
  list("+ first-year death rate x 1.5", n_t, mi_in[["dialysis_first_year_death_multiplier"]],
       c(extra_cost = mi_in[["dialysis_first_year_extra_cost"]], utility_loss = mi_in[["dialysis_first_year_utility_loss"]])))
res <- lapply(sc, function(s) {
  r <- markov_options(tr, p, o, u, k, tunnel = s[[2]], tunnel_death = s[[3]], mi = s[[4]])
  f <- frontier(r)
  ren <- r[r$option == "Renavex", ]; std <- r[r$option == "standard care", ]
  combo <- f[f$option == "Renavex + SGLT2 inhibitor (generic)", ]
  data.frame(scenario = s[[1]], ly_kf_first_std = std$ly_kf_first, cost_std = std$cost, qaly_std = std$qaly,
             icer_renavex_vs_std = (ren$cost - std$cost) / (ren$qaly - std$qaly), combo_status = combo$status, combo_icer = combo$icer)
})
s <- do.call(rbind, res)
write.csv(s, "docs/m6_markov_tunnel.csv", row.names = FALSE)
cat(sprintf("%-42s%12s%12s%9s%16s%14s\n", "scenario", "1st-yr KF", "cost std", "QALYs", "Renavex vs std", "combo ICER"))
for (i in seq_len(nrow(s))) cat(sprintf("%-42s%12.3f%12s%9.3f%16s%14s\n", s$scenario[i], s$ly_kf_first_std[i], dollars(s$cost_std[i]), s$qaly_std[i],
                                        dollars(s$icer_renavex_vs_std[i]), dollars(s$combo_icer[i])))
cat(sprintf("verification: tunnel with nothing different = no tunnel: |difference in cost| %.1e\n", abs(s$cost_std[2] - s$cost_std[1])))
```

```text
scenario                                     1st-yr KF    cost std    QALYs  Renavex vs std    combo ICER
no tunnel                                        0.000     224,018    8.398           9,312        10,117
tunnel, nothing different (verification)         0.460     224,018    8.398           9,312        10,117
+ start-up cost $9,000 / year                    0.460     228,162    8.398           8,693         9,504
+ utility loss 0.03                              0.460     228,162    8.385           8,675         9,484
+ first-year death rate x 1.5                    0.447     219,545    8.310           9,753        10,551
verification: tunnel with nothing different = no tunnel: |difference in cost| 0.0e+00
```

Before using the tunnel, verify it: with nothing different in the tunnel, it must reproduce the model without one. It does, to the cent.

- **Start-up costs** make dialysis more expensive, so preventing it saves more. The combination's ICER falls from $10,117 to $9,504.
- **The utility loss** barely matters (0.46 discounted years are spent in the tunnel).
- **The mortality scenario** reverses the direction. Patients who die sooner after kidney failure cost less on dialysis, so avoiding kidney failure saves less. The ICER rises to $10,551.

**Try it (15 min).** How much does the first-year death multiplier matter? Try ×1, ×1.5, ×2 and ×3.

<details><summary>Solution</summary>

```r
# Day 66 Try it: how much does the first-year-on-dialysis death multiplier matter?
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
o <- read_options()
mi <- c(extra_cost = 9000, utility_loss = 0.03)
for (mult in c(1, 1.5, 2, 3)) {
  r <- markov_options(tr, p, o, u, k, tunnel = 12, tunnel_death = mult, mi = mi)
  f <- frontier(r)
  std <- r[r$option == "standard care", ]; ren <- r[r$option == "Renavex", ]
  cat(sprintf("x%.1f: life-years after KF (standard care) %.3f; Renavex vs standard $%s per QALY; combo on frontier at $%s per QALY\n",
              mult, std$ly_kf, dollars((ren$cost - std$cost) / (ren$qaly - std$qaly)), dollars(f$icer[f$option == "Renavex + SGLT2 inhibitor (generic)"])))
}
```

```text
x1.0: life-years after KF (standard care) 2.924; Renavex vs standard $8,675 per QALY; combo on frontier at $9,484 per QALY
x1.5: life-years after KF (standard care) 2.797; Renavex vs standard $9,753 per QALY; combo on frontier at $10,551 per QALY
x2.0: life-years after KF (standard care) 2.679; Renavex vs standard $10,712 per QALY; combo on frontier at $11,504 per QALY
x3.0: life-years after KF (standard care) 2.468; Renavex vs standard $12,343 per QALY; combo on frontier at $13,134 per QALY
```

Even ×3 moves the combination's ICER only from $9,484 to $13,134, far below any threshold. But check the logic before using the multiplier at all. The trial's post-KF hazard ratio (2.85) was estimated from patients followed mostly in their first years after kidney failure. Multiplying the first year by 1.5 on top of it double counts, unless the later rate is lowered to keep the average. Tunnel parameters must come from evidence about time in state, not be layered on an average.

</details>

---

## 66.4 Background mortality (35 min)

No model should let a patient with CKD die at a lower rate than the general population of the same age and sex. In Canada, the source is Statistics Canada's life tables. Three-year complete life tables are table 13-10-0114, and single-year tables are 13-10-0837, for Canada and every province except Prince Edward Island. For each age and sex they give lx, dx, qx, px, Lx, Tx and ex, with margins of error.

The course file `data/life_table_course.csv` has the same layout with course values. These are close to Canada's levels but are not Statistics Canada figures. The annual death probability qx becomes a hazard, −ln(1 − qx), looked up at each patient's *current* age and sex in every cycle. The model's death hazard is then never allowed below it.

```r
# Day 66.4: background mortality from a life table (data/life_table_course.csv, laid out like Statistics
# Canada's table 13-10-0114; course values). Each patient's death hazard is never allowed below the general
# population's at their current age and sex.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
o <- read_options()
lt <- read.csv("data/life_table_course.csv")
bg <- list(age = tr$age, sex = tr$sex, life_table = lt)
for (a in c(55, 66, 80)) cat(sprintf("life table, age %d: qx men %.5f, women %.5f; ex men %.2f, women %.2f\n", a,
                                     lt$qx[lt$sex == "M" & lt$age == a], lt$qx[lt$sex == "F" & lt$age == a],
                                     lt$ex[lt$sex == "M" & lt$age == a], lt$ex[lt$sex == "F" & lt$age == a]))
X <- as.matrix(everyone(tr, p, 0))
h <- p$death_rate * exp(drop(X %*% p$death_beta))
mu <- -log(1 - lt$qx[match(paste(tr$sex, tr$age), paste(lt$sex, lt$age))])
cat(sprintf("year 1, death hazard in CKD vs general population: median ratio %.2f; below it for %d of %d patients\n",
            median(h / mu), sum(h < mu), nrow(tr)))
r0 <- markov_options(tr, p, o, u, k)
r1 <- markov_options(tr, p, o, u, k, bg = bg)
f0 <- frontier(r0); f1 <- frontier(r1)
out <- data.frame(option = o$option, ly_without = r0$ly, ly_with = r1$ly, floor_share = r1$floor_share,
                  icer_without = f0$icer[match(o$option, f0$option)], icer_with = f1$icer[match(o$option, f1$option)],
                  status_with = f1$status[match(o$option, f1$option)])
write.csv(out, "docs/m6_markov_background.csv", row.names = FALSE)
cat(sprintf("\n%-38s%10s%10s%14s%14s%14s\n", "option", "LY", "LY floor", "floor binds", "ICER", "ICER floor"))
for (i in seq_len(nrow(out))) cat(sprintf("%-38s%10.3f%10.3f%13.1f%%%14s%14s\n", out$option[i], out$ly_without[i], out$ly_with[i],
                                          100 * out$floor_share[i], ifelse(is.na(out$icer_without[i]), "", dollars(out$icer_without[i])),
                                          ifelse(is.na(out$icer_with[i]), out$status_with[i], dollars(out$icer_with[i]))))
cat("(life-years discounted at 1.5%; 'floor binds' = share of time in CKD when the life table's hazard is the higher one)\n")
```

```text
life table, age 55: qx men 0.00469, women 0.00308; ex men 27.22, women 31.21
life table, age 66: qx men 0.01364, women 0.00882; ex men 18.14, women 21.67
life table, age 80: qx men 0.05358, women 0.03470; ex men 9.00, women 11.54
year 1, death hazard in CKD vs general population: median ratio 1.87; below it for 69 of 3000 patients

option                                        LY  LY floor   floor binds          ICER    ICER floor
standard care                             11.115    11.109          1.8%                   dominated
SGLT2 inhibitor (generic)                 11.684    11.667          4.2%                    frontier
SGLT2 inhibitor (brand)                   11.684    11.667          4.2%                   dominated
Renavex                                   12.140    12.109          6.7%                   dominated
Renavex + SGLT2 inhibitor (generic)       12.715    12.650         11.4%        10,117         9,950
(life-years discounted at 1.5%; 'floor binds' = share of time in CKD when the life table's hazard is the higher one)
```

In year 1, the fitted death hazard in CKD is a median 1.87 times the general population's, and only 69 of 3,000 patients fall below it. The floor binds more often under treatment: 1.8% of time in CKD on standard care, 11.4% on the combination. The treatment effects (death HR 0.92 for the SGLT2 inhibitor and 0.87 for Renavex, applied for life) push the oldest patients' hazards below the population's. The floor caps that, and the combination's ICER moves only slightly ($10,117 to $9,950). The more important result is that the check exists: a modelled hazard below the general population's is a red flag reviewers look for.

---

## 66.5 The final trace (20 min)

```r
# Day 66.5: the cohort trace of the final model (monthly, tunnel states, background floor), two options.
source("r/dm.R")
suppressPackageStartupMessages(library(ggplot2))
tr <- trial_load(); p <- fit_lifetime(tr)
bg <- list(age = tr$age, sex = tr$sex, life_table = read.csv("data/life_table_course.csv"))
o <- rwe_options()
d <- do.call(rbind, lapply(1:2, function(i) {
  m <- markov_model(p, everyone(tr, p, o$renavex[i]), tunnel = 12, bg = bg)
  do.call(rbind, lapply(c("CKD", "KF_first", "KF_later", "Dead"), function(s) data.frame(option = o$option[i], t = m$t, state = s, share = m[[s]])))
}))
d$state <- factor(d$state, c("CKD", "KF_first", "KF_later", "Dead"), c("CKD", "KF, first year (tunnel)", "KF, later", "Dead"))
g <- ggplot(d, aes(t, share, colour = state, linetype = option)) + geom_line(linewidth = 0.8) +
  scale_colour_manual(values = c("#4f9cf9", "#e5484d", "#f5a524", "#9aa6bf")) +
  labs(x = "Years", y = "Share of the cohort", colour = NULL, linetype = NULL,
       title = "Monthly cohort trace: time-dependent transitions, a one-year tunnel after kidney failure") +
  theme_minimal(base_size = 12) + theme(legend.position = "bottom", legend.box = "vertical")
ggsave("figures/day66_trace.png", g, width = 9, height = 5.5, dpi = 110)
cat("figures/day66_trace.png written\n")
```

![Monthly cohort trace of the final model, standard care and Renavex](figures/day66_trace.png)

The tunnel (red) is a thin band, never more than 5% of the cohort, which is why tunnel states are cheap in a cohort model. Kidney failure peaks around year 9 on standard care and later on Renavex: the drug delays it rather than preventing it.

---

## 66.6 The cohort that never ages (20 min)

**Bug of the day.** The background death rate is looked up at each patient's age at the start of the model, not their current age.

```r
# Day 66.6 bug of the day: background mortality looked up at the age at the start, so the general
# population never ages in the model.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
bg <- list(age = tr$age, sex = tr$sex, life_table = read.csv("data/life_table_course.csv"))
o <- rwe_options()
for (ageing in c(TRUE, FALSE)) {
  r <- markov_options(tr, p, o, u, k, rate = 0, bg = bg, ageing = ageing)
  cat(sprintf("%-26s floor binds %.1f%% of CKD time (standard care); life-years %.3f / %.3f; QALY gain %.4f\n",
              if (ageing) "ageing (right):" else "age frozen at start (bug):", 100 * r$floor_share[1], r$ly[1], r$ly[2], r$qaly[2] - r$qaly[1]))
}
cat("A frozen age keeps the general population's death rate at its age-66 level for 35 years: the floor that\n")
cat("should catch implausibly low hazards at 90 never rises to meet them.\n")
```

```text
ageing (right):            floor binds 1.8% of CKD time (standard care); life-years 12.592 / 13.864; QALY gain 1.1064
age frozen at start (bug): floor binds 0.2% of CKD time (standard care); life-years 12.599 / 13.898; QALY gain 1.1289
A frozen age keeps the general population's death rate at its age-66 level for 35 years: the floor that
should catch implausibly low hazards at 90 never rises to meet them.
```

With age frozen, the floor binds in 0.2% of time in CKD instead of 1.8%, and the QALY gain goes almost back to the no-floor value (1.129, against 1.106 with the floor and 1.131 without it). The bug switches the safeguard off without any error message. Test it by printing the background rate the model uses at year 30 for one patient: it should be about twenty times the rate at year 0.

---

## 66.7 Truth check (25 min)

Three checks against the course world:

1. The model's QALY gain against the same model with the generator's true parameters.
2. Whether the course world has any time-in-state effect after kidney failure. Compare observed deaths with those expected under the generator's own hazard, in the first year after kidney failure and later.
3. What the background floor does to the true gain.

```r
# Day 66 truth check: (1) the Markov model with fitted vs true parameters; (2) is there a time-in-state
# effect after kidney failure in the course world? Observed / expected deaths under the generator's
# hazard, first year after KF vs later; (3) the background floor under the true hazards.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
ti <- true_inputs(tr); o <- rwe_options()
fit <- markov_options(tr, p, o, u, k, rate = 0); tru <- markov_options(tr, ti$p, o, ti$u, ti$k, rate = 0)
cat(sprintf("QALY gain, undiscounted: fitted %.3f, truth %.3f (%+.0f%%); life-years standard care %.2f vs %.2f\n",
            fit$qaly[2] - fit$qaly[1], tru$qaly[2] - tru$qaly[1], 100 * ((fit$qaly[2] - fit$qaly[1]) / (tru$qaly[2] - tru$qaly[1]) - 1), fit$ly[1], tru$ly[1]))
truth <- read.csv("data/truth/trial_event_times.csv")
tt <- truth[match(tr$patient_id, truth$patient_id), ]
tp <- ti$p; X <- as.matrix(tr[tp$covariates])
rd <- tp$death_rate * exp(drop(X %*% tp$death_beta))
H <- function(t) tp$hr_after_kf * rd / tp$b * exp(tp$b * t)        # cumulative hazard after KF, up to a constant
kf <- !is.na(tt$t_kidney_failure)
t1 <- tt$t_kidney_failure[kf]; td <- tt$t_death[kf]; r <- rd[kf]
cut <- t1 + 1
e1 <- tp$hr_after_kf * r / tp$b * (exp(tp$b * pmin(td, cut)) - exp(tp$b * t1))
e2 <- tp$hr_after_kf * r / tp$b * pmax(0, exp(tp$b * td) - exp(tp$b * cut))
o1 <- sum(td <= cut); o2 <- sum(td > cut)
cat(sprintf("after kidney failure (%d patients, true times): first year %d deaths / %.1f expected = %.2f; later %d / %.1f = %.2f\n",
            sum(kf), o1, sum(e1), o1 / sum(e1), o2, sum(e2), o2 / sum(e2)))
bg <- list(age = tr$age, sex = tr$sex, life_table = read.csv("data/life_table_course.csv"))
fb <- markov_options(tr, ti$p, o, ti$u, ti$k, rate = 0, bg = bg)
cat(sprintf("true hazards with the background floor: floor binds %.1f%% of CKD time; QALY gain %.3f (without floor %.3f)\n",
            100 * fb$floor_share[1], fb$qaly[2] - fb$qaly[1], tru$qaly[2] - tru$qaly[1]))
```

```text
QALY gain, undiscounted: fitted 1.131, truth 1.167 (-3%); life-years standard care 12.60 vs 12.17
after kidney failure (1762 patients, true times): first year 252 deaths / 263.7 expected = 0.96; later 1510 / 1507.3 = 1.00
true hazards with the background floor: floor binds 2.5% of CKD time; QALY gain 1.139 (without floor 1.167)
```

- **QALY gain:** the fitted model's 1.131 is 3% below the truth's 1.167, the same estimation error Day 61 found.
- **Time in state:** first-year deaths after kidney failure are 0.96 of expected and later deaths 1.00. The generator has no first-year effect, so in the course world the ×1.5 scenario is wrong, and the 66.3 caveat is not just theory. Real dialysis data do show higher early mortality, which is why the tunnel exists in real models.
- **Background floor:** it lowers even the true gain (1.139 against 1.167), because the generator lets treated patients' hazards fall below the population's. A floor is a modelling judgement, not a law of nature. State it, and report results with and without it.

---

## 66.8 Mini-project: the technical summary (45 min)

Write the model's technical summary: structure, verification checks with their results, base case and scenarios. Day 70 builds an Excel replica that must match it.

```r
# Day 66.7 mini-project: the Markov model's technical summary - structure, verification checks, base case,
# scenarios. Day 70 builds the Excel replica from it.
source("r/dm.R")
mt <- read.csv("docs/m6_markov_match.csv"); fr <- read.csv("docs/m6_markov_frontier.csv")
tn <- read.csv("docs/m6_markov_tunnel.csv"); bk <- read.csv("docs/m6_markov_background.csv")
cy <- read.csv("docs/m6_cycle_corrections.csv")
e <- mt[mt$model == "engine", ]; m <- mt[mt$model == "markov_engine_counting", ]
fmt <- function(x) ifelse(is.na(x), "", paste0("$", dollars(x)))
txt <- c("# Renavex cohort Markov model: technical summary (course scenario)", "",
  "*Renavex, its trial and all course values are invented.*", "",
  "## Structure", "",
  "- States: CKD; kidney failure (KF) first year, as 12 monthly tunnel states; KF later; dead.",
  "- Cycle: one month; horizon 35 years; half-cycle correction (trapezoid); costs and QALYs discounted at 1.5% a year.",
  "- Transitions: each month's probabilities from the fitted cumulative hazards of Day 42 (Weibull kidney failure; Gompertz death, shape fixed at 0.0942; death after KF x hazard ratio), for every trial patient's covariates, then averaged (standardization).",
  "- CKD has two competing exits, converted together; the general population's death rate (course life table, by age and sex) is a floor.", "",
  "## Verification", "",
  "| Check | Result |", "|---|---|",
  "| every transition matrix: rows sum to 1, no negatives | checked every cycle (`markov_check` on Day 64; built into the cycle) |",
  sprintf("| matches the Day 42-49 engine when it counts KF the same way | largest difference $%.1e, %.1e QALYs |", max(abs(m$cost - e$cost)), max(abs(m$qaly - e$qaly))),
  sprintf("| tunnel with nothing different = no tunnel | difference $%.1e |", abs(tn$cost_std[2] - tn$cost_std[1])),
  sprintf("| cycle length: monthly vs weekly life-years, standard care | %+.3f years |", cy$ly_error[cy$cycle == "month" & cy$correction == "trapezoid"]), "",
  "## Base case (exact competing exits, no tunnel effects, no floor)", "",
  "| Option | Cost | QALYs | Status | Sequential ICER |", "|---|---:|---:|---|---:|",
  sprintf("| %s | $%s | %.3f | %s | %s |", fr$option, dollars(fr$cost), fr$qaly, fr$status, fmt(fr$icer)), "",
  "## Scenarios", "",
  "| Scenario | Renavex vs standard care | Combination, sequential ICER |", "|---|---:|---:|",
  sprintf("| %s | $%s | %s |", tn$scenario, dollars(tn$icer_renavex_vs_std), fmt(tn$combo_icer)),
  sprintf("| background mortality floor | | %s |", fmt(bk$icer_with[bk$option == "Renavex + SGLT2 inhibitor (generic)"])), "",
  "The first-year death multiplier is a course scenario: the trial's post-KF hazard ratio was estimated mostly from the first years after kidney failure, so applying x1.5 on top of it double counts unless the later rate is lowered.")
writeLines(txt, "docs/m6_markov.md")
cat(sprintf("docs/m6_markov.md written (%d lines)\n", length(txt)))
```

```markdown
# Renavex cohort Markov model: technical summary (course scenario)

*Renavex, its trial and all course values are invented.*

## Structure

- States: CKD; kidney failure (KF) first year, as 12 monthly tunnel states; KF later; dead.
- Cycle: one month; horizon 35 years; half-cycle correction (trapezoid); costs and QALYs discounted at 1.5% a year.
- Transitions: each month's probabilities from the fitted cumulative hazards of Day 42 (Weibull kidney failure; Gompertz death, shape fixed at 0.0942; death after KF x hazard ratio), for every trial patient's covariates, then averaged (standardization).
- CKD has two competing exits, converted together; the general population's death rate (course life table, by age and sex) is a floor.

## Verification

| Check | Result |
|---|---|
| every transition matrix: rows sum to 1, no negatives | checked every cycle (`markov_check` on Day 64; built into the cycle) |
| matches the Day 42-49 engine when it counts KF the same way | largest difference $0.0e+00, 0.0e+00 QALYs |
| tunnel with nothing different = no tunnel | difference $0.0e+00 |
| cycle length: monthly vs weekly life-years, standard care | +0.011 years |

## Base case (exact competing exits, no tunnel effects, no floor)

| Option | Cost | QALYs | Status | Sequential ICER |
|---|---:|---:|---|---:|
| SGLT2 inhibitor (generic) | $223,342 | 8.889 | frontier |  |
| standard care | $224,018 | 8.398 | dominated |  |
| SGLT2 inhibitor (brand) | $230,936 | 8.889 | dominated |  |
| Renavex | $232,410 | 9.300 | extendedly dominated |  |
| Renavex + SGLT2 inhibitor (generic) | $232,539 | 9.798 | frontier | $10,117 |

## Scenarios

| Scenario | Renavex vs standard care | Combination, sequential ICER |
|---|---:|---:|
| no tunnel | $9,312 | $10,117 |
| tunnel, nothing different (verification) | $9,312 | $10,117 |
| + start-up cost $9,000 / year | $8,693 | $ 9,504 |
| + utility loss 0.03 | $8,675 | $ 9,484 |
| + first-year death rate x 1.5 | $9,753 | $10,551 |
| background mortality floor | | $9,950 |

The first-year death multiplier is a course scenario: the trial's post-KF hazard ratio was estimated mostly from the first years after kidney failure, so applying x1.5 on top of it double counts unless the later rate is lowered.
```

> **Why it matters at work:** "the model was verified against an independent implementation and matches to the cent" is the sentence every model's technical report should be able to contain. Agencies and consultancies routinely rebuild a model, often in Excel, to check it. Tunnel states and background mortality are among the first features a reviewer looks for in a lifetime model.
>
> **Where you'll meet this:** Statistics Canada, life tables for Canada, the provinces and territories (tables 13-10-0114 and 13-10-0837); Siebert and colleagues, "State-transition modeling" (ISPOR-SMDM, 2012); the DARTH group's R tutorials on time-dependent cohort state-transition models (*Medical Decision Making*, 2023)

---

## 66.9 Check it in Python (10 min)

```python
"""Day 66: the monthly cohort Markov model (exact competing exits) in numpy, standard care, undiscounted,
from the saved Day 42 parameters and the trial's covariates; compared with R."""

import numpy as np
import pandas as pd

par = pd.read_csv("docs/m5_lifetime_parameters.csv").set_index("parameter").value
tr = pd.read_csv("data/renavex_trial.csv")
age10, egfr10 = (tr.age - 66) / 10, (tr.egfr - 40) / 10
rk = par.kf_scale * np.exp(par.kf_age10 * age10 + par.kf_egfr10 * egfr10).to_numpy()
rd = par.death_rate * np.exp(par.death_age10 * age10 + par.death_egfr10 * egfr10).to_numpy()
dt, n = 1 / 12, 420
ckd, kf = np.ones(len(tr)), np.zeros(len(tr))
alive = [1.0]
for j in range(n):
    t0, t1 = j * dt, (j + 1) * dt
    dk = rk * (t1 ** par.kf_shape - t0 ** par.kf_shape)
    dd = rd / par.b * (np.exp(par.b * t1) - np.exp(par.b * t0))
    stay = np.exp(-dk - dd)
    new_kf = ckd * dk / (dk + dd) * (1 - stay)
    kf = kf * np.exp(-par.hr_after_kf * dd) + new_kf
    ckd = ckd * stay
    alive.append((ckd + kf).mean())
w = np.full(n + 1, dt)
w[[0, -1]] = dt / 2
r = pd.read_csv("docs/m6_markov_undiscounted.csv").iloc[0]
print(f"standard care, life-years: numpy {(w * np.array(alive)).sum():.4f}, R {r.ly:.4f}")
```

```text
standard care, life-years: numpy 12.5992, R 12.5992
```

### 66.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 66: the Renavex Markov model matches the engine; exact exits, tunnel states, background mortality"
```

### Day 66 checklist

- [ ] I handle time since start with a matrix per cycle, and time in a state with tunnel states
- [ ] I verify a model against an independent implementation and explain any remaining difference
- [ ] I verify a new feature by switching it off and recovering the old results
- [ ] I apply a background-mortality floor from a life table at each patient's current age and sex
- [ ] I check tunnel parameters against what the source evidence already contains, to avoid double counting

## Bloc français (30 min)

**Thème : états tunnels et mortalité de fond.**

> Le modèle de Markov reproduit le modèle des jours 42 à 49 au cent près. Des états tunnels représentent la première année de dialyse, avec des coûts de démarrage plus élevés. Le risque de décès ne peut jamais être inférieur à celui de la population générale du même âge et du même sexe, tiré d'une table de mortalité. Ces ajouts changent peu le RCED de la combinaison.

| Français | English |
|---|---|
| l'état tunnel | the tunnel state |
| le temps passé dans l'état | time in state |
| la mortalité de fond (mortalité générale) | background mortality |
| la table de mortalité | the life table |
| le quotient de mortalité (qx) | the probability of dying (qx) |
| l'espérance de vie (ex) | life expectancy (ex) |
| le plancher | the floor |
| la vérification croisée | cross-verification |
| la mise en œuvre indépendante | the independent implementation |
| les coûts de démarrage | start-up costs |
| le double comptage | double counting |
| le résumé technique | the technical summary |

**Exercices**

1. Translate: "With nothing different in the tunnel, the model must reproduce the results without it."
2. Translate: « Le risque de décès est recherché à l'âge actuel du patient, et non à son âge au début du modèle. »
3. In three French sentences, explain why a first-year mortality multiplier may double count.

<details><summary>Réponses</summary>

1. *Si rien ne change dans le tunnel, le modèle doit reproduire les résultats obtenus sans tunnel.*
2. "The death rate is looked up at the patient's current age, not at their age at the start of the model."
3. Example: *Le rapport de risques après l'insuffisance rénale a été estimé surtout pendant les premières années de suivi. Multiplier la première année par 1,5 ajoute un effet qui est déjà en partie inclus. Il faudrait alors réduire le risque des années suivantes pour garder la même moyenne.*

</details>
