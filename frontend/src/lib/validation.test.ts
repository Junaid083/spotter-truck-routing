import { describe, expect, it } from 'vitest';
import { toDateTimeLocalValue } from './format';
import { validate } from './validation';

const now = new Date(2026, 11, 7, 12, 0).getTime();
const denver = { label: 'Denver', lat: 39.74, lon: -104.98 };
const slc = { label: 'Salt Lake City', lat: 40.76, lon: -111.89 };
const inHours = (h: number) => toDateTimeLocalValue(new Date(now + h * 3_600_000));

describe('validate', () => {
  it('accepts a complete trip', () => {
    expect(validate({ origin: denver, destination: slc, departure: inHours(1), load: '42000' }, now)).toEqual({});
  });

  it('requires both places and rejects the same place twice', () => {
    expect(validate({ origin: null, destination: null, departure: inHours(1), load: '0' }, now)).toHaveProperty('origin');
    expect(validate({ origin: denver, destination: denver, departure: inHours(1), load: '0' }, now).destination).toMatch(
      /same place/,
    );
  });

  it('bounds the departure to the forecast window', () => {
    expect(validate({ origin: denver, destination: slc, departure: inHours(-2), load: '0' }, now).departure).toMatch(/past/);
    expect(validate({ origin: denver, destination: slc, departure: inHours(15 * 24), load: '0' }, now).departure).toMatch(
      /14 days/,
    );
  });

  it('bounds the load to 0..80,000 lb', () => {
    const v = (load: string) => validate({ origin: denver, destination: slc, departure: inHours(1), load }, now).load;
    expect(v('80000')).toBeUndefined();
    expect(v('80001')).toMatch(/between/);
    expect(v('-1')).toMatch(/between/);
    expect(v('')).toMatch(/Enter/);
  });
});
