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
# LLM Integration (AI Designer, AI Insights)
VITE_ANTHROPIC_API_KEY=sk-ant-...  # If using direct API
VITE_LLM_PROXY_URL=https://your-edge-function.supabase.co/functions/v1/llm-proxy  # If using Supabase Edge Function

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

- **Node.js:** v18+ (v20+ recommended)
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

## 5. Shared URL Verification

After deployment, test shared run URLs:

1. Run a model in SD Studio
2. Click **Share** (or copy run ID)
3. Open in incognito window: `https://your-domain.com/shared/run/[runId]`
4. Verify:
   - Page loads without authentication
   - Narrative text displays
   - Model description displays
   - Download Report button works

**Troubleshooting:**
- If 404: Check hosting platform SPA routing configuration
- If "Run not found": Verify Supabase connection and run exists in database

---

## 6. LLM Features (Optional)

### Direct Anthropic API (Not Recommended for Production)

```env
VITE_ANTHROPIC_API_KEY=sk-ant-...
```

⚠️ **Warning:** Exposes API key in client bundle. Only for development/testing.

### Supabase Edge Function (Recommended)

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

- [ ] `npm test` passes (95/95 tests)
- [ ] `npm run bench` passes (9/9 benchmarks)
- [ ] `npm run build` succeeds
- [ ] Dev server starts (`npm run dev`)
- [ ] Model creation works
- [ ] Visual designer renders nodes/edges
- [ ] Simulation executes (instant + animated)
- [ ] Scenarios can be created
- [ ] Sensitivity analysis runs
- [ ] AI Designer generates models (if LLM configured)
- [ ] Shared URL loads without auth
- [ ] Download Report generates HTML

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
4. **Test Share Link:**
   - Copy run ID
   - Open `https://your-domain.com/shared/run/[runId]`
   - Verify narrative displays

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
- docx report generation replaced with HTML/PDF workflow

**Contact:**
- GitHub Issues: [sd-studio/issues](https://github.com/your-org/sd-studio/issues)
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
| `VITE_ANTHROPIC_API_KEY` | ❌ | Anthropic API key (dev only) | `sk-ant-...` |
