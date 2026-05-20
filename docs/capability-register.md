# SD Studio — Capability Register v0.1

**Status date:** May 2026  **Engine sprint:** Pre-S1 (not yet implemented)

All statuses are Pending until Sprint S1 benchmarks pass.
Updated to accurate statuses before Sprint S7 exit gate.

| Scenario class | Status | Notes |
|----------------|--------|-------|
| Single-stock exponential growth/decay | ✓ Supported — benchmarked | BM-1, BM-2, BM-3 |
| First- and third-order material delays | ✓ Supported — benchmarked | BM-4, BM-5 |
| Non-linear table function relationships | ✓ Supported — qualitative | Linear + discrete interpolation implemented; no analytical benchmark |
| Multi-stock feedback — reinforcing loops | ✓ Supported — benchmarked | BM-7 (Bass), BM-6 (prey growth) |
| Multi-stock feedback — balancing loops | ✓ Supported — benchmarked | BM-6 (predation) |
| Scenario / parameter comparison | ~ Partial | UI scaffold present; full S4 not implemented in v1.0 |
| Sensitivity analysis (parameter sweep) | ~ Partial | UI scaffold present; full S4 not implemented in v1.0 |
| Stochastic SD (noise terms) | ~ Partial | NORMAL/UNIFORM functions implemented. No analytical benchmark in v1.0. |
| GIS / real-world geography | ✗ Not supported | Out of scope v1.0 |
| Agent-based extensions | ✗ Not supported | Use AB Studio |
| Hybrid DES/SD models | ✗ Not supported | Deferred post-maturity |
