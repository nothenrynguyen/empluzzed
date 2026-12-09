import type { JobsSnapshot } from "./jobs";
import type { BoardType } from "./seo";
import { getJobLocationMetadata } from "./job-location-policy";
import { getJobRoleTags } from "./role-areas";
import { createSnapshotPoller } from "./snapshot-polling";

// Keeps each board's last loaded snapshot for the life of the tab, so switching
// between Internships and Early Career renders the full board at once instead of
// re-downloading and re-parsing several megabytes of JSON on every switch.
const snapshots = new Map<BoardType, JobsSnapshot>();
const pending = new Map<BoardType, Promise<void>>();

export const cachedSnapshot = (type: BoardType) => snapshots.get(type) ?? null;
export const rememberSnapshot = (type: BoardType, snapshot: JobsSnapshot) => { snapshots.set(type, snapshot); };
/** Resolves when an in-flight prefetch for this board finishes, if one is running. */
export const pendingSnapshot = (type: BoardType) => pending.get(type);

/** Loads a board in the background (once per tab) so the first switch to it is instant too. */
export function prefetchSnapshot(type: BoardType) {
  if (snapshots.has(type) || pending.has(type)) return;
  const poller = createSnapshotPoller({ type, onSnapshot: (next) => { rememberSnapshot(type, next); warmJobCaches(next.jobs); }, onInitialError: () => {} });
  pending.set(type, poller.refresh().finally(() => pending.delete(type)));
}

type IdleDeadline = { timeRemaining: () => number };
/** Runs the per-job location and role parsing in idle slices, so the board renders from cache when opened. */
function warmJobCaches(jobs: JobsSnapshot["jobs"]) {
  const win = window as IdleWindow;
  let index = 0;
  const step = (deadline?: IdleDeadline) => {
    const until = performance.now() + 8;
    while (index < jobs.length && (deadline ? deadline.timeRemaining() > 1 : performance.now() < until)) {
      getJobLocationMetadata(jobs[index]);
      getJobRoleTags(jobs[index]);
      index++;
    }
    if (index < jobs.length) schedule();
  };
  const schedule = () => { if (win.requestIdleCallback) win.requestIdleCallback(step, { timeout: 2000 }); else window.setTimeout(step, 16); };
  schedule();
}

type IdleWindow = Window & { requestIdleCallback?: (cb: (deadline: IdleDeadline) => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
type DataSaverNavigator = Navigator & { connection?: { saveData?: boolean } };

/** Prefetches the other board when the browser is idle. Skipped when the visitor has Data Saver on. */
export function prefetchWhenIdle(type: BoardType): () => void {
  if (snapshots.has(type) || (navigator as DataSaverNavigator).connection?.saveData) return () => {};
  const win = window as IdleWindow;
  if (win.requestIdleCallback) {
    const id = win.requestIdleCallback(() => prefetchSnapshot(type), { timeout: 4000 });
    return () => win.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(() => prefetchSnapshot(type), 1500);
  return () => window.clearTimeout(id);
}
