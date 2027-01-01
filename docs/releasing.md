# Releasing

Change the kit on a branch and, in the same PR, set `version` in the kit's
`package.json` to the new number (it must equal the tag without the `v`: the
apps' `tests/run.sh` reinstalls the kit when the installed version differs from
the pinned tag). Merge the PR once `runner-self-test` passes, tag the merge
commit on `origin/main` (`git tag v0.2.0 origin/main`, push the tag) and bump
the `#v...` pin in each app that wants it.
