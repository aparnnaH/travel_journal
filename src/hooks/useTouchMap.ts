// Touch behavior for the world maps on phones and tablets.
// Mouse-driven screens keep the default drag, zoom and wording.
'use client';

import { useCallback } from 'react';
import { useMediaQuery } from './useMediaQuery';

const TOUCH_LAYOUT_QUERY = '(max-width: 639px), (pointer: coarse)';
const TOUCH_MAX_ZOOM = 12;
const TOUCH_ZOOM_FACTOR = 1.6;

interface TouchMapOptions {
  zoom: number;
  maxZoom: number;
  zoomStep: number;
}

export function useTouchMap({ zoom, maxZoom, zoomStep }: TouchMapOptions) {
  const isTouchLayout = useMediaQuery(TOUCH_LAYOUT_QUERY);
  const isZoomedIn = zoom > 1;

  // At the full world view one finger scrolls the page and two fingers zoom.
  // Once zoomed in, one finger moves the map. The first check is d3's default.
  const filterZoomEvent = useCallback(
    (event: MouseEvent | TouchEvent) => {
      if (event.ctrlKey || ('button' in event && event.button)) return false;
      if (!isTouchLayout || !('touches' in event)) return true;
      return isZoomedIn || event.touches.length > 1;
    },
    [isTouchLayout, isZoomedIn]
  );

  return {
    isTouchLayout,
    maxZoom: isTouchLayout ? TOUCH_MAX_ZOOM : maxZoom,
    zoomIn: (current: number) => (isTouchLayout ? current * TOUCH_ZOOM_FACTOR : current + zoomStep),
    zoomOut: (current: number) => (isTouchLayout ? current / TOUCH_ZOOM_FACTOR : current - zoomStep),
    // react-simple-maps types this callback as receiving an element, but it is
    // called with the DOM event.
    filterZoomEvent: filterZoomEvent as unknown as (element: SVGElement) => boolean,
    mapStyle: isTouchLayout ? { touchAction: isZoomedIn ? 'none' : 'pan-x pan-y' } : undefined,
  };
}
