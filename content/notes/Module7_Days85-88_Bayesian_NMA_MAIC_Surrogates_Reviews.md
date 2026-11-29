# DAY 85 — Network Meta-Analysis II: Bayesian NMA and Consistency

Day 84 fitted the network by frequentist methods. HTA submissions, and the NICE Decision Support Unit's technical support documents that shaped them, mostly use Bayesian NMA. One reason is that the economic model's probabilistic analysis needs a joint distribution of the relative effects, and a posterior sample is exactly that. Today you write the sampler yourself and check that it has converged. You compare it with Day 84's results, look at what the prior on heterogeneity does, and test whether the network's one closed loop is consistent.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 85.1 The same model, a different question |
| 0:25 – 1:10 | 85.2 A Gibbs sampler for the network |
| 1:10 – 1:25 | Break |
| 1:25 – 1:55 | 85.3 Has it converged? |
| 1:55 – 2:20 | 85.4 Random or common effects |
| 2:20 – 2:35 | Break |
| 2:35 – 2:55 | 85.5 Ranks and the probabilities a payer needs |
| 2:55 – 3:25 | 85.6 Consistency |
| 3:25 – 3:40 | 85.7 Four chains, four answers |
| 3:40 – 4:00 | 85.8 The prior on tau |
| 4:00 – 4:20 | 85.9 Truth check |
| 4:20 – 5:00 | 85.10 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 85.1 The same model, a different question (25 min)

The model is Day 84's: each trial's contrasts are its first arm's log rate subtracted from the other arms' log rates, and they estimate differences of basic parameters d (each treatment against placebo). In the random-effects version, each trial also has its own deviation, with between-trial SD τ. A frequentist analysis estimates d and τ and attaches confidence intervals. A Bayesian analysis puts priors on them and reports their posterior distribution, which answers questions such as "what is the probability that Renavex beats the SGLT2 inhibitor?" directly.

NICE DSU Technical Support Document 2 (Dias, Welton, Sutton and Ades; first published 2011, last updated September 2016) sets out this generalized linear model framework for pairwise and network meta-analysis. It covers normal, binomial and Poisson likelihoods, with WinBUGS code. The course uses its normal-likelihood form on the log rate ratios. multinma (Stan) fits the arm-level version, but it is not installable in the course's build environment. The sampler below is short enough to write by hand and check.

---

## 85.2 A Gibbs sampler for the network (45 min)

Two facts make the sampler simple.

1. Integrating out each trial's random effects gives y ~ N(Xd, V + τ²S). Here V is the within-trial covariance from Day 84, and S has 1 on the diagonal and ½ between two contrasts of one multi-arm trial.
2. Given τ, the posterior of d under normal priors is exactly normal: it is Day 84's GLS estimate shrunk very slightly towards the prior. So d can be drawn exactly, and only τ needs a Metropolis step.

```r
# The network as contrasts against each study's first arm (log rate ratios from events and person-years),
# with their within-study covariance V and the pattern of the between-study covariance: tau^2 on the
# diagonal and tau^2 / 2 between two contrasts of one multi-arm trial (consistent random effects).
nma_data <- function(arms = read.csv("data/evidence_arms.csv"), ref = "placebo", exclude = character(0)) {
  arms <- arms[!arms$acronym %in% exclude, ]
  arms$node <- NODE(arms$treatment)
  trts <- c(ref, setdiff(sort(unique(arms$node)), ref))
  y <- c(); X <- NULL; V <- list(); S <- list(); study <- c(); lab <- c()
  for (s in unique(arms$study_id)) {
    a <- arms[arms$study_id == s, ]
    lr <- log(a$events / a$person_years); vv <- 1 / a$events
    y <- c(y, lr[-1] - lr[1]); k <- nrow(a) - 1
    for (j in 2:nrow(a)) {
      x <- setNames(numeric(length(trts) - 1), trts[-1])
      if (a$node[j] != ref) x[a$node[j]] <- 1
      if (a$node[1] != ref) x[a$node[1]] <- x[a$node[1]] - 1
      X <- rbind(X, x); lab <- c(lab, paste(a$acronym[1], a$node[j], "vs", a$node[1]))
    }
    V[[s]] <- diag(vv[-1], k) + vv[1]
    S[[s]] <- matrix(0.5, k, k) + diag(0.5, k)
    study <- c(study, rep(a$acronym[1], k))
  }
  list(y = y, X = X, V = as.matrix(Matrix::bdiag(V)), S = as.matrix(Matrix::bdiag(S)), trts = trts, study = study, label = lab)
}

# Log density of the data given d and tau, with each trial's random effects integrated out:
# y ~ N(X d, V + tau^2 S).
nma_loglik <- function(dat, d, tau) {
  Sig <- dat$V + tau^2 * dat$S; r <- dat$y - drop(dat$X %*% d)
  ch <- chol(Sig)
  -sum(log(diag(ch))) - 0.5 * sum(backsolve(ch, r, transpose = TRUE)^2) - 0.5 * length(r) * log(2 * pi)
}

# Given tau, d has an exact normal posterior (normal prior N(0, prior_sd^2) on each basic parameter).
d_given_tau <- function(dat, tau, prior_sd = 10) {
  W <- solve(dat$V + tau^2 * dat$S)
  P <- t(dat$X) %*% W %*% dat$X + diag(1 / prior_sd^2, ncol(dat$X))
  C <- solve(P)
  list(mean = drop(C %*% t(dat$X) %*% W %*% dat$y), cov = C)
}

# Gibbs sampler: d | tau drawn exactly; tau | d by a random-walk Metropolis step on log(tau).
# Prior on tau: half-normal with SD tau_sd (tau = 0 gives the common-effect model when fixed = TRUE).
bayes_nma <- function(dat, iter = 4000, warmup = 1000, chains = 4, tau_sd = 0.5, prior_sd = 10, step = 0.8, fixed = FALSE, seed = 2026,
                      inits = c(0.02, 0.2, 0.6, 1.2)) {
  set.seed(seed)
  out <- lapply(seq_len(chains), function(ch) {
    tau <- if (fixed) 0 else inits[(ch - 1) %% length(inits) + 1]
    draws <- matrix(NA, iter, ncol(dat$X) + 1, dimnames = list(NULL, c(colnames(dat$X), "tau")))
    acc <- 0
    lp_tau <- function(t, d) nma_loglik(dat, d, t) + dnorm(t, 0, tau_sd, log = TRUE) + log(t)   # + log(t): Jacobian of log scale
    for (i in seq_len(iter)) {
      pd <- d_given_tau(dat, tau, prior_sd)
      d <- drop(pd$mean + t(chol(pd$cov)) %*% rnorm(length(pd$mean)))
      if (!fixed) {
        prop <- exp(log(tau) + rnorm(1, 0, step))
        if (log(runif(1)) < lp_tau(prop, d) - lp_tau(tau, d)) { tau <- prop; if (i > warmup) acc <- acc + 1 }
      }
      draws[i, ] <- c(d, tau)
    }
    attr(draws, "accept") <- acc / (iter - warmup)
    draws
  })
  list(chains = lapply(out, function(m) m[-seq_len(warmup), , drop = FALSE]), accept = sapply(out, attr, "accept"),
       warm = lapply(out, function(m) m[seq_len(warmup), , drop = FALSE]), trts = dat$trts)
}
```

```r
# Day 85.2-85.4: the Day 84 network in a Bayesian framework - random and common effects by Gibbs sampling,
# convergence checks, and the results next to the frequentist ones.
source("r/hta.R")
dat <- nma_data()
re <- bayes_nma(dat, iter = 5000, warmup = 1000, chains = 4)
fe <- bayes_nma(dat, iter = 3000, warmup = 500, chains = 4, fixed = TRUE)
P <- pooled(re); Pf <- pooled(fe); k <- length(dat$trts) - 1
cat(sprintf("random effects: 4 chains x 4,000 draws after 1,000 warm-up; tau acceptance %s\n", paste(sprintf("%.2f", re$accept), collapse = ", ")))
cat("convergence (split R-hat; effective sample size):\n")
print(data.frame(parameter = colnames(P), rhat = round(sapply(seq_len(ncol(P)), function(j) rhat(re$chains, j)), 4),
                 ess = round(sapply(seq_len(ncol(P)), function(j) ess(re$chains, j)))), row.names = FALSE)
nm <- read.csv("docs/m7_nma.csv")
q <- function(x) sprintf("%.2f (%.2f-%.2f)", exp(median(x)), exp(quantile(x, .025)), exp(quantile(x, .975)))
s_col <- which(colnames(P) == "SGLT2 inhibitor")
tab <- data.frame(treatment = colnames(P)[1:k],
  random_vs_placebo = apply(P[, 1:k], 2, q), common_vs_placebo = apply(Pf[, 1:k], 2, q),
  random_vs_sglt2 = apply(P[, 1:k] - P[, s_col], 2, q),
  frequentist_vs_sglt2 = sprintf("%.2f (%.2f-%.2f)", nm$vs_sglt2_hr, nm$vs_sglt2_lower, nm$vs_sglt2_upper)[match(colnames(P)[1:k], nm$treatment)])
tab$random_vs_sglt2[tab$treatment == "SGLT2 inhibitor"] <- "reference"; tab$frequentist_vs_sglt2[tab$treatment == "SGLT2 inhibitor"] <- "reference"
cat("\nhazard ratios, posterior median (95% credible interval); frequentist random effects from Day 84:\n"); print(tab, row.names = FALSE)
cat(sprintf("\ntau: posterior median %.3f, 95%% CrI %.3f to %.3f (frequentist DL estimate 0)\n", median(P[, "tau"]), quantile(P[, "tau"], .025), quantile(P[, "tau"], .975)))
d_re <- dic(dat, re); d_fe <- dic(dat, fe)
print(round(rbind(random = d_re, common = d_fe), 2))
cat(sprintf("data points: %d contrasts; DIC difference (random - common) %.1f\n", length(dat$y), d_re[["DIC"]] - d_fe[["DIC"]]))
set.seed(1); keep <- sort(sample(nrow(P), 4000))
write.csv(data.frame(draw = seq_along(keep), P[keep, ], check.names = FALSE), "docs/m7_bayes_draws.csv", row.names = FALSE)
write.csv(tab, "docs/m7_bayes_nma.csv", row.names = FALSE)
cat("docs/m7_bayes_nma.csv and docs/m7_bayes_draws.csv (4,000 draws of the relative effects) written\n")
```

```text
random effects: 4 chains x 4,000 draws after 1,000 warm-up; tau acceptance 0.66, 0.67, 0.67, 0.65
convergence (split R-hat; effective sample size):
                 parameter   rhat   ess
                   Kelorin 1.0002 16000
                   Renavex 1.0000 16000
 Renavex + SGLT2 inhibitor 1.0000 16000
           SGLT2 inhibitor 0.9999 16000
                       tau 1.0022  1658

hazard ratios, posterior median (95% credible interval); frequentist random effects from Day 84:
                 treatment random_vs_placebo common_vs_placebo  random_vs_sglt2 frequentist_vs_sglt2
                   Kelorin  0.76 (0.62-0.92)  0.77 (0.66-0.90) 0.96 (0.75-1.19)     0.98 (0.82-1.18)
                   Renavex  0.73 (0.55-0.97)  0.73 (0.59-0.91) 0.93 (0.67-1.26)     0.93 (0.74-1.19)
 Renavex + SGLT2 inhibitor  0.47 (0.31-0.74)  0.46 (0.32-0.67) 0.59 (0.39-0.90)     0.59 (0.42-0.84)
           SGLT2 inhibitor  0.79 (0.69-0.92)  0.78 (0.70-0.87)        reference            reference

tau: posterior median 0.082, 95% CrI 0.005 to 0.259 (frequentist DL estimate 0)
        Dbar   pD  DIC
random -1.67 4.60 2.93
common -3.92 4.06 0.13
data points: 18 contrasts; DIC difference (random - common) 2.8
docs/m7_bayes_nma.csv and docs/m7_bayes_draws.csv (4,000 draws of the relative effects) written
```

The posterior medians are Day 84's estimates: Renavex vs the SGLT2 inhibitor 0.93, the combination 0.59. The credible intervals are wider than the frequentist random-effects intervals (Renavex 0.67–1.26 against 0.74–1.19), because the Bayesian analysis carries the uncertainty in τ. DerSimonian–Laird estimated τ at exactly 0 and then treated that as known.

---

## 85.3 Has it converged? (30 min)

Four chains start from different values of τ (0.02 to 1.2). If they have forgotten where they started, they agree. Split R-hat compares the variance between chain halves with the variance within them. Vehtari and colleagues (*Bayesian Analysis*, 2021) proposed a rank-normalized version and recommended treating values above 1.01 as a problem. The effective sample size says how many independent draws the autocorrelated chain is worth.

```r
# Day 85.3: trace plots (warm-up shaded) and the posterior of tau against its exact grid posterior.
source("r/hta.R")
suppressPackageStartupMessages(library(ggplot2))
dat <- nma_data()
re <- bayes_nma(dat, iter = 5000, warmup = 1000, chains = 4)
tr <- do.call(rbind, lapply(1:4, function(ch) {
  m <- rbind(re$warm[[ch]], re$chains[[ch]])
  data.frame(iter = seq_len(nrow(m)), chain = factor(ch), tau = m[, "tau"], renavex_vs_sglt2 = m[, "Renavex"] - m[, "SGLT2 inhibitor"])
}))
long <- rbind(data.frame(tr[1:2], parameter = "tau", value = tr$tau), data.frame(tr[1:2], parameter = "log HR, Renavex vs SGLT2 inhibitor", value = tr$renavex_vs_sglt2))
long <- long[long$iter <= 2500, ]
g <- ggplot(long, aes(iter, value, colour = chain)) + annotate("rect", xmin = 0, xmax = 1000, ymin = -Inf, ymax = Inf, alpha = 0.08) +
  geom_line(linewidth = 0.25) + facet_wrap(~parameter, ncol = 1, scales = "free_y") +
  labs(x = "Iteration (first 2,500; shaded = warm-up)", y = NULL, title = "Four chains from different starting values of tau") + theme_minimal(base_size = 11)
ggsave("figures/day85_trace.png", g, width = 9, height = 5.5, dpi = 110, bg = "white")
grid <- seq(0.0005, 1, length.out = 800); pg <- tau_posterior_grid(dat, grid)
P <- pooled(re)
g2 <- ggplot(data.frame(tau = P[, "tau"]), aes(tau)) + geom_histogram(aes(y = after_stat(density)), bins = 60, fill = "grey75") +
  geom_line(data = data.frame(tau = grid, d = pg / diff(grid)[1]), aes(tau, d), colour = M7_COLOUR, linewidth = 1) +
  geom_line(data = data.frame(tau = grid, d = 2 * dnorm(grid, 0, 0.5)), aes(tau, d), colour = "grey40", linetype = 2) +
  coord_cartesian(xlim = c(0, 0.6)) +
  labs(x = "tau (between-trial SD, log HR)", y = "Density", title = "Posterior of tau: MCMC draws (bars), exact grid (line), prior half-normal(0.5) (dashed)") +
  theme_minimal(base_size = 11)
ggsave("figures/day85_tau.png", g2, width = 9, height = 4.2, dpi = 110, bg = "white")
cat(sprintf("posterior median of tau: MCMC %.4f, exact grid %.4f\n", median(P[, "tau"]), grid[which(cumsum(pg) >= 0.5)[1]]))
cat("figures/day85_trace.png and figures/day85_tau.png written\n")
```

```text
posterior median of tau: MCMC 0.0822, exact grid 0.0781
figures/day85_trace.png and figures/day85_tau.png written
```

![Trace plots](figures/day85_trace.png)

![Posterior of tau](figures/day85_tau.png)

Every R-hat is below 1.003. The relative effects have an effective sample size equal to the number of draws, because each is drawn exactly given τ. τ itself is worth about 1,650 independent draws out of 16,000. The posterior of τ also has an exact answer: integrate d out analytically on a grid of τ values. The two agree closely (median 0.082 from the chains, 0.078 from the grid). A sampler you can check against an exact answer is one you can trust on problems where you cannot.

---

## 85.4 Random or common effects (25 min)

The deviance information criterion (DIC) is the posterior mean deviance plus the effective number of parameters (pD). It trades fit against complexity. The common-effect model has a DIC 2.8 lower, with almost the same fit. By the usual convention, a difference of a few points is not decisive.

The choice is about the question as much as the data. Seventeen trials cannot rule out a between-trial SD of 0.26 (the upper credible limit). A random-effects model reports that uncertainty; a common-effect model assumes it away. The course reports random effects and shows the common-effect results alongside.

---

## 85.5 Ranks and the probabilities a payer needs (20 min)

```r
# Day 85.5: rank probabilities and SUCRA, and the probabilities a payer actually needs.
source("r/hta.R")
suppressPackageStartupMessages(library(ggplot2))
D <- read.csv("docs/m7_bayes_draws.csv", check.names = FALSE)
trts <- c("placebo", "Kelorin", "Renavex", "Renavex + SGLT2 inhibitor", "SGLT2 inhibitor")
rp <- rank_probs(as.matrix(D[trts[-1]]), trts)
print(data.frame(treatment = trts, round(rp$prob, 3), SUCRA = round(rp$sucra, 3), check.names = FALSE), row.names = FALSE)
rs <- D$Renavex - D$`SGLT2 inhibitor`; cs <- D$`Renavex + SGLT2 inhibitor` - D$`SGLT2 inhibitor`
cat(sprintf("\nP(Renavex better than the SGLT2 inhibitor) = %.2f; P(HR < 0.85) = %.2f\n", mean(rs < 0), mean(rs < log(0.85))))
cat(sprintf("P(combination better than the SGLT2 inhibitor alone) = %.3f; P(HR < 0.70) = %.2f\n", mean(cs < 0), mean(cs < log(0.70))))
long <- data.frame(treatment = rep(trts, 5), rank = rep(1:5, each = 5), p = as.vector(rp$prob))
g <- ggplot(long, aes(rank, p)) + geom_col(fill = M7_COLOUR) + facet_wrap(~treatment, nrow = 1) +
  labs(x = "Rank (1 = lowest hazard of kidney failure)", y = "Probability", title = "Rankograms from the Bayesian network (invented trials)") + theme_minimal(base_size = 10)
ggsave("figures/day85_ranks.png", g, width = 10, height = 3.2, dpi = 110, bg = "white")
cat("figures/day85_ranks.png written\n")
```

```text
                 treatment     1     2     3     4     5 SUCRA
                   placebo 0.000 0.000 0.000 0.022 0.978 0.006
                   Kelorin 0.018 0.347 0.367 0.264 0.003 0.528
                   Renavex 0.040 0.484 0.237 0.225 0.014 0.578
 Renavex + SGLT2 inhibitor 0.940 0.038 0.015 0.006 0.002 0.977
           SGLT2 inhibitor 0.002 0.131 0.380 0.483 0.004 0.411

P(Renavex better than the SGLT2 inhibitor) = 0.70; P(HR < 0.85) = 0.28
P(combination better than the SGLT2 inhibitor alone) = 0.990; P(HR < 0.70) = 0.78
figures/day85_ranks.png written
```

![Rankograms](figures/day85_ranks.png)

SUCRA, the Bayesian counterpart of Day 84's P-score, gives almost the same order and values. The probabilities below the table are more useful:

- Renavex beats the SGLT2 inhibitor with probability 0.70, but its HR is below 0.85 with probability only 0.28.
- The combination beats the SGLT2 inhibitor alone with probability 0.99.

These are the statements that go into a review's discussion: "probably better, but not by much" is the honest summary of Renavex alone.

---

## 85.6 Consistency (30 min)

