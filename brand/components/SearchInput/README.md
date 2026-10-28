# SearchInput
The explorer search bar (56px, icon, placeholder that teaches, inline Button) and the standard form field with label, help and error.

**Use it for** searching careers and resources (`.vcc-search`) and for every text, email and select field in forms (`.vcc-field`).

**The consumer provides** for search: a placeholder that lists example queries and the count (`Search 120 careers, like nurse, welder, or UX designer`), an `aria-label`, and the submit handler. For a field: a visible label, the input, optional help text, and on error a message in `danger` with the icon, linked by `aria-describedby`, plus `aria-invalid`.

**States**: rest (`line` at `border-bold`, `shadow-sm`), focus (`line-strong` border and the two-ring focus on fields), invalid (`danger` border and message), disabled (45% opacity).

**Do**: search as you type after 300ms with a results count; keep labels above fields; use `type="search"`, `type="email"`, `inputmode="numeric"` where they apply.

**Don't**: use placeholder text as the only label; use red alone for errors; shrink the search bar below 48px tall.
