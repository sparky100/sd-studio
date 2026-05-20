# ADR-002 — RK4 Integration with Euler Delay Steps

**Status:** Accepted  
**Date:** May 2026

## Context

The SD Studio integrator supports RK4 for stocks and Euler for delays.
Ideally, delays would also use RK4, but this creates significant complexity:
the delay state at sub-step times (t + dt/2) would need to be interpolated
or independently evolved, which doubles the implementation surface.

## Decision

Delay states (DELAY1, DELAY3, SMOOTH, DELAY_FIXED) always use Euler time-stepping,
even when the stock integrator is using RK4.

Delay states advance once per time step (after all stock RK4 stages).
The delay output read by the flow equations during RK4 sub-steps uses
the delay output from the START of that time step (frozen during RK4 stages).

## Consequences

**Good:**
- Significantly simpler implementation
- Delay state is consistent within a time step — no interpolation needed
- For typical SD models, delays have their own time constant >> DT,
  so the error introduced by Euler delay steps is small relative to
  the total model behaviour

**Trade-offs:**
- Theoretical accuracy loss compared to full RK4 delay integration
- For very stiff models where delay time constant T ≈ DT, accuracy degrades
  (W2 warning in validateModel() guards against this)
- This decision is documented and can be revisited in a future version
  if accuracy requirements demand it
