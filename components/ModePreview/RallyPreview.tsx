import styles from './ModePreview.module.css';

const NOTES = [
  { arrow: '→', dist: '200', corner: 'R 4', mod: '+' },
  { arrow: '←', dist: '100', corner: 'L 2', mod: '' },
  { arrow: '↑', dist: '  50', corner: 'CAUT', mod: '' },
  { arrow: '→', dist: '120', corner: 'R 3', mod: '−' },
  { arrow: '←', dist: '340', corner: 'L 5', mod: '+' },
];

const CHEVRONS = ['R4', 'L2', 'C', 'R3', 'L5', 'R1'];

export function RallyPreview() {
  return (
    <div className={styles.preview} data-variant="rally">
      {/* Accent stripe — left side, thicker for rally */}
      <div className={styles.accentStripeRally} />

      {/* Stage timer header */}
      <div className={styles.rallyHeader}>
        <div className={styles.stageTimer}>
          <span className={styles.stageTime}>03:42.18</span>
          <span className={styles.stageMeta}>STAGE 4 · SS4 KIELDER</span>
        </div>
        <div className={styles.stageSplit}>
          <span className={styles.stageSplitLabel}>SPLIT 1</span>
          <span className={styles.stageSplitValue}>+0.3</span>
        </div>
      </div>

      {/* Roadbook chevron strip */}
      <div className={styles.roadbook}>
        <span className={styles.roadbookLabel}>ROADBOOK</span>
        <svg viewBox="0 0 260 28" className={styles.roadbookSvg} aria-hidden="true">
          {CHEVRONS.map((c, i) => {
            const x = 10 + i * 42;
            const isLeft = c.startsWith('L');
            const isCaut = c === 'C';
            const fill = i === 0 ? 'var(--accent)' : 'var(--bg-3)';
            const stroke = i === 0 ? 'var(--accent)' : 'var(--fg-3)';
            if (isCaut) {
              return (
                <g key={i} transform={`translate(${x}, 2)`}>
                  <polygon points="12,0 24,20 0,20" fill="var(--warn)" opacity={i === 0 ? 1 : 0.5} />
                  <text x="12" y="16" textAnchor="middle" fontSize="7" fontFamily="var(--font-mono)" fontWeight="900" fill="var(--bg)">!</text>
                </g>
              );
            }
            return (
              <g key={i} transform={`translate(${x}, 2)`}>
                <rect x="0" y="0" width="26" height="22" rx="1" fill={fill} stroke={stroke} strokeWidth={i === 0 ? 0 : 0.5} />
                {isLeft ? (
                  <path d="M 19 5 L 7 11 L 19 17" stroke={i === 0 ? 'var(--accent-fg)' : 'var(--fg-3)'} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                ) : (
                  <path d="M 7 5 L 19 11 L 7 17" stroke={i === 0 ? 'var(--accent-fg)' : 'var(--fg-3)'} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                )}
                <text x="13" y="26" textAnchor="middle" fontSize="6" fontFamily="var(--font-mono)" fill={stroke}>{c.replace(/[LR]/, '')}</text>
              </g>
            );
          })}
          {/* Connecting line */}
          <line x1="10" y1="24" x2="262" y2="24" stroke="var(--border)" strokeWidth="0.5" />
        </svg>
      </div>

      {/* Pace note ladder */}
      <div className={styles.noteList}>
        {NOTES.map((n, i) => (
          <div key={i} className={styles.noteRow} data-active={i === 0}>
            <span className={styles.noteArrow}>{n.arrow}</span>
            <span className={styles.noteDist}>{n.dist}</span>
            <span className={styles.noteCorner}>{n.corner}</span>
            {n.mod && <span className={styles.noteMod}>{n.mod}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
