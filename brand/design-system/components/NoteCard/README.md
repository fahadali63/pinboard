# NoteCard

A note on the board: typed, checklist, scanned or handwritten, in one of six note colors.

- Corners `radius-lg` (20px), matching the logo's cards. Padding `space-4`. Gap between cards on the board `space-5`. Resting shadow `shadow-card`; while dragging, `shadow-lifted`.
- Title in `title-3` (rounded family). Body in `subhead`. Metadata row in `footnote`, `ink-muted`, pinned to the bottom.
- **Note colors** carry meaning by habit, not by rule: butter for quick notes, sage for lists, sky for work, blush for people and dates, lilac for ideas, sand for scans. The person picks; the app only suggests.
- **Pinned** notes show the brass pin dot on the top edge (`pb-pinned`), cut out of the board with a 3px `paper` ring, the same way the logo's pin is cut out of its cards.
- **Math**: when a line ends in `=`, Pinboard solves it like Apple Notes. Results sit in a `pb-math` pill set in `math-result`, the answer in `pin-strong`.
- **Scans** show a tilted page thumbnail and the page count. **Handwriting** renders the ink strokes; the highlighter sits under the ink.
- Never put more than one pin, one tag and one time on a card's metadata row. The card is a preview, not the note.
