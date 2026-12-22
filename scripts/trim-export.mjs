// public/jobs.json repeats internships.json and fulltime.json and no page loads
// it. Scripts read it from the repository, so it is left out of the export:
// every hourly deployment is stored for a week against a 10 GB free allowance.
import { rm } from "node:fs/promises";

await rm("out/jobs.json", { force: true });
