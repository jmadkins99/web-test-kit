#!/usr/bin/env bash
# Self-test for docs-only.sh. Builds small git repos in a temp folder, points
# refs/remotes/origin/main at the first commit, and runs the detection against
# one change per scenario. Runs in the kit's CI, and by hand after changing
# docs-only.sh: `bash check-docs-only.sh`.
set -u
cd "$(dirname "$0")" || exit 1
CHECK="$PWD/docs-only.sh"
PATTERNS='*.md docs/*'

WORK=$(mktemp -d) || exit 1
trap 'rm -rf "$WORK"' EXIT
FAILED=0

g() { git -C "$REPO" -c user.name=selftest -c user.email=selftest@example.com "$@" > /dev/null 2>&1; }

# fresh <label>: a new repo whose origin/main holds a few files, now on branch feat.
fresh() {
    REPO="$WORK/$1"
    mkdir -p "$REPO/docs/sub" "$REPO/js"
    git init -q -b main "$REPO"
    echo a > "$REPO/README.md"; echo b > "$REPO/docs/sub/a.txt"; echo c > "$REPO/js/a.js"
    g add -A; g commit -q -m base
    g update-ref refs/remotes/origin/main HEAD
    g checkout -q -b feat
}

# expect <true|false> <name> [patterns]: runs the detection on $REPO.
expect() {
    local out
    out=$(bash "$CHECK" "${3-$PATTERNS}" "$REPO" 2>&1)
    [ "$out" = "$1" ] || { echo "  FAIL - $2: expected $1, got: $out"; FAILED=1; }
}

fresh md; echo x >> "$REPO/README.md"; g commit -qam doc
expect true "a changed Markdown file"

fresh docsdir; echo x > "$REPO/docs/sub/a.txt"; g commit -qam docs
expect true "a modified file anywhere under docs/"

fresh code; echo x >> "$REPO/js/a.js"; g commit -qam code
expect false "one code file"

fresh mixed; echo x >> "$REPO/README.md"; echo x >> "$REPO/js/a.js"; g commit -qam both
expect false "docs plus one code file"

fresh lookalike; mkdir "$REPO/mydocs"; echo x > "$REPO/mydocs/a.txt"; g add -A; g commit -qm odd
expect false "a folder that only ends in docs"

fresh addedmd; echo x > "$REPO/LAB.md"; g add -A; g commit -qm lab
expect false "a new Markdown file"

fresh renamed; g mv js/a.js docs/a.md; g commit -qm move
expect false "a code file renamed into docs/"

fresh deleted; g rm -q js/a.js; g commit -qm del
expect false "a deleted code file"

fresh uncommitted; echo x >> "$REPO/README.md"; g commit -qam doc; echo x >> "$REPO/js/a.js"
expect true "an uncommitted change is not in the pushed commits"

fresh empty
expect false "no change at all"

fresh nopatterns; echo x >> "$REPO/README.md"; g commit -qam doc
expect false "empty patterns" ""

fresh custom; echo x >> "$REPO/js/a.js"; g commit -qam code
expect true "an app's own patterns" 'js/*'

fresh noorigin; g update-ref -d refs/remotes/origin/main; echo x >> "$REPO/README.md"; g commit -qam doc
expect false "no origin/main"

out=$(bash "$CHECK" "$PATTERNS" "$WORK/missing" 2>&1)
[ "$out" = false ] || { echo "  FAIL - a missing repo folder: expected false, got: $out"; FAILED=1; }

[ $FAILED -eq 0 ] && echo "PASS  docs-only self-test" || { echo "FAIL  docs-only self-test"; exit 1; }
