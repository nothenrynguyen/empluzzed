# Workflow: from roadmap item to verified result

This is the loop for every item in [ROADMAP.md](../ROADMAP.md). It is written for the owner and for Claude sessions working on the project. Times for the owner are in Pacific time.

## The loop

1. **Pick.** Take the top unchecked item in **Now**. If Now is empty, promote the top item from **Next** and write its done-when line first. One item at a time, two at most.
2. **Plan.** Post a short plan to the owner: what changes, which files, how the result will be measured, and anything that needs approval (production config, secrets, Cloudflare or Vercel settings, raising a cap). Wait for a go on anything that cannot be undone.
3. **Build.** Work on a branch. Run `npm test`, `npm run typecheck` and `npm run lint` before opening the PR.
4. **PR.** Open one PR per item. The description says what changed, the local checks, and the hosted result we expect to see. Update ROADMAP.md (status line or checkbox) and docs/ACTIVE_TASKS.md in the same PR.
5. **Verify after merge.** Wait for a real hourly refresh (or deployment) and compare its numbers with the done-when line. Record the run link and the numbers in the item's evidence note.
6. **Close.** If the done-when line is met, check the box with the date and evidence link. If not, leave it unchecked with a one-line status and the next step. Update the Scoreboard if the numbers moved.

## Weekly review (replaces C8)

Once a week, compare the Scoreboard with the week before: verified jobs, held jobs, new boards, visitors and search visits. Write down which item caused each change, re-order Next if the evidence says so, and post a short summary to the owner with the proposed next item. Keep dated notes in `docs/COVERAGE_<date>.md` only when there is something worth keeping.

## Daily kickoff

The "Empluzzed Morning Build Plan" scheduled task (weekdays, 9:04 am Pacific) reads this roadmap and proposes the top item with a short file plan. It waits for the owner's approval before writing code.

## Rules that always apply

- Zero cost: see [COST_POLICY.md](../COST_POLICY.md).
- Quality gates and evidence rules are never loosened to raise counts.
- No production change, secret change, or Cloudflare or Vercel setting change without the owner's go.
- Owner-facing times are in Pacific time. Stored data stays in UTC.
