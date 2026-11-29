import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatWallTime, msUntilNextMinute, computeEstimatedEndTime } from './wallClock.js';

describe('wallClock utilities', () => {
  it('formats 24-hour HH:MM with zero padding and handles invalid dates', () => {
    assert.equal(formatWallTime(new Date(2026, 10, 29, 0, 5, 0)), '00:05');
    assert.equal(formatWallTime(new Date(2026, 10, 29, 9, 0, 59)), '09:00');
    assert.equal(formatWallTime(new Date(2026, 10, 29, 23, 59, 12)), '23:59');
    assert.equal(formatWallTime(new Date('invalid')), '');
    assert.equal(formatWallTime(null), '');
  });

  it('computes milliseconds until next minute boundary', () => {
    assert.equal(msUntilNextMinute(0), 60050);
    assert.equal(msUntilNextMinute(59999), 51);
    assert.equal(msUntilNextMinute(30000), 30050);
    assert.equal(msUntilNextMinute(NaN), 60050);
  });

  it('computes estimated end time with speed scaling and midnight rollover', () => {
    const base = new Date(2026, 10, 29, 23, 30, 0).getTime();
    assert.equal(computeEstimatedEndTime(base, 0, 3600, 1), '00:30');
    assert.equal(computeEstimatedEndTime(base, 0, 3600, 2), '00:00');
    assert.equal(computeEstimatedEndTime(base, 1200, 3600, 1.5), '23:56');
  });

  it('returns null when remaining time is under 30s or inputs are invalid', () => {
    const base = new Date(2026, 10, 29, 12, 0, 0).getTime();
    assert.equal(computeEstimatedEndTime(base, 571, 600, 1), null);
    assert.equal(computeEstimatedEndTime(base, 540, 600, 2.5), null);
    assert.equal(computeEstimatedEndTime(base, 0, 0, 1), null);
    assert.equal(computeEstimatedEndTime(base, 0, Infinity, 1), null);
    assert.equal(computeEstimatedEndTime(base, NaN, 600, 1), null);
  });
});
