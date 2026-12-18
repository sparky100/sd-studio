> **Out of date.** This describes an early version of the app. Use **[DEPLOY.md](DEPLOY.md)** to deploy Loop.

# SD Studio — Deployment Configuration Guide

**Version:** 1.0-beta  **Date:** May 19, 2026

---

## Quick Start Checklist

- [ ] 1. Create `.env` file with Supabase credentials
- [ ] 2. Run Supabase migration (001_sd_studio_tables.sql)
- [ ] 3. Build production bundle (`npm run build`)
- [ ] 4. Deploy to hosting platform
- [ ] 5. Verify shared URL functionality
- [ ] 6. Test LLM features (if enabled)

---

## 1. Environment Variables

### Required (`.env`)

```bash
# Supabase Configuration
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here

# Application Metadata
VITE_APP_NAME=SD Studio
VITE_ENGINE_VERSION=1.0.0
```

### How to Obtain

1. **Create Supabase Project:**
   - Go to https://supabase.com
   - Create new project (choose region closest to users)
   - Wait for provisioning (~2 minutes)

2. **Get Credentials:**
   - Navigate to **Settings** → **API**
   - Copy **Project URL** → `VITE_SUPABASE_URL`
   - Copy **anon public** key → `VITE_SUPABASE_ANON_KEY`

3. **Create `.env` File:**
   ```bash
   cp .env.example .env
   # Edit .env with your credentials
   ```

### Optional (`.env`)

```bash
# LLM Integration (AI Designer, AI Insights) — routed through the Supabase
# Edge Function proxy; the app never reads a client-side LLM API key.
VITE_LLM_PROXY_URL=https://your-edge-function.supabase.co/functions/v1/llm-proxy

# Analytics (optional)
VITE_POSTHOG_KEY=phc_...
VITE_POSTHOG_HOST=https://app.posthog.com
```

---

## 2. Database Setup

### Run Migration

Location: `supabase/migrations/001_sd_studio_tables.sql`

**Via Supabase Dashboard:**
1. Go to **SQL Editor** in Supabase dashboard
2. Paste contents of `001_sd_studio_tables.sql`
3. Click **Run**
4. Verify tables created: `sd_models`, `sd_runs`

**Via Supabase CLI:**
```bash
npm install -g supabase
supabase link --project-ref your-project-ref
supabase db push
```

### Verify Tables

```sql
-- Check tables exist
SELECT table_name FROM information_schema.tables 
WHERE table_schema = 'public' AND table_name LIKE 'sd_%';

-- Expected: sd_models, sd_runs
```

### Row Level Security (RLS)

The migration includes RLS policies. Verify they're enabled:

```sql
-- Check RLS is enabled
SELECT tablename, rowsecurity FROM pg_tables 
WHERE schemaname = 'public' AND tablename LIKE 'sd_%';
```

---

## 3. Production Build

### Build Command

```bash
npm run build
```

**Output:**
- `dist/index.html` — Entry point
- `dist/assets/index-*.css` — Styles (~16KB gzipped)
- `dist/assets/index-*.js` — Application bundle (~17KB gzipped)

### Build Verification

```bash
# Check build succeeded
ls -la dist/

# Preview locally
npm run preview
# Opens http://localhost:4173
```

### Build Requirements

- **Node.js:** v20.19+ or v22.12+ (required by Vite 8/Vitest 4; v22 LTS recommended)
- **npm:** v9+
- **Disk Space:** ~200MB for node_modules + dist

---

## 4. Hosting Options

### Option A: Vercel (Recommended)

**Zero Configuration**

1. Push code to GitHub
2. Import project in Vercel dashboard
3. Add environment variables in Vercel settings
4. Deploy

**vercel.json** (optional, for custom routing):
```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

### Option B: Netlify

**netlify.toml:**
```toml
[build]
  command = "npm run build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

### Option C: Static Hosting (S3, Cloudflare Pages, etc.)

1. Build: `npm run build`
2. Upload `dist/` contents to bucket
3. Configure index.html as default document
4. Enable SPA routing (rewrite all paths to index.html)

### Option D: Self-Hosted (Node.js)

```bash
# Install serve
npm install -g serve

# Serve production build
serve -s dist -p 3000
```

---

## 5. Public Run Sharing

Not implemented. The `/shared/run/[runId]` route existed as an
unauthenticated view in earlier sprints but was removed (see
`docs/decisions/ADR-019-remove-dead-public-share-route.md`) — no UI ever
set `is_public` and no RLS policy granted anonymous access, so it never
rendered anything but an error for a real visitor. Skip this section
until public sharing is reintroduced as deliberate feature work.

