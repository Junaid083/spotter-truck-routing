import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { memo, useEffect, useRef } from 'react';
import type { Checkpoint } from '../../api/types';
import { formatDayTime, formatInches, formatMileage } from '../../lib/format';
import { RiskChip } from '../RiskChip';

interface Props {
  checkpoints: Checkpoint[];
  activeIndex: number | null;
  pinnedIndex: number | null;
  onHover: (index: number | null) => void;
  onClick: (index: number) => void;
}

interface RowProps {
  cp: Checkpoint;
  active: boolean;
  onHover: (index: number | null) => void;
  onClick: (index: number) => void;
}

// Memoised so hovering one row re-renders two rows, not the whole list (up to ~200 rows).
const CheckpointRow = memo(function CheckpointRow({ cp, active, onHover, onClick }: RowProps) {
  return (
    <TableRow
      hover
      selected={active}
      data-index={cp.index}
      onMouseEnter={() => onHover(cp.index)}
      onMouseLeave={() => onHover(null)}
      onClick={() => onClick(cp.index)}
      sx={{ cursor: 'pointer' }}
    >
      <TableCell>{formatMileage(cp.mile)}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDayTime(cp.eta)}</TableCell>
      <TableCell>
        <RiskChip risk={cp.risk} dense />
      </TableCell>
      <TableCell align="right">{cp.weather.wind_mph.toFixed(0)}</TableCell>
      <TableCell align="right">{formatInches(cp.weather.rain_in_hr)}</TableCell>
      <TableCell align="right">{formatInches(cp.weather.snow_in_hr)}</TableCell>
    </TableRow>
  );
});

export const CheckpointList = memo(function CheckpointList(props: Props) {
  const { checkpoints, activeIndex, pinnedIndex, onHover, onClick } = props;
  const scroller = useRef<HTMLDivElement>(null);

  // A checkpoint picked on the map scrolls into view here. Only this box scrolls (scrollIntoView
  // would also move the sidebar and the page).
  useEffect(() => {
    const box = scroller.current;
    const row = box?.querySelector<HTMLElement>(`[data-index="${pinnedIndex}"]`);
    if (!box || !row) return;
    const header = box.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    const r = row.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (r.top < b.top + header) box.scrollTop -= b.top + header - r.top;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  }, [pinnedIndex]);

  return (
    <Box component="section" aria-labelledby="checkpoints-heading">
      <Typography id="checkpoints-heading" variant="h2" sx={{ mb: 1 }}>
        Checkpoints ({checkpoints.length})
      </Typography>
      <Box ref={scroller} sx={{ maxHeight: 340, overflow: 'auto', border: 1, borderColor: 'divider', borderRadius: 1 }}>
        <Table
          size="small"
          stickyHeader
          aria-label="Weather at each checkpoint"
          sx={{ '& .MuiTableCell-root': { px: 1, fontSize: '0.8rem' } }}
        >
          <TableHead>
            <TableRow>
              <TableCell>Mile</TableCell>
              <TableCell>ETA</TableCell>
              <TableCell>Risk</TableCell>
              <TableCell align="right" title="Wind, mph">
                Wind
              </TableCell>
              <TableCell align="right" title="Rain, inches per hour">
                Rain
              </TableCell>
              <TableCell align="right" title="Snow, inches per hour">
                Snow
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {checkpoints.map((cp) => (
              <CheckpointRow key={cp.index} cp={cp} active={cp.index === activeIndex} onHover={onHover} onClick={onClick} />
            ))}
          </TableBody>
        </Table>
      </Box>
      <Typography variant="caption" color="text.secondary">
        Wind in mph, rain and snow in inches per hour, forecast for when the truck gets there.
      </Typography>
    </Box>
  );
});
