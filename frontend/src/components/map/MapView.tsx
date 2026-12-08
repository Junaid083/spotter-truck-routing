import { MapboxOverlay } from '@deck.gl/mapbox';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import { Map as MaplibreMap, NavigationControl, type PaddingOptions } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Place, Stop } from '../../api/types';
import { boundsOf, mileAtTime, pointAtMile } from '../../lib/geo';
import { frameIndex, type Metric } from '../../lib/heatmap';
import type { PreparedRoute } from '../../lib/routes';
import type { ValueStore } from '../../lib/store';
import { CheckpointDetails, StopDetails } from './MarkerDetails';
import type { HeatmapImages } from './heatmapImages';
import { buildLayers, buildScene, type Truck } from './layers';
import { MapPopup } from './MapPopup';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const CONTIGUOUS_US = { center: [-98.5, 39.5] as [number, number], zoom: 3.4 };

export interface MapViewProps {
  routes: PreparedRoute[];
  selectedId: string | null;
  onSelectRoute: (id: string) => void;
  activeCheckpoint: number | null;
  onHoverCheckpoint: (index: number | null) => void;
  onClickCheckpoint: (index: number | null) => void;
  origin: Place | null;
  destination: Place | null;
  heatmap: HeatmapImages | null;
  heatmapVisible: boolean;
  metric: Metric;
  /** Slider position in hours after `timeStartMs`. Read on every frame, never through React state. */
  hourOffset: ValueStore<number>;
  timeStartMs: number | null;
  /** Space the fitted routes should keep clear of (e.g. for the time controls over the map). */
  fitPadding: PaddingOptions;
}

function hasWebGL(): boolean {
  return Boolean(document.createElement('canvas').getContext('webgl2'));
}

export function MapView(props: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const [map, setMap] = useState<MaplibreMap | null>(null);
  // WebGL support can't change during the session, so check once up front.
  const [webglSupported] = useState(hasWebGL);
  const [labelLayerId, setLabelLayerId] = useState<string | undefined>(undefined);
  const [hoveredStop, setHoveredStop] = useState<Stop | null>(null);

  const { routes, selectedId, origin, destination, hourOffset } = props;
  const scene = useMemo(
    () => buildScene(routes, selectedId, origin, destination),
    [routes, selectedId, origin, destination],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglSupported) return;
    const instance = new MaplibreMap({
      container,
      style: STYLE_URL,
      ...CONTIGUOUS_US,
      attributionControl: { compact: true },
    });
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const overlay = new MapboxOverlay({
      interleaved: true,
      layers: [],
      getCursor: ({ isHovering, isDragging }) => (isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab'),
    });
    instance.addControl(overlay);
    overlayRef.current = overlay;
    instance.once('load', () => {
      setLabelLayerId(instance.getStyle().layers.find((l) => l.type === 'symbol')?.id);
      setMap(instance);
    });
    return () => {
      overlayRef.current = null;
      instance.remove();
    };
  }, [webglSupported]);

  // Everything draw() needs, refreshed after each render so the time subscription sees current props.
  const latest = useRef({ props, scene, labelLayerId });
  useEffect(() => {
    latest.current = { props, scene, labelLayerId };
  });

  const draw = useCallback(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const { props: p, scene: s, labelLayerId: beforeId } = latest.current;
    const hour = p.hourOffset.get();

    let heatmapFrame = null;
    if (p.heatmap && p.heatmapVisible) {
      const frame = frameIndex(hour, p.heatmap.hours);
      heatmapFrame = { image: p.heatmap.image(p.metric, frame), bounds: p.heatmap.sampler.bounds };
    }

    const trucks: Truck[] = [];
    if (p.timeStartMs !== null) {
      const unix = p.timeStartMs / 1000 + hour * 3600;
      for (const r of p.routes) {
        const mile = mileAtTime(r.route.timeline, unix);
        if (mile === null) continue;
        trucks.push({ routeId: r.route.id, position: pointAtMile(r.line, mile), selected: r === s.selected });
      }
      trucks.sort((a, b) => Number(a.selected) - Number(b.selected)); // selected drawn last, on top
    }

    overlay.setProps({
      layers: buildLayers({
        scene: s,
        activeCheckpoint: p.activeCheckpoint,
        heatmap: heatmapFrame,
        heatmapBeforeId: beforeId,
        trucks,
        onSelectRoute: p.onSelectRoute,
        onHoverCheckpoint: p.onHoverCheckpoint,
        onClickCheckpoint: p.onClickCheckpoint,
        onHoverStop: setHoveredStop,
      }),
      onClick: (info) => {
        if (!info.picked) latest.current.props.onClickCheckpoint(null);
      },
    });
  }, []);

  useEffect(draw);
  useEffect(() => hourOffset.subscribe(draw), [hourOffset, draw]);

  // Paint the active metric's other frames while idle, from the slider's hour on, so Play and
  // scrubbing hit the cache. Stops when the heatmap or metric changes or the heatmap is hidden.
  const { heatmap, heatmapVisible, metric } = props;
  useEffect(() => {
    if (!heatmap || !heatmapVisible) return;
    heatmap.prerender(metric, frameIndex(hourOffset.get(), heatmap.hours));
    return () => heatmap.cancel();
  }, [heatmap, heatmapVisible, metric, hourOffset]);

  useEffect(() => {
    if (!map || routes.length === 0) return;
    map.fitBounds(boundsOf(routes.map((r) => r.route.geometry)), {
      padding: latest.current.props.fitPadding,
      duration: 700,
    });
  }, [map, routes]);

  const checkpoint =
    props.activeCheckpoint !== null ? scene.selected?.route.checkpoints[props.activeCheckpoint] : undefined;

  return (
    <Box sx={{ position: 'absolute', inset: 0 }}>
      <Box ref={containerRef} sx={{ position: 'absolute', inset: 0 }} role="region" aria-label="Route map" />
      {!webglSupported && (
        <Alert severity="error" sx={{ position: 'absolute', top: 16, left: 16, right: 16 }}>
          The map needs WebGL, which this browser has turned off or does not support.
        </Alert>
      )}
      {map && checkpoint && (
        <MapPopup map={map} position={[checkpoint.lon, checkpoint.lat]}>
          <CheckpointDetails checkpoint={checkpoint} />
        </MapPopup>
      )}
      {map && hoveredStop && !checkpoint && (
        <MapPopup map={map} position={[hoveredStop.lon, hoveredStop.lat]}>
          <StopDetails stop={hoveredStop} />
        </MapPopup>
      )}
    </Box>
  );
}
