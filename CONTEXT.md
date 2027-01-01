# Context

What Pinboard is, how it is put together, and why. Read this before changing the code.

## The product

Pinboard keeps notes, reminders and important dates on one board. One codebase makes the website, the web app, a desktop app for Windows, Mac and Linux, and an Android app. It is free and has no ads or tracking.

- **Version:** 4.2.0
- **Live site:** <https://pinboardai.vercel.app>, with the app at `/app/`
- **Design source:** the Figma file of look 3 (`MbPAGTvdczuYSSkoYMvDjY`), after its design review. Pages 02 and 03 hold the rules and the components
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
| `server` | The server, under `/api/*`, `/cal/*` and `/mcp`. `router.ts` lists the addresses, `functions` answers them |
| `scripts/vercel.mjs` | Packs the website and the server for Vercel, with headers and redirects |
| `desktop` | The Electron shell. Serves `dist-native` on `app://pinboard` |
| `android` | The Capacitor project. Runs on `https://localhost` |
| `src/tokens.css` | Colours, type, spacing and motion from the design |
| `src/app/avatar.tsx`, `shared/avatar.ts` | People's pictures, and the pages to choose one |
| `shared/urdu.ts` | Turns Urdu written in English letters into words the parser reads |
| `scripts/brand.mjs` | Draws every icon from the logo. `--android` adds the Android ones |

`npm run build` makes the website and web app in `dist`. `vite build --mode native` makes only the app, in `dist-native`, for desktop and Android.

## Addresses inside the app

Screens use hash routes: `#/board`, `#/dashboard`, `#/note/ID`, `#/reminders`, `#/dates`, `#/settings`, `#/control`, `#/signin` and so on. The website sends people who already use Pinboard to `/app/`. `/?site` always shows the website.

## On a phone

Below 900 px wide, the app is a row of screens that fill the display: Board, Dashboard, Reminders (Today, Lists, Schedule), Dates, Money (Spending, Khata) and Settings.

- A main screen never scrolls. Its header, summary and bar stay put, and only a list inside a `Pane` moves. A new main screen has to fit 360 by 640 the same way.
- A tap switches in place: nothing travels, the pill glides and the new content fades in (`change` in `Pager.tsx`).
- The bar at the top, and the switch in Reminders and Money, hold still while a swipe moves the pages (`dock` in `Pager.tsx`). The bottom bar lies outside the pager.
- A sideways swipe moves to the next screen, using the browser's own scroll snapping. Swipes replace the address, so Back does not step through them.
- So on these screens a reminder cannot be swiped. In a single list, such as Flagged, swiping one still completes or snoozes it.
- Neighbouring screens are drawn early and marked `inert`. A screen must not act on the address unless it is the one in front.
- Everything else, such as a note or a settings page, opens on top, and the screen underneath keeps its place.

## How it looks

- Black, white and one orange. Orange (`--pin`) means what is next, what is on, or what adds something. Text on it is always ink, never white, which is too faint there.
- One font, Host Grotesk. Urdu script falls back to Noto Nastaliq, which needs taller lines: text that people write gets `lang={urdu(text)}`.
- A main screen starts with a `Headline`: the fact in black, the rest in grey. It shrinks to fit and never wraps.
- Rows sit together on one sheet of paper, a `.group`. One dark `.hero` card at most on a screen.
- Paper colours come from what a note is about (`slipOf` in `Board.tsx`), unless the person picked one. The note itself opens on plain white.
- Three looks: light, dark, and pure black (`data-amoled`). "Less movement" sets `data-calm`.
- Icons are generated from Figma into `src/components/icons.ts`. The part after `|` is filled.

## Pictures of people

A picture is part of the profile (`settings.avatar`): a photo, a drawn face, letters or a pattern. A photo is cropped and made small on the device first, about 20 KB, so it travels with the profile and needs no file.

- The server copies a person's name and picture into the shared lists they are in, and again whenever either changes (`introduce` in `server/lib/share.ts`). Nobody else gets them, except someone who opens an invitation, who sees who sent it.
- `readAvatar` drops anything that is not a picture, so one person's account cannot put an address or code on another's screen.

## Goals, time, talking and asking

- **Goals** (`#/goals`): `done` is what was counted by hand, and every finished reminder with that `goal_id` adds `step`. The sum is worked out in `shared/goals.ts`, never stored. Deleting a finished reminder first adds its step to `done`.
- **Time** (`#/time`): one row for each thing and day. While `running` holds a moment, the clock counts from there, so nothing has to run in the background. One clock at a time.
- **How it's going** (`#/progress`): worked out from finished reminders in `src/lib/progress.ts`.
- **Comments** (`#/reminders/talk/ID`): only in shared lists. The server signs them (`ownComments` in `sync.ts`) and copies them to the people in that list. It also writes `done_by`, who ticked something off.
- **Inbox** (`#/inbox`): made on the device from comments and ticks by others, plus invitations. Invitations by email address wait in `shares.invites` and show up for whoever signs in with that address, so they work without a mail server.
- **Ask Pinboard** (`#/ask`): `/api/ask` gives Gemini the unlocked notes that fit, reminders and dates. Money never goes there: `src/lib/askmoney.ts` answers those questions on the device. Whatever it wants to save is shown first. Without an account the device searches by itself. The conversation stays on the device.

