# Instructions

How to set up Pinboard's server: the database, sign-in, extras and publishing.

You can skip all of this if you only want Pinboard on one device. A server adds accounts, sync between devices and alerts in a closed browser.

**You need:** a [MongoDB Atlas](https://www.mongodb.com/atlas) account and a [Netlify](https://www.netlify.com) account. Both have free plans. Allow about 20 minutes.

| Step | What you get |
| :-- | :-- |
| [1. MongoDB](#1-set-up-mongodb) | `MONGODB_URI` and `SESSION_SECRET` |
| [2. Sign-in](#2-a-way-to-sign-in-one-is-enough) | Email codes, Google, or both |
| [3. Extras](#3-extras) | Smart Capture, browser alerts, Control center |
| [4. Deploy](#4-deploy) | A live site |
| [5. Publish the apps](#5-publish-the-apps) | Downloads on GitHub |

Every value goes in Netlify under **Project configuration, Environment variables**. For local work, copy `.env.example` to `.env` instead.

## 1. Set up MongoDB

MongoDB keeps accounts, notes, reminders and dates. There are no tables or schema to create: Pinboard makes its collections and indexes the first time it runs.

### Make the cluster

1. Sign up at [mongodb.com/atlas](https://www.mongodb.com/atlas) and create a project called `Pinboard`.
2. Choose **Create cluster**, then the **Free** plan.
3. Name it `pinboard`. For the region, pick the one nearest to your Netlify functions (US East, Ohio, unless you changed it). Choose **Create deployment**.

### Make a database user

1. Open **Database Access** and choose **Add new database user**.
2. Pick **Password**. Name the user `pinboard-app` and let Atlas generate the password. Copy it now, because Atlas shows it once.
3. Under privileges, choose **Read and write to any database**. To be stricter, give `readWrite` on the database `pinboard` only.

This user is for the app. It is not the account you sign in to Atlas with.

### Let Netlify connect

1. Open **Network Access** and choose **Add IP address**.
2. Enter `0.0.0.0/0` and confirm.

Netlify functions have no fixed address, so the database has to accept any address. The long password is what protects it, so never reuse one.

### Copy the connection string

1. Go to your cluster and choose **Connect**, then **Drivers**.
2. Copy the string. It looks like this:

```text
mongodb+srv://pinboard-app:<db_password>@pinboard.abcde.mongodb.net/?retryWrites=true&w=majority
```

3. Replace `<db_password>`, including the `<` and `>`, with the user's password. If you chose your own password and it has characters such as `@`, `/`, `:` or `#`, they must be [percent-encoded](https://www.mongodb.com/docs/atlas/troubleshoot-connection/#special-characters-in-connection-string-password).
4. Save the result in Netlify as `MONGODB_URI`. Tick **Contains secret values**. If Netlify refuses, choose the scopes **Builds**, **Functions** and **Runtime**, because a secret cannot be used for post processing.

### Make the session secret

Run this and save the result in Netlify as `SESSION_SECRET`:

```bash
openssl rand -hex 32
```

No terminal? Any random text of 32 characters or more works, for example from a password manager.

### Check that it works

After you deploy, open `https://your-site/api/auth/config`. It should show `"database":true`. That means both values are set. Then sign in once: a `users` collection appears in Atlas under **Browse collections**.

| If you see | Do this |
| :-- | :-- |
| "This Pinboard has no database yet" | `MONGODB_URI` or `SESSION_SECRET` is missing, or the secret is shorter than 32 characters. Deploy again after adding them. |
| "Something went wrong on our side" and `bad auth` in the function log | The user name or password in `MONGODB_URI` is wrong or not percent-encoded. |
| The same message and `Server selection timed out` in the log | Network Access does not include `0.0.0.0/0`, or the cluster is paused. Free clusters pause after a long time without use: choose **Resume**. |

### Use a local database instead

```bash
docker run -d --name pinboard-mongo -p 27017:27017 mongo:8
```

Then set `MONGODB_URI=mongodb://127.0.0.1:27017` in `.env`.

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

## 5. Publish the apps

1. Android only updates an app signed with the same key, so keep your keystore and its password safe. Add them in GitHub under **Settings, Secrets and variables, Actions**:
   - `ANDROID_KEYSTORE_BASE64`: the keystore file in base64
   - `ANDROID_KEYSTORE_PASSWORD`: its password
2. Set `version` in `package.json`.
3. Open **Actions, Release** and choose **Run workflow**. Each app is built and tried, then published with its downloads.

To make a new keystore:

```bash
keytool -genkeypair -keystore pinboard.jks -storetype PKCS12 -alias pinboard -keyalg RSA -keysize 4096 -validity 10950
```

## Moving from version 2

Version 2 kept accounts in Supabase. Version 3 does not read it, so export anything you need before you delete that project.
