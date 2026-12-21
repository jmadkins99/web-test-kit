# web-test-kit

Shared test tooling for Josh's web apps (gym-tracker, kanban, flashcards,
public-gym-app): one test runner, the machine-wide test lock and the runner
self-test, so a fix is made once instead of in four drifting copies.

An app pins the kit as an npm git dependency at a release tag, in its tests'
`package.json`:

```json
"devDependencies": { "web-test-kit": "github:jmadkins99/web-test-kit#v0.1.0" }
```

Never edit the kit under the app's `node_modules`. Fix it here, tag a release
and bump the pin in the app.

## What is in the kit

| File | What it is |
|---|---|
| `run.sh` | The runner: runs the case files in parallel on one Chrome per job slot, retries failures once, writes `.last-run/`, takes the machine-wide lock. |
| `lib/slot-chrome.js` | A slot's long-lived Chrome, started by the runner. |
| `lib/chrome.js` | `findChrome()` and `launchChrome(userDataDir, timeZone)`, the launcher the runner's slot Chromes use and that an app's cases can share. |
| `check-runner.sh` | The runner self-test, with `selftest-cases/` and `selftest-chrome-cases/`. CI runs it on every push. |
| `cache-bust.sh` | The uniform `?v=` cache-bust check. Self-test: `check-cache-bust.sh`, run by CI on every push. |
| `stamp.sh` | The deploy-time `?v=<commit SHA>` stamp, run by an app's Pages build job. Self-test: `check-stamp.sh`, run by CI on every push. |
| `docs-only.sh` | Prints `true` when a branch only modified existing docs files, for the shared workflow. Self-test: `check-docs-only.sh`, run by CI on every push. |
| `lib/screens.js` | The core of the screenshot tool; the app supplies the hook. |

## Using the runner in an app

The runner works in the current directory, which must be the app's tests
folder. The app keeps a thin `tests/run.sh`, so `bash tests/run.sh` works:

```bash
#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
# Reinstall when the installed kit's version is not the pinned tag's.
pin="$(sed -n 's/.*"web-test-kit": *"[^#]*#v\([^"]*\)".*/\1/p' package.json)"
have="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' node_modules/web-test-kit/package.json 2>/dev/null | head -n1)"
[ "$have" = "$pin" ] || npm install --silent --no-audit --no-fund || exit 1
exec bash node_modules/web-test-kit/run.sh "$@"
```

The runner itself installs the app's test dependencies when `node_modules` is
missing or lacks one that `package.json` names. Shards (`TEST_SHARD=i/n`) are
dealt round-robin.

```bash
bash run.sh                # everything
bash run.sh 50 personal    # every case whose name contains 50 or personal
TEST_CASES="01-a 02-b" bash run.sh   # exactly these cases
TEST_JOBS=1 bash run.sh    # one at a time
TEST_SHARD=2/4 bash run.sh # every 4th case from the 2nd
```

## The config file

An app configures the runner in `tests/test-kit.config.sh`, a bash file the
runner sources from the tests folder. Every setting is optional.

| Setting | Default | Meaning |
|---|---|---|
| `KIT_LOCK_REPO` | name of the folder above the tests folder | The repo name written into the machine-wide lock's `info`. |
| `KIT_CASES_DIR` | `cases` | Folder of case files, relative to the tests folder. |
| `KIT_JOBS` | `4` | How many cases run at once, and so how many slot Chromes. `TEST_JOBS` overrides it for one run. |
| `KIT_TIME_ZONE` | unset | A `TZ` the runner exports to everything it starts, and gives to the slot Chromes. |
| `KIT_NUMBERED_CASES` | `1` | `1`: a run is refused when two case files share a number prefix. `0` for apps whose cases are named, not numbered. |
| `KIT_PRECOMPILE_SCRIPT` | unset | A script, run once per run as `node <script> <dir>` before the cases start. The cases get the folder in `TEST_COMPILED_DIR`. A failed run of it is reported and the cases run without. `TEST_PRECOMPILE=0` skips it. |
| `KIT_GUARDRAILS` | none | A bash array of commands, each run with `bash -c` from the tests folder before a full run (not a filtered run, a shard or a `TEST_CASES` run). One that fails fails the run. |

### Optional runner features

Each is off unless the config turns it on.

