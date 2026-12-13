const marker = "<!-- empluzzed-weekly-health -->";

// One new issue a week (one notification), and last week's report is closed so
// only the current one stays open.
export async function publishWeeklyHealth({ github, context, title, body }) {
  const { owner, repo } = context.repo;
  const issues = await github.paginate(github.rest.issues.listForRepo, { owner, repo, state: "open", creator: "github-actions[bot]", per_page: 100 });
  const previous = issues.filter(issue => !issue.pull_request && issue.body?.includes(marker));
  const created = await github.rest.issues.create({ owner, repo, title, body: `${marker}\n${body}\n\n[Report run](${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId})` });
  for (const issue of previous) await github.rest.issues.update({ owner, repo, issue_number: issue.number, state: "closed", state_reason: "completed" });
  return { created: created?.data?.number ?? null, closed: previous.map(issue => issue.number) };
}

export function weeklyHealthTitle(date, needsCount) {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" }).format(date);
  return `Weekly health ${day}: ${needsCount ? `${needsCount} thing${needsCount === 1 ? "" : "s"} need${needsCount === 1 ? "s" : ""} you` : "nothing needs you"}`;
}
