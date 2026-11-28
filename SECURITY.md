# Security

Pinboard holds personal notes, scans and reminders, so it is built to keep each person's data to themselves.

## How data is protected

- **Row level security** on every table: a signed-in person can only read and write rows with their own `user_id`. Files live in a private storage bucket, in a folder named after the owner's id.
- **Locked notes** are encrypted in the browser with AES-GCM (key from the notes password via PBKDF2, 250,000 rounds). Only ciphertext reaches the server. A forgotten notes password cannot be recovered.
- **Server keys stay on the server.** The Supabase service key, Gemini key and WhatsApp token exist only in Netlify Functions. Variables starting with `VITE_` are public by design and contain nothing secret.
- **WhatsApp** messages are accepted only with a valid `X-Hub-Signature-256` from Meta. A phone number can be linked only by sending a one-time code from that phone; the database refuses any other way of setting it.
- **Notification buttons** (Done, Snooze) carry an HMAC signature that expires after 7 days.
- **AI requests** need a signed-in, allow-listed account and are capped per person per day (`AI_DAILY_LIMIT`). File type and size are checked before anything reaches Gemini.
- **Prompt injection:** text from notes, scans and messages is treated as data. The assistant can only create, edit or complete the person's own items, one at a time, and in the app every change is shown for confirmation first.
- **Headers:** strict Content-Security-Policy, HSTS, no framing, no sniffing, camera and microphone limited to this site.

## Recommended settings

- Set `ALLOWED_EMAILS` to your own address, and in Supabase turn off **Authentication → Sign In / Providers → Allow new users to sign up** after your first sign-in.
- Keep `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `VAPID_PRIVATE_KEY` and `CRON_SECRET` out of git. `.env` is ignored.
- Rotate the WhatsApp token and Gemini key if a device holding them is lost.

## Reporting a problem

Open a private security advisory on GitHub (Security → Report a vulnerability) rather than a public issue.
