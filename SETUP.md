# Set up the server

Pinboard works on one device with no server at all. Follow this to turn on accounts, sync between devices and alerts in a closed browser.

Add every value in Netlify under **Project configuration, Environment variables**, then deploy again. For local work, copy `.env.example` to `.env`.

## 1. MongoDB (needed)

1. Make a free cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas).
2. **Database Access:** add a user with a strong password and the role **Read and write to any database**.
3. **Network Access:** add `0.0.0.0/0`. Netlify has no fixed addresses, so the password is what protects the database.
4. **Connect, Drivers:** copy the connection string and put your password in it. That is `MONGODB_URI`.
5. Make `SESSION_SECRET`:

```bash
openssl rand -hex 32
```

There are no tables to create. Pinboard sets up what it needs on first use.

## 2. A way to sign in (one is enough)

**Email codes.** With Gmail, turn on 2-step verification, create an [app password](https://myaccount.google.com/apppasswords), and set `SMTP_USER` to your address and `SMTP_PASS` to the app password. For another mail service, also set `SMTP_HOST`, `SMTP_PORT` and `MAIL_FROM`.

**Google.** In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an OAuth client of type **Web application** and add your site's address under **Authorised JavaScript origins**. Set `GOOGLE_CLIENT_ID`. No client secret is needed.

The Android and desktop apps can use either one. For Google, they open your browser to finish.

## 3. Extras

| Variable | Turns on |
| :-- | :-- |
| `GEMINI_API_KEY` | Smarter Capture, reading scans and handwriting, search by meaning. From [aistudio.google.com](https://aistudio.google.com). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Alerts in a closed browser. Make the keys with the command below. The subject is `mailto:` and your address. |
| `OWNER_EMAIL` | The Control center for you, under Settings. |
| `ALLOWED_EMAILS` | Only these people can sign in. Without it, anyone can. |
| `AI_DAILY_LIMIT` | Smart requests per person per day. Default 50. |
| `FILE_QUOTA_MB` | File space per person. Default 250. |
| `SITE_URL` | Your address, if Netlify's own is not the right one. |

```bash
npx web-push generate-vapid-keys
```

## 4. Deploy

Connect the repository to Netlify. `netlify.toml` holds the rest. Reminders are sent by a function that runs every minute.

The Android and desktop apps talk to `https://pinboardai.netlify.app`. To point them at another server, set `VITE_API_BASE` when you build them, and `PINBOARD_SITE` for the desktop app.

## Signing the Android app

Android only updates an app signed with the same key, so keep your keystore and its password safe. To let the release workflow sign for you, add two repository secrets: `ANDROID_KEYSTORE_BASE64` (the keystore file in base64) and `ANDROID_KEYSTORE_PASSWORD`.

## Moving from version 2

Version 2 kept accounts in Supabase. Version 3 does not read it, so export anything you need before you delete that project.