| Setting | Default | Meaning |
|---|---|---|
| `KIT_SERIAL` | `0` | `1`: a case with `// @serial: <reason>` among its first five lines runs alone, one at a time, after the parallel batch. The serial cases share one Chrome, started for them after the batch and not used by any parallel case. The output marks it `(serial)`. |
| `KIT_FAILED_CASES_LINE` | `0` | `1`: when a run that reaches its summary fails (not a refused run), its last line is `FAIL  cases: a.js b.js`, naming each case that failed twice, or `FAIL  cases: (guardrail check failed)` when only a guardrail failed. |
| `KIT_HOLD_LOCK` | `0` | `1`: a run with `TEST_HOLD_LOCK=1` only takes the machine-wide lock, writes a line to the file `TEST_HOLD_LOCK_READY`, and keeps the lock until its parent process exits or kills it. It runs no case and leaves the last-run folder alone. A parent script uses it to hold the lock while it does other work. |
| `KIT_LOCK_HELD` | `0` | `1`: a run with `TEST_LOCK_HELD=1` neither takes nor waits for the lock, because its parent already holds it (through `KIT_HOLD_LOCK`). |
| `KIT_SERIAL_GATE` | `0` | `1`: after the parallel batch, serial cases (and the retries after them) wait until the file named by `TEST_SERIAL_GATE` exists, so the parent's other work finishes first. The run stops if its parent process is gone. Only matters with `KIT_SERIAL=1`. |
| `KIT_FLAKY_MARKER` | unset | A line prefix, such as `FLAKY-MARKER:`. A case that passes but prints a line starting with it is reported FLAKY (exit stays 0), for a helper that had to retry and would otherwise hide the flake. |
| `KIT_NOMATCH_LOCK_CHECK` | `0` | `1`: a run whose filter matches no case, or a run with several filters of which some match none, looks at the lock before it rewrites the last-run folder, and leaves the folder alone while another live run holds the lock (the folder is that run's record). A parent's own hold (`KIT_LOCK_HELD` with `TEST_LOCK_HELD=1`) does not count. |

```bash
#!/usr/bin/env bash
# shellcheck disable=SC2034 # the runner reads these after sourcing this file
KIT_LOCK_REPO=gym-tracker
KIT_JOBS=8
KIT_TIME_ZONE=America/Phoenix
KIT_PRECOMPILE_SCRIPT=lib/precompile.js
KIT_GUARDRAILS=("bash ./check-cache-bust.sh" "bash ./check-no-sync-waits.sh")
```

An app that uses the JSX precompile (`lib/precompile.js`, `check-precompile.js`)
must install `@babel/standalone` itself: the kit lists it only as a
devDependency, so installing the kit does not bring it.

Other settings, all environment variables: `TEST_CASE_TIMEOUT` (seconds per
case, default 120), `TEST_LOCK_POLL`, and `TEST_CASES_DIR`, `TEST_OUT_DIR`,
`TEST_LOCK_FILE`, `TEST_LOCK_TMP` and `TEST_SLOT_CHROME`, which only the
runner self-test sets.

## The machine-wide test lock

Only one run at a time on the machine, across every app that uses the kit, so
concurrent sessions stop slowing each other down. Full runs and pattern runs
both take it; a run refused up front (bad `TEST_CASES`, a filter that matches
nothing, bad `TEST_SHARD`, no cases matched, an unsafe `TEST_OUT_DIR`) never
waits for it.

- **Where:** a directory `machine-test-run.lock` in the user's temp folder,
  found the same way in every session whatever `TMPDIR` a session sets: in Git
  Bash on Windows `$LOCALAPPDATA/Temp` (through `cygpath`), otherwise `/tmp`.
  `TEST_LOCK_FILE` overrides the path and `TEST_LOCK_TMP` stands in for
  `/tmp`; only `check-runner.sh` sets them.
- **Contents:** one file, `<lock>/info`, three `key=value` lines:
  `repo=<KIT_LOCK_REPO>`, `pid=<the runner's own $$>`,
  `started=<epoch seconds>`.
- **Taking it:** `mkdir <lock>`, then write `<lock>/info` through bash's
  noclobber redirect (`set -C`), which creates it with `O_CREAT|O_EXCL`, so
  two runs can never both win and the winner's `info` is written in the same
  step. A bare `mkdir` is not enough: the uutils coreutils on Ubuntu 26.04
  exit 0 when another process made the folder a moment earlier. The takeover
  claims below use the runner's `claim_dir` instead: `mkdir <dir>`, then create
  `<dir>/.made` the same way. The per-case claims use it too.
- **Held:** the run prints once which repo and pid hold it and since when,
  then polls every `TEST_LOCK_POLL` seconds (default 2).
- **Stale:** the holder's pid is gone (`kill -0` fails and `/proc/<pid>` is
  missing), or `info` stays unreadable for 5 seconds. A run that read pid `P`
  and `started` `S` from a stale lock claims that lock with
  `claim_dir <lock>/takeover-P-S`. The claim sits inside the lock, so of all
  the runs that saw the same stale lock only one gets it, and a run with an out
  of date view only leaves its claim folder in a newer lock (it never removes
  it, since by then that folder may be another run's claim). With the claim
  made, it re-reads `info`, and only if it still says `P` and `S` and `P` is
  still gone does it retire the lock, then go round the normal take-the-lock
  loop again. For an unreadable `info` the run first makes `<lock>/watch-<its pid>`
  and waits the 5 seconds; that folder still being there when it claims proves
  it is the same lock, not a new one about to write its `info`.
- **Retiring:** `mv -T <lock> <lock>.gone.<pid>.<random>`, one atomic rename,
  then delete the moved copy (if the rename fails, as Windows can while a file
  inside is open, `rm -rf <lock>`). Only the holder or the one run with the
  claim ever retires a lock, and nothing removes a lock by path after a
  separate check, so a lock another run has just taken is never removed. The
  next run to take the lock deletes any `.gone.*` copy left behind.
- **Old claims:** a run killed in the few milliseconds between claiming a
  stale lock and retiring it leaves its claim folder behind. A claim older
  than 60 seconds (its mtime) is stale, and the claim's next generation is
  open: a run that finds `takeover-P-S` that old tries
  `claim_dir <lock>/takeover-P-S.1`, then `.2` if that is old too, and so on.
  The first generation it can't make that is younger than 60 seconds is a
  takeover in progress: the run says so once and waits. No claim is ever moved
  or deleted (they go with their lock when it is retired), so a fresh claim is
  always respected, and only one of the runs that find a claim old makes the
  next one.
- **Release:** the `EXIT` trap retires the directory if `info` still names this
  pid, on a normal end, a failure, Ctrl+C or kill. It also stops cases still in
  flight, and a run interrupted after it has set up the last-run folder first
  publishes the logs it has and a summary marked `INTERRUPTED` into it.

The pid is bash's own `$$`; in Git Bash on Windows that is the MSYS pid, not
the Windows one. Every runner on a machine is the same kind of bash process
(Git Bash on Windows, bash on Linux, as in CI), so they all see the same pids
and `kill -0` works across them. A crash can leave a pid that an unrelated process
later reuses. Delete the directory by hand only if a run waits on a holder
that is not a test run.

One window is left open, because a claim counts as dead by its age alone and
nothing can tell a stalled run from a dead one. If a run stalls for more than
60 seconds (stopped with `SIGSTOP`, or the machine slept) in the few
milliseconds between re-reading `info` and the rename that retires the lock, a
waiter can make the next claim, retire the stale lock and take the lock. The
stalled run then resumes and renames that new, live lock away, and the next
waiter can start a second suite alongside it.

## The runner self-test

`bash check-runner.sh` runs `run.sh` as a whole process against
made-up cases and checks exit codes, the printed summary and the last-run
folder: pass, fail and flaky cases, several filters, `TEST_CASES`, shards, the
settings checks, dependency install, the whole lock convention (waiting,
reporting the holder, stale takeover, racing runs, release on SIGTERM), one
Chrome per slot with separate storage per case, a crashed Chrome being
replaced, a made-up app folder with a config file, and each optional runner
feature on and off. It needs Chrome and
`puppeteer-core` (`npm install` first). It never touches the real lock or the
real `.last-run/`. CI runs it on every push. `npm test` runs it and then
`check-helpers.sh`, which runs the helpers' own cases the same way.

## The cache-bust check

`cache-bust.sh` keeps a browser from running a new `index.html` against a
cached old script or stylesheet. Every local `<script src>` and
`<link rel=stylesheet>` in the repo's `index.html` must carry the same `?v=N`,
and when a file under one of the app's folders differs from the merge base with
`origin/main` (committed, uncommitted or untracked), `N` must be greater than
`N` on `origin/main`. A change to `index.html` alone needs no bump. The bump
check is skipped on branch `main`, with no `origin/main` (the equal-`N` check
still runs), while `origin/main` has no `index.html` yet (the app's first
branch) and with no merge base (a shallow clone). CI's checkout needs
`fetch-depth: 0` for `origin/main` to be there.

Run it from the app's tests folder, so a guardrail line works:
`bash node_modules/web-test-kit/cache-bust.sh [repo root]` (the root defaults
to the tests folder's parent). Config, in `tests/test-kit.config.sh`:

| Setting | Default | Meaning |
|---|---|---|
| `KIT_CACHE_BUST_DIRS` | `(js css)` | Bash array of the app's folders, relative to the repo root, whose changes need a bump (kanban: `(js css extras)`). |

An app whose assets are versioned differently (gym-tracker's per-asset
hashes) keeps its own check and does not use this one.

`bash check-cache-bust.sh` builds small git repos in a temp folder and runs the
check against one scenario each (differing `N`, a missing `N`, a change
without a bump, uncommitted and untracked changes, an `N` that does not beat
`origin/main`'s, the skips for `main`, no `origin/main` and no `index.html` on it yet, a configured folder). CI runs it on every push.

## The deploy-time stamp

`stamp.sh` replaces hand-bumped `?v=N` numbers. An app's Pages build job runs
it on the checked-out site just before it packs the site for upload. It
rewrites every local `<script src>` and `<link rel=stylesheet>` in
`index.html` to carry `?v=<commit SHA>`, so a browser that loads a newly
deployed `index.html` always fetches that deploy's scripts and stylesheets,
never copies cached from an earlier deploy (GitHub Pages serves every file
with `Cache-Control: max-age=600`). An old `?v=N` is replaced, so an app can
adopt the stamp before it strips its numbers; other query parameters and the
fragment are kept, and external URLs (`https:`, `data:`, `//host`) are left
alone. The repo's own `index.html` can then load its assets with plain URLs,
and parallel branches never conflict over `?v=` lines.

After the rewrite it reads `index.html` again, more loosely (unquoted
attributes too), and fails, naming each asset, when a local script or
stylesheet is left without the stamp, so a half-stamped deploy never goes
out. It also fails with no `index.html`, no commit SHA, or no local script or
stylesheet at all. The SHA is `$GITHUB_SHA`, or `git rev-parse HEAD` in the
site root.

Run it from the app's tests folder, like `cache-bust.sh`:
`bash node_modules/web-test-kit/stamp.sh [site root]` (the root defaults to
the tests folder's parent). In the app's Pages workflow, between the checkout
and the upload:

```yaml
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 24
      - name: Stamp ?v= with the commit SHA
        working-directory: tests
        run: |
          npm install --no-audit --no-fund
          bash node_modules/web-test-kit/stamp.sh
          rm -rf node_modules   # keep the kit out of the artifact
      - uses: actions/upload-pages-artifact@v3
        with:
          path: .
```

A failing stamp fails the step, so the deploy never runs. The stamp only edits
the artifact's copy; nothing is committed. `cache-bust.sh` stays in the kit
until every app has moved to the stamp.

`bash check-stamp.sh` writes small sites in a temp folder and runs the stamp
on each (local assets stamped, external URLs left alone, an old `?v=N`
replaced, a second run, icons and inline scripts untouched, an unquoted asset
the rewrite misses failing by name, no local asset, the `git` fallback and no
SHA). CI runs it on every push.

## The screenshot tool

`lib/screens.js` is the core: it walks a list of screens and writes a phone
(390x844, DPR 2, emulating a touch device, so `(pointer: coarse)` matches) and a desktop (1280x900) PNG of each (or only at the sizes a
screen names), `NN-<name>-<size>.png`,
printing every path, and stops the server and Chrome even when a screen
fails. It knows nothing about an app's state. The app keeps a thin
`tests/tools/screens.js` that calls `require('web-test-kit/lib/screens').main(app)`
with its hook:

| Hook | Meaning |
|---|---|
| `start()` | Async; serves the app and returns `{ url, stop() }`, `url` being the page to open. |
| `launch()` | Async; returns a puppeteer browser. |
| `checkPage(page)` | Optional; throws when the page is not safe to seed (gym-tracker refuses a page not on `127.0.0.1`). |
| `seed(page, seed)` | Optional; called on every size, before the first screen, with the screens module's `seed` (`undefined` when it has none), which the kit passes through untouched, so the app decides what an absent seed means (flashcards resets). The kit reloads afterwards. |
| `waitForApp(page)` | Optional; waits until the app has rendered, after each reload. |
| `helpers` | Optional object, handed to a screens module that is a function (with `pause`) and to each screen's `run(page, h)` beside the kit's `pause`, `clickText(page, selector, text)` and `reload()`. |

Run: `node tests/tools/screens.js <out-dir> <screens-module>`. The screens
module exports `{ seed?, screens: [{ name, sizes?, run?(page, h) }] }`, or a
function returning it. Screens run in order on one page per size, so a step
builds on the last. A screen's `sizes` (such as `['phone']`) limits it to those
sizes: at any other size it is skipped, `run` and all, and its number is kept,
so a file's `NN` is the screen's place in the list at every size.

## The shared CI workflow

`.github/workflows/app-tests.yml` is the CI every app calls, pinned to the same
tag as the package. It runs the shard matrix (`bash run.sh` in `tests/` with
`TEST_SHARD=i/n`), the optional cache-bust check, the app's extra jobs and a
`test` gate. The shards and extra jobs wait for the `changes` job when it
runs; the gate waits for them all. The gate fails unless every
job succeeded. It accepts a skip only for a job the inputs turned off, and for
every job on a push to main (the branch was tested before its PR
merged). An app calls it as a job named `kit`, so the one check its ruleset
requires is **`kit / test`**:

```yaml
jobs:
  kit:
    uses: jmadkins99/web-test-kit/.github/workflows/app-tests.yml@v0.8.0
    with:
      shards: '[1,2,3,4]'
      java: true
      extra-jobs: '[{"name":"lint","run":"bash tests/lint.sh"}]'
  build:
    needs: kit
    if: ${{ !cancelled() && needs.kit.result == 'success' && github.ref == 'refs/heads/main' }}
    # the app's own build and deploy
```

The app's workflow keeps its own `on:`, `concurrency` and deploy jobs.

| Input | Default | Meaning |
| --- | --- | --- |
| `shards` | `[1,2,3,4]` | JSON list, one shard job each; `n` in `TEST_SHARD=i/n` is its length |
| `java` | `false` | Install Java 21 in each shard (Firebase emulators) |
| `case-timeout` | empty | `TEST_CASE_TIMEOUT` for each shard; empty keeps the runner default |
| `cache-bust` | `true` | Run `cache-bust.sh` (full history; `tests/package.json` must install the kit) |
| `skip-suite` | `false` | Shards and extra jobs only echo and pass; forces the skip whatever `docs-paths` finds |
| `docs-paths` | `*.md docs/*` | Whitespace-separated bash patterns, from the repo root (`*` also matches `/`), for the files that count as docs. The workflow's `changes` job diffs the branch against its merge base with `origin/main`; when every changed file is an existing file that was only modified and matches, it does what `skip-suite` does, and `kit / test` still passes. An added, deleted or renamed file never counts as docs (a test may check that it is absent), nor does any other file, a failed or empty diff, or an empty `docs-paths`: everything runs. The `changes` job itself is skipped on a manual run (`workflow_dispatch`, which always runs the suite), with an empty `docs-paths` or with `skip-suite`. A docs-only push does not skip cache-bust. Needs `tests/package.json` to install the kit, as cache-bust does |
| `extra-jobs` | `[]` | JSON list of `{"name", "run", "java"?}`; each runs `run` with `bash -eo pipefail` from `app-dir` after a full checkout and Node 24 (and Java 21 when `java` is true) |
| `app-dir` | `.` | Folder holding the app and its `tests/`; only the kit's own fixture sets it |

The kit's CI calls it on `fixture-app/` (`app-tests-fixture.yml`), including
with no extras, with `skip-suite` and with `docs-paths` (default, empty and custom).

## Releasing

Change the kit on a branch and, in the same PR, set `version` in the kit's
`package.json` to the new number (it must equal the tag without the `v`: the
apps' `tests/run.sh` reinstalls the kit when the installed version differs from
the pinned tag). Merge the PR once `runner-self-test` passes, tag the merge
commit on `origin/main` (`git tag v0.2.0 origin/main`, push the tag) and bump
the `#v...` pin in each app that wants it.
