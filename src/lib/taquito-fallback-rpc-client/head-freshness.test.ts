import { DEFAULT_HEAD_STALE_THRESHOLD_MS, isHeadNewerBy, isHeadStaleByClock } from './head-freshness';

describe('head freshness', () => {
  const now = 1_700_000_000_000;
  const threshold = DEFAULT_HEAD_STALE_THRESHOLD_MS;

  it('treats a head as stale only when it is older than the threshold by the clock', () => {
    expect(isHeadStaleByClock(now - threshold, now, threshold)).toBe(false);
    expect(isHeadStaleByClock(now - threshold - 1, now, threshold)).toBe(true);
  });

  it('treats a candidate as newer only when it leads by more than the threshold', () => {
    const current = now - 400_000;

    expect(isHeadNewerBy(current + threshold, current, threshold)).toBe(false);
    expect(isHeadNewerBy(current + threshold + 1, current, threshold)).toBe(true);
  });
});
