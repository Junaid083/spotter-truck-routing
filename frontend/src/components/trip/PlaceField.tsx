import Autocomplete from '@mui/material/Autocomplete';
import CircularProgress from '@mui/material/CircularProgress';
import TextField from '@mui/material/TextField';
import { useEffect, useState } from 'react';
import { errorMessage, isAbortError } from '../../api/client';
import { geocode } from '../../api/trips';
import type { Place } from '../../api/types';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';

const MIN_QUERY = 2;

interface Props {
  label: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  error?: string;
}

type Search = { query: string; options: Place[]; error: string | null };

export function PlaceField({ label, value, onChange, error }: Props) {
  const [input, setInput] = useState('');
  const query = useDebouncedValue(input.trim(), 300);
  const [search, setSearch] = useState<Search>({ query: '', options: [], error: null });

  const wantsSearch = query.length >= MIN_QUERY && query !== value?.label;

  useEffect(() => {
    if (!wantsSearch) return;
    const ctrl = new AbortController();
    geocode(query, ctrl.signal)
      .then((options) => setSearch({ query, options, error: null }))
      .catch((err: unknown) => {
        if (!isAbortError(err)) setSearch({ query, options: [], error: errorMessage(err) });
      });
    return () => ctrl.abort();
  }, [query, wantsSearch]);

  const loading = wantsSearch && search.query !== query;
  const options = wantsSearch && !loading ? search.options : [];
  let noOptionsText = 'Type at least 2 letters';
  if (loading) noOptionsText = 'Searching…';
  else if (wantsSearch) noOptionsText = search.error ?? 'No places found';

  return (
    <Autocomplete<Place>
      value={value}
      onChange={(_, place) => onChange(place)}
      inputValue={input}
      onInputChange={(_, text) => setInput(text)}
      // The current value is an option too, so MUI doesn't warn about a value missing from options,
      // but the list only shows it while the input still reads its label: a new query lists only its results.
      options={value && !options.some((o) => samePlace(o, value)) ? [value, ...options] : options}
      filterOptions={(all) => (value && input === value.label ? all : options)}
      getOptionLabel={(o) => o.label}
      isOptionEqualToValue={samePlace}
      getOptionKey={(o) => `${o.label}|${o.lat}|${o.lon}`}
      loading={loading}
      loadingText="Searching…"
      noOptionsText={noOptionsText}
      autoHighlight
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required
          error={Boolean(error)}
          helperText={error}
          slotProps={{
            ...params.slotProps,
            input: {
              ...params.slotProps.input,
              endAdornment: (
                <>
                  {loading && <CircularProgress color="inherit" size={16} />}
                  {params.slotProps.input.endAdornment}
                </>
              ),
            },
          }}
        />
      )}
    />
  );
}

function samePlace(a: Place, b: Place): boolean {
  return a.label === b.label && a.lat === b.lat && a.lon === b.lon;
}
