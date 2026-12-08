import Chip from '@mui/material/Chip';
import type { RiskName } from '../api/types';
import { riskLevel } from '../lib/risk';

export function RiskChip({ risk, dense = false }: { risk: RiskName; dense?: boolean }) {
  const level = riskLevel(risk);
  return (
    <Chip
      label={level.label}
      size="small"
      sx={{
        bgcolor: level.color,
        color: level.contrastText,
        fontWeight: 600,
        height: dense ? 20 : 22,
        minWidth: dense ? 0 : 64,
        fontSize: dense ? '0.7rem' : undefined,
        '& .MuiChip-label': dense ? { px: 0.75 } : undefined,
      }}
    />
  );
}