---

## 6. LLM Features (Optional)

The app only ever calls the LLM through the Supabase Edge Function proxy
(`src/llm/apiClient.js`) — there is no code path that reads an LLM API
key client-side, and none should be added; a client-embedded key would
ship in the browser bundle for anyone to extract.

### Supabase Edge Function (Required for AI features)

1. **Deploy Edge Function:**
   ```bash
   supabase functions deploy llm-proxy
   ```

2. **Update `.env`:**
   ```env
   VITE_LLM_PROXY_URL=https://your-project-ref.supabase.co/functions/v1/llm-proxy
   ```

3. **Store Anthropic Key Securely:**
   - In Supabase Dashboard: **Edge Functions** → **Secrets**
   - Add `ANTHROPIC_API_KEY` secret

### Test LLM Integration

1. Open AI Designer mode
2. Enter prompt: "Create a simple population growth model"
3. Verify model generates successfully
4. Check browser console for errors

---

## 7. Pre-Deployment Checklist

### Functional Tests

- [ ] `npm test` passes (UI suite 387 tests; engine suite 362/363 — one stress benchmark is environment-sensitive)
- [ ] `npm run bench` passes (10/10 benchmarks)
- [ ] `npm run build` succeeds
- [ ] Dev server starts (`npm run dev`)
- [ ] Model creation works
- [ ] Visual designer renders nodes/edges
- [ ] Simulation executes and results render
- [ ] Scenarios can be created
- [ ] Sensitivity analysis runs
- [ ] Model Fit compares output to empirical data (if any)
- [ ] AI Designer generates models (if LLM configured)
- [ ] Export JSON / XMILE from Access & Sharing downloads files

### Configuration

- [ ] `.env` file created with correct values
- [ ] Supabase migration executed
- [ ] RLS policies verified
- [ ] Environment variables set in hosting platform

### Documentation

- [ ] README.md updated with deployment instructions
- [ ] docs/performance-envelope.md has current benchmark results
- [ ] docs/capability-register.md has accurate statuses
- [ ] docs/readiness-gate-S7.md assessment complete

### Security

- [ ] No hardcoded API keys in source code
- [ ] Supabase anon key (not service role) used in client
- [ ] RLS policies prevent unauthorized access
- [ ] HTTPS enabled on hosting platform

---

## 8. Post-Deployment Monitoring

### Verify in Production

1. **Open Production URL**
2. **Create Test Model:**
   - Name: "Deployment Test"
   - Add 1 stock, 1 flow
   - Run simulation
3. **Check Database:**
   ```sql
   SELECT * FROM sd_models ORDER BY created_at DESC LIMIT 1;
   SELECT * FROM sd_runs ORDER BY run_at DESC LIMIT 1;
   ```
### Error Tracking

Consider adding:
- **Sentry** for error tracking
- **PostHog** for product analytics
- **LogRocket** for session replay

---

## 9. Rollback Plan

If deployment fails:

1. **Revert Code:**
   ```bash
   git checkout previous-tag
   npm run build
   ```

2. **Redeploy:**
   - Vercel: Click "Redeploy" on previous deployment
   - Netlify: Trigger redeploy from UI
   - Manual: Upload previous `dist/` contents

3. **Database:**
   - Migrations are additive (no rollback needed)
   - If breaking change: restore from backup

---

## 10. Support

**Documentation:**
- [docs/capability-register.md](docs/capability-register.md) — Feature status
- [docs/performance-envelope.md](docs/performance-envelope.md) — Benchmark results
- [docs/readiness-gate-S7.md](docs/readiness-gate-S7.md) — Professional readiness assessment

**Known Issues:**
- Table functions not benchmarked (qualitative only in v1.0)
- Accessibility audit pending (S8)
- HTML report export (reportGenerator.js) is not surfaced in the UI — export is via JSON / XMILE in Access & Sharing and CSV from results tables

**Contact:**
- GitHub Issues: [simmodlr-loop/issues](https://github.com/sparky100/simmodlr-loop/issues)
- Email: support@sd-studio.dev

---

## Appendix: Environment Variable Reference

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `VITE_SUPABASE_URL` | ✅ | Supabase project URL | `https://abc123.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | ✅ | Supabase anon public key | `eyJhbG...` |
| `VITE_APP_NAME` | ❌ | Application name | `SD Studio` |
| `VITE_ENGINE_VERSION` | ❌ | Engine version string | `1.0.0` |
| `VITE_LLM_PROXY_URL` | ❌ | LLM proxy endpoint | `https://...supabase.co/functions/v1/llm-proxy` |
