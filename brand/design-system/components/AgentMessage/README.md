# AgentMessage

How Pinboard replies, in WhatsApp and inside the app. The agent confirms what it did in one line, names the item in bold, and offers one quick change.

- Pattern: **Done / Saved** + what + when, then one optional follow-up ("Reply \"6pm\" to change the time.").
- Never ask a question before acting when the request is clear. Ask only when it truly cannot guess (no date and no default, two lists with the same name).
- No emoji, no exclamation marks, no "Sure!" or "Great question".
- In WhatsApp, bold uses *asterisks*. The in-app preview shows it with `pb-msg-agent b`.
- Times are always absolute ("tomorrow at 9:00 AM", "Dec 4"), never "in 14 hours".
