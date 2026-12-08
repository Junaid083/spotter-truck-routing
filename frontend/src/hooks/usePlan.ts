import { useCallback, useEffect, useReducer, useRef } from 'react';
import { errorMessage, isAbortError } from '../api/client';
import { planTrip } from '../api/trips';
import type { PlanRequest } from '../api/types';
import { planReducer } from '../lib/planState';

export type { PlanState } from '../lib/planState';

/** Plan requests; a new submit cancels the one in flight. The last good plan stays until a new one arrives. */
export function usePlan() {
  const [state, dispatch] = useReducer(planReducer, { status: 'idle' });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const submit = useCallback(async (body: PlanRequest) => {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    dispatch({ type: 'submit' });
    try {
      const plan = await planTrip(body, ctrl.signal);
      // A response that lands after a newer submit is stale.
      if (controller.current === ctrl) dispatch({ type: 'success', plan, receivedAt: Date.now() });
    } catch (err) {
      if (!isAbortError(err) && controller.current === ctrl) dispatch({ type: 'failure', message: errorMessage(err) });
    }
  }, []);

  return { state, submit };
}
