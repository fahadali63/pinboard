# Keepsake

Notes, scans, handwriting, reminders and special days in one installable web app, with a
plain-language assistant you can use in the app or over WhatsApp.

## What it does

**Notes** (Apple Notes / Samsung Notes / Google Keep)
- Rich text: title / heading / body / monostyled, bold, italic, underline, strike, highlight, quotes, dividers
- Checklists, bulleted and numbered lists, tables
- Math Notes: `12 × 4 =` shows the answer; `rent = 1,200` defines variables for later lines; `20% of 150 =`; Tab commits the result
- Handwriting and sketches: pressure-sensitive pen, marker, highlighter, eraser, undo/redo, plain/lined/grid/dotted paper, palm rejection; convert handwriting to text
- Document scanner: multi-page, corner adjust with auto-detect, Original / Enhanced / Grayscale / Black & white, saved as PDF with searchable text
- Attachments: photos, files, PDFs, drag and drop or paste; "Grab text" from any image
- Voice recordings with transcripts
- Folders, #tags, pin, colours, gallery or list view, archive, Recently Deleted
- Locked notes encrypted on-device with a notes password
- Search across titles, text, scans, transcripts and handwriting
- Export to Markdown, print or save as PDF

**Reminders** (Apple Reminders / Keep)
- Today, Scheduled, All, Flagged, Completed and your own coloured lists
- Date or date-and-time, repeat (hourly … yearly, weekdays, chosen weekdays, every N, end date), early alerts
- Priority, flags, subtasks, URLs, linked notes
- Push notifications with Done and Snooze buttons, plus WhatsApp alerts

**Special days** (Keepsake v1, carried over)
- Birthdays, anniversaries, milestones with countdowns, ages and years together
- The v1 catalogue of special days (Valentine week, Women's Day…), per-day toggles, relationship setting
- Alert presets (Standard, Gentle, Never miss), gift ideas, message templates, calendar (.ics) export
- One-tap import of v1 data from the browser or a backup file

**Assistant**
- In-app Capture (⌘K / Ctrl K): type or speak "remind me to bring onions tomorrow", "add milk to my shopping list", "what's on today?"
- WhatsApp: the same requests by text or voice note; photos and PDFs become scanned notes

## Stack

React + TipTap (Vite) PWA · Supabase (Postgres, Auth with Google, Storage, Realtime) ·
Netlify Functions (assistant, vision, WhatsApp webhook, scheduled reminder sender) · Google Gemini · Meta WhatsApp Cloud API · Web Push

```
src/          app (components, store, scanner, math, crypto)
shared/       code used by app and server (dates, repeats, documents, special days)
netlify/      functions + server helpers
supabase/     schema.sql
```

See [SETUP.md](SETUP.md) to connect the services.
