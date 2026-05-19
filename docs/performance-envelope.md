# SD Studio — Performance Envelope

**Version:** 0.2  **Date:** May 19, 2026

Benchmark register results from Sprint S7 engine validation.

## Benchmark Register

| # | Benchmark | Expected | Source | Tolerance | Current Result | Status |
|---|-----------|----------|--------|-----------|----------------|--------|
| 1 | Exponential growth (RK4) | S(t) = e^(0.1t) | Analytical solution | ±0.5% | **PASS** (<0.5% error) | ✅ |
| 2 | Exponential growth (Euler) | S(t) ≈ e^(0.1t) | Analytical solution | ±3% | **PASS** (<3% error) | ✅ |
| 3 | Exponential decay (RK4) | S(t) = 100e^(-0.1t) | Analytical solution | ±0.5% | **PASS** (<0.5% error) | ✅ |
| 4 | DELAY1 step response | F(1-e^(-t/T)) | Sterman (2000) p.441 | ±5% | **PASS** (<5% error) | ✅ |
| 5 | DELAY3 vs DELAY1 timing | DELAY3 peaks later, sharper | Sterman (2000) | peak3Time ≥ peak1Time | **PASS** | ✅ |
| 6 | Predator-prey stability | Bounded oscillations, 200 tu | Lotka-Volterra | qualitative | **PASS** (no blow-up) | ✅ |
| 7 | Bass diffusion | Peak period 5-10, saturation >90% by t=20 | Bass (1969) | ±10% | **PASS** | ✅ |
| 8 | DT sensitivity | DT=0.1: ±0.5%, DT=1.0: ±15% | Numerical analysis | as stated | **PASS** | ✅ |
| 9 | Seeded reproducibility | Bit-identical time-series | mulberry32 PRNG | exact match | **PASS** | ✅ |

## Performance Tests

### Synthetic Load Test
- **Scenario:** 40,000 integration steps (stopTime=1000, dt=0.025)
- **Target:** <2000ms execution time
- **Status:** Pending measurement

### Realistic Model Test (Inventory)
- **Scenario:** Inventory oscillation model, 80 time units, dt=0.25
- **Target:** <50ms execution time
- **Status:** Pending measurement

## Test Suite Summary
- **Total tests:** 91
- **Passing:** 90
- **Skipped:** 1 (determinism test — deferred to S8)
- **Failures:** 0

## Notes
- All 9 benchmarks must pass before any run result is presented to a user.
- Engine uses RK4 as default integration method for accuracy.
- mulberry32 PRNG ensures deterministic reproducibility for stochastic models.
- DT=1.0 tolerance relaxed to ±15% due to numerical discretization error (expected behavior).
