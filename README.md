# Weather-Aware Truck Routing

A trip planner for trucks. It finds three routes between two places, checks the forecast at the hour the truck will reach each point along each route, and recommends the route with the least weather risk.

- **Live app:** TODO: add link
- **Walkthrough video (Loom):** TODO: add link

Stack: Django + Django REST Framework (Python 3.12) on the backend, React 19 + TypeScript + MUI + MapLibre + deck.gl on the frontend.

## What it does

| Requirement | Where it is |
| --- | --- |
| Origin, destination, departure date/time, load weight | Trip form with place search (`TripForm.tsx`, `/api/geocode`). Three preset trips for a quick demo. |
| 3 route options from a routing API | TomTom truck routing, or OSRM without a key. Via-point routes fill the gap when the router returns fewer than 3 (`alternatives.py`). |
| Weather every 10 / 25 / 50 miles at the truck's ETA | User picks the interval. ETAs follow the router's segment times plus driver breaks (`checkpoints.py`, `hos.py`, `planner.py`). |
| Risk from the given wind / rain / snow / load rules | `risk.py`, tested at every boundary. |
| Recommend the best route | No Travel miles, then Severe miles, then High miles, then average risk, then travel time (`ranking.py`). The UI shows a table with each route's values and a sentence explaining why each other route ranks lower. |
| Map with routes, checkpoints, risk, ETAs, summaries | Selected route is coloured by risk per checkpoint. Route cards, checkpoint list, map popups, break/rest stops. |
| Weather heatmap along the corridor, 0-48 h slider | Risk, wind, rain or snow over a 40-mile corridor around all routes. The slider also moves a truck along each route. Play button animates the 48 hours. |

## Run it

### Docker (one command)

```bash
docker compose up --build
```

Open http://localhost:8000. This runs the app (Django serving the built React app) and a Redis cache.

### Local development

