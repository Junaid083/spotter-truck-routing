import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useSyncExternalStore } from 'react';
import { bandLabels, colorOf, frameIndex, levelOf, maxOf, METRICS, type Metric } from '../../lib/heatmap';
import { RISK_LEVELS } from '../../lib/risk';
import type { ValueStore } from '../../lib/store';
import type { HeatmapImages } from '../map/heatmapImages';

/** A value inside each band, to colour the legend swatches exactly as the map paints them. */
function swatchColor(metric: Metric, band: number): string {
  const t = METRICS[metric].thresholds;
  const value = metric === 'risk' ? band : band === 0 ? t[0] / 2 : band === 4 ? t[3] * 1.5 : t[band - 1];
  const [r, g, b, a] = colorOf(metric, value);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(a, 0.2)})`;
}

interface Props {
  metric: Metric;
  heatmap: HeatmapImages;
  hourOffset: ValueStore<number>;
}

export function HeatmapLegend({ metric, heatmap, hourOffset }: Props) {
  // Subscribe to the frame index, not the raw hour, so this re-renders once per hour step.
  const frame = useSyncExternalStore(hourOffset.subscribe, () => frameIndex(hourOffset.get(), heatmap.hours));
  const info = METRICS[metric];
  const peak = maxOf(heatmap.values(metric, frame));
  const peakLevel = RISK_LEVELS[levelOf(metric, peak)];
  const peakText =
    metric === 'risk' ? `Worst this hour: ${peakLevel.label}` : `Peak this hour: ${info.format(peak)} ${info.unit} (${peakLevel.label})`;

  return (
    <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1.5, rowGap: 0.5 }}>
      <Stack direction="row" role="list" aria-label={`${info.label} scale`} sx={{ gap: 0.25 }}>
        {bandLabels(metric).map((label, band) => (
          <Stack key={label} role="listitem" sx={{ alignItems: 'center', minWidth: 50 }}>
            <Box sx={{ width: '100%', height: 8, borderRadius: 0.5, bgcolor: swatchColor(metric, band) }} />
            <Typography variant="caption" sx={{ fontSize: '0.68rem', lineHeight: 1.4, whiteSpace: 'nowrap' }}>
              {label}
            </Typography>
          </Stack>
        ))}
        {info.unit && (
          <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'flex-end', fontSize: '0.68rem', ml: 0.5 }}>
            {info.unit}
          </Typography>
        )}
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
        {peakText}
      </Typography>
    </Stack>
  );
}
