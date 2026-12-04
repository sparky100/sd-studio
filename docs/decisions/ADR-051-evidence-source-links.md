# ADR-051: Evidence sources are editable and URLs are safe links

**Status:** Accepted
**Date:** 2026-12-04

## Context

An evidence record has carried a free-text `source` since ADR-017
(`{id, type, description, source, strength, dateCaptured, ...}`). The AI
builder, the interview flow, imports and the reference models all fill it —
often with a URL, sometimes after a citation ("United Nations …;
https://www.worldometers.info/…").

None of the surfaces that show the record showed the source. The Inspector's
backing section and Define's Evidence tab rendered the name, description and
type, but not `source`, and neither offered a way to edit it. The model
documentation did print it, but as escaped plain text, so a URL could not be
opened. A record's citation was effectively write-only: present in the file,
invisible in the product.

## Decision

**Keep the existing `source` field. Do not add a second `url` field.** It is
already the citation, it already travels through export, evidence coverage,
the AI grounding and the published payload, and existing models already
contain URLs in it. A second field would split one concept in two and leave
the old data stranded.

**No model-format bump.** The field is unchanged; only its presentation and
editability change. An older engine reads the same file.

**`source` is editable beside every evidence record.**

- Inspector → Backing (`InspectorPanel.jsx`, `BackingSection`): a
  `Source or link` input under the description.
- Define → Evidence (`FormsEditor.jsx`): the same field in the expanded
  record card.
- The Define list's collapsed card shows a URL from the source, so the link
  is visible without opening the record.

**A URL is linkified only when it is `http:` or `https:`.** The shared
`src/shared/evidenceSource.js` finds addresses in free text, strips
sentence punctuation (keeping a bracket the URL opened), and normalises the
href. It is the one decision point for every surface:

- the editors show a compact link under the field (`EvidenceSource.jsx`);
- the printed model documentation emits an escaped `<a>` in HTML and an
  explicit `[url](url)` in Markdown;
- the published simulator's documentation gets both automatically, because
  it uses the same builder.

Links open in a new tab with `rel="noopener noreferrer nofollow"`, and the
document's text is still escaped first, so a source cannot inject markup
into a printed file. `javascript:`, `data:`, `vbscript:` and `mailto:` never
become anchors.

**A source that is not a URL stays plain text.** The field is still a
citation ("National Grid", "ONS 2025"), not a URL box.

## Not changed

- The `source`, `strength` and `dateCaptured` fields keep their existing
  meanings; only `source` gained an editor, because it is the one the report
  was about.
- The documentation's Evidence table and its per-variable backing lines keep
  their current wording and columns; only the source text inside them can
  now be a link.
- No MCP or prompt change: the schema already documents `source`, and the
  server already passes it through.
- The published simulator still shows the evidence as a count plus its
  generated documentation; this ADR does not add a separate evidence list
  to the public page.

## Consequences

A reader can follow a model's citations from the place the record appears,
without opening the JSON or copying the address out of a field. The rules
live in one pure module, so the editors and the printable document cannot
disagree about what is a link — and a non-web string cannot become a
dangerous one.
