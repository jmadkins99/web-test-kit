#!/usr/bin/env bash
# Self-test of the kit's browser, server, assert, clock, precompile, screens and
# shellcheck helpers: runs the cases in selftest-helper-cases/ through the
# runner (two slots, each with its own slot Chrome) against the made-up pages in selftest-lib/, and
# passes only if every case does. Needs Chrome and the kit's dependencies
# (npm install first). Run with `bash check-helpers.sh`; CI runs it on every push.
set -u
cd "$(dirname "$0")" || exit 1

if [ ! -d node_modules ]; then
    echo "Installing test dependencies..."
    npm install --silent --no-audit --no-fund || { echo "npm install failed; FAIL"; exit 1; }
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

TEST_CASES_DIR=selftest-helper-cases TEST_SLOT_CHROME=1 TEST_JOBS=2 TEST_CASE_TIMEOUT=60 \
    TEST_OUT_DIR="$WORK/out" TEST_LOCK_FILE="$WORK/test.lock" TEST_LOCK_POLL=0.2 \
    bash run.sh > "$WORK/run.out" 2>&1
code=$?
if [ "$code" = 0 ]; then
    cat "$WORK/run.out"
    echo "helper self-test: all cases passed"
    exit 0
fi
cat "$WORK/run.out"
for f in "$WORK"/out/*.log; do echo "--- $f"; cat "$f"; done
echo "helper self-test: FAILED"
exit 1
