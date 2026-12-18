import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { flushPendingAutoBackup, scheduleAutoBackup } from '../services/autoBackupService';

/**
 * Watches all persisted application data (programs, deliveries, stationName)
 * and schedules an automatic background JSON backup overwrite in the configured
 * folder whenever the user creates, modifies, or deletes any record.
 */
export function useAutoBackup(ready: boolean): void {
  const baselineRef = useRef<string | null>(null);

  const dataFingerprint = useLiveQuery(async () => {
    if (!ready) return undefined;
    const [programs, deliveries, stationRow] = await Promise.all([
      db.programs.orderBy('orderIndex').toArray(),
      db.deliveries.toArray(),
      db.settings.get('stationName'),
    ]);

    const stationName = (stationRow?.value as string | undefined) || 'RB Control Musical';
    const progSig = programs
      .map(
        (p) =>
          `${p.id ?? ''}:${p.orderIndex}:${p.name}:${p.frequencyType}:${p.daysOfWeek.join(',')}:${p.isSpecial ? 1 : 0}:${p.scheduleTime || ''}:${p.responsible || ''}:${p.notes || ''}:${p.active ? 1 : 0}:${p.updatedAt}`
      )
      .join('|');
    const delSig = deliveries
      .map((d) => `${d.id ?? ''}:${d.programId}:${d.date}:${d.status}:${d.note || ''}:${d.updatedAt}`)
      .join('|');

    return `${stationName}##${progSig}##${delSig}`;
  }, [ready]);

  useEffect(() => {
    if (!ready || dataFingerprint === undefined) return;

    if (baselineRef.current === null) {
      // First load snapshot: store baseline without treating initial mount as an edit
      baselineRef.current = dataFingerprint;
      return;
    }

    if (baselineRef.current !== dataFingerprint) {
      baselineRef.current = dataFingerprint;
      scheduleAutoBackup(550);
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
