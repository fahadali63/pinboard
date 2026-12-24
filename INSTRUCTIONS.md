# Instructions

How to set up Pinboard's server: the database, sign-in, extras and publishing.

You can skip all of this if you only want Pinboard on one device. A server adds accounts, sync between devices and alerts in a closed browser.

**You need:** a [MongoDB Atlas](https://www.mongodb.com/atlas) account and a [Vercel](https://vercel.com) account. Both have free plans. Vercel's free plan is for personal, non-commercial use. Allow about 20 minutes.

| Step | What you get |
| :-- | :-- |
| [1. MongoDB](#1-set-up-mongodb) | `MONGODB_URI` and `SESSION_SECRET` |
| [2. Sign-in](#2-a-way-to-sign-in-one-is-enough) | Email codes, Google, or both |
| [3. Extras](#3-extras) | Smart Capture, browser alerts, Control center |
| [4. Deploy](#4-deploy) | A live site |
| [5. Publish the apps](#5-publish-the-apps) | Downloads on GitHub |

Every value goes in Vercel under **Settings, Environment Variables**. A change takes effect after the next deploy. For local work, copy `.env.example` to `.env` instead.

## 1. Set up MongoDB

MongoDB keeps accounts, notes, reminders and dates. There are no tables or schema to create: Pinboard makes its collections and indexes the first time it runs.

### Make the cluster

1. Sign up at [mongodb.com/atlas](https://www.mongodb.com/atlas) and create a project called `Pinboard`.
2. Choose **Create cluster**, then the **Free** plan.
3. Name it `pinboard`. For the region, pick **AWS Mumbai (ap-south-1)**, because Pinboard's server runs there. To use another place, choose it here and set `FUNCTION_REGION` to the [Vercel region](https://vercel.com/docs/regions) next to it. Choose **Create deployment**.

### Make a database user

1. Open **Database Access** and choose **Add new database user**.
2. Pick **Password**. Name the user `pinboard-app` and let Atlas generate the password. Copy it now, because Atlas shows it once.
3. Under privileges, choose **Read and write to any database**. To be stricter, give `readWrite` on the database `pinboard` only.

This user is for the app. It is not the account you sign in to Atlas with.

### Let Vercel connect

1. Open **Network Access** and choose **Add IP address**.
2. Enter `0.0.0.0/0` and confirm.

Vercel functions have no fixed address, so the database has to accept any address. The long password is what protects it, so never reuse one.

### Copy the connection string

1. Go to your cluster and choose **Connect**, then **Drivers**.
2. Copy the string. It looks like this:

```text
mongodb+srv://pinboard-app:<db_password>@pinboard.abcde.mongodb.net/?retryWrites=true&w=majority
```

3. Replace `<db_password>`, including the `<` and `>`, with the user's password. If you chose your own password and it has characters such as `@`, `/`, `:` or `#`, they must be [percent-encoded](https://www.mongodb.com/docs/atlas/troubleshoot-connection/#special-characters-in-connection-string-password).
4. Save the result in Vercel as `MONGODB_URI`.

### Make the session secret

Run this and save the result in Vercel as `SESSION_SECRET`:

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

**Google.** In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an OAuth client of type **Web application** and add your site's address under **Authorised JavaScript origins**. Set `GOOGLE_CLIENT_ID`. Sign-in needs no redirect address and no client secret.

The Android and desktop apps can use either one. For Google, they open your browser to finish.

## 3. Extras

| Variable | Turns on |
| :-- | :-- |
| `GEMINI_API_KEY` | Smarter Capture, reading scans and handwriting, search by meaning. From [aistudio.google.com](https://aistudio.google.com). |
| `GOOGLE_CLIENT_SECRET` | Google Calendar, Google Tasks and Gmail on the Dashboard. See [below](#google-on-the-dashboard). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Alerts in a closed browser, together with [step 4](#send-reminders-to-closed-browsers). Make the keys with the command below. The subject is `mailto:` and your address. |
| `OWNER_EMAIL` | The Control center for you, under Settings. |
| `ALLOWED_EMAILS` | Only these people can sign in. Without it, anyone can. |
| `AI_DAILY_LIMIT` | Smart requests per person per day. Default 50. |
| `FILE_QUOTA_MB` | File space per person. Default 250. |
| `CRON_SECRET` | Lets the reminder timer in. Any random text of 16 characters or more. |
| `SITE_URL` | Your address, if Vercel's own is not the right one. |

```bash
npx web-push generate-vapid-keys
```

### Google on the Dashboard

This uses the same Google client as sign-in. It is offered only to `OWNER_EMAIL` and the people in `ALLOWED_EMAILS`, because Google has not reviewed the app.

In [Google Cloud](https://console.cloud.google.com), in the project that has your client:

1. **APIs & Services, Library:** turn on **Google Calendar API**, **Google Tasks API** and **Gmail API**.
2. **Google Auth Platform, Data access:** add the scopes `calendar.events.readonly`, `tasks` and `gmail.metadata`.
3. **Google Auth Platform, Audience:** if it says **Testing**, add your address under **Test users**. While it stays in Testing, Google ends the connection after 7 days and you connect again.
4. **Clients, your web client:** under **Authorised redirect URIs**, add `https://your-site/api/google/callback`. Add a client secret and copy it.
5. In Vercel, save it as `GOOGLE_CLIENT_SECRET`. Check that `OWNER_EMAIL` is the address you sign in to Pinboard with. Deploy again.

Then open the Dashboard and choose **Connect Google**. Google warns that it hasn't checked the app. That is expected for your own app: choose **Advanced**, then continue.

## 4. Deploy

1. In Vercel, choose **Add New, Project** and import the repository.
2. Open **Environment Variables** and add your values. You can paste a whole `.env` file at once.
3. Choose **Deploy**. `vercel.json` holds the build settings, so change nothing else.

Every push to `main` deploys again.

### Send reminders to closed browsers

The phone and desktop apps ring by themselves. A closed browser needs the server to be called every 5 minutes. Vercel's free plan only runs a job once a day, so use a free timer such as [cron-job.org](https://cron-job.org):

1. Create a job with the address `https://your-site/api/dispatch`, every 5 minutes.
2. Add a header named `Authorization` with the value `Bearer ` followed by your `CRON_SECRET`.
3. Run it once. The answer should be `{"sent":0,"purged":0}`.

### Point the apps at your server

The Android and desktop apps talk to the address in `homepage` in `package.json`. Change it, then publish the apps again.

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
