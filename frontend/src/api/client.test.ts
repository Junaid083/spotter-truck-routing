import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, request, validationMessages } from './client';

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('validationMessages', () => {
  it('flattens nested DRF errors into readable lines', () => {
    expect(
      validationMessages({
        origin: { lat: ['Ensure this value is less than or equal to 90.'] },
        load_lb: ['Ensure this value is less than or equal to 80000.'],
        non_field_errors: ['Origin and destination are the same place.'],
      }),
    ).toEqual([
      'Origin latitude: Ensure this value is less than or equal to 90.',
      'Load weight: Ensure this value is less than or equal to 80000.',
      'Origin and destination are the same place.',
    ]);
  });
});

describe('request', () => {
  it('surfaces the backend detail message', async () => {
    mockFetch(404, { detail: 'No drivable route between these places.' });
    await expect(request('/api/plan')).rejects.toEqual(new ApiError(404, 'No drivable route between these places.'));
  });

  it('explains throttling with the wait time', async () => {
    mockFetch(429, { detail: 'Request was throttled.' }, { 'Retry-After': '125' });
    await expect(request('/api/plan')).rejects.toThrow('Try again in 3 minutes.');
  });

  it('joins field validation errors', async () => {
    mockFetch(400, { departure: ['Datetime has wrong format.'] });
    await expect(request('/api/plan')).rejects.toThrow('Departure: Datetime has wrong format.');
  });

  it('reports network failures plainly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(request('/api/plan')).rejects.toThrow('Could not reach the server');
  });
});
