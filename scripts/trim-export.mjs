// Every hourly deployment is stored for a week against a 10 GB free allowance,
// so files no visitor needs are left out of the export.
import { readdir, rm } from "node:fs/promises";
import path from "node:path";

// Repeats internships.json and fulltime.json, and no page loads it. Scripts read it from the repository.
await rm("out/jobs.json", { force: true });

// Next writes each page's content again as client navigation data (<slug>.txt and a <slug>/ folder of
// segments), more than doubling its size. Company and role pages are linked with plain anchors, so they
// load as HTML. If the router ever asks for the missing data, it falls back to a full page load.
for (const section of ["companies", "roles"]) {
  const folder = path.join("out", section);
  const entries = await readdir(folder, { withFileTypes: true });
  const slugs = new Set(entries.filter((entry) => entry.isFile() && entry.name.endsWith(".html")).map((entry) => entry.name.slice(0, -5)));
  if (!slugs.size) throw new Error(`No ${section} pages in the export`);
  await Promise.all([...slugs].flatMap((slug) => [
    rm(path.join(folder, `${slug}.txt`), { force: true }),
    rm(path.join(folder, slug), { recursive: true, force: true }),
  ]));
}
