#!/usr/bin/env bash
# Shellcheck guardrail. Run from an app's tests folder, it lints every shell
# script under it at
# warning severity: errors and warnings fail, info and style notes don't. A
# finding is fixed, or silenced on its own line with a disable directive
# comment that says why. an app's CI guardrails job can run it, where the linter is
# preinstalled on ubuntu-latest. Where it is missing (a dev PC) the check
# prints a skip line and passes.
set -u

if ! command -v shellcheck >/dev/null 2>&1; then
    echo "shellcheck: not installed here, skipping (an app's CI runs it)"
    exit 0
fi

SCRIPTS=()
while IFS= read -r -d '' f; do SCRIPTS+=("$f"); done \
    < <(find . -name '*.sh' -not -path '*/node_modules/*' -print0 | sort -z)
if [ "${#SCRIPTS[@]}" = 0 ]; then
    echo "shellcheck: found no shell scripts under the tests folder; FAIL"
    exit 1
fi

if shellcheck --severity=warning --external-sources --format=gcc "${SCRIPTS[@]}"; then
    echo "shellcheck: ${#SCRIPTS[@]} scripts clean at warning severity"
else
    echo "shellcheck: findings above; fix them or add a one-line disable with a reason; FAIL"
    exit 1
fi
