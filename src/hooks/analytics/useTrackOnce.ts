// Tracks a parameterless event once per page visit, when `ready` becomes true.
'use client';

import { useEffect, useRef } from 'react';
import { track } from '@/lib/analytics';

export function useTrackOnce(event: 'map_opened' | 'passport_opened', ready: boolean) {
  const hasTrackedRef = useRef(false);

  useEffect(() => {
    if (!ready || hasTrackedRef.current) return;

    hasTrackedRef.current = true;
    track(event);
  }, [event, ready]);
}
