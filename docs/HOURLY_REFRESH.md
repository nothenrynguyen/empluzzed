# Hourly job refreshes

The site keeps its hourly-update wording. The collection pipeline still runs on
standard GitHub-hosted Ubuntu runners in the public `nothenrynguyen/empluzzed`
repository. Cloudflare supplies the primary clock, not job collection or storage.

## Schedule and duplicate protection

- Worker: `empluzzed-refresh`, source `workers/refresh/`.
- Cron: `17,37,57 * * * *` in UTC. Minute offsets remain the same in all timezones.
- At :17, check the repository snapshot and start `sync-jobs.yml` if this hour's
  snapshot is missing. At :37 and :57, check again. Allow at most two Cloudflare
  dispatches for the same hourly slot, providing one retry.
- A queued/running workflow suppresses another dispatch. Existing workflow
  concurrency serializes source-maintenance and job-refresh writes.
- A workflow run still listed as active 45 minutes after creation is treated as
  lost (every job times out within 15 minutes). The Worker tries to cancel it,
  ignores a refusal, and dispatches as if it were absent. On December 7, 2026
  GitHub left one manual run "queued" with no job from 11:17 am PST; its cancel
  API answered 409 ("not queued yet"), and the Worker skipped every hour behind it
  until a manual dispatch at 4:24 pm PST.
- `refresh_slot` identifies the target UTC hour in the workflow's run name.
  Checkout uses the current `main` when the job starts. A freshness guard then
  skips a queued duplicate whose target snapshot has already been generated.
- GitHub's existing hourly :17 schedule remains as a fallback. Its freshness guard
  skips ingestion if a snapshot was generated within the preceding 45 minutes.
  Manual dispatch with an empty slot remains an unconditional refresh.
- When GitHub already has a new snapshot but production does not, the checker
  reports a publication failure instead of repeatedly calling employer sources.
  Inspect the deployment before rerunning ingestion.
- An unsuccessful Cron invocation is visible in Cloudflare's Cron event history.
  No email, SMS, external notification service, database, or persistent log store
  is provisioned by this change.

Hourly triggering improves reliability but cannot guarantee exact execution or
publication time. GitHub queues, source outages, deployment failures, credential
expiry, provider outages and exhausted free quotas can still delay updates.

## Blocked refresh recovery

The coverage safeguard rejects large unexplained losses and keeps the last
published snapshot live. A blocked run now preserves six observation/state files:
generic listing checks, scoped listing checks, source-verification targets,
accepted Workday continuity, Workday retry schedules and employer-recovery state.
Its failure commit explicitly excludes public snapshots and accepted reports.
Persisting an observation does not renew its timestamp or bypass admission.

Scoped positive evidence is due for renewal after 12 hours and still expires
after 24 hours. Source and employer checks share the existing 150-slot budget;
each queue reserves 80% of its share for published listings when enough are due,
with a discovery share and reuse of spare capacity. Checks for an identical URL
share their request. Workday host pauses apply to generic, scoped and original
link recovery checks as well as the main collector. A new 401/403/429 stops
queued secondary requests to that host and preserves the pause for later runs.

A feed that loads normally but no longer lists an employer at all has withdrawn
that employer; its jobs are recorded as `withdrawn-by-source` and do not count
as unexplained (December 19, 2026). Failed or empty feeds and large drops still
block.

When the guard would still block, the refresh first tries containment
(December 19, 2026, `planContainment` in `lib/ingestion/coverage-guard.ts`). It
sets aside the employers with the most unexplained removals, up to three, and
the rest of the board must then pass the unchanged guard on its own. A set-aside
employer's last good listings stay live for 72 hours after their last positive
verification, then leave the board unless a source lists them again; held or
already-stale listings are not put back. Containment is refused, and the run
blocks as before, when the loss needs more than three employers to explain or
the set-aside employers held more than 15% of the prior board. Failed or empty
sources keep using last-known-good recovery and outage holds. A contained run
publishes, records the employers under `coverage.containment` in
`data/refresh-report.json`, and opens one "Refresh alert: holding back ..." issue
(one notification). Later refreshes edit it silently, and it closes itself on
the first refresh with nothing set aside. A run that still blocks keeps failing
and GitHub still sends its usual failure email for each failed run.

