import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import type { RiskName } from '../../api/types';
import { formatMiles } from '../../lib/format';
import { RISK_LEVELS } from '../../lib/risk';

/** Stacked bar of a route's miles by risk level, Low on the left. */
export function RiskBar({ milesByLevel }: { milesByLevel: Record<RiskName, number> }) {
  const total = RISK_LEVELS.reduce((sum, l) => sum + milesByLevel[l.name], 0);
  const parts = RISK_LEVELS.filter((l) => milesByLevel[l.name] > 0);
  const summary = parts.map((l) => `${l.label} ${formatMiles(milesByLevel[l.name])}`).join(', ');
  return (
    <Box
      role="img"
      aria-label={`Miles by risk level: ${summary}`}
      sx={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', bgcolor: 'grey.200' }}
    >
      {parts.map((l) => (
        <Tooltip key={l.name} title={`${l.label}: ${formatMiles(milesByLevel[l.name])}`}>
          <Box sx={{ width: `${(milesByLevel[l.name] / total) * 100}%`, minWidth: 3, bgcolor: l.color }} />
        </Tooltip>
      ))}
    </Box>
  );
}
