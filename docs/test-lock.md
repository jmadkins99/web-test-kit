# The machine-wide test lock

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
