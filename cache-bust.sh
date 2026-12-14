#!/usr/bin/env bash
# The kit's cache-busting check, run from an app's tests folder by the app's
# guardrails and CI, and by hand. Every local <script src> and
# <link rel=stylesheet> in index.html carries the same ?v=N, so a browser never
# runs a new index.html against a cached old js/ or css/ file. Fails,
# naming the cause, when:
#   1. the local ?v= numbers differ, or a local script or stylesheet has none;
#   2. a file under one of the app's folders (KIT_CACHE_BUST_DIRS, default js
#      and css) differs from the merge base with
#      origin/main (committed or not, untracked included) and N is not greater
#      than N on origin/main. A change to index.html alone needs no bump.
# Check 2 is skipped on branch main (silently) and, with a note, where
# origin/main can't be found, while origin/main has no index.html yet and where there is no merge
# base with origin/main (a shallow clone). A CI checkout needs fetch-depth: 0
# for origin/main to be there.
# Usage, from the app's tests folder: bash node_modules/web-test-kit/cache-bust.sh [repo root]
# The repo root defaults to the tests folder's parent. The tests folder's
# test-kit.config.sh may set KIT_CACHE_BUST_DIRS (a bash array of folders
# relative to the repo root).
# Self-test: check-cache-bust.sh.
set -u
KIT_CACHE_BUST_DIRS=(js css)
# shellcheck disable=SC1091
[ -f ./test-kit.config.sh ] && . ./test-kit.config.sh
DIRS=("${KIT_CACHE_BUST_DIRS[@]}")
cd "${1:-..}" || exit 1
BASE=origin/main

fail() { echo "FAIL  cache-bust: $1"; FAILED=1; }
FAILED=0

# assets: reads an index.html on stdin and prints "<path><TAB><N>" for each
# local script and stylesheet, N empty when the path has no ?v=N.
assets() {
    local tag url
    grep -oE '<(script|link)[[:space:]][^>]*>' | while IFS= read -r tag; do
        if [[ $tag == '<link'* ]]; then
            [[ $tag =~ rel=\"?stylesheet ]] || continue
            [[ $tag =~ [[:space:]]href=\"([^\"]*)\" ]] || continue
        else
            [[ $tag =~ [[:space:]]src=\"([^\"]*)\" ]] || continue   # not data-src
        fi
        url=${BASH_REMATCH[1]}
        [[ $url =~ ^([a-zA-Z][a-zA-Z0-9+.-]*:|//) ]] && continue   # https:, data:, //host
        if [[ $url =~ ^([^?#]*)\?([^#]*&)?v=([0-9]+)(&|#|$) ]]; then
            printf '%s\t%s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[3]}"
        else
            printf '%s\t\n' "${url%%[?#]*}"
        fi
    done
}

# Check 1: one N for every local script and stylesheet.
LIST=$(assets < index.html)
N=""
if [ -z "$LIST" ]; then
    fail "found no local <script src> or <link rel=stylesheet> in index.html"
else
    while IFS=$'\t' read -r path v; do
        [ -n "$v" ] || fail "index.html: $path has no ?v=N"
    done <<< "$LIST"
    VERSIONS=$(cut -f2 <<< "$LIST" | grep . | sort -u)   # as text: 013 is not 13
    if [ "$(grep -c . <<< "$VERSIONS")" -gt 1 ]; then
        fail "index.html's ?v= numbers differ; set them all to one N:"
        while IFS=$'\t' read -r path v; do
            [ -n "$v" ] && echo "        $path?v=$v"
        done <<< "$LIST"
    fi
    N=$(sort -n <<< "$VERSIONS" | tail -n 1)
fi

# Check 2: a change under the app's folders raises N above origin/main's.
if [ "$(git symbolic-ref --short -q HEAD)" = main ]; then
    :   # on main itself there is nothing to compare with
elif ! git rev-parse -q --verify "$BASE^{commit}" > /dev/null; then
    echo "note  cache-bust: no $BASE here, so the ?v= bump check is skipped"
elif ! git cat-file -e "$BASE:index.html" 2> /dev/null; then
    echo "note  cache-bust: $BASE has no index.html yet (the app's first branch), so the ?v= bump check is skipped"
elif ! MB=$(git merge-base "$BASE" HEAD); then
    echo "note  cache-bust: no merge base with $BASE (a shallow clone?), so the ?v= bump check is skipped"
elif ! COMMITTED=$(git diff --name-only "$MB" -- "${DIRS[@]}") ||
     ! UNTRACKED=$(git ls-files --others --exclude-standard -- "${DIRS[@]}"); then
    fail "git could not list the changes under ${DIRS[*]} since $BASE"
else
    CHANGED=$(printf '%s\n%s\n' "$COMMITTED" "$UNTRACKED" | grep . | sort -u)
    if [ -n "$CHANGED" ] && [ -n "$N" ]; then
        MAIN_N=$(git show "$BASE:index.html" | assets | cut -f2 | grep . | sort -n | tail -n 1)
        COUNT=$(grep -c . <<< "$CHANGED")
        MORE=""; [ "$COUNT" -gt 1 ] && MORE=" and $((COUNT - 1)) more"
        if [ -z "$MAIN_N" ]; then
            fail "$(head -n 1 <<< "$CHANGED")$MORE changed, but no ?v=N could be read from $BASE's index.html"
        elif (( 10#$N <= 10#$MAIN_N )); then
            fail "$(head -n 1 <<< "$CHANGED")$MORE changed since $BASE, but ?v= is $N and $BASE's is $MAIN_N: bump every ?v= to $((10#$MAIN_N + 1))"
        fi
    fi
fi

exit $FAILED
