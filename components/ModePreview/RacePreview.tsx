import styles from './ModePreview.module.css';

const SECTORS = [
  { label: 'S1', time: '28.4', delta: '+0.2', state: 'behind' },
  { label: 'S2', time: '31.2', delta: '−0.1', state: 'ahead' },
  { label: 'S3', time: '32.8', delta: '+0.4', state: 'behind' },
];

// Traction circle dot position — mild understeer situation (forward-right)
const DOT_X = 56; // 0–100 relative to 50 center
const DOT_Y = 44;

export function RacePreview() {
  return (
    <div className={styles.preview} data-variant="race">
      {/* Accent stripe */}
      <div className={styles.accentStripe} />

      {/* Lap header */}
      <div className={styles.raceHeader}>
        <div className={styles.lapBlock}>
          <span className={styles.lapLabel}>LAP</span>
          <span className={styles.lapNum}>3</span>
          <span className={styles.lapOf}>/ 10</span>
        </div>
        <div className={styles.lapTimeBlock}>
          <span className={styles.lapTimeLabel}>CURRENT LAP</span>
          <span className={styles.lapTime}>01:32.4</span>
        </div>
        <div className={styles.lapTimeBlock}>
          <span className={styles.lapTimeLabel}>LAST LAP</span>
          <span className={styles.lapTimeDim}>01:33.1</span>
        </div>
      </div>

      {/* Content row: sectors + traction circle */}
      <div className={styles.raceContent}>
        {/* Sector splits */}
        <div className={styles.sectorCol}>
          <span className={styles.sectorColLabel}>SECTOR SPLITS</span>
          {SECTORS.map((s) => (
            <div key={s.label} className={styles.sectorRow}>
              <span className={styles.sectorLabel}>{s.label}</span>
              <span className={styles.sectorTime}>{s.time}</span>
              <span className={styles.sectorDelta} data-state={s.state}>{s.delta}</span>
            </div>
          ))}
        </div>

        {/* Traction circle */}
        <div className={styles.tractionCol}>
          <span className={styles.tractionLabel}>G-FORCE</span>
          <svg viewBox="0 0 100 100" className={styles.tractionSvg} aria-hidden="true">
            {/* Outer circle */}
            <circle cx="50" cy="50" r="44" stroke="var(--border)" strokeWidth="1" fill="none" />
            {/* Inner circle 50% */}
            <circle cx="50" cy="50" r="22" stroke="var(--border)" strokeWidth="0.5" fill="none" strokeDasharray="3 3" />
            {/* Crosshairs */}
            <line x1="50" y1="6" x2="50" y2="94" stroke="var(--border)" strokeWidth="0.5" />
            <line x1="6" y1="50" x2="94" y2="50" stroke="var(--border)" strokeWidth="0.5" />
            {/* Axis labels */}
            <text x="50" y="4" textAnchor="middle" fontSize="5" fontFamily="var(--font-mono)" fill="var(--fg-3)">BRAKE</text>
            <text x="50" y="100" textAnchor="middle" fontSize="5" fontFamily="var(--font-mono)" fill="var(--fg-3)">ACCEL</text>
            <text x="2" y="52" textAnchor="start" fontSize="5" fontFamily="var(--font-mono)" fill="var(--fg-3)">L</text>
            <text x="95" y="52" textAnchor="start" fontSize="5" fontFamily="var(--font-mono)" fill="var(--fg-3)">R</text>
            {/* Trail dots (history) */}
            <circle cx="54" cy="48" r="2" fill="var(--accent)" opacity="0.2" />
            <circle cx="55" cy="46" r="2.5" fill="var(--accent)" opacity="0.3" />
            <circle cx="55.5" cy="45" r="2.5" fill="var(--accent)" opacity="0.4" />
            {/* Live dot */}
            <circle cx={DOT_X} cy={DOT_Y} r="4" fill="var(--accent)" />
            <circle cx={DOT_X} cy={DOT_Y} r="7" fill="none" stroke="var(--accent)" strokeWidth="1" opacity="0.4" />
          </svg>
          <div className={styles.gValues}>
            <span className={styles.gVal}>Gx 0.42</span>
            <span className={styles.gVal}>Gy −0.18</span>
          </div>
        </div>
      </div>

      {/* Best lap footer */}
      <div className={styles.raceFooter}>
        <span className={styles.bestLapLabel}>BEST LAP</span>
        <span className={styles.bestLapTime}>01:31.8</span>
        <span className={styles.bestLapDelta} data-state="ahead">−0.6</span>
        <span className={styles.bestLapNote}>LAP 1</span>
      </div>
    </div>
  );
}
