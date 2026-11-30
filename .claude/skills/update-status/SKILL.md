---
name: update-status
description: Keep STATUS.md current in fitness-connect. Use whenever a workstream starts, finishes, gets blocked, unblocked or re-scoped; when an open question in Architecture.md section 10 is answered or a new one comes up; when a plan, PRD or decision doc changes status; before opening a pull request; and whenever the user says "update the status", "mark X as done", "record this in STATUS.md", "add a workstream", "we decided X" or similar. Edits status/status.yaml, Architecture.md and doc headers, regenerates STATUS.md, checks it and commits. Use it even when the user does not mention STATUS.md but the work just changed where a workstream stands.
---

# Update the project status

`STATUS.md` is generated. Nobody edits it by hand. It is rendered by `tools/status/generate.mjs` from four sources, so a status change means editing the right source and regenerating:

| What shows in STATUS.md | Source to edit |
|---|---|
| Focus line and Workstreams table | `status/status.yaml` |
| Open questions table | Architecture.md section 10 ("Open questions") |
| Plans, Product requirements, Product decisions tables | `Status:` and `Updated:` lines near the top of each doc in `docs/plans/`, `docs/prd/`, `docs/decisions/` |
| Projects table | `project.json` files (changes by itself, nothing to edit) |

CI runs `pnpm status:check` on every PR and on `main`, so a stale `STATUS.md` fails the build. That is why the edit, the regeneration and the commit belong together.

## Steps

1. **Work out what changed.** Use what the user said and what this session did. If it is unclear which workstream is meant, read `status/status.yaml` and match by name or id; ask only if two workstreams fit equally well. Read the current entry before changing it.
2. **Edit the sources** (sections below). Change only what the news affects; leave other entries alone.
3. **Regenerate and check:**
   ```bash
   pnpm status:generate
   pnpm status:check
   ```
   `generate` validates the yaml (states, required fields, `blockedBy` on blocked items, that every link and `#anchor` exists). If it fails, fix the source and run it again. Never patch `STATUS.md` to make the check pass.
4. **Look at the diff** (`git diff STATUS.md`) and confirm only the expected rows moved. A surprise row usually means someone else's source changed without a regeneration; mention it rather than silently reverting it.
5. **Commit** (section below).

## Workstreams: status/status.yaml

Fields: `id`, `name`, `state`, `summary` are required; `owner`, `next`, `blockedBy`, `links` are optional. States: `done | in-progress | planned | blocked | deferred`.

- **Starting** a workstream: add an entry (or move `planned` to `in-progress`). `id` is kebab-case and unique. Put it near related workstreams; the table keeps yaml order.
- **Finishing**: `state: done`. Remove `next`, or keep it only if a real follow-up remains elsewhere. Update `summary` to say what was delivered, in past or present tense, not what is planned.
- **Progress inside a workstream**: update `next` to the next concrete step. When part of it is done, say so briefly in `next` (for example "GET /admin/users is done; next build the admin page").
- **Blocked**: `state: blocked` plus `blockedBy` (what it waits on). Keep `next` for what happens once it is unblocked. Unblocking: remove `blockedBy`, set the new state.
- **Re-scoped or deferred**: change `summary` and `state`; link the doc that records the decision.
- **Links**: repo-relative paths only, optionally with `#anchor` (GitHub slug of a heading). The generator checks they exist, so link the plan, PRD, design or decision doc that holds the detail.

Writing style for `summary` and `next`: one plain sentence each. Detail goes in the linked doc, not in the yaml. No marketing words, no "successfully", no emoji. Match the voice of the existing entries.

The `focus` line changes only when the user changes the release goal.

## Open questions: Architecture.md section 10

The table there has columns `# | Question | Blocks | Default if unanswered`. STATUS.md lists every row whose question is not struck through.

- **Answering one**: strike the question through and put the answer in the last column, keeping the row and its number (numbers are referenced elsewhere):
  `| 6 | ~~IaC tool~~ | | Resolved: Terraform (D26) |`
  Then record the decision in section 2 ("Decisions") as a new row with the next free `D` number (read the table; numbers are not contiguous, take the highest plus one): `| D26 | Infrastructure as code | Terraform ... | Decided |`. If only part of a question is answered, edit the question text to keep the open part, as row 6 already does for CI.
- **Adding one**: new row with the next free number, what it blocks, and the default used until it is answered.
- Check for other places that cite the question (`grep -rn "open question\|Q[0-9]" docs/` and the related-plan line under the table) and update them if the answer changes them.

## Documents: Status and Updated lines

The generator reads the first 20 lines of each doc in `docs/plans`, `docs/prd` and `docs/decisions`: the `# ` title, a `Status:` line (only its first sentence shows in STATUS.md) and an `Updated:` line.

- Change the first sentence of `Status:` when the doc's state changes (for example `Status: draft.` to `Status: done.`). Keep any sentences after it.
- Set `Updated:` to today's date (`YYYY-MM-DD`) when you change a doc's content or status, if the doc has that line. Add `Updated:` only if the doc's siblings use it.

## Commit

Follow `.claude/rules/workflow.md`:

- Check the branch first (`git branch --show-current`). Never commit on `main` unless the user asked for that in this request. If on `main`, create a branch such as `docs/<short-topic>`. When the status change belongs to an existing workstream branch, commit there so it lands in the same PR as the work.
- Stage by name: `git add status/status.yaml STATUS.md` plus `Architecture.md` or any doc you edited. Never `git add -A`.
- Message: `docs(repo): <imperative, lowercase subject>`, for example `docs(repo): mark GET /admin/users as done in the status`. End with the attribution trailer from the session context.
- Do not push unless asked.

If the user only wants to see the proposed change, show the yaml diff and stop before committing.
