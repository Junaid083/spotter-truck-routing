import type { PlanResponse } from '../api/types';

/** A successful plan; `receivedAt` (ms) anchors the time slider until the heatmap supplies its own start hour. */
export interface PlanResult {
  plan: PlanResponse;
  receivedAt: number;
}

/**
 * While a new request is loading, and after it fails, `last` keeps the previous successful plan on
 * screen (null if there has never been one). Only a successful response replaces it.
 */
export type PlanState =
  | { status: 'idle' }
  | { status: 'loading'; last: PlanResult | null }
  | ({ status: 'success' } & PlanResult)
  | { status: 'error'; message: string; last: PlanResult | null };

export type PlanEvent =
  | { type: 'submit' }
  | { type: 'success'; plan: PlanResponse; receivedAt: number }
  | { type: 'failure'; message: string };

/** The plan to show: the current one, or the last good one while loading or after a failure. */
export function shownPlan(state: PlanState): PlanResult | null {
  if (state.status === 'success') return state;
  if (state.status === 'loading' || state.status === 'error') return state.last;
  return null;
}

export function planReducer(state: PlanState, event: PlanEvent): PlanState {
  switch (event.type) {
    case 'submit': {
      // The plan object itself is kept, so nothing keyed on it (heatmap, selection) resets.
      const shown = shownPlan(state);
      return { status: 'loading', last: shown && { plan: shown.plan, receivedAt: shown.receivedAt } };
    }
    case 'success':
      return { status: 'success', plan: event.plan, receivedAt: event.receivedAt };
    case 'failure':
      return { status: 'error', message: event.message, last: shownPlan(state) };
  }
}
