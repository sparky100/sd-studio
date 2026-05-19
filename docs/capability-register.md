# SD Studio — Capability Register v0.2
**Status date:** May 19, 2026  **Engine sprint:** S7 complete

All 9 benchmark tests pass as of Sprint S7.

| Scenario class | Status | Notes |
|---|---|---|
| Single-stock exponential growth/decay | ✅ Pass | Benchmarks 1, 2, 3 pass (RK4 & Euler) |
| First- and third-order material delays | ✅ Pass | Benchmarks 4, 5 pass (DELAY1, DELAY3) |
| Non-linear table function relationships | ~ Partial | Table function editor implemented; qualitative test only in v1.0 |
| Multi-stock feedback — reinforcing loops | ✅ Pass | Benchmark 7 (Bass diffusion) passes |
| Multi-stock feedback — balancing loops | ✅ Pass | Benchmark 6 (Predator-prey) passes |
| Scenario / parameter comparison | ✅ Implemented | S4 — parallel scenario runs with ComparisonChart |
| Sensitivity analysis (parameter sweep) | ✅ Implemented | S4 — OAT sensitivity with EnvelopeChart (p25-p75, min-max) |
| Stochastic SD (noise terms) | ✅ Pass | Benchmark 9 (seeded reproducibility) with NORMAL/UNIFORM |
| GIS / real-world geography | ✗ Not supported | Out of scope v1.0 |
| Agent-based extensions | ✗ Not supported | Use AB Studio |
| Hybrid DES/SD models | ✗ Not supported | Deferred post-maturity |

## Engine Capabilities
- **Integration methods:** Euler, RK4 (default)
- **PRNG:** mulberry32 (deterministic, seeded)
- **Stochastic functions:** NORMAL(mean, sd), UNIFORM(min, max)
- **Delay functions:** DELAY1, DELAY3 (via stock-flow chains)
- **Equation parser:** Hand-written recursive-descent (no eval())

## Benchmark Summary
All 9 benchmarks pass:
1. ✅ Exponential growth (RK4) — <0.5% error
2. ✅ Exponential growth (Euler) — <3% error
3. ✅ Exponential decay (RK4) — <0.5% error
4. ✅ DELAY1 step response — <5% error
5. ✅ DELAY3 vs DELAY1 timing — correct peak ordering
6. ✅ Predator-prey stability — bounded oscillations
7. ✅ Bass diffusion — correct peak timing & saturation
8. ✅ DT sensitivity — convergence with finer DT
9. ✅ Seeded reproducibility — bit-identical results
