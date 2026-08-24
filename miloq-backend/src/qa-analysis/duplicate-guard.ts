export interface RunningJob {
  id: string;
  progress: number;
  status: string;
  createdAt: Date;
}

const ACTIVE_STATUSES = ['pending', 'in-progress'];

/**
 * True when `existing` represents a QA analysis that is still genuinely in
 * flight for the same source file, and a second run would therefore be a
 * duplicate.
 *
 * The staleness window exists so a job that crashed while marked
 * `in-progress` cannot block its file forever — past the window we assume
 * the job is dead and allow a fresh run.
 */
export function isDuplicateRun(
  existing: RunningJob | null,
  now: Date,
  stalenessHours: number,
): boolean {
  if (!existing) return false;
  if (!ACTIVE_STATUSES.includes(existing.status)) return false;
  const ageMs = now.getTime() - existing.createdAt.getTime();
  return ageMs <= stalenessHours * 60 * 60 * 1000;
}
