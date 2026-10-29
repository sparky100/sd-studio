# Electricity supplier v3

`uk_electricity_supplier_v3.json` is the corrected copy of the supplied v2 model.
Import it into the updated app or use Loop MCP 0.8.38 or later. It requires model
format 3 for `SAMPLE_ON_CHANGE`.

The cap fixes each index once when its calendar period changes, and applies it
once at the start of the next quarter. The explicit opening cap is retained.
Management's perceived margin can become negative. Existing variable IDs,
evidence, scenario overrides and all 32 model-test expectations are preserved;
the two obsolete week-window endpoint constants and their links are removed.

The app's engine 0.7.0 computes time from the step index. This fixes skipped DT
comparisons and calendar switches falling on different sides of a nominally
matching timestamp.

The default DT is 1/1664 year (about 5.3 hours), with results saved every 1/104
year. Against DT 1/3328, the baseline's largest saved-output difference is
0.5963%, on `final_defaults_in[Default]`. All 32 authored model checks pass.
This confirms a baseline timestep at this observation cadence; it does not
certify all shock scenarios or between-observation peaks.

The source notes and scenario tables are retained as a historical v2 record,
clearly labelled in the model's new notes. Failure remains a current cash
distress indicator, balances remain net within each segment, and internal
customer moves do not yet transfer balances. These separate assumptions are
unchanged.

The model retains exponential smoothing as an approximation to the cap's
observation-window average. A cap event is captured at the first integration
step on or after its scheduled time, so DT still determines event resolution.
