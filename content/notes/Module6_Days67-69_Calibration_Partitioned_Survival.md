# DAY 67 — Calibration to External Targets

The Renavex model extrapolates two years of trial follow-up to 35 years. Two of its parameters decide the extrapolation and are barely informed by the trial: how fast the kidney-failure hazard rises (the Weibull shape) and how fast the death hazard rises (the Gompertz shape, taken from Corridor Health's age gradient on Day 14). Today you calibrate both to a long-term registry cohort, then ask the uncomfortable question every calibration should face: did matching the targets make the model more right, or only better at matching the targets?

| Time | Block |
|---|---|
| 0:00 – 0:25 | 67.1 What calibration is for |
| 0:25 – 0:55 | 67.2 Targets and the uncalibrated model |
| 0:55 – 1:10 | Break |
| 1:10 – 1:50 | 67.3 Parameters, goodness of fit, search |
| 1:50 – 2:20 | 67.4 The calibrated model |
| 2:20 – 2:35 | Break |
| 2:35 – 2:55 | 67.5 Does it change the decision? |
| 2:55 – 3:15 | 67.6 Net is not cumulative |
| 3:15 – 3:40 | 67.7 Truth check |
| 3:40 – 4:25 | 67.8 Mini-project: the calibration report |
| 4:25 – 4:45 | 67.9 Check it in Python |
| 4:45 – 5:00 | 67.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 67.1 What calibration is for (25 min)

Calibration chooses values for parameters that cannot be estimated directly, by making the model's outputs reproduce observed data, the **targets**. Vanni and colleagues set out a seven-step approach (*PharmacoEconomics*, 2011). In summary, the steps are:

1. choose the parameters to calibrate;
2. choose the targets;
3. choose a goodness-of-fit measure;
4. choose a search strategy;
5. set acceptance criteria;
6. set a stopping rule;
7. decide how the calibrated values enter the analysis.

Stout and colleagues proposed matching reporting items for calibrated models (*PharmacoEconomics*, 2009). Today's mini-project follows both.

Calibration is not a substitute for estimation. Here, everything the trial *can* tell us is still estimated from the trial, and only the two shapes are calibrated.

---

## 67.2 Targets and the uncalibrated model (30 min)

The targets (`data/calibration_targets.csv`, course data) come from a registry cohort of 5,000 people with CKD, drawn like the trial's patients and followed for 20 years on standard care. They give the cumulative incidence of kidney failure and cumulative mortality at 5, 10, 15 and 20 years. The model's kidney-failure prediction must be the same quantity as the target: kidney failure before death, which `markov_model()` now tracks as `KF_ever`.

```r
# Model predictions for the targets: cumulative incidence of KF (before death) and all-cause mortality by year.
# net = TRUE gives 1 - exp(-H_KF): kidney failure as if nobody died first (Day 67's bug).
model_targets <- function(p, X, years, net = FALSE) {
  m <- markov_model(p, X, horizon = max(years))
  at <- match(round(years * 12), round(m$t * 12))
  kf <- if (net) sapply(years, function(y) mean(1 - exp(-p$kf_scale * exp(drop(as.matrix(X) %*% p$kf_beta)) * y^p$kf_shape))) else m$KF_ever[at]
  rbind(data.frame(target = "kidney_failure", year = years, predicted = kf), data.frame(target = "death", year = years, predicted = m$Dead[at]))
}

# Goodness of fit: multinomial log-likelihood of the events in each interval between target years, for each
# endpoint (the two endpoints are treated as independent, which they are not quite: the same people).
calibration_loglik <- function(pred, targets) {
  sum(sapply(unique(targets$target), function(e) {
    tg <- targets[targets$target == e, ]; pr <- pred[pred$target == e, ]
    pr <- pr[match(tg$year, pr$year), ]
    d <- diff(c(0, tg$events, tg$n[1])); q <- pmax(diff(c(0, pr$predicted, 1)), 1e-12)
    sum(d * log(q))
  }))
}
```

```r
# Day 67.2 (baseline): the calibration targets (a 20-year registry cohort, course data) and what the trial-fitted model
# predicts for the same population on standard care.
source("r/dm.R")
tr <- trial_load(); p <- fit_lifetime(tr)
tg <- read.csv("data/calibration_targets.csv")
ci <- t(mapply(function(e, n) wilson(e, n)[c("low", "high")], tg$events, tg$n))
tg$low <- ci[, 1]; tg$high <- ci[, 2]
X <- everyone(tr, p, 0)
pred <- model_targets(p, X, c(5, 10, 15, 20))
tg$trial_model <- pred$predicted[match(paste(tg$target, tg$year), paste(pred$target, pred$year))]
tg$inside <- tg$trial_model >= tg$low & tg$trial_model <= tg$high
write.csv(tg, "docs/m6_calibration_targets.csv", row.names = FALSE)
cat(sprintf("%-16s%6s%9s%20s%14s%9s\n", "target", "year", "registry", "95% CI", "trial model", "inside"))
for (i in seq_len(nrow(tg))) cat(sprintf("%-16s%6d%9.3f%11.3f - %.3f%14.3f%9s\n", tg$target[i], tg$year[i], tg$proportion[i], tg$low[i], tg$high[i],
                                         tg$trial_model[i], ifelse(tg$inside[i], "yes", "no")))
cat(sprintf("multinomial log-likelihood of the targets under the trial-fitted model: %.1f\n", calibration_loglik(pred, tg)))
```

```text
target            year registry              95% CI   trial model   inside
kidney_failure       5    0.251      0.240 - 0.264         0.230       no
death                5    0.193      0.182 - 0.204         0.184      yes
kidney_failure      10    0.432      0.419 - 0.446         0.390       no
death               10    0.447      0.433 - 0.461         0.424       no
kidney_failure      15    0.531      0.517 - 0.545         0.479       no
death               15    0.684      0.671 - 0.697         0.652       no
kidney_failure      20    0.582      0.569 - 0.596         0.523       no
death               20    0.852      0.842 - 0.862         0.820       no
multinomial log-likelihood of the targets under the trial-fitted model: -15011.0
```

The trial-fitted model is too optimistic everywhere. At 20 years it predicts 52% with kidney failure and 82% dead, against the registry's 58% and 85%. Seven of eight predictions fall outside the targets' 95% intervals.

---

## 67.3 Parameters, goodness of fit, search (40 min)

- **Parameters:** the Weibull shape of kidney failure and the Gompertz shape b of death. At each candidate pair, every other parameter (scales and covariate effects) is refitted to the trial with the shapes held fixed. The calibrated model still describes the trial.
- **Goodness of fit:** a multinomial log-likelihood of the events between target years, for each endpoint. This respects that cumulative targets are not independent of each other. The two endpoints are added as if independent, which is a simplification.
- **Search:** a grid, then Nelder–Mead from the best grid point.
- **Acceptance:** every prediction inside its target's 95% interval.

```r
# ---------------------------------------------------------------- calibration (Day 67)
# Lifetime parameters with the two shapes the trial cannot pin down held fixed: the Weibull shape of the
# kidney-failure hazard and the Gompertz shape of the death hazard. Everything else is refitted to the trial,
# so the calibrated model still fits the trial's two years. hr = the post-KF hazard ratio (shape-free).
fit_anchored <- function(tr, kf_shape, b, hr, covariates = c("rx", "age10", "egfr10")) {
  rhs <- paste(covariates, collapse = " + ")
  kf <- flexsurvreg(as.formula(paste("Surv(t_kf, kf) ~", rhs)), data = tr, dist = "weibullPH",
                    inits = c(kf_shape, 0.05, rep(0, length(covariates))), fixedpars = 1)
  death <- flexsurvreg(as.formula(paste("Surv(t_kf, died_before_kf) ~", rhs)), data = tr, dist = "gompertz",
                       inits = c(b, 0.02, rep(0, length(covariates))), fixedpars = 1)
  list(covariates = covariates, b = b, kf_shape = kf_shape, kf_scale = kf$res["scale", "est"],
       kf_beta = kf$res[covariates, "est"], death_rate = death$res["rate", "est"], death_beta = death$res[covariates, "est"],
       hr_after_kf = hr, loglik_trial = kf$loglik + death$loglik)
}
```

```r
# Goodness of fit: multinomial log-likelihood of the events in each interval between target years, for each
# endpoint (the two endpoints are treated as independent, which they are not quite: the same people).
calibration_loglik <- function(pred, targets) {
  sum(sapply(unique(targets$target), function(e) {
    tg <- targets[targets$target == e, ]; pr <- pred[pred$target == e, ]
    pr <- pr[match(tg$year, pr$year), ]
    d <- diff(c(0, tg$events, tg$n[1])); q <- pmax(diff(c(0, pr$predicted, 1)), 1e-12)
    sum(d * log(q))
  }))
}
```

```r
# Day 67.3-67.5: calibrate the two shapes the trial cannot pin down (Weibull shape of kidney failure, Gompertz
# shape of death) to the registry targets. The other parameters are refitted to the trial at every point.
# Grid search, then Nelder-Mead from the best grid point, then the set of points whose predictions all fall
# inside the targets' 95% intervals.
source("r/dm.R")
tr <- trial_load(); p0 <- fit_lifetime(tr)
tg <- read.csv("docs/m6_calibration_targets.csv")
X <- everyone(tr, p0, 0); yrs <- c(5, 10, 15, 20)
evaluate <- function(shape, b) {
  p <- fit_anchored(tr, shape, b, p0$hr_after_kf)
  pr <- model_targets(p, X, yrs)
  pr <- pr[match(paste(tg$target, tg$year), paste(pr$target, pr$year)), ]
  list(p = p, pred = pr, ll = calibration_loglik(pr, tg), inside = all(pr$predicted >= tg$low & pr$predicted <= tg$high))
}
grid <- expand.grid(kf_shape = seq(0.90, 1.60, by = 0.05), b = seq(0.060, 0.120, by = 0.005))
res <- parallel::mclapply(seq_len(nrow(grid)), function(i) { e <- evaluate(grid$kf_shape[i], grid$b[i]); c(e$ll, e$p$loglik_trial, e$inside) }, mc.cores = 2)
res <- do.call(rbind, res)
grid$loglik_targets <- res[, 1]; grid$loglik_trial <- res[, 2]; grid$inside <- res[, 3] == 1
write.csv(grid, "docs/m6_calibration_grid.csv", row.names = FALSE)
best <- grid[which.max(grid$loglik_targets), ]
cat(sprintf("grid: %d points; best kf_shape %.2f, b %.3f (target log-likelihood %.1f)\n", nrow(grid), best$kf_shape, best$b, best$loglik_targets))
cat(sprintf("points with every prediction inside the targets' 95%% intervals: %d (kf_shape %.2f-%.2f, b %.3f-%.3f)\n", sum(grid$inside),
            min(grid$kf_shape[grid$inside]), max(grid$kf_shape[grid$inside]), min(grid$b[grid$inside]), max(grid$b[grid$inside])))
nm <- optim(c(best$kf_shape, best$b), function(x) -evaluate(x[1], x[2])$ll, method = "Nelder-Mead", control = list(reltol = 1e-8))
e <- evaluate(nm$par[1], nm$par[2])
cat(sprintf("Nelder-Mead: kf_shape %.4f, b %.4f, target log-likelihood %.2f (%d evaluations)\n", nm$par[1], nm$par[2], -nm$value, nm$counts[["function"]]))
cat(sprintf("trial log-likelihood: trial-fitted shapes (%.3f, %.4f) %.2f; calibrated %.2f\n", p0$kf_shape, p0$b,
            evaluate(p0$kf_shape, p0$b)$p$loglik_trial, e$p$loglik_trial))
save_parameters(e$p, "docs/m6_calibrated_parameters.csv")
tg$calibrated <- e$pred$predicted
write.csv(tg, "docs/m6_calibration.csv", row.names = FALSE)
cat(sprintf("\n%-16s%6s%10s%14s%12s\n", "target", "year", "registry", "trial model", "calibrated"))
for (i in seq_len(nrow(tg))) cat(sprintf("%-16s%6d%10.3f%14.3f%12.3f\n", tg$target[i], tg$year[i], tg$proportion[i], tg$trial_model[i], tg$calibrated[i]))
```

```text
grid: 195 points; best kf_shape 1.25, b 0.100 (target log-likelihood -14959.5)
points with every prediction inside the targets' 95% intervals: 2 (kf_shape 1.25-1.25, b 0.100-0.105)
Nelder-Mead: kf_shape 1.2498, b 0.0997, target log-likelihood -14959.46 (47 evaluations)
trial log-likelihood: trial-fitted shapes (1.134, 0.0942) -1803.59; calibrated -1805.06

target            year  registry   trial model  calibrated
kidney_failure       5     0.251         0.230       0.249
death                5     0.193         0.184       0.186
kidney_failure      10     0.432         0.390       0.436
death               10     0.447         0.424       0.441
kidney_failure      15     0.531         0.479       0.535
death               15     0.684         0.652       0.681
kidney_failure      20     0.582         0.523       0.580
death               20     0.852         0.820       0.849
```

---

## 67.4 The calibrated model (30 min)

The calibrated shapes are 1.25 for kidney failure (the trial gave 1.13) and 0.0997 for death (the external value was 0.0942). Every prediction is now within 0.01 of its target. The trial's log-likelihood falls by only 1.5 points: two years of data could not tell these shapes apart, which is exactly why they needed calibrating.

Only 2 of the 195 grid points put every prediction inside the 95% intervals. With 5,000 people the targets are precise, so the accepted region is narrow. Days 72–73 will use the accepted set to represent the shapes' uncertainty in the probabilistic analysis.

```r
# Day 67.4: targets with their 95% intervals against the trial-fitted and calibrated models.
source("r/dm.R")
suppressPackageStartupMessages(library(ggplot2))
tr <- trial_load(); p0 <- fit_lifetime(tr); pc <- load_parameters("docs/m6_calibrated_parameters.csv")
tg <- read.csv("docs/m6_calibration.csv")
X <- everyone(tr, p0, 0)
curves <- do.call(rbind, lapply(list(`trial-fitted` = p0, calibrated = pc), function(p) {
  m <- markov_model(p, X, horizon = 20)
  rbind(data.frame(t = m$t, value = m$KF_ever, target = "kidney_failure"), data.frame(t = m$t, value = m$Dead, target = "death"))
}))
curves$model <- rep(c("trial-fitted", "calibrated"), each = nrow(curves) / 2)
lab <- c(kidney_failure = "Cumulative incidence of kidney failure", death = "Cumulative mortality")
g <- ggplot() + geom_line(data = curves, aes(t, value, linetype = model), colour = "#e5484d", linewidth = 0.9) +
  geom_pointrange(data = tg, aes(year, proportion, ymin = low, ymax = high), colour = "#4f9cf9") +
  facet_wrap(~target, labeller = as_labeller(lab)) +
  labs(x = "Years", y = "Proportion", linetype = NULL, title = "Registry targets (blue, 95% CI) and model predictions") +
  theme_minimal(base_size = 12) + theme(legend.position = "bottom")
ggsave("figures/day67_calibration.png", g, width = 9, height = 4.8, dpi = 110)
cat("figures/day67_calibration.png written\n")
```

![Registry targets and the trial-fitted and calibrated models](figures/day67_calibration.png)

**Try it (15 min).** Calibrate to the 5- and 10-year targets only, and use the 15- and 20-year targets as a test.

<details><summary>Solution</summary>

```r
# Day 67 Try it: calibrate to the 5- and 10-year targets only, then predict 15 and 20 years (held out).
source("r/dm.R")
tr <- trial_load(); p0 <- fit_lifetime(tr)
tg <- read.csv("docs/m6_calibration_targets.csv"); X <- everyone(tr, p0, 0)
pc <- load_parameters("docs/m6_calibrated_parameters.csv")
short <- tg[tg$year <= 10, ]
obj <- function(x) -calibration_loglik(model_targets(fit_anchored(tr, x[1], x[2], p0$hr_after_kf), X, c(5, 10)), short)
nm <- optim(c(p0$kf_shape, p0$b), obj, method = "Nelder-Mead", control = list(reltol = 1e-8))
p10 <- fit_anchored(tr, nm$par[1], nm$par[2], p0$hr_after_kf)
cat(sprintf("calibrated to years 5-10: kf_shape %.3f, b %.4f (all targets: %.3f, %.4f)\n", nm$par[1], nm$par[2], pc$kf_shape, pc$b))
pr <- model_targets(p10, X, c(15, 20))
for (i in seq_len(nrow(pr))) { r <- tg[tg$target == pr$target[i] & tg$year == pr$year[i], ]
  cat(sprintf("held out: %-15s year %d: predicted %.3f, registry %.3f (95%% CI %.3f-%.3f) %s\n", pr$target[i], pr$year[i], pr$predicted[i],
              r$proportion, r$low, r$high, ifelse(pr$predicted[i] >= r$low & pr$predicted[i] <= r$high, "inside", "outside"))) }
```

```text
calibrated to years 5-10: kf_shape 1.239, b 0.1026 (all targets: 1.250, 0.0997)
held out: kidney_failure  year 15: predicted 0.528, registry 0.531 (95% CI 0.517-0.545) inside
held out: kidney_failure  year 20: predicted 0.572, registry 0.582 (95% CI 0.569-0.596) inside
held out: death           year 15: predicted 0.686, registry 0.684 (95% CI 0.671-0.697) inside
held out: death           year 20: predicted 0.855, registry 0.852 (95% CI 0.842-0.862) inside
```

Calibrated on ten years, the model predicts all four held-out targets within their intervals. That is external validation of the calibration itself: targets used for fitting cannot also be used to show the fit is good. If a registry gives enough targets, hold some back.

</details>

---

## 67.5 Does it change the decision? (20 min)

```r
# Day 67.6: does calibration change the decision? The five options (reference case, 1.5%) with the
# trial-fitted and the calibrated parameters.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p0 <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
pc <- load_parameters("docs/m6_calibrated_parameters.csv")
o <- read_options()
out <- lapply(list(trial = p0, calibrated = pc), function(p) {
  r <- markov_options(tr, p, o, u, k); f <- frontier(r)
  r0 <- markov_options(tr, p, rwe_options(), u, k, rate = 0)
  list(f = f, ly = r0$ly, gain = r0$qaly[2] - r0$qaly[1], ren = (r$cost[4] - r$cost[1]) / (r$qaly[4] - r$qaly[1]))
})
rows <- do.call(rbind, lapply(names(out), function(n) { x <- out[[n]]
  data.frame(parameters = n, ly_standard = x$ly[1], ly_renavex = x$ly[2], qaly_gain_undisc = x$gain, icer_renavex_vs_std = x$ren,
             combo_icer = x$f$icer[x$f$option == "Renavex + SGLT2 inhibitor (generic)"],
             frontier = paste(x$f$option[x$f$status == "frontier"], collapse = " > ")) }))
write.csv(rows, "docs/m6_calibration_results.csv", row.names = FALSE)
for (i in 1:2) cat(sprintf("%-11s life-years %.2f / %.2f (undiscounted); QALY gain %.3f; Renavex vs standard $%s; combination $%s per QALY\n            frontier: %s\n",
                           rows$parameters[i], rows$ly_standard[i], rows$ly_renavex[i], rows$qaly_gain_undisc[i], dollars(rows$icer_renavex_vs_std[i]),
                           dollars(rows$combo_icer[i]), rows$frontier[i]))
```

```text
trial       life-years 12.60 / 13.90 (undiscounted); QALY gain 1.131; Renavex vs standard $9,312; combination $10,117 per QALY
            frontier: SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic)
calibrated  life-years 12.05 / 13.29 (undiscounted); QALY gain 1.078; Renavex vs standard $9,999; combination $10,287 per QALY
            frontier: standard care > SGLT2 inhibitor (generic) > Renavex + SGLT2 inhibitor (generic)
```

Calibration shortens life expectancy by half a year and lowers the QALY gain from 1.131 to 1.078. The combination's ICER moves from $10,117 to $10,287 per QALY. Standard care rejoins the frontier, because the generic SGLT2 inhibitor no longer saves money. The decision is unchanged: the combination at any threshold from about $10,300.

---

## 67.6 Net is not cumulative (20 min)

**Bug of the day.** The model's kidney-failure prediction is computed as 1 − exp(−H_KF(t)), the net probability of kidney failure as if nobody died first. It is then calibrated to the registry's cumulative incidence.

```r
# Day 67.7 bug of the day: the model's kidney-failure prediction taken as 1 - exp(-H_KF(t)), the net
# probability as if nobody died first, and calibrated to the registry's cumulative incidence.
source("r/dm.R")
tr <- trial_load(); p0 <- fit_lifetime(tr)
tg <- read.csv("docs/m6_calibration_targets.csv"); X <- everyone(tr, p0, 0)
pc <- load_parameters("docs/m6_calibrated_parameters.csv")
obj <- function(x, net) {
  p <- fit_anchored(tr, x[1], x[2], p0$hr_after_kf)
  -calibration_loglik(model_targets(p, X, c(5, 10, 15, 20), net = net), tg)
}
nm <- optim(c(pc$kf_shape, pc$b), obj, net = TRUE, method = "Nelder-Mead", control = list(reltol = 1e-8))
cat(sprintf("calibrated with net incidence (bug): kf_shape %.3f, b %.4f\n", nm$par[1], nm$par[2]))
cat(sprintf("calibrated correctly:                kf_shape %.3f, b %.4f\n", pc$kf_shape, pc$b))
pb <- fit_anchored(tr, nm$par[1], nm$par[2], p0$hr_after_kf)
a <- model_targets(pb, X, c(5, 10, 15, 20)); n <- model_targets(pb, X, c(5, 10, 15, 20), net = TRUE)
for (y in c(10, 20)) cat(sprintf("year %d kidney failure: registry %.3f; bug's net prediction %.3f; the same parameters' real cumulative incidence %.3f\n",
                                 y, tg$proportion[tg$target == "kidney_failure" & tg$year == y], n$predicted[n$target == "kidney_failure" & n$year == y],
                                 a$predicted[a$target == "kidney_failure" & a$year == y]))
```

```text
calibrated with net incidence (bug): kf_shape 0.936, b 0.1186
calibrated correctly:                kf_shape 1.250, b 0.0997
year 10 kidney failure: registry 0.432; bug's net prediction 0.369; the same parameters' real cumulative incidence 0.313
year 20 kidney failure: registry 0.582; bug's net prediction 0.577; the same parameters' real cumulative incidence 0.402
```

The net probability is always higher than the cumulative incidence, so to match the registry the bug flattens the kidney-failure hazard (shape 0.94). It then compensates with a steeper death hazard. The model "fits" the targets, but its real cumulative incidence of kidney failure at 20 years is 0.40 against the registry's 0.58. Day 15's lesson applies to calibration too: a model output and a target must be the same quantity.

---

## 67.7 Truth check (25 min)

```r
# Day 67 truth check: calibrated shapes vs the generator's (kidney failure 1.25, death 0.085 per year), the
# targets' fit under the true parameters (the best any model could do), and the QALY gain.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p0 <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
pc <- load_parameters("docs/m6_calibrated_parameters.csv"); ti <- true_inputs(tr)
tg <- read.csv("docs/m6_calibration_targets.csv"); X <- everyone(tr, p0, 0)
cat(sprintf("kidney-failure shape: trial-fitted %.3f, calibrated %.3f, truth %.2f\n", p0$kf_shape, pc$kf_shape, ti$p$kf_shape))
cat(sprintf("death shape (b):      external %.4f, calibrated %.4f, truth %.3f\n", p0$b, pc$b, ti$p$b))
for (nm in c("trial-fitted", "calibrated", "true parameters")) {
  p <- switch(nm, `trial-fitted` = p0, calibrated = pc, `true parameters` = ti$p)
  cat(sprintf("target log-likelihood, %-16s %.1f\n", nm, calibration_loglik(model_targets(p, X, c(5, 10, 15, 20)), tg)))
}
g <- sapply(list(p0, pc, ti$p), function(p) { r <- markov_options(tr, p, rwe_options(), ti$u, ti$k, rate = 0); r$qaly[2] - r$qaly[1] })
cat(sprintf("QALY gain (true utilities and costs, undiscounted): trial-fitted %.3f, calibrated %.3f, truth %.3f\n", g[1], g[2], g[3]))
# why b overshoots: the trial's post-KF hazard ratio (2.85) is below the truth's (3.5); recalibrate with 3.5
obj <- function(x) -calibration_loglik(model_targets(fit_anchored(tr, x[1], x[2], 3.5), X, c(5, 10, 15, 20)), tg)
nm <- optim(c(pc$kf_shape, pc$b), obj, method = "Nelder-Mead", control = list(reltol = 1e-8))
cat(sprintf("recalibrated with the post-KF hazard ratio at its true 3.5 (instead of %.2f): kf_shape %.3f, b %.4f\n", p0$hr_after_kf, nm$par[1], nm$par[2]))
```

```text
kidney-failure shape: trial-fitted 1.134, calibrated 1.250, truth 1.25
death shape (b):      external 0.0942, calibrated 0.0997, truth 0.085
target log-likelihood, trial-fitted     -15011.0
target log-likelihood, calibrated       -14959.5
target log-likelihood, true parameters  -14962.0
QALY gain (true utilities and costs, undiscounted): trial-fitted 1.127, calibrated 1.073, truth 1.167
recalibrated with the post-KF hazard ratio at its true 3.5 (instead of 2.85): kf_shape 1.238, b 0.0917
```

Calibration recovers the true kidney-failure shape (1.25) exactly, and fits the targets slightly better than the true parameters do (−14,959.5 against −14,962.0), within sampling noise. Yet the calibrated QALY gain (1.073) is *further* from the truth (1.167) than the trial-fitted one (1.127). Why? The death shape overshoots (0.0997 against a true 0.085). It is compensating for another error: the trial's post-kidney-failure hazard ratio (2.85) is below the truth's 3.5. Set the hazard ratio to 3.5, recalibrate, and b falls to 0.092.

Targets on standard care constrain total mortality, not how it divides between before and after kidney failure. Calibrated parameters can absorb errors in parameters that were *not* calibrated. This is the identifiability problem. The defence is to calibrate parameters jointly when the targets can separate them, and to report results with and without calibration.

---

## 67.8 Mini-project: the calibration report (45 min)

```r
# Day 67.8 mini-project: the calibration report, organised by the reporting items Stout and colleagues
# proposed for calibrated models (targets, parameters, goodness of fit, search, acceptance, stopping, use).
source("r/dm.R")
tg <- read.csv("docs/m6_calibration.csv"); gr <- read.csv("docs/m6_calibration_grid.csv")
pc <- load_parameters("docs/m6_calibrated_parameters.csv"); rs <- read.csv("docs/m6_calibration_results.csv")
txt <- c("# Calibration of the Renavex Markov model (course scenario)", "",
  "*The registry cohort, Renavex and its trial are invented.*", "",
  "| Item | This calibration |", "|---|---|",
  "| Targets | Registry cohort of 5,000 people with CKD like the trial's, standard care, 20 years: cumulative incidence of kidney failure and all-cause mortality at 5, 10, 15, 20 years |",
  "| Why calibrate | The trial's two years cannot tell how fast hazards rise: the Weibull shape of kidney failure and the Gompertz shape of death |",
  "| Parameters calibrated | kf_shape and b; all other parameters refitted to the trial at each point, so the model still fits the trial |",
  "| Goodness of fit | Multinomial log-likelihood of events between target years, each endpoint |",
  sprintf("| Search | Grid of %d points (kf_shape 0.90-1.60, b 0.060-0.120), then Nelder-Mead from the best point |", nrow(gr)),
  sprintf("| Acceptance | All eight predictions inside the targets' 95%% Wilson intervals: %d grid points |", sum(gr$inside)),
  "| Stopping rule | Nelder-Mead relative tolerance 1e-8 |",
  sprintf("| Result | kf_shape %.3f, b %.4f |", pc$kf_shape, pc$b),
  "| Use | Base case uses the best fit; the accepted set feeds the probabilistic analysis (Days 72-73) |", "",
  "## Fit", "", "| Target | Year | Registry (95% CI) | Trial-fitted model | Calibrated |", "|---|---:|---:|---:|---:|",
  sprintf("| %s | %d | %.3f (%.3f-%.3f) | %.3f | %.3f |", tg$target, tg$year, tg$proportion, tg$low, tg$high, tg$trial_model, tg$calibrated), "",
  "## Effect on results (1.5%)", "", "| Parameters | Life-years, standard care (undiscounted) | QALY gain (undiscounted) | Combination, sequential ICER |", "|---|---:|---:|---:|",
  sprintf("| %s | %.2f | %.3f | $%s |", rs$parameters, rs$ly_standard, rs$qaly_gain_undisc, dollars(rs$combo_icer)), "",
  "## Limitations", "",
  "- The registry population is assumed to resemble the trial's (age about 66, eGFR 25-60); a different case mix would bias the calibrated shapes.",
  "- The two endpoints' likelihoods are added as if independent; they come from the same people.",
  "- Only two parameters are calibrated; the post-KF hazard ratio is taken from the trial.")
writeLines(txt, "docs/m6_calibration.md")
cat(sprintf("docs/m6_calibration.md written (%d lines)\n", length(txt)))
```

```markdown
# Calibration of the Renavex Markov model (course scenario)

*The registry cohort, Renavex and its trial are invented.*

| Item | This calibration |
|---|---|
| Targets | Registry cohort of 5,000 people with CKD like the trial's, standard care, 20 years: cumulative incidence of kidney failure and all-cause mortality at 5, 10, 15, 20 years |
| Why calibrate | The trial's two years cannot tell how fast hazards rise: the Weibull shape of kidney failure and the Gompertz shape of death |
| Parameters calibrated | kf_shape and b; all other parameters refitted to the trial at each point, so the model still fits the trial |
| Goodness of fit | Multinomial log-likelihood of events between target years, each endpoint |
| Search | Grid of 195 points (kf_shape 0.90-1.60, b 0.060-0.120), then Nelder-Mead from the best point |
| Acceptance | All eight predictions inside the targets' 95% Wilson intervals: 2 grid points |
| Stopping rule | Nelder-Mead relative tolerance 1e-8 |
| Result | kf_shape 1.250, b 0.0997 |
| Use | Base case uses the best fit; the accepted set feeds the probabilistic analysis (Days 72-73) |

## Fit

| Target | Year | Registry (95% CI) | Trial-fitted model | Calibrated |
|---|---:|---:|---:|---:|
| kidney_failure | 5 | 0.251 (0.240-0.264) | 0.230 | 0.249 |
| death | 5 | 0.193 (0.182-0.204) | 0.184 | 0.186 |
| kidney_failure | 10 | 0.432 (0.419-0.446) | 0.390 | 0.436 |
| death | 10 | 0.447 (0.433-0.461) | 0.424 | 0.441 |
| kidney_failure | 15 | 0.531 (0.517-0.545) | 0.479 | 0.535 |
| death | 15 | 0.684 (0.671-0.697) | 0.652 | 0.681 |
| kidney_failure | 20 | 0.582 (0.569-0.596) | 0.523 | 0.580 |
| death | 20 | 0.852 (0.842-0.862) | 0.820 | 0.849 |

## Effect on results (1.5%)

| Parameters | Life-years, standard care (undiscounted) | QALY gain (undiscounted) | Combination, sequential ICER |
|---|---:|---:|---:|
| trial | 12.60 | 1.131 | $10,117 |
| calibrated | 12.05 | 1.078 | $10,287 |

## Limitations

- The registry population is assumed to resemble the trial's (age about 66, eGFR 25-60); a different case mix would bias the calibrated shapes.
- The two endpoints' likelihoods are added as if independent; they come from the same people.
- Only two parameters are calibrated; the post-KF hazard ratio is taken from the trial.
```

> **Why it matters at work:** calibration is routine in screening, infectious-disease and chronic-disease models, and reviewers ask exactly the questions in this report: which targets, which parameters, how the fit was measured and what was accepted. In Canadian practice, registry data from ICES, CIHI's Canadian Organ Replacement Register or provincial cohorts often supply the long-term targets a trial cannot.
>
> **Where you'll meet this:** Vanni and colleagues, "Calibrating models in economic evaluation: a seven-step approach" (*PharmacoEconomics* 2011); Stout and colleagues on calibration reporting (*PharmacoEconomics* 2009); the ISPOR-SMDM report on parameter estimation and uncertainty (2012)

---

## 67.9 Check it in Python (20 min)

```python
"""Day 67: Wilson intervals and the multinomial log-likelihood of the calibrated predictions, recomputed."""

import math

import numpy as np
import pandas as pd

c = pd.read_csv("docs/m6_calibration.csv")
z = 1.959964
p, n = c.events / c.n, c.n
centre = (p + z**2 / (2 * n)) / (1 + z**2 / n)
half = z * np.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / (1 + z**2 / n)
print(f"largest difference from R's Wilson limits: {max((centre - half - c.low).abs().max(), (centre + half - c.high).abs().max()):.1e}")
for col in ("trial_model", "calibrated"):
    ll = 0.0
    for e, g in c.groupby("target"):
        g = g.sort_values("year")
        d = np.diff(np.r_[0, g.events, g.n.iloc[0]])
        q = np.diff(np.r_[0, g[col], 1])
        ll += float((d * np.log(q)).sum())
    print(f"target log-likelihood, {col}: {ll:.2f}")
```

```text
largest difference from R's Wilson limits: 2.5e-07
target log-likelihood, trial_model: -15010.98
target log-likelihood, calibrated: -14959.46
```

### 67.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 67: calibrate the kidney-failure and death shapes to registry targets; identifiability"
```

### Day 67 checklist

- [ ] I choose which parameters to calibrate, and keep estimating from data whatever data can estimate
- [ ] I make model outputs and targets the same quantity (cumulative incidence, not net probability)
- [ ] I measure fit with a likelihood, search a grid then refine, and set acceptance criteria in advance
- [ ] I hold back targets to validate a calibration
- [ ] I check whether calibrated parameters are compensating for errors elsewhere in the model

## Bloc français (30 min)

**Thème : l'étalonnage du modèle.**

> L'essai ne dure que deux ans ; il ne permet pas de savoir à quelle vitesse les risques augmentent. Nous avons donc étalonné deux paramètres de forme sur une cohorte de registre suivie pendant 20 ans. Le modèle étalonné reproduit les cibles, mais l'un des paramètres compense une erreur ailleurs dans le modèle.

| Français | English |
|---|---|
| l'étalonnage (le calage) | calibration |
| la cible d'étalonnage | the calibration target |
| la qualité de l'ajustement | goodness of fit |
| la vraisemblance | the likelihood |
| la recherche par grille | grid search |
| l'algorithme du simplexe (Nelder-Mead) | the Nelder–Mead algorithm |
| le critère d'acceptation | the acceptance criterion |
| la règle d'arrêt | the stopping rule |
| l'incidence cumulée | cumulative incidence |
| l'identifiabilité | identifiability |
| la validation externe | external validation |
| le paramètre de forme | the shape parameter |

**Exercices**

1. Translate: "Targets used to calibrate a model cannot also be used to validate it."
2. Translate: « La probabilité nette est toujours plus élevée que l'incidence cumulée. »
3. In three French sentences, explain why the calibrated model's QALY gain moved away from the truth.

<details><summary>Réponses</summary>

1. *Les cibles utilisées pour étalonner un modèle ne peuvent pas servir aussi à le valider.*
2. "The net probability is always higher than the cumulative incidence."
3. Example: *Le rapport de risques de décès après l'insuffisance rénale est sous-estimé par l'essai. Le paramètre de forme du décès, étalonné sur la mortalité totale, augmente pour compenser. Le modèle reproduit les cibles, mais le gain d'AVAQ s'éloigne de la vraie valeur.*

</details>

---

# DAY 68 — Partitioned Survival Models

Day 61 met the partitioned survival model (PSM) as one of four structures. Today you build it the way most oncology submissions do. You fit overall survival (OS) and kidney-failure-free survival (KFS) with six standard distributions each, choose by fit statistics, and partition the cohort between the curves. Then you run the checks that agencies run. The model chosen by AIC turns out to let people with CKD outlive the general population. The range across reasonable curve choices runs from Renavex saving money to $46,000 per QALY.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 68.1 Three states from two curves |
| 0:25 – 1:05 | 68.2 Six distributions, two endpoints |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 68.3 Extrapolation |
| 1:50 – 2:20 | 68.4 The PSM by AIC |
| 2:20 – 2:35 | Break |
| 2:35 – 3:00 | 68.5 Thirty-six pairings |
| 3:00 – 3:20 | 68.6 Curves that cross |
| 3:20 – 3:45 | 68.7 Truth check |
| 3:45 – 4:30 | 68.8 Mini-project: the curve-selection report |
| 4:30 – 4:45 | 68.9 Check it in Python |
| 4:45 – 5:00 | 68.10 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 68.1 Three states from two curves (25 min)

A PSM needs two survival curves per arm:

- CKD = KFS(t);
- kidney failure = OS(t) − KFS(t);
- dead = 1 − OS(t).

Time in each state is the area between curves. No transition is ever modelled, and the curves are fitted separately. That makes PSMs quick to build from published Kaplan–Meier curves, without patient-level data, and explains why they dominate oncology appraisals (with progression-free survival in place of KFS).

```r
# ---------------------------------------------------------------- partitioned survival (Days 68-69)
# Survival for each patient (rows of X) at times t from any flexsurv fit: covariates act on the
# distribution's location parameter, on its transformed scale.
flex_surv_matrix <- function(fit, X, t) {
  dl <- fit$dlist; pars <- dl$pars; loc <- dl$location; est <- fit$res[, "est"]
  cv <- setdiff(rownames(fit$res), pars)
  xb <- if (length(cv)) drop(as.matrix(X[cv]) %*% est[cv]) else rep(0, nrow(X))
  i <- match(loc, pars)
  locv <- dl$inv.transforms[[i]](dl$transforms[[i]](est[[loc]]) + xb)
  args <- lapply(pars, function(pp) if (pp == loc) rep(locv, times = length(t)) else unname(est[[pp]]))
  names(args) <- pars
  matrix(do.call(fit$dfns$p, c(list(q = rep(t, each = nrow(X)), lower.tail = FALSE), args)), nrow(X))
}
```

---

## 68.2 Six distributions, two endpoints (40 min)

NICE DSU Technical Support Document 14 (Day 14) is the standard method. Fit the common parametric distributions, compare them by AIC and BIC, look at the fit to the Kaplan–Meier curve, and judge the plausibility of each extrapolation. Each model here has treatment, age and eGFR as covariates, and the curves are standardized over the trial's patients.

```r
PSM_DISTS <- c("exp", "weibull", "gompertz", "llogis", "lnorm", "gengamma")

# Fit one endpoint ("os" or "kfs") with one distribution; covariates rx + age10 + egfr10.
psm_endpoint <- function(tr, endpoint, dist) {
  d <- tr; d$kf_or_death <- d$kf | d$died_before_kf
  f <- if (endpoint == "os") Surv(t_end, died) ~ rx + age10 + egfr10 else Surv(t_kf, kf_or_death) ~ rx + age10 + egfr10
  flexsurvreg(f, data = d, dist = dist)
}

# Standardized curves (mean over the trial's patients) for both arms on a monthly grid.
psm_curves <- function(fits, tr, horizon = HORIZON, dt = 1 / 12) {
  t <- seq(0, horizon, by = dt)
  out <- lapply(c(standard = 0, renavex = 1), function(rx) {
    X <- tr[c("rx", "age10", "egfr10")]; X$rx <- rx
    data.frame(t = t, os = colMeans(flex_surv_matrix(fits$os, X, t)), kfs = colMeans(flex_surv_matrix(fits$kfs, X, t)))
  })
  out
}
```

```r
# Day 68.2-68.3: fit overall survival (OS) and kidney-failure-free survival (KFS) with six distributions each
# (covariates rx + age + eGFR), compare AIC and BIC, and extrapolate each to 35 years, standardized over
# the trial's patients. Only aggregate curves are saved.
source("r/dm.R")
tr <- trial_load()
aic <- list(); cur <- list()
for (e in c("os", "kfs")) for (d in PSM_DISTS) {
  f <- tryCatch(psm_endpoint(tr, e, d), error = function(err) NULL)
  if (is.null(f)) { cat(sprintf("%s %s: did not converge\n", e, d)); next }
  aic[[length(aic) + 1]] <- data.frame(endpoint = e, dist = d, k = f$npars, loglik = f$loglik, aic = f$AIC, bic = -2 * f$loglik + f$npars * log(nrow(tr)))
  t <- seq(0, HORIZON, by = 1 / 12)
  for (rx in 0:1) { X <- tr[c("rx", "age10", "egfr10")]; X$rx <- rx
    cur[[length(cur) + 1]] <- data.frame(endpoint = e, dist = d, arm = c("standard", "renavex")[rx + 1], t = t, s = colMeans(flex_surv_matrix(f, X, t))) }
}
a <- do.call(rbind, aic)
a$d_aic <- ave(a$aic, a$endpoint, FUN = function(x) x - min(x)); a$d_bic <- ave(a$bic, a$endpoint, FUN = function(x) x - min(x))
cv <- do.call(rbind, cur)
a$mean_35 <- sapply(seq_len(nrow(a)), function(i) { x <- cv[cv$endpoint == a$endpoint[i] & cv$dist == a$dist[i] & cv$arm == "standard", ]
  area(x$t, x$s) })
a$s_10 <- sapply(seq_len(nrow(a)), function(i) cv$s[cv$endpoint == a$endpoint[i] & cv$dist == a$dist[i] & cv$arm == "standard" & abs(cv$t - 10) < 1e-9])
write.csv(a, "docs/m6_psm_aic.csv", row.names = FALSE)
write.csv(cv, "docs/m6_psm_curves.csv", row.names = FALSE)
cat(sprintf("%-6s%-10s%4s%10s%9s%9s%10s%14s\n", "", "dist", "k", "AIC", "dAIC", "dBIC", "S(10 y)", "mean, 35 y"))
for (i in seq_len(nrow(a))) cat(sprintf("%-6s%-10s%4d%10.1f%9.1f%9.1f%10.3f%14.2f\n", toupper(a$endpoint[i]), a$dist[i], a$k[i], a$aic[i], a$d_aic[i], a$d_bic[i], a$s_10[i], a$mean_35[i]))
cat("(S(10 y) and the 35-year restricted mean are for standard care, standardized over the trial's patients)\n")
```

```text
      dist         k       AIC     dAIC     dBIC   S(10 y)    mean, 35 y
OS    exp          4    1631.5      0.0      0.0     0.738         22.29
OS    weibull      5    1633.5      2.0      8.0     0.735         22.11
OS    gompertz     5    1631.6      0.1      6.1     0.593         12.38
OS    llogis       5    1635.4      3.9      9.9     0.757         23.77
OS    lnorm        5    1647.5     16.0     22.0     0.809         26.68
OS    gengamma     6    1633.6      2.1     14.1     0.698         19.62
KFS   exp          4    3084.3      1.4      0.0     0.461         12.49
KFS   weibull      5    3084.7      1.8      6.4     0.430         11.48
KFS   gompertz     5    3082.9      0.0      4.6     0.281          7.32
KFS   llogis       5    3088.1      5.2      9.8     0.502         14.93
KFS   lnorm        5    3112.6     29.7     34.3     0.591         18.51
KFS   gengamma     6    3084.4      1.5     12.1     0.308          8.05
(S(10 y) and the 35-year restricted mean are for standard care, standardized over the trial's patients)
```

For OS, the exponential and the Gompertz (with its shape now free, not anchored as on Day 61) are within 0.1 AIC points. The Weibull, generalized gamma and log-logistic are within 4. By the usual rule of thumb, all five "fit equally well". Yet at 10 years they predict between 59% and 76% of standard-care patients alive, and their 35-year restricted means run from 12.4 to 23.8 years.

---

## 68.3 Extrapolation (30 min)

```r
# Day 68.3: six extrapolations of overall survival on standard care, with the trial's Kaplan-Meier curve.
source("r/dm.R")
suppressPackageStartupMessages(library(ggplot2))
tr <- trial_load(); cv <- read.csv("docs/m6_psm_curves.csv")
km <- survfit(Surv(t_end, died) ~ 1, data = tr[tr$rx == 0, ])
k <- data.frame(t = c(0, km$time), s = c(1, km$surv))
x <- cv[cv$endpoint == "os" & cv$arm == "standard", ]
g <- ggplot(x, aes(t, s, colour = dist)) + geom_line(linewidth = 0.8) + geom_step(data = k, aes(t, s), colour = "black", inherit.aes = FALSE, linewidth = 0.7) +
  labs(x = "Years", y = "Overall survival, standard care", colour = "Distribution",
       title = "Same trial, six extrapolations: they agree for 3 years and part afterwards") + theme_minimal(base_size = 12)
ggsave("figures/day68_curves.png", g, width = 9, height = 5, dpi = 110)
cat("figures/day68_curves.png written\n")
```

![Six extrapolations of overall survival, standard care, with the trial's Kaplan–Meier curve](figures/day68_curves.png)

All six curves sit on the Kaplan–Meier curve for three years. AIC measures fit to those three years only. The choice that matters is made in the 32 years without data, where only external evidence and plausibility can help.

**Try it (15 min).** Does any OS curve let people with CKD outlive the general population of the same ages and sexes? Use the course life table.

<details><summary>Solution</summary>

```r
# Day 68 Try it: does any OS extrapolation let people with CKD outlive the general population of the same age
# and sex? Compare each OS curve with the life table's survival for the same patients (standardized).
source("r/dm.R")
tr <- trial_load(); cv <- read.csv("docs/m6_psm_curves.csv"); lt <- read.csv("data/life_table_course.csv")
t <- seq(0, HORIZON, by = 1 / 12)
S <- sapply(seq_len(nrow(tr)), function(i) {
  q <- lt$qx[lt$sex == tr$sex[i]][pmin(tr$age[i] + 0:35, 110) + 1]
  H <- c(0, cumsum(-log(1 - pmin(q, 0.999999))))
  exp(-approx(0:36, H, xout = t)$y)
})
pop <- rowMeans(S)
cat(sprintf("general population, same ages and sexes: survival 10 y %.3f, 20 y %.3f; mean over 35 years %.2f\n", pop[t == 10], pop[t == 20], area(t, pop)))
for (d in unique(cv$dist[cv$endpoint == "os"])) {
  x <- cv[cv$endpoint == "os" & cv$dist == d & cv$arm == "standard", ]
  above <- x$t[x$s > pop + 1e-9 & x$t > 0]
  cat(sprintf("OS %-9s mean %.2f; %s\n", d, area(x$t, x$s), if (length(above)) sprintf("ABOVE the general population from year %.1f", min(above)) else "below the general population throughout"))
}
```

```text
general population, same ages and sexes: survival 10 y 0.786, 20 y 0.487; mean over 35 years 19.60
OS exp       mean 22.29; ABOVE the general population from year 14.8
OS weibull   mean 22.11; ABOVE the general population from year 15.2
OS gompertz  mean 12.38; below the general population throughout
OS llogis    mean 23.77; ABOVE the general population from year 12.5
OS lnorm     mean 26.68; ABOVE the general population from year 8.4
OS gengamma  mean 19.62; ABOVE the general population from year 21.2
```

Five of six curves, including the AIC choice (exponential), cross *above* the general population's survival, the exponential from year 15. Only the Gompertz stays below throughout. In practice, a curve that predicts patients with a chronic disease outliving the general population is ruled out, however well it fits the trial.

</details>

---

## 68.4 The PSM by AIC (30 min)

```r
# Partition: CKD = KFS, KF = OS - KFS (KFS capped at OS unless cap = FALSE), dead = 1 - OS; then the same
# life-years, QALYs and costs as the Markov model (trapezoid, discounting).
psm_results <- function(cv, o, u, k, rate = 0, cap = TRUE) {
  dt <- cv$t[2] - cv$t[1]
  kfs <- if (cap) pmin(cv$kfs, cv$os) else cv$kfs
  m <- data.frame(t = cv$t, CKD = kfs, KF_first = 0, KF_later = cv$os - kfs, Dead = 1 - cv$os)
  markov_outcomes(m, o, u, k, rate)
}
```

```r
# Day 68.4-68.5: the partitioned survival model with the AIC-preferred curves, then every pairing of OS and KFS
# curves (structural uncertainty in curve choice).
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); u <- state_utilities(v); k <- state_costs(v)
a <- read.csv("docs/m6_psm_aic.csv"); cv <- read.csv("docs/m6_psm_curves.csv")
o <- rwe_options()
curve <- function(os, kfs, arm) { x <- cv[cv$endpoint == "os" & cv$dist == os & cv$arm == arm, ]
  data.frame(t = x$t, os = x$s, kfs = cv$s[cv$endpoint == "kfs" & cv$dist == kfs & cv$arm == arm]) }
run <- function(os, kfs, rate) do.call(rbind, lapply(1:2, function(i) psm_results(curve(os, kfs, c("standard", "renavex")[i]), o[i, ], u, k, rate)))
best_os <- a$dist[a$endpoint == "os"][which.min(a$aic[a$endpoint == "os"])]; best_kfs <- a$dist[a$endpoint == "kfs"][which.min(a$aic[a$endpoint == "kfs"])]
r0 <- run(best_os, best_kfs, 0); r1 <- run(best_os, best_kfs, 0.015)
cat(sprintf("AIC-preferred curves: OS %s, KFS %s\n", best_os, best_kfs))
cat(sprintf("undiscounted: life-years %.2f / %.2f (without KF %.2f / %.2f, with KF %.2f / %.2f); QALY gain %.3f\n", r0$ly[1], r0$ly[2],
            r0$ly_no_kf[1], r0$ly_no_kf[2], r0$ly_kf[1], r0$ly_kf[2], r0$qaly[2] - r0$qaly[1]))
cat(sprintf("1.5%%: cost $%s vs $%s; QALYs %.3f vs %.3f; ICER $%s per QALY\n", dollars(r1$cost[1]), dollars(r1$cost[2]), r1$qaly[1], r1$qaly[2],
            dollars((r1$cost[2] - r1$cost[1]) / (r1$qaly[2] - r1$qaly[1]))))
g <- expand.grid(os = PSM_DISTS, kfs = PSM_DISTS, stringsAsFactors = FALSE)
g <- g[g$os %in% a$dist[a$endpoint == "os"] & g$kfs %in% a$dist[a$endpoint == "kfs"], ]
for (i in seq_len(nrow(g))) { x0 <- run(g$os[i], g$kfs[i], 0); x1 <- run(g$os[i], g$kfs[i], 0.015)
  g$ly_standard[i] <- x0$ly[1]; g$qaly_gain[i] <- x0$qaly[2] - x0$qaly[1]; g$icer[i] <- (x1$cost[2] - x1$cost[1]) / (x1$qaly[2] - x1$qaly[1]) }
write.csv(g, "docs/m6_psm_grid.csv", row.names = FALSE)
write.csv(data.frame(os = best_os, kfs = best_kfs, rbind(cbind(rate = 0, r0), cbind(rate = 0.015, r1))), "docs/m6_psm_results.csv", row.names = FALSE)
cat(sprintf("\n%d pairings of OS and KFS curves: life-years (standard care) %.1f to %.1f; QALY gain %.3f to %.3f; ICER $%s to $%s\n", nrow(g),
            min(g$ly_standard), max(g$ly_standard), min(g$qaly_gain), max(g$qaly_gain), dollars(min(g$icer)), dollars(max(g$icer))))
cat("QALY gain by OS curve (rows) and KFS curve (columns):\n")
m <- xtabs(qaly_gain ~ os + kfs, g); print(round(m[PSM_DISTS[PSM_DISTS %in% rownames(m)], PSM_DISTS[PSM_DISTS %in% colnames(m)]], 3))
```

```text
AIC-preferred curves: OS exp, KFS gompertz
undiscounted: life-years 22.29 / 23.35 (without KF 7.32 / 8.43, with KF 14.97 / 14.93); QALY gain 0.876
1.5%: cost $775,995 vs $806,037; QALYs 12.204 vs 12.883; ICER $44,255 per QALY

36 pairings of OS and KFS curves: life-years (standard care) 12.4 to 26.7; QALY gain 0.642 to 1.247; ICER $-48,029 to $46,281
QALY gain by OS curve (rows) and KFS curve (columns):
          kfs
os           exp weibull gompertz llogis lnorm gengamma
  exp      1.148   1.125    0.876  1.068 1.040    1.033
  weibull  1.152   1.128    0.880  1.072 1.044    1.037
  gompertz 0.717   0.738    0.676  0.677 0.642    0.823
  llogis   1.055   1.032    0.783  0.975 0.947    0.941
  lnorm    0.946   0.923    0.674  0.866 0.838    0.831
  gengamma 1.247   1.224    0.975  1.167 1.101    1.132
```

The AIC choice pairs an exponential OS (life expectancy 22.3 years) with a Gompertz KFS (7.3 years). Patients spend 15 years with kidney failure, which is twice as long as they spend without it. At $63,000 a year on dialysis, the ICER becomes $44,255 per QALY. Every number in the model is "from the trial", and the result is still implausible.

---

## 68.5 Thirty-six pairings (25 min)

The grid in 68.4 pairs every OS curve with every KFS curve. Life expectancy on standard care runs from 12.4 to 26.7 years, the QALY gain from 0.64 to 1.25, and the ICER from Renavex saving money (−$48,029, dominant) to $46,281 per QALY. Both choices matter: within a single row (one OS curve) or a single column (one KFS curve) of the table, the QALY gain still moves by 0.2 to 0.5. In a submission, this range belongs in the structural-uncertainty scenarios, not just the preferred pair.

---

## 68.6 Curves that cross (20 min)

**Bug of the day.** KFS is not capped at OS. Separately fitted curves can cross: the model then predicts more people alive without kidney failure than alive at all.

```r
# Day 68.6 bug of the day: KF-free survival not capped at overall survival. Where the separately fitted curves
# cross, the "KF" state (OS - KFS) goes negative.
source("r/dm.R")
cv <- read.csv("docs/m6_psm_curves.csv"); a <- read.csv("docs/m6_psm_aic.csv")
rows <- list()
for (os in unique(a$dist[a$endpoint == "os"])) for (kfs in unique(a$dist[a$endpoint == "kfs"])) {
  x <- cv[cv$endpoint == "os" & cv$dist == os & cv$arm == "standard", ]; y <- cv$s[cv$endpoint == "kfs" & cv$dist == kfs & cv$arm == "standard"]
  d <- x$s - y
  if (any(d < -1e-9)) rows[[length(rows) + 1]] <- data.frame(os = os, kfs = kfs, first_year = x$t[which(d < -1e-9)[1]], lowest = min(d),
                                                              ly_kf_uncapped = area(x$t, d), ly_kf_capped = area(x$t, pmax(d, 0)))
}
r <- do.call(rbind, rows)
cat(sprintf("%d of %d pairings cross (standard care)\n", nrow(r), length(unique(a$dist[a$endpoint == "os"])) * length(unique(a$dist[a$endpoint == "kfs"]))))
for (i in seq_len(nrow(r))) cat(sprintf("OS %-9s KFS %-9s crosses at %5.1f y; lowest KF share %+.3f; years with KF %.2f uncapped vs %.2f capped\n",
                                        r$os[i], r$kfs[i], r$first_year[i], r$lowest[i], r$ly_kf_uncapped[i], r$ly_kf_capped[i]))
```

```text
6 of 36 pairings cross (standard care)
OS gompertz  KFS exp       crosses at  16.2 y; lowest KF share -0.122; years with KF -0.11 uncapped vs 1.67 capped
OS gompertz  KFS weibull   crosses at  18.0 y; lowest KF share -0.087; years with KF 0.90 uncapped vs 2.06 capped
OS gompertz  KFS llogis    crosses at  13.4 y; lowest KF share -0.231; years with KF -2.55 uncapped vs 1.29 capped
OS gompertz  KFS lnorm     crosses at  10.1 y; lowest KF share -0.369; years with KF -6.13 uncapped vs 0.74 capped
OS gompertz  KFS gengamma  crosses at  32.6 y; lowest KF share -0.001; years with KF 4.33 uncapped vs 4.33 capped
OS gengamma  KFS lnorm     crosses at  22.0 y; lowest KF share -0.080; years with KF 1.10 uncapped vs 1.67 capped
```

Six pairings cross, all involving the Gompertz OS or a heavy-tailed KFS. With the lognormal KFS, the kidney-failure state reaches −37% of the cohort and the time with kidney failure becomes −6.1 years, which pays patients for negative dialysis. Capping KFS at OS (`pmin`) prevents nonsense but hides the symptom. Crossing curves mean the pair is not jointly plausible. Report it, and choose another pair.

---

## 68.7 Truth check (25 min)

```r
# Day 68 truth check: the fitted OS and KFS curves against the trial patients' true event times (followed for
# life), standard care, and the true life expectancy.
source("r/dm.R")
tr <- trial_load(); cv <- read.csv("docs/m6_psm_curves.csv"); r <- read.csv("docs/m6_psm_results.csv")
truth <- read.csv("data/truth/trial_event_times.csv"); tt <- truth[match(tr$patient_id, truth$patient_id), ]
x <- tr$rx == 0
d <- tt$t_death[x]; kfs <- pmin(ifelse(is.na(tt$t_kidney_failure[x]), Inf, tt$t_kidney_failure[x]), d)
cat(sprintf("%-10s%8s%8s%8s%8s%8s%8s\n", "", "OS 2y", "5y", "10y", "20y", "KFS 5y", "10y"))
cat(sprintf("%-10s%8.3f%8.3f%8.3f%8.3f%8.3f%8.3f\n", "truth", mean(d > 2), mean(d > 5), mean(d > 10), mean(d > 20), mean(kfs > 5), mean(kfs > 10)))
at <- function(e, dist, y) cv$s[cv$endpoint == e & cv$dist == dist & cv$arm == "standard" & abs(cv$t - y) < 1e-9]
for (dist in unique(cv$dist)) cat(sprintf("%-10s%8.3f%8.3f%8.3f%8.3f%8.3f%8.3f\n", dist, at("os", dist, 2), at("os", dist, 5), at("os", dist, 10), at("os", dist, 20),
                                         at("kfs", dist, 5), at("kfs", dist, 10)))
cat(sprintf("life-years, standard care (35 y): truth %.2f; PSM (OS %s, KFS %s) %.2f\n", mean(pmin(d, 35)), r$os[1], r$kfs[1], r$ly[r$rate == 0][1]))
```

```text
             OS 2y      5y     10y     20y  KFS 5y     10y
truth        0.936   0.818   0.565   0.154   0.635   0.333
exp          0.937   0.853   0.738   0.569   0.671   0.461
weibull      0.937   0.852   0.735   0.563   0.657   0.430
gompertz     0.938   0.825   0.593   0.158   0.620   0.281
llogis       0.937   0.858   0.757   0.621   0.677   0.502
lnorm        0.936   0.875   0.809   0.724   0.717   0.591
gengamma     0.937   0.845   0.698   0.471   0.628   0.308
life-years, standard care (35 y): truth 12.19; PSM (OS exp, KFS gompertz) 22.29
```

Every distribution matches the truth at 2 years (0.936). By 20 years they range from 0.158 to 0.724 against a true 0.154. Only the Gompertz, whose hazard rises as people age, gets the long term right, while the AIC choice puts life expectancy at 22.3 years against a true 12.2. The generator's hazards are Gompertz-shaped, so the Gompertz "wins" here by construction. The general lesson holds regardless: the shape of the hazard over the long term is a question for external data and biology, not for AIC.

---

## 68.8 Mini-project: the curve-selection report (45 min)

```r
# Day 68.8 mini-project: the curve-selection section of a PSM report (NICE DSU TSD 14 style): fit statistics,
# extrapolations, plausibility, choice and the range across choices.
source("r/dm.R")
a <- read.csv("docs/m6_psm_aic.csv"); g <- read.csv("docs/m6_psm_grid.csv"); r <- read.csv("docs/m6_psm_results.csv")
r1 <- r[r$rate == 0.015, ]; r0 <- r[r$rate == 0, ]
txt <- c("# Partitioned survival model: curve selection (course scenario)", "",
  "*Renavex and its trial are invented.*", "",
  "## Fit to the trial", "", "| Endpoint | Distribution | AIC difference | BIC difference | S(10 y), standard care | Mean over 35 years |", "|---|---|---:|---:|---:|---:|",
  sprintf("| %s | %s | %.1f | %.1f | %.3f | %.2f |", toupper(a$endpoint), a$dist, a$d_aic, a$d_bic, a$s_10, a$mean_35), "",
  "AIC and BIC judge fit over the two years of follow-up only; distributions within a few points of each other fit the trial equally well and can still disagree completely about year 20.", "",
  sprintf("## Choice: OS %s, KFS %s (lowest AIC)", r$os[1], r$kfs[1]), "",
  sprintf("Undiscounted life-years %.2f (standard care) and %.2f (Renavex); QALY gain %.3f. At 1.5%%: ICER $%s per QALY.", r0$ly[1], r0$ly[2],
          r0$qaly[2] - r0$qaly[1], dollars((r1$cost[2] - r1$cost[1]) / (r1$qaly[2] - r1$qaly[1]))), "",
  "## Plausibility checks", "", "- KFS must never exceed OS (capped; see the crossing check)",
  "- OS must stay below the general population's survival for the same ages and sexes (life table)",
  "- the implied life expectancy must be compared with external data (registry, Day 67 targets)", "",
  "## Range across curve choices", "",
  sprintf("Across %d pairings of OS and KFS curves: life-years on standard care %.1f to %.1f, QALY gain %.3f to %.3f, ICER $%s to $%s.",
          nrow(g), min(g$ly_standard), max(g$ly_standard), min(g$qaly_gain), max(g$qaly_gain), dollars(min(g$icer)), dollars(max(g$icer))))
writeLines(txt, "docs/m6_psm.md")
cat(sprintf("docs/m6_psm.md written (%d lines)\n", length(txt)))
```

```markdown
# Partitioned survival model: curve selection (course scenario)

*Renavex and its trial are invented.*

## Fit to the trial

| Endpoint | Distribution | AIC difference | BIC difference | S(10 y), standard care | Mean over 35 years |
|---|---|---:|---:|---:|---:|
| OS | exp | 0.0 | 0.0 | 0.738 | 22.29 |
| OS | weibull | 2.0 | 8.0 | 0.735 | 22.11 |
| OS | gompertz | 0.1 | 6.1 | 0.593 | 12.38 |
| OS | llogis | 3.9 | 9.9 | 0.757 | 23.77 |
| OS | lnorm | 16.0 | 22.0 | 0.809 | 26.68 |
| OS | gengamma | 2.1 | 14.1 | 0.698 | 19.62 |
| KFS | exp | 1.4 | 0.0 | 0.461 | 12.49 |
| KFS | weibull | 1.8 | 6.4 | 0.430 | 11.48 |
| KFS | gompertz | 0.0 | 4.6 | 0.281 | 7.32 |
| KFS | llogis | 5.2 | 9.8 | 0.502 | 14.93 |
| KFS | lnorm | 29.7 | 34.3 | 0.591 | 18.51 |
| KFS | gengamma | 1.5 | 12.1 | 0.308 | 8.05 |

AIC and BIC judge fit over the two years of follow-up only; distributions within a few points of each other fit the trial equally well and can still disagree completely about year 20.

## Choice: OS exp, KFS gompertz (lowest AIC)

Undiscounted life-years 22.29 (standard care) and 23.35 (Renavex); QALY gain 0.876. At 1.5%: ICER $44,255 per QALY.

## Plausibility checks

- KFS must never exceed OS (capped; see the crossing check)
- OS must stay below the general population's survival for the same ages and sexes (life table)
- the implied life expectancy must be compared with external data (registry, Day 67 targets)

## Range across curve choices

Across 36 pairings of OS and KFS curves: life-years on standard care 12.4 to 26.7, QALY gain 0.642 to 1.247, ICER $-48,029 to $46,281.
```

> **Why it matters at work:** curve selection is the single most common source of disagreement between sponsors and CDA-AMC or INESSS reviewers in oncology submissions. Reviewers routinely re-run a PSM with a different OS extrapolation and get a different ICER. Showing the fit statistics, the plausibility checks and the full range of curve choices up front is what makes a submission credible.
>
> **Where you'll meet this:** NICE DSU TSD 14 (survival analysis for economic evaluations) and TSD 19 (partitioned survival analysis); the "economic model" sections of CDA-AMC oncology reimbursement reviews

---

## 68.9 Check it in Python (15 min)

```python
"""Day 68: the PSM's life-years recomputed from the saved curves with the trapezoid rule."""

import numpy as np
import pandas as pd

cv = pd.read_csv("docs/m6_psm_curves.csv")
r = pd.read_csv("docs/m6_psm_results.csv")
best = r.iloc[0]
for arm, i in (("standard", 0), ("renavex", 1)):
    os = cv[(cv.endpoint == "os") & (cv.dist == best.os) & (cv.arm == arm)]
    kfs = cv[(cv.endpoint == "kfs") & (cv.dist == best.kfs) & (cv.arm == arm)].s.to_numpy()
    t, s = os.t.to_numpy(), os.s.to_numpy()
    kfs = np.minimum(kfs, s)
    trap = lambda y: float(((y[1:] + y[:-1]) / 2 * np.diff(t)).sum())
    print(f"{arm:<9} life-years {trap(s):.4f} (R {r[r.rate == 0].ly.iloc[i]:.4f}); with KF {trap(s - kfs):.4f} (R {r[r.rate == 0].ly_kf.iloc[i]:.4f})")
```

```text
standard  life-years 22.2862 (R 22.2862); with KF 14.9656 (R 14.9656)
renavex   life-years 23.3531 (R 23.3531); with KF 14.9268 (R 14.9268)
```

### 68.10 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 68: a partitioned survival model - six distributions per endpoint, plausibility, 36 pairings"
```

### Day 68 checklist

- [ ] I build a PSM from OS and KFS curves and compute time in each state as areas between curves
- [ ] I fit several distributions and compare AIC and BIC, knowing they judge only the observed period
- [ ] I check extrapolations against the general population's survival and external data
- [ ] I check that KFS never exceeds OS, and treat crossing curves as a sign of an implausible pair
- [ ] I report the range of results across plausible curve choices

## Bloc français (30 min)

**Thème : le modèle de survie partitionnée.**

> Le modèle de survie partitionnée utilise deux courbes : la survie globale et la survie sans insuffisance rénale. Six lois ont été ajustées à chaque critère. Le critère d'information d'Akaike choisit une loi exponentielle pour la survie globale, mais cette courbe dépasse la survie de la population générale après 15 ans. Seule la loi de Gompertz reste plausible.

| Français | English |
|---|---|
| la survie globale (SG) | overall survival (OS) |
| la survie sans progression | progression-free survival |
| la loi exponentielle | the exponential distribution |
| la loi log-logistique | the log-logistic distribution |
| la loi log-normale | the lognormal distribution |
| la loi gamma généralisée | the generalized gamma distribution |
| le critère d'information d'Akaike (AIC) | the Akaike information criterion |
| l'extrapolation | extrapolation |
| la plausibilité clinique | clinical plausibility |
| les courbes qui se croisent | curves that cross |
| l'aire sous la courbe | the area under the curve |
| la survie moyenne restreinte | restricted mean survival |

**Exercices**

1. Translate: "AIC judges fit over the observed period only."
2. Translate: « La survie sans insuffisance rénale ne peut jamais dépasser la survie globale. »
3. In three French sentences, explain why the AIC choice was rejected.

<details><summary>Réponses</summary>

1. *Le critère d'information d'Akaike ne juge l'ajustement que sur la période observée.*
2. "Kidney-failure-free survival can never exceed overall survival."
3. Example: *La loi exponentielle s'ajuste aussi bien que les autres sur trois ans. Mais elle prédit que les patients atteints d'IRC vivent plus longtemps que la population générale après 15 ans. Cette extrapolation n'est pas plausible, et l'espérance de vie de 22 ans est presque le double de la vraie valeur.*

</details>

---

# DAY 69 — Partitioned Survival vs State Transition

Two structures, the same trial, very different answers. Today you put the partitioned survival models of Day 68 beside the state-transition models of Days 66–67 and the true hazards. You find where they agree (inside the trial) and where they part (everywhere after it). Then you test the property that separates them: the structural link between kidney failure and death. NICE's Decision Support Unit reviewed this question in Technical Support Document 19, and its authors updated the evidence in 2020. Today's memo applies their advice to Renavex.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 69.1 What TSD 19 found |
| 0:25 – 1:05 | 69.2 Both structures, side by side |
| 1:05 – 1:20 | Break |
| 1:20 – 1:50 | 69.3 Where they part |
| 1:50 – 2:30 | 69.4 The structural link |
| 2:30 – 2:45 | Break |
| 2:45 – 3:05 | 69.5 Counting events without transitions |
| 3:05 – 3:30 | 69.6 Truth check |
| 3:30 – 4:15 | 69.7 Mini-project: the structure memo |
| 4:15 – 4:30 | 69.8 Check it in Python |
| 4:30 – 5:00 | 69.9 Save your work |
| 5:00 – 5:30 | Bloc français |

---

## 69.1 What TSD 19 found (25 min)

Woods and colleagues wrote NICE DSU TSD 19 (2017) and revisited it in *Value in Health* (2020). Their main findings were:

- PSMs assign people to states differently from state-transition models, and they have no structural link between an intermediate endpoint (progression, here kidney failure) and survival.
- PSMs work directly from trial endpoints and need no patient-level data, but they leave little room for sensitivity analyses of clinical uncertainties in the extrapolation period.
- State-transition models make those analyses possible, but need robust survival models for each transition.
- Their recommendation: use state-transition models alongside PSMs to explore uncertainty in the extrapolation period, such as survival after progression.
- In practice, recent NICE appraisals had mostly not included both types of model, reviewed individual event data, or examined the life-years accrued in each health state.

Today does all three for Renavex.

---

## 69.2 Both structures, side by side (40 min)

Five models, all with the same utilities and costs:

- the PSM chosen by AIC;
- the PSM with the only plausible OS curve (Gompertz for both endpoints);
- the trial-fitted state-transition model (STM) of Day 66;
- the calibrated STM of Day 67;
- the STM run with the generator's true hazards.

```r
# Day 69.2-69.3: the same question through both structures - two partitioned survival models (the AIC
# choice and the only OS curve that stays below the general population) and two state-transition models
# (trial-fitted, Day 66; calibrated, Day 67) - against the true hazards. Same utilities and costs everywhere.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p0 <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
pc <- load_parameters("docs/m6_calibrated_parameters.csv"); pt <- true_parameters()
cv <- read.csv("docs/m6_psm_curves.csv"); o <- rwe_options()
psm_curve <- function(os, kfs, arm) { x <- cv[cv$endpoint == "os" & cv$dist == os & cv$arm == arm, ]
  data.frame(t = x$t, os = x$s, kfs = cv$s[cv$endpoint == "kfs" & cv$dist == kfs & cv$arm == arm]) }
km3 <- function(f) { s <- summary(survfit(f, data = transform(tr[tr$rx == 0, ], kod = kf | died_before_kf)), times = 3)$surv; s }
obs <- c(os = km3(Surv(t_end, died) ~ 1), kfs = km3(Surv(t_kf, kod) ~ 1))
row <- function(model, r0, r1, os3, kfs3) data.frame(model = model, os_3y = os3, kfs_3y = kfs3, ly_standard = r0$ly[1], ly_renavex = r0$ly[2],
  ly_kf_standard = r0$ly_kf[1], ly_kf_renavex = r0$ly_kf[2], qaly_gain = r0$qaly[2] - r0$qaly[1],
  d_cost = r1$cost[2] - r1$cost[1], d_qaly = r1$qaly[2] - r1$qaly[1], icer = (r1$cost[2] - r1$cost[1]) / (r1$qaly[2] - r1$qaly[1]))
res <- list()
for (pr in list(c("exp", "gompertz", "PSM: AIC choice (OS exponential, KFS Gompertz)"), c("gompertz", "gompertz", "PSM: plausible OS (Gompertz, both curves)"))) {
  r <- lapply(c(0, 0.015), function(rate) do.call(rbind, lapply(1:2, function(i) psm_results(psm_curve(pr[1], pr[2], c("standard", "renavex")[i]), o[i, ], u, k, rate))))
  c0 <- psm_curve(pr[1], pr[2], "standard"); i3 <- which(abs(c0$t - 3) < 1e-9)
  res[[length(res) + 1]] <- row(pr[3], r[[1]], r[[2]], c0$os[i3], min(c0$kfs[i3], c0$os[i3]))
}
for (m in list(list("STM: trial-fitted (Day 66)", p0), list("STM: calibrated (Day 67)", pc), list("STM: true hazards", pt))) {
  r0 <- markov_options(tr, m[[2]], o, u, k, rate = 0); r1 <- markov_options(tr, m[[2]], o, u, k)
  tr3 <- markov_model(m[[2]], everyone(tr, m[[2]], 0), horizon = 3)
  res[[length(res) + 1]] <- row(m[[1]], r0, r1, 1 - tail(tr3$Dead, 1), tail(tr3$CKD, 1))
}
s <- do.call(rbind, res)
write.csv(s, "docs/m6_psm_vs_stm.csv", row.names = FALSE)
cat(sprintf("trial, standard care, Kaplan-Meier at 3 years: OS %.3f, KFS %.3f\n\n", obs[["os"]], obs[["kfs"]]))
cat(sprintf("%-48s%7s%7s%8s%8s%9s%10s%10s\n", "model", "OS 3y", "KFS 3y", "LY std", "LY Ren", "KF std", "QALY gain", "ICER 1.5%"))
for (i in seq_len(nrow(s))) cat(sprintf("%-48s%7.3f%7.3f%8.2f%8.2f%9.2f%10.3f%10s\n", s$model[i], s$os_3y[i], s$kfs_3y[i], s$ly_standard[i], s$ly_renavex[i],
                                        s$ly_kf_standard[i], s$qaly_gain[i], dollars(s$icer[i])))
```

```text
trial, standard care, Kaplan-Meier at 3 years: OS 0.892, KFS 0.775

model                                             OS 3y KFS 3y  LY std  LY Ren   KF std QALY gain ICER 1.5%
PSM: AIC choice (OS exponential, KFS Gompertz)    0.908  0.774   22.29   23.35    14.97     0.876    44,255
PSM: plausible OS (Gompertz, both curves)         0.903  0.774   12.38   13.11     5.06     0.676     3,638
STM: trial-fitted (Day 66)                        0.900  0.776   12.60   13.90     3.48     1.131     9,312
STM: calibrated (Day 67)                          0.900  0.771   12.05   13.29     3.70     1.078     9,999
STM: true hazards                                 0.903  0.770   12.17   13.52     3.75     1.170     6,679
```

---

## 69.3 Where they part (30 min)

At 3 years every model reproduces the trial: OS 0.900–0.908 against the Kaplan–Meier 0.892, and KFS 0.770–0.776 against 0.775. Inside the trial, the structures are indistinguishable. After it:

- **The AIC PSM** has 15 years with kidney failure on standard care; the truth has 3.75.
- **The plausible PSM** gets life expectancy right (12.4 against 12.2) but still puts 5.1 years with kidney failure and a QALY gain of 0.68 against the truth's 1.17. The gap between two separately fitted curves is not a model of life after kidney failure.
- **The STMs** are within 8% of the true QALY gain. Their life-years by state (3.5 and 3.7 years with kidney failure) are close to the truth's 3.75, because each transition is modelled.

**Try it (15 min).** Where do the structures part? Compare QALY gains at horizons of 3, 10, 20 and 35 years.

<details><summary>Solution</summary>

```r
# Day 69 Try it: where do the structures part? QALY gain (undiscounted) by time horizon.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p0 <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
cv <- read.csv("docs/m6_psm_curves.csv"); o <- rwe_options(); pt <- true_parameters()
psm_gain <- function(os, kfs, h) { r <- sapply(c("standard", "renavex"), function(a) {
  x <- cv[cv$endpoint == "os" & cv$dist == os & cv$arm == a & cv$t <= h + 1e-9, ]
  c0 <- data.frame(t = x$t, os = x$s, kfs = cv$s[cv$endpoint == "kfs" & cv$dist == kfs & cv$arm == a & cv$t <= h + 1e-9])
  psm_results(c0, o[1, ], u, k)$qaly }); r[2] - r[1] }
stm_gain <- function(p, h) { r <- sapply(0:1, function(rx) markov_outcomes(markov_model(p, everyone(tr, p, rx), horizon = h), o[rx + 1, ], u, k)$qaly); r[2] - r[1] }
cat(sprintf("%8s%14s%14s%14s%14s\n", "horizon", "PSM (AIC)", "PSM (Gomp.)", "STM fitted", "STM truth"))
for (h in c(3, 10, 20, 35)) cat(sprintf("%6d y%14.3f%14.3f%14.3f%14.3f\n", h, psm_gain("exp", "gompertz", h), psm_gain("gompertz", "gompertz", h), stm_gain(p0, h), stm_gain(pt, h)))
```

```text
 horizon     PSM (AIC)   PSM (Gomp.)    STM fitted     STM truth
     3 y         0.025         0.025         0.027         0.026
    10 y         0.219         0.240         0.289         0.307
    20 y         0.521         0.571         0.810         0.863
    35 y         0.876         0.676         1.131         1.170
```

At 3 years all four agree (0.025–0.027). By 10 years the PSMs are 22–29% below the truth, and by 20 years 34–40%. The disagreement is all extrapolation, and it grows with the horizon. That is why a lifetime horizon (the CDA-AMC reference case) makes structure choice matter so much.

</details>

---

## 69.4 The structural link (40 min)

Test a clinical question in the extrapolation period: *what if Renavex has no direct effect on death, and only delays kidney failure?* (The trial's death hazard ratio, 0.87, has a confidence interval that includes 1.)

- **In the STM:** set Renavex's coefficient on death to 0. Patients still live longer, because they reach kidney failure later and kidney failure raises the death rate.
- **In the PSM:** the only way to express "no direct effect" is to give both arms the same OS curve.

```r
# Day 69.4: what the structural link buys. Scenario: Renavex has no direct effect on death; it only delays
# kidney failure. The state-transition model drops Renavex's death coefficient and keeps everything else;
# the partitioned survival model can only give both arms the same OS curve.
source("r/dm.R")
tr <- trial_load(); v <- trial_visits(tr); p0 <- fit_lifetime(tr); u <- state_utilities(v); k <- state_costs(v)
cv <- read.csv("docs/m6_psm_curves.csv"); o <- rwe_options()
psm <- function(arm, os_arm) data.frame(t = cv$t[cv$endpoint == "os" & cv$dist == "gompertz" & cv$arm == os_arm],
  os = cv$s[cv$endpoint == "os" & cv$dist == "gompertz" & cv$arm == os_arm], kfs = cv$s[cv$endpoint == "kfs" & cv$dist == "gompertz" & cv$arm == arm])
g_psm <- function(os_ren) { r <- rbind(psm_results(psm("standard", "standard"), o[1, ], u, k), psm_results(psm("renavex", os_ren), o[2, ], u, k))
  c(gain = r$qaly[2] - r$qaly[1], ly = r$ly[2] - r$ly[1], kf = r$ly_kf[2] - r$ly_kf[1]) }
g_stm <- function(p) { r <- markov_options(tr, p, o, u, k, rate = 0); c(gain = r$qaly[2] - r$qaly[1], ly = r$ly[2] - r$ly[1], kf = r$ly_kf[2] - r$ly_kf[1]) }
p1 <- p0; p1$death_beta[["rx"]] <- 0
pt <- true_parameters(); pt1 <- pt; pt1$death_beta[["rx"]] <- 0
out <- rbind(data.frame(model = "PSM (Gompertz curves)", scenario = c("base case", "no direct death effect"), rbind(g_psm("renavex"), g_psm("standard"))),
             data.frame(model = "STM (trial-fitted)", scenario = c("base case", "no direct death effect"), rbind(g_stm(p0), g_stm(p1))),
             data.frame(model = "STM (true hazards)", scenario = c("base case", "no direct death effect"), rbind(g_stm(pt), g_stm(pt1))))
write.csv(out, "docs/m6_structural_link.csv", row.names = FALSE)
cat(sprintf("%-24s%-26s%12s%14s%16s\n", "model", "scenario", "QALY gain", "life-years", "years with KF"))
for (i in seq_len(nrow(out))) cat(sprintf("%-24s%-26s%12.3f%+14.3f%+16.3f\n", out$model[i], out$scenario[i], out$gain[i], out$ly[i], out$kf[i]))
```

```text
model                   scenario                     QALY gain    life-years   years with KF
PSM (Gompertz curves)   base case                        0.676        +0.729          -0.377
PSM (Gompertz curves)   no direct death effect           0.243        +0.000          -1.106
STM (trial-fitted)      base case                        1.131        +1.303          -0.327
STM (trial-fitted)      no direct death effect           0.566        +0.515          -0.670
STM (true hazards)      base case                        1.170        +1.345          -0.347
STM (true hazards)      no direct death effect           0.704        +0.683          -0.675
```

Without a direct effect, the STM still gains 0.57 QALYs and 0.52 life-years (truth: 0.70 and 0.68), through delayed kidney failure. The PSM's life-year gain becomes exactly 0. Delaying kidney failure without changing OS now *increases* time without kidney failure and shortens time with it by 1.1 years, so the PSM keeps a QALY gain of 0.24. That is a utility gain only. This is TSD 19's point made concrete: the PSM cannot let a delay in kidney failure flow through to survival, because nothing in it connects the two.

---

## 69.5 Counting events without transitions (20 min)

**Bug of the day.** A one-off cost of $9,000 for each new dialysis patient (course value) is added to the PSM, with "new dialysis patients" counted as the fall in KFS.

```r
# Day 69.5 bug of the day: a one-off cost for each new dialysis patient ($9,000, course value) counted in a
# partitioned survival model as the fall in KF-free survival. That fall includes everyone who dies before
# kidney failure.
source("r/dm.R")
tr <- trial_load(); p0 <- fit_lifetime(tr); cv <- read.csv("docs/m6_psm_curves.csv")
truth <- read.csv("data/truth/trial_event_times.csv"); tt <- truth[match(tr$patient_id, truth$patient_id), ]
kfs35 <- sapply(c("standard", "renavex"), function(a) cv$s[cv$endpoint == "kfs" & cv$dist == "gompertz" & cv$arm == a & abs(cv$t - 35) < 1e-9])
stm <- sapply(0:1, function(rx) tail(markov_model(p0, everyone(tr, p0, rx))$KF_ever, 1))
tru <- sapply(0:1, function(rx) mean(!is.na(tt$t_kidney_failure[tr$rx == rx]) & tt$t_kidney_failure[tr$rx == rx] <= 35))
cat(sprintf("%-40s%10s%10s%12s%22s\n", "", "standard", "Renavex", "avoided", "start-up cost saved"))
for (x in list(list("PSM: 1 - KFS(35) (bug)", 1 - kfs35), list("STM: cumulative incidence of KF", stm), list("truth (trial patients' true times)", tru)))
  cat(sprintf("%-40s%10.3f%10.3f%12.3f%22s\n", x[[1]], x[[2]][1], x[[2]][2], x[[2]][1] - x[[2]][2], paste0("$", dollars(9000 * (x[[2]][1] - x[[2]][2])))))
cat("A PSM has no transitions, so it cannot count events into a state. Event costs need the cumulative\n")
cat("incidence from somewhere else (a competing-risk analysis of the trial, or a state-transition model).\n")
```

```text
                                          standard   Renavex     avoided   start-up cost saved
PSM: 1 - KFS(35) (bug)                       1.000     1.000       0.000                    $0
STM: cumulative incidence of KF              0.554     0.486       0.069                  $618
truth (trial patients' true times)           0.622     0.552       0.070                  $628
A PSM has no transitions, so it cannot count events into a state. Event costs need the cumulative
incidence from somewhere else (a competing-risk analysis of the trial, or a state-transition model).
```

The KFS curve falls when people reach kidney failure *or die*. By 35 years it has fallen to zero in both arms, so the bug counts every patient as a dialysis start and sees no kidney failure avoided. The STM's cumulative incidence (0.554 against 0.486) matches the truth's difference (0.070 avoided), worth $620 per patient in start-up costs. Any event-driven cost or disutility in a PSM needs an incidence estimated outside it.

---

## 69.6 Truth check (25 min)

```r
# Day 69 truth check: years with kidney failure and survival after it, by structure, against the trial
# patients' true event times (standard care, 35 years).
source("r/dm.R")
tr <- trial_load(); p0 <- fit_lifetime(tr); pc <- load_parameters("docs/m6_calibrated_parameters.csv")
s <- read.csv("docs/m6_psm_vs_stm.csv")
truth <- read.csv("data/truth/trial_event_times.csv"); tt <- truth[match(tr$patient_id, truth$patient_id), ]
x <- tr$rx == 0; kf <- tt$t_kidney_failure[x]; d <- pmin(tt$t_death[x], 35)
has <- !is.na(kf) & kf < 35
cat(sprintf("truth: years with KF per patient %.2f; share reaching KF within 35 y %.3f; years with KF per patient who reaches it %.2f\n",
            sum(d[has] - kf[has]) / sum(x), mean(has), mean(d[has] - kf[has])))
for (m in list(list("STM: trial-fitted", p0), list("STM: calibrated", pc))) {
  mm <- markov_model(m[[2]], everyone(tr, m[[2]], 0)); ly_kf <- sum(cycle_weights(420, 1 / 12) * mm$KF_later)
  cat(sprintf("%-22s years with KF %.2f; reaching KF %.3f; per patient who reaches it %.2f\n", m[[1]], ly_kf, tail(mm$KF_ever, 1), ly_kf / tail(mm$KF_ever, 1)))
}
for (i in 1:2) cat(sprintf("%-48s years with KF %.2f (cannot say how many reach KF)\n", s$model[i], s$ly_kf_standard[i]))
tru <- s[s$model == "STM: true hazards", ]
for (i in seq_len(nrow(s))) cat(sprintf("%-48s QALY gain %.3f (%+.0f%% vs true hazards)\n", s$model[i], s$qaly_gain[i], 100 * (s$qaly_gain[i] / tru$qaly_gain - 1)))
```

```text
truth: years with KF per patient 3.76; share reaching KF within 35 y 0.622; years with KF per patient who reaches it 6.04
STM: trial-fitted      years with KF 3.48; reaching KF 0.554; per patient who reaches it 6.27
STM: calibrated        years with KF 3.70; reaching KF 0.606; per patient who reaches it 6.10
PSM: AIC choice (OS exponential, KFS Gompertz)   years with KF 14.97 (cannot say how many reach KF)
PSM: plausible OS (Gompertz, both curves)        years with KF 5.06 (cannot say how many reach KF)
PSM: AIC choice (OS exponential, KFS Gompertz)   QALY gain 0.876 (-25% vs true hazards)
PSM: plausible OS (Gompertz, both curves)        QALY gain 0.676 (-42% vs true hazards)
STM: trial-fitted (Day 66)                       QALY gain 1.131 (-3% vs true hazards)
STM: calibrated (Day 67)                         QALY gain 1.078 (-8% vs true hazards)
STM: true hazards                                QALY gain 1.170 (+0% vs true hazards)
```

In the course world, 62% of standard-care patients reach kidney failure within 35 years, and they then live about 6 years with it. The calibrated STM reproduces both (0.606 and 6.10). The trial-fitted STM is a little low on incidence (0.554). The PSMs can report years with kidney failure (5.06 and 14.97 per patient) but not how many people reach it or how long each lives with it. A reviewer therefore cannot check them against registry data on dialysis survival. The QALY gains are off by 25% (AIC PSM) and 42% (plausible PSM), against 3% and 8% for the two STMs.

---

## 69.7 Mini-project: the structure memo (45 min)

```r
# Day 69.7 mini-project: a TSD 19-style memo - both structures, what each assumes, where they disagree, and
# what the decision rests on.
source("r/dm.R")
s <- read.csv("docs/m6_psm_vs_stm.csv"); l <- read.csv("docs/m6_structural_link.csv")
txt <- c("# Partitioned survival vs state transition for Renavex (course scenario)", "",
  "*Renavex and its trial are invented.*", "",
  "## Results from both structures (same trial, utilities and costs)", "",
  "| Model | OS at 3 y | Life-years, standard care | Years with KF | QALY gain | ICER (1.5%) |", "|---|---:|---:|---:|---:|---:|",
  sprintf("| %s | %.3f | %.2f | %.2f | %.3f | $%s |", s$model, s$os_3y, s$ly_standard, s$ly_kf_standard, s$qaly_gain, dollars(s$icer)), "",
  "## What each structure assumes", "",
  "- The PSM reads state membership straight off two curves fitted separately. Nothing links kidney failure to death, so the time with kidney failure is whatever the gap between the curves happens to be.",
  "- The STM models each transition. Death after kidney failure is a hazard that can be estimated, checked and varied.", "",
  "## Where they disagree", "",
  "- Within the trial (3 years) every model reproduces the Kaplan-Meier curves; the disagreement is all in the extrapolation.",
  sprintf("- If Renavex has no direct effect on death, the STM keeps a QALY gain of %.3f through delayed kidney failure; the PSM can only set both OS curves equal, and its gain falls to %.3f.",
          l$gain[l$model == "STM (trial-fitted)" & l$scenario == "no direct death effect"], l$gain[l$model == "PSM (Gompertz curves)" & l$scenario == "no direct death effect"]),
  "- A PSM cannot count events, so one-off costs at kidney failure need an outside estimate of its incidence.", "",
  "## Recommendation", "",
  sprintf("The state-transition model is the base case, reported in two versions that bracket the extrapolation: trial-fitted (QALY gain %.3f) and calibrated to the registry (%.3f). The PSM is reported alongside as a check on overall survival, as Woods and colleagues recommend: state-transition models used alongside partitioned survival models to explore uncertainty in the extrapolation period.",
          s$qaly_gain[s$model == "STM: trial-fitted (Day 66)"], s$qaly_gain[s$model == "STM: calibrated (Day 67)"]))
writeLines(txt, "docs/m6_psm_vs_stm.md")
cat(sprintf("docs/m6_psm_vs_stm.md written (%d lines)\n", length(txt)))
```

```markdown
# Partitioned survival vs state transition for Renavex (course scenario)

*Renavex and its trial are invented.*

## Results from both structures (same trial, utilities and costs)

| Model | OS at 3 y | Life-years, standard care | Years with KF | QALY gain | ICER (1.5%) |
|---|---:|---:|---:|---:|---:|
| PSM: AIC choice (OS exponential, KFS Gompertz) | 0.908 | 22.29 | 14.97 | 0.876 | $44,255 |
| PSM: plausible OS (Gompertz, both curves) | 0.903 | 12.38 | 5.06 | 0.676 | $ 3,638 |
| STM: trial-fitted (Day 66) | 0.900 | 12.60 | 3.48 | 1.131 | $ 9,312 |
| STM: calibrated (Day 67) | 0.900 | 12.05 | 3.70 | 1.078 | $ 9,999 |
| STM: true hazards | 0.903 | 12.17 | 3.75 | 1.170 | $ 6,679 |

## What each structure assumes

- The PSM reads state membership straight off two curves fitted separately. Nothing links kidney failure to death, so the time with kidney failure is whatever the gap between the curves happens to be.
- The STM models each transition. Death after kidney failure is a hazard that can be estimated, checked and varied.

## Where they disagree

- Within the trial (3 years) every model reproduces the Kaplan-Meier curves; the disagreement is all in the extrapolation.
- If Renavex has no direct effect on death, the STM keeps a QALY gain of 0.566 through delayed kidney failure; the PSM can only set both OS curves equal, and its gain falls to 0.243.
- A PSM cannot count events, so one-off costs at kidney failure need an outside estimate of its incidence.

## Recommendation

The state-transition model is the base case, reported in two versions that bracket the extrapolation: trial-fitted (QALY gain 1.131) and calibrated to the registry (1.078). The PSM is reported alongside as a check on overall survival, as Woods and colleagues recommend: state-transition models used alongside partitioned survival models to explore uncertainty in the extrapolation period.
```

> **Why it matters at work:** for oncology drugs in Canada, the sponsor's PSM is the norm. Reviewers increasingly ask how life-years divide between progression-free and progressed states, and what post-progression survival the model implies. A modeller who can build the state-transition counterpart, and show where the two disagree, answers the question before it is asked.
>
> **Where you'll meet this:** NICE DSU TSD 19 (Woods and colleagues, 2017); Woods and colleagues, "Partitioned survival and state transition models for healthcare decision making in oncology: where are we now?" (*Value in Health* 2020); CDA-AMC oncology reimbursement reviews

---

## 69.8 Check it in Python (15 min)

```python
"""Day 69: the comparison table's arithmetic, and the spread of the QALY gain across structures."""

import pandas as pd

s = pd.read_csv("docs/m6_psm_vs_stm.csv")
assert ((s.d_cost / s.d_qaly - s.icer).abs() < 1e-6).all()
print(s[["model", "ly_standard", "qaly_gain", "icer"]].round(3).to_string(index=False))
t = s[s.model == "STM: true hazards"].iloc[0]
print(f"largest error in QALY gain vs true hazards: {((s.qaly_gain - t.qaly_gain) / t.qaly_gain).abs().max():.0%}")
```

```text
                                         model  ly_standard  qaly_gain      icer
PSM: AIC choice (OS exponential, KFS Gompertz)       22.286      0.876 44255.074
     PSM: plausible OS (Gompertz, both curves)       12.382      0.676  3638.465
                    STM: trial-fitted (Day 66)       12.599      1.131  9311.817
                      STM: calibrated (Day 67)       12.045      1.078  9999.278
                             STM: true hazards       12.171      1.170  6678.894
largest error in QALY gain vs true hazards: 42%
```

### 69.9 Save your work

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 69: partitioned survival vs state transition - extrapolation, the structural link, event counts"
```

### Day 69 checklist

- [ ] I compare a PSM and an STM built from the same trial, inside and outside the trial period
- [ ] I report life-years by health state, not only totals, for both structures
- [ ] I can show what a structural link between an intermediate endpoint and survival allows
- [ ] I never count events from the fall in a survival curve that has more than one cause
- [ ] I recommend a structure with TSD 19's advice: STMs alongside PSMs to explore extrapolation

## Bloc français (30 min)

**Thème : survie partitionnée ou transition d'états ?**

> Les deux structures reproduisent l'essai pendant trois ans, puis elles divergent. Le modèle de survie partitionnée n'a pas de lien structurel entre l'insuffisance rénale et le décès. Si Renavex retarde seulement l'insuffisance rénale, le modèle de transition d'états conserve un gain de survie ; le modèle partitionné ne le peut pas. Nous recommandons d'utiliser les deux modèles ensemble.

| Français | English |
|---|---|
| le lien structurel | the structural link |
| le critère intermédiaire | the intermediate endpoint |
| la survie après progression | post-progression survival |
| la période d'extrapolation | the extrapolation period |
| l'effet direct | the direct effect |
| retarder | to delay |
| diverger | to diverge |
| l'incidence des événements | the incidence of events |
| les années de vie par état | life-years by state |
| la note de recommandation | the recommendation memo |
| les données individuelles | individual patient data |
| le document de soutien technique (TSD) | the technical support document |

**Exercices**

1. Translate: "Inside the trial, the two structures are indistinguishable."
2. Translate: « Un modèle de survie partitionnée ne peut pas compter les événements. »
3. In three French sentences, explain what the structural link allows.

<details><summary>Réponses</summary>

1. *Pendant la durée de l'essai, les deux structures sont impossibles à distinguer.*
2. "A partitioned survival model cannot count events."
3. Example: *Dans un modèle de transition d'états, le décès après l'insuffisance rénale est un risque distinct. Si un médicament retarde l'insuffisance rénale, les patients vivent plus longtemps, même sans effet direct sur le décès. Le modèle de survie partitionnée ne relie pas ces deux événements.*

</details>
