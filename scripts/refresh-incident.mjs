const marker = "<!-- empluzzed-refresh-incident -->";

// Edit one issue, without posting a new notification comment on every retry.
// Only a failed refresh keeps an incident open. Source warnings on a refresh
// that published (some boards down, jobs held for verification) are normal and
// go in the weekly health report instead, so this issue only means "act now".
// A skipped refresh must never resolve an incident using an old report.
export async function updateRefreshIncident({ github, context, conclusion, report, changes }) {
  if (conclusion === "skipped") return { action: "skipped" };
  const failed = conclusion !== "success";
  if (!failed && (!report?.completedAt || !changes?.availability)) throw new Error("Missing current refresh diagnostics");
  const { owner, repo } = context.repo;
  const issues = await github.paginate(github.rest.issues.listForRepo, { owner, repo, state: "open", creator: "github-actions[bot]", per_page: 100 });
  const existing = issues.find(issue => !issue.pull_request && issue.body?.includes(marker));
  if (!failed) {
    if (existing) await github.rest.issues.update({ owner, repo, issue_number: existing.number,
      state: "closed", state_reason: "completed", body: `${marker}\nRefresh recovered. The latest refresh published ${changes.availability.current} current listings. Source warnings are summarized in the weekly health report.\n\n[Verified run](${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId})` });
    return { action: existing ? "closed" : "healthy" };
  }
  const title = "Refresh incident: publication failed";
  const body = `${marker}\nThe refresh failed. Check the linked run for the failing step. Publication is not confirmed.\n\nThis single issue is updated while refreshes keep failing and closes after the next refresh that publishes. Repeated retries do not create comments or new issues.\n\n[Latest run](${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId})`;
  if (existing) await github.rest.issues.update({ owner, repo, issue_number: existing.number, title, body });
  else await github.rest.issues.create({ owner, repo, title, body });
  return { action: existing ? "updated" : "created" };
}
