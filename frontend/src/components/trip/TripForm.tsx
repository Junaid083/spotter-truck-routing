import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { memo, useState, type FormEvent } from 'react';
import type { IntervalMiles, PlanRequest } from '../../api/types';
import { dateTimeLocalToIso, timeZoneLabel, toDateTimeLocalValue } from '../../lib/format';
import { MAX_LOAD_LB, validate, type TripValues } from '../../lib/validation';
import { PlaceField } from './PlaceField';
import { PRESETS, presetLabel } from './presets';

const INTERVALS: IntervalMiles[] = [10, 25, 50];

function defaultDeparture(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return toDateTimeLocalValue(d);
}

interface Props {
  loading: boolean;
  onSubmit: (request: PlanRequest) => void;
}

export const TripForm = memo(function TripForm({ loading, onSubmit }: Props) {
  const [values, setValues] = useState<TripValues>(() => ({
    origin: null,
    destination: null,
    departure: defaultDeparture(),
    load: '42000',
  }));
  const [intervalMiles, setIntervalMiles] = useState<IntervalMiles>(25);
  const [includeHos, setIncludeHos] = useState(true);
  const [submitted, setSubmitted] = useState(false);

  // Errors appear after the first submit attempt, then update live as fields are fixed.
  const errors = submitted ? validate(values) : {};
  const set = <K extends keyof TripValues>(key: K, value: TripValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const departure = dateTimeLocalToIso(values.departure);
    if (Object.keys(validate(values)).length > 0 || !values.origin || !values.destination || !departure) return;
    onSubmit({
      origin: values.origin,
      destination: values.destination,
      departure,
      load_lb: Number(values.load),
      interval_miles: intervalMiles,
      include_hos: includeHos,
    });
  };

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate aria-label="Plan a trip">
      <Stack spacing={1.5}>
        <PlaceField label="Origin" value={values.origin} onChange={(p) => set('origin', p)} error={errors.origin} />
        <PlaceField
          label="Destination"
          value={values.destination}
          onChange={(p) => set('destination', p)}
          error={errors.destination}
        />
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.75 }}>
          <Typography variant="caption" color="text.secondary">
            Try:
          </Typography>
          {PRESETS.map((p) => (
            <Chip
              key={presetLabel(p)}
              label={presetLabel(p)}
              size="small"
              variant="outlined"
              onClick={() => setValues((v) => ({ ...v, origin: p.origin, destination: p.destination }))}
            />
          ))}
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField
            label="Departure"
            type="datetime-local"
            value={values.departure}
            onChange={(e) => set('departure', e.target.value)}
            error={Boolean(errors.departure)}
            helperText={errors.departure ?? `Your local time (${timeZoneLabel()})`}
            required
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ flex: 1.4 }}
          />
          <TextField
            label="Load weight"
            type="number"
            value={values.load}
            onChange={(e) => set('load', e.target.value)}
            error={Boolean(errors.load)}
            helperText={errors.load ?? `0 to ${MAX_LOAD_LB.toLocaleString()}`}
            required
            slotProps={{
              htmlInput: { min: 0, max: MAX_LOAD_LB, step: 1000, inputMode: 'numeric' },
              input: { endAdornment: <InputAdornment position="end">lb</InputAdornment> },
            }}
            sx={{ flex: 1 }}
          />
        </Stack>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" id="interval-label" color="text.secondary">
              Checkpoint every
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={intervalMiles}
              onChange={(_, v: IntervalMiles | null) => v && setIntervalMiles(v)}
              aria-labelledby="interval-label"
            >
              {INTERVALS.map((mi) => (
                <ToggleButton key={mi} value={mi} aria-label={`${mi} miles`}>
                  {mi} mi
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Stack>
          <FormControlLabel
            control={<Switch checked={includeHos} onChange={(e) => setIncludeHos(e.target.checked)} size="small" />}
            label={<Typography variant="body2">Include required driver breaks (HOS)</Typography>}
            sx={{ mr: 0 }}
          />
        </Stack>
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={loading}
          startIcon={loading ? <CircularProgress size={18} color="inherit" /> : undefined}
        >
          {loading ? 'Checking routes and weather…' : 'Plan trip'}
        </Button>
      </Stack>
    </Box>
  );
});
