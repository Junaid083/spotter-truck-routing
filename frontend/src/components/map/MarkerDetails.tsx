import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Checkpoint, Stop } from '../../api/types';
import { formatDayTime, formatHours, formatInches, formatMileage, formatMiles, formatTime } from '../../lib/format';
import { riskLevel } from '../../lib/risk';
import { RiskChip } from '../RiskChip';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between' }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 500, textAlign: 'right' }}>
        {value}
      </Typography>
    </Stack>
  );
}

function driverText(cp: Checkpoint): string {
  if (cp.drivers.length === 0) return 'All conditions below the Moderate thresholds.';
  return `${riskLevel(cp.risk).label} because of ${cp.drivers.join(' and ')}.`;
}

/** The load rules raise wind by exactly one level: High to Severe over 40,000 lb, Severe to No Travel over 30,000 lb. */
function loadRuleText(cp: Checkpoint): string {
  return cp.factors.wind === 'NO_TRAVEL'
    ? 'Wind alone is Severe; with a load over 30,000 lb it becomes No Travel.'
    : 'Wind alone is High; with a load over 40,000 lb it becomes Severe.';
}

export function CheckpointDetails({ checkpoint: cp }: { checkpoint: Checkpoint }) {
  const { weather } = cp;
  return (
    <Box sx={{ p: 1.5, minWidth: 220 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="subtitle2">Mile {formatMileage(cp.mile)}</Typography>
        <RiskChip risk={cp.risk} />
      </Stack>
      <Row label="ETA" value={formatDayTime(cp.eta)} />
      <Row label="Forecast hour" value={formatTime(cp.forecast_hour)} />
      <Row label="Wind (gusts)" value={`${weather.wind_mph.toFixed(0)} mph (${weather.gust_mph.toFixed(0)})`} />
      <Row label="Rain" value={`${formatInches(weather.rain_in_hr)} in/hr`} />
      <Row label="Snow" value={`${formatInches(weather.snow_in_hr)} in/hr`} />
      <Typography variant="caption" component="p" sx={{ mt: 1, color: 'text.secondary' }}>
        {driverText(cp)}
      </Typography>
      {cp.load_adjusted && (
        <Typography variant="caption" component="p" sx={{ mt: 0.5, color: 'warning.dark', fontWeight: 600 }}>
          {loadRuleText(cp)}
        </Typography>
      )}
    </Box>
  );
}

export function StopDetails({ stop }: { stop: Stop }) {
  const hours = (Date.parse(stop.end) - Date.parse(stop.start)) / 3_600_000;
  return (
    <Box sx={{ p: 1.5, minWidth: 200 }}>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {stop.kind === 'rest' ? 'Required 10-hour rest' : 'Required 30-minute break'}
      </Typography>
      <Row label="At" value={formatMiles(stop.mile)} />
      <Row label="From" value={formatDayTime(stop.start)} />
      <Row label="Until" value={formatDayTime(stop.end)} />
      <Row label="Length" value={formatHours(hours)} />
    </Box>
  );
}
