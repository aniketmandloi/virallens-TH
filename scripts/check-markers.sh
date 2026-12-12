#!/usr/bin/env bash
# Fails when lines added since the given base carry an unfinished-work marker with no issue
# link, or a merge-conflict marker. The bracketed letters keep this file from matching itself.
set -euo pipefail

added=$(git diff --unified=0 --no-color --no-ext-diff "$1"...HEAD -- . ':!pnpm-lock.yaml' |
  awk '/^\+\+\+ b\// { file = substr($0, 7); next } /^\+/ { print file ": " substr($0, 2) }')

unlinked=$(grep -wE 'TOD[O]|FIXM[E]|XX[X]|HAC[K]' <<<"$added" | grep -vE '#[0-9]+|/issues/[0-9]+' || true)
conflicts=$(grep -E ': (<{7}|={7}|>{7})( |$)' <<<"$added" || true)

if [[ -n "$unlinked$conflicts" ]]; then
  printf '%s\n' "$unlinked" "$conflicts"
  exit 1
fi
