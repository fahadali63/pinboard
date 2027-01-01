# Security

## How your data is kept

- **Without an account,** everything stays on your device. Nothing you type is sent anywhere. If you speak instead, your browser or phone may use its maker's service to turn speech into text.
- **With an account,** every request carries your session, and the server only reads and writes records that belong to it. Files are stored under your account and need your session to open.
- **Sessions** are signed tokens that last 90 days and renew as you use Pinboard. Signing out removes the token and your data from that device.
- **Email codes** expire, work once, and are limited in how often they can be asked for or tried.
- **Private notes** are encrypted on your device with AES-GCM. The key comes from your notes password through 250,000 rounds of PBKDF2. The server only ever holds encrypted text, and a forgotten password cannot be recovered.
- **Calendar links** contain a long random address. Anyone with the link can read that feed, and you can replace it at any time.
- **Google Calendar, Tasks and Gmail** are read only after you connect them. Pinboard asks for read-only events, your tasks, and the sender, subject and date of email, never its text. The Google sign-in is kept encrypted (AES-256-GCM, tied to your account). What is read is passed on and not stored, and never sent to Gemini. Disconnecting, or deleting your account, also ends it at Google.
- **Claude, or another app you connect,** can use your board only after you say yes on Pinboard's own page, where you also choose whether it may change things. It can never delete for good: a note goes to Recently deleted, and nothing else can be removed. Its access lasts an hour at a time, works at no other address of the server, and ends at once when you disconnect it, sign out everywhere or delete your account. Access is only handed to Claude's own address or to an app on your own computer. Locked notes give their title and nothing more, and Money can be left out.
- **Smart features** send the text, picture or recording you chose to Google Gemini, only when you are signed in. Private notes are never sent. Each person has a daily limit.
- **Done and Snooze** buttons on web alerts carry a signature that expires.

## The apps

- The website allows scripts only from itself and Google's sign-in, cannot be framed, and always uses HTTPS.
- The desktop app runs its page sandboxed, with no access to Node. Other sites open in your browser.
- The Android app asks for the camera and microphone only when you use them, and keeps your data out of cloud backups.

## For whoever runs the server

- Set `OWNER_EMAIL`, and `ALLOWED_EMAILS` if it is not for everyone.
- Never commit `.env` or an Android keystore. Git ignores both.
- Changing `SESSION_SECRET` signs everyone out, disconnects Google, and cancels waiting sign-in codes and alert buttons.

## Reporting a problem

Please open a private advisory on GitHub (**Security, Report a vulnerability**) instead of a public issue.
