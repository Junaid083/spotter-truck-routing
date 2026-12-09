# Weather-Aware Truck Routing

A trip planner for trucks. It finds three routes between two places, checks the forecast at the hour the truck reaches each point on each route, and recommends the route with the least weather risk.

- **Live app:** https://spotter-truck-routing-alpha.vercel.app
- **Walkthrough video (Loom):** https://www.loom.com/share/988800a8d9324db9a720e89e54873176

Stack: Django + Django REST Framework (Python 3.12), React 19 + TypeScript + MUI + MapLibre + deck.gl.

## Run it

With Docker:

```bash
docker compose up --build
```

Open http://localhost:8000.

Without Docker (needs [uv](https://docs.astral.sh/uv/) and Node 26):

```bash
cd backend
DJANGO_DEBUG=1 uv run python manage.py runserver   # API on http://localhost:8000

cd frontend
npm install && npm run dev                          # app on http://localhost:5173
```

There is no database. All settings are optional and listed in [`.env.example`](.env.example). Set `TOMTOM_API_KEY` to use TomTom truck routing; without it the app uses the public OSRM server.

Tests:

```bash
cd backend && uv run pytest -q
cd frontend && npm run test
```

## How it works

1. **Routes.** Three route options from the routing API. If it returns fewer, the app asks for routes through points to the side of the direct line and keeps the fastest ones that are really different.
2. **Checkpoints.** One every 10, 25 or 50 miles (your choice), plus the start and the destination, each with the truck's arrival time.
3. **Weather.** The Open-Meteo forecast (wind, rain, snow) for each checkpoint at the hour the truck gets there.
4. **Risk.** Each checkpoint gets a level from the wind, rain and snow tables in the brief, then the load rules. The checkpoint's level is the worst of the three.
5. **Recommendation.** Routes are ranked by fewest Severe miles, then fewest High miles, then lowest average risk, then shortest travel time.
6. **Map.** Routes, checkpoints coloured by risk, arrival times and a summary per route. The weather heatmap covers the route corridor, with a slider for 0–48 hours from departure.

## Decisions where the brief was open

- **Shared range edges** (rain 0.25 is in both Moderate and High): a value on an edge takes the higher level, except where the brief writes `>` or `≥`.
- **No Travel in the ranking:** No Travel miles are compared first, before Severe miles.
- **Driver breaks:** arrival times include a 30-minute break after 8 hours of driving and a 10-hour rest after 11. This can be switched off in the form.
- **Wind:** risk uses sustained wind. Gusts are shown but not scored.

## Limitations

- Without a TomTom key, routing uses the public OSRM server: car routes with speeds capped at 65 mph, and a new plan can take 10 seconds or more. The TomTom code path is covered by mocked tests only, not run against the live API.
- Open-Meteo's free tier limits requests per minute, so several new trips in one minute can fail with a "try again in a minute" message.
- The heatmap covers 48 hours from departure; a longer trip runs past the end of the slider.
- Departures are limited to the next 14 days, the forecast range.
