'use client';

import {useEffect, useState} from 'react';
import {API} from './telemetry';

export type ReplayReading = {sequence: number; viscosityCp: number; simulatedWaterPpm: number;
  relativeHumidityPercent: number; particleCount14: number};

export function useReplayReading(machine?: string, cycleId?: string | null, token?: string) {
  const [reading, setReading] = useState<ReplayReading | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    setReading(null);
    setUnavailable(false);
    if (!machine || !cycleId || !token) return;
    const session = new AbortController();
    const url = API + '/api/v1/machines/' + machine + '/oil-replay/reading?' + new URLSearchParams({cycleId});
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      const started = performance.now();
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          headers: {Authorization: 'Bearer ' + token},
          signal: AbortSignal.any([session.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Replay reading unavailable');
        const next = await response.json() as ReplayReading;
        if (!Number.isInteger(next.sequence) || !Number.isFinite(next.viscosityCp) ||
            !Number.isFinite(next.simulatedWaterPpm) || !Number.isFinite(next.relativeHumidityPercent) ||
            !Number.isFinite(next.particleCount14)) throw new Error('Invalid replay reading');
        if (session.signal.aborted) return;
        setReading(next);
        setUnavailable(false);
      } catch {
        if (session.signal.aborted) return;
        setReading(null);
        setUnavailable(true);
      }
      if (!session.signal.aborted) timer = setTimeout(refresh, Math.max(0, 1000 - (performance.now() - started)));
    }

    void refresh();
    return () => {
      session.abort();
      clearTimeout(timer);
    };
  }, [machine, cycleId, token]);

  return {reading, unavailable};
}
