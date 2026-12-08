import { Popup, type Map as MaplibreMap } from 'maplibre-gl';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { LonLat } from '../../api/types';

interface Props {
  map: MaplibreMap;
  position: LonLat;
  children: ReactNode;
}

/** A MapLibre popup (so it follows the map while panning) with React content portalled into it. */
export function MapPopup({ map, position, children }: Props) {
  const [container] = useState(() => document.createElement('div'));
  const [popup] = useState(
    () =>
      new Popup({
        closeButton: false,
        closeOnClick: false,
        focusAfterOpen: false,
        offset: 14,
        maxWidth: '280px',
        className: 'map-popup',
      }).setLngLat(position),
  );

  useEffect(() => {
    popup.setDOMContent(container).addTo(map);
    return () => {
      popup.remove();
    };
  }, [map, popup, container]);

  useEffect(() => {
    popup.setLngLat(position);
  }, [popup, position]);

  return createPortal(children, container);
}