The network has one closed loop: placebo, SGLT2 inhibitor, Kelorin. Kelorin vs the SGLT2 inhibitor can be estimated directly (KS-HEAD, plus TRIAD's two active arms) and indirectly through placebo (all the other trials). If the network is consistent, the two estimates agree apart from chance.

```r
# Day 85.6: consistency in the one closed loop (placebo - SGLT2 inhibitor - Kelorin): direct against
# indirect evidence by hand, then node-splitting and the design-by-treatment decomposition in netmeta.
source("r/hta.R")
e <- read.csv("docs/m7_effects.csv"); a <- read.csv("data/evidence_arms.csv")
lr <- function(s, t) with(a[a$acronym == s & a$treatment == t, ], c(log(events / person_years), 1 / events))
k1 <- lr("KS-HEAD", "Kelorin"); s1 <- lr("KS-HEAD", "SGLT2 inhibitor"); k2 <- lr("TRIAD", "Kelorin"); s2 <- lr("TRIAD", "SGLT2 inhibitor")
direct <- ma_common(c(k1[1] - s1[1], k2[1] - s2[1]), c(k1[2] + s1[2], k2[2] + s2[2]))
pk <- e[e$treatment == "Kelorin" & e$comparator == "placebo" & e$acronym != "TRIAD", ]
ps <- e[e$treatment == "SGLT2 inhibitor" & e$comparator %in% c("placebo", "standard care") & e$acronym != "TRIAD", ]
fk <- ma_common(pk$yi, pk$vi); fs <- ma_common(ps$yi, ps$vi)
ind <- bucher(fk$mu, fk$se, fs$mu, fs$se)
diff <- direct$mu - ind[["d"]]; se <- sqrt(direct$se^2 + ind[["se"]]^2)
cat("Kelorin vs SGLT2 inhibitor (log HR, SE):\n")
cat(sprintf("  direct (KS-HEAD + TRIAD):            %s, SE %.3f\n", hr_text(direct$mu, direct$mu + c(-1.96, 1.96) * direct$se), direct$se))
cat(sprintf("  indirect via placebo (other trials):  %s, SE %.3f\n", hr_text(ind[["d"]], ind[c("lower", "upper")]), ind[["se"]]))
cat(sprintf("  inconsistency factor (direct - indirect): %.3f (SE %.3f), z = %.2f, p = %.2f; ratio of HRs %.2f\n",
            diff, se, diff / se, 2 * pnorm(-abs(diff / se)), exp(diff)))
nm <- netmeta_fit()
ns <- netmeta::netsplit(nm)
i <- which(!is.na(ns$direct.random$TE) & !is.na(ns$indirect.random$TE))
cat("\nnetmeta node-splitting (random effects; comparisons with both direct and indirect evidence; back-calculation):\n")
print(data.frame(comparison = ns$comparison[i], direct = round(exp(ns$direct.random$TE[i]), 2), indirect = round(exp(ns$indirect.random$TE[i]), 2),
                 ratio = round(exp(ns$compare.random$TE[i]), 2), p = round(ns$compare.random$p[i], 2)), row.names = FALSE)
dd <- netmeta::decomp.design(nm)
q <- dd$Q.decomp
cat("\ndesign-by-treatment decomposition of Q:\n"); print(round(q, 2))
write.csv(data.frame(direct = direct$mu, direct_se = direct$se, indirect = ind[["d"]], indirect_se = ind[["se"]], diff = diff, se = se),
          "docs/m7_consistency.csv", row.names = FALSE)
cat("docs/m7_consistency.csv written\n")
```

```text
Kelorin vs SGLT2 inhibitor (log HR, SE):
  direct (KS-HEAD + TRIAD):            0.75 (0.51 to 1.09), SE 0.193
  indirect via placebo (other trials):  1.05 (0.85 to 1.30), SE 0.108
  inconsistency factor (direct - indirect): -0.341 (SE 0.221), z = -1.54, p = 0.12; ratio of HRs 0.71

netmeta node-splitting (random effects; comparisons with both direct and indirect evidence; back-calculation):
              comparison direct indirect ratio    p
 Kelorin:SGLT2 inhibitor   0.75     1.07  0.70 0.11
         Kelorin:placebo   0.82     0.46  1.78 0.02
 SGLT2 inhibitor:placebo   0.77     1.07  0.72 0.20

design-by-treatment decomposition of Q:
                    Q df pval
Total           13.87 14 0.46
Within designs   7.08 11 0.79
Between designs  6.79  3 0.08
docs/m7_consistency.csv written
```

Three summaries of the same loop:

- **By hand:** the direct estimate (HR 0.75) favours Kelorin and the indirect one (1.05) does not, with a ratio of 0.71 and p = 0.12.
- **netmeta's node-splitting** (back-calculation) gives three splits with p from 0.02 to 0.20. They are not three tests: one loop has one degree of freedom for inconsistency.
- **The design-by-treatment decomposition** splits Day 84's Q = 13.9 into heterogeneity within designs (7.1 on 11 df) and inconsistency between designs (6.8 on 3 df, p = 0.08).

Guidance on inconsistency (NICE DSU TSD 4, the Cochrane Handbook) treats a test result as one input, alongside the size of the disagreement and whether the trials in the loop differ in effect modifiers. Here KS-HEAD is open label and TRIAD's placebo arm had fewer events than the others (Day 84.3): reasons to look, not proof of a problem.

---

## 85.7 Four chains, four answers (15 min)

**Bug of the day.** Short chains, no warm-up and a tiny Metropolis step for τ, started far apart. The pooled draws are read off as the result.

```r
# Day 85.7 bug of the day: short chains, no warm-up and a tiny Metropolis step for tau, started far apart -
# and the results read off as if the sampler had converged.
source("r/hta.R")
dat <- nma_data()
bad <- bayes_nma(dat, iter = 300, warmup = 1, chains = 4, step = 0.02, inits = c(0.005, 0.1, 0.5, 1.5), seed = 7)
good <- bayes_nma(dat, iter = 5000, warmup = 1000, chains = 4)
for (lab in c("bug", "right")) {
  f <- if (lab == "bug") bad else good; P <- pooled(f)
  rs <- P[, "Renavex"] - P[, "SGLT2 inhibitor"]
  cat(sprintf("%-6s tau median %.3f (chain medians %s); R-hat tau %.2f; Renavex vs SGLT2 HR %.2f (%.2f-%.2f)\n", lab, median(P[, "tau"]),
              paste(sprintf("%.3f", sapply(f$chains, function(m) median(m[, "tau"]))), collapse = ", "), rhat(f$chains, ncol(P)),
              exp(median(rs)), exp(quantile(rs, .025)), exp(quantile(rs, .975))))
}
cat("Each chain stays near where it started, so the pooled draws are a mixture of four different answers. R-hat far\n",
    "above 1.01 says so; one chain alone would have looked fine.\n", sep = "")
```

```text
bug    tau median 0.253 (chain medians 0.004, 0.094, 0.479, 1.244); R-hat tau 9.55; Renavex vs SGLT2 HR 0.93 (0.28-2.64)
right  tau median 0.082 (chain medians 0.083, 0.078, 0.085, 0.085); R-hat tau 1.00; Renavex vs SGLT2 HR 0.93 (0.67-1.26)
Each chain stays near where it started, so the pooled draws are a mixture of four different answers. R-hat far
above 1.01 says so; one chain alone would have looked fine.
```

Each chain sits near its starting value of τ (from 0.004 to 1.24), so the pooled draws mix four different models. The interval for Renavex vs the SGLT2 inhibitor becomes 0.28 to 2.64. R-hat of 9.6 makes the failure obvious, but only if someone computes it. One chain alone would have looked perfectly stable. Run several chains from dispersed starting values, discard a warm-up, and report R-hat and the effective sample size with every Bayesian result.

---

## 85.8 The prior on tau (20 min)

**Try it (20 min).** Refit the network with half-normal priors on τ with SDs of 0.1, 0.5 and 2. How much do the estimates move?

<details><summary>Solution</summary>

```r
# Day 85.8 Try it: how much does the prior on tau matter with 17 trials?
source("r/hta.R")
dat <- nma_data()
for (sdv in c(0.1, 0.5, 2)) {
  f <- bayes_nma(dat, iter = 4000, warmup = 1000, chains = 4, tau_sd = sdv)
  P <- pooled(f); rs <- P[, "Renavex"] - P[, "SGLT2 inhibitor"]; cs <- P[, "Renavex + SGLT2 inhibitor"] - P[, "SGLT2 inhibitor"]
  cat(sprintf("half-normal(%.1f): tau %.3f (%.3f-%.3f); Renavex vs SGLT2 %.2f (%.2f-%.2f); combination vs SGLT2 %.2f (%.2f-%.2f)\n", sdv,
              median(P[, "tau"]), quantile(P[, "tau"], .025), quantile(P[, "tau"], .975),
              exp(median(rs)), exp(quantile(rs, .025)), exp(quantile(rs, .975)), exp(median(cs)), exp(quantile(cs, .025)), exp(quantile(cs, .975))))
}
```

```text
half-normal(0.1): tau 0.055 (0.003-0.170); Renavex vs SGLT2 0.93 (0.71-1.22); combination vs SGLT2 0.59 (0.40-0.87)
half-normal(0.5): tau 0.081 (0.005-0.257); Renavex vs SGLT2 0.93 (0.68-1.26); combination vs SGLT2 0.59 (0.39-0.90)
half-normal(2.0): tau 0.084 (0.005-0.269); Renavex vs SGLT2 0.93 (0.67-1.26); combination vs SGLT2 0.59 (0.39-0.90)
```

The posterior of τ moves (median 0.055 with the tight prior, 0.084 with the vague one), but the relative effects barely change, and their intervals narrow only a little with the tight prior. With 17 trials the data dominate. With three or four trials, the prior on τ can decide the result. That is why Turner and colleagues derived informative priors for τ from the Cochrane Library, and why a submission should state its prior and show a sensitivity analysis.

</details>

---

## 85.9 Truth check (20 min)

```r
# Day 85.9 truth check: the Bayesian estimates, tau and the loop against the course world's truth.
source("r/hta.R")
pp <- read.csv("data/truth/evidence_params.csv"); v <- setNames(pp$value, pp$parameter)
D <- read.csv("docs/m7_bayes_draws.csv", check.names = FALSE)
truth <- c("SGLT2 inhibitor" = v[["log_hr_sglt2_vs_placebo"]], "Kelorin" = v[["log_hr_kelorin_vs_placebo"]], "Renavex" = v[["log_hr_renavex_vs_placebo"]])
truth["Renavex + SGLT2 inhibitor"] <- truth[["Renavex"]] + truth[["SGLT2 inhibitor"]]
for (t in names(truth)) {
  x <- D[[t]] - D$`SGLT2 inhibitor`; tv <- truth[[t]] - truth[["SGLT2 inhibitor"]]
  if (t != "SGLT2 inhibitor") cat(sprintf("%-26s vs SGLT2: posterior %.2f (%.2f-%.2f), truth %.2f, posterior P(HR <= truth) %.2f\n", t,
                                          exp(median(x)), exp(quantile(x, .025)), exp(quantile(x, .975)), exp(tv), mean(x <= tv)))
}
cat(sprintf("tau: posterior median %.3f (95%% CrI %.3f-%.3f), truth %.2f\n", median(D$tau), quantile(D$tau, .025), quantile(D$tau, .975), v[["tau"]]))
cs <- read.csv("docs/m7_consistency.csv")
cat(sprintf("loop: the generator has no inconsistency (true Kelorin vs SGLT2 %.2f); direct %.2f, indirect %.2f, so the p = %.2f signal is chance\n",
            exp(truth[["Kelorin"]] - truth[["SGLT2 inhibitor"]]), exp(cs$direct), exp(cs$indirect), 2 * pnorm(-abs(cs$diff / cs$se))))
```

```text
Kelorin                    vs SGLT2: posterior 0.95 (0.75-1.18), truth 0.94, posterior P(HR <= truth) 0.45
Renavex                    vs SGLT2: posterior 0.93 (0.67-1.26), truth 0.82, posterior P(HR <= truth) 0.21
Renavex + SGLT2 inhibitor  vs SGLT2: posterior 0.59 (0.39-0.91), truth 0.70, posterior P(HR <= truth) 0.78
tau: posterior median 0.081 (95% CrI 0.005-0.253), truth 0.10
loop: the generator has no inconsistency (true Kelorin vs SGLT2 0.94); direct 0.75, indirect 1.05, so the p = 0.12 signal is chance
```

The posterior covers every true value. The true τ (0.10) sits near the middle of its posterior; DerSimonian–Laird had estimated 0. The posterior puts the true Renavex-vs-SGLT2 HR (0.82) at its 21st percentile and the true combination effect (0.70) at its 78th: chance in a few trials, carried honestly into wide intervals. The loop is consistent in the course world, so the p = 0.12 by hand (and the node-split's 0.02) are chance. That is the reason not to act on a single node-split.

---

## 85.10 Mini-project and Python check (40 min)

```r
# Day 85.10 mini-project: the Bayesian NMA and consistency section, and the hand-off to the PSA.
source("r/hta.R")
b <- read.csv("docs/m7_bayes_nma.csv"); D <- read.csv("docs/m7_bayes_draws.csv", check.names = FALSE); cs <- read.csv("docs/m7_consistency.csv")
cdraw <- D$`Renavex + SGLT2 inhibitor` - D$`SGLT2 inhibitor`; rdraw <- D$Renavex - D$`SGLT2 inhibitor`
md <- c("# Bayesian network meta-analysis and consistency (course exercise)", "", "*All trials are invented.*", "",
  "We refitted the network in a Bayesian framework (normal likelihood for the log rate ratios, vague normal priors on the relative effects, half-normal prior with SD 0.5 on the between-trial SD). Four chains of 5,000 iterations (1,000 warm-up) converged (split R-hat below 1.01 for every parameter).", "",
  "| Treatment | HR vs placebo, random effects (95% CrI) | HR vs placebo, common effect | HR vs SGLT2 inhibitor, random effects |", "|---|---|---|---|",
  sprintf("| %s | %s | %s | %s |", b$treatment, b$random_vs_placebo, b$common_vs_placebo, b$random_vs_sglt2), "",
  sprintf("The between-trial SD was small (posterior median %.2f, 95%% CrI %.2f to %.2f). The common-effect model fitted as well (DIC 2.8 lower), but the random-effects credible intervals are reported because they allow for heterogeneity that 17 trials cannot rule out.", median(D$tau), quantile(D$tau, .025), quantile(D$tau, .975)), "",
  sprintf("**Consistency.** In the only closed loop, the direct estimate of Kelorin vs the SGLT2 inhibitor (HR %.2f) differs from the indirect estimate through placebo (HR %.2f); the difference is compatible with chance (p = %.2f), and the design-by-treatment test gives p = 0.08. Node-splitting flags the Kelorin vs placebo split (p = 0.02), but the three splits test the same loop.", exp(cs$direct), exp(cs$indirect), 2 * pnorm(-abs(cs$diff / cs$se))), "",
  sprintf("**For the PSA.** Use the joint posterior draws (`docs/m7_bayes_draws.csv`) so that correlated effects stay correlated: Renavex vs SGLT2 inhibitor HR %.2f (95%% CrI %.2f-%.2f), P(Renavex better) = %.2f; combination vs SGLT2 inhibitor HR %.2f (%.2f-%.2f).",
          exp(median(rdraw)), exp(quantile(rdraw, .025)), exp(quantile(rdraw, .975)), mean(rdraw < 0), exp(median(cdraw)), exp(quantile(cdraw, .025)), exp(quantile(cdraw, .975))))
writeLines(md, "docs/m7_bayes_nma.md")
cat(strwrap(md[length(md)], 100), sep = "\n"); cat("docs/m7_bayes_nma.md written\n")
```

```markdown
# Bayesian network meta-analysis and consistency (course exercise)

*All trials are invented.*

We refitted the network in a Bayesian framework (normal likelihood for the log rate ratios, vague normal priors on the relative effects, half-normal prior with SD 0.5 on the between-trial SD). Four chains of 5,000 iterations (1,000 warm-up) converged (split R-hat below 1.01 for every parameter).

| Treatment | HR vs placebo, random effects (95% CrI) | HR vs placebo, common effect | HR vs SGLT2 inhibitor, random effects |
|---|---|---|---|
| Kelorin | 0.76 (0.62-0.92) | 0.77 (0.66-0.90) | 0.96 (0.75-1.19) |
| Renavex | 0.73 (0.55-0.97) | 0.73 (0.59-0.91) | 0.93 (0.67-1.26) |
| Renavex + SGLT2 inhibitor | 0.47 (0.31-0.74) | 0.46 (0.32-0.67) | 0.59 (0.39-0.90) |
| SGLT2 inhibitor | 0.79 (0.69-0.92) | 0.78 (0.70-0.87) | reference |

The between-trial SD was small (posterior median 0.08, 95% CrI 0.00 to 0.25). The common-effect model fitted as well (DIC 2.8 lower), but the random-effects credible intervals are reported because they allow for heterogeneity that 17 trials cannot rule out.

**Consistency.** In the only closed loop, the direct estimate of Kelorin vs the SGLT2 inhibitor (HR 0.75) differs from the indirect estimate through placebo (HR 1.05); the difference is compatible with chance (p = 0.12), and the design-by-treatment test gives p = 0.08. Node-splitting flags the Kelorin vs placebo split (p = 0.02), but the three splits test the same loop.

**For the PSA.** Use the joint posterior draws (`docs/m7_bayes_draws.csv`) so that correlated effects stay correlated: Renavex vs SGLT2 inhibitor HR 0.93 (95% CrI 0.67-1.26), P(Renavex better) = 0.70; combination vs SGLT2 inhibitor HR 0.59 (0.39-0.91).
```

> **Why it matters at work:** sponsors' network meta-analyses for CDA-AMC and INESSS are often Bayesian, fitted in WinBUGS, JAGS, Stan or multinma, and reviewers check the same things you did today. They look for convergence diagnostics, the prior on heterogeneity, a common- versus random-effects choice made on more than DIC, and inconsistency checks. Feeding joint posterior draws into the PSA keeps the effects' correlation; drawing each HR independently from its own interval loses it.
>
> **Where you'll meet this:** NICE DSU TSD 2 (the GLM framework) and TSD 4 (inconsistency); the Cochrane Handbook (version 6.5), chapter 11; multinma (Phillippo) and its vignettes; Vehtari and colleagues on R-hat; CDA-AMC's Quantitative Methods Manual on indirect treatment comparisons.

The exact posterior of the relative effects at τ = 0.08, in numpy (`d_given_tau()` in R gives the same numbers):

```python
"""Day 85: the exact posterior of the relative effects given tau, at tau = 0.08, in numpy."""

import numpy as np
import pandas as pd

a = pd.read_csv("data/evidence_arms.csv")
a["node"] = a.treatment.replace({"standard care": "placebo"})
trts = ["Kelorin", "Renavex", "Renavex + SGLT2 inhibitor", "SGLT2 inhibitor"]
y, X, V, S = [], [], [], []
for _, s in a.groupby("study_id", sort=False):
    lr = np.log(s.events / s.person_years).values
    v = 1 / s.events.values
    k = len(s) - 1
    for t, r in zip(s.node.iloc[1:], lr[1:]):
        x = np.zeros(4)
        if t != "placebo":
            x[trts.index(t)] += 1
        if s.node.iloc[0] != "placebo":
            x[trts.index(s.node.iloc[0])] -= 1
        y.append(r - lr[0])
        X.append(x)
    V.append(np.diag(v[1:]) + v[0])
    S.append(0.5 * np.ones((k, k)) + 0.5 * np.eye(k))


def block(ms):
    n = sum(len(m) for m in ms)
    out, i = np.zeros((n, n)), 0
    for m in ms:
        out[i : i + len(m), i : i + len(m)] = m
        i += len(m)
    return out


y, X, V, S = np.array(y), np.array(X), block(V), block(S)
tau = 0.08
W = np.linalg.inv(V + tau**2 * S)
C = np.linalg.inv(X.T @ W @ X + np.eye(4) / 100)
m = C @ X.T @ W @ y
for t, mu, sd in zip(trts, m, np.sqrt(np.diag(C))):
    print(f"{t:27s} HR vs placebo {np.exp(mu):.3f} (posterior SD of log HR {sd:.3f}, given tau = 0.08)")
```

```text
Kelorin                     HR vs placebo 0.759 (posterior SD of log HR 0.092, given tau = 0.08)
Renavex                     HR vs placebo 0.734 (posterior SD of log HR 0.125, given tau = 0.08)
Renavex + SGLT2 inhibitor   HR vs placebo 0.470 (posterior SD of log HR 0.206, given tau = 0.08)
SGLT2 inhibitor             HR vs placebo 0.792 (posterior SD of log HR 0.065, given tau = 0.08)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 85: Bayesian NMA by Gibbs sampling, convergence, DIC, ranks, loop consistency, prior on tau"
```

### Day 85 checklist

- [ ] I write the network as a model with random effects integrated out, and sample its posterior
- [ ] I check convergence with several chains, R-hat and effective sample size, and an exact answer where one exists
- [ ] I choose between random and common effects using DIC and judgement, and report the choice
- [ ] I report posterior probabilities that answer a payer's question, not only ranks
- [ ] I test a loop for inconsistency by hand, by node-splitting and by design-by-treatment decomposition, and read the results together

## Bloc français (30 min)

**Thème : la méta-analyse en réseau bayésienne.**

> Nous avons ajusté le réseau dans un cadre bayésien. Les quatre chaînes ont convergé (R-hat inférieur à 1,01). Le rapport des risques instantanés de Renavex par rapport à l'inhibiteur du SGLT2 est de 0,93 (intervalle de crédibilité à 95 % : 0,67 à 1,26) ; la probabilité que Renavex soit supérieur est de 0,70. La boucle fermée ne montre pas d'incohérence significative.

| Français | English |
|---|---|
| l'approche bayésienne | Bayesian approach |
| la loi a priori | prior distribution |
| la loi a posteriori | posterior distribution |
| l'intervalle de crédibilité | credible interval |
| la chaîne de Markov | Markov chain |
| la convergence | convergence |
| la période de chauffe | warm-up (burn-in) |
| la taille d'échantillon effective | effective sample size |
| l'écart-type inter-études | between-study standard deviation |
| l'incohérence | inconsistency |
| la comparaison directe / indirecte | direct / indirect comparison |
| la probabilité d'être le meilleur | probability of being best |

**Exercices**

1. Translate: "A single chain can look stable without having converged."
2. Translate: « La probabilité que Renavex soit supérieur est de 0,70, mais celle d'un gain important n'est que de 0,28. »
3. In three French sentences, explain why the posterior draws, not separate intervals, should feed the probabilistic analysis.

<details><summary>Réponses</summary>

1. *Une seule chaîne peut sembler stable sans avoir convergé.*
2. "The probability that Renavex is better is 0.70, but the probability of a large gain is only 0.28."
3. Example: *Les effets relatifs estimés dans un même réseau sont corrélés. Les tirages a posteriori conservent ces corrélations. Des tirages indépendants pour chaque rapport des risques fausseraient l'incertitude du modèle économique.*

</details>

---

# DAY 86 — Population-Adjusted Indirect Comparisons: MAIC and STC

A sponsor has individual patient data from its own trial, but only the publications of the comparator's trial. If the two trials enrolled different patients, and some of those differences change how well the treatments work, a standard indirect comparison is biased. Matching-adjusted indirect comparison (MAIC) reweights the sponsor's patients to look like the comparator trial's published baseline table. Simulated treatment comparison (STC) adjusts with an outcome model instead. Today you run both for Renavex (REN-301's individual data) against the SGLT2 inhibitor in NEPHRA's population. You see what they cost in precision, and you see what neither can fix.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 86.1 Anchored, unanchored, and what must be adjusted |
| 0:25 – 1:15 | 86.2 MAIC: weights by the method of moments |
| 1:15 – 1:30 | Break |
| 1:30 – 1:55 | 86.3 The weights |
| 1:55 – 2:25 | 86.4 STC: adjusting with an outcome model |
| 2:25 – 2:40 | Break |
| 2:40 – 3:05 | 86.5 Unanchored comparisons |
| 3:05 – 3:20 | 86.6 Matching on everything |
| 3:20 – 3:45 | 86.7 When there is an effect modifier |
| 3:45 – 4:05 | 86.8 Truth check |
| 4:05 – 5:00 | 86.9 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 86.1 Anchored, unanchored, and what must be adjusted (25 min)

NICE DSU TSD 18 (Phillippo, Ades, Dias, Palmer, Abrams and Welton, December 2016; summarized in *Medical Decision Making* in 2018) sets out two cases.

- **Anchored.** The two trials share a comparator (here placebo). The relative effect of each drug against placebo is protected by randomization; only differences in *effect modifiers* between the trials can bias the indirect comparison. Adjust for those.
- **Unanchored.** There is no common comparator, for example a single-arm study. The comparison is between arms of different studies, so every *prognostic factor* and every effect modifier must be adjusted for. That is the assumption of a perfectly specified observational study.

TSD 18 says anchored comparisons are always preferred. It allows unanchored ones only when there is no connected network of randomized evidence or the evidence includes single-arm studies, and then with justification.

---

## 86.2 MAIC: weights by the method of moments (50 min)

Signorovitch and colleagues' method gives each patient in the sponsor's trial a weight w = exp(Zα), where Z holds the patient's covariates minus the comparator trial's published means. Minimizing Σ exp(Zα) makes the weighted means equal the published ones exactly. Adding squared terms centred on the published SDs matches the spreads as well. The comparator trial's published effect is then compared with the sponsor's reweighted effect, anchored on placebo.

```r
# MAIC weights by the method of moments (Signorovitch): with the individual covariates centred on the
# aggregate targets, minimise sum(exp(Z a)); at the minimum the weighted means equal the targets.
maic_weights <- function(Z) {
  Z <- as.matrix(Z)
  f <- function(a) sum(exp(Z %*% a)); g <- function(a) colSums(Z * drop(exp(Z %*% a)))
  a <- optim(rep(0, ncol(Z)), f, g, method = "BFGS", control = list(reltol = 1e-14, maxit = 1000))$par
  w <- drop(exp(Z %*% a))
  w / mean(w)
}
ess_w <- function(w) sum(w)^2 / sum(w^2)

# The REN-301 individual data, with years to kidney failure (or censoring) for a Cox model.
ren301_ipd <- function() {
  tr <- read.csv("data/renavex_trial.csv")
  d0 <- as.Date(tr$randomized)
  end <- pmin(as.Date(ifelse(tr$kidney_failure_date == "", NA, tr$kidney_failure_date)),
              as.Date(ifelse(tr$death_date == "", NA, tr$death_date)), as.Date(tr$last_contact), na.rm = TRUE)
  data.frame(id = tr$patient_id, rx = as.integer(tr$arm == "renavex"), age = tr$age, egfr = tr$egfr, male = as.integer(tr$sex == "M"),
             region = tr$region, time = as.numeric(end - d0) / 365.25, kf = as.integer(tr$kidney_failure_date != ""))
}

# Aggregate targets of the comparator trial, read from a published baseline table.
agd_targets <- function(file = "data/nephra_baseline.csv") {
  b <- read.csv(file); v <- function(ch, st) as.numeric(b$value[b$characteristic == ch & b$statistic == st])
  c(age = v("age, years", "mean"), age_sd = v("age, years", "sd"), egfr = v("eGFR, mL/min/1.73 m2", "mean"),
    egfr_sd = v("eGFR, mL/min/1.73 m2", "sd"), male = v("male", "percent") / 100)
}

# Centred matching variables: means (and, with sd = TRUE, second moments) of age and eGFR, share male.
maic_Z <- function(ipd, tg, vars = c("age", "egfr", "male"), sd = TRUE) {
  Z <- sapply(vars, function(v) ipd[[v]] - tg[[v]])
  if (sd) for (v in intersect(vars, c("age", "egfr")))
    Z <- cbind(Z, setNames(data.frame((ipd[[v]] - tg[[v]])^2 - tg[[paste0(v, "_sd")]]^2), paste0(v, "_sq")))
  as.matrix(Z)
}

# Weighted Cox model of Renavex vs placebo: log HR and its robust (sandwich) standard error.
weighted_cox <- function(ipd, w = rep(1, nrow(ipd))) {
  f <- survival::coxph(survival::Surv(time, kf) ~ rx, data = ipd, weights = w, robust = TRUE)
  c(log_hr = unname(coef(f)), se = unname(sqrt(f$var[1, 1])))
}
```

```r
# Day 86.2-86.4: REN-301's individual data against NEPHRA's published baseline table; MAIC weights; the
# anchored comparison of Renavex with the SGLT2 inhibitor in NEPHRA's population.
source("r/hta.R")
ipd <- ren301_ipd(); tg <- agd_targets()
e <- read.csv("docs/m7_effects.csv"); nep <- e[e$acronym == "NEPHRA", ]
cmp <- data.frame(characteristic = c("age, mean", "age, SD", "eGFR, mean", "eGFR, SD", "male, %"),
                  REN_301 = c(mean(ipd$age), sd(ipd$age), mean(ipd$egfr), sd(ipd$egfr), 100 * mean(ipd$male)),
                  NEPHRA = c(tg[["age"]], tg[["age_sd"]], tg[["egfr"]], tg[["egfr_sd"]], 100 * tg[["male"]]))
w1 <- maic_weights(maic_Z(ipd, tg, sd = FALSE)); w2 <- maic_weights(maic_Z(ipd, tg, sd = TRUE))
wm <- function(w) c(weighted.mean(ipd$age, w), sqrt(weighted.mean((ipd$age - weighted.mean(ipd$age, w))^2, w)), weighted.mean(ipd$egfr, w),
                    sqrt(weighted.mean((ipd$egfr - weighted.mean(ipd$egfr, w))^2, w)), 100 * weighted.mean(ipd$male, w))
cmp$weighted_means <- wm(w1); cmp$weighted_means_sds <- wm(w2)
cmp[-1] <- round(cmp[-1], 1); print(cmp, row.names = FALSE)
cat(sprintf("\neffective sample size of 3,000: means matched %.0f (%.0f%%), means and SDs %.0f (%.0f%%); largest weight %.1f / %.1f (mean 1)\n",
            ess_w(w1), 100 * ess_w(w1) / nrow(ipd), ess_w(w2), 100 * ess_w(w2) / nrow(ipd), max(w1), max(w2)))
cat(sprintf("patients with eGFR < 40 (outside NEPHRA's range): %d, total weight %.1f%% (means matched), %.1f%% (means and SDs)\n",
            sum(ipd$egfr < 40), 100 * sum(w1[ipd$egfr < 40]) / sum(w1), 100 * sum(w2[ipd$egfr < 40]) / sum(w2)))
u <- weighted_cox(ipd); m1 <- weighted_cox(ipd, w1); m2 <- weighted_cox(ipd, w2)
res <- data.frame(analysis = c("unadjusted (Bucher)", "MAIC, means", "MAIC, means and SDs"),
                  ren_vs_placebo = c(u[1], m1[1], m2[1]), se_rp = c(u[2], m1[2], m2[2]))
res$ren_vs_sglt2 <- res$ren_vs_placebo - nep$yi; res$se <- sqrt(res$se_rp^2 + nep$sei^2)
cat(sprintf("\nNEPHRA, SGLT2 inhibitor vs placebo (published): HR %.2f (%.2f-%.2f)\n", nep$hr, nep$lower_95, nep$upper_95))
print(data.frame(analysis = res$analysis, `Renavex vs placebo (REN-301)` = hr_text(res$ren_vs_placebo, NULL),
                 `Renavex vs SGLT2 in NEPHRA's population` = mapply(function(m, s) hr_text(m, m + c(-1.96, 1.96) * s), res$ren_vs_sglt2, res$se), check.names = FALSE), row.names = FALSE)
set.seed(2026)
bt <- replicate(500, { i <- sample(nrow(ipd), replace = TRUE); b <- ipd[i, ]; w <- maic_weights(maic_Z(b, tg, sd = TRUE)); weighted_cox(b, w)[1] })
cat(sprintf("bootstrap (500 resamples, weights re-estimated each time): SE of the log HR %.3f vs robust %.3f\n", sd(bt), m2[2]))
write.csv(data.frame(id = ipd$id, w_means = w1, w_means_sds = w2), "docs/m7_maic_weights.csv", row.names = FALSE)
write.csv(res, "docs/m7_maic.csv", row.names = FALSE)
cat("docs/m7_maic.csv and docs/m7_maic_weights.csv written\n")
```

```text
 characteristic REN_301 NEPHRA weighted_means weighted_means_sds
      age, mean    65.7   62.7           62.7               62.7
        age, SD     8.9    9.0            8.9                9.0
     eGFR, mean    42.5   51.1           51.1               51.1
       eGFR, SD    10.0    5.2            7.8                5.2
        male, %    61.3   55.9           55.9               55.9

effective sample size of 3,000: means matched 1434 (48%), means and SDs 1376 (46%); largest weight 7.1 / 6.1 (mean 1)
patients with eGFR < 40 (outside NEPHRA's range): 1280, total weight 10.8% (means matched), 2.4% (means and SDs)

NEPHRA, SGLT2 inhibitor vs placebo (published): HR 0.68 (0.47-0.97)
            analysis Renavex vs placebo (REN-301) Renavex vs SGLT2 in NEPHRA's population
 unadjusted (Bucher)                         0.72                     1.06 (0.69 to 1.65)
         MAIC, means                         0.70                     1.03 (0.61 to 1.73)
 MAIC, means and SDs                         0.77                     1.13 (0.65 to 1.97)
bootstrap (500 resamples, weights re-estimated each time): SE of the log HR 0.215 vs robust 0.215
docs/m7_maic.csv and docs/m7_maic_weights.csv written
```

NEPHRA enrolled patients with better kidney function (mean eGFR 51.1, range 40–60) than REN-301 (42.5, range 25–60). Matching means and SDs leaves an effective sample size of 1,376 of 3,000 (46%), and the 1,280 patients below 40 now carry 2.4% of the weight.

Reweighting moves Renavex's HR against placebo from 0.72 to 0.77, and the anchored comparison from 1.06 to 1.13. The interval widens from 0.69–1.65 to 0.65–1.97. The sandwich SE matches a bootstrap that re-estimates the weights each time (0.215 both). Every version leans on NEPHRA's SGLT2 result (HR 0.68), which pushes Renavex's apparent value down.

---

## 86.3 The weights (25 min)

```r
# Day 86.4: the MAIC weights - their spread, and the eGFR distribution before and after weighting.
source("r/hta.R")
suppressPackageStartupMessages(library(ggplot2))
ipd <- ren301_ipd(); w <- read.csv("docs/m7_maic_weights.csv")
d <- rbind(data.frame(egfr = ipd$egfr, w = 1, version = "REN-301 as randomized"), data.frame(egfr = ipd$egfr, w = w$w_means_sds, version = "REN-301 reweighted to NEPHRA"))
g <- ggplot(d, aes(egfr, weight = w, fill = version)) + geom_histogram(aes(y = after_stat(density)), binwidth = 2.5, alpha = 0.6, position = "identity") +
  geom_vline(xintercept = c(40, 60), linetype = 2, colour = "grey40") + scale_fill_manual(values = c("grey60", M7_COLOUR), name = NULL) +
  labs(x = "Baseline eGFR (mL/min/1.73 m2); dashed: NEPHRA's eligibility range", y = "Density", title = "Matching REN-301 to NEPHRA's published baseline table") +
  theme_minimal(base_size = 11) + theme(legend.position = "bottom")
ggsave("figures/day86_weights.png", g, width = 9, height = 4.5, dpi = 110, bg = "white")
cat("figures/day86_weights.png written\n")
```

![MAIC weights](figures/day86_weights.png)

TSD 18 asks for the effective sample size and the distribution of the weights in every submission. A small effective sample size, or a few patients carrying a large share of the weight, means the comparator's population barely overlaps the sponsor's. In that case the adjusted estimate rests on a handful of patients. Here the overlap is reasonable: there are many REN-301 patients in NEPHRA's eGFR range.

---

## 86.4 STC: adjusting with an outcome model (30 min)

An STC fits an outcome model in the individual data with the covariates centred on the comparator trial's means. The treatment coefficient (with treatment-by-covariate interactions for the effect modifiers) is then the effect for a patient with the comparator trial's average characteristics.

```r
# Day 86.5: simulated treatment comparison - an outcome model in REN-301 with the covariates centred on
# NEPHRA's means, so the treatment coefficient is the effect at NEPHRA's average patient.
source("r/hta.R")
library(survival)
ipd <- ren301_ipd(); tg <- agd_targets()
e <- read.csv("docs/m7_effects.csv"); nep <- e[e$acronym == "NEPHRA", ]
ipd$age_c <- ipd$age - tg[["age"]]; ipd$egfr_c <- ipd$egfr - tg[["egfr"]]; ipd$male_c <- ipd$male - tg[["male"]]
f0 <- coxph(Surv(time, kf) ~ rx, data = ipd)
f1 <- coxph(Surv(time, kf) ~ rx + age_c + egfr_c + male_c, data = ipd)
f2 <- coxph(Surv(time, kf) ~ rx * (age_c + egfr_c + male_c), data = ipd)
cat("Cox models in REN-301 (log HRs):\n"); print(round(summary(f2)$coefficients[, c(1, 3, 5)], 3))
cat(sprintf("\ninteractions (treatment x covariates): likelihood-ratio p = %.2f\n", anova(f1, f2)$`Pr(>|Chi|)`[2]))
row <- function(lab, f) { b <- coef(f)[["rx"]]; s <- sqrt(vcov(f)["rx", "rx"]); d <- b - nep$yi; ss <- sqrt(s^2 + nep$sei^2)
  data.frame(model = lab, ren_vs_placebo = sprintf("%.3f", exp(b)), ren_vs_sglt2 = hr_text(d, d + c(-1.96, 1.96) * ss)) }
print(rbind(row("treatment only", f0), row("+ prognostic factors (centred)", f1), row("+ interactions (STC)", f2)), row.names = FALSE)
cat("\nWithout interactions the treatment coefficient is a conditional HR. Here adjusting leaves it at 0.724, because\n",
    "events are rare; with common events a conditional HR drifts from the marginal HR that NEPHRA reports\n",
    "(non-collapsibility). The interaction model moves the estimate on the strength of a sex interaction with p = 0.08.\n", sep = "")
```

```text
Cox models in REN-301 (log HRs):
            coef se(coef) Pr(>|z|)
rx        -0.410    0.202    0.042
age_c      0.003    0.009    0.781
egfr_c    -0.033    0.008    0.000
male_c    -0.245    0.163    0.134
rx:age_c   0.004    0.014    0.755
rx:egfr_c -0.004    0.013    0.739
rx:male_c  0.446    0.256    0.081

interactions (treatment x covariates): likelihood-ratio p = 0.35
                          model ren_vs_placebo        ren_vs_sglt2
                 treatment only          0.724 1.06 (0.69 to 1.65)
 + prognostic factors (centred)          0.724 1.06 (0.69 to 1.65)
           + interactions (STC)          0.664 0.98 (0.57 to 1.67)

Without interactions the treatment coefficient is a conditional HR. Here adjusting leaves it at 0.724, because
events are rare; with common events a conditional HR drifts from the marginal HR that NEPHRA reports
(non-collapsibility). The interaction model moves the estimate on the strength of a sex interaction with p = 0.08.
```

Two cautions follow. First, the coefficient from an adjusted Cox model is a conditional hazard ratio. Hazard ratios are non-collapsible, so it is not the marginal HR the comparator trial published, although the difference is negligible here (0.724 both ways) because events are rare. Second, the interaction model's estimate (0.98) moved because of a sex interaction with p = 0.08, which is noise in the course world. An STC is only as good as its choice of effect modifiers, and that choice should come from clinical evidence before the data are seen.

---

## 86.5 Unanchored comparisons (25 min)

```r
# Day 86.6: unanchored comparisons - Renavex's arm against NEPHRA's SGLT2 arm, ignoring both placebo arms -
# and the check that shows why they are fragile: do the reweighted REN-301 placebo patients match NEPHRA's?
source("r/hta.R")
ipd <- ren301_ipd(); w <- read.csv("docs/m7_maic_weights.csv")$w_means_sds
a <- read.csv("data/evidence_arms.csv"); nep <- a[a$acronym == "NEPHRA", ]
rate <- function(sel, ww = rep(1, nrow(ipd))) sum(ww[sel] * ipd$kf[sel]) / sum(ww[sel] * ipd$time[sel])
nr <- function(t) with(nep[nep$treatment == t, ], events / person_years)
tab <- data.frame(arm = c("placebo", "Renavex / SGLT2 inhibitor"),
  REN_301 = 100 * c(rate(ipd$rx == 0), rate(ipd$rx == 1)), REN_301_weighted = 100 * c(rate(ipd$rx == 0, w), rate(ipd$rx == 1, w)),
  NEPHRA = 100 * c(nr("placebo"), nr("SGLT2 inhibitor")))
tab[-1] <- round(tab[-1], 2); cat("kidney failure per 100 person-years:\n"); print(tab, row.names = FALSE)
cat(sprintf("\nunanchored, Renavex vs SGLT2 inhibitor: naive %.2f; MAIC-weighted %.2f\n", rate(ipd$rx == 1) / nr("SGLT2 inhibitor"),
            rate(ipd$rx == 1, w) / nr("SGLT2 inhibitor")))
cat(sprintf("check on the placebo arms: reweighted REN-301 placebo %.2f vs NEPHRA placebo %.2f per 100 PY (ratio %.2f)\n",
            100 * rate(ipd$rx == 0, w), 100 * nr("placebo"), rate(ipd$rx == 0, w) / nr("placebo")))
cat("An unanchored comparison assumes the weighting has removed every difference in baseline risk between the trials.\n",
    "The placebo arms show it has not: what is left is credited to the drugs.\n", sep = "")
```

```text
kidney failure per 100 person-years:
                       arm REN_301 REN_301_weighted NEPHRA
                   placebo    5.21             3.65   3.95
 Renavex / SGLT2 inhibitor    3.78             2.80   2.69

unanchored, Renavex vs SGLT2 inhibitor: naive 1.41; MAIC-weighted 1.04
check on the placebo arms: reweighted REN-301 placebo 3.65 vs NEPHRA placebo 3.95 per 100 PY (ratio 0.92)
An unanchored comparison assumes the weighting has removed every difference in baseline risk between the trials.
The placebo arms show it has not: what is left is credited to the drugs.
```

Comparing Renavex's arm with NEPHRA's SGLT2 arm directly gives 1.41. Weighting brings it to 1.04, because REN-301's patients had worse kidney function. The check that matters is in the first row. After weighting, REN-301's *placebo* patients should fail at NEPHRA's placebo rate if age, eGFR and sex captured every difference between the trials. They fail at 3.65 against 3.95 per 100 person-years. The 8% that is left (differences between the trials' sites, eras, definitions and chance) goes straight into an unanchored estimate. Here it would be read as a difference between the drugs.

---

## 86.6 Matching on everything (15 min)

**Bug of the day.** Every baseline variable in the published table is matched, including region (NEPHRA: 100% European).

```r
# Day 86.7 bug of the day: matching on every baseline variable available - here NEPHRA's region (100% Europe) -
# whether or not it modifies the treatment effect.
source("r/hta.R")
ipd <- ren301_ipd(); tg <- agd_targets()
e <- read.csv("docs/m7_effects.csv"); nep <- e[e$acronym == "NEPHRA", ]
ipd$europe <- as.integer(ipd$region == "Europe")
Z <- cbind(maic_Z(ipd, tg, sd = TRUE), europe = ipd$europe - 0.999)        # 100% cannot be matched exactly; 99.9% nearly
wb <- maic_weights(Z); w <- maic_weights(maic_Z(ipd, tg, sd = TRUE))
for (lab in c("bug", "right")) {
  ww <- if (lab == "bug") wb else w; m <- weighted_cox(ipd, ww); d <- m[1] - nep$yi; s <- sqrt(m[2]^2 + nep$sei^2)
  cat(sprintf("%-5s ESS %4.0f of 3,000; share of weight on European patients %.1f%%; Renavex vs SGLT2 %s\n", lab, ess_w(ww),
              100 * sum(ww[ipd$europe == 1]) / sum(ww), hr_text(d, d + c(-1.96, 1.96) * s)))
}
cat("Region is not an effect modifier here, so matching on it buys no reduction in bias and throws away two thirds of the\n",
    "effective sample. In an anchored MAIC, match on effect modifiers only (NICE DSU TSD 18).\n", sep = "")
```

```text
bug   ESS  440 of 3,000; share of weight on European patients 99.9%; Renavex vs SGLT2 1.41 (0.65 to 3.08)
right ESS 1376 of 3,000; share of weight on European patients 31.3%; Renavex vs SGLT2 1.13 (0.65 to 1.97)
Region is not an effect modifier here, so matching on it buys no reduction in bias and throws away two thirds of the
effective sample. In an anchored MAIC, match on effect modifiers only (NICE DSU TSD 18).
```

Matching on region cuts the effective sample size to 440 and makes the result rest on the 904 European patients. The estimate jumps to 1.41 on noise, and the interval widens to 0.65–3.08. In an anchored comparison, a variable that does not modify the treatment effect adds variance and no reduction in bias. Choose effect modifiers from clinical evidence and say why.

---

## 86.7 When there is an effect modifier (25 min)

**Try it (25 min).** In the course world neither drug's effect depends on patient characteristics, so adjustment has nothing to remove. Simulate a case where it does: trial AB (individual data) in which B's effect grows with a covariate x, and trial AC (aggregate) that enrolled patients with higher x. Compare Bucher's comparison with MAIC over 300 simulated pairs of trials.

<details><summary>Solution</summary>

```r
# Day 86.8 Try it: when there IS an effect modifier, does MAIC remove the bias that Bucher's method keeps?
# A simulation: trial AB (individual data) and trial AC (aggregate), both against placebo A.
set.seed(86)
sim <- function() {
  n <- 1000
  x_ab <- rnorm(n, 0, 1); x_ac_mean <- 0.8                       # AC enrolled patients with higher x
  rx <- rbinom(n, 1, 0.5)
  logit <- -1 + 0.5 * x_ab + rx * (-0.2 - 0.4 * x_ab)            # B's effect grows with x (effect modifier)
  y <- rbinom(n, 1, plogis(logit))
  x_ac <- rnorm(n, x_ac_mean, 1); rx2 <- rbinom(n, 1, 0.5)         # AC trial: C's effect -0.5, no modifier
  y2 <- rbinom(n, 1, plogis(-1 + 0.5 * x_ac + rx2 * -0.5))
  d_ac <- coef(glm(y2 ~ rx2, family = binomial))[2]
  # true B vs C in AC's population: marginal log odds ratios by simulation of a large AC population
  xb <- rnorm(2e5, x_ac_mean, 1)
  lor <- function(p1, p0) log(mean(p1) / (1 - mean(p1))) - log(mean(p0) / (1 - mean(p0)))
  truth <- lor(plogis(-1 + 0.5 * xb - 0.2 - 0.4 * xb), plogis(-1 + 0.5 * xb)) - lor(plogis(-1 + 0.5 * xb - 0.5), plogis(-1 + 0.5 * xb))
  d_ab <- coef(glm(y ~ rx, family = binomial))[2]
  z <- x_ab - mean(x_ac); a <- optimize(function(a) sum(exp(a * z)), c(-10, 10))$minimum; w <- exp(a * z)
  d_ab_w <- coef(suppressWarnings(glm(y ~ rx, family = binomial, weights = w)))[2]
  c(bucher = unname(d_ab - d_ac), maic = unname(d_ab_w - d_ac), truth = truth, ess = sum(w)^2 / sum(w^2))
}
r <- t(replicate(300, sim()))
cat(sprintf("B vs C in AC's population, log odds ratio (300 simulated pairs of trials): truth %.3f\n", mean(r[, "truth"])))
cat(sprintf("  Bucher:  mean %.3f (bias %+.3f), SD %.3f\n", mean(r[, "bucher"]), mean(r[, "bucher"] - r[, "truth"]), sd(r[, "bucher"])))
cat(sprintf("  MAIC:    mean %.3f (bias %+.3f), SD %.3f; mean ESS %.0f of 1,000\n", mean(r[, "maic"]), mean(r[, "maic"] - r[, "truth"]), sd(r[, "maic"]), mean(r[, "ess"])))
```

```text
B vs C in AC's population, log odds ratio (300 simulated pairs of trials): truth -0.075
  Bucher:  mean 0.241 (bias +0.316), SD 0.202
  MAIC:    mean -0.052 (bias +0.023), SD 0.249; mean ESS 527 of 1,000
```

Bucher's comparison is biased by +0.32 on the log-odds scale (it reports B's effect in AB's population, not AC's). MAIC removes almost all of it (+0.02) at the cost of a larger SD (0.25 against 0.20) and half the effective sample size. This is the trade MAIC offers: less bias where effect modification is real, more variance always.

</details>

---

## 86.8 Truth check (20 min)

```r
# Day 86.9 truth check: Renavex vs the SGLT2 inhibitor, every method against the truth.
source("r/hta.R")
pp <- read.csv("data/truth/evidence_params.csv"); v <- setNames(pp$value, pp$parameter)
tt <- read.csv("data/truth/evidence_truth.csv")
truth <- exp(v[["log_hr_renavex_vs_placebo"]] - v[["log_hr_sglt2_vs_placebo"]])
m <- read.csv("docs/m7_maic.csv"); nm <- read.csv("docs/m7_nma.csv")
nep_true <- tt$true_log_hr_vs_first_arm[tt$acronym == "NEPHRA" & tt$treatment == "SGLT2 inhibitor"]
cat(sprintf("truth: Renavex vs SGLT2 inhibitor HR %.2f in every population (no effect modifiers in the course world)\n", truth))
cat(sprintf("NEPHRA's SGLT2 effect: published HR 0.68; NEPHRA's own true HR %.2f (true average %.2f)\n\n", exp(nep_true), exp(v[["log_hr_sglt2_vs_placebo"]])))
print(data.frame(method = c(m$analysis, "unanchored MAIC (Day 86.6)", "network meta-analysis, all 17 trials (Day 84)"),
                 estimate = c(sprintf("%.2f", exp(m$ren_vs_sglt2)), "1.04", sprintf("%.2f", nm$vs_sglt2_hr[nm$treatment == "Renavex"]))), row.names = FALSE)
cat("\nEvery single-anchor comparison inherits NEPHRA's chance result for the SGLT2 inhibitor. Population adjustment\n",
    "cannot fix that. Anchoring the SGLT2 inhibitor on all its trials (the network) reduces the dependence on one trial,\n",
    "though chance in the large trials still leaves it at 0.93.\n", sep = "")
```

```text
truth: Renavex vs SGLT2 inhibitor HR 0.82 in every population (no effect modifiers in the course world)
NEPHRA's SGLT2 effect: published HR 0.68; NEPHRA's own true HR 0.79 (true average 0.85)

                                        method estimate
                           unadjusted (Bucher)     1.06
                                   MAIC, means     1.03
                           MAIC, means and SDs     1.13
                    unanchored MAIC (Day 86.6)     1.04
 network meta-analysis, all 17 trials (Day 84)     0.93

Every single-anchor comparison inherits NEPHRA's chance result for the SGLT2 inhibitor. Population adjustment
cannot fix that. Anchoring the SGLT2 inhibitor on all its trials (the network) reduces the dependence on one trial,
though chance in the large trials still leaves it at 0.93.
```

The true HR of Renavex against the SGLT2 inhibitor is 0.82 in any population. Every comparison through NEPHRA lands between 1.03 and 1.13, because NEPHRA's published SGLT2 result (0.68) is more favourable than its own true effect (0.79). No population adjustment can fix chance in the anchor trial. Using every trial that informs the SGLT2 inhibitor's effect (the network) reduces that dependence: 0.93, still off by chance in the large trials, but closer and more precise.

---

## 86.9 Mini-project and Python check (55 min)

```r
# Day 86.10 mini-project: the population-adjusted indirect comparison, reported the way NICE DSU TSD 18 asks.
source("r/hta.R")
m <- read.csv("docs/m7_maic.csv"); ipd <- ren301_ipd(); w <- read.csv("docs/m7_maic_weights.csv")$w_means_sds; tg <- agd_targets()
f <- function(i) hr_text(m$ren_vs_sglt2[i], m$ren_vs_sglt2[i] + c(-1.96, 1.96) * m$se[i])
md <- c("# Population-adjusted indirect comparison: Renavex vs SGLT2 inhibitor (course exercise)", "", "*All trials are invented.*", "",
  "**Question.** Renavex vs the SGLT2 inhibitor in the population of NEPHRA (mean eGFR 51, age 63), using individual data from REN-301 and NEPHRA's published results. The comparison is anchored on placebo.", "",
  "**Effect modifiers.** None is established for Renavex or SGLT2 inhibitors on kidney failure. We matched on eGFR (a plausible modifier: NEPHRA excluded eGFR below 40), age and sex, including the SDs of age and eGFR. Region was not matched: it is not a plausible effect modifier, and matching on it would cut the effective sample size from 1,376 to 440.", "",
  sprintf("**Weights.** Effective sample size %.0f of 3,000 (%.0f%%); largest weight %.1f (mean 1); patients with eGFR below 40 carry %.1f%% of the weight.", ess_w(w), 100 * ess_w(w) / 3000, max(w), 100 * sum(w[ipd$egfr < 40]) / sum(w)), "",
  "| Analysis | Renavex vs SGLT2 inhibitor, HR (95% CI) |", "|---|---|",
  sprintf("| %s | %s |", m$analysis, sapply(seq_len(nrow(m)), f)), "| Simulated treatment comparison (Cox, centred covariates, interactions) | 0.98 (0.57 to 1.67) |",
  "| Unanchored MAIC (not recommended) | 1.04 |", "| Network meta-analysis, 17 trials (Day 84) | 0.93 (0.74 to 1.19) |", "",
  "**Interpretation.** Population adjustment changes little, as expected when no effect modifier is known, and widens the interval. Every comparison through NEPHRA alone rests on one trial's SGLT2 result (HR 0.68); the network, which anchors the SGLT2 inhibitor on ten trials, is the better basis for the economic model. A population-adjusted comparison is worth its cost only when effect modifiers are known and distributed differently between the trials.")
writeLines(md, "docs/m7_maic.md")
cat(md[9], sep = "\n"); cat("docs/m7_maic.md written\n")
```

```markdown
# Population-adjusted indirect comparison: Renavex vs SGLT2 inhibitor (course exercise)

*All trials are invented.*

**Question.** Renavex vs the SGLT2 inhibitor in the population of NEPHRA (mean eGFR 51, age 63), using individual data from REN-301 and NEPHRA's published results. The comparison is anchored on placebo.

**Effect modifiers.** None is established for Renavex or SGLT2 inhibitors on kidney failure. We matched on eGFR (a plausible modifier: NEPHRA excluded eGFR below 40), age and sex, including the SDs of age and eGFR. Region was not matched: it is not a plausible effect modifier, and matching on it would cut the effective sample size from 1,376 to 440.

**Weights.** Effective sample size 1376 of 3,000 (46%); largest weight 6.1 (mean 1); patients with eGFR below 40 carry 2.4% of the weight.

| Analysis | Renavex vs SGLT2 inhibitor, HR (95% CI) |
|---|---|
| unadjusted (Bucher) | 1.06 (0.69 to 1.65) |
| MAIC, means | 1.03 (0.61 to 1.73) |
| MAIC, means and SDs | 1.13 (0.65 to 1.97) |
| Simulated treatment comparison (Cox, centred covariates, interactions) | 0.98 (0.57 to 1.67) |
| Unanchored MAIC (not recommended) | 1.04 |
| Network meta-analysis, 17 trials (Day 84) | 0.93 (0.74 to 1.19) |

**Interpretation.** Population adjustment changes little, as expected when no effect modifier is known, and widens the interval. Every comparison through NEPHRA alone rests on one trial's SGLT2 result (HR 0.68); the network, which anchors the SGLT2 inhibitor on ten trials, is the better basis for the economic model. A population-adjusted comparison is worth its cost only when effect modifiers are known and distributed differently between the trials.
```

> **Why it matters at work:** population-adjusted comparisons are common in Canadian submissions, especially unanchored MAICs built on single-arm trials in oncology. An ISPOR 2025 review of CDA-AMC oncology submissions from 2020 to 2024 found unanchored population-adjusted comparisons in about a fifth of the indirect comparisons. Reviewers ask the questions you answered today: which variables, why, the effective sample size, the weights, and whether an anchored analysis was possible. Consultancies run MAICs for sponsors; agencies' methods teams critique them.
>
> **Where you'll meet this:** NICE DSU TSD 18 and its worked R example; Phillippo and colleagues in *Medical Decision Making* (2018); CDA-AMC's Quantitative Methods Manual on indirect comparisons; Signorovitch and colleagues on MAIC.

The weights again, with scipy:

```python
"""Day 86: MAIC weights by the method of moments with scipy, and the weighted means they produce."""

import numpy as np
import pandas as pd
from scipy.optimize import minimize

t = pd.read_csv("data/renavex_trial.csv")
b = pd.read_csv("data/nephra_baseline.csv")
get = lambda ch, st: float(b.loc[(b.characteristic == ch) & (b.statistic == st), "value"].iloc[0])
age, age_sd = get("age, years", "mean"), get("age, years", "sd")
eg, eg_sd = get("eGFR, mL/min/1.73 m2", "mean"), get("eGFR, mL/min/1.73 m2", "sd")
male = get("male", "percent") / 100
x_age, x_eg, x_m = t.age.values.astype(float), t.egfr.values, (t.sex == "M").values.astype(float)
Z = np.column_stack([x_age - age, x_eg - eg, x_m - male, (x_age - age) ** 2 - age_sd**2, (x_eg - eg) ** 2 - eg_sd**2])
res = minimize(lambda a: np.exp(Z @ a).sum(), np.zeros(5), jac=lambda a: Z.T @ np.exp(Z @ a), method="BFGS", options={"gtol": 1e-10})
w = np.exp(Z @ res.x)
w = w / w.mean()
print(f"weighted age {np.average(x_age, weights=w):.2f}, eGFR {np.average(x_eg, weights=w):.2f}, male {np.average(x_m, weights=w):.3f}")
print(f"ESS {w.sum() ** 2 / (w**2).sum():.0f}, largest weight {w.max():.2f}")
```

```text
weighted age 62.70, eGFR 51.10, male 0.559
ESS 1376, largest weight 6.12
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 86: anchored and unanchored MAIC, STC, effective sample size, effect-modifier simulation"
```

### Day 86 checklist

- [ ] I distinguish anchored from unanchored comparisons and know what each must adjust for
- [ ] I compute MAIC weights by the method of moments, matching means and SDs, and report the effective sample size and the weights
- [ ] I fit an STC with centred covariates and explain why an adjusted HR is conditional
- [ ] I check an unanchored comparison on the common arms and explain what it cannot remove
- [ ] I choose effect modifiers from clinical evidence, not by matching every variable available

## Bloc français (30 min)

**Thème : la comparaison indirecte ajustée par appariement.**

> Nous avons pondéré les patients de l'essai REN-301 pour reproduire les caractéristiques initiales publiées de l'essai NEPHRA. La taille d'échantillon effective est de 1 376 patients sur 3 000. La comparaison, ancrée sur le placebo, donne un rapport des risques instantanés de 1,13 (IC à 95 % : 0,65 à 1,97) ; elle dépend fortement du résultat d'un seul essai de l'inhibiteur du SGLT2.

| Français | English |
|---|---|
| la comparaison indirecte ajustée par appariement (MAIC) | matching-adjusted indirect comparison |
| la comparaison de traitements simulée (STC) | simulated treatment comparison |
| les données individuelles des patients | individual patient data |
| les données agrégées | aggregate data |
| la pondération | weighting |
| le modificateur d'effet | effect modifier |
| le facteur pronostique | prognostic factor |
| la comparaison ancrée / non ancrée | anchored / unanchored comparison |
| la taille d'échantillon effective | effective sample size |
| les caractéristiques initiales | baseline characteristics |
| l'essai à un seul bras | single-arm trial |
| le chevauchement des populations | population overlap |

**Exercices**

1. Translate: "An unanchored comparison assumes every prognostic factor has been adjusted for."
2. Translate: « Apparier sur une variable qui ne modifie pas l'effet ajoute de la variance sans réduire le biais. »
3. In three French sentences, explain to a reviewer why the anchored comparison through NEPHRA is less reliable than the network.

<details><summary>Réponses</summary>

1. *Une comparaison non ancrée suppose que tous les facteurs pronostiques ont été pris en compte.*
2. "Matching on a variable that does not modify the effect adds variance without reducing bias."
3. Example: *La comparaison ancrée passe par un seul essai de l'inhibiteur du SGLT2, dont le résultat est favorable par hasard. Le réseau utilise les dix essais de ce médicament. Son estimation dépend donc moins d'un seul résultat.*

</details>

---

# DAY 87 — Surrogate Endpoints: eGFR Slope and Kidney Failure

Kidney failure takes years to happen, so trials that wait for it are large and long. A treatment's effect on how fast eGFR declines can be measured in two or three years. Regulators and HTA agencies are asked to accept that surrogate, and economic models are asked to turn it into an effect on kidney failure. Today you assess eGFR slope at the three levels of evidence: biological, individual and trial level. You then predict the kidney-failure effect of a trial that measured only the slope, and see where the surrogate breaks.

| Time | Block |
|---|---|
| 0:00 – 0:25 | 87.1 Three levels of evidence |
| 0:25 – 0:55 | 87.2 The individual level |
| 0:55 – 1:40 | 87.3 The trial level |
| 1:40 – 1:55 | Break |
| 1:55 – 2:25 | 87.4 Errors in the surrogate: the bivariate model |
| 2:25 – 2:55 | 87.5 Predicting REN-305 |
| 2:55 – 3:10 | Break |
| 3:10 – 3:25 | 87.6 From individuals to treatments |
| 3:25 – 3:50 | 87.7 Leave one class out |
| 3:50 – 4:10 | 87.8 Truth check |
| 4:10 – 5:00 | 87.9 Mini-project and Python check |
| 5:00 – 5:30 | Bloc français |

---

## 87.1 Three levels of evidence (25 min)

Frameworks for surrogate endpoints in HTA, including the ISPOR task force's recommendations and NICE DSU TSD 20 (Bujkiewicz and colleagues, 2019, updated 2022), distinguish three levels:

1. **Biological plausibility.** The surrogate lies on the causal path to the outcome.
2. **Individual-level association.** Patients with a worse surrogate value have worse outcomes.
3. **Trial-level association.** Across randomized trials, *treatment effects* on the surrogate predict *treatment effects* on the outcome. Only this level supports using a surrogate to estimate a treatment's effect.

TSD 20 recommends bivariate (multivariate) meta-analysis for the third level, because it allows for the estimation error in both effects.

The real-world anchor is a 2023 analysis in *Nature Medicine* by Inker and colleagues for the CKD-EPI Clinical Trials Consortium: individual data from 66 studies and 186,312 participants. Treatment effects on the 3-year total eGFR slope were strongly associated with effects on the clinical endpoint (median R² 0.97, 95% credible interval 0.82–1.00). The association for the chronic slope (from month 3) was weaker (R² 0.55). The authors concluded that total slope can serve as a primary endpoint in CKD progression trials. The course data imitate that structure with invented trials.

---

## 87.2 The individual level (30 min)

```r
# Per-person eGFR decline (mL/min/1.73 m2 per year, positive = losing function): least-squares slope of the
# eGFR tests before a cut-off date, for people with at least min_tests tests spanning a year or more.
person_slopes <- function(labs, before = "2026-01-01", min_tests = 3) {
  l <- labs[labs$test == "egfr" & labs$lab_date < before, ]
  l$t <- as.numeric(as.Date(l$lab_date) - as.Date("2024-01-01")) / 365.25
  agg <- function(x) tapply(x, l$person_id, mean)
  n <- tapply(l$t, l$person_id, length); span <- tapply(l$t, l$person_id, function(x) diff(range(x)))
  mt <- agg(l$t); my <- agg(l$value); mty <- agg(l$t * l$value); mtt <- agg(l$t^2)
  b <- (mty - mt * my) / (mtt - mt^2)
  ok <- n >= min_tests & span >= 1
  data.frame(person_id = names(b)[ok], decline = -unname(b[ok]), tests = unname(n[ok]), mean_egfr = unname(my[ok]))
}
```

```r
# Day 87.2: individual-level association - people whose eGFR fell faster in 2024-2025 more often reached
# kidney failure in 2026-2028 (the Module 3 real-world cohort).
source("r/hta.R")
labs <- read.csv("data/rwe_labs.csv"); ev <- read.csv("data/rwe_events.csv"); pe <- read.csv("data/rwe_persons.csv")
s <- person_slopes(labs)
s$kf <- as.integer(s$person_id %in% ev$person_id[ev$event == "kidney_failure"])
cat(sprintf("people with 3+ eGFR tests over at least a year before 2026: %d of %d; kidney failure 2026-2028: %d (%.1f%%)\n",
            nrow(s), nrow(pe), sum(s$kf), 100 * mean(s$kf)))
s$q <- cut(s$decline, quantile(s$decline, 0:5 / 5), include.lowest = TRUE, labels = paste0("Q", 1:5))
print(do.call(rbind, lapply(split(s, s$q), function(x) data.frame(fifth = x$q[1], decline = sprintf("%.1f to %.1f", min(x$decline), max(x$decline)),
                                                                   people = nrow(x), kf_percent = round(100 * mean(x$kf), 1)))), row.names = FALSE)
m0 <- glm(kf ~ decline, family = binomial, data = s); m <- glm(kf ~ decline + mean_egfr, family = binomial, data = s)
or <- function(f) sprintf("%.2f (95%% CI %.2f-%.2f)", exp(coef(f)[2]), exp(confint.default(f)[2, 1]), exp(confint.default(f)[2, 2]))
cat(sprintf("\nodds ratio for kidney failure per 1 mL/min/1.73 m2/year faster decline: %s; adjusted for mean eGFR %s\n", or(m0), or(m)))
tr <- read.csv("data/truth/rwe_truth.csv")
cat(sprintf("correlation of the estimated decline with each person's true slope (truth file): %.2f (lab noise and short follow-up)\n",
            cor(s$decline, tr$slope[match(s$person_id, tr$person_id)])))
write.csv(data.frame(per_unit_or = exp(coef(m0)[2])), "docs/m7_individual_surrogacy.csv", row.names = FALSE)
```

```text
people with 3+ eGFR tests over at least a year before 2026: 9644 of 9805; kidney failure 2026-2028: 437 (4.5%)
 fifth       decline people kf_percent
    Q1 -12.1 to -0.8   1929        3.1
    Q2   -0.8 to 1.1   1929        3.8
    Q3    1.1 to 2.7   1928        4.6
    Q4    2.7 to 4.6   1929        5.4
    Q5   4.6 to 14.9   1929        5.7

odds ratio for kidney failure per 1 mL/min/1.73 m2/year faster decline: 1.07 (95% CI 1.04-1.11); adjusted for mean eGFR 1.03 (95% CI 1.00-1.07)
correlation of the estimated decline with each person's true slope (truth file): 0.33 (lab noise and short follow-up)
```

People in the fastest-declining fifth reached kidney failure almost twice as often (5.7% against 3.1%), but the association per unit is weak: odds ratio 1.07. That is mostly measurement: a slope estimated from a few noisy tests over two years correlates only 0.33 with each person's true slope (truth check). Either way, the individual level shows prognosis. It does not show that a drug which slows the decline will prevent kidney failure.

---

## 87.3 The trial level (45 min)

`surrogate_trials.csv` holds, for 30 trial contrasts in 8 classes, the treatment effect on the 3-year total slope (mean difference, mL/min/1.73 m² per year) and on kidney failure (HR). The evidence base of Days 81–84 contributes 18 contrasts; 12 come from older trials of other interventions.

```r
# Day 87.3-87.4: trial-level surrogacy - do treatment effects on eGFR slope predict treatment effects on
# kidney failure across trials? A weighted meta-regression, then a bivariate random-effects meta-analysis
# that also allows for the error in each trial's slope estimate (NICE DSU TSD 20).
source("r/hta.R")
suppressPackageStartupMessages(library(metafor))
s <- surrogate_data(); d <- s[!is.na(s$yi), ]
cat(sprintf("%d trial contrasts with both outcomes (%d classes); REN-305 has the slope only\n", nrow(d), length(unique(d$class))))
mr <- rma(yi, vi, mods = ~ si, data = d, method = "REML")
m0 <- rma(yi, vi, data = d, method = "REML")
r2 <- max(0, 1 - mr$tau2 / m0$tau2)
cat(sprintf("\nmeta-regression of log HR on slope effect: intercept %.3f (SE %.3f), slope %.3f (SE %.3f) per mL/min/1.73 m2/year; residual tau %.3f; R2 (share of tau2 explained) %.2f\n",
            mr$b[1], mr$se[1], mr$b[2], mr$se[2], sqrt(mr$tau2), r2))
no_oxa <- rma(yi, vi, mods = ~ si, data = d[!grepl("Oxavir", d$class), ], method = "REML")
m0n <- rma(yi, vi, data = d[!grepl("Oxavir", d$class), ], method = "REML")
cat(sprintf("without the Oxavir trials: intercept %.3f, slope %.3f (SE %.3f), residual tau %.3f, R2 %.2f\n", no_oxa$b[1], no_oxa$b[2], no_oxa$se[2],
            sqrt(no_oxa$tau2), max(0, 1 - no_oxa$tau2 / m0n$tau2)))
# bivariate: two outcomes per trial with known within-trial covariance (correlation rho_w assumed), and
# unstructured between-trial covariance of the true effects
biv <- function(dd, rho_w) {
  long <- data.frame(id = rep(seq_len(nrow(dd)), each = 2), outcome = rep(c("slope", "kf"), nrow(dd)), y = as.vector(rbind(dd$si, dd$yi)))
  V <- as.matrix(Matrix::bdiag(lapply(seq_len(nrow(dd)), function(i) { c12 <- rho_w * sqrt(dd$svi[i] * dd$vi[i]); matrix(c(dd$svi[i], c12, c12, dd$vi[i]), 2) })))
  f <- rma.mv(y ~ 0 + outcome, V, random = ~ outcome | id, struct = "UN", data = long, method = "REML")
  S <- f$G; dimnames(S) <- list(c("kf", "slope"), c("kf", "slope"))          # rma.mv orders the levels alphabetically
  lam <- S["kf", "slope"] / S["slope", "slope"]
  c(lambda = lam, intercept = coef(f)[["outcomekf"]] - lam * coef(f)[["outcomeslope"]], R2 = S["kf", "slope"]^2 / (S["kf", "kf"] * S["slope", "slope"]),
    resid_sd = sqrt(S["kf", "kf"] - S["kf", "slope"]^2 / S["slope", "slope"]))
}
dn <- d[!grepl("Oxavir", d$class), ]
out <- t(sapply(c(0, -0.2, -0.4), function(r) biv(dn, r)))
cat("\nbivariate random-effects meta-analysis (without Oxavir), by assumed within-trial correlation:\n")
print(data.frame(rho_within = c(0, -0.2, -0.4), round(out, 3)), row.names = FALSE)
write.csv(data.frame(model = c("meta-regression, all", "meta-regression, without Oxavir"), intercept = c(mr$b[1], no_oxa$b[1]),
                     slope = c(mr$b[2], no_oxa$b[2]), slope_se = c(mr$se[2], no_oxa$se[2]), resid_tau = sqrt(c(mr$tau2, no_oxa$tau2))),
          "docs/m7_surrogate_fit.csv", row.names = FALSE)
cat("docs/m7_surrogate_fit.csv written\n")
```

```text
30 trial contrasts with both outcomes (8 classes); REN-305 has the slope only

meta-regression of log HR on slope effect: intercept -0.149 (SE 0.067), slope -0.103 (SE 0.084) per mL/min/1.73 m2/year; residual tau 0.098; R2 (share of tau2 explained) 0.13
without the Oxavir trials: intercept -0.053, slope -0.293 (SE 0.096), residual tau 0.041, R2 0.85

bivariate random-effects meta-analysis (without Oxavir), by assumed within-trial correlation:
 rho_within lambda intercept    R2 resid_sd
        0.0 -0.381     0.001 1.000    0.000
       -0.2 -0.336    -0.026 0.927    0.032
       -0.4 -0.272    -0.067 0.697    0.063
docs/m7_surrogate_fit.csv written
```

```r
# Day 87.4: treatment effects on eGFR slope against effects on kidney failure, by class.
source("r/hta.R")
suppressPackageStartupMessages(library(ggplot2))
s <- surrogate_data(); d <- s[!is.na(s$yi), ]; f <- read.csv("docs/m7_surrogate_fit.csv")
d$group <- ifelse(grepl("Oxavir", d$class), "Oxavir (antioxidant)", ifelse(d$class %in% c("SGLT2 inhibitor", "Kelorin", "Renavex"), "Evidence base (Days 81-84)", "Older trials"))
r305 <- s[s$acronym == "REN-305", ]
g <- ggplot(d, aes(si, exp(yi))) + geom_hline(yintercept = 1, colour = "grey60") + geom_vline(xintercept = 0, colour = "grey60") +
  geom_abline(intercept = f$intercept[2] / log(10), slope = f$slope[2] / log(10), colour = M7_COLOUR, linewidth = 1) +
  geom_point(aes(size = 1 / vi, colour = group), alpha = 0.8) + geom_vline(xintercept = r305$si, linetype = 2, colour = M7_COLOUR) +
  annotate("text", x = r305$si, y = 2.2, label = "REN-305 (slope only)", hjust = -0.05, size = 3.2, colour = M7_COLOUR) +
  scale_y_log10(breaks = c(0.5, 0.7, 1, 1.4, 2)) + scale_size_area(max_size = 7, guide = "none") +
  scale_colour_manual(values = c("Evidence base (Days 81-84)" = M7_COLOUR, "Older trials" = "#4f9cf9", "Oxavir (antioxidant)" = "#f76b15"), name = NULL) +
  labs(x = "Treatment effect on 3-year total eGFR slope (mL/min/1.73 m2 per year; > 0 = slower decline)", y = "Hazard ratio, kidney failure (log scale)",
       title = "Trial-level surrogacy: 30 invented trial contrasts", subtitle = "Line: meta-regression without Oxavir; point size: precision of the HR") +
  theme_minimal(base_size = 11) + theme(legend.position = "bottom")
ggsave("figures/day87_surrogate.png", g, width = 9, height = 5.6, dpi = 110, bg = "white")
cat("figures/day87_surrogate.png written\n")
```

![Trial-level surrogacy](figures/day87_surrogate.png)

With all 30 contrasts the relationship is weak (slope −0.10, R² 0.13). The two trials of Oxavir, an invented antioxidant, produce the largest slope effects in the data set (1.3 and 1.9) and no kidney protection. Without them, the line is clear: −0.29 on the log HR per mL/min/1.73 m²/year, residual τ 0.04, R² 0.85. Oxavir raises eGFR through a haemodynamic effect rather than by protecting the kidney. That is the classic surrogate failure: the relationship holds within mechanisms that act on the causal path, not for every drug that moves the marker.

---

## 87.4 Errors in the surrogate: the bivariate model (30 min)

A meta-regression treats each trial's slope effect as known exactly. It is not: it has a standard error of 0.10–0.40. Error in the x variable flattens a regression line (regression dilution). The bivariate random-effects meta-analysis of TSD 20 models the true effects on both outcomes as correlated across trials and the observed effects as true plus estimation error. The trial-level slope is then the between-trial covariance divided by the variance of the true slope effects.

That needs the *within-trial* correlation between the two estimated effects, which publications almost never report. The analysis therefore shows several values. With 0, the course generator's value, the bivariate slope is −0.38, close to the true −0.40, against −0.29 from the meta-regression. With stronger assumed correlations the slope flattens and R² falls. Report the sensitivity, not one number.

---

## 87.5 Predicting REN-305 (30 min)

REN-305 tested Renavex in earlier CKD (eGFR 60–90) for two years. It measured the slope (1.23, SE 0.18) and saw too few kidney failures to estimate an HR.

```r
# Day 87.5: REN-305 tested Renavex in earlier CKD (eGFR 60-90) and measured only the eGFR slope. What does
# the surrogate relationship predict for kidney failure, and how uncertain is that prediction?
source("r/hta.R")
suppressPackageStartupMessages(library(metafor))
s <- surrogate_data(); d <- s[!is.na(s$yi) & !grepl("Oxavir", s$class), ]; r <- s[s$acronym == "REN-305", ]
mr <- rma(yi, vi, mods = ~ si, data = d, method = "REML")
b <- coef(mr); V <- vcov(mr)
x <- c(1, r$si)
m <- sum(x * b); v_line <- drop(t(x) %*% V %*% x); v_slope <- b[2]^2 * r$svi
for (lab in c("line only", "+ residual between-trial variation", "+ error in REN-305's slope estimate")) {
  v <- switch(lab, "line only" = v_line, "+ residual between-trial variation" = v_line + mr$tau2, v_line + mr$tau2 + v_slope)
  cat(sprintf("%-38s predicted HR %.2f (95%% interval %.2f-%.2f)\n", lab, exp(m), exp(m - 1.96 * sqrt(v)), exp(m + 1.96 * sqrt(v))))
}
cat(sprintf("REN-305: slope effect %.2f (SE %.2f) mL/min/1.73 m2/year in %d patients per arm, 2 years, too few kidney-failure events to estimate an HR\n", r$si, r$slope_se, r$n_per_arm))
cat(sprintf("the line predicts HR 1 at a slope effect of %.2f: its negative intercept credits a small benefit even to treatments that do not change the slope\n", -b[1] / b[2]))
xs <- seq(0, 3, 0.01)
ste <- xs[which(sapply(xs, function(z) { xx <- c(1, z); sum(xx * b) + 1.96 * sqrt(drop(t(xx) %*% V %*% xx) + mr$tau2) }) < 0)[1]]
cat(sprintf("surrogate threshold effect (prediction interval for a large trial excludes HR 1): %.2f mL/min/1.73 m2/year\n", ste))
write.csv(data.frame(pred_log_hr = m, var_total = v_line + mr$tau2 + v_slope, ste = ste), "docs/m7_ren305_prediction.csv", row.names = FALSE)
```

```text
line only                              predicted HR 0.66 (95% interval 0.58-0.76)
+ residual between-trial variation     predicted HR 0.66 (95% interval 0.57-0.77)
+ error in REN-305's slope estimate    predicted HR 0.66 (95% interval 0.55-0.80)
REN-305: slope effect 1.23 (SE 0.18) mL/min/1.73 m2/year in 600 patients per arm, 2 years, too few kidney-failure events to estimate an HR
the line predicts HR 1 at a slope effect of -0.18: its negative intercept credits a small benefit even to treatments that do not change the slope
surrogate threshold effect (prediction interval for a large trial excludes HR 1): 0.24 mL/min/1.73 m2/year
```

The prediction is HR 0.66 (95% interval 0.55–0.80) once the uncertainty in the line, the residual between-trial variation and the error in REN-305's own slope estimate are all included. The surrogate threshold effect is the smallest slope effect whose prediction interval excludes no benefit: 0.24 mL/min/1.73 m²/year. A trial showing less than that tells a payer nothing about kidney failure, even if its slope result is statistically significant. One limit applies whatever the interval says. The line was estimated in trials with eGFR 25–60, so applying it to eGFR 60–90 is an assumption.

---

## 87.6 From individuals to treatments (15 min)

**Bug of the day.** The individual-level association is used to convert REN-305's slope effect into a kidney-failure effect.

```r
# Day 87.6 bug of the day: the individual-level association (people who decline faster fail more often) is
# used to translate a treatment's effect on the slope into an effect on kidney failure.
source("r/hta.R")
or <- read.csv("docs/m7_individual_surrogacy.csv")$per_unit_or
p <- read.csv("docs/m7_ren305_prediction.csv"); s <- surrogate_data(); r <- s[s$acronym == "REN-305", ]
cat(sprintf("bug: odds ratio %.3f per mL/min/1.73 m2/year among individuals -> REN-305's slope effect %.2f implies HR about %.2f\n", or, r$si, or^(-r$si)))
cat(sprintf("right: trial-level relationship -> predicted HR %.2f (95%% interval %.2f-%.2f)\n", exp(p$pred_log_hr),
            exp(p$pred_log_hr - 1.96 * sqrt(p$var_total)), exp(p$pred_log_hr + 1.96 * sqrt(p$var_total))))
cat("The individual association mixes prognosis with measurement noise (one person's slope from a few tests) and says\n",
    "nothing about what a treatment does. Surrogacy for a treatment effect has to be shown across randomized trials.\n", sep = "")
```

```text
bug: odds ratio 1.075 per mL/min/1.73 m2/year among individuals -> REN-305's slope effect 1.23 implies HR about 0.92
right: trial-level relationship -> predicted HR 0.66 (95% interval 0.55-0.80)
The individual association mixes prognosis with measurement noise (one person's slope from a few tests) and says
nothing about what a treatment does. Surrogacy for a treatment effect has to be shown across randomized trials.
```

The bug predicts HR 0.92; the trial-level relationship predicts 0.66, and the truth is 0.70. An odds ratio across patients mixes prognosis, measurement error and confounding, and has no reason to equal the effect of changing the slope with a drug. Surrogacy for a treatment effect is a trial-level property.

---

## 87.7 Leave one class out (25 min)

**Try it (25 min).** For each class, fit the line on the other classes (Oxavir always excluded) and predict the class's pooled kidney-failure effect from its pooled slope effect. Is the observed HR inside the prediction interval?

<details><summary>Solution</summary>

```r
# Day 87.7 Try it: leave each class of intervention out, fit the line on the others, and predict that class's
# pooled effect on kidney failure from its pooled effect on the slope. Does the relationship carry across
# mechanisms?
source("r/hta.R")
suppressPackageStartupMessages(library(metafor))
s <- surrogate_data(); d <- s[!is.na(s$yi), ]
res <- do.call(rbind, lapply(unique(d$class), function(cl) {
  fit <- rma(yi, vi, mods = ~ si, data = d[d$class != cl & !grepl("Oxavir", d$class), ], method = "REML")
  x <- d[d$class == cl, ]; ps <- rma(si, svi, data = x, method = "FE"); py <- rma(yi, vi, data = x, method = "FE")
  pr <- predict(fit, newmods = ps$b[1])
  data.frame(class = cl, trials = nrow(x), slope_effect = round(ps$b[1], 2), observed_hr = round(exp(py$b[1]), 2),
             predicted_hr = round(exp(pr$pred), 2), pi = sprintf("%.2f-%.2f", exp(pr$pi.lb), exp(pr$pi.ub)),
             inside = exp(py$b[1]) >= exp(pr$pi.lb) & exp(py$b[1]) <= exp(pr$pi.ub))
}))
print(res, row.names = FALSE)
```

```text
                            class trials slope_effect observed_hr predicted_hr        pi inside
                  SGLT2 inhibitor     10         0.53        0.77         0.83 0.75-0.93   TRUE
                          Kelorin      5         0.47        0.80         0.84 0.75-0.94   TRUE
                          Renavex      3         1.08        0.69         0.69 0.57-0.84   TRUE
             ACE inhibitor or ARB      4         0.89        0.80         0.74 0.67-0.81   TRUE
 Intensive blood pressure control      2         0.24        0.95         0.86 0.77-0.97   TRUE
                 Low-protein diet      2         0.20        0.81         0.91 0.79-1.04   TRUE
  Endarin (endothelin antagonist)      2         0.64        0.81         0.78 0.67-0.91   TRUE
             Oxavir (antioxidant)      2         1.56        0.96         0.60 0.49-0.74  FALSE
```

Seven of eight classes fall inside their prediction intervals, including Renavex (predicted 0.69, observed 0.69). Oxavir does not: predicted 0.60, observed 0.96. Cross-validation by mechanism is the question an agency asks before accepting a surrogate for a new drug: is the new drug's mechanism one of those for which the relationship has been shown?

</details>

---

## 87.8 Truth check (20 min)

```r
# Day 87.8 truth check: the true trial-level relationship, the fitted ones, and REN-305's true effect.
source("r/hta.R")
st <- read.csv("data/truth/surrogate_truth.csv"); f <- read.csv("docs/m7_surrogate_fit.csv"); p <- read.csv("docs/m7_ren305_prediction.csv")
cat("truth: log HR = -0.40 x slope effect (+ trial-level noise SD 0.05), except Oxavir (no kidney protection)\n")
cat(sprintf("meta-regression without Oxavir: slope %.3f (attenuated: each trial's slope effect is measured with error)\n", f$slope[2]))
cat("bivariate model, within-trial correlation 0 (the generator's): -0.381\n")
r <- st[st$acronym == "REN-305", ]
cat(sprintf("REN-305: true slope effect %.2f, true HR %.2f; predicted %.2f (95%% interval %.2f-%.2f)\n", r$true_slope_diff, exp(r$true_log_hr),
            exp(p$pred_log_hr), exp(p$pred_log_hr - 1.96 * sqrt(p$var_total)), exp(p$pred_log_hr + 1.96 * sqrt(p$var_total))))
tr <- read.csv("data/truth/rwe_truth.csv"); ev <- read.csv("data/rwe_events.csv")
tr$kf <- as.integer(tr$person_id %in% ev$person_id[ev$event == "kidney_failure"])
m <- glm(kf ~ slope, family = binomial, data = tr)
cat(sprintf("individual level with each person's TRUE slope: odds ratio %.2f per mL/min/1.73 m2/year (estimated slopes gave 1.07)\n", exp(coef(m)[2])))
```

```text
truth: log HR = -0.40 x slope effect (+ trial-level noise SD 0.05), except Oxavir (no kidney protection)
meta-regression without Oxavir: slope -0.293 (attenuated: each trial's slope effect is measured with error)
bivariate model, within-trial correlation 0 (the generator's): -0.381
REN-305: true slope effect 0.90, true HR 0.70; predicted 0.66 (95% interval 0.55-0.80)
individual level with each person's TRUE slope: odds ratio 2.08 per mL/min/1.73 m2/year (estimated slopes gave 1.07)
```

The true line has a slope of −0.40. The meta-regression's −0.29 is attenuated by error in the slope estimates; the bivariate model recovers −0.38. REN-305's true HR, 0.70, lies inside the prediction interval, even though its observed slope effect (1.23) was well above its true value (0.90). At the individual level, the true slopes give an odds ratio of 2.08 per unit, against 1.07 from the estimated slopes. The individual-level evidence was weak because of measurement, not because slope does not matter.

---

## 87.9 Mini-project and Python check (50 min)

```r
# Day 87.9 mini-project: the surrogate-endpoint assessment, organised by the three levels of evidence.
source("r/hta.R")
f <- read.csv("docs/m7_surrogate_fit.csv"); p <- read.csv("docs/m7_ren305_prediction.csv")
ci <- function(m, v) sprintf("%.2f (95%% prediction interval %.2f to %.2f)", exp(m), exp(m - 1.96 * sqrt(v)), exp(m + 1.96 * sqrt(v)))
md <- c("# Can eGFR slope stand in for kidney failure for Renavex? (course exercise)", "", "*All trials and data are invented.*", "",
  "**1. Biological plausibility.** Kidney failure is defined by eGFR falling below 15 (or dialysis); a treatment that slows the decline delays reaching it, if it does not act on eGFR through a different route (an acute haemodynamic change).", "",
  "**2. Individual level.** In the real-world cohort (9,644 people), faster decline in 2024-2025 was associated with more kidney failure in 2026-2028 (odds ratio 1.07 per mL/min/1.73 m2/year), weakly, because a slope from a few tests is noisy. This level cannot show that a treatment's effect on the slope carries to kidney failure.", "",
  sprintf("**3. Trial level.** Across 30 trial contrasts in 8 classes, the effect on kidney failure fell with the effect on the slope: %.2f on the log HR per mL/min/1.73 m2/year (meta-regression; %.2f in a bivariate model that allows for error in the slope estimates), with little residual variation (R2 0.85), once the two trials of Oxavir were set aside. Oxavir improved the slope by 1.3-1.9 without protecting the kidney: the relationship does not hold for every mechanism.", f$slope[2], -0.381), "",
  sprintf("**Prediction for REN-305.** Renavex slowed decline by 1.23 mL/min/1.73 m2/year in earlier CKD (eGFR 60-90). The relationship predicts an HR for kidney failure of %s. Renavex's class is in the evidence base and REN-301/302 confirm a kidney-failure effect, which supports the prediction; the earlier-CKD population lies outside the trials behind the line, which weakens it.", ci(p$pred_log_hr, p$var_total)), "",
  "**For the economic model.** A predicted effect from a surrogate should carry the whole prediction interval into the PSA, and the population extrapolation should be a scenario. A payer may accept slope evidence for listing with a condition to report kidney-failure outcomes.")
writeLines(md, "docs/m7_surrogate.md")
cat(strwrap(md[9], 100), sep = "\n"); cat("docs/m7_surrogate.md written\n")
```

```markdown
# Can eGFR slope stand in for kidney failure for Renavex? (course exercise)

*All trials and data are invented.*

**1. Biological plausibility.** Kidney failure is defined by eGFR falling below 15 (or dialysis); a treatment that slows the decline delays reaching it, if it does not act on eGFR through a different route (an acute haemodynamic change).

**2. Individual level.** In the real-world cohort (9,644 people), faster decline in 2024-2025 was associated with more kidney failure in 2026-2028 (odds ratio 1.07 per mL/min/1.73 m2/year), weakly, because a slope from a few tests is noisy. This level cannot show that a treatment's effect on the slope carries to kidney failure.

**3. Trial level.** Across 30 trial contrasts in 8 classes, the effect on kidney failure fell with the effect on the slope: -0.29 on the log HR per mL/min/1.73 m2/year (meta-regression; -0.38 in a bivariate model that allows for error in the slope estimates), with little residual variation (R2 0.85), once the two trials of Oxavir were set aside. Oxavir improved the slope by 1.3-1.9 without protecting the kidney: the relationship does not hold for every mechanism.

**Prediction for REN-305.** Renavex slowed decline by 1.23 mL/min/1.73 m2/year in earlier CKD (eGFR 60-90). The relationship predicts an HR for kidney failure of 0.66 (95% prediction interval 0.55 to 0.80). Renavex's class is in the evidence base and REN-301/302 confirm a kidney-failure effect, which supports the prediction; the earlier-CKD population lies outside the trials behind the line, which weakens it.

**For the economic model.** A predicted effect from a surrogate should carry the whole prediction interval into the PSA, and the population extrapolation should be a scenario. A payer may accept slope evidence for listing with a condition to report kidney-failure outcomes.
```

> **Why it matters at work:** CKD trials increasingly report eGFR slope as a primary or key secondary endpoint, and economic models of new kidney drugs have to translate it into dialysis and death. HTA agencies' methods guidance asks sponsors to justify surrogates at the three levels, and reviewers check whether the new drug's mechanism belongs to the classes behind the relationship. They also check whether the prediction's full uncertainty reaches the PSA. A slope effect turned into a kidney-failure HR with no interval is a common weakness in submissions.
>
> **Where you'll meet this:** NICE DSU TSD 20 (bivariate meta-analysis for surrogate endpoints); the ISPOR task force on surrogate endpoints in HTA; Inker and colleagues in *Nature Medicine* (2023) on GFR slope; CDA-AMC's Quantitative Methods Manual.

The common-effect meta-regression in numpy (metafor's `method = "FE"` gives the same coefficients):

```python
"""Day 87: the common-effect (weighted least squares) meta-regression of log HR on slope effect, in numpy."""

import numpy as np
import pandas as pd

s = pd.read_csv("data/surrogate_trials.csv").dropna(subset=["hr_kf"])
s = s[~s["class"].str.startswith("Oxavir")]
y = np.log(s.hr_kf.values)
v = ((np.log(s.upper_95) - np.log(s.lower_95)) / 3.919928).values ** 2
X = np.column_stack([np.ones(len(y)), s.slope_diff.values])
W = np.diag(1 / v)
b = np.linalg.solve(X.T @ W @ X, X.T @ W @ y)
print(f"{len(y)} contrasts without Oxavir: intercept {b[0]:.3f}, slope {b[1]:.3f} per mL/min/1.73 m2/year (common effect)")
```

```text
28 contrasts without Oxavir: intercept -0.049, slope -0.297 per mL/min/1.73 m2/year (common effect)
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 87: eGFR slope as a surrogate - individual and trial level, bivariate model, REN-305 prediction, STE"
```

### Day 87 checklist

- [ ] I assess a surrogate at the biological, individual and trial levels, and know which level supports a treatment-effect prediction
- [ ] I fit a trial-level meta-regression and a bivariate model, and explain why errors in the surrogate flatten the line
- [ ] I predict a final-outcome effect with an interval that carries every source of uncertainty
- [ ] I compute and explain the surrogate threshold effect
- [ ] I check whether the relationship holds across mechanisms before applying it to a new drug

## Bloc français (30 min)

**Thème : les critères de substitution.**

> La pente du DFGe est un critère de substitution de l'insuffisance rénale. D'un essai à l'autre, l'effet du traitement sur la pente prédit bien l'effet sur l'insuffisance rénale, sauf pour l'Oxavir, qui améliore la pente sans protéger le rein. Pour l'essai REN-305, le rapport des risques instantanés prédit est de 0,66 (intervalle de prédiction à 95 % : 0,55 à 0,80).

| Français | English |
|---|---|
| le critère de substitution | surrogate endpoint |
| le critère final (critère clinique) | final (clinical) outcome |
| la pente du DFGe | eGFR slope |
| le déclin de la fonction rénale | decline in kidney function |
| le niveau individuel / le niveau de l'essai | individual / trial level |
| la plausibilité biologique | biological plausibility |
| la méta-régression | meta-regression |
| la méta-analyse bivariée | bivariate meta-analysis |
| l'intervalle de prédiction | prediction interval |
| l'effet seuil du critère de substitution | surrogate threshold effect |
| le mécanisme d'action | mechanism of action |
| la dilution de la régression | regression dilution |

**Exercices**

1. Translate: "The association between patients does not show that a treatment's effect on the slope carries to kidney failure."
2. Translate: « L'Oxavir améliore la pente sans protéger le rein. »
3. In three French sentences, explain to an INESSS committee member what the surrogate threshold effect means.

<details><summary>Réponses</summary>

1. *L'association entre les patients ne montre pas que l'effet d'un traitement sur la pente se traduit en effet sur l'insuffisance rénale.*
2. "Oxavir improves the slope without protecting the kidney."
3. Example: *C'est le plus petit effet sur la pente qui permet de prédire, avec 95 % de confiance, un bénéfice sur l'insuffisance rénale. En deçà, un résultat sur la pente, même significatif, ne dit rien de l'effet clinique. Ici, il est de 0,24 mL/min/1,73 m² par an.*

</details>

---

# DAY 88 — Reading CDA-AMC and INESSS Reviews; pCPA and the Price Needed

A reimbursement review ends in two documents that people actually read: a recommendation, with conditions, and a reanalysis whose price-reduction table the pCPA negotiates with. Today you read two real reviews of finerenone, a drug close to the course's Kelorin, one from CADTH (now CDA-AMC) and one from INESSS. You then run the course's own CDA-AMC-style reanalysis of the Renavex submission with the evidence synthesis of Days 81–87, build the price table, and set out what the pCPA would negotiate with. The day ends with a mock recommendation and an INESSS-style summary in French.

| Time | Block |
|---|---|
| 0:00 – 0:40 | 88.1 How the documents are built |
| 0:40 – 1:10 | 88.2 Two reviews of finerenone |
| 1:10 – 1:25 | Break |
| 1:25 – 2:00 | 88.3 The course's reanalysis of Renavex |
| 2:00 – 2:30 | 88.4 The price-reduction table |
| 2:30 – 2:45 | Break |
| 2:45 – 3:10 | 88.5 What the pCPA negotiates with |
| 3:10 – 3:25 | 88.6 Cutting the wrong cost |
| 3:25 – 3:45 | 88.7 The Quebec price |
| 3:45 – 4:05 | 88.8 Truth check |
| 4:05 – 5:00 | 88.9 Mini-project: a mock recommendation |
| 5:00 – 5:30 | Bloc français |

---

## 88.1 How the documents are built (40 min)

**CDA-AMC.** An expert committee recommends that public drug plans reimburse, reimburse with conditions, or not reimburse. The recommendation is non-binding. Its conditions cover who starts treatment, renewal and stopping, who prescribes, and price. A 2025 study of 344 CDA-AMC recommendations by Rawson found:

- only 3 (0.9%) were unconditional, 291 (84.6%) carried clinical and/or price conditions, and 50 (14.5%) recommended against reimbursement;
- where a price reduction was set to reach $50,000 per QALY, the median reduction was 74.5%.

The recommendation is followed by clinical and pharmacoeconomic review reports. The pharmacoeconomic report lists the sponsor's results, CDA-AMC's critique, its reanalysis and a price-reduction table.

**INESSS.** INESSS advises Quebec's Minister of Health on listing a drug on the RAMQ lists. By law, therapeutic value must be recognized first. Then come the fairness of the price, the relationship between cost and effectiveness, and the consequences for population health and for the rest of the health and social services system. An *avis* follows those headings. Its recommendation can carry conditions, notably *médicament d'exception* (coverage only for recognized indications) and *atténuation du fardeau économique* (the manufacturer must help reduce the economic burden, in practice through a negotiated agreement). The Minister decides.

**pCPA.** After a positive recommendation from CDA-AMC (or INESSS for Quebec), the pan-Canadian Pharmaceutical Alliance may negotiate on behalf of the public plans. A successful negotiation ends in a letter of intent. Each province then signs its own product listing agreement, so the letter of intent is an option to fund, not a listing. A PMPRB analysis put the average time from a positive CDA-AMC recommendation to the launch of negotiations at 4.9 months, and from launch to a letter of intent at 8.1 months. For about 6% of drugs with a positive recommendation, the first negotiation ended without agreement or was not pursued. For simpler files, the pCPA's targeted and early negotiation pathways set a limit of 65 business days after the letter of engagement.

---

## 88.2 Two reviews of finerenone (30 min)

Finerenone (Kerendia, Bayer), a non-steroidal mineralocorticoid receptor antagonist for CKD with type 2 diabetes, was reviewed by both agencies in 2023. The real documents are worth reading side by side.

```r
# Day 88.1-88.2: reading two real reviews of one drug. Finerenone (Kerendia, Bayer) for CKD with type 2
# diabetes - a real drug, close to the course's Kelorin - as CADTH (now CDA-AMC) and INESSS reviewed it in 2023.
# Values transcribed from the public documents (CADTH SR0737, March/May 2023; INESSS avis transmitted July 2023);
# the sponsor's own results are redacted in both.
rows <- data.frame(
  item = c("Recommendation", "Clinical conditions", "Price condition", "Annual drug cost (submitted price)",
           "Agency's economic result", "Range of agency reanalyses", "Price reduction for $50,000/QALY",
           "Price reduction for $100,000/QALY", "Probability cost-effective at $50,000", "Budget impact", "Main uncertainties"),
  CADTH = c("Reimburse with conditions", "Prescribed in consultation with a nephrologist; not with chronic heart failure or another MRA",
            "Price reduction required", "$1,219 per patient", "No base case: model structure judged inadequate; five exploratory reanalyses",
            "ICER $70,052 to $2,994,490 per QALY", "23% to 55% across the reanalyses", "-", "-",
            "$148.3 million over 3 years (CADTH estimate)", "Few trial patients on an SGLT2 inhibitor; dialysis and cardiovascular effects; eGFR recovery allowed in the model"),
  INESSS = c("Inscription - avec conditions", "Médicament d'exception: eGFR >= 25, albuminuria >= 3 mg/mmol, add-on to standard care, no steroidal MRA",
             "Atténuation du fardeau économique", "-", "RCUD about $218,846 per QALY (reference scenario); $81,299 with cardiovascular benefits",
             "-", "about 63%", "about 48%", "3.8%", "about $56 million over 3 years (net, Quebec)", "Comparison with SGLT2-based standard care; hyperkalemia and monitoring"))
for (i in seq_len(nrow(rows))) cat(sprintf("%s\n  CADTH:  %s\n  INESSS: %s\n", rows$item[i], rows$CADTH[i], rows$INESSS[i]))
md <- c("# Two reviews of finerenone (real documents, 2023)", "",
        "| | CADTH (CDA-AMC) | INESSS |", "|---|---|---|", sprintf("| %s | %s | %s |", rows$item, rows$CADTH, rows$INESSS), "",
        "Sources: CADTH Reimbursement Recommendation and review report SR0737 (2023); INESSS, Kerendia (néphropathie), avis au ministre (2023).")
writeLines(md, "docs/m7_finerenone_reviews.md"); cat("\ndocs/m7_finerenone_reviews.md written\n")
```

```text
Recommendation
  CADTH:  Reimburse with conditions
  INESSS: Inscription - avec conditions
Clinical conditions
  CADTH:  Prescribed in consultation with a nephrologist; not with chronic heart failure or another MRA
  INESSS: Médicament d'exception: eGFR >= 25, albuminuria >= 3 mg/mmol, add-on to standard care, no steroidal MRA
Price condition
  CADTH:  Price reduction required
  INESSS: Atténuation du fardeau économique
Annual drug cost (submitted price)
  CADTH:  $1,219 per patient
  INESSS: -
Agency's economic result
  CADTH:  No base case: model structure judged inadequate; five exploratory reanalyses
  INESSS: RCUD about $218,846 per QALY (reference scenario); $81,299 with cardiovascular benefits
Range of agency reanalyses
  CADTH:  ICER $70,052 to $2,994,490 per QALY
  INESSS: -
Price reduction for $50,000/QALY
  CADTH:  23% to 55% across the reanalyses
  INESSS: about 63%
Price reduction for $100,000/QALY
  CADTH:  -
  INESSS: about 48%
Probability cost-effective at $50,000
  CADTH:  -
  INESSS: 3.8%
Budget impact
  CADTH:  $148.3 million over 3 years (CADTH estimate)
  INESSS: about $56 million over 3 years (net, Quebec)
Main uncertainties
  CADTH:  Few trial patients on an SGLT2 inhibitor; dialysis and cardiovascular effects; eGFR recovery allowed in the model
  INESSS: Comparison with SGLT2-based standard care; hyperkalemia and monitoring

docs/m7_finerenone_reviews.md written
```

Both agencies recommended listing with conditions and a lower price, from different analyses:

- **CADTH could not produce a base case.** The sponsor's model let patients' eGFR recover from kidney failure. CADTH ran five exploratory reanalyses instead, with ICERs from $70,052 to almost $3 million per QALY and price reductions of 23–55%.
- **INESSS reported a reference scenario** of about $218,846 per QALY and estimated that reaching $50,000 would need about 63% off.
- **Both flagged the same clinical gap:** the trials enrolled few patients on an SGLT2 inhibitor, now standard care.

That gap is the evidence problem the course's network meta-analysis addresses for Renavex. Quebec's Minister first deferred the decision and then listed Kerendia as an exception drug in December 2023.

---

## 88.3 The course's reanalysis of Renavex (35 min)

The sponsor's submission (Day 59) compared Renavex with placebo over 10 years from a societal perspective ($11,032 per QALY). A reviewer changes one thing at a time and reports each step, so the committee can see which change matters.

```r
# The Module 6 model inputs with the Renavex price changed: the drug is $2,400 a year of the extra annual
# cost of Renavex (the rest is the change in other care the trial measured).
LIST_PRICE <- 2400
at_price <- function(inp, price) { inp$k[["renavex"]] <- inp$k[["renavex"]] - LIST_PRICE + price; inp }

# Hazard ratios for kidney failure from the network (Day 84) put into the model: Renavex's own effect, the
# SGLT2 inhibitor's, and (if combo_hr is given) the combination's, instead of the product of the two.
with_nma_effects <- function(inp, nma = read.csv("docs/m7_nma.csv"), combo = TRUE) {
  hr <- function(t) nma$vs_placebo_hr[nma$treatment == t]
  inp$p$kf_beta[["rx"]] <- log(hr("Renavex"))
  inp <- set_input(inp, "sglt2_kf_hr", hr("SGLT2 inhibitor"))
  if (combo) {
    i <- grepl("Renavex \\+", inp$options$option)
    inp$options$kf_hr[i] <- hr("Renavex + SGLT2 inhibitor") / hr("Renavex")
  }
  inp
}
```

```r
# Day 88.3: the course's CDA-AMC-style reanalysis of the Renavex submission, one change at a time.
source("r/uncertainty.R"); source("r/hta.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v)
step <- function(lab, i) {
  f <- frontier(run_inputs(i)); fr <- f[f$status == "frontier", ]
  top <- fr[nrow(fr), ]; prev <- if (nrow(fr) > 1) fr[nrow(fr) - 1, ] else NULL
  data.frame(step = lab, frontier = paste(sub(" \\(generic\\)", "", fr$option), collapse = " > "),
             combo_vs_sglt2 = if (!is.null(prev)) sprintf("$%s per QALY", format(round(top$icer), big.mark = ",")) else "dominant",
             renavex_alone = f$status[f$option == "Renavex"])
}
cat("Sponsor's base case: Renavex + standard care vs placebo + standard care, 10 years, societal, deterministic: $11,032 per QALY\n\n")
cat("1: reference case (Module 6): all comparators, public payer, 35 years\n2: + SGLT2 inhibitor and Renavex effects from the network (Day 84)\n3: + the combination's own network effect (REN-303)\n\n")
res <- rbind(step("1", inp), step("2", with_nma_effects(inp, combo = FALSE)), step("3", with_nma_effects(inp, combo = TRUE)))
print(res, row.names = FALSE, right = FALSE)
cat("\nDeterministic results (1.5%, lifetime), Ontario costs, list price $2,400 a year. Step 2 keeps Module 6's assumption that\n",
    "the combination's HR is the product of the two drugs' HRs; step 3 replaces it with the one trial that tested the combination.\n", sep = "")
write.csv(res, "docs/m7_reanalysis.csv", row.names = FALSE)
```

```text
Sponsor's base case: Renavex + standard care vs placebo + standard care, 10 years, societal, deterministic: $11,032 per QALY

1: reference case (Module 6): all comparators, public payer, 35 years
2: + SGLT2 inhibitor and Renavex effects from the network (Day 84)
3: + the combination's own network effect (REN-303)

 step frontier                                    combo_vs_sglt2   renavex_alone       
 1    SGLT2 inhibitor > Renavex + SGLT2 inhibitor $10,420 per QALY extendedly dominated
 2    SGLT2 inhibitor > Renavex + SGLT2 inhibitor $12,610 per QALY dominated           
 3    Renavex + SGLT2 inhibitor                   dominant         dominated           

Deterministic results (1.5%, lifetime), Ontario costs, list price $2,400 a year. Step 2 keeps Module 6's assumption that
the combination's HR is the product of the two drugs' HRs; step 3 replaces it with the one trial that tested the combination.
```

The steps change the result as follows:

1. **The reference case (Module 6)** already moves the question: the comparator is the generic SGLT2 inhibitor, and Renavex alone is off the frontier.
2. **The network's effects** (SGLT2 inhibitor 0.78, Renavex 0.73) raise the add-on's ICER to $12,610. The SGLT2 inhibitor alone is now more effective than Module 6's course value assumed, so adding Renavex gains less.
3. **The combination's own effect from REN-303** (0.46 against placebo, rather than 0.73 × 0.78 = 0.57) makes the combination dominant.

A reviewer would choose step 2 as the base case and step 3 as a scenario. Step 3 rests on one trial whose result is more favourable than the product of two well-estimated effects. Days 84 and 85 showed it is probably partly chance.

---

## 88.4 The price-reduction table (30 min)

```r
# Day 88.4: the price-reduction table a CDA-AMC report ends with - the ICER of each use of Renavex at
# reductions from its $2,400 list price - and the price at which each becomes cost-effective at $50,000/QALY.
source("r/uncertainty.R"); source("r/hta.R")
tr <- trial_load(); v <- trial_visits(tr); base <- with_nma_effects(model_inputs(tr, v), combo = FALSE)   # reanalysis step 2
pairs <- list("add-on" = c(COMBO, SGLT2), "substitute" = c("Renavex", SGLT2), "no SGLT2i" = c("Renavex", "standard care"))
cat("add-on: Renavex + SGLT2 inhibitor vs SGLT2 inhibitor; substitute: Renavex vs SGLT2 inhibitor;\nno SGLT2i: Renavex vs standard care, for patients who cannot take an SGLT2 inhibitor\n\n")
icer_at <- function(price) { r <- run_inputs(at_price(base, price)); sapply(pairs, function(p) {
  a <- r[r$option == p[1], ]; b <- r[r$option == p[2], ]; c(d_cost = a$cost - b$cost, d_qaly = a$qaly - b$qaly) }) }
red <- c(0, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9)
tab <- do.call(rbind, lapply(red, function(x) { m <- icer_at(LIST_PRICE * (1 - x))
  data.frame(reduction = sprintf("%.0f%%", 100 * x), price = sprintf("$%s", format(round(LIST_PRICE * (1 - x)), big.mark = ",")),
             t(apply(m, 2, function(z) if (z[1] < 0 && z[2] > 0) "dominant" else sprintf("$%s", format(round(z[1] / z[2]), big.mark = ",")))), check.names = FALSE) }))
cat("ICER (cost per QALY gained) by price reduction:\n"); print(tab, row.names = FALSE)
m0 <- icer_at(0); m1 <- icer_at(LIST_PRICE)
thr <- sapply(names(pairs), function(n) { s <- (m1["d_cost", n] - m0["d_cost", n]) / LIST_PRICE      # cost is linear in the price
  (50000 * m1["d_qaly", n] - m0["d_cost", n]) / s })
cat("\nprice at which each use costs $50,000 per QALY (cost is linear in price; QALYs do not depend on it):\n")
for (n in names(pairs)) cat(sprintf("  %-11s $%s a year (%s list)\n", n, format(round(thr[[n]]), big.mark = ","),
                                    ifelse(thr[[n]] >= LIST_PRICE, sprintf("%.0f%% above", 100 * (thr[[n]] / LIST_PRICE - 1)), sprintf("%.0f%% reduction from", 100 * (1 - thr[[n]] / LIST_PRICE)))))
write.csv(data.frame(use = names(pairs), threshold_price = unname(thr), d_qaly = m1["d_qaly", ], d_cost_list = m1["d_cost", ]), "docs/m7_threshold_prices.csv", row.names = FALSE)
cat("docs/m7_threshold_prices.csv written\n")
```

```text
add-on: Renavex + SGLT2 inhibitor vs SGLT2 inhibitor; substitute: Renavex vs SGLT2 inhibitor;
no SGLT2i: Renavex vs standard care, for patients who cannot take an SGLT2 inhibitor

ICER (cost per QALY gained) by price reduction:
 reduction  price   add-on substitute no SGLT2i
        0% $2,400  $12,610    $69,883   $11,158
       10% $2,160   $9,178    $59,507    $7,899
       20% $1,920   $5,746    $49,130    $4,640
       30% $1,680   $2,314    $38,753    $1,381
       50% $1,200 dominant    $18,000  dominant
       70%   $720 dominant   dominant  dominant
       90%   $240 dominant   dominant  dominant

price at which each use costs $50,000 per QALY (cost is linear in price; QALYs do not depend on it):
  add-on      $5,015 a year (109% above list)
  substitute  $1,940 a year (19% reduction from list)
  no SGLT2i   $5,260 a year (119% above list)
docs/m7_threshold_prices.csv written
```

The answer depends on how Renavex would be used:

- **As an add-on** to an SGLT2 inhibitor, or **for patients who cannot take one**, Renavex is cost-effective at its list price; the threshold prices are $5,015 and $5,260.
- **Used in place of** an SGLT2 inhibitor, it costs $69,883 per QALY: it gains only 0.28 QALYs at an extra $19,565. Reaching $50,000 needs a price of $1,940, a 19% reduction.

This is how CDA-AMC's conditions and prices fit together. Reimbursement conditions keep a drug to the uses where it is cost-effective, and a price condition covers the uses that cannot be restricted. The threshold price comes from a straight line, because cost is linear in price and QALYs do not depend on it.

---

## 88.5 What the pCPA negotiates with (25 min)

```r
# Day 88.5: what the pCPA negotiates with. Value: the threshold prices from the reanalysis. Affordability: the
# Module 5 budget impact (Ontario and Quebec public plans, 3 years), recomputed at each candidate price.
source("r/hta.R")
bia <- read.csv("docs/m5_bia_results.csv"); thr <- read.csv("docs/m7_threshold_prices.csv")
bi_at <- function(price) sum(bia$budget_impact) * price / LIST_PRICE      # plan cost per patient-year scaled with the price (markups are proportional)
target <- 100e6                                                         # course scenario: what the plans can absorb over 3 years
opts <- data.frame(option = c("list price", "every use cost-effective at $50,000/QALY", sprintf("affordable: 3-year impact of $%.0f million", target / 1e6)),
                   price = c(LIST_PRICE, thr$threshold_price[thr$use == "substitute"], target / sum(bia$budget_impact) * LIST_PRICE))
opts$reduction <- sprintf("%.0f%%", 100 * (1 - opts$price / LIST_PRICE))
opts$budget_impact_3y <- sprintf("$%.1f million", bi_at(opts$price) / 1e6)
opts$price <- sprintf("$%s", format(round(opts$price), big.mark = ","))
print(opts, row.names = FALSE)
cat(sprintf("\nbudget impact at list price by year (ON + QC): %s\n", paste(sprintf("year %d $%.1f M", 1:3, tapply(bia$budget_impact, bia$year, sum) / 1e6), collapse = "; ")))
cat("A negotiated price is confidential: the public list price stays at $2,400 and the plans receive the difference\n",
    "(for example as a rebate) under a product listing agreement with each province.\n", sep = "")
```

```text
                                    option  price reduction budget_impact_3y
                                list price $2,400        0%   $140.8 million
  every use cost-effective at $50,000/QALY $1,940       19%   $113.9 million
 affordable: 3-year impact of $100 million $1,704       29%   $100.0 million

budget impact at list price by year (ON + QC): year 1 $12.3 M; year 2 $47.5 M; year 3 $81.0 M
A negotiated price is confidential: the public list price stays at $2,400 and the plans receive the difference
(for example as a rebate) under a product listing agreement with each province.
```

Value and affordability give different prices:

- **Value:** $1,940 makes every use cost-effective.
- **Affordability:** a course scenario in which the plans can absorb $100 million over three years in Ontario and Quebec needs $1,704, a 29% reduction. At the list price the impact would be $140.8 million (Module 5).

CDA-AMC's committees consider budget impact under feasibility of adoption, and negotiations deal with affordability as well as cost-effectiveness. The agreed price stays confidential: the public list price does not change, and the plans recover the difference through their listing agreements. That is why published ICERs and real net prices diverge, and why the next review of a competitor uses the list price.

---

## 88.6 Cutting the wrong cost (15 min)

**Bug of the day.** The price reduction is applied to the model's whole extra annual cost of Renavex (drug minus the care it saves) instead of to the drug price.

```r
# Day 88.6 bug of the day: the price reduction is applied to the model's whole extra annual cost of Renavex
# (drug minus the other care it changes) instead of to the drug price.
source("r/uncertainty.R"); source("r/hta.R")
tr <- trial_load(); v <- trial_visits(tr); base <- with_nma_effects(model_inputs(tr, v), combo = FALSE)
cat(sprintf("extra annual cost of Renavex in the model: $%s = the drug's $2,400 minus $%s of other care it saves\n",
            format(round(base$k[["renavex"]]), big.mark = ","), format(round(LIST_PRICE - base$k[["renavex"]]), big.mark = ",")))
sub_icer <- function(i) { r <- run_inputs(i); a <- r[r$option == "Renavex", ]; b <- r[r$option == SGLT2, ]; (a$cost - b$cost) / (a$qaly - b$qaly) }
bug <- base; bug$k[["renavex"]] <- bug$k[["renavex"]] * 0.8
cat(sprintf("substitute use (Renavex vs SGLT2 inhibitor) at a 20%% reduction: bug $%s per QALY; right $%s per QALY\n",
            format(round(sub_icer(bug)), big.mark = ","), format(round(sub_icer(at_price(base, 0.8 * LIST_PRICE))), big.mark = ",")))
cat("The other-care component (here a saving) is not something the manufacturer prices: cutting it 'by 20%' changes the\n",
    "care Renavex replaces. Price reductions apply to the drug's price only.\n", sep = "")
```

```text
extra annual cost of Renavex in the model: $1,996 = the drug's $2,400 minus $404 of other care it saves
substitute use (Renavex vs SGLT2 inhibitor) at a 20% reduction: bug $52,620 per QALY; right $49,130 per QALY
The other-care component (here a saving) is not something the manufacturer prices: cutting it 'by 20%' changes the
care Renavex replaces. Price reductions apply to the drug's price only.
```

The model's $1,996 is the drug's $2,400 minus $404 of other care that Renavex patients needed less of. A "20% reduction" of the whole amount cuts only $399 a year and changes the saved care too: the bug's ICER stays above $50,000 when the correct 20% cut ($480 off the drug) brings it below. Price reductions apply to the price; the rest of the model stays as it is.

---

## 88.7 The Quebec price (20 min)

**Try it (20 min).** INESSS evaluates with Quebec costs. Use Day 49's Quebec inputs to find the ingredient price at which each use costs $50,000 per QALY:

- base care × 0.881;
- dialysis × 0.93;
- the Quebec pharmacy cost of the drug, with a 6.5% wholesaler markup and four $9.25 dispensing fees a year.

<details><summary>Solution</summary>

```r
# Day 88.7 Try it: INESSS evaluates with Quebec costs. With Day 49's Quebec inputs (base care x 0.881, dialysis
# x 0.93, and the Quebec pharmacy cost of the drug: 6.5% wholesaler markup and four $9.25 dispensing fees), what
# ingredient price makes each use cost $50,000 per QALY? (The SGLT2 inhibitor keeps its course cost.)
source("r/uncertainty.R"); source("r/hta.R")
tr <- trial_load(); v <- trial_visits(tr); base <- with_nma_effects(model_inputs(tr, v), combo = FALSE)
q <- read.csv("data/quebec_inputs.csv"); qv <- setNames(q$value, q$item)
pharmacy <- function(ingredient) ingredient * 1.065 + qv[["fills_per_year"]] * 9.25    # Quebec wholesaler markup and dispensing fees (Day 49)
qc <- base; qc$k[["base"]] <- qc$k[["base"]] * qv[["base_care_multiplier"]]; qc$k[["dialysis"]] <- qc$k[["dialysis"]] * qv[["dialysis_multiplier"]]
at_qc <- function(ing) { i <- qc; i$k[["renavex"]] <- i$k[["renavex"]] - LIST_PRICE + pharmacy(ing); i }
d <- function(ing) { r <- run_inputs(at_qc(ing)); sapply(list(addon = c(COMBO, SGLT2), substitute = c("Renavex", SGLT2)), function(p) {
  a <- r[r$option == p[1], ]; b <- r[r$option == p[2], ]; c(a$cost - b$cost, a$qaly - b$qaly) }) }
m0 <- d(0); m1 <- d(LIST_PRICE)
for (u in colnames(m0)) { s <- (m1[1, u] - m0[1, u]) / LIST_PRICE; p <- (50000 * m1[2, u] - m0[1, u]) / s
  cat(sprintf("%-10s Quebec: ICER at the $2,400 ingredient price $%s per QALY; ingredient price for $50,000/QALY $%s\n", u,
              format(round(m1[1, u] / m1[2, u]), big.mark = ","), format(round(p), big.mark = ","))) }
o <- read.csv("docs/m7_threshold_prices.csv")
cat(sprintf("Ontario (drug at its $2,400 list price in the model): add-on $%s, substitute $%s\n", format(round(o$threshold_price[1]), big.mark = ","), format(round(o$threshold_price[2]), big.mark = ",")))
```

```text
addon      Quebec: ICER at the $2,400 ingredient price $16,325 per QALY; ingredient price for $50,000/QALY $4,611
substitute Quebec: ICER at the $2,400 ingredient price $77,844 per QALY; ingredient price for $50,000/QALY $1,795
Ontario (drug at its $2,400 list price in the model): add-on $5,015, substitute $1,940
```

Quebec's lower care costs mean fewer savings from avoided dialysis. Its markup and fees also add to every dollar of price. So the threshold ingredient prices are lower: $4,611 for the add-on and $1,795 for substitution (25% below list) against Ontario's $5,015 and $1,940. The same drug at the same price can need a larger reduction in Quebec, one reason INESSS's and CDA-AMC's price conditions differ.

</details>

---

## 88.8 Truth check (20 min)

```r
# Day 88.8 truth check: the threshold prices with the course world's true parameters (true hazards, true
# effects of Renavex, utilities and costs from the complete data; the SGLT2 inhibitor's true HR is 0.85).
source("r/uncertainty.R"); source("r/hta.R")
tr <- trial_load(); v <- trial_visits(tr); inp <- model_inputs(tr, v); ti <- true_inputs(tr)
t <- inp; t$p <- ti$p; t$u <- ti$u[c("no_kf", "kf")]; t$k <- ti$k[c("base", "renavex", "dialysis")]
pairs <- list("add-on" = c(COMBO, SGLT2), "substitute" = c("Renavex", SGLT2), "no SGLT2i" = c("Renavex", "standard care"))
dd <- function(i) { r <- run_inputs(i); sapply(pairs, function(p) { a <- r[r$option == p[1], ]; b <- r[r$option == p[2], ]; c(a$cost - b$cost, a$qaly - b$qaly) }) }
m0 <- dd(at_price(t, 0)); m1 <- dd(at_price(t, LIST_PRICE))
o <- read.csv("docs/m7_threshold_prices.csv")
for (u in names(pairs)) { s <- (m1[1, u] - m0[1, u]) / LIST_PRICE
  cat(sprintf("%-11s threshold price at $50,000/QALY: reanalysis $%s, truth $%s\n", u, format(round(o$threshold_price[o$use == u]), big.mark = ","),
              format(round((50000 * m1[2, u] - m0[1, u]) / s), big.mark = ","))) }
cat("The true Renavex effect (HR 0.70) is stronger than the network's estimate (0.73) and the true SGLT2 effect (0.85)\n",
    "weaker than the network's (0.78), so the reanalysis undervalues Renavex, most of all as a substitute.\n", sep = "")
```

```text
add-on      threshold price at $50,000/QALY: reanalysis $5,015, truth $5,636
substitute  threshold price at $50,000/QALY: reanalysis $1,940, truth $3,838
no SGLT2i   threshold price at $50,000/QALY: reanalysis $5,260, truth $5,755
The true Renavex effect (HR 0.70) is stronger than the network's estimate (0.73) and the true SGLT2 effect (0.85)
weaker than the network's (0.78), so the reanalysis undervalues Renavex, most of all as a substitute.
```

With the course world's true parameters, the add-on's threshold price is $5,636, the same value Day 80's truth check found. Renavex as a substitute would be cost-effective up to $3,838. The reanalysis would therefore ask for a 19% reduction that the truth does not justify. It happens because the network estimated the SGLT2 inhibitor's effect as stronger (0.78) and Renavex's as weaker (0.73) than they are (0.85 and 0.70). Evidence synthesis errors flow straight into prices. That is the case for presenting the price at several points of the uncertainty, not only at the point estimate.

---

## 88.9 Mini-project: a mock recommendation (55 min)

```r
# Day 88.9 mini-project: a mock CDA-AMC reimbursement recommendation for Renavex, and the summary an INESSS
# avis would open with (in French). Course exercise: Renavex, the committee and every number are invented.
source("r/hta.R")
o <- read.csv("docs/m7_threshold_prices.csv"); th <- setNames(o$threshold_price, o$use)
d <- function(x) format(round(x), big.mark = ",")
cond <- data.frame(
  area = c("Initiation", "Initiation", "Renewal", "Discontinuation", "Prescribing", "Pricing", "Feasibility of adoption"),
  condition = c("Adults with type 2 diabetes and CKD (eGFR 25-60), on a maximum tolerated dose of an SGLT2 inhibitor, or for whom an SGLT2 inhibitor is not tolerated or contraindicated",
                "Not in place of an SGLT2 inhibitor in patients who can take one",
                "Annual renewal with an eGFR measurement",
                "Stop at kidney failure (dialysis or transplant)",
                "Any physician; a nephrologist need not initiate",
                sprintf("Used as an add-on or when SGLT2 inhibitors are not tolerated, no reduction is needed at $50,000 per QALY. Use in place of an SGLT2 inhibitor would require a price no higher than $%s a year (a 19%% reduction)", d(th[["substitute"]])),
                "Budget impact of about $141 million over 3 years in Ontario and Quebec at the list price; the plans may need a lower price to afford it"),
  reason = c("REN-301 and REN-302 enrolled this population; REN-303 tested Renavex added to an SGLT2 inhibitor",
             sprintf("Indirect evidence only: HR vs SGLT2 inhibitor 0.93 (0.74-1.19); not cost-effective at the list price ($69,883 per QALY)"),
             "Monitoring of kidney function and potassium", "No evidence of benefit after kidney failure", "Simple to start and monitor",
             sprintf("Reanalysis: add-on $12,610 per QALY at $2,400; threshold prices $%s (add-on), $%s (no SGLT2 inhibitor)", d(th[["add-on"]]), d(th[["no SGLT2i"]])),
             "Uptake grows to about 13% of eligible patients by year 3"))
md <- c("# Mock CDA-AMC reimbursement recommendation: Renavex (course exercise)", "",
  "*Renavex, its trials, the committee and every number are invented.*", "",
  "**Recommendation: reimburse with conditions.** The committee recommends that Renavex be reimbursed as an add-on to an SGLT2 inhibitor, or alone when an SGLT2 inhibitor cannot be used, for adults with type 2 diabetes and chronic kidney disease, if the conditions below are met.", "",
  "**Why.** Two placebo-controlled trials (REN-301, REN-302) show that Renavex reduces kidney failure (HR 0.73, 95% CI 0.60-0.91), and one trial (REN-303) shows benefit when it is added to an SGLT2 inhibitor (HR 0.59, 0.42-0.84). No trial compared Renavex with an SGLT2 inhibitor; the indirect comparison is uncertain (HR 0.93, 0.74-1.19).", "",
  "| Reimbursement condition | | Reason |", "|---|---|---|", sprintf("| %s | %s | %s |", cond$area, cond$condition, cond$reason), "",
  "**The economic evidence.** The sponsor compared Renavex only with placebo, over 10 years, from a societal perspective ($11,032 per QALY). CDA-AMC's reanalysis compared all relevant options over a lifetime from the public payer's perspective, with effects from a network meta-analysis of 17 trials: Renavex added to a generic SGLT2 inhibitor costs $12,610 per QALY gained against the SGLT2 inhibitor alone, and Renavex alone is dominated. If the combination's own trial effect is used, the combination saves money and gains QALYs.")
writeLines(md, "docs/m7_mock_recommendation.md")
fr <- c("# Renavex - Extrait d'avis au ministre (exercice du cours, entièrement fictif)", "",
  "**RECOMMANDATION** - Inscription avec conditions : médicament d'exception ; atténuation du fardeau économique.", "",
  "**VALEUR THÉRAPEUTIQUE** - Reconnue. Renavex réduit le risque d'insuffisance rénale par rapport au placebo (RRI de 0,73) et lorsqu'il est ajouté à un inhibiteur du SGLT2 (RRI de 0,59, un seul essai).", "",
  "**JUSTESSE DU PRIX ET RAPPORT ENTRE LE COÛT ET L'EFFICACITÉ** - En ajout à un inhibiteur du SGLT2, le ratio coût-utilité différentiel est d'environ 12 600 $/QALY. Utilisé à la place d'un inhibiteur du SGLT2, il serait d'environ 70 000 $/QALY.", "",
  "**CONSÉQUENCES SUR LA SANTÉ DE LA POPULATION ET SUR LES AUTRES COMPOSANTES DU SYSTÈME** - L'impact budgétaire pour le Québec est estimé à environ 51 M$ sur trois ans.")
writeLines(fr, "docs/m7_avis_inesss_fr.md")
cat(cond$condition[6], "\n"); cat("docs/m7_mock_recommendation.md and docs/m7_avis_inesss_fr.md written\n")
```

```markdown
# Mock CDA-AMC reimbursement recommendation: Renavex (course exercise)

*Renavex, its trials, the committee and every number are invented.*

**Recommendation: reimburse with conditions.** The committee recommends that Renavex be reimbursed as an add-on to an SGLT2 inhibitor, or alone when an SGLT2 inhibitor cannot be used, for adults with type 2 diabetes and chronic kidney disease, if the conditions below are met.

**Why.** Two placebo-controlled trials (REN-301, REN-302) show that Renavex reduces kidney failure (HR 0.73, 95% CI 0.60-0.91), and one trial (REN-303) shows benefit when it is added to an SGLT2 inhibitor (HR 0.59, 0.42-0.84). No trial compared Renavex with an SGLT2 inhibitor; the indirect comparison is uncertain (HR 0.93, 0.74-1.19).

| Reimbursement condition | | Reason |
|---|---|---|
| Initiation | Adults with type 2 diabetes and CKD (eGFR 25-60), on a maximum tolerated dose of an SGLT2 inhibitor, or for whom an SGLT2 inhibitor is not tolerated or contraindicated | REN-301 and REN-302 enrolled this population; REN-303 tested Renavex added to an SGLT2 inhibitor |
| Initiation | Not in place of an SGLT2 inhibitor in patients who can take one | Indirect evidence only: HR vs SGLT2 inhibitor 0.93 (0.74-1.19); not cost-effective at the list price ($69,883 per QALY) |
| Renewal | Annual renewal with an eGFR measurement | Monitoring of kidney function and potassium |
| Discontinuation | Stop at kidney failure (dialysis or transplant) | No evidence of benefit after kidney failure |
| Prescribing | Any physician; a nephrologist need not initiate | Simple to start and monitor |
| Pricing | Used as an add-on or when SGLT2 inhibitors are not tolerated, no reduction is needed at $50,000 per QALY. Use in place of an SGLT2 inhibitor would require a price no higher than $1,940 a year (a 19% reduction) | Reanalysis: add-on $12,610 per QALY at $2,400; threshold prices $5,015 (add-on), $5,260 (no SGLT2 inhibitor) |
| Feasibility of adoption | Budget impact of about $141 million over 3 years in Ontario and Quebec at the list price; the plans may need a lower price to afford it | Uptake grows to about 13% of eligible patients by year 3 |

**The economic evidence.** The sponsor compared Renavex only with placebo, over 10 years, from a societal perspective ($11,032 per QALY). CDA-AMC's reanalysis compared all relevant options over a lifetime from the public payer's perspective, with effects from a network meta-analysis of 17 trials: Renavex added to a generic SGLT2 inhibitor costs $12,610 per QALY gained against the SGLT2 inhibitor alone, and Renavex alone is dominated. If the combination's own trial effect is used, the combination saves money and gains QALYs.
```

```markdown
# Renavex - Extrait d'avis au ministre (exercice du cours, entièrement fictif)

**RECOMMANDATION** - Inscription avec conditions : médicament d'exception ; atténuation du fardeau économique.

**VALEUR THÉRAPEUTIQUE** - Reconnue. Renavex réduit le risque d'insuffisance rénale par rapport au placebo (RRI de 0,73) et lorsqu'il est ajouté à un inhibiteur du SGLT2 (RRI de 0,59, un seul essai).

**JUSTESSE DU PRIX ET RAPPORT ENTRE LE COÛT ET L'EFFICACITÉ** - En ajout à un inhibiteur du SGLT2, le ratio coût-utilité différentiel est d'environ 12 600 $/QALY. Utilisé à la place d'un inhibiteur du SGLT2, il serait d'environ 70 000 $/QALY.

**CONSÉQUENCES SUR LA SANTÉ DE LA POPULATION ET SUR LES AUTRES COMPOSANTES DU SYSTÈME** - L'impact budgétaire pour le Québec est estimé à environ 51 M$ sur trois ans.
```

> **Why it matters at work:** reading a CDA-AMC recommendation and its pharmacoeconomic report quickly is a daily task in market access, consultancies and the public plans. You need to know where the reanalysis table is, which changes drove the ICER, and what price was asked. INESSS *avis* are in French and follow the legal criteria, and Montreal and Quebec City roles expect you to read and draft them. Price-reduction tables and budget impact are what pCPA negotiators and plan managers work from.
>
> **Where you'll meet this:** CDA-AMC Reimbursement Recommendations and pharmacoeconomic review reports (e.g., finerenone SR0737, 2023); INESSS *avis au ministre* (e.g., Kerendia, 2023); the pCPA's brand-name negotiation status page; PMPRB's NPDUIS analyses of listing delays; Rawson (2025) on CDA-AMC conditions and pCPA outcomes.

The threshold arithmetic again in pandas: cost is linear in price, and the slope is the discounted years on the drug.

```python
"""Day 88: the threshold price from two points, using that cost is linear in price and QALYs do not depend on it."""

import pandas as pd

o = pd.read_csv("docs/m7_threshold_prices.csv")
for _, r in o.iterrows():
    # d_cost(p) = d_cost(list) + slope * (p - list); the slope is (d_cost(list) - d_cost(0)) / list, recovered from the threshold
    slope = (50000 * r.d_qaly - r.d_cost_list) / (r.threshold_price - 2400)
    print(f"{r.use:11s} dQALY {r.d_qaly:.3f}, dCost at list ${r.d_cost_list:,.0f}, extra cost per $1 of annual price ${slope:,.2f}"
          f" (discounted years on Renavex), ICER at list ${r.d_cost_list / r.d_qaly:,.0f}")
```

```text
add-on      dQALY 0.894, dCost at list $11,273, extra cost per $1 of annual price $12.78 (discounted years on Renavex), ICER at list $12,610
substitute  dQALY 0.280, dCost at list $19,565, extra cost per $1 of annual price $12.10 (discounted years on Renavex), ICER at list $69,883
no SGLT2i   dQALY 0.891, dCost at list $9,946, extra cost per $1 of annual price $12.10 (discounted years on Renavex), ICER at list $11,158
```

```text
Rscript r/tests/test_econ.R
python -m pytest -q
git add .
git commit -m "Day 88: reading CDA-AMC and INESSS reviews; stepped reanalysis; price table; pCPA value vs affordability"
```

### Day 88 checklist

- [ ] I find the recommendation, conditions, reanalysis and price-reduction table in a CDA-AMC review, and the legal criteria in an INESSS avis
- [ ] I run a stepped reanalysis that changes one thing at a time
- [ ] I build a price-reduction table and compute threshold prices for each way a drug could be used
- [ ] I set out what a pCPA negotiation weighs: value-based prices, budget impact and confidentiality
- [ ] I apply price reductions to the price only, and show how evidence uncertainty moves the price

## Bloc français (30 min)

**Thème : l'avis au ministre et la négociation du prix.**

> L'INESSS recommande d'inscrire Renavex, à titre de médicament d'exception, à condition que le fabricant participe à l'atténuation du fardeau économique. En ajout à un inhibiteur du SGLT2, le ratio coût-utilité différentiel est d'environ 12 600 $ par QALY. Utilisé à la place de l'inhibiteur du SGLT2, il ne serait efficient qu'avec une baisse de prix d'environ 20 %. L'Alliance pharmaceutique pancanadienne négociera un prix confidentiel.

| Français | English |
|---|---|
| l'avis au ministre | advice (notice) to the minister |
| l'inscription avec conditions | listing with conditions |
| le médicament d'exception | exception drug |
| l'atténuation du fardeau économique | reduction of the economic burden |
| la valeur thérapeutique | therapeutic value |
| la justesse du prix | fairness of the price |
| le ratio coût-utilité différentiel (RCUD) | incremental cost-utility ratio |
| la baisse de prix | price reduction |
| l'impact budgétaire | budget impact |
| la lettre d'intention | letter of intent |
| l'entente d'inscription | product listing agreement |
| l'Alliance pharmaceutique pancanadienne (APP) | pan-Canadian Pharmaceutical Alliance |

**Exercices**

1. Translate: "The letter of intent is an option to fund, not a listing."
2. Translate: « La valeur thérapeutique doit d'abord être reconnue ; les autres critères sont ensuite évalués. »
3. In three French sentences, explain why Renavex needs a price reduction only when it replaces an SGLT2 inhibitor.

<details><summary>Réponses</summary>

1. *La lettre d'intention est une option de financement, et non une inscription.*
2. "Therapeutic value must first be recognized; the other criteria are then assessed."
3. Example: *En ajout à un inhibiteur du SGLT2, Renavex apporte un gain de santé important pour un coût raisonnable. Utilisé à sa place, il apporte peu de gain de plus que l'inhibiteur du SGLT2, qui coûte beaucoup moins cher. Il faudrait alors un prix plus bas d'environ 19 % pour atteindre 50 000 $ par QALY.*

</details>
