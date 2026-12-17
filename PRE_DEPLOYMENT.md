> **Out of date.** This describes an early version of the app. Use **[DEPLOY.md](DEPLOY.md)** to deploy Loop.

# SD Studio — Pre-Deployment Checklist

**Sprint:** S7 Complete  **Version:** 1.0-beta

---

## Configuration Files

### ✅ `.env` File

**Status:** Created from `.env.example`

**Action Required:** Edit `C:\Users\parki\OneDrive\Documents\Projects\SD-Studio\sd-studio\.env` with your Supabase credentials:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
VITE_APP_NAME=SD Studio
VITE_ENGINE_VERSION=1.0.0
```

### ✅ Database Migration

**File:** `supabase/migrations/001_sd_studio_tables.sql`

**Action Required:** Run against your Supabase project:

1. Go to Supabase Dashboard → SQL Editor
2. Paste migration SQL
3. Click "Run"
4. Verify tables created: `sd_models`, `sd_runs`

---

## Build Verification

### ✅ Test Suite

```bash
npm test
# Expected: 95 passed, 1 skipped (0 failures)
```

### ✅ Benchmarks

```bash
npm run bench
# Expected: 9 passed (0 failures)
```

### ✅ Production Build

```bash
npm run build
# Expected: Success in ~2-3s
# Output: dist/ directory (~17KB JS, ~16KB CSS gzipped)
```

---

## Deployment Steps

### 1. Choose Hosting Platform

**Recommended:** Vercel (zero config)
**Alternatives:** Netlify, Cloudflare Pages, S3 + CloudFront

### 2. Set Environment Variables

In your hosting platform dashboard, add:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_APP_NAME` (optional)
- `VITE_ENGINE_VERSION` (optional)

### 3. Deploy

**Vercel/Netlify:**
1. Connect GitHub repository
2. Build command: `npm run build`
3. Publish directory: `dist`
4. Deploy

**Manual:**
1. Run `npm run build`
2. Upload `dist/` contents to hosting
3. Configure SPA routing (rewrite all paths to `index.html`)

### 4. Post-Deployment Verification

- [ ] Homepage loads
- [ ] Model editor opens
- [ ] Simulation runs
- [ ] Download Report generates HTML

---

## Known Limitations (v1.0-beta)

- [ ] Table functions not benchmarked (editor implemented)
- [ ] Accessibility audit pending (S8)
- [ ] Report generation uses HTML/PDF (not .docx)
- [ ] 1 determinism test skipped (deferred to S8)

---

## Documentation

- [DEPLOYMENT.md](DEPLOYMENT.md) — Full deployment guide
- [docs/readiness-gate-S7.md](docs/readiness-gate-S7.md) — R1-R5 assessment
- [docs/performance-envelope.md](docs/performance-envelope.md) — Benchmark results
- [docs/capability-register.md](docs/capability-register.md) — Feature status

---

## Next Steps

1. **Edit `.env`** with your Supabase credentials
2. **Run migration** in Supabase SQL Editor
3. **Deploy** to hosting platform
4. **Test** shared URL functionality
5. **Monitor** for errors (consider adding Sentry/PostHog)

---

**Last Updated:** May 19, 2026  
**Sprint:** S7 Complete ✅
