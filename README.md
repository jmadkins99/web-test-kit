# web-test-kit

Shared test tooling for Josh's web apps (gym-tracker, kanban, flashcards,
public-gym-app): one test runner, the machine-wide test lock and the runner
self-test, so a fix is made once instead of in four drifting copies.

See it run: [the runner's self-test in CI](https://github.com/jmadkins99/web-test-kit/actions/workflows/self-test.yml).

## Features

- A runner that runs case files in parallel, one Chrome per job slot, and
  retries failures once.
- A lock that allows one test run at a time on the machine.
- A screenshot tool that shoots an app's screens at phone and desktop sizes.
- A shared CI workflow with sharded test jobs and one gate check.
- A cache-bust check and a deploy-time `?v=` stamp.

## Using it in an app

An app pins the kit as an npm git dependency at a release tag, in its tests'
`package.json`:

```json
"devDependencies": { "web-test-kit": "github:jmadkins99/web-test-kit#v0.8.0" }
```

The app keeps a thin `tests/run.sh`, and `bash tests/run.sh` runs its cases.
The [runner guide](docs/runner.md) has that script.

Never edit the kit under the app's `node_modules`. Fix it here, tag a release
and bump the pin in the app.

## Docs

- [Using the runner](docs/runner.md)
- [The runner's settings](docs/runner.md#the-config-file)
- [Why parallel cases are safe](docs/runner.md#why-parallel-cases-are-safe)
- [The machine-wide test lock](docs/test-lock.md), including how a run waits
- [The screenshot tool](docs/screenshots.md)
- [The shared CI workflow](docs/ci.md)
- [Cache-bust check and deploy-time stamp](docs/cache-busting.md)
- [The runner self-test](docs/self-test.md)
- [What is in the kit](docs/files.md)
- [Releasing](docs/releasing.md)

## License

MIT
