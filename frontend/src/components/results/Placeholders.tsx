import RouteOutlined from '@mui/icons-material/RouteOutlined';
import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

export function EmptyState() {
  return (
    <Stack spacing={1} sx={{ alignItems: 'center', textAlign: 'center', py: 4, px: 2, color: 'text.secondary' }}>
      <RouteOutlined sx={{ fontSize: 40, color: 'primary.light' }} />
      <Typography variant="subtitle2" color="text.primary">
        Compare three routes by the weather the truck will meet
      </Typography>
      <Typography variant="body2">
        Pick an origin and destination (or one of the demo trips) and press Plan trip. Each route is checked against
        the forecast for the hour the truck reaches every checkpoint, then ranked by how many miles run through
        severe weather.
      </Typography>
    </Stack>
  );
}

export function ResultsSkeleton() {
  return (
    <Stack spacing={1.5} aria-busy="true" aria-label="Loading results">
      <Skeleton variant="rounded" height={48} />
      {[0, 1, 2].map((i) => (
        <Box key={i} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
          <Skeleton width="45%" />
          <Skeleton width="70%" />
          <Skeleton variant="rounded" height={10} sx={{ mt: 1 }} />
        </Box>
      ))}
      <Skeleton variant="rounded" height={120} />
    </Stack>
  );
}
