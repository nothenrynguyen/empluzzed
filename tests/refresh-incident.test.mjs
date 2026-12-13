import { test } from "node:test";
import assert from "node:assert/strict";
import { updateRefreshIncident } from "../scripts/refresh-incident.mjs";

function fakeGithub() {
  const issues = [], calls = [];
  const github = { paginate: async () => issues.filter(issue => issue.state !== "closed"), rest: { issues: {
    listForRepo: () => {}, create: async data => { calls.push(["create", data]); issues.push({ number: 17, ...data }); },
    update: async data => { calls.push(["update", data]); Object.assign(issues[0], data); },
  } } };
  return { github, calls };
}

const context = { repo: { owner: "owner", repo: "repo" }, serverUrl: "https://github.com", runId: 1 };
const degraded = { conclusion: "success", report: { completedAt: new Date().toISOString(), status: "degraded" },
  changes: { availability: { current: 5200, awaitingVerification: 617 } } };

test("a degraded refresh that published opens no incident", async () => {
  const { github, calls } = fakeGithub();
  assert.equal((await updateRefreshIncident({ github, context, ...degraded })).action, "healthy");
  assert.equal(calls.length, 0);
});

test("refresh incident opens on failure, updates without comments, closes on any published refresh and ignores skipped runs", async () => {
  const { github, calls } = fakeGithub();
  const failure = { github, context, conclusion: "failure", report: null, changes: null };
  assert.equal((await updateRefreshIncident(failure)).action, "created");
  assert.equal((await updateRefreshIncident(failure)).action, "updated");
  assert.equal(calls.filter(([method]) => method === "create").length, 1);
  assert.match(calls[0][1].title, /publication failed/);
  assert.equal((await updateRefreshIncident({ ...failure, conclusion: "skipped" })).action, "skipped");
  assert.equal(calls.length, 2);
  assert.equal((await updateRefreshIncident({ github, context, ...degraded })).action, "closed");
  assert.equal(calls.at(-1)[1].state, "closed");
  assert.match(calls.at(-1)[1].body, /5200 current listings/);
});

test("a successful run with missing diagnostics cannot close an incident", async () => {
  await assert.rejects(updateRefreshIncident({ conclusion: "success" }), /Missing current refresh diagnostics/);
});
