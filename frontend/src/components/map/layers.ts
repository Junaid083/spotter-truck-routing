import { COORDINATE_SYSTEM, type Layer, type PickingInfo } from '@deck.gl/core';
import { BitmapLayer, IconLayer, PathLayer, ScatterplotLayer } from '@deck.gl/layers';
import type { Checkpoint, LonLat, Place, Stop } from '../../api/types';
import { riskLevel } from '../../lib/risk';
import type { PreparedRoute, RiskSegment } from '../../lib/routes';
import { BREAK_ICON, DESTINATION_ICON, ORIGIN_ICON, REST_ICON, TRUCK_ICON, TRUCK_MUTED_ICON, type MapIcon } from './icons';

export interface Truck {
  routeId: string;
  position: LonLat;
  selected: boolean;
}

export interface HeatmapFrame {
  image: ImageData;
  bounds: [number, number, number, number];
}

interface Endpoint {
  icon: MapIcon;
  position: LonLat;
}

/**
 * The static part of the map for one plan and selection. Built once (memoised by the caller) so
 * that per-frame layer rebuilds pass the same data arrays and deck.gl skips re-tessellating paths.
 */
export interface Scene {
  selected: PreparedRoute | null;
  /** `[selected]`, or empty. */
  selectedList: PreparedRoute[];
  others: PreparedRoute[];
  endpoints: Endpoint[];
}

export function buildScene(
  routes: PreparedRoute[],
  selectedId: string | null,
  origin: Place | null,
  destination: Place | null,
): Scene {
  const selected = routes.find((r) => r.route.id === selectedId) ?? null;
  const endpoints: Endpoint[] = [];
  if (origin) endpoints.push({ icon: ORIGIN_ICON, position: [origin.lon, origin.lat] });
  if (destination) endpoints.push({ icon: DESTINATION_ICON, position: [destination.lon, destination.lat] });
  return {
    selected,
    selectedList: selected ? [selected] : [],
    others: routes.filter((r) => r !== selected),
    endpoints,
  };
}

export interface LayerInput {
  scene: Scene;
  activeCheckpoint: number | null;
  heatmap: HeatmapFrame | null;
  /** Draw the heatmap under this basemap layer, so place names stay readable on top of it. */
  heatmapBeforeId: string | undefined;
  trucks: Truck[];
  onSelectRoute: (id: string) => void;
  onHoverCheckpoint: (index: number | null) => void;
  onClickCheckpoint: (index: number) => void;
  onHoverStop: (stop: Stop | null) => void;
}

const WHITE: [number, number, number, number] = [255, 255, 255, 235];
const MUTED: [number, number, number, number] = [125, 135, 150, 210];

export function buildLayers(input: LayerInput): Layer[] {
  const { scene, activeCheckpoint } = input;
  const { selected, others } = scene;
  const layers: Layer[] = [];

  if (input.heatmap) {
    layers.push(
      new BitmapLayer({
        id: 'heatmap',
        image: input.heatmap.image,
        bounds: input.heatmap.bounds,
        // The grid is regular in degrees; let deck.gl reproject it to Web Mercator per pixel.
        _imageCoordinateSystem: COORDINATE_SYSTEM.LNGLAT,
        beforeId: input.heatmapBeforeId,
      }),
    );
  }

  layers.push(
    new PathLayer<PreparedRoute>({
      id: 'routes-muted-casing',
      data: others,
      getPath: (r) => r.route.geometry,
      getColor: WHITE,
      getWidth: 8,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
    }),
    new PathLayer<PreparedRoute>({
      id: 'routes-muted',
      data: others,
      getPath: (r) => r.route.geometry,
      getColor: MUTED,
      getWidth: 4,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [31, 58, 95, 230],
      onClick: ({ object }: PickingInfo<PreparedRoute>) => {
        if (object) input.onSelectRoute(object.route.id);
        return true;
      },
    }),
  );

  if (selected) {
    layers.push(
      new PathLayer<PreparedRoute>({
        id: 'route-selected-casing',
        data: scene.selectedList,
        getPath: (r) => r.route.geometry,
        getColor: WHITE,
        getWidth: 11,
        widthUnits: 'pixels',
        capRounded: true,
        jointRounded: true,
      }),
      new PathLayer<RiskSegment>({
        id: 'route-selected-risk',
        data: selected.segments,
        getPath: (s) => s.path,
        getColor: (s) => riskLevel(s.risk).rgb,
        getWidth: 6,
        widthUnits: 'pixels',
        capRounded: true,
        jointRounded: true,
      }),
      new ScatterplotLayer<Checkpoint>({
        id: 'checkpoints',
        data: selected.route.checkpoints,
        getPosition: (c) => [c.lon, c.lat],
        getFillColor: (c) => riskLevel(c.risk).rgb,
        getLineColor: (c) => (c.index === activeCheckpoint ? [31, 58, 95] : [255, 255, 255]),
        getRadius: (c) => (c.index === activeCheckpoint ? 9 : 5),
        radiusUnits: 'pixels',
        stroked: true,
        lineWidthUnits: 'pixels',
        getLineWidth: (c) => (c.index === activeCheckpoint ? 3 : 1.5),
        pickable: true,
        updateTriggers: { getRadius: activeCheckpoint, getLineColor: activeCheckpoint, getLineWidth: activeCheckpoint },
        transitions: { getRadius: 120 },
        onHover: ({ object }: PickingInfo<Checkpoint>) => input.onHoverCheckpoint(object ? object.index : null),
        onClick: ({ object }: PickingInfo<Checkpoint>) => {
          if (object) input.onClickCheckpoint(object.index);
          return true;
        },
      }),
      new IconLayer<Stop>({
        id: 'stops',
        data: selected.route.stops,
        getPosition: (s) => [s.lon, s.lat],
        getIcon: (s) => (s.kind === 'rest' ? REST_ICON : BREAK_ICON),
        getSize: 26,
        sizeUnits: 'pixels',
        pickable: true,
        onHover: ({ object }: PickingInfo<Stop>) => input.onHoverStop(object ?? null),
      }),
    );
  }

  layers.push(
    new IconLayer<Endpoint>({
      id: 'endpoints',
      data: scene.endpoints,
      getPosition: (e) => e.position,
      getIcon: (e) => e.icon,
      getSize: (e) => (e.icon === ORIGIN_ICON ? 22 : 34),
      sizeUnits: 'pixels',
    }),
    new IconLayer<Truck>({
      id: 'trucks',
      data: input.trucks,
      getPosition: (t) => t.position,
      getIcon: (t) => (t.selected ? TRUCK_ICON : TRUCK_MUTED_ICON),
      getSize: (t) => (t.selected ? 34 : 26),
      sizeUnits: 'pixels',
    }),
  );

  return layers;
}
