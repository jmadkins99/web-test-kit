# The runner self-test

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
