# Pinboard

Pinboard is one place for everything you need to keep: typed, handwritten and scanned notes, attachments, checklists with quick math, and every kind of reminder, from "bring onions tomorrow" to a birthday every December. You can add things by typing, talking, or sending a WhatsApp message in plain language. It follows Keepsake, which handled important dates; in Pinboard, Keepsake lives on as **Dates**.

The brand idea is one line: **everything you keep, held by one pin.**

## The logo

The mark is two notes held together by one brass pin. The pin is cut out of the cards with a clear gap, the same way a real pin sits on top of paper. The wordmark is set in **Nevo**, with the dot of the "i" replaced by a brass pin, so the name carries the mark inside it.

| File | Use |
| --- | --- |
| `pinboard-lockup-horizontal.svg` | Default. Website header, docs, decks, email signature. |
| `pinboard-lockup-stacked.svg` | Square spaces: splash screen, social avatar banners, merch. |
| `pinboard-mark.svg` | The symbol alone, once the name is already on screen. |
| `pinboard-mark-small.svg` | Below 32px. Wider gaps and a bigger pin so it survives at 16px. |
| `pinboard-wordmark.svg` | Where the symbol is already present (app header next to the icon). |
| `*-reversed.svg` | On `ink` or photos. Cards go fog `#E0E2DB`, the pin stays brass. |
| `pinboard-mark-black.svg`, `-white.svg` | One-color printing, embossing, stamps. |

**Clear space:** keep at least one pin diameter of empty space on every side.
**Minimum size:** horizontal lockup 96px wide on screen, 25mm in print. Mark 16px using the small cut.
**Colors:** the cards are always `ink` (or fog when reversed). The pin is always brass `#E6AF2E`. Nothing else.

Do not: recolor the cards brass, add a shadow or gradient, rotate the mark further, set the name in another font, or put the light lockup on a busy photo.

**Wordmark font:** Nevo is free for personal use only. Buy the commercial license before launch. The logo files are already converted to vector shapes, so the app never ships the font file.

## App icon

The primary icon is the mark in fog and brass on warm black (`pinboard-app-icon.svg`). It stands out on a home screen full of white icons and carries over Keepsake's dark look. The light version (`pinboard-app-icon-light.svg`) is for marketing on dark backgrounds and the Android themed-icon fallback. Submit `app-icon-1024.png` (square, no rounded corners) to the App Store; iOS applies its own mask. The favicon uses the small cut at 80% fill.

## Color

Pinboard is a three-color brand from the "Brass" palette: **fog** `#E0E2DB`, **brass** `#E6AF2E`, **ink** `#191716`. In the app that becomes a 60 / 30 / 10 split: fog and paper surfaces, ink text and icons, brass for the one thing that matters on each screen.

- `paper` is the app background, `surface-raised` holds cards and sheets, `surface-sunken` (the brand fog) holds inputs and wells.
- `pin` (brass) is a **fill**: the primary button, the capture button, selected states, the logo pin. In light theme it is too light for lines and text (1.7:1 on paper), so links, active glyphs and due times use `pin-strong`. Small brass shapes, like the pinned dot on a note, always sit on a 3px `paper` ring, the same cut-out the logo uses. Content on brass is always `on-pin` ink, never white.
- `pin-soft` tints today's reminders and the capture preview.
- `focus` is blue on purpose, so a focus ring never reads as brass or an error.
- `warning` and `danger` are close in lightness. Always pair them with a word ("Due soon", "Overdue") or an icon.
- Six **note colors** (butter, sage, sky, blush, lilac, sand) are pale enough that `ink` and `ink-muted` pass 4.5:1 on all of them, in both themes.

Dark theme uses the brand ink `#191716` as the background, so the app at night looks like the app icon.

## Type

| Role | Family | Why |
| --- | --- | --- |
| Display (titles) | SF Pro Rounded via `ui-rounded` | Rounded like the Nevo wordmark, native on Apple devices. |
| Text | SF Pro on Apple, Inter elsewhere | Built for reading on screens. Inter files are included as the fallback. |
| Math | SF Mono / system monospace | Numbers line up in calculations. |

The scale follows Apple's text styles: 34 large title, 28 / 22 / 20 titles, 17 body and headline, 16 callout, 15 subhead, 13 footnote, 12 caption. Note text never goes below 17px. Use the type classes (`.large-title`, `.body`...) rather than raw sizes. Nevo is for the logo only, never UI text.

## Space, shape, depth

- 4px grid: `space-1` (4) to `space-12` (48). Phone side margins `space-4`; gap between note cards `space-5`.
- Radii follow the logo: note cards `radius-lg` (20px, the logo card corner), buttons and groups `radius-md`, chips and the capture bar `radius-full`, sheets `radius-xl`.
- Depth is soft and rare: `shadow-card` for notes on the board, `shadow-lifted` for a dragged card and the floating capture bar, `shadow-sheet` for sheets. No borders and shadows on the same element.

## Motion

Calm and quick. `duration-fast` (120ms) for presses and ticks, `duration-base` (220ms) for sheets and card moves, `duration-slow` (360ms) only for the scanner's edge snap. One signature moment: when something is saved, a small brass pin drops onto it with `ease-pin` (one overshoot). Use it only for saves, never as decoration. Respect Reduce Motion: replace movement with a fade.

## Icons

On iOS use SF Symbols, regular weight, matched to the text size beside them. On web and Android use a 24px stroke set with 1.75px strokes, rounded caps and joins, drawn in `currentColor` (the previews show the shapes: board, bell, calendar, mic, scan, pen, clip, repeat). Icons are `ink` by default, `pin-strong` when active. Never fill an icon brass in light theme.

## Voice

Pinboard talks like a sharp assistant who respects your time: short, plain, specific.

- Confirm with what happened and when: "Done. **Bring onions**, tomorrow at 9:00 AM."
- Use absolute times ("Dec 4", "tomorrow at 9:00 AM"), never "in 14 hours".
- Offer one useful next step, at most: "Reply \"6pm\" to change the time."
- No emoji, no exclamation marks, no "Oops!", no "Awesome!".
- Errors say what happened and what to do: "Couldn't read the date. When should I remind you?"
- Empty states invite one action: "Nothing pinned yet. Type, talk or scan to add your first note."

| Instead of | Write |
| --- | --- |
| "Your reminder has been successfully created!" | "Done. Pay electricity bill, Friday at 10:00 AM." |
| "Oops! Something went wrong." | "Couldn't save the scan. Try again, or save it as a photo." |
| "Are you sure you want to delete this note?" | "Delete \"Rent agreement\"? You can restore it for 30 days." |

## Names in the product

**Board** (home, all notes), **Reminders**, **Dates** (birthdays and anniversaries, formerly Keepsake), **Capture** (the plus button: type, talk, scan, draw), **Scans**, **Pinned**. Call the WhatsApp agent "Pinboard on WhatsApp", not a bot.
