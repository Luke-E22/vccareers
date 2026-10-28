# Button
The one action control: primary for the main path, accent for the single loud call on a page, secondary and ghost for everything else.

**Use it for** navigation to the next step (`Take the quiz`, `Explore careers`), form submits, and card actions. For an inline reference inside a sentence use a `link`, not a Button.

**Variants**
- `vcc-btn--primary`: `brand` fill, `on-brand` text. One per view region.
- `vcc-btn--accent`: `accent` fill, `on-accent` text. One per page, reserved for the quiz CTA or the hero's main action.
- `vcc-btn--secondary`: transparent, `border-bold` in `line-strong`, `ink` text. Pairs beside a primary.
- `vcc-btn--ghost`: no border, `brand-deep` text. For `View all` links and `Back`.
- `vcc-btn--on-ink`: outline in `ink-on-dark`, for `surface-ink` bands (add `vcc-on-ink` on the band so focus rings switch to `focus-on-dark`).
- Sizes: default 48px, `vcc-btn--sm` 36px, `vcc-btn--lg` 56px (heroes only).

**The consumer provides** the label (sentence case, 1 to 4 words, a verb first), an optional 20px Lucide icon after the label, `type` or `href`, and `disabled` or `aria-disabled` when loading.

**Do**: keep labels specific (`Save this career`, not `Submit`). Put the primary action on the right in a pair. Keep a 44px minimum target.

**Don't**: stack more than two buttons in a row on mobile; use white text on accent; use the accent variant twice on a page; change size on hover.
