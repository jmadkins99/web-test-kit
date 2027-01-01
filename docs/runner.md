# Using the runner in an app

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

## Why parallel cases are safe

Cases run concurrently. That is safe by construction:

- Each case is expected to start its own HTTP server on an OS-assigned free
  port (port 0), so no two cases contend for one.
- Each job slot has one Chrome for the whole run (a Chrome exit costs seconds
  on Windows; a fresh browser context costs milliseconds), and each case works
  in a context of its own, which has its own localStorage. The cases are also
  on different ports, hence different origins, so the isolation holds twice
  over. A case run by hand with `node` launches its own Chrome instead. The
  isolation must not be "optimized" away with a shared userDataDir or a shared
  context.
- No case writes to files another case uses, and none depends on another having run first; every
  case seeds its own state and tears down in a finally block.
