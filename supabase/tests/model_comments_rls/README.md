# Row-security check for migration 020 (model comments)

The Vitest suite mocks Supabase, so it cannot test row security. This script runs the real policies and guard trigger in a throwaway local Postgres, with `auth.uid()` and `auth.jwt()` stubbed from a session setting the way Supabase does it. It signs in as an owner, editor, viewer, a non-collaborator and a removed collaborator, and checks who can read, comment, reply, edit, resolve and delete.

It is a stand-in, not the live project: run it as well as, not instead of, a check against staging.

```sh
psql -c "create database t"
for f in 00_stubs.sql 01_collaborators.sql ../../migrations/020_model_comments.sql; do psql -d t -v ON_ERROR_STOP=1 -f $f; done
pip install psycopg2-binary && python3 run.py   # PGHOST / PGPORT if not the defaults
```

`01_collaborators.sql` is the table and helper from migration 003, copied so the stubs do not need the whole schema. Expect `FAILS 0`.

## Proposals (migration 021)

`02_scenarios.sql` is `sd_scenarios` as migrations 001, 003 and 009 leave it. Use a fresh database, load the stubs, 01, 02, then 020 and 021, and run `run_proposals.py`:

```sh
psql -c "create database t"
for f in 00_stubs.sql 01_collaborators.sql 02_scenarios.sql ../../migrations/020_model_comments.sql ../../migrations/021_scenario_proposals.sql; do psql -d t -v ON_ERROR_STOP=1 -f $f; done
python3 run_proposals.py
```

Run `run.py` against a database that has 020 only; the two scripts each create their own users and models.
