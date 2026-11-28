# CaptureBar

The plain-language input. Type or talk ("remind me to bring onions tomorrow"), and Pinboard turns it into a note or reminder.

- A `radius-full` pill on `surface-raised` with `shadow-lifted`, floating above the tab bar. Input text in `callout`.
- Right side: a voice button, then the brass send button (`pb-icon-btn pb-on`).
- After parsing, a **preview card** in `pin-soft` shows what Pinboard understood as editable fields: the type (Reminder, Note, Checklist item), the title, the time, the list. One tap saves; Edit opens the fields.
- Never save silently from the bar. The preview is the confirmation, and it is how the person learns what Pinboard can understand.
- Placeholder copy rotates through real examples: "Add anything", "Remind me to call Ali at 5", "Add milk to groceries".
