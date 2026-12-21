#!/usr/bin/env bash
# Self-test for stamp.sh, the deploy-time ?v= stamp. Writes a small site in a
# temp folder per scenario, runs the stamp on it from a tests folder with
# GITHUB_SHA set, and checks the rewritten index.html and the exit code. Runs
# in the kit's CI, and by hand after changing stamp.sh: `bash check-stamp.sh`.
set -u
cd "$(dirname "$0")" || exit 1
STAMP="$PWD/stamp.sh"

WORK=$(mktemp -d) || exit 1
trap 'rm -rf "$WORK"' EXIT
FAILED=0
TESTS="$WORK/tests"; mkdir -p "$TESTS"
SHA=0123456789abcdef0123456789abcdef01234567

# site <label> <line>...: a new site folder whose index.html holds the lines.
site() {
    SITE="$WORK/$1"; shift
    mkdir -p "$SITE"
    printf '%s\n' "$@" > "$SITE/index.html"
}

# expect <pass|fail> <name> [pattern...]: runs the stamp on $SITE. Each
# pattern starting with ! must not match the output plus index.html; every
# other pattern must.
expect() {
    local want=$1 name=$2 out code p text
    shift 2
    bad() { echo "  FAIL - $name: $1:"; echo "$text" | sed 's/^/         /'; FAILED=1; }
    out=$(cd "$TESTS" && GITHUB_SHA=$SHA bash "$STAMP" "$SITE" 2>&1); code=$?
    text=$(printf '%s\n--- index.html\n%s' "$out" "$(cat "$SITE/index.html")")
    if [ "$want" = pass ] && [ $code -ne 0 ]; then
        bad "expected a pass, got exit $code"; return
    elif [ "$want" = fail ] && [ $code -eq 0 ]; then
        bad "expected a failure, got a pass"; return
    fi
    for p in "$@"; do
        if [[ $p == '!'* ]]; then
            grep -qE -- "${p#!}" <<< "$text" && { bad "output matches /${p#!}/"; return; }
        else
            grep -qE -- "$p" <<< "$text" || { bad "output lacks /$p/"; return; }
        fi
    done
    echo "  ok   - $name"
}

site plain '<link rel="stylesheet" href="css/app.css">' '<script src="js/a.js"></script>'
expect pass "local assets get ?v=<SHA>" \
    "href=\"css/app.css\\?v=$SHA\"" "src=\"js/a.js\\?v=$SHA\""

site external '<script src="js/a.js"></script>' '<script src="https://cdn.example.com/lib.js"></script>' \
    '<link rel="stylesheet" href="//fonts.example.com/f.css">' '<link rel="icon" href="data:image/svg+xml,x">'
expect pass "external URLs are left alone" \
    'src="https://cdn.example.com/lib.js"' 'href="//fonts.example.com/f.css"' 'href="data:image/svg\+xml,x"'

site oldv '<link rel="stylesheet" href="css/app.css?v=12">' '<script src="js/a.js?x=1&v=12#top"></script>'
expect pass "an old ?v=N is replaced" "href=\"css/app.css\\?v=$SHA\"" \
    "src=\"js/a.js\\?x=1&v=$SHA#top\"" '!v=12'

site twice '<script src="js/a.js"></script>'
(cd "$TESTS" && GITHUB_SHA=$SHA bash "$STAMP" "$SITE" > /dev/null)
expect pass "stamping twice leaves one ?v=" "src=\"js/a.js\\?v=$SHA\""

site nonlocal '<link rel="icon" href="img/icon.png">' '<script data-src="js/c.js" src="js/a.js"></script>' \
    '<script>var x = 1;</script>'
expect pass "icons, data-src and inline scripts are not stamped" \
    'href="img/icon.png"' 'data-src="js/c.js"' "src=\"js/a.js\\?v=$SHA\""

site unquoted '<script src="js/a.js"></script>' '<script src=js/b.js></script>'
expect fail "an asset the rewrite misses fails, named" 'js/b.js is not stamped'

site none '<script src="https://cdn.example.com/lib.js"></script>'
expect fail "no local asset at all fails" 'found no local'

site gitsha '<script src="js/a.js"></script>'
git -C "$SITE" init -q && git -C "$SITE" -c user.name=selftest -c user.email=selftest@example.com \
    commit -q --allow-empty -m base && HEAD_SHA=$(git -C "$SITE" rev-parse HEAD)
SHA='' expect pass "without GITHUB_SHA the site's HEAD is used" "src=\"js/a.js\\?v=$HEAD_SHA\""

site nosha '<script src="js/a.js"></script>'
SHA='' expect fail "no GITHUB_SHA and no git repo fails" 'no commit SHA'

[ $FAILED -eq 0 ] && echo "PASS  stamp self-test" || { echo "FAIL  stamp self-test"; exit 1; }
