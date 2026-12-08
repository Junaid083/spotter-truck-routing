import { describe, expect, it } from 'vitest';
import { formatCriterion, reasonSentence } from './explain';

const reason = (criterion: 'severe_miles' | 'avg_risk' | 'trip_minutes', winner: number, other: number) => ({
  other_id: 'B',
  criterion,
  label: '',
  winner_value: winner,
  other_value: other,
  unit: '',
});

describe('reasonSentence', () => {
  it('names the deciding mile count', () => {
    expect(reasonSentence(reason('severe_miles', 0, 12.5), 'A')).toBe('Route B ranks lower: 12.5 Severe mi vs 0.');
  });

  it('names average risk', () => {
    expect(reasonSentence(reason('avg_risk', 0.1, 0.4), 'A')).toBe('Route B ranks lower: average risk 0.40 vs 0.10.');
  });

  it('explains a time-only difference', () => {
    expect(reasonSentence(reason('trip_minutes', 569, 614), 'A')).toBe(
      'Route B ranks lower: same weather risk, but 45 min slower (10 h 14 min vs 9 h 29 min).',
    );
  });

  it('handles exact ties', () => {
    expect(reasonSentence({ other_id: 'C', criterion: null }, 'A')).toMatch(/^Route C ties with Route A/);
  });
});

describe('formatCriterion', () => {
  it('formats each kind of value', () => {
    expect(formatCriterion('high_miles', 25)).toBe('25');
    expect(formatCriterion('avg_risk', 0.5)).toBe('0.50');
    expect(formatCriterion('trip_minutes', 90)).toBe('1 h 30 min');
  });
});
