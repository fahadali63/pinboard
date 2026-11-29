# Security

Pinboard holds personal notes, scans and reminders, so it is built to keep each person's data to themselves.

## How data is protected

- **Row level security** on every table: a signed-in person can only read and write rows with their own `user_id`. Files live in a private storage bucket, in a folder named after the owner's id.
- **Locked notes** are encrypted in the browser with AES-GCM (key from the notes password via PBKDF2, 250,000 rounds). Only ciphertext reaches the server. A forgotten notes password cannot be recovered.
- **Least privilege on the server.** Capture, reading, smart search and the Control center act as the signed-in person with their own token, so row level security applies to every query. Only the scheduled reminder sender uses the Supabase service key.
- **Server keys stay on the server.** The Supabase service key and Gemini key exist only in Netlify Functions. Variables starting with `VITE_` are public by design and contain nothing secret.
- **Smart search** stores one embedding per note, reminder and date, under the same row level security. Locked notes are never embedded, and a note's embedding is deleted as soon as it is locked or deleted.
- **Guest mode** keeps data in the browser only and sends nothing to the server.
- **Sign-up allowlist:** once `public.app_allowlist` has rows, the database refuses to create accounts for any other email.
- **Notification buttons** (Done, Snooze) carry an HMAC signature that expires after 7 days.
- **AI requests** need a signed-in, allow-listed account and are capped per person per day (`AI_DAILY_LIMIT`). The cap fails closed: if the counter cannot be read, the request is refused. File type and size are checked before anything reaches Gemini.
- **Prompt injection:** text from notes and scans is treated as data. The assistant can only create, edit or complete the person's own items, and every change is shown for confirmation first.
- **Headers:** strict Content-Security-Policy (only Supabase and Google's sign-in script are allowed), HSTS, no framing, no sniffing, camera and microphone limited to this site.
- **Notifications** only ever open pages of this app, whatever the push payload says.

## Recommended settings

- Set `OWNER_EMAIL` to your own address, and add it to `public.app_allowlist` so nobody else can create an account.
- Keep `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `VAPID_PRIVATE_KEY` and `CRON_SECRET` out of git. `.env` is ignored.
- Rotate the Gemini key if a device holding it is lost.

## Reporting a problem

Open a private security advisory on GitHub (Security → Report a vulnerability) rather than a public issue.
