# ResourceRow
A single resource as a horizontal link row: an icon tile, a title, provider and type on one line, and exactly one action.

**Use it for** the resource library, the resources section of a career page, and search results for resources.

**The consumer provides** `icon` (a 24px Lucide icon that matches the type: graduation-cap for financial aid, briefcase for job centers, book-open for downloads, calendar for events, users for mentoring), the tile variant (`default` brand-tint, `vcc-resource__icon--accent`, `vcc-resource__icon--highlight`; rotate by type, not by importance), `title` (under 70 characters), `provider · type` meta, and the action verb with its icon (Apply, Visit, Download, Register, with arrow-up-right for external links and the download icon for files).

**States**: rest (`line` at `border-thin`), hover (`line-strong` border), focus (two-ring focus on the whole row).

**Do**: group rows under `h3` headings by type; open external links in the same tab unless they are PDFs; show the city in meta when a resource is in-person.

**Don't**: add descriptions longer than the meta line (link to a detail page instead); put two actions on a row; use the accent tile to mean "featured".
