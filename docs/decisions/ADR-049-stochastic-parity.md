# ADR-049: Stochastic Parity — Per-Run Noise Seeds, Pink Noise, Sampler Tests

**Status:** Accepted
**Date:** November 2026
**Extends:** 3A CR-10 (per-step draw cache), 3E FN-13 (samplers), 4F (LHS Monte Carlo)

## Context

Loop's stochastic features were checked against what a Stella or Vensim
modeller would expect, so that Loop is not described as more than it is and
has no obvious gap. Three things fell short:

- **Monte Carlo held the noise fixed.** Every run of a Monte Carlo batch used
  the model's one seed, so `NORMAL()`, `UNIFORM()` and the other in-equation
  samplers drew the identical stream in every run. The percentile bands showed
  parameter uncertainty only; the noise in the model contributed nothing.
  Vensim varies `NOISE SEED` per simulation when asked, and Stella reseeds
  unseeded random functions on each run.
- **No pink noise.** The standard SD way to represent random variation that
  persists (Sterman, *Business Dynamics*, 2000, Appendix B; Vensim's
  `RANDOM PINK NOISE`) is white noise smoothed over a correlation time, with
  the white noise scaled so the output's spread does not depend on DT.
  Building it by hand in Loop needed a stock, a flow and a DT-dependent
  scaling term that is easy to get wrong.
- **Only NORMAL and UNIFORM were statistically tested.** `TRIANGULAR`,
  `EXPONENTIAL`, `POISSON` and `LOGNORMAL` had no test that their draws follow
  the stated distribution.

## Decision

1. **Per-run noise seeds.** `buildMonteCarloRuns(..., { noise })` takes
   `'same'` (the engine default, unchanged behaviour) or `'per-run'`. Under
   `'per-run'`, run *i* runs with seed `runNoiseSeed(batchSeed, i)`, a murmur3
   finaliser hash of the pair, so the batch is still reproducible from one
   seed, neighbouring runs get unrelated streams, and the parameter draws
   (which use `createPrng(batchSeed)` itself) are identical under both
   settings. The Sensitivity panel shows a **Random noise** choice when the
   model's stochastic terms are on, defaulting to **Varies between runs**; the
   MCP `loop_monte_carlo` tool takes `noise` with the same default. With
   stochastic terms off, the setting has nothing to act on and is not shown.

   **Same in every run** stays available: holding the noise fixed (common
   random numbers) is the right choice when the question is what the
   parameters alone do.

2. **`PINK_NOISE(mean, sd, correlationTime)`.** Implemented as the exact
   discretisation of the same process Sterman's structure approximates (an
   Ornstein-Uhlenbeck process sampled every DT):

   `x(t+DT) = mean + a·(x(t) − mean) + sd·√(1 − a²)·z`, `a = e^(−DT/τ)`, `z ~ N(0,1)`

   so the stationary standard deviation is exactly `sd` and the
   autocorrelation at lag L is exactly `e^(−L/τ)` for any DT, rather than
   approximately so as DT/τ → 0. It starts at the mean (as Sterman's stock
   does), advances once per outer step through the existing per-call-site
   draw cache (so RK4 sub-stages see one value per step, and Euler and RK4
   give the same series), and a call site that went unevaluated for k steps
   advances k steps at once with the same exact formula. With stochastic
   terms off it stays at the mean, like the other samplers return their
   central value. Vensim's `RANDOM PINK NOISE(mean, sd, τ, seed)` imports as
   `PINK_NOISE`, seed dropped with a warning; XMILE has no equivalent, so
   export writes it unchanged and the export report says so. Adding the
   function bumps `MODEL_FORMAT_VERSION` to 5.

3. **Sampler tests.** `tests/engine/samplerStatistics.test.js` checks
   `TRIANGULAR`, `EXPONENTIAL`, `POISSON` (both the Knuth and the large-mean
   normal-approximation branches) and `LOGNORMAL` against their known mean and
   variance (within 4 standard errors) and, for the continuous ones, a
   Kolmogorov-Smirnov test against the exact CDF at the 1% critical value;
   Poisson's counts 0–10 are checked against its probability mass function.
   NORMAL gets a KS test too. Draws use fixed seeds, so the tests are
   deterministic.

## Not done, on purpose

- **Confidence intervals on percentiles and adaptive replication counts**
  (as discrete-event tools offer). Stella and Vensim do not provide them for
  SD Monte Carlo either; the run count stays the modeller's choice.
- **Per-call seed arguments** (`NORMAL(m, s, seed)`). Loop seeds the run, not
  the call; imported seed arguments are dropped with a warning, as before.
- **Truncated NORMAL** (Vensim's `RANDOM NORMAL` min/max, Stella's optional
  bounds). Still dropped on import with a warning. A candidate for a later
  change if imported models need it.

## Consequences

- Monte Carlo bands on a stochastic model now include the noise by default in
  the app and the MCP tool. A batch run before this change with stochastic
  terms on is reproduced by choosing **Same in every run**.
- Nothing changes for models without stochastic terms, for single runs, or for
  the deterministic sweeps (which keep one seed for every run, so their
  comparisons are not muddied by noise).
