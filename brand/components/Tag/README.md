# Tag
Small pill for a filter, a status or a category: filters are pressable buttons, the rest are read-only labels.

**Use it for** filter chips on the explorer (`vcc-tag--filter` with `aria-pressed`), status (`vcc-tag--success` In demand, `vcc-tag--accent` New or Paid training, `vcc-tag--highlight` Top match), categories (`vcc-tag--brand` industry), and quiet facts (`vcc-tag--muted` for education level and duration).

**The consumer provides** the text (1 to 3 words, sentence case), an optional 16px Lucide icon before it, and for filters the pressed state plus a `role="group"` with an `aria-label` around the set.

**Do**: give every status Tag a word; keep one highlight Tag per card; wrap chip rows with `space-2` gaps.

**Don't**: use Tags as buttons for navigation (that is a ghost Button); put more than four Tags on a CareerCard; use `accent` as the text color (the accent variant uses `accent-deep`).
