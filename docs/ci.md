# The shared CI workflow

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
