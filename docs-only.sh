#!/usr/bin/env bash
# Prints "true" when every file the branch changed matches one of the app's
# docs patterns, and "false" otherwise. The shared workflow's `changes` job
# runs it, so the shards and extra jobs skip a docs-only push.
# Usage: bash docs-only.sh "<patterns>" [repo root]
#   patterns: whitespace-separated bash patterns matched against each changed
#   path from the repo root. `*` also matches `/`, so `docs/*` covers the whole
#   folder and `*.md` every Markdown file. Empty patterns never skip.
#   The repo root defaults to the current folder.
# Fails closed: a missing merge base with origin/main, a failed diff, an empty
# diff and empty patterns all print "false", so an error never skips the suite.
# Every kind of change counts (a renamed file is its old and new path), so a
# file counts as docs only by where it sits; narrow the patterns for a doc a
# test reads.
# Self-test: check-docs-only.sh.
set -u
set -f # patterns are matched, never expanded against the folder
patterns=${1:-}
cd "${2:-.}" 2> /dev/null || { echo false; exit 0; }
base=origin/main

[ -n "${patterns//[[:space:]]/}" ] || { echo false; exit 0; }
mb=$(git merge-base "$base" HEAD 2> /dev/null) || { echo false; exit 0; }
changes=$(git diff --name-only --no-renames "$mb" HEAD 2> /dev/null) || { echo false; exit 0; }
[ -n "$changes" ] || { echo false; exit 0; }

# shellcheck disable=SC2206 # splitting on whitespace is the point
pats=($patterns)
while IFS= read -r path; do
    hit=false
    for p in "${pats[@]}"; do
        # shellcheck disable=SC2254 # $p is a pattern on purpose
        case "$path" in $p) hit=true; break ;; esac
    done
    [ "$hit" = true ] || { echo false; exit 0; }
done <<< "$changes"
echo true
