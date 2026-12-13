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

The "Empluzzed Weekly Review and Plan" scheduled task runs Mondays at 9:04 am Pacific and opens a new thread in the Claude project. It compares the Scoreboard with the week before: verified jobs, held jobs, new boards, visitors and search visits. It names which item caused each change, says whether Next should be re-ordered, and proposes the next item with a short file plan. It waits for the owner's approval before writing code or editing the roadmap. Keep dated notes in `docs/COVERAGE_<date>.md` only when there is something worth keeping.

The **Weekly health report** GitHub workflow runs at 9:00 am Pacific every Monday, before the review. It opens one issue whose title says whether anything needs the owner ([thresholds](../scripts/health-report.mjs)). Single broken sources below those thresholds can wait for a weekly pass instead of an immediate fix.

Between reviews, work continues item by item in project threads, so there is no daily kickoff.

## Rules that always apply

- Zero cost: see [COST_POLICY.md](../COST_POLICY.md).
- Quality gates and evidence rules are never loosened to raise counts.
- No production change, secret change, or Cloudflare or Vercel setting change without the owner's go.
- Owner-facing times are in Pacific time. Stored data stays in UTC.
