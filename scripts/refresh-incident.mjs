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
    await updateContainmentAlert({ github, context, issues, containment: report.coverage?.containment ?? [] });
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

const containmentMarker = "<!-- empluzzed-coverage-containment -->";
const pacific = iso => new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso));

// One issue per containment incident. Creating it sends a single notification;
// later refreshes edit it silently and the first refresh without set-aside
// employers closes it. A failed refresh leaves it as it is.
export async function updateContainmentAlert({ github, context, issues, containment }) {
  const { owner, repo } = context.repo;
  const existing = issues.find(issue => !issue.pull_request && issue.body?.includes(containmentMarker));
  const run = `[Latest run](${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId})`;
  if (!containment.length) {
    if (existing) await github.rest.issues.update({ owner, repo, issue_number: existing.number, state: "closed", state_reason: "completed",
      body: `${containmentMarker}\nResolved. No employer is set aside any more: the latest refresh passed the coverage check with every employer included.\n\n${run}` });
    return { action: existing ? "closed" : "none" };
  }
  const rows = containment.map(row => `| ${String(row.company).replace(/[\r\n|<>]/g, " ")} | ${row.unexplained} | ${row.restored} | ${row.liveUntil ? pacific(row.liveUntil) : "already removed"} |`);
  const title = `Refresh alert: holding back ${containment.map(row => row.company).join(", ")}`.slice(0, 200);
  const body = [containmentMarker,
    "The refresh is still publishing. These employers lost many listings at once with no explanation, so they are set aside while the rest of the board updates normally.",
    "Their last good listings stay live until the time shown, then leave the board unless a source lists them again.", "",
    "| Employer | Unexplained removals | Kept live | Live until |", "| --- | ---: | ---: | --- |", ...rows, "",
    "Check whether the employer really closed these jobs or a source broke. The \"Largest investigation groups\" table in the run summary lists them.",
    "This issue is edited on each refresh and closes on its own once no employer is set aside.", "", run].join("\n");
  if (existing) await github.rest.issues.update({ owner, repo, issue_number: existing.number, title, body });
  else await github.rest.issues.create({ owner, repo, title, body });
  return { action: existing ? "updated" : "created" };
}
