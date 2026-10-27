# Causal-link basis

The Basis column and Link Inspector describe current formula support, not the
historical origin of an arrow. Equation dependencies list all supported formula
locations: flow/auxiliary equations, stock initial equations and their per-element
overrides. The engine parser establishes the dependency; tokenizer offsets
highlight exact variable references, excluding function names and subscript labels.
Open formula in Define expands the destination card and focuses the relevant
editor, selecting its first source reference. All occurrences are highlighted in
the inspector.

## Provenance limitation

`syncCausalLinksForEquation` adds missing links but deliberately never removes
unsupported links. Manual creation (`onConnect`, drop-connect and patterns) writes
the same `{ id, fromId, toId, polarity }` shape as equation synchronisation.
Neither records provenance. Validator W22 already documents this ambiguity.

Consequently, a supported arrow is **Equation dependency** regardless of how it
was first drawn. An unsupported or uncheckable arrow is **Check relationship**,
with an explanation that it may be manual or outdated (or have a formula parse
error). **Manual relationship** cannot be asserted reliably for existing data;
there is no ID-prefix heuristic, inferred history or JSON schema change. A future
provenance feature needs an explicit product/schema decision and an unknown state
for existing arrows.
