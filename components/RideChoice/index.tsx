'use client';
import { useState } from 'react';
import styles from './index.module.css';
import { TopBar } from '@/components/TopBar';
import { BasicPreview, RallyPreview, RacePreview } from '@/components/ModePreview';

type ModeKey = 'basic' | 'rally' | 'race';
type Mode = { key: ModeKey; label: string; tagline: string; status: 'free' | 'pro' | 'soon' };

const MODES: Mode[] = [
  { key: 'basic', label: 'BASIC', tagline: 'Road HUD · speed · cameras · traffic', status: 'free' },
  { key: 'rally', label: 'RALLY', tagline: 'Pace notes · roadbook · stage timing', status: 'free' },
  { key: 'race',  label: 'RACE',  tagline: 'Lap timing · sectors · traction circle', status: 'soon' },
];

const PREVIEW_MAP: Record<ModeKey, React.ReactNode> = {
  basic: <BasicPreview />,
  rally: <RallyPreview />,
  race:  <RacePreview />,
};

export function RideChoice({ onStart, onToggleTheme }: { onStart: (mode: ModeKey) => void; onToggleTheme?: () => void }) {
  const [idx, setIdx] = useState(0);
  const mode = MODES[idx]!;

  function prev() { setIdx((i) => (i - 1 + MODES.length) % MODES.length); }
  function next() { setIdx((i) => (i + 1) % MODES.length); }

  return (
    <div className={styles.root}>
      <TopBar onToggleTheme={onToggleTheme ?? (() => {})} />

      <div className={styles.hero}>
        <div className={styles.tag} data-mode={mode.key}>{mode.label} · {mode.status.toUpperCase()}</div>
        <button className={styles.arrowL} aria-label="Previous mode" onClick={prev}>‹</button>
        <button className={styles.arrowR} aria-label="Next mode"     onClick={next}>›</button>

        <div className={styles.preview} data-mode={mode.key}>
          {PREVIEW_MAP[mode.key]}
        </div>

        {mode.key === 'basic' && (
          <button className={styles.primaryCta} onClick={() => onStart('basic')}>START DRIVE ▶</button>
        )}
        {mode.key === 'rally' && (
          <button className={styles.primaryCta} onClick={() => onStart('rally')}>START RALLY ▶</button>
        )}
        {mode.key === 'race' && (
          <button className={styles.notifyCta} disabled aria-label="Notify me (coming soon)">NOTIFY ME</button>
        )}
      </div>

      <div className={styles.dots}>
        {MODES.map((m, i) => (
          <div key={m.key} className={styles.dotWrap}>
            <div className={styles.dot} data-active={i === idx} />
            <div className={styles.dotLabel}><span>{m.label}</span>{m.status === 'soon' ? ' · SOON' : ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
