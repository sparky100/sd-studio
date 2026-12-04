# ADR-051: Evidence Source Links

**Status:** Accepted
**Date:** December 2026
**Extends:** ADR-017 (evidence layer), ADR-045 (review comments on evidence)

## Context

Every evidence record has a `source` field, and models built with AI
assistance fill it with a citation that usually ends in a URL:

> Ofgem, "Energy price cap unit rates" (accessed 17 October 2026), https://www.ofgem.gov.uk/…

But the editor never showed it. The Draw Inspector's evidence card and the
Define tab's Evidence card showed name, description, type and data points
only; the source appeared only in the model documentation, as plain text. A
reader could see that a number was evidenced but could not get from the
record to the source, which defeats the point of citing it. Modellers had
started copying URLs into descriptions as a workaround.

## Decision

1. **Both evidence cards show Source** as an editable one-line field under
   the description (`EvidenceSourceField`, shared so the two cards stay
   alike). The field stays free text: a citation is more than a link.
2. **Each link in the source is shown as a link** under the field, labelled
   with host and path, opening in a new tab with `rel="noopener noreferrer"`.
   A source with several URLs gets several links.
3. **The model documentation links them too.** The Evidence table's Source
   column and the per-variable backing listing turn URLs into links. The
   published simulator's evidence view is this documentation (built in the
   browser from the published payload), so readers of a published model can
   follow sources as well.
4. **Only http and https are links.** `shared/sourceLinks.js` finds URLs in
   the text, trims trailing sentence punctuation (keeping balanced brackets
   such as Wikipedia's `…_(economics)`), and checks each with `new URL`.
   `javascript:`, `data:`, `file:`, `mailto:` and anything unparsable stay as
   text, so an imported or shared model cannot plant a script link. In the
   HTML documentation every piece, href included, is escaped.

## Not done, on purpose

- **No separate `url` field.** Existing models already put the URL in
  `source`; a second field would leave most records half-filled and need a
  migration. Finding links in the text works for every model as it is.
- **No link checking.** Whether a URL still resolves is a review question,
  not something the editor should fetch on every render.
- **Markdown documentation is unchanged.** It already prints the source
  text, and Markdown renderers autolink bare URLs.

## Consequences

- A reviewer can click from any evidence record to where the number came
  from, in the editor and in the documentation.
- Descriptions no longer need URLs copied into them.
- Tests: `tests/reports/sourceLinks.test.js` (URL finding and scheme
  filtering), `tests/reports/modelDocumentation.test.js` (links in the HTML,
  no `javascript:` hrefs, no attribute break-out), and the Inspector and
  Define card tests (`tests/ui/InspectorPanel.test.jsx`,
  `tests/ui/FormsEditor.test.jsx`).
