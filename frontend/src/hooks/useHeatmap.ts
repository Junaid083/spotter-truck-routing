import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorMessage, isAbortError } from '../api/client';
import { fetchHeatmap } from '../api/trips';
import type { PlanResponse } from '../api/types';
import { HeatmapImages } from '../components/map/heatmapImages';

export type HeatmapState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; heatmap: HeatmapImages }
  | { status: 'error'; message: string };

type Result = { heatmap: HeatmapImages } | { message: string };

/** Fetch the 48 h weather grid from the plan's departure, once per plan. All slider frames arrive in this one response. */
export function useHeatmap(plan: PlanResponse | null) {
  // Results are tagged with the plan and attempt they belong to, so a stale one reads as loading.
  const [result, setResult] = useState<{ key: object; attempt: number; value: Result } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!plan) return;
    const ctrl = new AbortController();
    const done = (value: Result) => setResult({ key: plan, attempt, value });
    const body = {
      routes: plan.routes.map((r) => r.geometry),
      load_lb: plan.request.load_lb,
      departure: plan.request.departure,
    };
    fetchHeatmap(body, ctrl.signal)
      .then((res) => done({ heatmap: new HeatmapImages(res) }))
      .catch((err: unknown) => {
        if (!isAbortError(err)) done({ message: errorMessage(err) });
      });
    return () => ctrl.abort();
  }, [plan, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Memoised so components that take `state` as a prop (memo'd TimeControls) can skip re-renders.
  const state = useMemo((): HeatmapState => {
    if (!plan) return { status: 'idle' };
    if (!result || result.key !== plan || result.attempt !== attempt) return { status: 'loading' };
    if ('heatmap' in result.value) return { status: 'ready', heatmap: result.value.heatmap };
    return { status: 'error', message: result.value.message };
  }, [plan, result, attempt]);

  return { state, retry };
}
