# ReminderRow

One reminder in a list: a round checkbox, the title, then when and where it came from.

- Title in `headline`. Second line in `subhead`, `ink-muted`.
- **Due today**: the row takes `pin-soft` and the time is `pin-strong`.
- **Overdue**: the word "Overdue" with an alert icon in `danger`. Never color alone.
- **Repeats** show the repeat icon and plain words ("Every year", "Weekdays").
- **Source** shows where it was captured: From WhatsApp, From voice, Dates (Keepsake), or nothing for typed.
- Done: the circle fills `success` with a check, the title strikes through in `ink-muted`, and the row slides to Done after 2 seconds so a mis-tap can be undone.
- Rows group inside `surface-raised` with `line` dividers and `radius-md` corners.
