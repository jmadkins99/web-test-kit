# What is in the kit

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