### Brief feed outages

Job feeds are read from GitHub, which sometimes answers 503 for a moment
(December 28, 2026). A feed that times out, drops the connection or answers 5xx
is read again after 3 and 12 seconds; other answers are final. A feed that still
fails is treated as an outage, and its jobs follow the recovery and hold rules
above. If every feed fails, the refresh stops with "All N job feeds failed",
keeps the published snapshot, and the :37 check retries.

The retained-board limit counts only boards no feed has named for 3 days, so a
feed outage cannot trip it. "Unproven outage hold" now names the job it rejected.

Inspect the `blocked-coverage` artifact for proposed removals, provider failures,
verification totals and scoped queue progress. Confirm that the failure-state
commit contains only the observation files. Recovery is complete only after a
guard-passing refresh publishes a new snapshot and production files match it.
See [November 17 investigation and repair](REFRESH_FAILURES_2026-11-17.md).

## Open tabs

The board checks `/summary.json` every five minutes while visible and immediately
when a hidden tab becomes visible. It only downloads its collection when the
summary timestamp advances. It preserves the last loaded jobs on errors, avoids
overlapping requests, and aborts outstanding work on unmount. Saved jobs, filters
and application records remain in the browser.

## Cost and access review (October 26, 2026)

The owner requested this deployment and explicitly required no payments.

- Workers Free includes 100,000 requests per day and 5 Cron Trigger definitions
  per account. One Cron expression here generates 72 scheduled checks per day,
  with at most four small outbound requests per invocation. No KV, D1, Durable
  Objects, queue, paid plan, domain or payment method is needed for this Worker.
  The existing analytics Worker is separate.
- Keep the account on Workers Free. Its request and CPU limits fail with errors
  instead of buying extra usage. Shared account quotas still apply. The Worker
  does not attempt automatic upgrades or use any paid API.
- Standard GitHub-hosted runners are free for this public repository. Retain
  the bounded 15-minute job timeout (increased October 30 to reserve publication
  recovery time). Do not switch to a private repository or
  paid runner without reviewing the cost policy.
- Vercel Hobby documents 100 deployments/day and 6,000 build minutes/month.
  Normally there is one data publication per hour (24/day, 720 to 744/month).
  Other project/account activity shares those allowances. Retry and fallback
  guards reduce duplicate source work; this is not a reservation of deployment
  capacity. Keep Hobby and do not enable paid overages or upgrades.
- Only public snapshot timestamps and workflow status are read. No visitor or
  application information is sent to Cloudflare by the scheduler.
- Use a dedicated fine-grained GitHub token restricted to `app-expo`, with only
  Actions read/write and GitHub's required Metadata read permission. Store it as
  the Worker secret `GITHUB_ACTIONS_TOKEN`. It can start workflows but cannot
  modify repository source directly. Never reuse the owner's general Git login
  credential, put a token in a URL, or put it in frontend configuration.
- The Worker has no public HTTP route, workers.dev endpoint or preview URL.
  Its code only contacts fixed GitHub and production snapshot URLs. Credentials
  are sent only to `api.github.com`, with redirects refused.

Official references:

