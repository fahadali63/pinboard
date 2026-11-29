# Pinboard setup

Work through these in order. Each step says which values go into `.env` (local) and into
Netlify → Site configuration → Environment variables (live). Use the same names in both.

## 1. Supabase (database, sign-in, file storage)

1. Create a project at [supabase.com](https://supabase.com) (the free tier is enough).
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and run it. It creates the tables,
   row-level security (each person only ever sees their own rows), realtime and the private
   `attachments` storage bucket. It is safe to run again.
3. **Project Settings → API**: copy
   - Project URL → `VITE_SUPABASE_URL`
   - `anon` public key → `VITE_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (server only, never in a `VITE_` variable). Only the
     scheduled reminder sender uses it; everything else runs as the signed-in person.
4. **Authentication → Sign In / Providers → Google**: turn it on.
   - In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an OAuth client
     (Web application). Authorised redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`.
   - Paste the client ID and secret into Supabase.
5. **Authentication → URL Configuration**: Site URL = your live address (`https://pinboardai.netlify.app`);
   add `http://localhost:8888` and `http://localhost:5173` to Redirect URLs for local testing.

## 2. Gemini (plain-language Capture, scans, handwriting, voice, smart search)

1. [aistudio.google.com](https://aistudio.google.com) → **Get API key** → `GEMINI_API_KEY`.
2. Defaults: `GEMINI_MODEL=gemini-3.5-flash-lite` (commands), `GEMINI_VISION_MODEL=gemini-3.8-flash`
   (images, PDFs, handwriting, audio), `GEMINI_EMBED_MODEL=gemini-embedding-2` (smart search).
   Change them in env if Google renames models. Smart search keeps 768-number vectors in the
   `embeddings` table (pgvector), which the schema creates.

## 3. Push notifications

```
npx web-push generate-vapid-keys
```
Public key → `VITE_VAPID_PUBLIC_KEY`, private key → `VAPID_PRIVATE_KEY`, and set `VAPID_SUBJECT=mailto:<your email>`.
On iPhone, push only works after **Share → Add to Home Screen** and opening Pinboard from that icon.

## 4. Access and the Control center

- `OWNER_EMAIL`: the email you sign in with. It may use Capture, reading and smart search, and sees
  **Control center** in the account menu and Settings (connection checks, today's usage, recent deliveries).
- `ALLOWED_EMAILS`: anyone else allowed to use the server features (comma-separated).
- `AI_DAILY_LIMIT`: requests per person per day, counted separately for Capture, reading and search.
- To stop strangers creating accounts at all, add your email to the database allowlist in the SQL Editor:
  `insert into public.app_allowlist values ('you@example.com');` While that table is empty, anyone can sign up.

All server variables must also be added in **Netlify → Project configuration → Environment variables**
(`.env` is only for your computer and is never committed).

## 5. Google sign-in that names Pinboard

Set `VITE_GOOGLE_CLIENT_ID` to the same OAuth client ID you gave Supabase, and add your live address
(`https://pinboardai.netlify.app`) to the client's **Authorised JavaScript origins**. Pinboard then shows
Google's own button, and the Google dialog says it is signing in to Pinboard on your site instead of
showing the Supabase project address. Without it, sign-in falls back to the redirect flow.

## 6. Run and deploy

```
npm install
npm run dev:full      # app + functions at http://localhost:8888 (needs: npm i -g netlify-cli)
npm run dev           # app only at http://localhost:5173 (no Capture, reading or smart search)
```

Deploy by connecting the GitHub repo to Netlify (build command and publish folder come from
`netlify.toml`), or `netlify deploy --prod`. The reminder sender (`netlify/functions/dispatch.ts`)
runs every minute as a Netlify scheduled function once deployed.

**Without an account:** people can tap Skip for now on the first screen and use Pinboard in their
browser only. Signing in later uploads everything automatically.
