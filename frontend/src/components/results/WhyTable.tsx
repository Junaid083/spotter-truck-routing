import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { memo } from 'react';
import type { CriterionKey, Recommendation } from '../../api/types';
import { formatCriterion, reasonSentence } from '../../lib/explain';

const HEADERS: Record<CriterionKey, string> = {
  no_travel_miles: 'No Travel mi',
  severe_miles: 'Severe mi',
  high_miles: 'High mi',
  avg_risk: 'Avg risk',
  trip_minutes: 'Travel time',
};

/** The ranking table: criteria in priority order, with each losing route's deciding cell marked. */
export const WhyTable = memo(function WhyTable({ recommendation }: { recommendation: Recommendation }) {
  const { criteria, table, reasons, route_id: winnerId } = recommendation;
  const deciding = new Map(reasons.map((r) => [r.other_id, r.criterion]));

  return (
    <Box component="section" aria-labelledby="why-heading">
      <Typography id="why-heading" variant="h2" sx={{ mb: 0.5 }}>
        Why this route
      </Typography>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
        Ranked by each column in turn, left to right: the first difference decides.
      </Typography>
      <Box sx={{ overflowX: 'auto' }}>
        <Table
          size="small"
          aria-label="Route comparison"
          sx={{ '& .MuiTableCell-root': { px: 0.75, fontSize: '0.8rem' }, '& th': { lineHeight: 1.2 } }}
        >
          <TableHead>
            <TableRow>
              <TableCell>Route</TableCell>
              {criteria.map((c) => (
                <TableCell key={c.key} align="right" title={c.label}>
                  {HEADERS[c.key]}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {table.map((row) => (
              <TableRow key={row.route_id} selected={row.route_id === winnerId}>
                <TableCell sx={{ fontWeight: 600 }}>{row.route_id}</TableCell>
                {criteria.map((c) => {
                  const decides = deciding.get(row.route_id) === c.key;
                  return (
                    <TableCell
                      key={c.key}
                      align="right"
                      sx={{
                        whiteSpace: 'nowrap',
                        fontWeight: decides ? 700 : undefined,
                        color: decides ? 'error.dark' : undefined,
                        bgcolor: decides ? 'rgba(198, 40, 40, 0.08)' : undefined,
                      }}
                    >
                      {formatCriterion(c.key, row[c.key])}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
        {reasons.map((r) => (
          <Typography key={r.other_id} component="li" variant="body2" sx={{ mb: 0.25 }}>
            {reasonSentence(r, winnerId)}
          </Typography>
        ))}
      </Box>
    </Box>
  );
});
