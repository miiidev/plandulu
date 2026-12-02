# PROGRESS.md — Assignment Divider

Updated at the end of every stage. Stages are defined in the handover
document (section 14); work one stage at a time and stop for the owner's
"next" between stages.

## Stage checklist

- [ ] **Stage 1: Foundation** — DONE (code), waiting for owner acceptance.
  Project setup, Tailwind, Zod, date-fns, Vitest, AGENTS.md, PROGRESS.md,
  .env.example, schema.sql, Supabase client/server helpers, Google sign-in,
  protected layout, /api/health, PWA files, README.
- [ ] Stage 2: Scheduler — not started.
- [ ] Stage 3: Timetable — not started.
- [ ] Stage 4: AI + Start + Review — not started.
- [ ] Stage 5: Plan — not started.
- [ ] Stage 6: Backup, polish, security — not started.

## Decisions made (Stage 1)

- **Next.js 16.4.6** was installed, so the session-refresh file is
  `src/proxy.ts` (Next 16 renamed `middleware.ts` → `proxy.ts`; the function
  is exported as `proxy`). The Supabase pattern inside is identical.
- The proxy only refreshes the session. Page protection lives in
  `src/app/(app)/layout.tsx` and in each API route (both verify with
  `supabase.auth.getUser()`), per the handover.
- After OAuth callback the app redirects to `/` (a Stage 1 placeholder home).
  The final /start vs /timetable routing decision happens in Stage 3/4.
- `@types/node` was upgraded to ^24 (Node 24 is installed; vitest 5 requires
  newer types than ^20).
- **Cache Components disabled**: the scaffold's Next 16 default
  (`cacheComponents: true` + `partialPrefetching`) conflicts with
  cookie-based auth during prerendering. Every page in this app is behind
  auth, so all pages are dynamic by design; classic dynamic rendering is
  simpler and predictable.
- The login form lives in `login-form.tsx` (client) and is wrapped in
  `<Suspense>` by `login/page.tsx`, because it reads search params
  (`?error=signin`) and Next requires a Suspense boundary for that on a
  statically prerendered page.
- Environment variable names follow the handover exactly, including
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase's newer docs call this the
  "publishable key" — it is the same value, the anon key).
- PWA icons are solid teal placeholder PNGs (192, 512, apple-touch 180).
  Replace with real art any time; no code changes needed.
- Repository: git initialized, initial scaffold commit + Stage 1 commit.

## Open questions

- None blocking. Owner to confirm Google sign-in works on a real phone.

## Owner manual steps (do these to accept Stage 1)

### A. Create the Supabase project (once)
1. Go to https://supabase.com/dashboard → **New project**.
2. Name it (e.g. "assignment-divider"), set a strong database password,
   choose the region closest to Malaysia (e.g. Singapore) and the free plan.
3. When the project is ready, open **Project Settings → API** (or the
   **Connect** dialog). Note down:
   - **Project URL** → for `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** → for `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (Never use the `service_role` key.)

### B. Run the database schema (once)
1. In the Supabase dashboard open **SQL Editor → New query**.
2. Paste the whole content of `supabase/schema.sql` from this repo.
3. Click **Run**. It should finish without errors.

### C. Enable Google sign-in (once)
1. In Supabase open **Authentication → Sign In / Providers → Google → Enable**.
2. In a separate tab, go to https://console.cloud.google.com:
   - Create (or pick) a project → **APIs & Services → OAuth consent screen**:
     choose External, fill the app name and your email as test user contact.
     Add your own and your coursemate's Gmail addresses as **test users**.
   - **APIs & Services → Credentials → Create credentials → OAuth client ID**:
     Application type **Web application**.
   - Authorised redirect URI (exactly):
     `https://<project-ref>.supabase.co/auth/v1/callback`
     where `<project-ref>` is the id from your Supabase project URL.
   - Copy the **Client ID** and **Client secret**.
3. Back in Supabase's Google provider panel, paste the Client ID and secret,
   then **Save**.

### D. Set the Supabase Auth URLs
In Supabase open **Authentication → URL Configuration**:
- **Site URL**: `http://localhost:3000` for now (switch to the Vercel domain
  after deploying — see F).
- **Redirect URLs**: add both:
  - `http://localhost:3000/**`
  - `https://<your-vercel-domain>/**` (add this again after you know the
    domain in step F).

### E. Local test (optional but recommended)
1. Copy `.env.example` to `.env.local` and fill in the two Supabase values
   from step A (leave the OpenRouter values empty for now — they are only
   needed from Stage 4).
2. `npm run dev`, open http://localhost:3000, sign in with Google, land on
   the placeholder page, sign out.

### F. Deploy to Vercel (once)
1. Create a GitHub repository (e.g. `assignment-divider`) and push this repo:
   `git remote add origin <your-repo-url>` then `git push -u origin main`.
2. In https://vercel.com → **Add New → Project → Import** the GitHub repo.
   Framework preset: Next.js (defaults are fine). **Deploy**.
3. After the first deploy open **Settings → Environment Variables** and add:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (from A)
   - `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`,
     `OPENROUTER_FALLBACK_MODEL`, `OPENROUTER_DENY_TRAINING`,
     `AI_DAILY_LIMIT_PER_USER` (only used from Stage 4, can wait)
   **Redeploy** after adding them.
4. Copy the Vercel domain (e.g. `https://assignment-divider.vercel.app`).
5. Back in Supabase (**Authentication → URL Configuration**) set:
   - **Site URL**: the Vercel domain
   - **Redirect URLs**: keep `http://localhost:3000/**` and add
     `https://<your-vercel-domain>/**`.
6. In Google Cloud, add the Vercel domain to the OAuth consent screen if
   prompted (no redirect-URI change is needed — Google only ever redirects
   to the Supabase callback URL).

### G. Accept on a phone
1. Open the Vercel link on an Android or iPhone browser.
2. Sign in with Google → you should land on the protected placeholder page.
3. Chrome/Android: menu → **Add to Home screen**; iOS Safari: Share →
   **Add to Home Screen**. The app should open standalone.
4. Sign out and confirm you return to the login page.

## What I must do at the end of every stage (for the agent)
Report: files created/changed, what passes (lint/test/build), how the owner
tests it, manual steps, assumptions, and update this file.
