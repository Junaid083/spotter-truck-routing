import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { RISK_LEVELS } from '../../lib/risk';
import { BREAK_ICON, DESTINATION_ICON, ORIGIN_ICON, REST_ICON, TRUCK_ICON, type MapIcon } from './icons';

const MARKERS: { icon: MapIcon; label: string }[] = [
  { icon: ORIGIN_ICON, label: 'Origin' },
  { icon: DESTINATION_ICON, label: 'Destination' },
  { icon: BREAK_ICON, label: '30 min break' },
  { icon: REST_ICON, label: '10 h rest' },
  { icon: TRUCK_ICON, label: 'Truck at slider time' },
];

export function MapLegend() {
  return (
    <Paper
      elevation={2}
      component="aside"
      aria-label="Map legend"
      sx={{ position: 'absolute', top: 12, left: 12, p: 1.25, pointerEvents: 'none', maxWidth: 170 }}
    >
      <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 0.5 }}>
        Weather risk
      </Typography>
      <Stack spacing={0.25}>
        {RISK_LEVELS.map((l) => (
          <Stack key={l.name} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box sx={{ width: 14, height: 5, borderRadius: 1, bgcolor: l.color }} />
            <Typography variant="caption" sx={{ lineHeight: 1.3 }}>
              {l.label}
            </Typography>
          </Stack>
        ))}
      </Stack>
      <Stack spacing={0.25} sx={{ mt: 1, display: { xs: 'none', sm: 'flex' } }}>
        {MARKERS.map((m) => (
          <Stack key={m.label} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box component="img" src={m.icon.url} alt="" sx={{ width: 14, height: 14 }} />
            <Typography variant="caption" sx={{ lineHeight: 1.3 }}>
              {m.label}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Paper>
  );
}
