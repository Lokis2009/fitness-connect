#!/usr/bin/env bash
# Runs locally what CI (.github/workflows/ci.yml) runs on a pull request, for the commits
# between the merge base with the target branch and HEAD. Every check runs even when an
# earlier one fails, so one pass shows everything. Prints a PASS/FAIL/SKIP table at the end
# and keeps each check's full output in the log directory.
#
# The test step gets the same DATABASE_URL, REDIS_URL and JWT_DEV_SECRET values CI sets
# (they match docker-compose.yml) unless the caller already set them. The API integration
# specs need Postgres and Redis running (pnpm dev:infra); when they are not reachable, a
# test failure is labelled as possibly caused by that.
#
# Usage: run-checks.sh [--base <ref>] [--logs <dir>] [--e2e]
#   --base  target branch to compare against (default: origin/main)
#   --logs  where to write one log per check (default: a new temp dir)
#   --e2e   also run the Playwright e2e suite (needs Postgres and Redis up: pnpm dev:infra)
# Exit code: 0 when nothing failed, 1 otherwise, 2 on bad usage or dirty tree.

set -uo pipefail

base_ref="origin/main"
logs=""
run_e2e=0
while [ $# -gt 0 ]; do
  case "$1" in
    --base) base_ref="$2"; shift 2 ;;
    --logs) logs="$2"; shift 2 ;;
    --e2e) run_e2e=1; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

cd "$(git rev-parse --show-toplevel)" || exit 2

if [ -n "$(git status --porcelain)" ]; then
  echo "The working tree has uncommitted changes. Commit or set them aside first:" >&2
  echo "the checks compare committed history, which is what the pull request will contain." >&2
  git status --short >&2
  exit 2
fi

if [ "$base_ref" = "origin/main" ]; then
  git fetch --quiet origin main || echo "warning: could not fetch origin/main, using the local copy" >&2
fi

base_sha=$(git merge-base "$base_ref" HEAD) || { echo "no merge base with $base_ref" >&2; exit 2; }
head_sha=$(git rev-parse HEAD)
logs=${logs:-$(mktemp -d -t pre-pr-checks)}
mkdir -p "$logs"

changed=$(git diff --name-only "$base_sha" "$head_sha")
# A here-string, not a pipe: with pipefail, grep -q exiting early can SIGPIPE the writer
# and turn a match into a failure.
touches() { grep -qE "$1" <<<"$changed"; }

# Same values as the env block in .github/workflows/ci.yml.
export DATABASE_URL="${DATABASE_URL:-postgres://fitness:fitness@localhost:5432/fitness_connect}"
export REDIS_URL="${REDIS_URL:-redis://localhost:6379}"
export JWT_DEV_SECRET="${JWT_DEV_SECRET:-ci-only-secret-of-at-least-32-characters}"
port_open() { nc -z -w 2 localhost "$1" >/dev/null 2>&1; }
if port_open 5432 && port_open 6379; then infra_up=1; else infra_up=0; fi

results=()
failed=0

run() { # run <name> <command...>
  local name="$1"; shift
  local log="$logs/$name.log"
  printf '%-24s ... ' "$name"
  if "$@" >"$log" 2>&1; then
    echo PASS; results+=("PASS  $name")
  else
    echo FAIL; results+=("FAIL  $name  (log: $log)"); failed=1
  fi
}
skip() { echo "$(printf '%-24s' "$1") ... SKIP ($2)"; results+=("SKIP  $1  ($2)"); }

echo "Base: $base_ref @ ${base_sha:0:8}   Head: $(git branch --show-current) @ ${head_sha:0:8}"
echo "Changed files: $(grep -c . <<<"$changed")   Logs: $logs"
if [ "$infra_up" = 0 ]; then
  echo "Postgres or Redis is not reachable on localhost: API integration specs will fail. Start them with: pnpm dev:infra"
fi
echo

if touches '^\.claude/hooks/'; then run hooks-tests pnpm test:hooks; else skip hooks-tests "no change in .claude/hooks"; fi
if touches '^tools/'; then run tools-tests pnpm test:tools; else skip tools-tests "no change in tools/"; fi
run status-check pnpm status:check

if touches '^libs/shared/api-contract/'; then
  run contract-lint pnpm contract:lint
  run contract-types bash -c 'pnpm contract:types && git diff --exit-code -- libs/shared/api-contract/src/generated'
else
  skip contract-lint "contract unchanged"
  skip contract-types "contract unchanged"
fi

run affected-lint-build pnpm nx affected -t lint build --base="$base_sha" --head="$head_sha"
run prod-bundles pnpm check:prod-bundles
run affected-test pnpm nx affected -t test --coverage --base="$base_sha" --head="$head_sha"
if [ "$infra_up" = 0 ] && [[ "${results[${#results[@]}-1]}" == FAIL* ]]; then
  results[${#results[@]}-1]+="  [Postgres/Redis down: may be infra, not code; run pnpm dev:infra and re-run]"
fi

if [ "$run_e2e" = 1 ]; then
  run e2e pnpm nx e2e e2e
else
  skip e2e "not requested, CI runs it; locally needs pnpm dev:infra"
fi

# contract:types may rewrite generated files; leave the tree as we found it.
git checkout -- libs/shared/api-contract/src/generated 2>/dev/null || true

echo
echo "Summary"
printf '  %s\n' "${results[@]}"
exit "$failed"
