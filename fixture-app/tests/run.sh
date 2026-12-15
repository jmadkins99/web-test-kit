#!/usr/bin/env bash
# Stands in for an app's tests/run.sh so the kit's CI can call app-tests.yml.
echo "fixture shard ${TEST_SHARD-none}"
[ "${TEST_SHARD%%/*}" = 2 ] && exit 1
