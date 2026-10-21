# ADR-038 — A Unit Registry: Dimensions and Conversion Factors

**Status:** Accepted
**Date:** October 2026
**Amends:** [ADR-005](ADR-005-units-checking.md) — the "symbolic equality only, no unit conversion" decision.

## Context

ADR-005 (July 2026) added units-consistency checking to the validator. It
was deliberately conservative: units were treated as **algebraic symbols**
(`people`, `month`, `1/year`), compared for exact equality, and there was
"no notion that `month` and `year` are related, or any conversion factor
between them — that's a materially larger feature (a units *ontology*,
not just consistency checking) and is explicitly out of scope for v1."

That scope decision was reasonable then and has now been paid for.

The October 2026 competitive assessment
(`docs/reviews/2026-10/competitive-assessment.md`, finding CA-03) found
this to be one of the four gaps that cost Loop credibility with trained
system-dynamics modellers. Every established SD tool — Vensim, Stella,
Powersim, Insight Maker — does units checking, and the 2026 field
comparison weighted it explicitly: *"a reviewer is more likely to reject a
model on a units error than on an unpolished chart."* Vensim's dimensional
consistency is a named differentiator.

More concretely, the symbolic-only model produced **false positives and
false confidence at the same time**:

- `people/month` and `people/year` compared as *incompatible*. They are
  the same dimension; the only thing wrong is the scale. A modeller told
  their units were "incompatible" learns to ignore the warning, and the
  next time it fires about a real error they ignore it too.
- `GW` and `MW` compared as incompatible — again, the same dimension.
- A dimensional error and a scale error produced the *same* message, so
  the modeller was never told **how far off** their numbers were. "Your
  flow is not in people per week" is much less actionable than "your flow
  is in people per year, which is 12 times too small".

ADR-005's own successor work (3H/FN-10) had already added the
flow-vs-stock-per-time-unit check, which made the false positive worse:
it compared `people/week` against `people·week^-1` *symbolically*, so a
model whose flows were in `people/month` and whose model time unit was
weeks was told its units were "incompatible" rather than "wrong by a
factor of 4.35".

## Decision

**Add a curated unit registry: a dimension vector and a scale factor per
symbol.** This is a units *ontology*, but a deliberately small one — not a
full dimensional-analysis system, and not an attempt to cover every unit
ever used.

### The registry

`src/engine/units.js` gains `UNIT_REGISTRY`: each known symbol has

- a **dimension** — a vector over base dimensions (`m` length, `kg` mass,
  `s` time, `count` for things you tally), so derived dimensions fall out
  naturally (`litre` is `m³`, `W` is `kg·m²·s⁻³`);
- a **scale** — how many base units one of it is (`GW` is 10⁹ W, `tonne` is
  1000 kg).

Covered: time, length, mass, area, volume, energy, power, currency, and a
set of count nouns.

**Each currency is its own dimension.** Dollars and pounds are not
interchangeable without an exchange rate the model does not have, so
adding them is a dimensional error, not a scale error. That is correct,
not a limitation.

**An unregistered symbol poisons the whole expression.** If any symbol in
a unit expression is not in the registry, the expression's dimension is
UNKNOWN and the comparison falls back to the old symbolic equality. A
partial dimension is worse than none: it would compare "people" and
"people/thing" as if the "thing" did not exist. The registry is curated
rather than inferred on purpose — a registry that guessed "any unknown
noun is a count" would cheerfully declare "megatonnes" and "people" the
same dimension.

### Nominal time bases

A year is **12 months and 4 quarters, exactly**. The factors are the SD
convention (the Julian year, 365.25 days), not the calendar averages in
`src/engine/calendarTime.js` (365.2425 days/year, 30.4368 days/month).

Those two answer different questions: the calendar averages say how many
days to advance a date axis, and the nominal factors say how many months
are in a year for a rate. The units check needs the nominal one, because
the number in the warning is the number the modeller will use to fix
their model, and it has to come out as a clean 12 rather than
11.9999945.

