# NewsCard
An employer's news post as a link card: who posted and when, a title, a two-line excerpt, a type Tag and one link.

**Use it for** the News feed, an employer's profile, and the three latest posts on the home page.

**The consumer provides** `employer` (name, initials or logo), `date` (short month and day; add the year when older than 11 months), `title` (under 80 characters), `excerpt` (under 160 characters, plain text), `type` (`opening` → `vcc-tag--accent` Opening, `update` → `vcc-tag--brand` Update, `event` → `vcc-tag--success` Event), and the link label (`Read more`, `Apply`, `Register`).

**Do**: show posts newest first; show an employer's tier cadence nowhere on the card (that is their business); let events carry the event date in the title or excerpt.

**Don't**: show posts from lapsed memberships; allow HTML in excerpts; use more than one Tag per card.