- [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Workers limits and cap behavior](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Free entry, no card required](https://www.cloudflare.com/plans/developer-platform/)
- [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- [GitHub scheduler limitations](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows)
- [Workflow dispatch permission](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)
- [Vercel Hobby limits](https://vercel.com/docs/plans/hobby)

## Deployment and recovery

1. Verify the intended Cloudflare account is Workers Free with no payment method.
   Do not treat successful Wrangler login as proof of billing configuration.
2. Publish the workflow input/guard changes on `main` before enabling the Worker.
3. With pinned Wrangler `4.151.3`, deploy `workers/refresh/wrangler.jsonc` disabled.
4. Upload `GITHUB_ACTIONS_TOKEN` through Wrangler's stdin secret upload. Read it
   from an ignored local file, never from a literal shell argument or chat. Local
   `.cache/` and `workers/refresh/.dev.vars*` are ignored.
5. Set `SCHEDULER_ENABLED` to `true`, redeploy, and verify the remote schedule.
   Cloudflare documents up to 15 minutes for Cron changes to propagate.
6. Test one real dispatch with the slot input, inspect the Actions run, check the
   generated data commit, and verify both `/summary.json` and `/internships.json`
   on production advance. Verify a second check skips the fresh snapshot. Then
   observe a real scheduled Cloudflare invocation and its GitHub run.
7. Record activation receipts below. Code/tests alone do not prove live activation.

If a replacement token has an expiration, replace it before expiry through the
same secret upload; revoke superseded tokens after testing. The owner selected
a non-expiring token for this activation, so no monthly renewal is required.
Never add broader permissions
to work around an authentication error. To stop external dispatches, change
`SCHEDULER_ENABLED` to `false` and redeploy. GitHub's backup schedule continues.

## Activation receipt

- October 26, 2026: implementation commit `bf10067` published on `main`. All 107
  tests, ESLint, the production static-export build, and Wrangler's dry run passed.
- Vercel reported deployment success for `bf10067`. The production internship
  page serves the bundle containing summary polling, tab-visibility handling,
  request cleanup, and the corrected separator.
- Worker `empluzzed-refresh` uploaded with version
  `6878f67e-4919-4ec3-b594-e74e97cd9432`; remote Cron is
  `17,37,57 * * * *`. `SCHEDULER_ENABLED=false` keeps dispatches disabled pending
  the dedicated GitHub Actions secret.
- The owner confirmed that no credit card was added. Wrangler authenticated to
  the intended personal Cloudflare account. Its OAuth token cannot inspect
  billing subscriptions (403); no billing change, paid plan, or payment method
  was enabled by this implementation.
- The owner supplied a non-expiring, dedicated fine-grained token. The GitHub
  API reported no expiration and accepted a real workflow dispatch (204).
  `GITHUB_ACTIONS_TOKEN` was uploaded directly to Cloudflare's Worker secret
  storage without appearing in source, command arguments, or output.
- The scheduler is now enabled. Active Worker version:
  `cfc9a2a0-ca58-4d41-8b03-96fe9abf1752`. A local Cloudflare scheduled-handler
  invocation completed with HTTP 200 against the live freshness dependencies.
  This runtime check caught and corrected Workers' unsupported `redirect:error`
  mode; manual redirects plus explicit non-2xx rejection preserve the credential
  boundary. All 108 tests and the production build pass after the correction.
- Verification dispatch [40431166860](https://github.com/nothenrynguyen/app-expo/actions/runs/40431166860)
  completed successfully with an already-generated slot, testing the workflow
  input and duplicate-suppression path without repeating employer ingestion.
- Cloudflare's automatic :17 invocation on October 26 at approximately 6:17 p.m.
  Pacific completed with `outcome=ok`, no exceptions, and 3 ms CPU time. It
  dispatched [40431713022](https://github.com/nothenrynguyen/app-expo/actions/runs/40431713022)
  for slot `2026-10-27T01:17:00.000Z`; GitHub created the run at 01:17:40 UTC.
  The run completed successfully at 01:20:50 UTC and published data commit
  `ebd10248ca150f0bdd749cc3d0e28d3a5322e545`.
- Both production `/summary.json` and `/internships.json` advanced to
  `generatedAt=2026-10-27T01:20:43.398Z` (October 26, 6:20 p.m. Pacific).
  A subsequent local scheduled-handler check returned 200 without creating
  another workflow run, confirming fresh-hour suppression against live data.
- Activation is verified from Cloudflare Cron through GitHub ingestion and
  publication to the production snapshots. Provider outages and free caps can
  still delay future runs; no exact hourly completion SLA is implied.

## Repository rename repair, November 25, 2026

The canonical repository is now `nothenrynguyen/empluzzed`. The old API workflow address returns 301 and is correctly rejected by the scheduler's redirect boundary. Implementation `9efebe17` updates only its fixed repository target; schedule, credentials, retry cap and free configuration stay intact. Existing Worker `empluzzed-refresh` was deployed at 100% version `6a5d23d4-587c-4f9c-ac3f-079ba288d3fe`. Its normal 04:17 Pacific invocation succeeded with no exceptions and dispatched [45612358363](https://github.com/nothenrynguyen/empluzzed/actions/runs/45612358363). This verifies dispatch recovery, not successful collection or publication. Coverage safety still blocked the preceding retry. See [current investigation and action list](COVERAGE_RELIABILITY_2026-11-25.md).
