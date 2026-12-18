import { useEffect, useMemo, useRef } from 'react';
import { flushPendingAutoBackup, scheduleAutoBackup } from '../services/autoBackupService';
import type { DeliveryRecord, Program } from '../types';

/**
 * Watches live workspace data (from Convex real-time sync) and schedules
 * an automatic background JSON backup overwrite in the configured local folder
 * whenever any change arrives from either this device or another device.
 */
export function useAutoBackup(
  ready: boolean,
  programs: Program[],
  deliveries: DeliveryRecord[],
  stationName: string
): void {
  const baselineRef = useRef<string | null>(null);

  const dataFingerprint = useMemo(() => {
    if (!ready) return undefined;
    const progSig = programs
      .map(
        (p) =>
          `${p.id ?? ''}:${p.orderIndex}:${p.name}:${p.frequencyType}:${p.daysOfWeek.join(',')}:${p.isSpecial ? 1 : 0}:${p.scheduleTime || ''}:${p.responsible || ''}:${p.notes || ''}:${p.active ? 1 : 0}:${p.updatedAt}`
      )
      .join('|');
    const delSig = deliveries
      .map((d) => `${d.id ?? ''}:${d.programId}:${d.date}:${d.status}:${d.note || ''}:${d.updatedAt}`)
      .join('|');

    return `${stationName || 'SRG Música'}##${progSig}##${delSig}`;
  }, [ready, programs, deliveries, stationName]);

  useEffect(() => {
    if (!ready || dataFingerprint === undefined) return;

    if (baselineRef.current === null) {
      baselineRef.current = dataFingerprint;
      return;
    }

    if (baselineRef.current !== dataFingerprint) {
      baselineRef.current = dataFingerprint;
      scheduleAutoBackup(650);
    }
  }, [ready, dataFingerprint]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingAutoBackup();
      }
    };
    const handlePageHide = () => {
      flushPendingAutoBackup();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);
}
