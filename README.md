<p align="center"><a href="https://pinboardai.netlify.app/?site"><img src="docs/readme/hero.webp" alt="Pinboard. Every to-do, one calm board. Notes, reminders and the dates you care about, on your phone, your computer and the web." width="100%"></a></p>

<h3 align="center">Get Pinboard</h3>

<p align="center">
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Android.apk"><img src="docs/readme/get-android.png" alt="Download for Android" width="19%"></a>
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Windows.exe"><img src="docs/readme/get-windows.png" alt="Download for Windows" width="19%"></a>
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Mac.dmg"><img src="docs/readme/get-mac.png" alt="Download for Mac" width="19%"></a>
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Linux.AppImage"><img src="docs/readme/get-linux.png" alt="Download for Linux" width="19%"></a>
  <a href="https://pinboardai.netlify.app/app/"><img src="docs/readme/get-web.png" alt="Open in your browser" width="19%"></a>
</p>

<p align="center">Free. No account needed. Works offline.</p>

<table>
  <tr>
    <td width="50%"><img src="docs/readme/capture.webp" alt="Capture: say 'Remind me to call mum at 6 tomorrow' and check it before it is saved"></td>
    <td width="50%"><img src="docs/readme/reminders.webp" alt="Reminders: today's list with a progress ring"></td>
  </tr>
  <tr>
    <td><img src="docs/readme/notes.webp" alt="Notes: a trip plan with a checklist"></td>
    <td><img src="docs/readme/dates.webp" alt="Dates: a birthday in 5 days, with gift ideas and a message"></td>
  </tr>
</table>

<p align="center"><img src="docs/readme/dark.webp" alt="The same board in dark mode on a computer and a phone" width="100%"></p>

<p align="center"><img src="docs/readme/features.webp" alt="Capture: type or say it, check it, then save. Notes: checklists, tables, photos, sound and ink. Scan: straightens the page and saves a PDF. Reminders: repeats, early alerts, lists and a schedule. Dates: countdowns, gift ideas and messages. Private notes: encrypted with a password only you know. Calendars: works with Google, Apple and Outlook. Offline: saved on your device first, always." width="100%"></p>

<p align="center"><img src="docs/readme/steps.webp" alt="Calm in three steps. Put it in: type, talk, scan or draw. Check it once: see what Pinboard understood. Forget about it: it comes back at the right time." width="100%"></p>

## Opening it the first time

The apps are not signed with a paid Microsoft or Apple certificate, so your device asks once.

- **Windows:** choose **More info**, then **Run anyway**.
- **Mac:** open it once, then go to **System Settings, Privacy & Security** and choose **Open Anyway**.
- **Android:** allow your browser to install apps when it asks.
- **Linux:** run `chmod +x Pinboard-Linux.AppImage`, or install the [.deb](https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Linux.deb).
- **iPhone and iPad:** open the [web app](https://pinboardai.netlify.app/app/) in Safari, then **Share, Add to Home Screen**.

## Build it

You need Node 24.

```bash
npm install
npm run dev
```

That opens the website at `http://localhost:5173` and the app at `/app/`, with the server functions running locally. Accounts need a database: see [INSTRUCTIONS.md](INSTRUCTIONS.md).

| Command | Makes |
| :-- | :-- |
| `npm run build` | The website and web app, in `dist/` |
| `npm run desktop` | The desktop app, opened from source |
| `npm run desktop:dist` | A desktop installer for this computer, in `release/` |
| `npm run android` | An updated Android project. Then `cd android && ./gradlew assembleDebug` |
| `npm test` | The tests. Set `MONGODB_URI` to include the server |

To publish a new version: change `version` in `package.json`, then **Actions, Release, Run workflow**. It builds each app, tries it on a real Windows, Mac, Linux and Android system, and publishes the downloads.

<p align="center"><img src="docs/readme/server.webp" alt="How it fits together: the Android, desktop and web apps save on your device. If you are signed in, a server on Vercel syncs that with MongoDB, and uses Gemini, email and push when they are set up." width="100%"></p>

<p align="center"><a href="INSTRUCTIONS.md"><img src="docs/readme/setup.webp" alt="Run your own. Free MongoDB, free Vercel, about 20 minutes. Read the instructions." width="100%"></a></p>

| Folder | Holds |
| :-- | :-- |
| `src/app` | Every app screen |
| `src/site`, `index.html` | The website |
| `src/lib`, `shared` | Storage, sync, alerts and plain-language parsing |
| `server` | The server |
| `desktop`, `android` | The app shells |

<p align="center"><a href="INSTRUCTIONS.md">Instructions</a> · <a href="CONTEXT.md">Context</a> · <a href="SECURITY.md">Security</a> · <a href="https://github.com/fahadali63/pinboard/issues">Report a problem</a></p>

<p align="center"><sub>© 2026 Pinboard. All rights reserved. Bricolage Grotesque, Geist and Instrument Serif are used under the SIL Open Font License.</sub></p>
