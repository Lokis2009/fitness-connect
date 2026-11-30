---
name: pre-pr-review
description: Review a fitness-connect branch before it becomes a pull request (merge request), fix what the review finds, and only then push and open the PR. Runs the same checks CI runs (status, contract, affected lint, build, tests with coverage, prod-bundle check), has a fresh subagent review the diff for bugs, missing tests and repo-rule breaks (fc-* only, design tokens, Angular rules, test-first commits), and blocks the PR while blocking findings remain. Use it whenever the user wants to open, create, raise or submit a PR or MR, says "ready for review", "ship this branch", "let's make a PR", "review before PR", or finishes a workstream and is about to share it, even if they do not ask for a review.
---

# Review before opening a pull request

The repo is on GitHub, so the "MR" is a pull request against `main`. The point of this skill is that a PR never opens with problems CI or a reviewer would catch in the first minute: run CI's checks locally, get a second pair of eyes on the diff, fix what is real, and only then push.

Steps run in order. Steps 1 to 5 are local and safe to repeat. Step 6 is the only outward-facing one and needs the user's go-ahead.

## 1. Pin down the branch

- `git branch --show-current`. On `main`, stop: the work needs a workstream branch (`<type>/<short-topic>`, see `.claude/rules/workflow.md`) before it can be a PR. Offer to create one and move the commits there.
- Uncommitted changes: the PR contains only commits, and the checks compare committed history. Show `git status --short` and ask whether to commit them (following the workflow rules: one logical step per commit, Angular-style message, stage by name) or leave them out. Do not stash silently. To leave them out, set them aside with a tagged stash and restore that exact entry afterwards, because the stash stack is shared with other worktrees and sessions:
  ```bash
  git stash push -u -m "pre-pr-review-<branch>"
  git stash list --format='%H %gs' | grep pre-pr-review-<branch>   # note the SHA
  # ... run the review and checks ...
  git stash apply <sha>   # then drop that entry, finding its stash@{n} by the tag
  ```
  Never `git stash pop` (it may pop another session's entry), and never a WIP commit (it would end up in the PR).
- Base is `origin/main` unless the user names another branch. `git fetch origin main`, then list what the PR will contain:
  ```bash
  git log --reverse --format='%h %s' origin/main..HEAD
  git diff --stat origin/main...HEAD
  ```
  Nothing ahead of `origin/main` means there is nothing to review; say so and stop.
- `gh pr view --json number,url,state` tells you whether this branch already has an open PR. If it does, this run updates it (push in step 6) instead of creating a second one.

## 2. Run the CI checks

```bash
bash .claude/skills/pre-pr-review/scripts/run-checks.sh
```

It mirrors `.github/workflows/ci.yml` for the commits on this branch: hook and tool tests (when those paths changed), `status:check`, contract lint and generated-types drift (when the contract changed), `nx affected -t lint build`, `check:prod-bundles`, `nx affected -t test --coverage`. Every check runs even after a failure, then it prints a PASS/FAIL/SKIP table and the log path for each failure. It takes a few minutes, so run it in the background and start step 3 while it runs.

The e2e suite is skipped by default because it needs Postgres and Redis. Add `--e2e` if the branch changes user flows and `pnpm dev:infra` is up (or the user asks); otherwise note in the PR that e2e is left to CI.

The script gives the tests the same database, Redis and JWT settings CI uses. The API integration specs also need Postgres and Redis running; when they are down the script says so at the top and tags an `affected-test` failure with it. In that case start them (`pnpm dev:infra`, with the user's OK if Docker is not already running) and re-run before judging the failure. If infra cannot be started, check the log: failures only in `*.int.spec.ts` with connection errors are an environment gap, not a finding; say so in the PR's review section instead of blocking.

Every other FAIL is a blocking finding. Read its log and find the cause; do not re-run hoping it passes.

## 3. Get an independent review

Start a subagent (general-purpose) so the review comes from eyes that did not write the code. Give it:

- the path `.claude/skills/pre-pr-review/references/review-checklist.md` and the instruction to follow it,
- the base and head (`origin/main` merge base and `HEAD`),
- one or two sentences on what the branch is meant to do (from the commits, the linked plan in `docs/plans/`, or this session), so it can judge intent, not just code.

Do not give it your opinion of the code or a list of things you already fixed. A reviewer told "this is fine" finds less.

## 4. Verify, then sort the findings

Reviewers produce false positives. Before acting on a finding, open the cited `path:line` and check that the claimed failure can actually happen. Drop what does not hold up and say why in one line. Then sort what is left:

- **blocking**: CI failures from step 2, and verified blocking findings from step 3.
- **should-fix**: verified real defects with limited impact.
- **nit**: optional; mention them, do not fix unless trivial and the user wants it.

Show the user the sorted list before changing code, compact: severity, `path:line`, one-line claim. If there are no blocking or should-fix findings, say so and go to step 6.

## 5. Fix, commit, re-check

Fix blocking and should-fix findings unless the user says to skip one. The workflow rules still apply to fixes:

- A bug fix starts with a test that reproduces it: a `test(<scope>): ...` commit (red), then a `fix(<scope>): ...` commit (green).
- Rule fixes that are not behaviour (a token instead of a raw color, removing `standalone: true`) can be one `refactor` or `fix` commit.
- Missing tests for behaviour that already works: one `test(<scope>): ...` commit.
- One logical fix per commit, scope is the Nx project, stage by name, no `--amend`, no `--no-verify`. If the commit guard blocks a commit, fix the cause.
- Fix forward with new commits; do not rewrite existing history (rebase, reset, re-commit, squash) unless the user asks. A finding about the history itself, such as a feature and its test landing in one commit, is reported and listed in the PR under "Known issues"; the next work follows the rule. Rewriting commits the user made surprises them, and on a pushed branch it needs a force-push, which the workflow forbids.
- A rule break that would need the rule weakened to pass (disabling `no-restricted-syntax`, lowering coverage) is never the fix. Add the missing shared component or the missing test instead.

After the fixes, run `run-checks.sh` again. If the fixes were more than small and local, run the review subagent again on the new range too. Loop until no blocking findings remain.

**The gate.** While a blocking finding remains, do not push and do not open the PR. Report what is left and why it is still blocking. The user may waive a specific finding ("open it anyway, the e2e flake is known"); record each waived finding in the PR description under "Known issues" so the reviewer sees it. A general "just open it" in the original request is not a waiver of findings it did not know about; ask.

## 6. Push and open the PR

Show the user the PR title and body below and ask for the go-ahead. Pushing publishes the branch, so it needs a yes in this conversation, unless the user's request already said to open the PR once the review is clean.

**Title**: Angular style, like a commit header: `<type>(<scope>): <subject>`, describing the whole branch (for example `feat(trainer-web): add client list page`). With several scopes, use the main one or `repo`.

**Body**: the repo's `.github/pull_request_template.md` filled in, plus a review section:

```markdown
## Summary

<What changed and why, 2 to 5 sentences. Link the plan, PRD or decision doc if there is one.>

## Checklist

- [x] `status/status.yaml` updated if this starts, finishes, blocks or re-scopes a workstream, or changes an open question
- [x] `pnpm status:generate` run and `STATUS.md` committed (`pnpm status:check` passes)

## Pre-PR review

- Checks run locally: <list PASS checks>; skipped: <e2e and why>
- Review findings fixed: <n> (<short list with commit hashes>)
- Known issues: <waived findings with reason, or "none">

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

Tick a checklist box only when it is true for this branch; if the branch does not touch a workstream, leave the box unticked and add "(not applicable)".

If the branch changes where a workstream stands and `status/status.yaml` was not updated, that is a should-fix finding from step 4: use the `update-status` skill to add the commit before pushing, rather than ticking the box.

Then:

```bash
git push -u origin HEAD
gh pr create --base main --title "<title>" --body-file <file with the body>
```

Write the body to a file in the scratchpad rather than inline, so quoting cannot mangle it. When a PR already exists, push only, and update the body with `gh pr edit --body-file` if the review section changed.

Never merge the PR and never enable auto-merge. Report the PR URL.

## Reporting back

End with a short report: checks (pass/fail/skip), findings by severity with what happened to each (fixed in `<hash>`, dropped as false positive, waived), and the PR URL or the reason it was not opened.
