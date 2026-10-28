# QuizOption
A large selectable tile for one quiz answer, with a letter key, a label and an optional hint; shown in sets of three to five under a progress bar.

**Use it for** every quiz question. Selecting one advances the quiz after 250ms; the set is a `radiogroup` and each tile is `role="radio"` with `aria-checked`. Letter keys A to E are also keyboard shortcuts.

**The consumer provides** the question (rendered by the page in `h2`), the options as `{key, label, hint}` (label under 60 characters, hint under 50), the selected key, the progress (`current`, `total`) for the `.vcc-progress` bar, and an estimated time left.

**States**: rest, hover (`line-strong` border), selected (`brand-tint` fill, sticker lift, the key fills `brand`), focus (the two-ring focus).

**Do**: keep options parallel in form (all start with a verb or all with a noun); make hints the concrete job families (`Trades, manufacturing, field work`); let the user go back.

**Don't**: add icons or images to tiles (text does the work); show more than five; require an email before results; animate anything but the 150ms border and the 250ms progress.
