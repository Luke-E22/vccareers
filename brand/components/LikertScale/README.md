# LikertScale
One quiz statement with a five-point scale from `Not for me` to `Sounds great`, used for the interest and work-style blocks of the 40-question quiz.

**Use it for** every statement-style question. Multiple-choice questions (education, pay, setting) use QuizOption instead. Both sit under the same progress bar and meta line.

**The consumer provides** the statement (an activity phrased as something you'd do: `Figure out why a machine stopped working`, under 70 characters), the selected value 1 to 5, and handlers. The scale is a `radiogroup` labelled by the statement; number keys 1 to 5 select; selecting advances after 250ms.

**States**: rest, hover (`line-strong` border), selected (`brand-tint` fill, sticker lift, number in `brand-deep`), focus (two-ring focus). Under 480px the word labels hide and the end labels under the scale carry the meaning.

**Do**: keep the same five labels on every question; show the block name (`Interests`, `Work style`) in the meta line; let the user go back one question.

**Don't**: use agree/disagree wording (students read it as a test); randomize the scale direction; show more than one statement per screen.
