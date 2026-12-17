> **Out of date.** This describes an early version of the app. Use **[DEPLOY.md](DEPLOY.md)** to deploy Loop.

# Cloudflare Pages Deployment Guide

## Quick Deploy

### Option 1: Direct Upload (Recommended for Testing)

1. **Build the project:**
   ```bash
   npm run build
   ```

2. **Install Wrangler CLI:**
   ```bash
   npm install -g wrangler
   wrangler login
   ```

3. **Deploy:**
   ```bash
   wrangler pages deploy dist --project-name=sd-studio
   ```

### Option 2: Git Integration (Production)

1. **Push code to GitHub/GitLab**

2. **Connect to Cloudflare Pages:**
   - Go to Cloudflare Dashboard → Pages
   - Click "Create a project"
   - Connect your Git repository
   - Configure build settings:
     - **Build command:** `npm run build`
     - **Build output directory:** `dist`
     - **Root directory:** `/`

3. **Add Environment Variables:**
   In Cloudflare Pages dashboard → Settings → Environment Variables:
   - `VITE_SUPABASE_URL` = `https://your-project.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `your-anon-key-here`
   - `VITE_APP_NAME` = `SD Studio` (optional)
   - `VITE_ENGINE_VERSION` = `1.0.0` (optional)
   - `NODE_VERSION` = `22` — required; Vite 8/Vitest 4 need Node v20.19+/v22.12+,
     older than Cloudflare Pages' default build image. A committed `.nvmrc`
     (pinned to `22`) covers this too, but set the env var as well since not
     every Cloudflare Pages build path reads `.nvmrc`.

4. **Deploy**

---

## Configuration Files

### _redirects (for SPA routing)

Create `dist/_redirects` file (or add to public folder):

```
/*    /index.html   200
```

This ensures all routes redirect to index.html for React Router to handle.

### _headers (Content-Security-Policy)

`public/_headers` is committed and picked up automatically by Cloudflare
Pages — it ships a CSP with no `unsafe-eval` and no inline `script-src`
(the one inline `<script>` that used to live in `index.html` was moved to
`public/theme-init.js` specifically so the CSP wouldn't need a content
hash that drifts on every edit). `style-src` still allows `'unsafe-inline'`
because the app renders all styling via inline `style={{}}` attributes
(see CLAUDE.md's styling rules) rather than a CSS framework. `connect-src`
is scoped to `'self'` and `https://*.supabase.co` / `wss://*.supabase.co`
— update this if the Supabase project or LLM proxy host changes.

### wrangler.toml (Optional)

```toml
name = "sd-studio"
compatibility_date = "2024-01-01"

[site]
bucket = "./dist"

[vars]
VITE_APP_NAME = "SD Studio"
VITE_ENGINE_VERSION = "1.0.0"
```

---

## Environment Variables

**Required:**
- `VITE_SUPABASE_URL` - Your Supabase project URL
- `VITE_SUPABASE_ANON_KEY` - Your Supabase anon public key

**Optional:**
- `VITE_APP_NAME` - Application name (default: "SD Studio")
- `VITE_ENGINE_VERSION` - Version string (default: "1.0.0")

**For LLM Features:**
- `VITE_LLM_PROXY_URL` - Supabase Edge Function URL

---

## Troubleshooting

### Blank Screen

1. **Check browser console** for errors (F12)
2. **Verify environment variables** are set in Cloudflare dashboard
3. **Check build output** - ensure `dist/index.html` exists
4. **Verify SPA redirects** are configured

### 404 on Refresh

Add `_redirects` file to your `dist` folder:
```
/*    /index.html   200
```

Or configure in Cloudflare Dashboard → Pages → Your Project → Custom Rules → Rewrites

### Supabase Connection Errors

1. Verify credentials in Cloudflare environment variables
2. Check Supabase project is active
3. Verify RLS policies allow anonymous reads
4. Test connection locally with same credentials

### Build Fails

1. Clear cache: `rm -rf node_modules dist package-lock.json`
2. Reinstall: `npm install`
3. Rebuild: `npm run build`
4. Check Node.js version (v20.19+ or v22.12+ required by Vite 8/Vitest 4)

---

## Post-Deployment Checklist

- [ ] Homepage loads without errors
- [ ] Model Library page displays
- [ ] Can create new model
- [ ] Visual designer renders nodes
- [ ] Simulation executes successfully
- [ ] Download Report generates HTML
- [ ] No console errors in browser

---

## Custom Domain

1. Go to Cloudflare Pages → Your Project → Custom Domains
2. Add your domain
3. Cloudflare automatically provisions SSL certificate
4. Update DNS records as instructed

---

## Continuous Deployment

With Git integration, every push to `main` branch will:
1. Trigger automatic build
2. Create preview deployment
3. Deploy to production after successful build

To skip auto-deploy for a commit:
```bash
git commit -m "feat: add feature [skip ci]"
```

---

## Rollback

1. Go to Cloudflare Pages → Your Project → Deployments
2. Find previous successful deployment
3. Click "Rollback to this deployment"

---

## Monitoring

### Enable Logging

In Cloudflare Dashboard:
1. Pages → Your Project → Settings
2. Enable "Deployment notifications"
3. Connect to Slack/Email for alerts

### Add Analytics

Consider adding:
- **Cloudflare Web Analytics** (built-in)
- **PostHog** for product analytics
- **Sentry** for error tracking

---

## Performance Optimization

The build output is already optimized:
- **HTML:** 0.39 KB (gzipped: 0.27 KB)
- **CSS:** 15.85 KB (gzipped: 2.66 KB)
- **JS:** 399 KB (gzipped: 124 KB)

For faster loads:
1. Enable Cloudflare CDN (automatic)
2. Enable Brotli compression (automatic)
3. Consider code splitting for large features

---

## Support

**Documentation:**
- [DEPLOYMENT.md](DEPLOYMENT.md) — General deployment guide
- [PRE_DEPLOYMENT.md](PRE_DEPLOYMENT.md) — Pre-deployment checklist
- [docs/readiness-gate-S7.md](docs/readiness-gate-S7.md) — Feature readiness

**Cloudflare Resources:**
- [Pages Documentation](https://developers.cloudflare.com/pages/)
- [Environment Variables](https://developers.cloudflare.com/pages/environment-variables/)
- [Custom Redirects](https://developers.cloudflare.com/pages/platform/redirects/)
