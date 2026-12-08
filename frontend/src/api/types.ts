// Mirrors the Django API in backend/trips (planner.py, heatmap.py, serializers.py).

export type RiskName = 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE' | 'NO_TRAVEL';

/** [longitude, latitude] */
export type LonLat = [number, number];

export interface Place {
  label: string;
  lat: number;
  lon: number;
}

export interface GeocodeResponse {
  results: Place[];
}

export type IntervalMiles = 10 | 25 | 50;

export interface PlanRequest {
  origin: Place;
  destination: Place;
  /** ISO 8601 with a UTC offset. */
  departure: string;
  load_lb: number;
  interval_miles: IntervalMiles;
  include_hos: boolean;
}

export interface Weather {
  wind_mph: number;
  gust_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
}

export type WeatherFactor = 'wind' | 'rain' | 'snow';

export interface Checkpoint {
  index: number;
  mile: number;
  lon: number;
  lat: number;
  eta: string;
  forecast_hour: string;
  covered_miles: number;
  weather: Weather;
  risk: RiskName;
  risk_score: number;
  factors: Record<WeatherFactor, RiskName>;
  /** Which factors set the final level; empty when the level is Low. */
  drivers: WeatherFactor[];
  /** True when the load rules raised the wind level. */
  load_adjusted: boolean;
}

export interface Stop {
  kind: 'break' | 'rest';
  mile: number;
  lon: number;
  lat: number;
  start: string;
  end: string;
}

/** [mile, unix_seconds] */
export type TimelineKnot = [number, number];

export interface Route {
  id: string;
  rank: number;
  name: string;
  source: string;
  distance_miles: number;
  drive_hours: number;
  trip_hours: number;
  departure: string;
  arrival: string;
  geometry: LonLat[];
  checkpoints: Checkpoint[];
  stops: Stop[];
  timeline: TimelineKnot[];
  summary: {
    miles_by_level: Record<RiskName, number>;
    avg_risk: number;
    max_risk: RiskName;
  };
}

export type CriterionKey = 'no_travel_miles' | 'severe_miles' | 'high_miles' | 'avg_risk' | 'trip_minutes';

export interface Criterion {
  key: CriterionKey;
  label: string;
  unit: string;
}

export type TableRow = { route_id: string } & Record<CriterionKey, number>;

export type Reason =
  | {
      other_id: string;
      criterion: CriterionKey;
      label: string;
      winner_value: number;
      other_value: number;
      unit: string;
    }
  | { other_id: string; criterion: null };

export interface Recommendation {
  route_id: string;
  headline: string;
  criteria: Criterion[];
  table: TableRow[];
  reasons: Reason[];
  /** False when even the best route crosses No Travel conditions. */
  safe: boolean;
}

export interface PlanResponse {
  provider: { name: string; truck_aware: boolean };
  request: PlanRequest;
  recommendation: Recommendation;
  /** Sorted by rank: the first route is the recommended one. */
  routes: Route[];
  warnings: string[];
}

export interface HeatmapRequest {
  routes: LonLat[][];
  load_lb: number;
  /** ISO 8601. Frames start at this hour (or the current hour if it has passed); omitted: now. */
  departure?: string;
}

export interface HeatmapResponse {
  /**
   * Top of the departure hour (the current hour if departure has passed), UTC, moved earlier when
   * needed to keep the 48 hours inside the forecast range. Frame h is the forecast for start + h hours.
   */
  start: string;
  hours: number;
  count: number;
  spacing_deg: number;
  /** Flat [lon, lat, lon, lat, ...] for `count` grid points. */
  points: number[];
  // Value arrays are frame-major: point p at hour h is at index h * count + p.
  risk: number[];
  wind_mph: number[];
  rain_in_hr_x100: number[];
  snow_in_hr_x100: number[];
}
