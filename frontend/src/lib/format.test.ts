import { describe, expect, it } from 'vitest';
import { dateTimeLocalToIso, formatHours, formatInches, formatMinutes, toDateTimeLocalValue } from './format';

describe('durations', () => {
  it('formats hours and minutes', () => {
    expect(formatHours(9.48)).toBe('9 h 29 min');
    expect(formatHours(0.75)).toBe('45 min');
    expect(formatHours(2)).toBe('2 h');
    expect(formatMinutes(569)).toBe('9 h 29 min');
  });
});

describe('inches', () => {
  it('keeps small amounts readable', () => {
    expect(formatInches(0)).toBe('0.00');
    expect(formatInches(0.004)).toBe('<0.01');
    expect(formatInches(0.256)).toBe('0.26');
  });
});

describe('datetime-local conversion', () => {
  it('round-trips a local date through the input format', () => {
    const d = new Date(2026, 11, 7, 8, 5);
    expect(toDateTimeLocalValue(d)).toBe('2026-12-07T08:05');
  });

  it('adds the browser offset so the instant is unambiguous', () => {
    const iso = dateTimeLocalToIso('2026-12-07T08:05');
    expect(iso).toMatch(/^2026-12-07T08:05:00[+-]\d{2}:\d{2}$/);
    expect(Date.parse(iso!)).toBe(new Date(2026, 11, 7, 8, 5).getTime());
  });

  it('rejects empty and invalid values', () => {
    expect(dateTimeLocalToIso('')).toBeNull();
    expect(dateTimeLocalToIso('not a date')).toBeNull();
  });
});
