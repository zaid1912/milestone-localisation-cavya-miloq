import { isDuplicateRun } from './duplicate-guard';

const now = new Date('2026-08-17T12:00:00Z');
const job = (over: Partial<{ status: string; createdAt: Date }> = {}) => ({
  id: 'job_1',
  progress: 10,
  status: 'in-progress',
  createdAt: new Date('2026-08-17T11:00:00Z'),
  ...over,
});

describe('isDuplicateRun', () => {
  it('blocks when an in-progress job exists inside the staleness window', () => {
    expect(isDuplicateRun(job(), now, 6)).toBe(true);
  });

  it('blocks a pending job too', () => {
    expect(isDuplicateRun(job({ status: 'pending' }), now, 6)).toBe(true);
  });

  it('allows when the existing job is older than the staleness window', () => {
    expect(
      isDuplicateRun(job({ createdAt: new Date('2026-08-17T04:00:00Z') }), now, 6),
    ).toBe(false);
  });

  it('allows when the existing job already completed', () => {
    expect(isDuplicateRun(job({ status: 'completed' }), now, 6)).toBe(false);
  });

  it('allows when there is no existing job', () => {
    expect(isDuplicateRun(null, now, 6)).toBe(false);
  });
});
