Read SPEC.md before any work. Build it phase by phase (section 14), in order; a phase is not done until its acceptance criteria pass.
Brand rules: /brand/README.md and /brand/patterns.md. Tokens: /brand/tokens.json. Use tokens by name, never raw hex.
Never invent statistics, employer facts, prices or program names. A number carries a source and an as-of date or is null. Anything unverified gets [CONFIRM: question] in code comments and in PROGRESS.md.
Paid placement is always labeled "Featured employer", fit-gated, one per result set. Never rank a paying employer as a match. See SPEC.md section 9.
Keep PROGRESS.md current: done, next, open [CONFIRM] items.
Run `npm run check` (typecheck, lint, tests, build) before declaring a phase done.

## Environment notes (this Mac)

- Node 22 lives at `~/.local/node/bin`; prefix shell commands with `export PATH="$HOME/.local/node/bin:$PATH"` if `npm` is missing.
- `/usr/bin/git` is blocked by the unaccepted Xcode license. Use `/Applications/GitHub Desktop.app/Contents/Resources/app/git/bin/git`. python3 is blocked the same way; script with node.
- No Docker, Postgres or Supabase CLI. Migrations are verified against PGlite (`npm run db:test`), with a bootstrap that stubs Supabase's `auth` schema and roles.
- Without Supabase env vars, `lib/data` reads the seed JSON in `data/` so every page renders locally and on a Vercel preview.
