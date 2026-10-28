# CareerCard
The explorer's unit: one career as a link card with its industry, name, one-line summary, two stats and up to three Tags.

**Use it for** career grids (explorer, home, related careers, quiz results). The whole card is one anchor to the career page.

**The consumer provides** `eyebrow` (industry), `title` (career name, `h3` inside the grid's heading order), `summary` (one sentence, under 120 characters, local when possible), two stats as `{value, label}` (Median pay plus Training time by default), and up to three Tags. Optional: a `Top match` highlight Tag in quiz results, and a `Why this fits` list.

**States**: rest (`surface-raised`, `line` border at `border-bold`), hover and focus (the sticker lift: `line-strong` border, `shadow-pop`, 2px translate). No pressed state.

**Do**: keep stats to numbers a 17-year-old understands (`$124k`, `2 yrs`); write summaries that name a local employer or school; let the grid be 3-up, 2-up, 1-up.

**Don't**: add images to cards in v1; put buttons inside the card (one link, the card); exceed four Tags; use the lift on more than the hovered card.