### The comparison

`compareUnits(a, b)` returns one of four statuses:

| status | meaning |
|---|---|
| `equal` | the same dimension and the same scale — interchangeable |
| `scale` | the same dimension, different scale; carries `factor` |
| `incompatible` | different dimensions — an error |
| `unknown` | not enough information (an unregistered symbol, or an unparseable expression) |

`convertUnits(value, from, to)` returns the converted value, or `null` when
the conversion is not possible.

### What the validator now says

The units checks distinguish the two kinds of failure:

- **dimensionally incompatible** — "equation combines incompatible units
  'people' and 'month' via '+'." (unchanged wording)
- **same dimension, wrong scale** — "equation combines units of the same
  dimension but different scale 'people·month^-1' and 'people·year^-1' via
  '+' — they differ by a factor of 12, so the values are not directly
  addable."

The flow-vs-stock-per-time-unit check and the delay time-constant check
report the factor the same way.

`unitsEqual` is **unchanged** — it stays the symbolic primitive the
existing checks are built on. The registry adds a dimension layer above
it; it does not redefine it.

## Consequences

**What this buys**

- The dimensional-vs-scale distinction, which is the difference between a
  useful warning and a cry wolf.
- The **factor**, which makes the finding actionable: "12" tells the
  modeller exactly what to multiply their flow by.
- `convertUnits` is available to the rest of the app and to the MCP
  server, so a future feature can offer a real conversion rather than
  describing one.
- `people/month` vs `people/year` and `GW` vs `MW` stop being false
  positives.

**What this deliberately does not do**

- **The engine does not convert a model's units.** Silently rescaling a
  flow would change the model's meaning, and the only person who can
  decide whether a factor-of-12 flow was a units mistake or a modelling
  decision is the modeller. The engine reports; the modeller decides.
- **No cross-currency conversion.** Each currency is a separate
  dimension. An exchange rate is a model assumption, not a unit fact.
- **The registry is not exhaustive.** A symbol that is not in it simply
  gets the old symbolic treatment. That is a safe failure mode: the
  check says less, not wrong things.
- **Warnings, still, not errors.** ADR-005's decision stands: promoting a
  units mismatch to a blocking error risks breaking the reference models
  and every user model that has always run fine with informally-typed
  units. If false positives prove rare in practice, that is a separate
  decision.

**Cost:** the registry is a curated table that will need maintaining as
users meet units it does not cover. It is data, not code, and the
fallback for an uncovered symbol is the pre-existing behaviour, so an
incomplete registry degrades the feature rather than breaking it.

---

## Amendment (October 2026): counted nouns and case-sensitive prefixes

Found in review, and confirmed by running the code: the first version
did exactly what the "curated on purpose" rule above was meant to
prevent, for the nouns it did list.

- **Every counted noun shared one `count` dimension.** So `people`,
  `car` and `order` compared as *equal*, and a flow of `car/year` into a
  stock of `people` raised **no warning** — the old symbolic check had
  flagged it. Each counted noun is now its own dimension (scale 1). The
  same noun on a different time basis is still reported as a factor
  (`people/month` vs `people/year` → 12), which is the reason to register
  the nouns at all.
- **Symbols were case-folded before lookup.** `MW` and `mW` (a factor of
  10⁹ apart) compared as equal, and `Mt` — megatonnes, ubiquitous in
  emissions models — was read as `mt`, one tonne. A short list of
  case-sensitive spellings is now checked before folding: `mW`
  (milliwatt), `Mt`/`MT` (megatonne), `Gt`/`GT` (gigatonne), `kt`
  (kilotonne). Lowercase `mw` still means megawatts, as it is typed
  casually; every other symbol is folded as before.
- **Lowercase `mt` is no longer registered.** It is written for metric
  tons and megatonnes alike, and a guess is wrong by a factor of a
  million. It now gets the symbolic fallback.

No reference model or test fixture gains or loses a units warning.
