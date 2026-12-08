import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import LinearProgress from '@mui/material/LinearProgress';
import GlobalStyles from '@mui/material/GlobalStyles';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PlanResponse, Route } from './api/types';
import { MapLegend } from './components/map/MapLegend';
import { MapView } from './components/map/MapView';
import { CheckpointList } from './components/results/CheckpointList';
import { EmptyState, ResultsSkeleton } from './components/results/Placeholders';
import { RecommendationBanner } from './components/results/RecommendationBanner';
import { RouteCards } from './components/results/RouteCards';
import { WhyTable } from './components/results/WhyTable';
import { TimeControls } from './components/time/TimeControls';
import { TripForm } from './components/trip/TripForm';
import { useHeatmap } from './hooks/useHeatmap';
import { usePlan } from './hooks/usePlan';
import { timeZoneLabel } from './lib/format';
import { HOURS_AHEAD, type Metric, windowStartMs } from './lib/heatmap';
import { shownPlan } from './lib/planState';
import { prepareRoute, routeLabel } from './lib/routes';
import { createStore } from './lib/store';
import { SIDEBAR_WIDTH } from './theme';

const HOUR_MS = 3_600_000;

interface CheckpointFocus {
  route: Route | null;
  hovered: number | null;
  pinned: number | null;
}

/** Explain why the selected route's truck is missing from the 48 h window, if it is. */
function windowNote(route: Route | null, startMs: number): string | null {
  if (!route) return null;
  const end = startMs + HOURS_AHEAD * HOUR_MS;
  if (Date.parse(route.departure) > end) return `${routeLabel(route.id)} departs after this 48-hour window.`;
  if (Date.parse(route.arrival) < startMs) return `${routeLabel(route.id)} arrives before this window starts.`;
  return null;
}

