# Deploying your own Loop

This guide takes you from a fresh clone to your own running copy of Loop: a
static React app on any static host (we use Cloudflare Pages), backed by your
own Supabase project for sign-in, storage and the AI proxy.

It replaces the older `DEPLOYMENT.md`, `CLOUDFLARE_DEPLOY.md` and
`PRE_DEPLOYMENT.md`, which describe an early version of the app.

**What you need**

| | Why |
|---|---|
| Node.js 22 (`.nvmrc`) | Vite 8 and Vitest 4 need Node 20.19+ or 22.12+ |
| A Supabase project (the free tier is enough to start) | Accounts, models, runs, published simulators, the AI proxy |
| The Supabase CLI (`npx supabase`), optional | Deploying the AI proxy function; you can paste SQL into the dashboard instead |
| A static host: Cloudflare Pages, Netlify, Vercel, or any web server | Serves the built `dist/` folder |
| An Anthropic API key, optional | AI features (Describe, Ask, Interview, Explain). Everything else works without it |

---

## 1. Run it locally

```bash
git clone <your fork of this repo>
cd simmodlr-loop
nvm use            # or install Node 22
npm ci
cp .env.example .env
```

Fill in `.env` with your Supabase project's values (step 2 shows where to find them):

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon / publishable key>
VITE_ENGINE_VERSION=0.7.0
```

Then:

```bash
npm run dev        # http://localhost:5173
npm test           # engine + UI suites
```

Without the two Supabase values the app shows a "Supabase is not configured"
message instead of a sign-in screen.

## 2. Create and set up the Supabase project

1. Create a project at [supabase.com](https://supabase.com). From
   **Project Settings → API** copy the **Project URL** and the **anon public**
   (publishable) key into `.env`. Never put the `service_role` key in `.env`:
   every `VITE_` value ends up in the browser bundle.

2. **Run the platform SQL first, then every migration in order.**
   The hosted Loop shares its Supabase project with sibling apps that already
   created a few tables Loop relies on (`profiles`, `feedback`,
   `platform_config`, the admin check). A fresh project has none of them, so
   `supabase/self-host/000_platform.sql` creates them. Run it once, before the
   migrations:

   - **Dashboard:** open **SQL Editor**, paste and run
     `supabase/self-host/000_platform.sql`, then each file in
     `supabase/migrations/` from `001_…` to the highest number, one at a time,
     in order.
   - **psql:** use the connection string from **Project Settings → Database**
     (the session pooler works):

     ```bash
     export DB_URL='postgresql://postgres.<ref>:<password>@<host>:5432/postgres'
     for f in supabase/self-host/000_platform.sql supabase/migrations/*.sql; do
       psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$f" || break
     done
     ```

   The migrations create the `sd_*` tables with row-level security, the
   published-simulator functions, and a public `published-results` storage
   bucket. When a new migration lands in the repo later, run just that file.

3. **Auth settings** (**Authentication → URL Configuration** and **Sign In / Providers**):
   - Set **Site URL** to where the app will live (for example
     `https://loop.example.org`), and add `http://localhost:5173` under
     **Redirect URLs** for local work. Sign-up confirmation emails link here.
   - Loop signs in with **email and password**, so keep the Email provider on.
   - Supabase's built-in email sender is heavily rate limited. For real users
     set up custom SMTP (**Authentication → Emails → SMTP Settings**), or turn
     off **Confirm email** while you are testing.

4. **Make yourself an admin.** Sign up in the app once, then in the SQL Editor:

   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.org';
   ```

   Admins get the **Admin** panel: feedback triage, users and usage, and AI settings.

## 3. AI features (optional)

Loop never holds an AI key in the browser. It calls the `llm-proxy` edge
function at `<VITE_SUPABASE_URL>/functions/v1/llm-proxy`, which checks that
the caller is signed in and forwards the request to Anthropic.
`supabase/functions/llm-proxy/index.ts` is a Loop-only version of that function.

```bash
npx supabase login
npx supabase functions deploy llm-proxy --project-ref <project-ref>
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-... --project-ref <project-ref>
```

Leave JWT verification on (the default). Then either:

- open **Admin → AI Settings** in the app and pick the model (and, optionally,
  a stronger "build" model for whole-model generation). Leave the key field
  blank to use the secret, or paste a key there; it is stored in
  `platform_config` and only the function reads it; or
- set the function secrets `LLM_MODEL`, `LLM_BUILD_MODEL`, `LLM_RATE_LIMIT`
  (requests per user per hour, default 25) and `LLM_TEMPERATURE`.

Settings saved in the app win over the secrets. This function supports the
Anthropic provider only; choosing another provider in AI Settings makes AI
calls fail with a 503.

> If you also run the hosted simmodlr apps: don't deploy this function to
> that project. It would replace the larger shared proxy those apps use.

## 4. Build

```bash
npm run build      # writes dist/
npm run preview    # serves dist/ on http://localhost:4173
```

`VITE_*` values are baked in at build time, so the host must have them set
**before** it builds. The build also stamps the git commit and time into
**About**, and falls back to `unknown` without git.

## 5. Host it

Loop is a single-page app. Its routes (`/s/<id>` for published simulators,
`/project/<id>`, `#import?…` links) all need the host to serve `index.html`
for any path that isn't a file.

### Cloudflare Pages (what the hosted Loop uses)

1. **Workers & Pages → Create → Pages → Connect to Git**, and pick your fork.
2. Build command `npm run build`, output directory `dist`, root `/`.
3. **Environment variables** (Production and Preview):
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ENGINE_VERSION=0.7.0`,
   and `NODE_VERSION=22`.
4. Deploy. Every push to the production branch redeploys; other branches get
   preview URLs.

There's no `404.html`, so Pages serves `index.html` for unknown paths
automatically. `public/_headers` is picked up as-is: it sets a strict
Content-Security-Policy and lets only `/s/*` be framed, so published
simulators can be embedded with the `<iframe>` snippet the app offers.

To deploy from your machine instead: `npm run build && npx wrangler pages deploy dist --project-name <name>`.

Add your own domain under **Custom domains**, then update the Supabase
**Site URL** to match.

### Other hosts

- **Netlify:** build `npm run build`, publish `dist`, and add the redirect
  `/*  /index.html  200` (in `public/_redirects` or `netlify.toml`). Netlify
  reads `public/_headers` the same way.
- **Vercel, nginx, S3 + CDN, etc.:** serve `dist/`, rewrite unknown paths to
  `/index.html`, and copy the headers from `public/_headers` into the host's
  own config if you want the same CSP.

### Content-Security-Policy

`public/_headers` allows network calls only to the app itself and
`https://*.supabase.co`. If your Supabase is on a custom domain or self-hosted,
add that origin (https and wss) to `connect-src`, or sign-in and saving will
be blocked.

## 6. The Loop MCP server (AI apps like Claude)

The app serves the MCP server from `public/downloads/` (the **Connect AI app**
dialog links to it). It works fully offline on local files. Two things point at
the hosted Loop by default:

- **Open in Loop** opens `https://loop.simmodlr.app`. Set `LOOP_APP_URL` to
  your own address in the MCP server's environment.
- The update check reads `https://loop.simmodlr.app/downloads/version.json`.
  Point it at yours with `LOOP_UPDATE_URL=https://<your-domain>/downloads/version.json`,
  or turn it off with `LOOP_UPDATE_CHECK=false`.

To build the bundle yourself: `cd mcp && npm ci && npm run pack`. See
`mcp/README.md`.

## 7. Check it works

- [ ] The app loads without errors in the browser console.
- [ ] Sign up, confirm the email, sign in.
- [ ] Create a model from a template, run it, and see results.
- [ ] Reload: the model is still in the Library.
- [ ] Publish a simulator and open its `/s/<id>` link in a private window.
- [ ] If AI is set up: Admin → AI Settings shows "Key configured", and Ask returns an answer.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| "Supabase is not configured" | `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` weren't set when the host built. Set them and redeploy. |
| Build fails on the host | Node older than 20.19. Set `NODE_VERSION=22`. |
| A 404 when reloading a `/s/…` or `/project/…` page | The host isn't rewriting unknown paths to `index.html`. |
| Sign-in or saving blocked, CSP errors in the console | Supabase isn't on `*.supabase.co`; update `connect-src` in `public/_headers`. |
| No confirmation email | Supabase's built-in mail limit. Set up SMTP or turn off Confirm email. |
| Errors that mention `profiles`, `is_platform_admin` or `platform_config` | `supabase/self-host/000_platform.sql` wasn't run. |
| AI: "Sign in to use the AI features." / 401 | Not signed in, or the function can't reach Supabase Auth. |
| AI: 503 "LLM provider is not configured" | No key: set `ANTHROPIC_API_KEY` or save one in Admin → AI Settings. |
| AI: 404 from `/functions/v1/llm-proxy` | The function isn't deployed to this project. |
| After a redeploy, an open tab errors loading a page or export | The tab is on the old build's files. A hard refresh fixes it. |
