import type { CriterionKey, Reason } from '../api/types';
import { formatMinutes } from './format';
import { routeLabel } from './routes';

function formatMilesValue(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/** A criterion value as people read it in the table: "12.5", "0.40", "9 h 29 min". */
export function formatCriterion(key: CriterionKey, value: number): string {
  switch (key) {
    case 'trip_minutes':
      return formatMinutes(value);
    case 'avg_risk':
      return value.toFixed(2);
    default:
      return formatMilesValue(value);
  }
}

const MILES_LEVEL: Partial<Record<CriterionKey, string>> = {
  no_travel_miles: 'No Travel',
  severe_miles: 'Severe',
  high_miles: 'High',
};

/** Plain-words reason a route ranks below the winner, e.g. "Route B ranks lower: 12.5 Severe mi vs 0." */
export function reasonSentence(reason: Reason, winnerId: string): string {
  const other = routeLabel(reason.other_id);
  if (reason.criterion === null) {
    return `${other} ties with ${routeLabel(winnerId)} on every criterion; the router's order breaks the tie.`;
  }
  const { criterion, other_value: theirs, winner_value: ours } = reason;
  const level = MILES_LEVEL[criterion];
  if (level) {
    return `${other} ranks lower: ${formatMilesValue(theirs)} ${level} mi vs ${formatMilesValue(ours)}.`;
  }
  if (criterion === 'avg_risk') {
    return `${other} ranks lower: average risk ${theirs.toFixed(2)} vs ${ours.toFixed(2)}.`;
  }
  return (
    `${other} ranks lower: same weather risk, but ${formatMinutes(theirs - ours)} slower ` +
    `(${formatMinutes(theirs)} vs ${formatMinutes(ours)}).`
  );
}