export default function App() {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  const { state: planState, submit } = usePlan();
  // The last good plan stays on screen while a new one loads, and if that one fails.
  const shown = shownPlan(planState);
  const plan: PlanResponse | null = shown?.plan ?? null;
  const { state: heatmapState, retry: retryHeatmap } = useHeatmap(plan);
  const heatmap = heatmapState.status === 'ready' ? heatmapState.heatmap : null;
  const prepared = useMemo(() => (plan ? plan.routes.map(prepareRoute) : []), [plan]);

  // Selection resets to the recommended route whenever a new plan arrives.
  const [selection, setSelection] = useState<{ plan: PlanResponse | null; id: string | null }>({ plan: null, id: null });
  const selectedId = selection.plan === plan ? selection.id : (plan?.recommendation.route_id ?? null);
  const selectedRoute = plan?.routes.find((r) => r.id === selectedId) ?? null;
  const selectRoute = useCallback((id: string) => setSelection({ plan, id }), [plan]);

  // Hovered / pinned checkpoint of the selected route; cleared when the route changes.
  const [focus, setFocus] = useState<CheckpointFocus>({ route: null, hovered: null, pinned: null });
  const current = focus.route === selectedRoute ? focus : { route: selectedRoute, hovered: null, pinned: null };
  const hoverCheckpoint = useCallback(
    (index: number | null) =>
      // deck.gl reports hover on every pointer move: keep the same state (no re-render) if nothing changed.
      setFocus((f) =>
        f.route === selectedRoute && f.hovered === index
          ? f
          : { ...(f.route === selectedRoute ? f : { pinned: null }), route: selectedRoute, hovered: index },
      ),
    [selectedRoute],
  );
  const clickCheckpoint = useCallback(
    (index: number | null) =>
      setFocus((f) => {
        const base = f.route === selectedRoute ? f : { hovered: null, pinned: null };
        return { ...base, route: selectedRoute, pinned: index === null || base.pinned === index ? null : index };
      }),
    [selectedRoute],
  );

  const [hourOffset] = useState(() => createStore(0));
  const [metric, setMetric] = useState<Metric>('risk');
  const [heatmapVisible, setHeatmapVisible] = useState(true);

  // The slider runs from the heatmap's first hour; until it arrives, from the same hour worked out here
  // (the departure hour), so the slider doesn't jump when the heatmap comes in.
  const plannedStartMs = useMemo(
    () => (shown ? windowStartMs(shown.plan.request.departure, shown.receivedAt) : null),
    [shown],
  );
  const timeStartMs = heatmap?.startMs ?? plannedStartMs;

  // Start the slider at the recommended route's departure, so its truck is on the map right away.
  useEffect(() => {
    if (!plan || timeStartMs === null) return;
    const offset = (Date.parse(plan.routes[0].departure) - timeStartMs) / HOUR_MS;
    hourOffset.set(Math.max(0, Math.min(HOURS_AHEAD, offset)));
  }, [plan, timeStartMs, hourOffset]);

  const fitPadding = useMemo(
    () => (desktop ? { top: 60, left: 200, right: 60, bottom: 230 } : { top: 40, left: 40, right: 40, bottom: 40 }),
    [desktop],
  );

  return (
    <>
      <GlobalStyles
        styles={{
          '.map-popup': { pointerEvents: 'none' },
          '.map-popup .maplibregl-popup-content': { padding: 0, borderRadius: 8, boxShadow: theme.shadows[6] },
        }}
      />
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, height: { md: '100vh' } }}>
        <Box
          component="aside"
          aria-label="Trip planner"
          sx={{
            width: { md: SIDEBAR_WIDTH },
            flexShrink: 0,
            overflowY: { md: 'auto' },
            order: { xs: 2, md: 1 },
            borderRight: { md: 1 },
            borderColor: { md: 'divider' },
            bgcolor: 'background.paper',
          }}
        >
          <Stack spacing={2} sx={{ p: 2 }}>
            <Box component="header">
              <Typography variant="h1">Weather-Aware Truck Routing</Typography>
              <Typography variant="caption" color="text.secondary">
                All times are in your local time ({timeZoneLabel()}).
              </Typography>
            </Box>
            <TripForm loading={planState.status === 'loading'} onSubmit={submit} />
            <Divider />
            {planState.status === 'idle' && <EmptyState />}
            {planState.status === 'loading' && (plan ? <LinearProgress aria-label="Planning trip" /> : <ResultsSkeleton />)}
            {planState.status === 'error' && (
              <Alert severity="error" role="alert">
                {planState.message}
                {plan && (
                  <Box component="span" sx={{ display: 'block' }}>
                    Showing the previous plan.
                  </Box>
                )}
              </Alert>
            )}
            {plan && (
              <>
                <RecommendationBanner plan={plan} />
                <RouteCards routes={plan.routes} selectedId={selectedId} onSelect={selectRoute} />
                <WhyTable recommendation={plan.recommendation} />
                {selectedRoute && (
                  <CheckpointList
                    checkpoints={selectedRoute.checkpoints}
                    activeIndex={current.hovered ?? current.pinned}
                    pinnedIndex={current.pinned}
                    onHover={hoverCheckpoint}
                    onClick={clickCheckpoint}
                  />
                )}
              </>
            )}
          </Stack>
        </Box>

        <Box component="main" sx={{ flex: 1, position: 'relative', order: { xs: 1, md: 2 }, minWidth: 0 }}>
          <Box sx={{ position: 'relative', height: { xs: '56vh', md: '100%' }, minHeight: 320 }}>
            <MapView
              routes={prepared}
              selectedId={selectedId}
              onSelectRoute={selectRoute}
              activeCheckpoint={current.hovered ?? current.pinned}
              onHoverCheckpoint={hoverCheckpoint}
              onClickCheckpoint={clickCheckpoint}
              origin={plan?.request.origin ?? null}
              destination={plan?.request.destination ?? null}
              heatmap={heatmap}
              heatmapVisible={heatmapVisible}
              metric={metric}
              hourOffset={hourOffset}
              timeStartMs={timeStartMs}
              fitPadding={fitPadding}
            />
            <MapLegend />
          </Box>
          {plan && timeStartMs !== null && (
            <Box
              sx={{
                position: { md: 'absolute' },
                left: { md: 16 },
                right: { md: 64 },
                bottom: { md: 28 },
                maxWidth: { md: 760 },
                mx: { md: 'auto' },
                p: { xs: 1, md: 0 },
              }}
            >
              <TimeControls
                hourOffset={hourOffset}
                startMs={timeStartMs}
                heatmap={heatmapState}
                onRetryHeatmap={retryHeatmap}
                visible={heatmapVisible}
                onVisibleChange={setHeatmapVisible}
                metric={metric}
                onMetricChange={setMetric}
                note={windowNote(selectedRoute, timeStartMs)}
              />
            </Box>
          )}
        </Box>
      </Box>
    </>
  );
}
