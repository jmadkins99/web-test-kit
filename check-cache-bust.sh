#!/usr/bin/env bash
# Self-test for cache-bust.sh, the ?v= check. Builds a small
# git repo in a temp folder (index.html with two local scripts, a stylesheet
# and an external script; js/ and css/), points refs/remotes/origin/main at its
# first commit, and runs the check against one change per scenario. Runs in
# the kit's CI, and by hand after changing cache-bust.sh:
# `bash check-cache-bust.sh`.
set -u
cd "$(dirname "$0")" || exit 1
CHECK="$PWD/cache-bust.sh"

WORK=$(mktemp -d) || exit 1
trap 'rm -rf "$WORK"' EXIT
FAILED=0
TESTS="$WORK/tests"; mkdir -p "$TESTS"

g() { git -C "$REPO" -c user.name=selftest -c user.email=selftest@example.com "$@" >/dev/null 2>&1; }

# page <a.js N> <b.js N> <css N>: writes the repo's index.html. An empty N
# leaves that file without ?v=.
page() {
    local v
    {
        echo '<html><head>'
        v=${3:+?v=$3}; echo "  <link rel=\"stylesheet\" href=\"css/app.css$v\">"
        echo '  <link rel="icon" href="data:image/svg+xml,x">'
        echo '</head><body>'
        v=${1:+?v=$1}; echo "<script src=\"js/a.js$v\"></script>"
        echo '<script src="https://cdn.example.com/lib.js"></script>'
        echo "<script>document.write('<script src=\"https://cdn.example.com/x.js\">')</script>"
        v=${2:+?v=$2}; echo "<script src=\"js/b.js$v\"></script>"
        echo '</body></html>'
    } > "$REPO/index.html"
}

# fresh <label>: a new repo whose origin/main is at ?v=5, now on branch feat.
fresh() {
    REPO="$WORK/$1"
    mkdir -p "$REPO/js" "$REPO/css"
    g init -q -b main
    echo a > "$REPO/js/a.js"; echo b > "$REPO/js/b.js"; echo c > "$REPO/css/app.css"
    page 5 5 5
    g add -A; g commit -q -m base
    g update-ref refs/remotes/origin/main HEAD
    g checkout -q -b feat
}

# expect <pass|fail> <name> [output pattern]: runs the check on $REPO.
# The check runs from a tests folder (TESTS), which holds the app's config.
expect() {
    local out code
    bad() { echo "  FAIL - $2: $1:"; echo "$out" | sed 's/^/         /'; FAILED=1; }
    out=$(cd "$TESTS" && bash "$CHECK" "$REPO" 2>&1); code=$?
    if [ "$1" = pass ] && [ $code -ne 0 ]; then
        bad "expected a pass, got exit $code" "$2"
    elif [ "$1" = fail ] && [ $code -eq 0 ]; then
        bad "expected a failure, got a pass" "$2"
    elif [ -n "${3:-}" ] && ! grep -qE "$3" <<< "$out"; then
        bad "output lacks /$3/" "$2"
    else
        echo "  ok   - $2"
    fi
}

fresh unchanged
expect pass "no change passes"

fresh differ; page 6 5 6; g commit -qam bump
expect fail "one ?v= differs from the rest" 'js/b.js\?v=5'

fresh missing; page 5 '' 5
expect fail "a local script without ?v=" 'js/b.js has no \?v='

fresh nobump; echo a2 > "$REPO/js/a.js"; g commit -qam change
expect fail "js/ changed without a bump" 'js/a.js.*bump every \?v= to 6'

fresh uncommitted; echo c2 > "$REPO/css/app.css"
expect fail "an uncommitted css/ change without a bump" 'css/app.css'

fresh untracked; echo x > "$REPO/css/new.css"
expect fail "a new untracked css/ file without a bump" 'css/new.css'

fresh bumped; echo a2 > "$REPO/js/a.js"; page 6 6 6; g commit -qam change
expect pass "js/ changed and every ?v= bumped"

fresh htmlonly; page 5 5 5; echo '<!-- note -->' >> "$REPO/index.html"; g commit -qam html
expect pass "only index.html changed"

# origin/main moves on to ?v=6 after feat branched off at 5; feat bumps to 6 too.
fresh behind; g checkout -q main; echo b2 > "$REPO/js/b.js"; page 6 6 6; g commit -qam main6
g update-ref refs/remotes/origin/main HEAD; g checkout -q feat
echo a2 > "$REPO/js/a.js"; page 6 6 6; g commit -qam change
expect fail "N must beat origin/main's N, not the merge base's" 'bump every \?v= to 7'

fresh zeros; page 5 05 5
expect fail "?v=05 and ?v=5 differ" 'differ'

fresh datasrc; sed -i 's|<script src="js/b.js?v=5">|<script data-src="js/c.js" src="js/b.js?v=5">|' "$REPO/index.html"
expect pass "data-src is not read as src"

# An app's folders come from its tests/test-kit.config.sh.
fresh extras; mkdir -p "$REPO/extras"; echo x > "$REPO/extras/new.js"
expect pass "an extras/ file is not watched by default"
echo 'KIT_CACHE_BUST_DIRS=(js css extras)' > "$TESTS/test-kit.config.sh"
expect fail "a new untracked file in a configured folder without a bump" 'extras/new.js'
rm "$TESTS/test-kit.config.sh"

fresh onmain; g checkout -q main; echo a2 > "$REPO/js/a.js"; g commit -qam change
expect pass "on main the bump check is skipped"

fresh noorigin; g update-ref -d refs/remotes/origin/main; echo a2 > "$REPO/js/a.js"; g commit -qam change
expect pass "without origin/main the bump check is skipped" 'origin/main'

# origin/main holds no index.html yet: the branch that adds the app.
fresh firstapp; g checkout -q main; g rm -q index.html js/a.js js/b.js css/app.css; g commit -qm empty
g update-ref refs/remotes/origin/main HEAD; g checkout -q feat; g reset -q --hard main~1
expect pass "the app's first branch needs no bump" 'no index.html yet'

fresh noorigin-differ; g update-ref -d refs/remotes/origin/main; page 5 6 5
expect fail "without origin/main the equal-N check still runs" 'differ'

[ $FAILED -eq 0 ] && echo "PASS  cache-bust self-test" || { echo "FAIL  cache-bust self-test"; exit 1; }
