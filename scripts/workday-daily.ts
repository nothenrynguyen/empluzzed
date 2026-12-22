import { createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { asyncBufferFromFile, parquetMetadataAsync, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { reviewedWorkdaySiteMatcher } from "../lib/ingestion/reviewed-workday-sites";
import { buildWorkdayDaily, mayBeDailyJob, toDailyJob, workdayDailyKey, workdayDailySite, WORKDAY_DAILY_URL, type WorkdayDaily, type WorkdayDailyJob, type WorkdayDailyRow } from "../lib/ingestion/workday-daily";
import type { JobsSnapshot } from "../lib/jobs";

// Once a day: read Stapply's free Workday file and keep only what the hourly
// refresh needs. Pass --file=path to reuse a downloaded copy.
const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, "data/workday-daily.json");
const json = async <T>(file: string) => JSON.parse(await readFile(path.join(root, file), "utf8")) as T;
const now = new Date();

let file = process.argv.find(arg => arg.startsWith("--file="))?.slice(7);
const temporary = path.join(root, ".cache/workday-daily.parquet");
if (!file) {
  await mkdir(path.dirname(temporary), { recursive: true });
  const response = await fetch(WORKDAY_DAILY_URL, { headers: { "user-agent": "empluzzed/0.5" }, signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body) throw new Error(`Workday file: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), createWriteStream(temporary));
  file = temporary;
}

const previous = await json<WorkdayDaily>("data/workday-daily.json").catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return null; throw error; });
const snapshot = await json<JobsSnapshot>("public/jobs.json");
const quarantine = await json<{ jobs: { applyUrl: string }[] }>("data/quarantine.json");
const observations = await json<Record<string, unknown>>("data/trusted-feed-observations.json");
// Every Workday job we publish, hold or see in a feed.
const followed = new Map<string, string>();
const follow = (url: string) => { const key = workdayDailyKey(url); if (key && !followed.has(key)) followed.set(key, url); return key; };
const publishedKeys = new Set(snapshot.jobs.map(job => follow(job.applyUrl)).filter((key): key is string => !!key));
for (const job of [...snapshot.awaitingVerification ?? [], ...quarantine.jobs]) follow(job.applyUrl);
for (const id of Object.keys(observations)) {
  const [, host, site, requisition] = id.split(":");
  follow(`https://${host}/${site}/job/x/x_${requisition}`);
}

const registry = await json<Parameters<typeof toDailyJob>[1]>("data/verified-companies.json");
const trust = await json<Parameters<typeof toDailyJob>[2]>("data/company-trust.json");
const reviewedSite = reviewedWorkdaySiteMatcher(await json("data/workday-boards.json"));

const buffer = await asyncBufferFromFile(file);
const metadata = await parquetMetadataAsync(buffer);
const listed = new Set<string>(), sites = new Set<string>(), tenants = new Map<string, number>();
const jobs = new Map<string, WorkdayDailyJob>();
let datasetAt = "", rowStart = 0;
for (const group of metadata.row_groups) {
  const rowEnd = rowStart + Number(group.num_rows);
  const read = (columns: string[]) => parquetReadObjects({ file: buffer, metadata, compressors, columns, rowStart, rowEnd });
  const rows = await read(["url", "title", "company", "location", "country_iso", "posted_at", "is_stale", "employment_type", "commitment", "fetched_at"]) as (WorkdayDailyRow & { fetched_at: string })[];
  const wanted: number[] = [];
  rows.forEach((row, index) => {
    if (row.fetched_at > datasetAt) datasetAt = row.fetched_at;
    const site = workdayDailySite(row.url);
    if (!site) return;
    sites.add(site);
    const tenant = site.split(".")[0];
    tenants.set(tenant, (tenants.get(tenant) ?? 0) + 1);
    const key = workdayDailyKey(row.url);
    if (key && !row.is_stale && followed.has(key)) listed.add(key);
    if (mayBeDailyJob(row, now, publishedKeys)) wanted.push(index);
  });
  if (wanted.length) {
    const descriptions = await read(["description"]) as { description: string | null }[];
    for (const index of wanted) {
      const job = toDailyJob({ ...rows[index], description: descriptions[index].description }, registry, trust, reviewedSite);
      const key = job && workdayDailyKey(job.applyUrl);
      if (key && !jobs.has(key)) jobs.set(key, job);
    }
  }
  rowStart = rowEnd;
}

const daily = buildWorkdayDaily({ previous, datasetAt: new Date(datasetAt).toISOString(), rows: rowStart, now, followed, listed, tenants, sites, jobs: [...jobs.values()] });
// One job per line keeps the daily commit readable and small.
const { jobs: rows, ...head } = daily;
const text = `${JSON.stringify(head).slice(0, -1)},"jobs":[\n${rows.map(row => JSON.stringify(row)).join(",\n")}\n]}\n`;
await writeFile(`${output}.tmp`, text);
await rename(`${output}.tmp`, output);
await rm(temporary, { force: true });
console.log(`Workday file ${daily.datasetAt}: ${daily.rows} rows, ${rows.length} matching jobs (${rows.filter(row => row.category === "New grad").length} full-time), ${daily.listed.length} followed jobs listed, ${Object.keys(daily.absent).length} missing.`);
