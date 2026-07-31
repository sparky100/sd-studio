# SD Studio — System Dynamics Methodology Reference

## Forrester-Sterman Methodology

SD Studio implements the Forrester-Sterman approach to System Dynamics modelling.

## Variable Types

The UI shows these under plain-language names; internal field names and this
reference table keep the classic SD terms.

| Type (SD term) | Shown in UI as | Description | CLAUDE.md |
|------|------|-------------|-----------|
| Stock | Amount | Accumulation — integrates net flow rate over time | S(t+DT) = S(t) + DT * NetFlow |
| Flow | Rate | Rate of change — controls how stocks change each step | units: [stock units / time unit] |
| Auxiliary | Calculation | Intermediate calculation — function of other variables | evaluated before flows each step |
| Constant | Constant | Fixed parameter — does not change during a run | defined at model build time |
| Table Function | Table Function | Non-linear lookup — maps input variable to output | interpolated (linear or discrete) |

## Integration Methods

- **Euler (first-order):** S(t+DT) = S(t) + DT * f(S(t)) — fast, less accurate
- **RK4 (fourth-order Runge-Kutta):** Required for professional or consultancy models

## References

- Forrester, J.W. (1961). *Industrial Dynamics*. MIT Press.
- Sterman, J.D. (2000). *Business Dynamics*. McGraw-Hill.
- Richardson, G.P. (1991). *Feedback Thought in Social Science and Systems Theory*. University of Pennsylvania Press.
