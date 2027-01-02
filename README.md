# web-test-kit

My four web apps each had their own copy of the same test runner and CI
pipeline, and the copies drifted apart. When one runner was
[fixed to stop ignoring extra test filters](https://github.com/jmadkins99/gym-tracker/pull/129),
the other three still had the bug.

This repo replaced those copies with one versioned CI workflow and test runner
that all four apps use. A fix is made once, and each app takes it by changing
its pinned version.

```mermaid
flowchart LR
  A[gym-tracker] --> W
  B[public-gym-app] --> W
  C[kanban] --> W
  D[flashcards] --> W
  W["app-tests.yml<br/>at a release tag"] --> T["test shards and<br/>other checks"] --> G["one gate:<br/>kit / test"]
```

See a real run in each app:
[gym-tracker](https://github.com/jmadkins99/gym-tracker/actions/runs/50721523743),
[public-gym-app](https://github.com/jmadkins99/public-gym-app/actions/runs/50721550178),
[kanban](https://github.com/jmadkins99/kanban/actions/runs/53223873351) and
[flashcards](https://github.com/jmadkins99/flashcards/actions/runs/50718665422).

## Design choices

- **Pinned releases:** each app names a release tag, so a change here can't
  break an app until that app moves to the new tag.
- **One gate check:** `kit / test` is the only check an app requires before a
  merge, so the number of shards can change without touching branch rules. It
  fails if a job it needs was skipped unexpectedly.
- **A docs-only skip that fails closed:** a branch that only edits existing docs
  skips the test suite. If the check hits an error, or a file was added, deleted
  or renamed, the suite runs.

## Features

- A shared CI workflow with sharded test jobs.
- A runner that runs case files in parallel, one Chrome per job slot, and
  retries failures once.
- A lock that allows one test run at a time on the machine.
- A screenshot tool that shoots an app's screens at phone and desktop sizes.
- A cache-bust check and a deploy-time `?v=` stamp.

## Using it in an app

1. Pin the kit in `tests/package.json`:

   ```json
   "devDependencies": { "web-test-kit": "github:jmadkins99/web-test-kit#v0.8.0" }
   ```

2. Add the thin `tests/run.sh` from the [runner guide](docs/runner.md), then run
   the cases with `bash tests/run.sh`.
3. Call the workflow at the same tag, as the [CI guide](docs/ci.md) shows:

   ```yaml
   jobs:
     kit:
       uses: jmadkins99/web-test-kit/.github/workflows/app-tests.yml@v0.8.0
   ```

To change the kit, fix it here and [release a new tag](docs/releasing.md), never
in an app's `node_modules`.

## More docs

- [The machine-wide test lock](docs/test-lock.md)
- [The screenshot tool](docs/screenshots.md)
- [Cache-bust check and deploy-time stamp](docs/cache-busting.md)
- [The runner self-test](docs/self-test.md)
- [What is in the kit](docs/files.md)

## License

[MIT](LICENSE)
