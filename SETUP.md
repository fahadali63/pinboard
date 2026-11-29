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
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (server only, never put it in a `VITE_` variable)
4. **Authentication → Sign In / Providers → Google**: turn it on.
   - In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an OAuth client
     (Web application). Authorised redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`.
   - Paste the client ID and secret into Supabase.
5. **Authentication → URL Configuration**: Site URL = your live address (`https://pinboardai.netlify.app`);
   add `http://localhost:8888` and `http://localhost:5173` to Redirect URLs for local testing.

## 2. Gemini (plain-language capture, scans, handwriting, voice)

1. [aistudio.google.com](https://aistudio.google.com) → **Get API key** → `GEMINI_API_KEY`.
2. Defaults: `GEMINI_MODEL=gemini-3.5-flash-lite` (commands), `GEMINI_VISION_MODEL=gemini-3.8-flash`
   (images, PDFs, handwriting, audio). Change them in env if Google renames models.

## 3. Push notifications

```
npx web-push generate-vapid-keys
```
Public key → `VITE_VAPID_PUBLIC_KEY`, private key → `VAPID_PRIVATE_KEY`, and set `VAPID_SUBJECT=mailto:<your email>`.
On iPhone, push only works after **Share → Add to Home Screen** and opening Keepsake from that icon.

## 4. WhatsApp agent (Meta WhatsApp Cloud API)

1. [developers.facebook.com](https://developers.facebook.com) → **Create app** → type *Business* → add the **WhatsApp** product.
2. **WhatsApp → API Setup**: note the **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`.
   Add a real number for the bot when you're ready (the test number works for trying it out; add your
   own phone as a recipient there).
3. **Access token**: create a *System User* in Business Settings with `whatsapp_business_messaging`
   permission and generate a permanent token → `WHATSAPP_ACCESS_TOKEN`. (The 24-hour token on the API
   Setup page works for a first test.)
4. **App settings → Basic → App secret** → `WHATSAPP_APP_SECRET`. Incoming messages without a valid
   signature are rejected, so this is required.
5. Pick any random string → `WHATSAPP_VERIFY_TOKEN`.
6. **WhatsApp → Configuration → Webhook**: Callback URL `https://<your-site>/api/whatsapp`, Verify token =
   the string above. Subscribe to the **messages** field.
7. In Pinboard: **Settings → Pinboard on WhatsApp → Get code**, then send `link 123456` (your code) from your phone
   to the Pinboard number. Only a number that sent its code can control your account.
8. Optional: `VITE_WHATSAPP_BOT_NUMBER` (bot's number, digits) to show a tap-to-chat link in Settings.

**Reminders on WhatsApp:** Meta allows free-form messages only within 24 hours of your last message
to the bot. To get reminders after that window, create a *Utility* message template in WhatsApp
Manager with one body variable, e.g. `Reminder: {{1}}`, get it approved, and set
`WHATSAPP_REMINDER_TEMPLATE` to its name. Push notifications cover the gap meanwhile.

## 5. Access and the Control center

Set `ALLOWED_EMAILS` to your Google email so nobody else can use your Gemini quota, and after your first
sign-in turn off **Authentication → Sign In / Providers → Allow new users to sign up** in Supabase.
`AI_DAILY_LIMIT` caps assistant and vision calls per person per day (default 300).

### Control center

Set `ADMIN_EMAIL` and `VITE_ADMIN_EMAIL` to the Google email you sign in with. A **Control** link
then appears in the sidebar, with connection checks, the WhatsApp log and recent deliveries.

All server variables must also be added in **Netlify → Site configuration → Environment variables**
(`.env` is only for your computer and is never committed).

## 6. Run and deploy

```
npm install
npm run dev:full      # app + functions at http://localhost:8888 (needs: npm i -g netlify-cli)
npm run dev           # app only at http://localhost:5173 (no AI / WhatsApp)
```

Deploy by connecting the GitHub repo to Netlify (build command and publish folder come from
`netlify.toml`), or `netlify deploy --prod`. The reminder sender (`netlify/functions/dispatch.ts`)
runs every minute as a Netlify scheduled function once deployed.

**To bring over your Keepsake dates:** open https://keepsakeai.netlify.app, use Settings, Backup in the old app to save a keepsake-backup file, then in Pinboard (https://pinboardai.netlify.app) go to Settings, Bring over Keepsake dates, Backup file. Or deploy to the same `keepsakeai.netlify.app` site, then open
it on the phone or browser you used before. The app finds the old data in that browser and offers to
import it. Old `keepsake-backup-*.json` files can be imported from Settings too.
