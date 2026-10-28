# EmployerCard
A directory listing as a link card: logo or initials, name, city and industry, a status badge, a summary, the career types it hires for, and one action line.

**Use it for** the directory grid, the employers block under quiz results, and the industry pages. One card per employer; the whole card is a link to the employer profile.

**Variants**
- Member (default): `vcc-tag--brand` `Member` badge, logo, summary, hiring tags, `View profile`.
- `vcc-employer--featured`: `highlight-tint` fill, `line-strong` border, `vcc-tag--highlight` badge reading exactly `Featured employer`. This is paid placement and the label is never shortened, hidden or restyled; it sits first in the set it appears in and never more than one per set.
- `vcc-employer--basic`: an unclaimed listing from the employer sweep. Dashed border, initials instead of a logo, no hiring tags, foot reads `Work here? Claim this listing` and links to Join.

**The consumer provides** `name`, `city`, `industry`, `summary` (under 160 characters, factual), `logoUrl` or initials, `status` (`featured` | `member` | `basic`), up to four `hiringFor` career type names, and the href.

**Do**: keep summaries factual (what they do, where, what they hire); let the featured card carry the same information as a member card plus the label; show basic listings so the directory is complete from day one.

**Don't**: add ratings, "sponsored" styling other than the label, or more than one featured card in a set; hide the basic listings behind a filter by default; put a Button inside the card.