## Claude can use it

`/mcp` is a remote MCP server: the address people add to Claude as a custom connector. It reads, and changes things if the person left that on when connecting (`write` on the grant).

- `server/functions/mcp.ts` lists the tools, `server/lib/reading.ts` looks things up, `server/lib/writing.ts` changes them. Changes go through `saveChanges` in `server/lib/save.ts`, as a sync does, so shared lists and other devices follow. The official library speaks the protocol, without sessions, so it suits one function on Vercel.
- `server/lib/grants.ts` and `server/functions/oauth.ts` are a small OAuth 2.1 server: public clients, PKCE, one-hour access, refresh tokens that change on each use. Clients register themselves; their id is their registration, signed, so nothing is stored for those that never finish.
- Its tokens are signed under another name than sessions. No other address accepts them, so they can never do more than the tools. Keep it that way: never let `requireUser` take one.
- Access only goes to Claude's own return address, or to an app on the person's own computer. The person decides at `#/connect`, and ends it in `#/settings/apps`.
- Locked notes give a title and nothing else. Without Money, its tools are not even listed. Phone numbers in Khata are left out.
- No tool deletes for good. A note goes to Recently deleted; nothing else can be removed. What notes say could try to steer Claude, and this keeps any mistake repairable.
- Without `write`, the writing tools are not listed and do not run. A new reading tool must not write: `tests/mcp.test.ts` compares the database before and after.

## Sorted by meaning

Every note and reminder belongs to a kind, such as Recipes, Money or Places and trips: what it is about, not what it is made of. A photo of a bill, a typed bill and a bill reminder sit together at `#/board/kind/money`.

- `shared/kinds.ts` reads it from words and links, on the device. `src/lib/organize.ts` remembers the answer. Nothing is stored, so better rules help old notes too.
- A note's `kind` is only saved when the person or Gemini said so. `none` means the person said it fits nothing. Without a clear winner a note is "Not sorted", which is better than the wrong place.
- Locked notes are never sorted: the place would say what is inside.
- With an account, "Sort these for me" asks Gemini about the unclear ones (`/api/organize`), only when tapped.

## Things from outside

Shared from another Android app, shared to the installed web app, dropped on the window or pasted: all open the same sheet, `src/app/ShareIn.tsx`. It names the thing, suggests a kind, offers a reminder when it finds a day, and saves on a yes.

- Android: `PinboardPlugin.java` copies the files into the app's cache. It only takes `content://` addresses, never ones of our own.
- Web: `public/sw.js` answers `POST /app/share` itself, so what was shared never reaches the server.
- With an account, `/api/vision` in `understand` mode reads the first photo or PDF. Photos are made smaller first.

The same plugin feeds the home screen widget (`PinboardWidget.java`) and keeps the notes password behind the fingerprint reader. The password is sealed by a key in the phone's secure hardware, and a new fingerprint on the phone makes that key useless.

## Shared lists

Everyone in a shared list has their own copy of its rows. `server/lib/share.ts` writes each change to the others' copies, so sync, alerts and offline use work as for any list.

- Invitations are links that last 7 days. Joining needs an account, and `ALLOWED_EMAILS` still decides who can have one.
- The order of lists and links to private notes are never passed on. A row someone keeps in a list of their own is never touched.
- Deleting a list you did not make means leaving it. Ending it as its maker takes it from everyone else.
- `shared` on a list is set by the server only.

## Habits

A habit is a reminder with `habit: true`, a repeat and a `log` of days. It is left out of every to-do count and belongs to no list, so it is never shared by accident. Apps older than 3.2 show it as an ordinary repeating reminder.

## Money

A record only: nothing here moves money, and none of it goes to Gemini. Two separate parts, because money lent is not spending.

- **Spending** (`#/money`): a sentence such as "500 chai aur 1200 petrol kal" becomes expenses, read on the device by `shared/quick.ts`, which comes from the owner's Stash app. There is no other link to Stash. Monthly limits are in the profile settings. `limits.Everything` in the settings is the limit for the whole month; the other keys are kinds of spending.
- **Khata** (`#/money/khata`): who owes whom. An entry is above zero for "I gave" and below zero for "I got". `shared/money.ts` adds up balances and names each entry from the balance before it. Never store a balance.
- The rows are `people`, `entries` and `expenses`. Apps before 3.2 stop syncing when they receive a kind they don't know, so the server only sends these when the app says `v: 2`. An app that learns new kinds raises `SCHEMA` in `store.ts` and fetches everything once more. Do the same for the next new kind.

## Sums in notes

A line that ends with `=` shows its answer (`src/lib/math.ts`). Words in front are fine, as in `Bilal: 470+620-500=`, and so are Rs, 1,00,000 and Urdu digits. A tap on the answer or beside it writes it into the note as plain text; Tab does the same.

## Backups

"Export everything" writes one JSON file with the files inside, up to 150 MB of them. `src/lib/backup.ts` reads it back: every field is checked, newer things on the device stay, and nothing is deleted.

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
- `grants`, `codes`: apps allowed to read, such as Claude, with hashed tokens.
- `shares`: who is in a shared list, its current invitation link, hashed, and addresses that are invited.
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

- **No `mask-image` on a scrolling list.** A fade made that way stopped the Android emulator's graphics on every run. `.tab::after` paints the same fade over the list instead.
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
