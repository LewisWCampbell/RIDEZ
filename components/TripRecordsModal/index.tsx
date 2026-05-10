'use client';
import { useEffect, useState } from 'react';
import styles from './index.module.css';
import { useDriverScore } from '@/stores/driverScoreStore';
import { useTripmeter } from '@/stores/tripmeterStore';
import { useTelemetry } from '@/stores/telemetryStore';

export type TripRecordsModalProps = {
  open: boolean;
  onClose: () => void;
};

function formatSeconds(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function TripRecordsModal({ open, onClose }: TripRecordsModalProps) {
  const maxG = useDriverScore((s) => s.maxG);
  const topCornerG = useDriverScore((s) => s.topCornerG);
  const gEvents = useDriverScore((s) => s.gEvents);
  const tripStartTs = useDriverScore((s) => s.tripStartTs);
  const secondsOnScoredRoads = useDriverScore((s) => s.secondsOnScoredRoads);
  const resetTrip = useDriverScore((s) => s.resetTrip);
  const tripmeterMeters = useTripmeter((s) => s.meters);
  const sample = useTelemetry((s) => s.sample);

  // Tick state so the trip duration display refreshes every second while
  // the modal is open. Using state (instead of Date.now() at render time)
  // keeps the render impure-call-free for React's strict checks.
  const [now, setNow] = useState(() => tripStartTs);
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [open]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  const tripDurationSec = (now - tripStartTs) / 1000;
  const speedMps = sample?.speedMps ?? null;
  const stationary = speedMps === null || speedMps < 1.5;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Trip records">
      <div className={styles.sheet}>
        <div className={styles.header}>
          <span className={styles.title}>TRIP RECORDS</span>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close">×</button>
        </div>

        {!stationary && (
          <div className={styles.warningStrip}>
            CURRENTLY MOVING — KEEP EYES ON THE ROAD
          </div>
        )}

        <div className={styles.grid}>
          <div className={styles.cell}>
            <span className={styles.cellLabel}>MAX G</span>
            <span className={styles.cellValue}>{maxG.toFixed(2)}<span className={styles.unit}>g</span></span>
          </div>
          <div className={styles.cell}>
            <span className={styles.cellLabel}>TOP CORNER</span>
            <span className={styles.cellValue}>{topCornerG.toFixed(2)}<span className={styles.unit}>g</span></span>
          </div>
          <div className={styles.cell}>
            <span className={styles.cellLabel}>G EVENTS</span>
            <span className={styles.cellValue}>{gEvents}</span>
          </div>
          <div className={styles.cell}>
            <span className={styles.cellLabel}>TIME</span>
            <span className={styles.cellValue}>{formatSeconds(tripDurationSec)}</span>
          </div>
          <div className={styles.cell}>
            <span className={styles.cellLabel}>DISTANCE</span>
            <span className={styles.cellValue}>
              {(tripmeterMeters / 1000).toFixed(2)}<span className={styles.unit}>km</span>
            </span>
          </div>
          <div className={styles.cell}>
            <span className={styles.cellLabel}>ON SCORED ROADS</span>
            <span className={styles.cellValue}>{formatSeconds(secondsOnScoredRoads)}</span>
          </div>
        </div>

        <button
          className={styles.resetBtn}
          onClick={() => {
            resetTrip();
            onClose();
          }}
          disabled={!stationary}
        >
          RESET TRIP RECORDS
        </button>
      </div>
    </div>
  );
}
