import type { Checkpoint, LonLat, RiskName, Route } from '../api/types';
import { measureLine, sliceLine, type MeasuredLine } from './geo';

export interface RiskSegment {
  path: LonLat[];
  risk: RiskName;
  checkpointIndex: number;
}

/**
 * Split a route into one segment per checkpoint, each coloured by that checkpoint's risk.
 * A checkpoint stands for the road halfway to its neighbours, which is how the backend counts
 * `covered_miles` too.
 */
export function riskSegments(checkpoints: Checkpoint[], line: MeasuredLine, totalMiles: number): RiskSegment[] {
  return checkpoints.map((cp, i) => {
    const from = i === 0 ? 0 : (checkpoints[i - 1].mile + cp.mile) / 2;
    const to = i === checkpoints.length - 1 ? totalMiles : (cp.mile + checkpoints[i + 1].mile) / 2;
    return { path: sliceLine(line, from, to), risk: cp.risk, checkpointIndex: i };
  });
}

/** Everything the map needs per route, computed once per plan. */
export interface PreparedRoute {
  route: Route;
  line: MeasuredLine;
  segments: RiskSegment[];
}

export function prepareRoute(route: Route): PreparedRoute {
  const line = measureLine(route.geometry, route.distance_miles);
  return { route, line, segments: riskSegments(route.checkpoints, line, route.distance_miles) };
}

/** "Route A" -> letter shown on cards, table and map. */
export function routeLabel(id: string): string {
  return `Route ${id}`;
}
