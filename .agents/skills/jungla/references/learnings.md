# The Jungla's learnings (live skill)

One dated entry per learning, newest at the end: what turned out false, the trap that cost time, the question you could not route. Confirmed twice -> move it into the file it belongs to and mark it `promoted`. Never rewrite an owner decision here; propose it via `bot:Aurora`.

Format: `## AAAA-MM-DD · <title>` then what happened, the evidence, and what to do next time.

## 2026-12-14 · Initial UPEX Obi Wan (OB) setup facts

- **QA Assignee custom field on `upexguild1.atlassian.net` (`OB`)**: `.agents/jira-fields.json` maps `qa_assignee` to `customfield_10054` (whereas `customfield_10117` is `STEPS`). `scripts/bridge.sh announce ... auto` resolves `.qa_assignee.id` from `.agents/jira-fields.json` dynamically so it never breaks across Jira instances.
- **Branch policy**: `staging` is the active default and Vercel deployment branch (`obiwan.upexgalaxy.com`). `main` is obsolete and read-only; never target PRs or pushes to `main`.
- **Database**: UPEX Obi Wan runs on Neon PostgreSQL (`DATABASE_URL` in `.env`) with Drizzle ORM (`db/schema.ts`, `db/migrations/`), not Supabase (`JUNGLA_SUPABASE_REF` is intentionally empty in `jungla.conf`).
- **Execution model**: El Jungla de UPEX Obi Wan and its delegated workers run on OpenCode free/cheap agents in isolated worktrees off `origin/staging` to conserve frontier tokens.
- **Fresh worktrees**: a fresh worktree lacks `.claude/skills` (gitignored) and `.env`; provision it with `.env`, `bun install`, and `bun run agents:compat` before launching a worker.

## 2026-12-15 · UPEX Obi Wan DB client, availability stamp, and PR review reality

- **DB client**: the UPEX Obi Wan database is Neon over HTTP with `@neondatabase/serverless` (`neon()` in
  `db/index.ts`), not the `postgres` package. A read-only audit runs as
  `bun -e 'import { neon } from "@neondatabase/serverless"; const sql = neon(process.env.DATABASE_URL!)'`
  and `select 1` plus `information_schema.tables` is the Phase 0 step 5 connectivity check.
- **Availability stamp**: macOS `date +%FT%T%:z` emits a malformed value (`2026-12-15T06:01:44:z`).
  Write `availability` with `date -u +%FT%TZ`.
- **PR review is not the real gate here**: `git_strategy.policy` asks `require_pr_reviews: 1`, but on
  2026-12-15 `gh pr merge --squash --auto` merged PR #6 with no review once checks were green. So the
  policy text and the host behaviour disagree: read the PR back (`gh pr view <n> --json state`) instead
  of trusting either, and never assume a merged PR still carries a commit you pushed after it.

## 2026-12-16 · A red `edd/evidence` is a stop, not noise

- The EDD judge had been crashing before judging (`Cannot find package`), so `edd/evidence` was red on every PR, and
  PRs still merged: the host requires no check. The 2026-12-15 note "merged with no review once checks were green"
  was wrong about "green".
- Before any merge run `bun run git:policy verify --merge staging` and obey exit 1. Never `gh pr merge --auto` here
  while nothing on the host requires a check.
- The judge installs with `--production`: whatever `scripts/edd.ts` imports belongs in `dependencies`.

## 2026-12-16 · After a merge, read the Vercel deployment: PRs get no build check

- PRs here get no Vercel preview, so the first build of a change is the production one. After every merge read the
  deployment status of the merge SHA.
- A production build failed while a `vercel deploy --force` preview of the same commit passed: the restored build
  cache plus a very old `postcss` at the lockfile root. The preview without cache separates cache faults from code
  faults without touching production.
- `acli` can print "unknown error" on a Jira transition that did apply: read the status back.
- A Backlog story reaches `Ready For Dev` only through `Shift-Left QA`.

## 2026-12-19 · Cloud worker for dependency bumps, a gate that blocks on the base commit, and clone stories

- `cloud-worker.sh --ticket <KEY> --brief-file <f>` also works with a made-up key for chores (it printed a cloud session link within seconds and the PR showed up about three minutes later). It returns at once, so find the PR with `gh pr list`.
- `bun run git:policy verify --merge staging` can exit 1 on "edd/evidence never ran" for the base commit of staging even when the PR itself is green. A docs-only merge on staging can leave staging without that status. Do not bypass: ask the owner through `bot:Aurora`, who can approve an admin merge (done for PR #22, same as PR #18).
- After the admin merge, read the merge commit checks and then `vercel ls` for a Ready production deployment. The GitHub deployments API showed nothing for the commit.
- A story that is a clone or copy of an earlier one (OB-758, register) has no commit with its own key. Search the code on staging for the feature before saying the code gate fails, then judge the QA side on its own.
- `bun run jira:sync-issues get <KEY>` writes files into the ignored `.context/PBI` folder of the shared checkout. It does not dirty git.

## 2026-12-25 · Low-memory kills, evidence in cloud PRs, and merge authority

- After the harness killed the watcher and keepalive for low system memory (2026-12-24, early afternoon), `watchdog.log`
  showed no relaunch for the rest of that day, so a proactive block was lost. Do not rely on the watchdog for this
  case: check `watchdog.log` at the next start and tell the owners what was missed.
- A cloud worker's PR that needs `app-screens` evidence stays red on `edd/evidence`: that check has no CI runner and
  needs a signed evidence commit the cloud worker does not produce.
- Owner item 617 (read it with `orca bot item show 617`) lets the Jungla merge to `staging` without `--admin` once
  lint, types, unit and repo-gates are green, even when `git:policy verify --merge` fails on the base commit. It does
  not cover `main`, database migrations or secrets. This replaces the 2026-12-19 advice to ask before such a merge.

## 2026-12-26 · One-process changed tests, neon-http atomicity, and cloud sign-in expiry

- The `changed-tests` evidence check runs `bun test <changed files>` in one process, unlike `bun run test` (`--parallel`).
  A `mock.module` in one new test file leaked into another and turned the PR red while `unit` was green. Ask workers to
  run the changed files together before pushing.
- neon-http has no interactive `db.transaction`. An atomic check-and-insert uses `db.batch` with an advisory lock;
  `EXPLAIN` of the insert inside a `sql.transaction` checks it against the real database without writing.
- Follow-ups go to a running cloud session with `claude -p "<message>" --cloud <session_id>` under `script`.
- That command also warned that the cloud sign-in may end within two days. Read the warnings it prints, and ask for
  `claude auth login` through `bot:Aurora`.
- Aurora can end its turn with no mail answer and still open the Needs you item. Check `orca bot item list --bot Aurora`
  before telling the owners it was not taken (seen 2026-12-25 and 2026-12-26).

## 2026-12-27 · The cloud sign-in expiry is readable

- `claude auth status` prints `loginExpiresAt`. Read it in Phase 0 when cloud workers may be needed, and give the owner
  that date and time in the request instead of the warning's two-day window.

## 2026-12-28 · Probing the task API on production

- The shared seed user can sit close to the 30-task limit, and the limit is checked before validation, so every probe
  answers 429. Read `meta.remaining` first and use the other seed account (`db/seed.ts`) when it is low.
- `POST /api/auth/login` returns the token as `access_token`. Delete every probe task afterwards.
