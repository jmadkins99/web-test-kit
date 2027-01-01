# The cache-bust check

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
