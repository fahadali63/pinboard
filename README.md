<p align="center"><a href="https://pinboardai.vercel.app/?site"><img src="docs/readme/hero.webp" alt="Pinboard. Say it once. Stop carrying it. Notes, reminders, birthdays and money in one place, on your phone, your computer and the web." width="100%"></a></p>

<h3 align="center">Get Pinboard</h3>

<p align="center">
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Android.apk"><img src="docs/readme/get-android.png" alt="Download for Android" width="19%"></a>
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Windows.exe"><img src="docs/readme/get-windows.png" alt="Download for Windows" width="19%"></a>
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Mac.dmg"><img src="docs/readme/get-mac.png" alt="Download for Mac" width="19%"></a>
  <a href="https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Linux.AppImage"><img src="docs/readme/get-linux.png" alt="Download for Linux" width="19%"></a>
  <a href="https://pinboardai.vercel.app/app/"><img src="docs/readme/get-web.png" alt="Open in your browser" width="19%"></a>
</p>

<p align="center">Free. No account needed. Works offline.</p>

<table>
  <tr>
    <td width="50%"><img src="docs/readme/capture.webp" alt="Say it your way, in Urdu, English or both. Pinboard shows what it understood before it is saved"></td>
    <td width="50%"><img src="docs/readme/notes.webp" alt="Everything in its own place: notes as coloured slips, sorted by what they are about"></td>
  </tr>
  <tr>
    <td><img src="docs/readme/money.webp" alt="Money you can see: what was spent this month, and how much is left"></td>
    <td><img src="docs/readme/dates.webp" alt="Birthdays, days ahead: Ayesha turns 28 in 4 days, with a message and gift ideas"></td>
  </tr>
</table>

<p align="center"><img src="docs/readme/dark.webp" alt="Same board, bigger table: the Dashboard on a computer, and the Board in dark mode on a phone" width="100%"></p>

<p align="center"><img src="docs/readme/features.webp" alt="Lists you share with a link. A photo, avatar or drawing of your own. Scans saved as PDF. Habits. Khata, for who owes whom. Notes locked with your password. Google, Apple and Outlook calendars. Works offline." width="100%"></p>

## Opening it the first time

The apps are not signed with a paid Microsoft or Apple certificate, so your device asks once.

- **Windows:** choose **More info**, then **Run anyway**.
- **Mac:** open it once, then go to **System Settings, Privacy & Security** and choose **Open Anyway**.
- **Android:** allow your browser to install apps when it asks.
- **Linux:** run `chmod +x Pinboard-Linux.AppImage`, or install the [.deb](https://github.com/fahadali63/pinboard/releases/latest/download/Pinboard-Linux.deb).
- **iPhone and iPad:** open the [web app](https://pinboardai.vercel.app/app/) in Safari, then **Share, Add to Home Screen**.

## Use it from Claude

Ask Claude “What's due this week in Pinboard?”, or say “Put milk on my Groceries list”.

1. In Claude, open **Settings, Connectors** and choose **Add custom connector**.
2. Paste `https://pinboardai.vercel.app/mcp`
3. Tap **Connect**, sign in to Pinboard, and choose what it may do.

In Claude Code:

```bash
claude mcp add --transport http pinboard https://pinboardai.vercel.app/mcp
```

You choose whether Claude may change things, and whether Money is included. It can't delete anything for good, and locked notes are never read. Disconnect at any time in **Settings, Connected apps**.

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

<p align="center"><sub>© 2026 Pinboard. All rights reserved. Host Grotesk and Noto Nastaliq Urdu are used under the SIL Open Font License.</sub></p>
