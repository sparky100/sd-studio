# AB Studio — Sprint Log

## Sprint S0 — Foundation
Status: In progress

### Checklist
- [x] Folder structure created
- [x] package.json and Cargo.toml created
- [ ] Supabase migration applied (S0 Prompt 2)
- [ ] Benchmark register template populated (S0 Prompt 3)
- [ ] Capability register v0.1 created (S0 Prompt 3)
- [ ] ADR-001 created (S0 Prompt 3)
- [ ] npm install succeeds
- [ ] npm run bench exits (all skipped — correct at S0)

### Decisions
- Directory structure mirrors SD Studio / DES Studio pattern with engine-rust/ added
- Shared Supabase project with SD Studio and DES Studio (separate tables, same project)
- ChaCha8Rng for all engine randomness — no rand::thread_rng() anywhere
