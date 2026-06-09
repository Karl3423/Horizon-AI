import { describe, expect, it } from 'vitest';
import { addToDateTime, convertDateTime, diffDateTimes } from '../datetime/datetime-utils.js';

describe('convertDateTime', () => {
  it('converts between time zones', () => {
    const r = convertDateTime({
      input: '2024-01-01T12:00:00Z',
      outputZone: 'America/New_York',
    });
    expect(r.zone).toBe('America/New_York');
    expect(r.offsetMinutes).toBe(-300);
    expect(r.iso).toContain('2024-01-01T07:00:00');
    expect(r.unixSeconds).toBe(Math.floor(Date.parse('2024-01-01T12:00:00Z') / 1000));
  });

  it('formats with a luxon token pattern', () => {
    const r = convertDateTime({
      input: '2024-03-15T08:30:00Z',
      outputZone: 'UTC',
      outputFormat: 'yyyy-MM-dd HH:mm',
    });
    expect(r.formatted).toBe('2024-03-15 08:30');
  });

  it('throws on invalid input', () => {
    expect(() => convertDateTime({ input: 'not-a-date' })).toThrow(/Invalid datetime/);
  });
});

describe('diffDateTimes', () => {
  it('computes the difference in requested units', () => {
    const r = diffDateTimes(
      '2024-01-01T00:00:00Z',
      '2024-01-02T06:00:00Z',
      ['days', 'hours'],
      'UTC',
    );
    expect(r.diff.days).toBe(1);
    expect(r.diff.hours).toBe(6);
    expect(r.milliseconds).toBe(30 * 3600 * 1000);
  });

  it('returns negative values when end precedes start', () => {
    const r = diffDateTimes('2024-01-02T00:00:00Z', '2024-01-01T00:00:00Z', ['hours'], 'UTC');
    expect(r.diff.hours).toBe(-24);
  });
});

describe('addToDateTime', () => {
  it('adds a duration', () => {
    const r = addToDateTime({
      input: '2024-01-31T00:00:00Z',
      duration: { months: 1 },
      operation: 'add',
      zone: 'UTC',
    });
    expect(r.iso).toContain('2024-02-29');
  });

  it('subtracts a duration', () => {
    const r = addToDateTime({
      input: '2024-01-01T00:00:00Z',
      duration: { days: 1, hours: 12 },
      operation: 'subtract',
      zone: 'UTC',
    });
    expect(r.iso).toContain('2023-12-30T12:00:00');
  });
});
