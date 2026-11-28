# Button

Buttons start an action, and the label says which one: a verb first, sentence case, two words when possible ("Save note", "Add reminder").

- **Primary** (`pb-btn-primary`): a brass `pin` fill with `on-pin` ink text. One per screen, for the action the screen exists for. Never white text on brass.
- **Secondary** (`pb-btn-secondary`): `surface-raised` with a `line-strong` border.
- **Quiet** (`pb-btn-quiet`): text only, for Cancel, Edit, Skip.
- **Destructive** (`pb-btn-danger`): `danger` text with a trash icon and a confirming label ("Delete note", never just "Delete"). Destructive actions also ask once in a sheet.
- Heights: 44px default (the minimum touch target), 32px small for inline actions inside cards. Icon buttons are 44px circles.
- Press feedback: scale to 0.97 over `duration-fast`. Focus: 2px `focus` ring, 2px offset.

Consumer provides: the label, the icon (SF Symbols on iOS, the 24px stroke set on web) and the handler.
