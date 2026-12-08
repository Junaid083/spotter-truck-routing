import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Stack from '@mui/material/Stack';
import { memo } from 'react';
import type { PlanResponse } from '../../api/types';

export const RecommendationBanner = memo(function RecommendationBanner({ plan }: { plan: PlanResponse }) {
  const { recommendation, warnings } = plan;
  return (
    <Stack spacing={1}>
      {recommendation.safe ? (
        <Alert severity="success" variant="outlined" sx={{ bgcolor: 'background.paper' }}>
          <AlertTitle sx={{ mb: 0 }}>{recommendation.headline}</AlertTitle>
        </Alert>
      ) : (
        <Alert severity="error" variant="filled" role="alert">
          <AlertTitle>No Travel: do not drive this trip at this departure time</AlertTitle>
          {recommendation.headline}
        </Alert>
      )}
      {warnings.map((w) => (
        <Alert key={w} severity="info" sx={{ py: 0, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
          {w}
        </Alert>
      ))}
    </Stack>
  );
});
