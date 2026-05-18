# SD Studio — Performance Envelope

**Version:** 0.1  **Date:** May 18, 2026

Benchmark register results. All current results are pending until Sprint S1
implements the engine and unskips the tests.

## Benchmark Register

| # | Benchmark | Expected | Source | Tolerance | Current Result | Status |
|---|-----------|----------|--------|-----------|----------------|--------|
| 1 | Exponential growth (RK4) | S(t) = e^(0.1t) | Analytical solution | ±0.5% | pending | ⏳ |
| 2 | Exponential growth (Euler) | S(t) ≈ e^(0.1t) | Analytical solution | ±3% | pending | ⏳ |
| 3 | Exponential decay (RK4) | S(t) = 100e^(-0.1t) | Analytical solution | ±0.5% | pending | ⏳ |
| 4 | DELAY1 step response | F(1-e^(-t/T)) | Sterman (2000) p.441 | ±1% | pending | ⏳ |
| 5 | DELAY3 vs DELAY1 timing | DELAY3 peaks later, sharper | Sterman (2000) | ±5% on timing | pending | ⏳ |
| 6 | Predator-prey stability | Bounded oscillations, 200 tu | Lotka-Volterra | qualitative | pending | ⏳ |
| 7 | Bass diffusion | Peak period 6-8, saturation >95% by t=20 | Bass (1969) | ±5% | pending | ⏳ |
| 8 | DT sensitivity | DT=0.1: ±0.5%, DT=1.0: ±2% | Numerical analysis | as stated | pending | ⏳ |
| 9 | Seeded reproducibility | Bit-identical time-series | mulberry32 PRNG | exact match | pending | ⏳ |

## Notes

- Current results will be filled in as Sprint S1 implements each benchmark.
- All 9 benchmarks must pass before any run result is presented to a user.
- Update this file whenever benchmark results change.
