const issueMarker = "<!-- empluzzed-board-batch -->";
export const BRANCH_PREFIX = "board-batch/";

// Open this week's board batch as a pull request and close last week's if it
// was never merged (this week's batch was probed fresh and supersedes it).
// If the repository does not let Actions open pull requests, leave one issue
// with a link that opens the pull request in one click.
export async function openBoardBatch({ github, context, branch, title, body }) {
  const { owner, repo } = context.repo;
  const open = await github.paginate(github.rest.pulls.list, { owner, repo, state: "open", per_page: 100 });
  const stale = open.filter(pull => pull.head?.ref?.startsWith(BRANCH_PREFIX) && pull.head.ref !== branch);
  let created = null;
  try {
    const existing = open.find(pull => pull.head?.ref === branch);
    created = existing ?? (await github.rest.pulls.create({ owner, repo, head: branch, base: "main", title, body })).data;
  } catch (error) {
    if (error?.status !== 403 && error?.status !== 422) throw error;
    const compare = `${context.serverUrl}/${owner}/${repo}/compare/main...${branch}?expand=1&title=${encodeURIComponent(title)}`;
    const issues = await github.paginate(github.rest.issues.listForRepo, { owner, repo, state: "open", creator: "github-actions[bot]", per_page: 100 });
    const issue = issues.find(item => !item.pull_request && item.body?.includes(issueMarker));
    const issueBody = `${issueMarker}\nThis week's board batch is ready on branch \`${branch}\`. [Open the pull request](${compare}), then merge it.\n\nTo let the workflow open it for you next time: Settings, Actions, General, "Allow GitHub Actions to create and approve pull requests".\n\n${body}`;
    if (issue) await github.rest.issues.update({ owner, repo, issue_number: issue.number, title, body: issueBody });
    else await github.rest.issues.create({ owner, repo, title, body: issueBody });
    return { pull: null, fallback: "issue", closed: [] };
  }
  for (const pull of stale) await github.rest.pulls.update({ owner, repo, pull_number: pull.number, state: "closed" });
  return { pull: created.number, fallback: null, closed: stale.map(pull => pull.number) };
}
