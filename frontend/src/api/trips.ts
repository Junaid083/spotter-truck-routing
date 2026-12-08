import { request } from './client';
import type {
  GeocodeResponse,
  HeatmapRequest,
  HeatmapResponse,
  Place,
  PlanRequest,
  PlanResponse,
} from './types';

export async function geocode(query: string, signal?: AbortSignal): Promise<Place[]> {
  const data = await request<GeocodeResponse>(`/api/geocode?q=${encodeURIComponent(query)}`, { signal });
  return data.results;
}

export function planTrip(body: PlanRequest, signal?: AbortSignal): Promise<PlanResponse> {
  return request<PlanResponse>('/api/plan', { method: 'POST', body: JSON.stringify(body), signal });
}

export function fetchHeatmap(body: HeatmapRequest, signal?: AbortSignal): Promise<HeatmapResponse> {
  return request<HeatmapResponse>('/api/heatmap', { method: 'POST', body: JSON.stringify(body), signal });
}
