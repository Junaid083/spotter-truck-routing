import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { memo } from 'react';
import type { Route } from '../../api/types';
import { formatDayTime, formatHours, formatMileage, formatMiles } from '../../lib/format';
import { RISK_LEVELS, riskByScore } from '../../lib/risk';
import { routeLabel } from '../../lib/routes';
import { RiskBar } from './RiskBar';

interface Props {
  routes: Route[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.2 }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {value}
      </Typography>
    </Box>
  );
}

function stopsText(route: Route): string {
  const n = route.stops.length;
  return n === 0 ? 'no stops' : `${n} stop${n === 1 ? '' : 's'}`;
}

function RouteCard({ route, selected, onSelect }: { route: Route; selected: boolean; onSelect: (id: string) => void }) {
  const { miles_by_level: miles, avg_risk: avg } = route.summary;
  return (
    <Card
      sx={{
        borderColor: selected ? 'primary.main' : 'divider',
        borderWidth: selected ? 2 : 1,
        // Keep content from shifting when the border thickens.
        m: selected ? 0 : '1px',
      }}
    >
      <CardActionArea onClick={() => onSelect(route.id)} aria-pressed={selected} sx={{ p: 1.5 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.25 }}>
          <Typography variant="subtitle2" component="h3">
            #{route.rank} · {routeLabel(route.id)}
          </Typography>
          {route.rank === 1 && <Chip label="Recommended" size="small" color="primary" sx={{ height: 20 }} />}
        </Stack>
        <Typography variant="body2" color="text.secondary" noWrap title={route.name} sx={{ mb: 1 }}>
          via {route.name}
        </Typography>

        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, auto)', justifyContent: 'space-between', mb: 1.25 }}>
          <Stat label="Distance" value={formatMiles(route.distance_miles)} />
          <Stat label="Driving" value={formatHours(route.drive_hours)} />
          <Stat label={`Trip (${stopsText(route)})`} value={formatHours(route.trip_hours)} />
          <Stat label="Arrives" value={formatDayTime(route.arrival)} />
        </Box>

        <RiskBar milesByLevel={miles} />
        <Stack direction="row" sx={{ mt: 0.75, flexWrap: 'wrap', columnGap: 1.5, rowGap: 0.25 }}>
          {RISK_LEVELS.map((l) => (
            <Stack key={l.name} direction="row" spacing={0.5} sx={{ alignItems: 'center', opacity: miles[l.name] > 0 ? 1 : 0.45 }}>
              <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: l.color }} aria-hidden />
              <Typography variant="caption">
                {l.label} {formatMileage(miles[l.name])}
              </Typography>
            </Stack>
          ))}
          <Typography variant="caption" sx={{ ml: 'auto', fontWeight: 600 }}>
            Avg risk {avg.toFixed(2)} ({riskByScore(avg).label})
          </Typography>
        </Stack>
      </CardActionArea>
    </Card>
  );
}

export const RouteCards = memo(function RouteCards({ routes, selectedId, onSelect }: Props) {
  return (
    <Stack spacing={1} component="section" aria-label="Route options">
      {routes.map((r) => (
        <RouteCard key={r.id} route={r} selected={r.id === selectedId} onSelect={onSelect} />
      ))}
    </Stack>
  );
});
