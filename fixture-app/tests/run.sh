#!/usr/bin/env bash
# Stands in for an app's tests/run.sh so the kit's CI can call app-tests.yml.
echo "fixture shard ${TEST_SHARD-none}"
if [ "${TEST_SHARD%%/*}" = 2 ]; then exit 1; fi
