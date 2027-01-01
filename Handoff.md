# Handoff

Written 1 January 2027, at version 4.2.0. To carry on in a new session, start with: **"Read Handoff.md and CONTEXT.md, then continue."**

`CONTEXT.md` explains how the code is put together and why. This file only says where the work stands.

## Goal

Pinboard keeps notes, reminders, dates, habits, goals, time and money on one board. One codebase makes the website, the web app, the desktop apps and the Android app. It should look like the Figma design, feel like an app and not a web page, and work with no account.

The latest goal was to let Claude use Pinboard: a connector (MCP) that can read and write.

- Live: <https://pinboardai.vercel.app>
- Connector: `https://pinboardai.vercel.app/mcp`
- Downloads: <https://github.com/fahadali63/pinboard/releases/latest>
- Design: Figma file `MbPAGTvdczuYSSkoYMvDjY` (05 Mobile, 06 Desktop, 07 Website, 08 Motion; ignore page 10)

## Where we are now

- **4.2.0 is live and released.** Before this file was added, `main` and `claude/quirky-volta-bse4yz` were both at `8c4c0cd`. Nothing was half done.
- The release run passed for Android, Windows, Mac and Linux. The downloads match their checksums, and the Android app has the same signing key as before.
- 98 of 98 tests pass, with a database.
- On the live site, database, Google sign-in, Gemini and push are on. **Email sign-in is off**: two settings are missing.

Not tried yet:

- The connector with Claude itself. It was tested with the official MCP client library, versions 1 and 2.
- Real Gemini answers in Ask Pinboard. Its tests use made-up answers.
- A real phone: swiping, camera, voice, fingerprint and the Home Screen widget. Only an emulator was used.
- Google Calendar, Tasks and Gmail with a real Google account.

## Files it's working on

The connector:

| File | What it does |
| :-- | :-- |
| `server/functions/mcp.ts` | The `/mcp` address and its tools: 12 that read, 14 that write |
| `server/functions/oauth.ts` | How Claude asks for access: registration, code, tokens |
| `server/lib/grants.ts` | Who may connect, and the tokens |
| `server/lib/reading.ts`, `writing.ts` | What the tools look up and change |
| `server/lib/save.ts` | The one way changes are saved, for devices and for Claude |
| `shared/markdown.ts` | Notes to Markdown and back |
| `src/app/Connected.tsx` | The page that asks for a yes, and Settings, Connected apps |
| `tests/mcp.test.ts` | Who gets in, what can be read, what can be changed |
| `scripts/vercel.mjs`, `vite.config.ts` | Send `/mcp` and `/.well-known/oauth-*` to the server |

From 4.1, just before it:

| File | What it does |
| :-- | :-- |
| `src/app/Pager.tsx` | The phone screens: `change` for a tap, `dock` for a swipe, `settle` for coming to rest |
| `src/app/ui.tsx` (`Seg`) | The switch with the gliding pill |
| `src/app/Ask.tsx`, `server/functions/ask.ts`, `src/lib/askmoney.ts` | Ask Pinboard |
| `src/app/Goals.tsx`, `Time.tsx`, `Progress.tsx`, `Talk.tsx`, `Inbox.tsx` | Goals, time, how it's going, comments, Inbox and People |
| `server/lib/share.ts`, `server/functions/share.ts` | Shared lists, comments, invitations by email address |
| `server/lib/mail.ts`, `server/functions/control.ts` | Emails, and "Send a test" in the Control centre |

## What changed

- **4.0:** the new look on every screen, your own picture, Urdu written in English letters, the desktop "Drop it here", undo for settling up and for a kept sum.
- **4.1:** tapping Today, Lists or Schedule switches in place. The bars hold still while swiping. Ask Pinboard, goals, time, comments, Inbox, invitations by address, how it's going, larger text.
- **4.2:** the connector. The person chooses whether Claude may write, and whether it sees Money. It can't delete for good and never reads locked notes.

## What failed, and what fixed it

| What happened | Why, and the fix |
| :-- | :-- |
| The Android emulator died on every run of the new look | A `mask-image` fade on the scrolling lists. It is painted with `.tab::after` now. Never put a mask back there |
| The pager rested on the wrong screen | A swipe that was still moving when a note opened. `settle` in `Pager.tsx` now always ends on one screen |
| Tapping a tab slid the whole page | Taps used the swipe's scrolling. They switch in place now |
| Scripted requests to the live site sometimes got a 403 | Vercel's bot check. It did not stop any of 10 requests to `/mcp`. If Claude can't connect, look at Vercel, Firewall first |
| A first push of the connector to `main` was refused | It needed a clear yes first. Ask before pushing to `main` |
| The live check "petrol yesterday" failed on 1 January | The app was right: yesterday was in December |
| `ERR_FILE_NOT_FOUND` in the browser console while developing | React's development mode mounts twice. It has only been seen in development |

## What comes next

For the owner:

1. **Try the connector.** In Claude: Settings, Connectors, Add custom connector, paste the address, Connect. Ask "What's due this week in Pinboard?", then "Put milk on my Groceries list". If it was connected while it only read, disconnect and connect again.
2. **Turn on email sign-in.** Make a Gmail app password, add `SMTP_USER` and `SMTP_PASS` in Vercel, and redeploy. Then Settings, Control centre, Send a test. Never put the password in a chat or in this repository.
3. **Try 4.2.0 on a real phone,** and ask Pinboard a real question.
4. Optional: Google Calendar, Tasks and Gmail need `GOOGLE_CLIENT_SECRET`. See `INSTRUCTIONS.md`.
5. Optional: remove the old Netlify and Supabase projects, after checking nothing in them is still needed.

For the next session:

1. Fix whatever those tries turn up.
2. Ideas not started: Claude deleting reminders, writing comments, and moving goals or the clock. All were left out on purpose, so ask first.
3. On Khata, + adds a person. The design opens "Add to Khata" instead. The owner has not decided.

## How to carry on

```bash
npm ci
```

```bash
npm run dev
```

```bash
MONGODB_URI=mongodb://127.0.0.1:27017 npm test
```

Without `MONGODB_URI`, the server tests are skipped, so a pass says less. Node 24 is needed.

To release:

1. Raise the version in `package.json` and `CONTEXT.md`, and add to `docs/release-notes.md`.
2. Push to the working branch. That builds and tries all four apps, and publishes nothing.
3. With a yes from the owner, push to `main`. That puts the website live.
4. Actions, Release, Run workflow on `main`. It publishes only if every app passes.

Keep to these:

- Commits are by the owner alone. No Claude as author or co-author.
- This repository is public. No secrets, passwords or personal details in it.
- Never change the app id `app.netlify.pinboardai`, or phones install a second app.
- Installed apps talk to the live server, so a change to an `/api` reply must still work with older versions.
- Do not connect the Stash app.

The browser checks used in the last session were kept outside the repository and are gone with it. The tests in `tests/` and the two `scripts/smoke-*` files remain.