Backend (needs [uv](https://docs.astral.sh/uv/)):

```bash
cd backend
DJANGO_DEBUG=1 uv run python manage.py runserver   # http://localhost:8000
```

There is no database, so there are no migrations to run.

Frontend (Node 26, as used in CI and the Dockerfile):

```bash
cd frontend
npm install && npm run dev   # http://localhost:5173
```

Vite proxies `/api` to `http://localhost:8000`. Set `VITE_PROXY_TARGET` to point it elsewhere.

### Tests and lint

```bash
cd backend
uv run pytest -q
uv run ruff check . && uv run ruff format --check .

cd frontend
npm run test
npm run lint
npm run typecheck
```

### Environment variables

All are listed with comments in [`.env.example`](.env.example). Everything is optional for local runs. Two worth knowing:

- `TOMTOM_API_KEY`: turns on TomTom truck routing and TomTom place search. Without it the app uses OSRM and Photon (see [Third-party services](#third-party-services)).
- `REDIS_URL`: shared cache. Without it each process uses an in-memory cache. `docker compose` sets it for you.

## How it works

`POST /api/plan` runs this pipeline (`planner.py`):

1. **Routes.** Ask the router for its best route and alternatives. Drop near-duplicates. If fewer than 3 remain, ask for routes forced through via-points to the side of the straight line and keep the distinct ones.
2. **Checkpoints.** Place one at mile 0, every N miles, and at the destination.
3. **ETAs.** Driving time to each checkpoint comes from the router's per-segment times. Add hours-of-service stops to get clock time.
4. **Weather.** One batched, cached Open-Meteo lookup for every checkpoint on every route. Each checkpoint reads the forecast hour nearest its ETA.
5. **Risk.** Classify wind (after load rules), rain and snow. The checkpoint's level is the worst of the three.
6. **Ranking.** Sum miles per level for each route, rank, and explain the result.

The frontend then sends the three route lines and the departure time to `POST /api/heatmap`, which returns a grid of points around the routes with all 49 hourly frames (the departure hour to 48 h later) in one response.

### API

| Endpoint | What it does |
| --- | --- |
| `POST /api/plan` | Origin, destination, departure, load, interval, HOS on/off → 3 ranked routes with checkpoints, stops and the recommendation. |
| `POST /api/heatmap` | Route lines + load (+ optional departure) → corridor grid with risk, wind, rain and snow for 49 hours from the departure hour (default: now), as flat arrays. |
| `GET /api/geocode?q=` | Place search for the form (US, Canada, Mexico). |
| `GET /api/health` | Health check. |

`plan` and `heatmap` are rate limited per client IP (`PLAN_RATE_LIMIT`, default 60/hour each), because each call spends third-party API quota.

### Backend modules (`backend/trips/services/`)

| File | Responsibility |
| --- | --- |
| `risk.py` | Wind, rain, snow thresholds, load rules, overall level. |
| `ranking.py` | Sort order, rounding for ties, "why this route" comparisons. |
| `planner.py` | The pipeline above. Builds the response, warnings and the truck timeline for the map. |
| `alternatives.py` | Always try to return 3 distinct routes. Route cache. |
| `checkpoints.py` | Checkpoint placement and the miles each one stands for. |
| `hos.py` | Hours-of-service breaks and rests, driving time to clock time. |
| `route_model.py` | Provider-neutral route: coordinates plus cumulative driving time per point. |
| `geometry.py` | Haversine, point at distance, Douglas-Peucker simplification, via-point offsets. |
| `weather.py` | Open-Meteo client: 0.1° cells, batching, caching, nearest-hour lookup. |
| `heatmap.py` | Corridor grid sizing and the 49 hourly frames. |
| `geocoding.py` | TomTom Search or Photon. |
| `providers/` | `tomtom.py` (truck mode), `osrm.py` (car profile, speed cap), shared interface in `base.py`. |

`views.py` and `serializers.py` only validate input and map errors to status codes.

### Frontend modules (`frontend/src/`)

| File | Responsibility |
| --- | --- |
| `App.tsx` | Layout, plan/heatmap state, route and checkpoint selection. |
| `hooks/usePlan.ts`, `hooks/useHeatmap.ts` | Requests with cancellation. The heatmap is fetched once per plan. |
| `lib/store.ts` | Tiny observable value used for the slider position. |
| `lib/heatmap.ts` | Decodes frames, upsamples the grid and paints one frame to pixels. |
| `components/map/heatmapImages.ts` | Decoded frames plus a cache of painted images. |
| `components/map/MapView.tsx`, `layers.ts` | MapLibre basemap with a deck.gl overlay: routes, checkpoints, stops, trucks, heatmap. |
| `components/time/TimeControls.tsx` | Slider, play button, metric switch, legend. |
| `lib/geo.ts`, `lib/routes.ts` | Truck position at a given time, risk-coloured route segments. |
| `components/results/` | Recommendation banner, route cards, ranking table, checkpoint list. |

## Risk rules and decisions on ambiguous spec points

The thresholds and load rules are implemented as given. Where the brief left a gap, this is what I chose.

| Spec gap | Decision | Why |
| --- | --- | --- |
| Ranges share edges (rain 0.25 is under both Moderate and High) | A value at a lower bound takes the higher level. The brief's explicit operators win: wind ≥55 is No Travel, rain >1.00 and snow >3.0 are No Travel, so exactly 1.00 in/hr rain and 3.0 in/hr snow are Severe. | One rule for all shared edges, and no contradiction with the operators the brief did write. |
| How wind, rain and snow combine | Checkpoint level = the worst of wind (after load rules), rain and snow. | A truck has to cope with the worst condition. |
| How load rules apply | They only raise the wind level, never lower it. "> 30,000 lb" and "> 40,000 lb" are strict, so exactly 30,000 / 40,000 lb don't trigger them. | The rules talk about wind speed and say "more than". |
| Sustained wind or gusts | Sustained 10 m wind is classified. Gusts are shown in the checkpoint popup for information. | The brief gives one wind speed per level, and gusts are short peaks rather than the speed the truck drives in. |
| No Travel is not in the ranking order | It is ranked first: any route with No Travel miles ranks below every route without, then by fewest No Travel miles. If even the best route has some, the UI shows a red "do not drive this trip at this departure time" banner. | The rules say the truck must not drive there, so it can't be traded off against Severe miles. |
| What "miles" at a level means | Each checkpoint stands for the road halfway to its neighbours. The covered miles add up to the route's length. | "Severe miles" is then a real share of the route, and routes with different checkpoint counts compare fairly. The map colours the route the same way. |
| What "average risk" means | Mile-weighted mean of the level, Low = 0 to No Travel = 4. | Consistent with the mile-based criteria above it. |
| Near-ties | Values are rounded before comparing: 0.1 mi, 0.01 average risk, 1 minute. Exact ties keep the router's order. | Float noise shouldn't pick a route that a person would call equal. |
| 10 / 25 / 50 miles | A user choice, default 25. | The brief lists three values without picking one. |
| Which forecast hour | The forecast hour nearest the truck's ETA at that checkpoint. ETAs follow the router's per-segment times, not an average speed. | A truck on an interstate and a truck on a mountain pass don't move at the same speed. |
| Long trips | Hours-of-service stops are added to the ETAs: a 30-minute break after 8 h of driving and a 10-hour rest after 11 h, per shift. No stop is added at the very end. Can be switched off in the form. | Without them a 20-hour drive "arrives" 10+ hours early and reads the wrong forecast hour for most of the trip. This is a simplified model: the 14-hour on-duty window and the 70-hour/8-day cycle are not modelled, and stops are placed by driving time only (no choice of truck stop). |
| Always three routes | Router alternatives first. If there are fewer than 3, up to 6 via-point routes are tried (pushed sideways by 10% or 20% of the straight-line distance, at a third, half or two thirds of the way). A candidate is kept only if at most 80% of its road overlaps an already-kept route (compared on ~1.5-mile cells) and it takes at most 1.5x the fastest route's driving time. If there are still fewer than 3, the UI says so. | Routers often return one or two routes for long trips. A detour that's 3x longer isn't a real option. |
| Units | Requested from Open-Meteo directly in mph and inches. Hourly `rain`, `showers` and `snowfall` are totals for the preceding hour, which is in/hr. Rain is `rain` (large-scale) plus `showers` (convective, e.g. thunderstorms). | No conversion code to get wrong. |

Departures must be within the next 14 days and the trip must end within 15 days, because that's as far as the forecast reaches.

## Performance

### Time slider

Moving the slider makes no network requests and does not re-render the React tree.

- **One fetch.** All 49 hourly frames arrive in one `/api/heatmap` response as flat, frame-major arrays (`index = hour * count + point`). Rain and snow are sent as integer hundredths of an inch. The browser decodes them once into `Float32Array`s and reads a frame as a `subarray`, with no copying.
- **No React state for the slider.** Its position lives in a small observable store (`lib/store.ts`), not in `useState`. Only three things subscribe: the slider's own row (to print the time), the heatmap legend (which re-renders once per hour step, not per slider tick), and the map.
- **Direct map updates.** The map's subscriber calls `overlay.setProps()` on the deck.gl overlay directly. The static part of the scene (route paths, risk segments, checkpoints) is memoised, so deck.gl gets the same data arrays each time and doesn't re-tessellate. Only the heatmap image and the truck positions change.
- **Frame cache.** Painted frames are kept in a 16-entry LRU cache keyed by metric and hour, so scrubbing back and forth reuses images.

**How the heatmap is drawn.** The API grid points sit on regular multiples of the grid spacing, inside the corridor only. The frontend upsamples that grid with Catmull-Rom splines, which pass exactly through every grid value, so a peak is never smoothed away. It then paints an RGBA image using the same fixed colour per risk band as the rest of the app. The corridor edge fades out with a smoothed mask. deck.gl's `BitmapLayer` draws the image, reprojected from lon/lat, under the basemap's labels so place names stay readable.

I chose this over deck.gl's `HeatmapLayer` because that layer is a density estimate: it adds up the weights of nearby points, and by default its colour scale follows the data on screen. Here each colour has to mean a fixed band (for example "35-44 mph = High"), and a value at a point must stay the value, not grow with how many points are near it.

### Backend

- **Weather cache per 0.1° cell and UTC day.** Checkpoints on all three routes and the heatmap grid snap to the same cells, so they share forecasts and the heatmap reuses what the plan already fetched. TTL 60 minutes.
- **Batched Open-Meteo requests.** Up to 50 locations per request, 4 requests in parallel.
- **Route cache.** The three routes for an origin/destination/load are cached for 6 hours. Via-point requests run in parallel.
- **Smaller payloads.** Route geometry is simplified with Douglas-Peucker (~40 m tolerance) and coordinates rounded to 5 decimals. Responses are gzipped. The heatmap grid is capped at 150 points; the spacing is the finest of 0.1° to 2.0° that fits.

### Measured numbers

Measured on a laptop against the public OSRM demo server, without a TomTom key:

| Request | Time / size |
| --- | --- |
| Plan, Denver → Salt Lake City, cold | about 4-15 s, almost all of it waiting on the public routing server, which varies a lot (one Chicago → Dallas plan took 55 s) |
| Same plan repeated, with Redis | 0.08 s |
| Heatmap, cold (~100-150 grid points × 49 hours) | about 2.5-4 s |

## Third-party services

| Service | Used for | Key |
| --- | --- | --- |
| [TomTom Routing](https://developer.tomtom.com/routing-api/documentation) | Routes in truck mode, with the load as `vehicleWeight` | `TOMTOM_API_KEY` |
| [TomTom Search](https://developer.tomtom.com/search-api/documentation) | Place search when the key is set | same key |
| [OSRM public demo](https://project-osrm.org/) | Routes when there is no TomTom key | none |
| [Photon](https://photon.komoot.io/) | Place search when there is no TomTom key | none |
| [Open-Meteo](https://open-meteo.com/) | Hourly wind, gusts, rain, showers, snowfall | none |
| [OpenFreeMap](https://openfreemap.org/) | Basemap tiles (Positron style) | none |

Without a TomTom key the app uses OSRM's car profile. Segment speeds are capped at 65 mph to approximate a truck, but routes ignore truck restrictions. The UI shows a note saying so.

The TomTom provider is covered by unit tests against mocked responses but had not been run against the live TomTom API at the time of writing.

## Testing

**Backend: 101 tests** (`uv run pytest -q`, runs in under a second, no network):

- Risk thresholds at every boundary for wind, rain and snow, including the shared edges.
- Load rules at exactly 30,000 / 40,000 lb and one pound over, and that they never apply below 35 mph.
- Ranking: each criterion in order, No Travel below everything, float noise, exact ties, the "why" explanation.
- Hours of service: no stop at exactly 8 h, breaks and rests on long trips, elapsed time, switched off.
- Checkpoints: count per interval, covered miles summing to route length, positions and times matching mileage.
- Planner scenarios with a fake router and fake weather: calm weather picks the fastest route; a storm on the fast route moves the recommendation; heavy load turns Severe wind into No Travel; weather is read at the truck's arrival hour; HOS delays arrival; all-unsafe trips are flagged; departure window checks; timeline is monotonic.
- Providers: OSRM speed cap and route naming, TomTom request parameters and time interpolation, provider choice by key.
- Weather client: batching, caching, error handling, cell snapping, nearest-hour rounding. Route alternatives and via-point fill-in, route cache.
- Heatmap: grid stays within budget and near the route, frames are complete and frame-major.
- API: input validation, error status codes, SPA fallback not swallowing `/api` or `/assets` paths.

**Frontend: 41 tests in 7 files** (`npm run test`, Vitest): heatmap level classification (mirrors `risk.py`), colours, frame selection and decoding, raster painting; truck position over time including stops; line measuring and slicing; ranking explanations; form validation; API error messages; date formatting.

**CI** (GitHub Actions): ruff lint and format check plus pytest; ESLint, Vitest and production build; then a Docker image build.

## Deployment

One Docker image: a multi-stage build compiles the React app, and Django serves it with WhiteNoise from the same origin as the API, under gunicorn. Redis is optional and only used as a cache. The app has no database.

To deploy on Render with the included `render.yaml` blueprint:

1. In Render, choose **New → Blueprint** and pick this repository.
2. Render creates the Docker web service and a Key Value (Redis) cache, and generates `DJANGO_SECRET_KEY`.
3. Enter `TOMTOM_API_KEY` when prompted, or leave it empty to use OSRM.
4. Deploy. The health check is `/api/health`.

## Limitations and what I'd do next

- **Routing without a key uses the public OSRM demo server.** It has no SLA and no truck profile. It's also most of the cold plan time. Next: TomTom (or a self-hosted router with a truck profile) as the default.
- **HOS model is simplified.** One break and one rest pattern per 11-hour shift. No 14-hour window, no 70-hour cycle, no fuel or loading time.
- **Forecasts are hourly with no interpolation.** A checkpoint reads the nearest hour. The weather cell is 0.1° (about 7 miles north-south).
- **Heatmap wind is rounded to whole mph** to keep the payload small, so a cell at 24.6 mph shows as Moderate in the Wind view. The Risk view and all checkpoint risks use the backend's exact classification.
- **The heatmap covers 48 hours from the departure hour**, not departure to arrival. A trip longer than 48 hours is still planned correctly, but the slider ends before its truck arrives. For a departure more than 13 days out, the window starts earlier so its last hour stays inside the 15-day forecast range.
- **Free weather quota.** Open-Meteo's free tier counts every location as one call: 600 a minute and 10,000 a day. A cold trip uses about 60 for its checkpoints (more at the 10-mile interval) and up to 150 for the heatmap, which is why the grid is capped there and forecasts are cached for an hour. Several new trips inside one minute can still hit the limit; the app then asks you to try again in a minute. Next: a paid weather plan or a self-hosted Open-Meteo.
- **Forecast horizon.** Departures are limited to the next 14 days.
- **No accounts or saved trips.** Stateless by design.
- **One JS bundle** of about 2.5 MB minified (MapLibre, deck.gl, MUI). Not code-split.
- **No end-to-end tests** in the repo. Frontend tests cover the logic in `lib/` and `api/`, not components.
