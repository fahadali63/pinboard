<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/pinboard-lockup-horizontal-reversed.svg">
    <img src="public/brand/pinboard-lockup-horizontal.svg" alt="Pinboard" width="320">
  </picture>
</p>

<p align="center"><b>Everything you keep, held by one pin.</b><br><a href="https://pinboardai.netlify.app">pinboardai.netlify.app</a></p>

<p align="center">
  Notes, scans, handwriting, attachments and every kind of reminder in one installable app.<br>
  Add things by typing or talking in plain language, and find them by meaning.
</p>

<p align="center">
  <a href="https://github.com/fahadali63/pinboard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/fahadali63/pinboard/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="PWA" src="https://img.shields.io/badge/app-installable%20PWA-191716">
  <img alt="Node 24" src="https://img.shields.io/badge/node-24-191716">
</p>

<p align="center"><img src="docs/iphone-mockup.png" alt="Pinboard on iPhone: the Board in light, Today reminders in dark, a note with math in pure black, and Capture" width="960"></p>

---

## What it does

| | |
| --- | --- |
| **Board** | Typed, checklist, scanned and handwritten notes as cards in six paper colours. Pin what matters, filter by checklists, scans or handwriting, search everything, including the text inside scans, recordings and handwriting. |
| **Math in notes** | End a line with `=` and Pinboard solves it: `12 x 450 =` shows **5,400**. Name values (`rent = 1,200`) and use them on later lines. Tab keeps the answer. |
| **Handwriting** | Pressure-sensitive pen, marker, highlighter and eraser on plain, lined, grid or dotted paper. Palm rejection for Apple Pencil and stylus. Convert handwriting to text. |
| **Scanning** | Multi-page document scanning with auto-detected edges, corner adjustment and four filters. Saved as a PDF with searchable text. |
| **Attachments** | Photos, PDFs and files by drag, drop or paste. Voice recordings with transcripts. |
| **Reminders** | Today, Scheduled, Flagged, Done and your own lists. Times, repeats (daily to yearly, weekdays, chosen days, every N), early alerts, priority, subtasks, links and attached notes. Notifications with Done and Snooze. |
| **Dates** | Birthdays, anniversaries and special days for anyone you celebrate, with countdowns, ages, gift ideas and message templates. |
| **Capture** | Type or say "remind me to bring onions tomorrow". Pinboard shows what it understood as a card you can edit, and saves only when you tap Save. |
| **Smart search** | Search by meaning across notes, reminders and dates: "dentist" finds "teeth cleaning on Friday". Capture also shows similar items you already have. |
| **Calendars** | A private calendar link puts reminders and Dates into Google Calendar, Apple Calendar or Outlook. Connect your own calendars to see today's events next to your reminders. |
| **No account needed** | Skip sign-in and Pinboard keeps everything in your browser. Sign in later and it is backed up automatically. |
| **Themes** | Light, dark, and pure black (AMOLED) for OLED screens. Follows your device or set it yourself. |
| **Private by design** | Every row belongs to its owner, locked notes are encrypted on your device, and server keys never reach the browser. See [SECURITY.md](SECURITY.md). |

## How it's built

```mermaid
flowchart LR
  subgraph Device
    A[Pinboard PWA<br/>React + TipTap]
  end
  subgraph Netlify
    F1[/api/assist/]
    F2[/api/vision/]
    F3[/api/search/]
    F4[dispatch<br/>every minute]
  end
  S[(Supabase<br/>Postgres · Auth · Storage · Realtime)]
  G[Gemini]
  A <-->|RLS, realtime| S
  A --> F1 & F2 & F3
  F1 & F2 & F3 --> G
  F1 & F3 & F4 --> S
  F4 -->|Web Push| A
```

| Folder | |
| --- | --- |
| `src/` | The app: Board, editor, scanner, drawing pad, reminders, Dates, Capture, settings |
| `shared/` | Code used by both the app and the server: repeats, time zones, documents, Dates |
| `netlify/` | Server functions: plain-language assistant, vision, smart search, reminder sender |
| `supabase/schema.sql` | Tables, row level security, storage bucket, realtime, quotas, search vectors |
| `public/brand/` | Logo files from the Pinboard brand kit |
| `tests/` | `npm test` |
| `mockup/iphone.html` | Dev-only iPhone mockup of the live app (`npm run dev`, then open `/mockup/iphone.html`) |

## Run it

```bash
npm install
cp .env.example .env        # then fill in the values, see SETUP.md
npm run dev:full            # app + server functions on http://localhost:8888 (needs netlify-cli)
npm run dev                 # app only on http://localhost:5173
npm test && npm run typecheck
```

Connecting Supabase, Google sign-in, Gemini and push notifications takes about 15 minutes, step by step in **[SETUP.md](SETUP.md)**.

## Brand

<img src="docs/design-components.png" alt="Pinboard note cards, reminder rows and the Capture bar in light and dark themes" width="760">

<img src="docs/design-logo.png" alt="Pinboard mark, wordmark and app icons" width="560">

Fog `#E0E2DB`, brass `#E6AF2E` and ink `#191716`, used 60 / 30 / 10. Brass marks the one thing that matters on each screen. Type is SF Pro Rounded for titles and SF Pro or Inter for text. The full token set is in [`docs/tokens.json`](docs/tokens.json). The wordmark is set in Nevo; the logo files are outlined, so the app never ships the font.

## Licence

Private project. All rights reserved. Inter is used under the SIL Open Font License.
