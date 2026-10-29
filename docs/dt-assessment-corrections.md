# DT assessment corrections — October 2026

## Clock and model

Both Euler and RK4 now compute time as `startTime + step * dt`, rather than
accumulating a rounded DT. Weekly observations at DT 1/208 and 1/416 now have
matching timestamps and agree on which side of a calendar boundary they fall.
The convergence comparator still rejects genuinely different time axes.

The accompanying supplier model uses `SAMPLE_ON_CHANGE(key, input, initial)`
for quarterly fixing. It holds its explicit initial value for the starting
period, then captures once at the first outer integration step with a changed
key. RK4 sub-stages do not consume events. An omitted initial starts at input;
each subscript element has its own state. `SAMPLE_IF_TRUE` retains its existing
continuous resampling behaviour while its condition is true.

The model allows signed perceived margins. See
`models/uk-electricity-supplier/README.md` for its baseline DT recommendation
and remaining modelling assumptions.

## UI and report

The worker publishes a compact comparison after each completed pair, so the
DT panel shows the latest worst output percentage while the next run proceeds.
The final table and downloadable Markdown report include every pair, preserve
explicit “Not compared” rows, and name subscript elements using model names.
The report includes the time of each largest discrepancy. A model edit clears
the previous report and recommendation; late messages from cancelled workers
are ignored.

Percentage means `max(abs(coarse - fine)) / max(abs(coarse), abs(fine))` across
saved timestamps of one output, with zero for two all-zero series. The largest
percentage is ranked separately from the existing absolute-plus-relative
tolerance, which still decides acceptability. A small output can legitimately
have a large percentage and still satisfy the absolute tolerance. The metric
does not measure error against an analytic solution.

## Compatibility

- Engine version 0.7.0 identifies the changed clock arithmetic on new runs.
- Model format 3 identifies the new period sampler to older readers.
- Loop MCP 0.8.38 bundles the clock and sampler; local downloads are repacked.
- The prompt pack and in-app modelling prompt explain period fixing versus
  continuous conditional sampling. The new function appears in the existing
  function reference. Loop analysis marks sampling calls as unscored state.

Five reference-result digests were deliberately refreshed after comparison
with the previous integrator: SIR, Bass, Predator-Prey and the stress model
changed timestamp bits only. Thermostat also changed by at most about
7.1e-15 in its recorded values. Six reference digests were unchanged.
