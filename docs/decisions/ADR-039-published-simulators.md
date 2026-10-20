# ADR-039 — Published Simulators: a Public, Interactive View of One Model

**Status:** Accepted
**Date:** October 2026
**Implements:** CA-14 (the largest *commercial* gap in the October 2026 competitive assessment)

## Context

A consultant builds a model in Loop and has no way to hand it to a client.

The field's answer is a **published simulator** — a hosted, interactive page
at a stable URL. Vensim DSS publishes a model to the web with data and
dashboards; Stella Architect publishes through isee Exchange (the strongest
publishing layer in the field) and ships a free *isee Player* for people
without a licence; Insight Maker shares by link and embeds in a page;
Powersim ships end-user tools; AnyLogic Cloud runs and shares models online.

Loop had the pieces and no path. `sd_models.is_public` made a model
browseable in the Public Models library by any signed-in user, and the
October 2026 cycle added a view-only visitor mode with "Make a copy" — but
that is a **catalogue entry**, not a deliverable. There was no URL a client
could open, and ADR-019 had removed the old `/shared/run/:id` route (correctly:
it was non-functional, and no RLS policy granted anonymous access to it).

## Decision

### A published simulator is its own act, not a flag on the model

A new table, `sd_published_simulators`, with one row per model: a title, a
description, the variable ids exposed as parameters and as outputs, and an
`enabled` flag.

`is_public` means "browseable in the library, by any signed-in user". A
published simulator is a different act: a live page for a client, at a link
that can be embedded in someone else's deck. An author may well want one
without the other, and conflating them would mean the only way to publish
a simulator was to make the model appear in a public list.

### The public read path is a function, not a table policy

**The table has no select policy for `anon` or `authenticated` — only the
owner's.** The public read is a single `SECURITY DEFINER` function,
`get_published_simulator(model_id)`, granted to `anon`.

This is deliberate, and it is the security design:

- Nothing can be **enumerated**. There is no policy that lets anyone list
  the table, so there is no way to walk it and harvest model ids.
- A **disabled** simulator cannot be fetched even with its id — the
  function filters on `enabled`, and it returns nothing for a model that
  was never published, so the public page cannot tell a stranger that an
  id exists.
- The function returns a **sanitised payload** — the model JSON, the
  display title and description, and the two exposed id lists — rather
  than the row, so the owner's other settings are not exposed by
  accident.
- The RLS policy on the table keys on the **model's `user_id`**, not on
  the collaborator roles: publishing a model to the world is the owner's
  call, and an editor collaborator does not get to make it.

### The model runs in the visitor's browser

The engine is already client-side (a Web Worker). The simulator runs the
model there, from the model JSON the payload carries.

There is no server-side run, so there is no per-viewer cost, no run
storage, no API to protect, and no way for a visitor's parameter changes
to touch the owner's model. It also means the visitor's browser does the
work — which is why the payload has to carry the model.

**The consequence, which the owner is told before publishing: publishing
makes the model's equations readable by anyone with the link.** That is
the point — it is what Vensim's Model Reader and isee's Player do — but
it is not something to do by accident, so the publish control says so
before the button rather than after it.

### The owner chooses what is exposed

A model with thirty constants does not hand all thirty to a client. The
owner picks the parameters a visitor may move and the outputs they see.
The first publish exposes every constant and every stock — a simulator
with nothing to play with is not worth publishing — and the owner
narrows it from there.

The lists are stored as **variable ids, not names**, so renaming a
variable in the model does not silently change what the simulator
exposes.

### The embed is an iframe, not a script

The simulator is a full page with its own styles. A script embed would
have to inject them into the host's DOM, which is how a third-party
widget ends up breaking the site it is embedded in. An iframe also means
the host page cannot see anything inside it.

### No account is required

The route (`/s/{id}`) is handled before the session check in `App.jsx`.
A client opening the link does not have a Loop account, and asking them
to make one before they can see the model would defeat the point of
publishing it.

The only route out of the simulator is "Open in Loop" — the app's normal,
signed-in flow, where a visitor can take a copy if they want one.

## Consequences

**What this buys**

- A consultant can put a working model in a client's email, or embed it in
  a deck. The largest commercial gap in the assessment closes.
- The viewer's exploration cannot touch the owner's model: it is read-only
  and the run happens in their browser.
- The public surface is one auditable function, not a widened table
  policy.

**What it deliberately does not do**

- **No per-viewer run history, no server-side runs, no dashboards, no
  accounts.** Those are the *next* tier (isee Exchange's dashboards,
  AnyLogic Cloud's). This is the tier that makes the model reachable at
  all.
- **No password, expiry or unpublishing delay.** The only access control
  is the URL and the owner's `enabled` flag. A link is a link.
- **No live data.** The simulator runs the model as it is; a published
  simulator does not poll a data source. That is Phase 3's
  external-data work (CA-11).
- **The published simulator is a separate surface from the editor.** It
  shows the model, its parameters and its results. It is not a
  read-only version of the whole app, and it does not become one.
- **The model JSON is the payload.** Anything in `model_json` is readable
  by a visitor. Today that is the model and nothing else — there are no
  secrets in it — but it is the reason the publish control warns.

**Cost**

- One migration, one table, one RPC.
- The public page is a new surface to keep working — it must not break
  when the model's shape changes.
