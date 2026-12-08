import PauseRounded from '@mui/icons-material/PauseRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { memo, useEffect, useState, useSyncExternalStore } from 'react';
import type { HeatmapState } from '../../hooks/useHeatmap';
import { formatDateTime, formatTime } from '../../lib/format';
import { frameIndex, HOURS_AHEAD as MAX_HOUR, METRICS, type Metric } from '../../lib/heatmap';
import type { ValueStore } from '../../lib/store';
import { HeatmapLegend } from './HeatmapLegend';

const PLAY_HOURS_PER_SECOND = 2;
// Hours after the window's first hour: the departure hour (or now, if the trip has already left).
const MARKS = [0, 12, 24, 36, 48].map((h) => ({ value: h, label: `+${h}h` }));

interface SliderRowProps {
  hourOffset: ValueStore<number>;
  startMs: number;
  playing: boolean;
  onTogglePlay: () => void;
}

/** The only part of the dock that re-renders while the slider moves. */
function SliderRow({ hourOffset, startMs, playing, onTogglePlay }: SliderRowProps) {
  const hour = useSyncExternalStore(hourOffset.subscribe, hourOffset.get);
  const at = startMs + hour * 3_600_000;
  const forecastAt = startMs + frameIndex(hour, MAX_HOUR + 1) * 3_600_000;
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      <IconButton
        onClick={onTogglePlay}
        aria-label={playing ? 'Pause' : 'Play the 48 hours'}
        color="primary"
        sx={{ bgcolor: 'primary.main', color: 'common.white', '&:hover': { bgcolor: 'primary.dark' } }}
        size="small"
      >
        {playing ? <PauseRounded /> : <PlayArrowRounded />}
      </IconButton>
      <Stack sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }} aria-live="off">
          {formatDateTime(at)}
          <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
            forecast for {formatTime(forecastAt)}
          </Typography>
        </Typography>
        <Slider
          value={hour}
          min={0}
          max={MAX_HOUR}
          step={0.25}
          marks={MARKS}
          onChange={(_, v) => hourOffset.set(v as number)}
          aria-label="Hours from the start of the window"
          getAriaValueText={(v) => formatDateTime(startMs + v * 3_600_000)}
          size="small"
          sx={{
            py: 1,
            '& .MuiSlider-markLabel': { fontSize: '0.68rem', top: 22 },
            '& .MuiSlider-thumb': { transition: 'none' },
            '& .MuiSlider-track': { transition: 'none' },
          }}
        />
      </Stack>
    </Stack>
  );
}

interface Props {
  hourOffset: ValueStore<number>;
  startMs: number;
  heatmap: HeatmapState;
  onRetryHeatmap: () => void;
  visible: boolean;
  onVisibleChange: (visible: boolean) => void;
  metric: Metric;
  onMetricChange: (metric: Metric) => void;
  /** e.g. when the selected route's truck is outside the 48 h window. */
  note: string | null;
}

export const TimeControls = memo(function TimeControls(props: Props) {
  const { hourOffset, heatmap, metric } = props;
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      const next = hourOffset.get() + ((now - last) / 1000) * PLAY_HOURS_PER_SECOND;
      last = now;
      if (next >= MAX_HOUR) {
        hourOffset.set(MAX_HOUR);
        setPlaying(false);
        return;
      }
      hourOffset.set(next);
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, hourOffset]);

  const togglePlay = () => {
    if (!playing && hourOffset.get() >= MAX_HOUR) hourOffset.set(0);
    setPlaying((p) => !p);
  };

  return (
    <Paper
      elevation={3}
      component="section"
      aria-label="Weather and truck positions over 48 hours from departure"
      sx={{ p: 1.5, pb: 1, borderRadius: 2 }}
    >
      <SliderRow hourOffset={hourOffset} startMs={props.startMs} playing={playing} onTogglePlay={togglePlay} />
      <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={metric}
          onChange={(_, m: Metric | null) => m && props.onMetricChange(m)}
          aria-label="Heatmap metric"
          disabled={!props.visible}
        >
          {Object.values(METRICS).map((m) => (
            <ToggleButton key={m.key} value={m.key} sx={{ px: 1.25 }}>
              {m.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <FormControlLabel
          control={<Switch size="small" checked={props.visible} onChange={(e) => props.onVisibleChange(e.target.checked)} />}
          label={<Typography variant="body2">Weather layer</Typography>}
          sx={{ mr: 0 }}
        />
      </Stack>
      <Stack sx={{ mt: 1, minHeight: 34, justifyContent: 'center' }}>
        {heatmap.status === 'loading' && (
          <Stack spacing={0.5}>
            <Typography variant="caption" color="text.secondary">
              Loading the 48-hour weather grid…
            </Typography>
            <LinearProgress />
          </Stack>
        )}
        {heatmap.status === 'error' && (
          <Alert
            severity="warning"
            sx={{ py: 0 }}
            action={
              <Button color="inherit" size="small" onClick={props.onRetryHeatmap}>
                Retry
              </Button>
            }
          >
            Weather layer unavailable: {heatmap.message}
          </Alert>
        )}
        {heatmap.status === 'ready' && props.visible && (
          <HeatmapLegend metric={metric} heatmap={heatmap.heatmap} hourOffset={hourOffset} />
        )}
      </Stack>
      {props.note && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
          {props.note}
        </Typography>
      )}
    </Paper>
  );
});
