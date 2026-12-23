# Context

What Pinboard is, how it is put together, and why. Read this before changing the code.

## The product

Pinboard keeps notes, reminders and important dates on one board. One codebase makes the website, the web app, a desktop app for Windows, Mac and Linux, and an Android app. It is free and has no ads or tracking.

- **Version:** 3.0.0
- **Live site:** <https://pinboardai.netlify.app>, with the app at `/app/`
- **Design source:** the Figma file "Pinboard, Rebrand and Product Redesign", in its merged pages
- **Server setup:** [INSTRUCTIONS.md](INSTRUCTIONS.md)

## Rules the code follows

1. **The device comes first.** Every change is saved in IndexedDB, then synced if the person is signed in. Every core feature must work with no account and no connection.
2. **Nothing is saved from Capture without a yes.** People see what was understood first.
3. **Private notes never leave the device readable.** They are encrypted before sync and never sent to Gemini.
4. **The website only claims what the app does.** No invented numbers or quotes.
5. **Plain words.** Short sentences, no jargon.

## Parts

| Where | What |
| :-- | :-- |
| `index.html`, `src/site` | The website, a static page |
| `app/index.html`, `src/main.tsx`, `src/app` | The app's screens, React 19 |
| `src/app/notes` | The editor (TipTap), drawing and scanning. Loaded only when a note opens |
| `src/lib/store.ts` | All data and settings: zustand over IndexedDB, plus sync |
| `src/lib/notify.ts` | Plans alerts for each platform |
| `src/lib/device.ts`, `platform.ts` | Everything that differs between browser, desktop and Android |
| `shared` | Used by both sides: types, repeats, dates, and the plain-language parser |
| `netlify/functions`, `netlify/lib` | The server, under `/api/*` |
| `desktop` | The Electron shell. Serves `dist-native` on `app://pinboard` |
| `android` | The Capacitor project. Runs on `https://localhost` |
| `src/tokens.css` | Colours, type, spacing and motion from the design |
| `scripts/brand.mjs` | Draws every icon from the logo. `--android` adds the Android ones |

`npm run build` makes the website and web app in `dist`. `vite build --mode native` makes only the app, in `dist-native`, for desktop and Android.

## Addresses inside the app

Screens use hash routes: `#/board`, `#/note/ID`, `#/reminders`, `#/dates`, `#/settings`, `#/control`, `#/signin` and so on. The website sends people who already use Pinboard to `/app/`. `/?site` always shows the website.

## Data

MongoDB holds everything for signed-in people. Collections and indexes are made in `netlify/lib/db.ts`.

- `rows` has every note, reminder, date, folder and list, one document each, with the owner and a revision number. `/api/sync` sends changes and returns what is newer.
- `users`, `logins`, `devices`: accounts, waiting sign-in codes, and sign-ins from the apps.
- `files`: details of photos, scans and recordings. The bytes are in Netlify Blobs, or in `chunks` when Blobs is not there.
- `push`, `alerts`, `feeds`, `vectors`, `usage`, `counters`: browser alerts, what was sent, calendar links, search, and limits.

The live database is a free Atlas cluster in Mumbai (AWS `ap-south-1`). The functions run in Ohio (`us-east-2`), so each query crosses the world. If sync ever feels slow, move one next to the other.

## Sign-in

An email code or link, or Google. The Android and desktop apps can also finish in the browser: both sides show the same 4 digits, so people can tell the request is theirs. Without a database, sign-in is off and the app still works.

## Alerts

| Platform | How |
| :-- | :-- |
| Android | Alarms planned on the phone. They ring with the app closed and offline |
| Desktop | The app waits in the tray and shows them |
| Browser, signed in | Web push from `dispatch`, which runs every minute |
| Browser, no account | Only while Pinboard is open |

## Things that have caught us out

- **Never `await` a Capacitor plugin.** A plugin answers to any method name, `then` included, so the wait never ends. Await the module and take the plugin from it, as `src/lib/notify.ts` does.
- `web-push` has no default export. Use `import * as webpush`.
- The Capacitor command line needs Node 24.
- The site's Content-Security-Policy blocks inline scripts. Put scripts in files.
- The apps always talk to the live site. A change to an `/api` reply must still work with apps people already installed.

## Tests

- `npm test`: the parser, repeats and dates. With `MONGODB_URI` set, also the server.
- The Release workflow opens each built app and uses it. On Android it sets a reminder, closes the app and waits for the alert.

## Decisions

| Decision | Why |
| :-- | :-- |
| MongoDB instead of Supabase | Requested by the owner. Sign-in and sync are now our own code, with no database rules to maintain |
| Works without an account | Anyone can try it at once, and an outage never locks people out |
| Electron and Capacitor | One set of screens for every device |
| No store listings yet | Downloads come from GitHub. Windows and Mac warn once, because the apps have no paid certificate |

## Still open

- Data from version 2 is in Supabase and is not moved by itself.
- Gemini, real email and Google sign-in need live keys to be tried end to end.
- There is no iPhone app. The web app can be added to the Home Screen.
