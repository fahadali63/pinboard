# Context

What Pinboard is, how it is put together, and why. Read this before changing the code.

## The product

Pinboard keeps notes, reminders and important dates on one board. One codebase makes the website, the web app, a desktop app for Windows, Mac and Linux, and an Android app. It is free and has no ads or tracking.

- **Version:** 3.2.0
- **Live site:** <https://pinboardai.vercel.app>, with the app at `/app/`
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
| `src/app/Pager.tsx` | The phone layout: main screens side by side, moved between by swiping |
| `src/app/notes` | The editor (TipTap), drawing and scanning. Loaded only when a note opens |
| `src/lib/store.ts` | All data and settings: zustand over IndexedDB, plus sync |
| `src/lib/today.ts` | Counts for today and this week, and what falls on a day. The Board, Dashboard and Reminders all use it |
| `src/lib/notify.ts` | Plans alerts for each platform |
| `src/lib/device.ts`, `platform.ts` | Everything that differs between browser, desktop and Android |
| `shared` | Used by both sides: types, repeats, dates, and the plain-language parser |
| `server` | The server, under `/api/*` and `/cal/*`. `router.ts` lists the addresses, `functions` answers them |
| `scripts/vercel.mjs` | Packs the website and the server for Vercel, with headers and redirects |
| `desktop` | The Electron shell. Serves `dist-native` on `app://pinboard` |
| `android` | The Capacitor project. Runs on `https://localhost` |
| `src/tokens.css` | Colours, type, spacing and motion from the design |
| `scripts/brand.mjs` | Draws every icon from the logo. `--android` adds the Android ones |

`npm run build` makes the website and web app in `dist`. `vite build --mode native` makes only the app, in `dist-native`, for desktop and Android.

## Addresses inside the app

Screens use hash routes: `#/board`, `#/dashboard`, `#/note/ID`, `#/reminders`, `#/dates`, `#/settings`, `#/control`, `#/signin` and so on. The website sends people who already use Pinboard to `/app/`. `/?site` always shows the website.

## On a phone

Below 900 px wide, the app is a row of screens that fill the display: Board, Dashboard, Reminders (Today, Lists, Schedule), Dates and Settings.

- A main screen never scrolls. Its header, summary and bar stay put, and only a list inside a `Pane` moves. A new main screen has to fit 360 by 640 the same way.
- A sideways swipe moves to the next screen, using the browser's own scroll snapping. Swipes replace the address, so Back does not step through them.
- So on these screens a reminder cannot be swiped. In a single list, such as Flagged, swiping one still completes or snoozes it.
- Neighbouring screens are drawn early and marked `inert`. A screen must not act on the address unless it is the one in front.
- Everything else, such as a note or a settings page, opens on top, and the screen underneath keeps its place.

## Dashboard

What is due, coming up, open and done, with up next, today's schedule and the week. It reads only what is on the device, so it needs no account and no connection. The Board stays the opening page. On a computer the Dashboard is in the side menu; on a phone it is the second screen.

- Days are the device's calendar days, and weeks start on Monday. Subtasks are not counted.
- A repeating reminder that is ticked moves on and leaves a finished copy, and the copy is what counts as done. Hourly ones leave no copy, so they are not counted. "Clear" in Done also removes them from the week.
- Adding a to-do there opens Capture, so rule 2 still holds.
- Connected calendars show in Schedule and on the Dashboard.
- Google Calendar, Google Tasks and Gmail are optional, and need an account and a connection. `server/functions/google.ts` reads them on request and stores only the sign-in, encrypted. The app keeps the answer in memory. They are not part of the counts.
- Google is offered only to the owner and `ALLOWED_EMAILS`, because Google has not reviewed the app. For Gmail we ask for `gmail.metadata`, which cannot open the text of an email and cannot search, so mail is picked by label.
- Google sends the browser back to the server, which passes it to the app. Only the signed-in person who started can finish.

## Data

MongoDB holds everything for signed-in people. Collections and indexes are made in `server/lib/db.ts`.

- `rows` has every note, reminder, date, folder and list, one document each, with the owner and a revision number. `/api/sync` sends changes and returns what is newer.
- `users`, `logins`, `devices`: accounts, waiting sign-in codes, and sign-ins from the apps.
- `files`: details of photos, scans and recordings. The bytes are in `chunks`. A free Atlas cluster holds 512 MB in all.
- `google`, `states`: Google sign-ins, encrypted, and connections waiting to finish.
- `push`, `alerts`, `feeds`, `vectors`, `usage`, `counters`: browser alerts, what was sent, calendar links, search, and limits.

The live database is a free Atlas cluster in Mumbai (AWS `ap-south-1`). The server runs next to it, in Vercel's `bom1`.

## Sign-in

An email code or link, or Google. The Android and desktop apps can also finish in the browser: both sides show the same 4 digits, so people can tell the request is theirs. Without a database, sign-in is off and the app still works.

## Alerts

| Platform | How |
| :-- | :-- |
| Android | Alarms planned on the phone. They ring with the app closed and offline |
| Desktop | The app waits in the tray and shows them |
| Browser, signed in | Web push from `/api/dispatch`, called every 5 minutes by a timer, so up to 5 minutes late |
| Browser, no account | Only while Pinboard is open |

## Things that have caught us out

- **Never `await` a Capacitor plugin.** A plugin answers to any method name, `then` included, so the wait never ends. Await the module and take the plugin from it, as `src/lib/notify.ts` does.
- The app id `app.netlify.pinboardai` has nothing to do with hosting. Never change it: Android would install a second app instead of updating the first.
- `web-push` has no default export. Use `import * as webpush`.
- The Capacitor command line needs Node 24.
- Vercel refuses requests and replies over 4.5 MB. Files travel in 4 MB parts, and sync in pages.
- Vercel's free plan allows 12 functions and one job run a day. That is why the server is one function and the timer is outside.
- The site's Content-Security-Policy blocks inline scripts. Put scripts in files.
- The apps always talk to the live site. A change to an `/api` reply must still work with apps people already installed.

## Tests

- `npm test`: the parser, repeats, dates and the Dashboard's counts in several time zones. Needs Node 24. With `MONGODB_URI` set, also the server.
- The Release workflow opens each built app and uses it. On Android it sets a reminder, closes the app and waits for the alert.

## Decisions

| Decision | Why |
| :-- | :-- |
| MongoDB instead of Supabase | Requested by the owner. Sign-in and sync are now our own code, with no database rules to maintain |
| Vercel instead of Netlify | Requested by the owner, after the Netlify account ran out of credits |
| Works without an account | Anyone can try it at once, and an outage never locks people out |
| Electron and Capacitor | One set of screens for every device |
| Dashboard inside Pinboard, instead of the separate Task Hub app | Task Hub needed its own host, database and sync, and relied on Supabase and Netlify |
| No store listings yet | Downloads come from GitHub. Windows and Mac warn once, because the apps have no paid certificate |

## Still open

- Gemini, real email and Google sign-in need live keys to be tried end to end.
- Google on the Dashboard needs `GOOGLE_CLIENT_SECRET`, and has not been tried with a real Google account yet.
- Left out of the Dashboard, for the owner to decide: a people list and a time tracker.
- There is no iPhone app. The web app can be added to the Home Screen.
